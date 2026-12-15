const UPLOAD_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Boss PDX — Upload Video</title>
<style>
* { margin: 0; padding: 0; box-sizing: border-box; }
body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #0a0a0a; color: #e0e0e0; min-height: 100vh; display: flex; align-items: center; justify-content: center; }
.container { max-width: 560px; width: 100%; padding: 2rem; }
h1 { font-size: 1.5rem; margin-bottom: 0.5rem; color: #fff; }
.subtitle { color: #888; margin-bottom: 2rem; font-size: 0.95rem; }
.dropzone { border: 2px dashed #333; border-radius: 12px; padding: 3rem 2rem; text-align: center; cursor: pointer; transition: all 0.2s; }
.dropzone:hover, .dropzone.dragover { border-color: #4a9eff; background: rgba(74,158,255,0.05); }
.dropzone p { color: #888; margin-top: 0.5rem; font-size: 0.85rem; }
.dropzone .icon { font-size: 2.5rem; margin-bottom: 0.5rem; }
input[type="file"] { display: none; }
.progress-wrap { display: none; margin-top: 1.5rem; }
.progress-bar { background: #1a1a1a; border-radius: 8px; overflow: hidden; height: 8px; }
.progress-fill { height: 100%; background: #4a9eff; border-radius: 8px; transition: width 0.3s; width: 0%; }
.status { margin-top: 1rem; font-size: 0.9rem; color: #aaa; }
.status.error { color: #ff6b6b; }
.status.success { color: #51cf66; }
.result { display: none; margin-top: 1.5rem; padding: 1.5rem; background: #111; border-radius: 12px; border: 1px solid #222; }
.result h3 { color: #fff; margin-bottom: 0.5rem; font-size: 1rem; }
.result p { color: #aaa; font-size: 0.85rem; line-height: 1.6; }
.result a { color: #4a9eff; text-decoration: none; }
.result a:hover { text-decoration: underline; }
.job-id { font-family: monospace; background: #1a1a1a; padding: 2px 6px; border-radius: 4px; font-size: 0.85rem; }
</style>
</head>
<body>
<div class="container">
  <h1>Boss PDX</h1>
  <p class="subtitle">Upload a room video to generate a 3D model</p>
  <div class="dropzone" id="dropzone">
    <div class="icon">📹</div>
    <strong>Drop your video here</strong>
    <p>or click to browse — MP4, MOV up to 500 MB</p>
  </div>
  <div class="progress-wrap" id="progressWrap">
    <div class="progress-bar"><div class="progress-fill" id="progressFill"></div></div>
    <div class="status" id="status">Preparing upload…</div>
  </div>
  <div class="result" id="result"></div>
</div>
<script>
const dropzone = document.getElementById('dropzone');
const progressWrap = document.getElementById('progressWrap');
const progressFill = document.getElementById('progressFill');
const statusEl = document.getElementById('status');
const resultEl = document.getElementById('result');
const fileInput = document.createElement('input');
fileInput.type = 'file';
fileInput.accept = 'video/*';

dropzone.addEventListener('click', () => fileInput.click());
dropzone.addEventListener('dragover', e => { e.preventDefault(); dropzone.classList.add('dragover'); });
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
dropzone.addEventListener('drop', e => { e.preventDefault(); dropzone.classList.remove('dragover'); if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]); });
fileInput.addEventListener('change', () => { if (fileInput.files.length) handleFile(fileInput.files[0]); });

async function handleFile(file) {
  if (file.size > 500 * 1024 * 1024) { alert('File too large (500 MB max)'); return; }
  dropzone.style.display = 'none';
  progressWrap.style.display = 'block';
  statusEl.className = 'status';
  statusEl.textContent = 'Uploading video…';
  progressFill.style.width = '0%';

  try {
    const xhr = new XMLHttpRequest();
    xhr.upload.addEventListener('progress', e => {
      if (e.lengthComputable) progressFill.style.width = Math.round(e.loaded / e.total * 100) + '%';
    });

    const uploadDone = new Promise((resolve, reject) => {
      xhr.onload = () => xhr.status >= 200 && xhr.status < 300 ? resolve(JSON.parse(xhr.responseText)) : reject(new Error(xhr.responseText));
      xhr.onerror = () => reject(new Error('Upload failed'));
    });

    xhr.open('POST', '/api/upload');
    xhr.setRequestHeader('X-Filename', encodeURIComponent(file.name));
    xhr.setRequestHeader('Content-Type', file.type || 'video/mp4');
    xhr.send(file);

    const data = await uploadDone;
    statusEl.className = 'status success';
    statusEl.textContent = 'Upload complete — processing started';
    resultEl.style.display = 'block';
    resultEl.innerHTML = '<h3>Processing submitted</h3>'
      + '<p>Job ID: <span class="job-id">' + data.job_id + '</span></p>'
      + '<p style="margin-top:0.5rem">Your video is being processed into a 3D model. This takes 20–60 minutes depending on video length.</p>'
      + '<p style="margin-top:0.5rem"><a href="/api/status/' + data.job_id + '">Check job status</a></p>';

    pollStatus(data.job_id);
  } catch (err) {
    statusEl.className = 'status error';
    statusEl.textContent = 'Error: ' + (err.message || 'Upload failed');
    dropzone.style.display = 'block';
  }
}

async function pollStatus(jobId) {
  const poll = async () => {
    try {
      const res = await fetch('/api/status/' + jobId);
      const data = await res.json();
      if (data.status === 'COMPLETED' && data.output) {
        const out = data.output;
        if (out.error) {
          statusEl.className = 'status error';
          statusEl.textContent = 'Processing failed: ' + out.error;
          return;
        }
        statusEl.className = 'status success';
        statusEl.textContent = 'Processing complete!';
        let html = '<h3>3D Model Ready</h3>';
        if (out.downloads) {
          html += '<p style="margin-top:0.5rem"><a href="/view/' + jobId + '" style="font-size:1rem;font-weight:600">Open 3D viewer</a></p>';
        html += '<p style="margin-top:0.5rem">Download your files:</p><ul style="margin-top:0.5rem;padding-left:1.2rem;list-style:disc">';
          for (const [name, url] of Object.entries(out.downloads)) {
            html += '<li><a href="' + url + '" download>' + name + '</a></li>';
          }
          html += '</ul>';
        }
        resultEl.innerHTML = html;
        return;
      }
      if (data.status === 'FAILED') {
        statusEl.className = 'status error';
        statusEl.textContent = 'Processing failed';
        return;
      }
      let msg = 'Processing… (' + (data.status || 'queued') + ')';
      if (data.stream && data.stream.length) {
        const last = data.stream[data.stream.length - 1];
        if (last.output && last.output.status) msg = 'Processing… ' + last.output.status.replace(/_/g, ' ');
      }
      statusEl.textContent = msg;
      setTimeout(poll, 10000);
    } catch { setTimeout(poll, 15000); }
  };
  setTimeout(poll, 5000);
}
</script>
</body>
</html>`;

const VIEWER_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Boss PDX - 3D Viewer</title>
<style>
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { height: 100%; overflow: hidden; background: #0a0a0a; color: #e0e0e0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
#stage { position: fixed; inset: 0; }
canvas { display: block; }
.panel { position: fixed; top: 12px; left: 12px; max-height: calc(100vh - 24px); overflow-y: auto; background: rgba(17,17,17,0.9); border: 1px solid #222; border-radius: 10px; padding: 12px 14px; font-size: 0.85rem; max-width: 280px; }
.panel h1 { font-size: 1rem; color: #fff; margin-bottom: 8px; }
.tabs { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 8px; }
.tabs button, .opts button { background: #1a1a1a; color: #ccc; border: 1px solid #333; border-radius: 6px; padding: 5px 10px; cursor: pointer; font-size: 0.8rem; }
.tabs button.active, .opts button.on { background: #4a9eff; border-color: #4a9eff; color: #fff; }
.opts button:disabled, .opts input:disabled { opacity: 0.35; cursor: not-allowed; }
.opts { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 8px; }
.opts label { display: block; width: 100%; color: #aaa; font-size: 0.78rem; }
.opts input[type=range] { width: 100%; }
select { background:#1a1a1a; color:#ccc; border:1px solid #333; border-radius:6px; padding:4px; }
#measInfo { color:#e0e0e0 !important; }
#measInfo input { width:70px; background:#1a1a1a; color:#fff; border:1px solid #333; border-radius:4px; padding:2px 4px; }
#measInfo button { background:#1a1a1a; color:#ccc; border:1px solid #333; border-radius:6px; padding:3px 8px; cursor:pointer; font-size:0.78rem; }
.info { color: #888; font-size: 0.78rem; line-height: 1.5; }
.info a { color: #4a9eff; text-decoration: none; }
#loading { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 12px; background: rgba(10,10,10,0.85); z-index: 5; }
#loading .bar { width: 240px; height: 6px; background: #1a1a1a; border-radius: 6px; overflow: hidden; }
#loading .fill { height: 100%; width: 0; background: #4a9eff; transition: width 0.2s; }
#err { color: #ff6b6b; }
</style>
</head>
<body>
<div id="stage"></div>
<div id="loading"><div id="loadmsg">Loading model...</div><div class="bar"><div class="fill" id="fill"></div></div><div id="err"></div></div>
<div class="panel" id="panel" style="display:none">
  <h1>3D Preview</h1>
  <div class="tabs" id="tabs"></div>
  <div class="opts">
    <button id="bgBtn">Background</button>
    <button id="wireBtn">Wireframe</button>
    <button id="axesBtn">Axes</button>
    <button id="resetBtn">Reset view</button>
    <label>Point size <input type="range" id="ptSize" min="1" max="8" step="0.5" value="2"></label>
  </div>
  <div class="opts">
    <button id="measBtn">Measure</button>
    <button id="measClear">Clear</button>
    <select id="unitSel"><option value="ft">ft</option><option value="m">m</option></select>
  </div>
  <div class="info" id="measInfo" style="display:none;margin-bottom:6px"></div>
  <div class="info" id="info"></div>
  <div class="info" style="margin-top:6px">Drag: rotate. Right-drag or two fingers: pan. Scroll or pinch: zoom.</div>
  <div class="info" style="margin-top:6px"><a href="/">Back to upload</a></div>
</div>
<script type="importmap">
{ "imports": {
  "three": "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js",
  "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/"
} }
</script>
<script type="module">
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';

const jobId = location.pathname.split('/').filter(Boolean)[1];
const stage = document.getElementById('stage');
const loading = document.getElementById('loading');
const loadmsg = document.getElementById('loadmsg');
const fill = document.getElementById('fill');
const errEl = document.getElementById('err');
const infoEl = document.getElementById('info');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const dark = 0x0a0a0a, light = 0xdddddd;
let bgDark = true;
scene.background = new THREE.Color(dark);
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.001, 10000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.2));
const dl = new THREE.DirectionalLight(0xffffff, 1.0);
camera.add(dl); scene.add(camera);
const axes = new THREE.AxesHelper(1); axes.visible = false;
axes.material.depthTest = false; axes.renderOrder = 999; scene.add(axes);

const models = {};   // name -> { object, info }
let current = null, home = null, wire = false;
const group = new THREE.Group();
// COLMAP/OpenMVS coordinates are Y-down; flip so the model appears upright
group.rotation.x = Math.PI;
scene.add(group);

function fetchBuffer(url, label) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url);
    xhr.responseType = 'arraybuffer';
    xhr.onprogress = e => {
      if (e.lengthComputable) fill.style.width = Math.round(e.loaded / e.total * 100) + '%';
      loadmsg.textContent = 'Loading ' + label + ' (' + (e.loaded / 1048576).toFixed(1) + ' MB)...';
    };
    xhr.onload = () => xhr.status === 200 ? resolve(xhr.response) : reject(new Error(label + ': HTTP ' + xhr.status));
    xhr.onerror = () => reject(new Error(label + ': network error'));
    xhr.send();
  });
}

function build(name, geom) {
  geom.computeBoundingBox();
  const hasColor = !!geom.getAttribute('color');
  let obj, info;
  const n = geom.getAttribute('position').count;
  if (geom.index && geom.index.count > 0) {
    if (!geom.getAttribute('normal')) geom.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: hasColor ? 0xffffff : 0xb8b8b8, vertexColors: hasColor, side: THREE.DoubleSide, roughness: 0.9, metalness: 0 });
    obj = new THREE.Mesh(geom, mat);
    info = n.toLocaleString() + ' vertices, ' + (geom.index.count / 3).toLocaleString() + ' faces' + (hasColor ? ', vertex colors' : ', no color');
  } else {
    const mat = new THREE.PointsMaterial({ size: 0.01, sizeAttenuation: true, vertexColors: hasColor, color: hasColor ? 0xffffff : 0x9ecbff });
    obj = new THREE.Points(geom, mat);
    info = n.toLocaleString() + ' points' + (hasColor ? ', colored' : '');
  }
  obj.visible = false;
  group.add(obj);
  models[name] = { object: obj, info, geom, isPoints: obj.isPoints };
}

function robustBox(geom) {
  // percentile box (3%-97%) so stray outlier points do not wreck the framing
  const pos = geom.getAttribute('position');
  const n = pos.count, step = Math.max(1, Math.floor(n / 50000));
  const xs = [], ys = [], zs = [];
  for (let i = 0; i < n; i += step) { xs.push(pos.getX(i)); ys.push(pos.getY(i)); zs.push(pos.getZ(i)); }
  const q = (a, f) => { a.sort((x, y) => x - y); return a[Math.floor(f * (a.length - 1))]; };
  return new THREE.Box3(
    new THREE.Vector3(q(xs, 0.03), q(ys, 0.03), q(zs, 0.03)),
    new THREE.Vector3(q(xs, 0.97), q(ys, 0.97), q(zs, 0.97)));
}

function frame(name) {
  const m = models[name];
  if (!m.box) m.box = robustBox(m.geom);
  const c = m.box.getCenter(new THREE.Vector3());
  const size = m.box.getSize(new THREE.Vector3()).length();
  m.object.position.set(-c.x, -c.y, -c.z);
  m.size = size;
  if (m.isPoints) m.object.material.size = size * 0.002 * Number(document.getElementById('ptSize').value);
  return size;
}

function show(name) {
  for (const [k, m] of Object.entries(models)) m.object.visible = (k === name);
  current = name;
  const size = frame(name);
  if (!home || home.for !== name) {
    camera.position.set(0, size * 0.5, size * 0.9);
    controls.target.set(0, 0, 0);
    camera.near = size / 1000; camera.far = size * 100; camera.updateProjectionMatrix();
    controls.update();
    home = { for: name, pos: camera.position.clone() };
  }
  axes.scale.setScalar(size * 0.4);
  infoEl.textContent = models[name].info;
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.n === name));
  applyWire();
  sync();
}

function applyWire() {
  const m = current && models[current];
  if (m && !m.isPoints) m.object.material.wireframe = wire;
}
function sync() {
  const m = current && models[current];
  const pts = !!(m && m.isPoints);
  const set = (id, on, dis) => { const b = document.getElementById(id); b.classList.toggle('on', on); b.disabled = !!dis; b.title = dis ? 'Only applies to the mesh' : ''; };
  set('bgBtn', !bgDark, false);
  set('wireBtn', wire && !pts, pts);
  set('axesBtn', axes.visible, false);
  document.getElementById('ptSize').disabled = !pts;
}

document.getElementById('bgBtn').onclick = () => { bgDark = !bgDark; scene.background = new THREE.Color(bgDark ? dark : light); sync(); };
document.getElementById('wireBtn').onclick = () => { wire = !wire; applyWire(); sync(); };
document.getElementById('axesBtn').onclick = () => { axes.visible = !axes.visible; sync(); };
document.getElementById('resetBtn').onclick = () => { if (!current) return; home = null; show(current); };
document.getElementById('ptSize').oninput = e => {
  const m = current && models[current];
  if (m && m.isPoints) m.object.material.size = m.size * 0.002 * Number(e.target.value);
};


// ---- Measurement tool ----
const rc = new THREE.Raycaster();
const measInfo = document.getElementById('measInfo');
let measuring = false, pts = [], pickMarks = [], lines = [];
let scale = 1;  // meters per model unit; calibrated per room/model
const skey = () => 'scale:' + jobId + ':' + current;
function loadScale() { scale = Number(localStorage.getItem(skey())) || 1; }
const toUnit = m => document.getElementById('unitSel').value === 'ft' ? m * 3.28084 : m;
const fmtDist = modelDist => {
  const m = modelDist * scale;
  if (!localStorage.getItem(skey())) return modelDist.toFixed(3) + ' model units (not calibrated)';
  const u = document.getElementById('unitSel').value;
  if (u === 'ft') { const ft = toUnit(m); const f = Math.floor(ft); return f + "' " + ((ft - f) * 12).toFixed(1) + '" (' + ft.toFixed(2) + ' ft)'; }
  return m.toFixed(3) + ' m';
};
function pickPoint(ev) {
  const m = current && models[current];
  if (!m) return null;
  const r = renderer.domElement.getBoundingClientRect();
  rc.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
  rc.params.Points.threshold = m.size * 0.004;
  group.updateMatrixWorld(true);
  const hits = rc.intersectObject(m.object, false);
  if (!hits.length) return null;
  // for point clouds prefer the nearest point to the camera among close-to-ray hits
  hits.sort((a, b) => ((a.distanceToRay ?? 0) - (b.distanceToRay ?? 0)) || (a.distance - b.distance));
  return hits[0].point.clone();
}
function addMark(p) {
  const m = models[current];
  const g = new THREE.SphereGeometry(m.size * 0.006, 12, 12);
  const mk = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffd400, depthTest: false }));
  mk.position.copy(p); mk.renderOrder = 1000; scene.add(mk); pickMarks.push(mk);
}
function addLine(a, b) {
  const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
  const ln = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffd400, depthTest: false }));
  ln.renderOrder = 1000; scene.add(ln); lines.push(ln);
}
let segs = [];
function renderMeas() {
  if (!measuring) { measInfo.style.display = 'none'; return; }
  measInfo.style.display = 'block';
  let h = segs.length ? segs.map((d, i) => '#' + (i + 1) + ': <b>' + fmtDist(d) + '</b>').join('<br>') : 'Click two points on the model.';
  if (pts.length === 1) h += '<br>Click the second point...';
  if (segs.length) h += '<div style="margin-top:6px">Set scale: last line is <input id="knownLen" type="number" step="any" placeholder="length"> <span id="knownUnit">' + document.getElementById('unitSel').value + '</span> <button id="applyScale">Apply</button></div>';
  measInfo.innerHTML = h;
  const ap = document.getElementById('applyScale');
  if (ap) ap.onclick = () => {
    const v = Number(document.getElementById('knownLen').value);
    if (!(v > 0)) return;
    const meters = document.getElementById('unitSel').value === 'ft' ? v / 3.28084 : v;
    scale = meters / segs[segs.length - 1];
    localStorage.setItem(skey(), String(scale));
    renderMeas();
  };
}
function clearMeas() { [...pickMarks, ...lines].forEach(o => scene.remove(o)); pickMarks = []; lines = []; pts = []; segs = []; renderMeas(); }
document.getElementById('measBtn').onclick = e => { measuring = !measuring; e.target.classList.toggle('on', measuring); renderer.domElement.style.cursor = measuring ? 'crosshair' : ''; renderMeas(); };
document.getElementById('measClear').onclick = clearMeas;
document.getElementById('unitSel').onchange = renderMeas;
let down = null;
renderer.domElement.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!measuring || !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4 || e.button !== 0) return;
  const p = pickPoint(e);
  if (!p) return;
  if (pts.length === 2) { [...pickMarks, ...lines].forEach(o => scene.remove(o)); pickMarks = []; lines = []; pts = []; }
  pts.push(p); addMark(p);
  if (pts.length === 2) { addLine(pts[0], pts[1]); segs.push(pts[0].distanceTo(pts[1])); }
  renderMeas();
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
(function loop() { requestAnimationFrame(loop); controls.update(); renderer.render(scene, camera); })();

async function main() {
  const res = await fetch('/api/files/' + jobId);
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error || 'Job not found');
  const keys = {};
  for (const f of data.files) if (f.name.endsWith('.ply')) keys[f.name] = f.key;
  const rooms = new Set(Object.keys(keys).map(n => { const m = n.match(/^(?:fused|meshed)(?:_(\\d+))?\\.ply$/); return m ? Number(m[1] || 0) : null; }).filter(x => x !== null));
  const multi = rooms.size > 1;
  const labels = {};
  const order = [];
  const suffix = i => i === 0 ? '' : '_' + i;
  const names = ['mesh_balanced.ply', 'mesh_detailed.ply', 'mesh_closed.ply'];
  for (const i of [...rooms].sort((x, y) => x - y)) {
    const r = multi ? 'Room ' + (i + 1) + ': ' : '';
    const add = (n, l) => { if (keys[n]) { labels[n] = r + l; order.push(n); } };
    add('fused' + suffix(i) + '.ply', 'dense points');
    if (i === 0) for (const n of names) add(n, n.replace('mesh_', 'mesh ').replace('.ply', ''));
    add('meshed' + suffix(i) + '.ply', i === 0 ? 'mesh (original)' : 'mesh');
  }
  if (!order.length) throw new Error('No PLY files found for this job (still processing?)');
  const loader = new PLYLoader();
  const tabs = document.getElementById('tabs');
  let first = true;
  for (const name of order) {
    const buf = await fetchBuffer('/api/download/' + keys[name], labels[name]);
    build(name, loader.parse(buf));
    const b = document.createElement('button');
    b.textContent = labels[name]; b.dataset.n = name;
    b.onclick = () => { clearMeas(); show(name); loadScale(); renderMeas(); };
    tabs.appendChild(b);
    if (first) {
      first = false;
      show(name);
      loadScale();
      loading.style.display = 'none';
      document.getElementById('panel').style.display = 'block';
    }
    fill.style.width = '0%';
  }
  show(current);
}
main().catch(e => { errEl.textContent = e.message; loadmsg.textContent = 'Could not load model'; console.error(e); });
</script>
</body>
</html>`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // CORS headers for all responses
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Filename',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    // Serve upload page
    if (url.pathname === '/' && request.method === 'GET') {
      return new Response(UPLOAD_PAGE, {
        headers: { 'Content-Type': 'text/html; charset=utf-8', ...corsHeaders },
      });
    }

    // 3D viewer page
    if (/^\/view\/[0-9a-f-]{36}\/?$/.test(url.pathname) && request.method === 'GET') {
      return new Response(VIEWER_PAGE, {
        headers: { 'Content-Type': 'text/html; charset=utf-8', ...corsHeaders },
      });
    }

    // List result files for a job
    if (url.pathname.startsWith('/api/files/') && request.method === 'GET') {
      const jobId = url.pathname.replace('/api/files/', '');
      if (!/^[0-9a-f-]{36}$/.test(jobId)) {
        return Response.json({ error: 'Bad job id' }, { status: 400, headers: corsHeaders });
      }
      const listed = await env.BUCKET.list({ prefix: `results/${jobId}/` });
      const files = listed.objects.map(o => ({ name: o.key.split('/').pop(), key: o.key, size: o.size }));
      return Response.json({ files }, { headers: { 'Cache-Control': 'no-store', ...corsHeaders } });
    }

    // Re-mesh an existing job from its stored dense point cloud (no re-upload)
    if (url.pathname.startsWith('/api/remesh/') && request.method === 'POST') {
      const jobId = url.pathname.replace('/api/remesh/', '');
      if (!/^[0-9a-f-]{36}$/.test(jobId)) {
        return Response.json({ error: 'Bad job id' }, { status: 400, headers: corsHeaders });
      }
      if (!(await env.BUCKET.head(`results/${jobId}/fused.ply`))) {
        return Response.json({ error: 'No fused.ply for this job' }, { status: 404, headers: corsHeaders });
      }
      const r = await fetch(`https://api.runpod.ai/v2/${env.RUNPOD_ENDPOINT_ID}/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${env.RUNPOD_API_KEY}` },
        body: JSON.stringify({ input: { remesh: { job_id: jobId, worker_url: url.origin, upload_token: env.UPLOAD_TOKEN } } }),
      });
      if (!r.ok) return Response.json({ error: 'RunPod error', details: await r.text() }, { status: 502, headers: corsHeaders });
      const d = await r.json();
      return Response.json({ runpod_id: d.id, status: d.status }, { headers: corsHeaders });
    }

    // Reprocess an existing upload (new job id, reuses the stored video; no re-upload)
    if (url.pathname.startsWith('/api/reprocess/') && request.method === 'POST') {
      const oldId = url.pathname.replace('/api/reprocess/', '');
      if (!/^[0-9a-f-]{36}$/.test(oldId)) {
        return Response.json({ error: 'Bad job id' }, { status: 400, headers: corsHeaders });
      }
      const oldJob = await env.BUCKET.get(`jobs/${oldId}.json`);
      if (!oldJob) return Response.json({ error: 'Job not found' }, { status: 404, headers: corsHeaders });
      const { filename } = JSON.parse(await oldJob.text());
      const newId = crypto.randomUUID();
      const videoKey = `uploads/${oldId}/${filename}`;
      const r = await fetch(`https://api.runpod.ai/v2/${env.RUNPOD_ENDPOINT_ID}/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${env.RUNPOD_API_KEY}` },
        body: JSON.stringify({ input: {
          video_url: `${url.origin}/api/download/${videoKey}`,
          frame_interval: 0.25, max_frames: 400,
          r2_upload: { worker_url: url.origin, upload_token: env.UPLOAD_TOKEN, job_id: newId },
        } }),
      });
      if (!r.ok) return Response.json({ error: 'RunPod error', details: await r.text() }, { status: 502, headers: corsHeaders });
      const d = await r.json();
      await env.BUCKET.put(`jobs/${newId}.json`, JSON.stringify({
        jobId: newId, runpodId: d.id, filename, reprocessOf: oldId,
        createdAt: new Date().toISOString(), status: 'IN_QUEUE',
      }), { httpMetadata: { contentType: 'application/json' } });
      return Response.json({ job_id: newId, runpod_id: d.id, viewer: `${url.origin}/view/${newId}` }, { headers: corsHeaders });
    }

    // Remesh run status
    if (url.pathname.startsWith('/api/remesh-status/') && request.method === 'GET') {
      const id = url.pathname.replace('/api/remesh-status/', '');
      const r = await fetch(`https://api.runpod.ai/v2/${env.RUNPOD_ENDPOINT_ID}/status/${encodeURIComponent(id)}`, {
        headers: { 'Authorization': `Bearer ${env.RUNPOD_API_KEY}` },
      });
      return new Response(await r.text(), { status: r.status, headers: { 'Content-Type': 'application/json', ...corsHeaders } });
    }

    // Upload video to R2 and trigger RunPod
    if (url.pathname === '/api/upload' && request.method === 'POST') {
      try {
        const filename = decodeURIComponent(request.headers.get('X-Filename') || 'video.mp4');
        const jobId = crypto.randomUUID();
        const key = `uploads/${jobId}/${filename}`;

        // Stream body directly to R2
        await env.BUCKET.put(key, request.body, {
          httpMetadata: { contentType: request.headers.get('Content-Type') || 'video/mp4' },
          customMetadata: { originalName: filename, jobId },
        });

        // Generate a presigned URL for RunPod to download
        // R2 objects can be fetched via the Worker, so we build a signed download URL
        const videoUrl = `${url.origin}/api/download/${key}`;

        // Trigger RunPod
        const runpodRes = await fetch(
          `https://api.runpod.ai/v2/${env.RUNPOD_ENDPOINT_ID}/run`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${env.RUNPOD_API_KEY}`,
            },
            body: JSON.stringify({
              input: {
                video_url: videoUrl,
                frame_interval: 0.25, // 4 frames/sec for enough overlap
                max_frames: 400,
                r2_upload: {
                  worker_url: url.origin,
                  upload_token: env.UPLOAD_TOKEN,
                  job_id: jobId,
                },
              },
            }),
          }
        );

        if (!runpodRes.ok) {
          const errText = await runpodRes.text();
          return Response.json({ error: 'Failed to start processing', details: errText }, { status: 502, headers: corsHeaders });
        }

        const runpodData = await runpodRes.json();

        // Store job mapping in R2 for status lookups
        await env.BUCKET.put(`jobs/${jobId}.json`, JSON.stringify({
          jobId,
          runpodId: runpodData.id,
          filename,
          createdAt: new Date().toISOString(),
          status: 'IN_QUEUE',
        }), { httpMetadata: { contentType: 'application/json' } });

        return Response.json({ job_id: jobId, runpod_id: runpodData.id }, { headers: corsHeaders });
      } catch (err) {
        return Response.json({ error: err.message }, { status: 500, headers: corsHeaders });
      }
    }

    // Download file from R2 (used by RunPod to fetch the video, and by users to download results)
    if (url.pathname.startsWith('/api/download/') && request.method === 'GET') {
      const key = url.pathname.replace('/api/download/', '');
      const object = await env.BUCKET.get(key);
      if (!object) {
        return Response.json({ error: 'Not found' }, { status: 404, headers: corsHeaders });
      }
      return new Response(object.body, {
        headers: {
          'Content-Type': object.httpMetadata?.contentType || 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${key.split('/').pop()}"`,
          ...corsHeaders,
        },
      });
    }

    // Upload result from RunPod handler (authenticated with UPLOAD_TOKEN)
    if (url.pathname.startsWith('/api/result/') && request.method === 'PUT') {
      const token = request.headers.get('Authorization')?.replace('Bearer ', '');
      if (token !== env.UPLOAD_TOKEN) {
        return Response.json({ error: 'Unauthorized' }, { status: 401, headers: corsHeaders });
      }
      const key = url.pathname.replace('/api/result/', '');
      await env.BUCKET.put(key, request.body, {
        httpMetadata: { contentType: request.headers.get('Content-Type') || 'application/octet-stream' },
      });
      return Response.json({ ok: true, key }, { headers: corsHeaders });
    }

    // Update job status from RunPod handler (merges into jobs/{id}.json)
    if (url.pathname.startsWith('/api/job/') && request.method === 'PUT') {
      const token = request.headers.get('Authorization')?.replace('Bearer ', '');
      if (token !== env.UPLOAD_TOKEN) {
        return Response.json({ error: 'Unauthorized' }, { status: 401, headers: corsHeaders });
      }
      const jobId = url.pathname.replace('/api/job/', '');
      if (!/^[0-9a-f-]{36}$/.test(jobId)) {
        return Response.json({ error: 'Bad job id' }, { status: 400, headers: corsHeaders });
      }
      const existing = await env.BUCKET.get(`jobs/${jobId}.json`);
      if (!existing) {
        return Response.json({ error: 'Job not found' }, { status: 404, headers: corsHeaders });
      }
      const merged = { ...JSON.parse(await existing.text()), ...(await request.json()) };
      await env.BUCKET.put(`jobs/${jobId}.json`, JSON.stringify(merged), {
        httpMetadata: { contentType: 'application/json' },
      });
      return Response.json({ ok: true, job: merged }, { headers: corsHeaders });
    }

    // Check job status via RunPod API
    if (url.pathname.startsWith('/api/status/') && request.method === 'GET') {
      const jobId = url.pathname.replace('/api/status/', '');
      try {
        // Look up the RunPod job ID from our mapping
        const jobObj = await env.BUCKET.get(`jobs/${jobId}.json`);
        if (!jobObj) {
          return Response.json({ error: 'Job not found' }, { status: 404, headers: corsHeaders });
        }
        const jobData = JSON.parse(await jobObj.text());

        // Check RunPod status
        const statusRes = await fetch(
          `https://api.runpod.ai/v2/${env.RUNPOD_ENDPOINT_ID}/status/${jobData.runpodId}`,
          {
            headers: { 'Authorization': `Bearer ${env.RUNPOD_API_KEY}` },
          }
        );
        const statusData = statusRes.ok ? await statusRes.json() : { status: jobData.status };

        // The R2 job record is authoritative once the handler reported a terminal state
        if (jobData.status === 'COMPLETED' || jobData.status === 'FAILED') {
          statusData.status = jobData.status;
          statusData.output = jobData.status === 'FAILED'
            ? { error: jobData.error || 'Processing failed', r2_keys: jobData.r2_keys }
            : (jobData.output || { r2_keys: jobData.r2_keys });
        } else if (jobData.stage) {
          statusData.stage = jobData.stage;
        }

        // If completed successfully, build download links
        if (statusData.output && !statusData.output.error) {
          const output = statusData.output;
          if (output.r2_keys) {
            output.downloads = {};
            for (const [name, key] of Object.entries(output.r2_keys)) {
              output.downloads[name] = `${url.origin}/api/download/${key}`;
            }
          }
        }

        return Response.json(statusData, { headers: { 'Content-Type': 'application/json', ...corsHeaders } });
      } catch (err) {
        return Response.json({ error: err.message }, { status: 500, headers: corsHeaders });
      }
    }

    return new Response('Not found', { status: 404, headers: corsHeaders });
  },
};
