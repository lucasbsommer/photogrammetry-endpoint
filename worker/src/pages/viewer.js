/**
 * 3D Viewer page with Three.js point cloud rendering,
 * measurement tools, scale calibration, and auto-layout overlays.
 * Enhanced with Spec 6: calibration onboarding, quick reference sizes,
 * measurement export, and undo.
 */

export const VIEWER_PAGE = `<!DOCTYPE html>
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
.panel { position: fixed; top: 12px; left: 12px; max-height: calc(100vh - 24px); overflow-y: auto; background: rgba(17,17,17,0.9); border: 1px solid #222; border-radius: 10px; padding: 12px 14px; font-size: 0.85rem; max-width: 320px; }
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
#calibBanner { position: fixed; top: 0; left: 0; right: 0; z-index: 10; background: rgba(255,159,26,0.12); border-bottom: 1px solid #7a4d00; padding: 10px 16px; display: none; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 0.85rem; color: #ffd400; }
#calibBanner button { background: #2a2a00; color: #ffd400; border: 1px solid #6b5a00; border-radius: 6px; padding: 5px 12px; cursor: pointer; font-size: 0.8rem; }
#calibBanner button:hover { background: #3a3a00; }
#calibBanner .skip { color: #888; cursor: pointer; margin-left: auto; font-size: 0.78rem; }
#refModal { display: none; position: fixed; top: 50%; left: 50%; transform: translate(-50%,-50%); z-index: 20; background: #1a1a1a; border: 1px solid #333; border-radius: 12px; padding: 20px; max-width: 340px; width: 90%; }
#refModal h3 { color: #fff; margin-bottom: 10px; font-size: 0.95rem; }
#refModal .ref-btn { display: block; width: 100%; text-align: left; background: #0a0a0a; color: #ccc; border: 1px solid #333; border-radius: 6px; padding: 8px 12px; cursor: pointer; margin-bottom: 6px; font-size: 0.85rem; }
#refModal .ref-btn:hover { border-color: #4a9eff; color: #fff; }
#refModal .custom-row { display: flex; gap: 6px; margin-top: 6px; }
#refModal .custom-row input { flex: 1; background: #0a0a0a; color: #fff; border: 1px solid #333; border-radius: 6px; padding: 6px 10px; font-size: 0.85rem; }
#refModal .custom-row button { background: #4a9eff; color: #fff; border: none; border-radius: 6px; padding: 6px 12px; cursor: pointer; }
.overlay-bg { display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.5); z-index: 15; }
</style>
</head>
<body>
<div id="stage"></div>
<div id="loading"><div id="loadmsg">Loading model...</div><div class="bar"><div class="fill" id="fill"></div></div><div id="err"></div></div>

<div id="calibBanner">
  <span>This model needs calibration for real measurements.</span>
  <button data-ref="door_h">Standard door (6'8")</button>
  <button data-ref="counter">Standard counter (36")</button>
  <button data-ref="custom">Custom</button>
  <span class="skip" id="calibSkip">Skip</span>
</div>

<div class="overlay-bg" id="refOverlay"></div>
<div id="refModal">
  <h3>Set real length</h3>
  <button class="ref-btn" data-val="80" data-unit="in">Door height - 80" (6'8")</button>
  <button class="ref-btn" data-val="36" data-unit="in">Door width - 36"</button>
  <button class="ref-btn" data-val="36" data-unit="in">Counter height - 36"</button>
  <button class="ref-btn" data-val="96" data-unit="in">Ceiling height - 96" (8')</button>
  <button class="ref-btn" data-val="48" data-unit="in">Light switch - 48"</button>
  <div class="custom-row">
    <input type="number" id="customVal" placeholder="Custom value">
    <select id="customUnit"><option value="in">inches</option><option value="ft">feet</option><option value="m">meters</option></select>
    <button id="customApply">Set</button>
  </div>
</div>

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
    <button id="measUndo" title="Undo last measurement (Ctrl+Z)">Undo</button>
    <button id="measExport" title="Copy measurements to clipboard">Copy</button>
    <select id="unitSel"><option value="ft">ft</option><option value="m">m</option></select>
  </div>
  <div class="opts">
    <button id="planesBtn">Planes</button>
    <button id="dimsBtn">Room dimensions</button>
    <button id="analyzeBtn" style="display:none">Run auto-analysis</button>
  </div>
  <div class="info" id="layoutInfo" style="display:none;margin-bottom:6px"></div>
  <div class="info" id="measInfo" style="display:none;margin-bottom:6px"></div>
  <div class="info" id="info"></div>
  <div class="info" style="margin-top:6px">Drag: rotate. Right-drag or two fingers: pan. Scroll or pinch: zoom.</div>
  <div class="info" style="margin-top:6px"><a href="/dashboard">Back to dashboard</a></div>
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

var jobId = location.pathname.split('/').filter(Boolean)[1];
var stage = document.getElementById('stage');
var loading = document.getElementById('loading');
var loadmsg = document.getElementById('loadmsg');
var fill = document.getElementById('fill');
var errEl = document.getElementById('err');
var infoEl = document.getElementById('info');

var renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
stage.appendChild(renderer.domElement);

var scene = new THREE.Scene();
var dark = 0x0a0a0a, light = 0xdddddd;
var bgDark = true;
scene.background = new THREE.Color(dark);
var camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.001, 10000);
var controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.2));
var dl = new THREE.DirectionalLight(0xffffff, 1.0);
camera.add(dl); scene.add(camera);
var axes = new THREE.AxesHelper(1); axes.visible = false;
axes.material.depthTest = false; axes.renderOrder = 999; scene.add(axes);

var models = {};
var current = null, home = null, wire = false;
var group = new THREE.Group();
group.rotation.x = Math.PI;
scene.add(group);

function fetchBuffer(url, label) {
  return new Promise(function(resolve, reject) {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', url);
    xhr.responseType = 'arraybuffer';
    xhr.onprogress = function(e) {
      if (e.lengthComputable) fill.style.width = Math.round(e.loaded / e.total * 100) + '%';
      loadmsg.textContent = 'Loading ' + label + ' (' + (e.loaded / 1048576).toFixed(1) + ' MB)...';
    };
    xhr.onload = function() { xhr.status === 200 ? resolve(xhr.response) : reject(new Error(label + ': HTTP ' + xhr.status)); };
    xhr.onerror = function() { reject(new Error(label + ': network error')); };
    xhr.send();
  });
}

function build(name, geom) {
  geom.computeBoundingBox();
  var hasColor = !!geom.getAttribute('color');
  var obj, info;
  var n = geom.getAttribute('position').count;
  if (geom.index && geom.index.count > 0) {
    if (!geom.getAttribute('normal')) geom.computeVertexNormals();
    var mat = new THREE.MeshStandardMaterial({ color: hasColor ? 0xffffff : 0xb8b8b8, vertexColors: hasColor, side: THREE.DoubleSide, roughness: 0.9, metalness: 0 });
    obj = new THREE.Mesh(geom, mat);
    info = n.toLocaleString() + ' vertices, ' + (geom.index.count / 3).toLocaleString() + ' faces' + (hasColor ? ', vertex colors' : ', no color');
  } else {
    var ptMat = new THREE.PointsMaterial({ size: 0.01, sizeAttenuation: true, vertexColors: hasColor, color: hasColor ? 0xffffff : 0x9ecbff });
    obj = new THREE.Points(geom, ptMat);
    info = n.toLocaleString() + ' points' + (hasColor ? ', colored' : '');
  }
  obj.visible = false;
  group.add(obj);
  models[name] = { object: obj, info: info, geom: geom, isPoints: obj.isPoints };
}

function robustBox(geom) {
  var pos = geom.getAttribute('position');
  var n = pos.count, step = Math.max(1, Math.floor(n / 50000));
  var xs = [], ys = [], zs = [];
  for (var i = 0; i < n; i += step) { xs.push(pos.getX(i)); ys.push(pos.getY(i)); zs.push(pos.getZ(i)); }
  var q = function(a, f) { a.sort(function(x, y) { return x - y; }); return a[Math.floor(f * (a.length - 1))]; };
  return new THREE.Box3(
    new THREE.Vector3(q(xs, 0.03), q(ys, 0.03), q(zs, 0.03)),
    new THREE.Vector3(q(xs, 0.97), q(ys, 0.97), q(zs, 0.97)));
}

function frame(name) {
  var m = models[name];
  if (!m.box) m.box = robustBox(m.geom);
  var c = m.box.getCenter(new THREE.Vector3());
  var size = m.box.getSize(new THREE.Vector3()).length();
  m.object.position.set(-c.x, -c.y, -c.z);
  if (m.layout) m.layout.group.position.copy(m.object.position);
  m.size = size;
  if (m.isPoints) m.object.material.size = size * 0.002 * Number(document.getElementById('ptSize').value);
  return size;
}

function show(name) {
  for (var k in models) models[k].object.visible = (k === name);
  current = name;
  var size = frame(name);
  if (!home || home.for !== name) {
    camera.position.set(0, size * 0.5, size * 0.9);
    controls.target.set(0, 0, 0);
    camera.near = size / 1000; camera.far = size * 100; camera.updateProjectionMatrix();
    controls.update();
    home = { for: name, pos: camera.position.clone() };
  }
  axes.scale.setScalar(size * 0.4);
  infoEl.textContent = models[name].info;
  document.querySelectorAll('#tabs button').forEach(function(b) { b.classList.toggle('active', b.dataset.n === name); });
  applyWire();
  sync();
  if (typeof syncLayout === 'function') syncLayout();
}

function applyWire() {
  var m = current && models[current];
  if (m && !m.isPoints) m.object.material.wireframe = wire;
}
function sync() {
  var m = current && models[current];
  var pts = !!(m && m.isPoints);
  var setBtn = function(id, on, dis) { var b = document.getElementById(id); b.classList.toggle('on', on); b.disabled = !!dis; b.title = dis ? 'Only applies to the mesh' : ''; };
  setBtn('bgBtn', !bgDark, false);
  setBtn('wireBtn', wire && !pts, pts);
  setBtn('axesBtn', axes.visible, false);
  document.getElementById('ptSize').disabled = !pts;
}

document.getElementById('bgBtn').onclick = function() { bgDark = !bgDark; scene.background = new THREE.Color(bgDark ? dark : light); sync(); };
document.getElementById('wireBtn').onclick = function() { wire = !wire; applyWire(); sync(); };
document.getElementById('axesBtn').onclick = function() { axes.visible = !axes.visible; sync(); };
document.getElementById('resetBtn').onclick = function() { if (!current) return; home = null; show(current); };
document.getElementById('ptSize').oninput = function(e) {
  var m = current && models[current];
  if (m && m.isPoints) m.object.material.size = m.size * 0.002 * Number(e.target.value);
};

// ---- Measurement / annotation layer ----
var rc = new THREE.Raycaster();
var measInfo = document.getElementById('measInfo');
var labelLayer = document.createElement('div');
labelLayer.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:2';
document.body.appendChild(labelLayer);
var measuring = false, scale = 1, selected = null, pending = null, drag = null;
var calibrationRef = null;
var sets = {};
var undoStack = [];
var nextId = 1;
var list = function() { return (sets[current] = sets[current] || []); };
var skey = function() { return 'scale:' + jobId + ':' + current; };
var mkey = function() { return 'meas:' + jobId + ':' + current; };
function loadScale() { scale = Number(localStorage.getItem(skey())) || 1; }
var calibrated = function() { return !!localStorage.getItem(skey()); };
function applyServerScales(map) {
  for (var model in map) {
    if (Number(map[model]) > 0) localStorage.setItem('scale:' + jobId + ':' + model, String(map[model]));
  }
  loadScale();
}
async function fetchServerScales() {
  try {
    var r = await fetch('/api/scale/' + jobId, { cache: 'no-store' });
    if (r.ok) applyServerScales((await r.json()).scales);
  } catch (e) { console.warn('scale fetch failed, using local cache', e); }
}
async function saveServerScale(model, f) {
  try {
    var r = await fetch('/api/scale/' + jobId + '/' + encodeURIComponent(model), {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scale: f }),
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
  } catch (e) { console.warn('Could not save scale to server; kept locally only', e); }
}
function fmtDist(d) {
  if (!calibrated()) return d.toFixed(2) + ' units';
  var m = d * scale;
  if (document.getElementById('unitSel').value === 'ft') {
    var ft = m * 3.28084, f = Math.floor(ft), inch = Math.round((ft - f) * 12);
    if (inch === 12) { f += 1; inch = 0; }
    return f + "' " + inch + '"';
  }
  return m.toFixed(2) + ' m';
}
function makeMarker(v) {
  var mk = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 14), new THREE.MeshBasicMaterial({ color: 0xffd400, depthTest: false, transparent: true }));
  mk.renderOrder = 1000; mk.position.copy(v); scene.add(mk); return mk;
}
function makeLine(a, b) {
  var geo = new THREE.BufferGeometry().setFromPoints([a, b]);
  var ln = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffd400, depthTest: false }));
  ln.renderOrder = 999; ln.frustumCulled = false; scene.add(ln); return ln;
}
function makeLabel() {
  var d = document.createElement('div');
  d.style.cssText = 'position:absolute;transform:translate(-50%,-130%);background:rgba(10,10,10,.85);color:#ffd400;border:1px solid #6b5a00;border-radius:5px;padding:1px 6px;font:600 12px -apple-system,sans-serif;white-space:nowrap';
  labelLayer.appendChild(d); return d;
}
function updateLine(m) {
  if (!m.b) return;
  m.line.geometry.setFromPoints([m.a.mesh.position, m.b.mesh.position]);
  m.dist = m.a.mesh.position.distanceTo(m.b.mesh.position);
}
function addMeasurement(v) {
  var m = { id: nextId++, a: { mesh: makeMarker(v) }, b: null, line: null, label: makeLabel(), dist: 0 };
  list().push(m); return m;
}
function finishMeasurement(m, v) {
  m.b = { mesh: makeMarker(v) };
  m.line = makeLine(m.a.mesh.position, m.b.mesh.position);
  updateLine(m);
  undoStack.push(m.id);
}
function removeMeasurement(m) {
  [m.a && m.a.mesh, m.b && m.b.mesh, m.line].forEach(function(o) { if (o) scene.remove(o); });
  m.label.remove();
  var l = list(); l.splice(l.indexOf(m), 1);
  if (pending === m) pending = null;
  if (selected === m) selected = null;
  persist(); renderMeas();
}
function persist() {
  var data = list().filter(function(m) { return m.b; }).map(function(m) { return [m.a.mesh.position.toArray(), m.b.mesh.position.toArray()]; });
  localStorage.setItem(mkey(), JSON.stringify(data));
}
function restore() {
  if (list().length) return;
  try {
    var saved = JSON.parse(localStorage.getItem(mkey()) || '[]');
    for (var i = 0; i < saved.length; i++) {
      var pair = saved[i];
      var m = addMeasurement(new THREE.Vector3(pair[0][0], pair[0][1], pair[0][2]));
      finishMeasurement(m, new THREE.Vector3(pair[1][0], pair[1][1], pair[1][2]));
    }
  } catch (e) {}
}
function setVisible(name, on) {
  var arr = sets[name] || [];
  for (var i = 0; i < arr.length; i++) {
    var m = arr[i];
    [m.a.mesh, m.b && m.b.mesh, m.line].forEach(function(o) { if (o) o.visible = on; });
    m.label.style.display = on ? '' : 'none';
  }
}
function switchModel(name) {
  for (var k in sets) setVisible(k, false);
  pending = null; selected = null;
  show(name); loadScale(); restore(); setVisible(name, true); renderMeas();
  showCalibBanner();
}

// ---- Calibration banner ----
function showCalibBanner() {
  var banner = document.getElementById('calibBanner');
  if (!calibrated() && current && !banner.dataset.dismissed) {
    banner.style.display = 'flex';
  } else {
    banner.style.display = 'none';
  }
}
document.getElementById('calibSkip').onclick = function() {
  var banner = document.getElementById('calibBanner');
  banner.dataset.dismissed = '1';
  banner.style.display = 'none';
};
document.querySelectorAll('#calibBanner button[data-ref]').forEach(function(btn) {
  btn.onclick = function() {
    var ref = btn.dataset.ref;
    document.getElementById('calibBanner').style.display = 'none';
    document.getElementById('calibBanner').dataset.dismissed = '1';
    setMeasuring(true);
    if (ref === 'door_h') {
      calibrationRef = { label: 'standard door height', meters: 80 * 0.0254 };
    } else if (ref === 'counter') {
      calibrationRef = { label: 'standard counter height', meters: 36 * 0.0254 };
    } else {
      calibrationRef = null;
    }
    renderMeas();
  };
});

// ---- Reference size modal (replaces prompt()) ----
var refModalTarget = null;
function showRefModal(measurement) {
  refModalTarget = measurement;
  document.getElementById('refOverlay').style.display = 'block';
  document.getElementById('refModal').style.display = 'block';
}
function hideRefModal() {
  document.getElementById('refOverlay').style.display = 'none';
  document.getElementById('refModal').style.display = 'none';
  refModalTarget = null;
}
function applyRefSize(meters) {
  if (!refModalTarget || !refModalTarget.dist) return;
  scale = meters / refModalTarget.dist;
  localStorage.setItem(skey(), String(scale));
  saveServerScale(current, scale);
  hideRefModal();
  showCalibBanner();
  renderMeas();
}
document.getElementById('refOverlay').onclick = hideRefModal;
document.querySelectorAll('#refModal .ref-btn').forEach(function(btn) {
  btn.onclick = function() {
    var inches = Number(btn.dataset.val);
    applyRefSize(inches * 0.0254);
  };
});
document.getElementById('customApply').onclick = function() {
  var val = Number(document.getElementById('customVal').value);
  var unit = document.getElementById('customUnit').value;
  if (!val || val <= 0) return;
  var meters = unit === 'in' ? val * 0.0254 : unit === 'ft' ? val * 0.3048 : val;
  applyRefSize(meters);
};

// ---- Measurement export ----
document.getElementById('measExport').onclick = function() {
  var lines = ['Boss PDX 3D Scan Measurements'];
  var cur = current && models[current];
  if (cur && cur.layout && cur.layout.data) {
    var L = cur.layout.data;
    var dims = (L.dimensions || []);
    if (dims.length) {
      lines.push('');
      lines.push('Auto-detected dimensions:');
      for (var i = 0; i < dims.length; i++) {
        var d = dims[i];
        var kind = d.kind === 'height' ? 'Height' : 'Width';
        lines.push('  ' + kind + ': ' + fmtDist(d.dist) + (d.conf < 0.5 ? ' (verify on site)' : ''));
      }
    }
  }
  var l = list().filter(function(m) { return m.b; });
  if (l.length) {
    lines.push('');
    lines.push('Manual measurements:');
    for (var i = 0; i < l.length; i++) {
      lines.push('  #' + (i + 1) + ': ' + fmtDist(l[i].dist));
    }
  }
  lines.push('');
  lines.push('Scale: ' + (calibrated() ? 'calibrated' : 'uncalibrated'));
  lines.push('Job: ' + jobId);
  var text = lines.join('\\n');
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(function() {
      var btn = document.getElementById('measExport');
      btn.textContent = 'Copied!';
      setTimeout(function() { btn.textContent = 'Copy'; }, 1500);
    });
  }
};

function renderMeas() {
  if (!measuring) { measInfo.style.display = 'none'; return; }
  measInfo.style.display = 'block';
  var l = list().filter(function(m) { return m.b; });
  var h = '<div style="color:#aaa;margin-bottom:4px">';
  if (calibrationRef) {
    h += 'Draw a line across the ' + calibrationRef.label + '. Click two points.';
  } else {
    h += 'Click two points to measure. Drag a yellow dot to move it. Click a row to select, Delete key removes it.';
    if (!calibrated()) h += ' Not in real units yet: use "set" on a line you know.';
  }
  h += '</div>';
  if (pending) h += '<div>Click the second point (Esc cancels)</div>';
  for (var i = 0; i < l.length; i++) {
    var m = l[i];
    h += '<div data-id="' + m.id + '" style="display:flex;gap:6px;align-items:center;padding:2px 4px;border-radius:4px;' + (m === selected ? 'background:#2a2400;' : '') + 'cursor:pointer"><span style="flex:1">#' + (i + 1) + ': <b>' + fmtDist(m.dist) + '</b></span><button data-set="' + m.id + '" title="Enter the real length of this line to calibrate">set</button><button data-del="' + m.id + '" title="Delete">x</button></div>';
  }
  measInfo.innerHTML = h;
  measInfo.querySelectorAll('[data-id]').forEach(function(el) {
    el.onclick = function(e) {
      var m = list().find(function(x) { return x.id === Number(el.dataset.id); });
      if (e.target.dataset.del) return removeMeasurement(m);
      if (e.target.dataset.set) { showRefModal(m); return; }
      selected = m; renderMeas();
    };
  });
}
function pickModel(ev) {
  var m = current && models[current];
  if (!m) return null;
  var r = renderer.domElement.getBoundingClientRect();
  rc.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
  rc.params.Points.threshold = m.size * 0.004;
  group.updateMatrixWorld(true);
  var hits = rc.intersectObject(m.object, false);
  if (!hits.length) return null;
  hits.sort(function(x, y) { return ((x.distanceToRay || 0) - (y.distanceToRay || 0)) || (x.distance - y.distance); });
  return hits[0].point.clone();
}
function pickMarker(ev) {
  var r = renderer.domElement.getBoundingClientRect();
  rc.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
  var meshes = [];
  var l = list();
  for (var i = 0; i < l.length; i++) { meshes.push(l[i].a.mesh); if (l[i].b) meshes.push(l[i].b.mesh); }
  var hits = rc.intersectObjects(meshes, false);
  if (!hits.length) return null;
  for (var i = 0; i < l.length; i++) if (l[i].a.mesh === hits[0].object || (l[i].b && l[i].b.mesh === hits[0].object)) return { m: l[i], mesh: hits[0].object };
  return null;
}
function updateOverlay() {
  updateLayoutLabels();
  var w = innerWidth, h = innerHeight, v = new THREE.Vector3();
  var l = list();
  for (var i = 0; i < l.length; i++) {
    var m = l[i];
    if (m.a) m.a.mesh.scale.setScalar(camera.position.distanceTo(m.a.mesh.position) * 0.008 * (m === selected ? 1.4 : 1));
    if (m.b) {
      m.b.mesh.scale.setScalar(camera.position.distanceTo(m.b.mesh.position) * 0.008 * (m === selected ? 1.4 : 1));
      v.copy(m.a.mesh.position).add(m.b.mesh.position).multiplyScalar(0.5).project(camera);
      m.label.style.display = v.z < 1 ? '' : 'none';
      m.label.style.left = ((v.x * 0.5 + 0.5) * w) + 'px';
      m.label.style.top = ((-v.y * 0.5 + 0.5) * h) + 'px';
      m.label.textContent = fmtDist(m.dist);
    } else m.label.style.display = 'none';
  }
}
function setMeasuring(on) {
  measuring = on;
  document.getElementById('measBtn').classList.toggle('on', on);
  renderer.domElement.style.cursor = on ? 'crosshair' : '';
  renderMeas();
}
document.getElementById('measBtn').onclick = function() { setMeasuring(!measuring); };
document.getElementById('measClear').onclick = function() {
  var l = list();
  if (!l.length || confirm('Delete all measurements on this view?')) {
    var copy = l.slice();
    for (var i = 0; i < copy.length; i++) removeMeasurement(copy[i]);
  }
};
document.getElementById('measUndo').onclick = function() {
  if (!undoStack.length) return;
  var id = undoStack.pop();
  var m = list().find(function(x) { return x.id === id; });
  if (m) removeMeasurement(m);
};
document.getElementById('unitSel').onchange = renderMeas;
var down = null;
renderer.domElement.addEventListener('pointerdown', function(e) {
  down = { x: e.clientX, y: e.clientY };
  if (!measuring || e.button !== 0) return;
  var hit = pickMarker(e);
  if (hit) { drag = hit; selected = hit.m; controls.enabled = false; renderer.domElement.setPointerCapture(e.pointerId); renderMeas(); }
}, true);
renderer.domElement.addEventListener('pointermove', function(e) {
  if (!drag) return;
  var p = pickModel(e);
  if (p) { drag.mesh.position.copy(p); updateLine(drag.m); renderMeas(); }
});
renderer.domElement.addEventListener('pointerup', function(e) {
  if (drag) {
    var moved = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4;
    var d = drag; drag = null; controls.enabled = true; down = null;
    if (!moved && pending && pending !== d.m) { finishMeasurement(pending, d.mesh.position.clone()); selected = pending; pending = null; }
    persist(); renderMeas();
    checkCalibrationRef();
    return;
  }
  if (!measuring || !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4 || e.button !== 0) return;
  var p = pickModel(e);
  if (!p) return;
  if (pending) {
    finishMeasurement(pending, p); selected = pending; pending = null; persist();
    checkCalibrationRef();
  }
  else { pending = addMeasurement(p); selected = pending; }
  renderMeas();
});

function checkCalibrationRef() {
  if (!calibrationRef) return;
  var l = list().filter(function(m) { return m.b; });
  if (!l.length) return;
  var last = l[l.length - 1];
  scale = calibrationRef.meters / last.dist;
  localStorage.setItem(skey(), String(scale));
  saveServerScale(current, scale);
  calibrationRef = null;
  showCalibBanner();
  renderMeas();
}

addEventListener('keydown', function(e) {
  if (e.key === 'Escape' && pending) removeMeasurement(pending);
  else if ((e.key === 'Delete' || e.key === 'Backspace') && selected && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) removeMeasurement(selected);
  else if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) {
    e.preventDefault();
    if (undoStack.length) {
      var id = undoStack.pop();
      var m = list().find(function(x) { return x.id === id; });
      if (m) removeMeasurement(m);
    }
  }
});

addEventListener('resize', function() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
(function loop() { requestAnimationFrame(loop); controls.update(); updateOverlay(); renderer.render(scene, camera); })();

// ---- Auto layout: detected planes + wall-to-wall dimensions ----
var PLANE_COLORS = { floor: 0x3ddc84, ceiling: 0xb48cff, wall: 0x4a9eff, other: 0x888888 };
var planesOn = false, dimsOn = false;
var layoutInfo = document.getElementById('layoutInfo');
function buildLayout(name, L) {
  var m = models[name];
  if (m.layout) { group.remove(m.layout.group); m.layout.dims.forEach(function(d) { d.label.remove(); }); m.layout = null; }
  if (!L || !L.planes) return;
  var g = new THREE.Group();
  g.position.copy(m.object.position);
  var planeObjs = [], dims = [];
  var V = function(a) { return new THREE.Vector3(a[0], a[1], a[2]); };
  for (var pi = 0; pi < L.planes.length; pi++) {
    var p = L.planes[pi];
    if (!p.boundary || p.boundary.length < 3) continue;
    var o = V(p.frame.origin), u = V(p.frame.u), v = V(p.frame.v);
    var pts = p.boundary.map(function(b) { return o.clone().addScaledVector(u, b[0]).addScaledVector(v, b[1]); });
    var pos = [];
    for (var ii = 1; ii < pts.length - 1; ii++) {
      var tri = [pts[0], pts[ii], pts[ii + 1]];
      for (var ti = 0; ti < 3; ti++) pos.push(tri[ti].x, tri[ti].y, tri[ti].z);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    var col = PLANE_COLORS[p.type] || PLANE_COLORS.other;
    var mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
    mesh.renderOrder = 5;
    var edge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.8 }));
    mesh.add(edge);
    mesh.visible = false;
    g.add(mesh); planeObjs.push(mesh);
  }
  for (var di = 0; di < (L.dimensions || []).length; di++) {
    var d = L.dimensions[di];
    if (!d.p0 || !d.p1) continue;
    var low = d.conf < 0.5;
    var geoD = new THREE.BufferGeometry().setFromPoints([V(d.p0), V(d.p1)]);
    var matD = low ? new THREE.LineDashedMaterial({ color: 0xff9f1a, dashSize: (L.scene_size || 1) * 0.01, gapSize: (L.scene_size || 1) * 0.008, depthTest: false })
                   : new THREE.LineBasicMaterial({ color: 0xff9f1a, depthTest: false });
    var ln = new THREE.Line(geoD, matD);
    if (low) ln.computeLineDistances();
    ln.renderOrder = 998; ln.frustumCulled = false; ln.visible = false;
    g.add(ln);
    var label = document.createElement('div');
    label.style.cssText = 'position:absolute;transform:translate(-50%,-130%);background:rgba(10,10,10,.85);color:#ff9f1a;border:1px solid #7a4d00;border-radius:5px;padding:1px 6px;font:600 12px -apple-system,sans-serif;white-space:nowrap;display:none';
    labelLayer.appendChild(label);
    dims.push({ d: d, ln: ln, label: label, mid: V(d.p0).add(V(d.p1)).multiplyScalar(0.5), low: low });
  }
  group.add(g);
  m.layout = { group: g, planes: planeObjs, dims: dims, data: L };
  syncLayout();
}
function syncLayout() {
  for (var k in models) {
    var m = models[k];
    if (!m.layout) continue;
    var here = k === current;
    m.layout.planes.forEach(function(o) { o.visible = here && planesOn; });
    m.layout.dims.forEach(function(x) { x.ln.visible = here && dimsOn; if (!(here && dimsOn)) x.label.style.display = 'none'; });
  }
  var cur = current && models[current];
  var has = !!(cur && cur.layout);
  ['planesBtn', 'dimsBtn'].forEach(function(id) {
    var b = document.getElementById(id);
    b.disabled = !has; b.title = has ? '' : 'No auto-analysis for this view yet';
  });
  document.getElementById('planesBtn').classList.toggle('on', planesOn && has);
  document.getElementById('dimsBtn').classList.toggle('on', dimsOn && has);
  document.getElementById('analyzeBtn').style.display = (cur && cur.isPoints && !has) ? '' : 'none';
  if (!has || !(planesOn || dimsOn)) { layoutInfo.style.display = 'none'; return; }
  var L = cur.layout.data;
  var countType = function(t) { return L.planes.filter(function(p) { return p.type === t; }).length; };
  var h = 'Detected: ' + countType('wall') + ' walls, ' + countType('floor') + ' floor, ' + countType('ceiling') + ' ceiling' + (L.manhattan ? ' (square room)' : '') + '.';
  h += ' Estimated, not for ordering materials.';
  if (!calibrated()) h += ' <b style="color:#ff9f1a">Not in real units yet:</b> use Measure, draw a line over something you know, then "set".';
  if (cur.layout.dims.some(function(x) { return x.low; })) h += ' Dashed lines are low confidence: verify on site.';
  var warnings = L.warnings || [];
  for (var wi = 0; wi < warnings.length; wi++) h += '<br>Note: ' + warnings[wi];
  layoutInfo.innerHTML = h; layoutInfo.style.display = 'block';
}
function updateLayoutLabels() {
  var cur = current && models[current];
  if (!cur || !cur.layout || !dimsOn) return;
  var w = innerWidth, h = innerHeight, v = new THREE.Vector3();
  for (var i = 0; i < cur.layout.dims.length; i++) {
    var x = cur.layout.dims[i];
    v.copy(x.mid); cur.layout.group.localToWorld(v); v.project(camera);
    x.label.style.display = v.z < 1 ? '' : 'none';
    x.label.style.left = ((v.x * 0.5 + 0.5) * w) + 'px';
    x.label.style.top = ((-v.y * 0.5 + 0.5) * h) + 'px';
    x.label.textContent = (x.d.kind === 'height' ? 'Height ' : '') + fmtDist(x.d.dist) + (x.low ? ' (verify)' : '');
  }
}
document.getElementById('planesBtn').onclick = function() { planesOn = !planesOn; syncLayout(); };
document.getElementById('dimsBtn').onclick = function() { dimsOn = !dimsOn; syncLayout(); };
async function loadLayouts(files) {
  var have = new Set(files.map(function(f) { return f.name; }));
  for (var name in models) {
    var mm = name.match(/^fused(_[0-9]+)?[.]ply$/);
    if (!mm) continue;
    var lname = 'layout' + (mm[1] || '') + '.json';
    if (!have.has(lname)) continue;
    try {
      var r = await fetch('/api/download/results/' + jobId + '/' + lname, { cache: 'no-store' });
      if (r.ok) buildLayout(name, await r.json());
    } catch (e) { console.warn('layout load failed', e); }
  }
}
document.getElementById('analyzeBtn').onclick = async function() {
  var b = document.getElementById('analyzeBtn');
  b.disabled = true; b.textContent = 'Analyzing...';
  try {
    var r = await fetch('/api/analyze/' + jobId, { method: 'POST' });
    var d = await r.json();
    if (!r.ok) throw new Error(d.error || 'HTTP ' + r.status);
    for (var i = 0; i < 120; i++) {
      await new Promise(function(res) { setTimeout(res, 5000); });
      var s = await (await fetch('/api/remesh-status/' + d.runpod_id)).json();
      if (s.status === 'COMPLETED') break;
      if (s.status === 'FAILED' || s.status === 'CANCELLED') throw new Error('analysis ' + s.status);
    }
    var files = (await (await fetch('/api/files/' + jobId)).json()).files;
    await loadLayouts(files);
    planesOn = dimsOn = true; syncLayout();
  } catch (e) { alert('Analysis failed: ' + e.message); }
  b.disabled = false; b.textContent = 'Run auto-analysis';
};

async function main() {
  var res = await fetch('/api/files/' + jobId);
  var data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error || 'Job not found');
  await fetchServerScales();
  var keys = {};
  for (var fi = 0; fi < data.files.length; fi++) {
    var f = data.files[fi];
    if (f.name.endsWith('.ply')) keys[f.name] = f.key;
  }
  var rooms = new Set();
  for (var name in keys) {
    var mm = name.match(/^fused(?:_(\\d+))?\\.ply$/);
    if (mm) rooms.add(Number(mm[1] || 0));
  }
  var multi = rooms.size > 1;
  var labels = {};
  var order = [];
  var suffix = function(i) { return i === 0 ? '' : '_' + i; };
  var roomNo = 0;
  var sorted = Array.from(rooms).sort(function(x, y) { return x - y; });
  for (var ri = 0; ri < sorted.length; ri++) {
    var idx = sorted[ri];
    roomNo++;
    var r = multi ? 'Room ' + roomNo + ': ' : '';
    var fusedName = 'fused' + suffix(idx) + '.ply';
    if (keys[fusedName]) { labels[fusedName] = r + 'dense points'; order.push(fusedName); }
  }
  if (!order.length) throw new Error('No PLY files found for this job (still processing?)');
  var loader = new PLYLoader();
  var tabs = document.getElementById('tabs');
  var first = true;
  for (var oi = 0; oi < order.length; oi++) {
    var oname = order[oi];
    var buf = await fetchBuffer('/api/download/' + keys[oname], labels[oname]);
    build(oname, loader.parse(buf));
    var b = document.createElement('button');
    b.textContent = labels[oname]; b.dataset.n = oname;
    b.onclick = (function(n) { return function() { switchModel(n); }; })(oname);
    tabs.appendChild(b);
    if (first) {
      first = false;
      switchModel(oname);
      loading.style.display = 'none';
      document.getElementById('panel').style.display = 'block';
    }
    fill.style.width = '0%';
  }
  show(current);
  await loadLayouts(data.files);
  if (Object.values(models).some(function(x) { return x.layout; })) { dimsOn = true; syncLayout(); }
}
main().catch(function(e) { errEl.textContent = e.message; loadmsg.textContent = 'Could not load model'; console.error(e); });
</script>
</body>
</html>`;
