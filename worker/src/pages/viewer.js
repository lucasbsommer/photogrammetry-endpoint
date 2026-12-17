export const VIEWER_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>3D Scan Viewer - Boss PDX</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{background:#000;color:#fff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;overflow:hidden}
#viewer-container{width:100vw;height:100vh;position:relative}
canvas{display:block}

/* Top bar */
.top-bar{position:fixed;top:0;left:0;right:0;height:48px;background:rgba(0,0,0,0.8);backdrop-filter:blur(10px);display:flex;align-items:center;padding:0 16px;z-index:100;gap:12px}
.top-bar .brand{font-weight:700;font-size:14px;color:#3b82f6}
.top-bar .job-name{font-size:13px;color:#aaa;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.top-bar button{background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.2);color:#fff;padding:6px 12px;border-radius:6px;font-size:12px;cursor:pointer;white-space:nowrap}
.top-bar button:hover{background:rgba(255,255,255,0.2)}
.top-bar button.active{background:#3b82f6;border-color:#3b82f6}

/* Loading overlay */
#loading{position:fixed;inset:0;background:#000;display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:200}
#loading .spinner{width:48px;height:48px;border:3px solid #333;border-top-color:#3b82f6;border-radius:50%;animation:spin 1s linear infinite}
#loading .msg{margin-top:16px;color:#aaa;font-size:14px}
@keyframes spin{to{transform:rotate(360deg)}}

/* Measurement panel */
.measure-panel{position:fixed;bottom:16px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,0.85);backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,0.15);border-radius:12px;padding:12px 20px;z-index:100;display:none;text-align:center;min-width:280px}
.measure-panel.visible{display:block}
.measure-panel .label{font-size:12px;color:#aaa;margin-bottom:4px}
.measure-panel .value{font-size:28px;font-weight:700;color:#3b82f6}
.measure-panel .unit{font-size:14px;color:#888;margin-left:4px}
.measure-panel .hint{font-size:11px;color:#666;margin-top:6px}

/* Calibration banner */
.calibration-banner{position:fixed;top:56px;left:50%;transform:translateX(-50%);background:rgba(59,130,246,0.15);border:1px solid rgba(59,130,246,0.3);border-radius:10px;padding:12px 20px;z-index:100;display:none;max-width:500px;text-align:center}
.calibration-banner.visible{display:block}
.calibration-banner .title{font-size:14px;font-weight:600;color:#3b82f6;margin-bottom:4px}
.calibration-banner .desc{font-size:12px;color:#aaa;margin-bottom:8px}
.calibration-banner .ref-objects{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}
.calibration-banner .ref-obj{background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.15);border-radius:6px;padding:6px 12px;font-size:12px;cursor:pointer;color:#ccc}
.calibration-banner .ref-obj:hover{background:rgba(59,130,246,0.2);border-color:#3b82f6;color:#fff}
.calibration-banner .custom-input{display:flex;gap:6px;margin-top:8px;justify-content:center}
.calibration-banner .custom-input input{background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.2);border-radius:4px;padding:4px 8px;width:80px;color:#fff;font-size:12px;text-align:center}
.calibration-banner .custom-input button{background:#3b82f6;border:none;color:#fff;padding:4px 10px;border-radius:4px;font-size:12px;cursor:pointer}

/* Info panel */
.info-panel{position:fixed;top:56px;right:16px;background:rgba(0,0,0,0.85);backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,0.1);border-radius:10px;padding:16px;z-index:100;display:none;width:240px;font-size:12px}
.info-panel.visible{display:block}
.info-panel h3{font-size:13px;margin-bottom:8px;color:#3b82f6}
.info-panel .row{display:flex;justify-content:space-between;padding:4px 0;color:#aaa}
.info-panel .row .val{color:#fff}

/* Model switcher */
.model-switcher{position:fixed;top:56px;left:16px;z-index:100;display:none;gap:6px}
.model-switcher.visible{display:flex}
.model-switcher button{background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.15);color:#aaa;padding:6px 12px;border-radius:6px;font-size:12px;cursor:pointer}
.model-switcher button.active{background:#3b82f6;border-color:#3b82f6;color:#fff}

/* Share link toast */
.toast{position:fixed;bottom:80px;left:50%;transform:translateX(-50%);background:#22c55e;color:#fff;padding:10px 20px;border-radius:8px;font-size:13px;display:none;z-index:200}
.toast.visible{display:block;animation:fadeout 3s forwards}
@keyframes fadeout{0%,70%{opacity:1}100%{opacity:0}}

/* Download menu */
.download-menu{position:fixed;top:48px;right:16px;background:rgba(0,0,0,0.9);border:1px solid rgba(255,255,255,0.15);border-radius:10px;padding:8px;z-index:150;display:none;min-width:180px}
.download-menu.visible{display:block}
.download-menu button{display:block;width:100%;text-align:left;background:none;border:none;color:#ccc;padding:8px 12px;border-radius:6px;font-size:13px;cursor:pointer}
.download-menu button:hover{background:rgba(255,255,255,0.1);color:#fff}
</style>
</head>
<body>
<div id="loading"><div class="spinner"></div><div class="msg">Loading 3D scan...</div></div>

<div class="top-bar">
  <span class="brand">Boss PDX</span>
  <span class="job-name" id="job-name">3D Scan</span>
  <button id="btn-measure" onclick="toggleMeasure()">Measure</button>
  <button id="btn-calibrate" onclick="toggleCalibrate()">Calibrate</button>
  <button id="btn-info" onclick="toggleInfo()">Info</button>
  <button id="btn-download" onclick="toggleDownload()">Download</button>
  <button id="btn-share" onclick="shareLink()">Share</button>
</div>

<div class="model-switcher" id="model-switcher"></div>

<div class="calibration-banner" id="calibration-banner">
  <div class="title">Set Scale Reference</div>
  <div class="desc">Click two points on a known object, then select its real size:</div>
  <div class="ref-objects">
    <div class="ref-obj" onclick="setRefSize(0.2032)">Standard Brick (8 in)</div>
    <div class="ref-obj" onclick="setRefSize(0.9144)">Yardstick (36 in)</div>
    <div class="ref-obj" onclick="setRefSize(2.032)">Standard Door (80 in)</div>
    <div class="ref-obj" onclick="setRefSize(0.3048)">Ruler (12 in)</div>
  </div>
  <div class="custom-input">
    <input type="number" id="custom-ref-size" placeholder="Custom" step="0.01" min="0">
    <select id="custom-ref-unit" style="background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.2);color:#fff;border-radius:4px;padding:4px;font-size:12px">
      <option value="m">meters</option>
      <option value="ft">feet</option>
      <option value="in">inches</option>
      <option value="cm">cm</option>
    </select>
    <button onclick="applyCustomRef()">Set</button>
  </div>
</div>

<div class="measure-panel" id="measure-panel">
  <div class="label">Distance</div>
  <div><span class="value" id="measure-value">0.00</span><span class="unit" id="measure-unit">m</span></div>
  <div class="hint" id="measure-hint">Click two points to measure</div>
</div>

<div class="info-panel" id="info-panel">
  <h3>Scan Info</h3>
  <div class="row"><span>Points</span><span class="val" id="info-points">-</span></div>
  <div class="row"><span>Models</span><span class="val" id="info-models">-</span></div>
  <div class="row"><span>Scale</span><span class="val" id="info-scale">uncalibrated</span></div>
  <div class="row"><span>Format</span><span class="val" id="info-format">PLY</span></div>
</div>

<div class="download-menu" id="download-menu">
  <button onclick="downloadFile('fused.ply')">Point Cloud (.ply)</button>
  <button onclick="downloadFile('sparse.ply')">Sparse Cloud (.ply)</button>
  <button onclick="downloadFile('fused.obj')">Mesh (.obj)</button>
  <button onclick="downloadFile('fused.glb')">glTF Binary (.glb)</button>
</div>

<div class="toast" id="toast">Link copied to clipboard!</div>

<div id="viewer-container"></div>

<script type="importmap">
{
  "imports": {
    "three": "https://cdn.jsdelivr.net/npm/three@0.164.1/build/three.module.js",
    "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.164.1/examples/jsm/"
  }
}
</script>
<script type="module">
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';

const container = document.getElementById('viewer-container');
const loading = document.getElementById('loading');
const loadMsg = loading.querySelector('.msg');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x111111);
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.01, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
container.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.1;

scene.add(new THREE.AmbientLight(0xffffff, 0.6));
const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
dirLight.position.set(5, 10, 7);
scene.add(dirLight);

// State
let jobId = '';
let currentModel = null;
let models = [];
let scaleFactor = null;
let measuring = false;
let calibrating = false;
let measurePoints = [];
let measureLine = null;
let measureMarkers = [];
let raycaster = new THREE.Raycaster();
raycaster.params.Points.threshold = 0.02;
let mouse = new THREE.Vector2();

// Extract job ID from URL
const pathMatch = window.location.pathname.match(/\\/view\\/([0-9a-f-]{36})/);
jobId = pathMatch ? pathMatch[1] : '';

async function init() {
  if (!jobId) {
    loadMsg.textContent = 'Demo mode - no scan loaded';
    return;
  }

  document.getElementById('job-name').textContent = 'Scan ' + jobId.substring(0, 8);

  try {
    loadMsg.textContent = 'Fetching scan info...';
    const filesResp = await fetch('/api/files/' + jobId);
    if (!filesResp.ok) throw new Error('Scan not found');
    const filesData = await filesResp.json();
    const fileNames = (filesData.files || []).map(function(f) { return f.name; });

    // Find fused PLY files (multi-model support)
    const fusedFiles = fileNames.filter(function(n) { return /^fused(_\\d+)?\\.ply$/.test(n); });
    if (fusedFiles.length === 0 && fileNames.includes('sparse.ply')) {
      fusedFiles.push('sparse.ply');
    }
    if (fusedFiles.length === 0) {
      loadMsg.textContent = 'No point cloud found for this scan.';
      return;
    }

    // Load scale if saved
    try {
      const scaleResp = await fetch('/api/scale/' + jobId);
      if (scaleResp.ok) {
        const scaleData = await scaleResp.json();
        if (scaleData.scales && scaleData.scales['fused.ply']) {
          scaleFactor = parseFloat(scaleData.scales['fused.ply']);
          document.getElementById('info-scale').textContent = scaleFactor.toFixed(4) + ' m/unit';
        }
      }
    } catch (e) { /* ignore */ }

    // Show model switcher if multiple
    if (fusedFiles.length > 1) {
      const switcher = document.getElementById('model-switcher');
      switcher.classList.add('visible');
      fusedFiles.forEach(function(name, i) {
        var btn = document.createElement('button');
        btn.textContent = 'Room ' + (i + 1);
        btn.onclick = function() { loadModel(name, i); };
        if (i === 0) btn.classList.add('active');
        switcher.appendChild(btn);
      });
    }

    document.getElementById('info-models').textContent = String(fusedFiles.length);

    // Load first model
    await loadModel(fusedFiles[0], 0);
    loading.style.display = 'none';

  } catch (err) {
    loadMsg.textContent = 'Error: ' + err.message;
  }
}

async function loadModel(filename, index) {
  loadMsg.textContent = 'Loading ' + filename + '...';
  loading.style.display = 'flex';

  // Remove old model
  if (currentModel) {
    scene.remove(currentModel);
    currentModel.geometry.dispose();
    if (currentModel.material) currentModel.material.dispose();
  }

  const url = '/api/download/results/' + jobId + '/' + filename;

  try {
    const loader = new PLYLoader();
    const geometry = await new Promise(function(resolve, reject) {
      loader.load(url, resolve, function(prog) {
        if (prog.total) {
          var pct = Math.round(prog.loaded / prog.total * 100);
          loadMsg.textContent = 'Loading ' + filename + '... ' + pct + '%';
        }
      }, reject);
    });

    geometry.computeVertexNormals();

    var material;
    if (geometry.hasAttribute('color')) {
      material = new THREE.PointsMaterial({ size: 0.005, vertexColors: true, sizeAttenuation: true });
    } else {
      material = new THREE.PointsMaterial({ size: 0.005, color: 0x3b82f6, sizeAttenuation: true });
    }

    var points = new THREE.Points(geometry, material);
    scene.add(points);
    currentModel = points;

    // Center camera
    geometry.computeBoundingBox();
    var box = geometry.boundingBox;
    var center = new THREE.Vector3();
    box.getCenter(center);
    var size = new THREE.Vector3();
    box.getSize(size);
    var maxDim = Math.max(size.x, size.y, size.z);
    camera.position.copy(center);
    camera.position.z += maxDim * 1.5;
    controls.target.copy(center);
    controls.update();

    var pointCount = geometry.attributes.position.count;
    document.getElementById('info-points').textContent = pointCount.toLocaleString();

    // Update model switcher buttons
    var btns = document.querySelectorAll('.model-switcher button');
    btns.forEach(function(b, i) { b.classList.toggle('active', i === index); });

    models[index] = points;
    loading.style.display = 'none';

  } catch (err) {
    loadMsg.textContent = 'Failed to load model: ' + err.message;
  }
}

// Measurement system
function toggleMeasure() {
  measuring = !measuring;
  calibrating = false;
  document.getElementById('btn-measure').classList.toggle('active', measuring);
  document.getElementById('btn-calibrate').classList.remove('active');
  document.getElementById('calibration-banner').classList.remove('visible');
  document.getElementById('measure-panel').classList.toggle('visible', measuring);
  if (measuring) {
    clearMeasurement();
    document.getElementById('measure-hint').textContent = 'Click first point';
    renderer.domElement.style.cursor = 'crosshair';
  } else {
    clearMeasurement();
    renderer.domElement.style.cursor = 'default';
  }
}

function toggleCalibrate() {
  calibrating = !calibrating;
  measuring = calibrating;
  document.getElementById('btn-calibrate').classList.toggle('active', calibrating);
  document.getElementById('btn-measure').classList.toggle('active', calibrating);
  document.getElementById('calibration-banner').classList.toggle('visible', calibrating);
  document.getElementById('measure-panel').classList.toggle('visible', calibrating);
  if (calibrating) {
    clearMeasurement();
    document.getElementById('measure-hint').textContent = 'Click two points on a known object';
    renderer.domElement.style.cursor = 'crosshair';
  } else {
    clearMeasurement();
    renderer.domElement.style.cursor = 'default';
  }
}

function clearMeasurement() {
  measurePoints = [];
  if (measureLine) { scene.remove(measureLine); measureLine = null; }
  measureMarkers.forEach(function(m) { scene.remove(m); });
  measureMarkers = [];
  document.getElementById('measure-value').textContent = '0.00';
}

function addMeasurePoint(point) {
  var marker = new THREE.Mesh(
    new THREE.SphereGeometry(0.01, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xef4444 })
  );
  marker.position.copy(point);
  scene.add(marker);
  measureMarkers.push(marker);
  measurePoints.push(point.clone());

  if (measurePoints.length === 2) {
    // Draw line
    var lineGeo = new THREE.BufferGeometry().setFromPoints(measurePoints);
    var lineMat = new THREE.LineBasicMaterial({ color: 0xef4444, linewidth: 2 });
    measureLine = new THREE.Line(lineGeo, lineMat);
    scene.add(measureLine);

    var dist = measurePoints[0].distanceTo(measurePoints[1]);
    if (scaleFactor) {
      dist *= scaleFactor;
    }
    updateMeasureDisplay(dist);

    if (calibrating) {
      document.getElementById('measure-hint').textContent = 'Now select the real size above';
    } else {
      document.getElementById('measure-hint').textContent = 'Click to start new measurement';
    }
  } else {
    document.getElementById('measure-hint').textContent = 'Click second point';
  }
}

function updateMeasureDisplay(dist) {
  var display = dist;
  var unit = 'm';
  if (!scaleFactor) {
    unit = 'units';
  } else if (dist < 0.01) {
    display = dist * 1000;
    unit = 'mm';
  } else if (dist < 1) {
    display = dist * 100;
    unit = 'cm';
  } else if (dist > 100) {
    display = dist;
    unit = 'm';
  }
  document.getElementById('measure-value').textContent = display.toFixed(2);
  document.getElementById('measure-unit').textContent = unit;
}

// Calibration
function setRefSize(realSizeMeters) {
  if (measurePoints.length !== 2) return;
  var rawDist = measurePoints[0].distanceTo(measurePoints[1]);
  if (rawDist < 0.0001) return;
  scaleFactor = realSizeMeters / rawDist;
  document.getElementById('info-scale').textContent = scaleFactor.toFixed(4) + ' m/unit';
  updateMeasureDisplay(realSizeMeters);
  saveScale();
  calibrating = false;
  document.getElementById('btn-calibrate').classList.remove('active');
  document.getElementById('calibration-banner').classList.remove('visible');
  document.getElementById('measure-hint').textContent = 'Scale set! Click to measure';
}

function applyCustomRef() {
  var val = parseFloat(document.getElementById('custom-ref-size').value);
  if (!val || val <= 0) return;
  var unit = document.getElementById('custom-ref-unit').value;
  var meters = val;
  if (unit === 'ft') meters = val * 0.3048;
  else if (unit === 'in') meters = val * 0.0254;
  else if (unit === 'cm') meters = val / 100;
  setRefSize(meters);
}

async function saveScale() {
  if (!jobId || !scaleFactor) return;
  try {
    await fetch('/api/scale/' + jobId, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scales: { 'fused.ply': scaleFactor } })
    });
  } catch (e) { /* silent */ }
}

// Click handler for measurement
renderer.domElement.addEventListener('click', function(event) {
  if (!measuring || !currentModel) return;

  if (measurePoints.length >= 2) {
    clearMeasurement();
    document.getElementById('measure-hint').textContent = 'Click first point';
    return;
  }

  mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
  mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

  raycaster.setFromCamera(mouse, camera);
  var intersects = raycaster.intersectObject(currentModel);
  if (intersects.length > 0) {
    addMeasurePoint(intersects[0].point);
  }
});

// UI toggles
function toggleInfo() {
  document.getElementById('info-panel').classList.toggle('visible');
}

function toggleDownload() {
  document.getElementById('download-menu').classList.toggle('visible');
}

function downloadFile(filename) {
  if (!jobId) return;
  window.open('/api/download/results/' + jobId + '/' + filename, '_blank');
  document.getElementById('download-menu').classList.remove('visible');
}

async function shareLink() {
  if (!jobId) return;
  var shareUrl = window.location.origin + '/view/' + jobId;
  try {
    await navigator.clipboard.writeText(shareUrl);
    var toast = document.getElementById('toast');
    toast.classList.add('visible');
    setTimeout(function() { toast.classList.remove('visible'); }, 3000);
  } catch (e) {
    prompt('Share link:', shareUrl);
  }
}

// Expose to onclick handlers
window.toggleMeasure = toggleMeasure;
window.toggleCalibrate = toggleCalibrate;
window.toggleInfo = toggleInfo;
window.toggleDownload = toggleDownload;
window.downloadFile = downloadFile;
window.shareLink = shareLink;
window.setRefSize = setRefSize;
window.applyCustomRef = applyCustomRef;

// Resize
window.addEventListener('resize', function() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Animate
function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}
animate();
init();
</script>
</body>
</html>`;
