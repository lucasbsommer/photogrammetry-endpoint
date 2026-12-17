export const UPLOAD_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Upload - Boss PDX Scans</title>
<style>
* { margin: 0; padding: 0; box-sizing: border-box; }
body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #0a0a0a; color: #e0e0e0; min-height: 100vh; }
a { color: #4a9eff; text-decoration: none; }
a:hover { text-decoration: underline; }
nav { display: flex; align-items: center; justify-content: space-between; padding: 14px 24px; border-bottom: 1px solid #1a1a1a; }
nav .logo { font-size: 1.1rem; font-weight: 700; color: #fff; }
nav .links { display: flex; gap: 16px; font-size: 0.9rem; }
.wrap { max-width: 600px; margin: 0 auto; padding: 2rem 1.2rem 4rem; }
h1 { font-size: 1.4rem; color: #fff; margin-bottom: 0.4rem; }
.sub { color: #888; font-size: 0.92rem; margin-bottom: 1.5rem; }

/* Tips */
.tips-toggle { display: flex; align-items: center; gap: 6px; background: none; border: 1px solid #222; border-radius: 8px; padding: 10px 14px; color: #ccc; font-size: 0.88rem; cursor: pointer; width: 100%; margin-bottom: 12px; }
.tips-toggle .arrow { transition: transform 0.2s; font-size: 0.7rem; }
.tips-toggle.open .arrow { transform: rotate(90deg); }
.tips-box { display: none; background: #111; border: 1px solid #222; border-radius: 10px; padding: 14px 16px; margin-bottom: 1.2rem; }
.tips-box.show { display: block; }
.tips-box ul { padding-left: 1.2rem; list-style: disc; }
.tips-box li { color: #aaa; font-size: 0.85rem; line-height: 1.7; }
.tips-box li b { color: #ccc; }

/* Dropzone */
.dropzone { border: 2px dashed #333; border-radius: 12px; padding: 3rem 2rem; text-align: center; cursor: pointer; transition: all 0.2s; }
.dropzone:hover, .dropzone.dragover { border-color: #4a9eff; background: rgba(74,158,255,0.05); }
.dropzone .icon { font-size: 2.5rem; margin-bottom: 0.5rem; }
.dropzone p { color: #888; margin-top: 0.5rem; font-size: 0.85rem; }
input[type="file"] { display: none; }

/* Warnings */
.warnings { margin-top: 1rem; display: none; }
.warn-item { background: #2a2000; border: 1px solid #554400; border-radius: 8px; padding: 10px 14px; margin-bottom: 8px; font-size: 0.85rem; color: #ffcc00; display: flex; align-items: center; gap: 8px; }
.warn-item .wi { flex-shrink: 0; }
.warn-actions { display: flex; gap: 10px; margin-top: 10px; }
.warn-actions button { padding: 8px 18px; border-radius: 8px; font-size: 0.88rem; cursor: pointer; border: none; }
.btn-proceed { background: #4a9eff; color: #fff; }
.btn-cancel { background: #222; color: #ccc; border: 1px solid #333 !important; }
.block-msg { background: #2a0000; border-color: #550000; color: #ff6b6b; }

/* Progress */
.progress-wrap { display: none; margin-top: 1.5rem; }
.progress-bar { background: #1a1a1a; border-radius: 8px; overflow: hidden; height: 8px; }
.progress-fill { height: 100%; background: #4a9eff; border-radius: 8px; transition: width 0.3s; width: 0%; }
.status { margin-top: 1rem; font-size: 0.9rem; color: #aaa; }
.status.error { color: #ff6b6b; }
.status.success { color: #51cf66; }

/* Result */
.result { display: none; margin-top: 1.5rem; padding: 1.5rem; background: #111; border-radius: 12px; border: 1px solid #222; }
.result h3 { color: #fff; margin-bottom: 0.5rem; font-size: 1rem; }
.result p { color: #aaa; font-size: 0.85rem; line-height: 1.6; }
.job-id { font-family: monospace; background: #1a1a1a; padding: 2px 6px; border-radius: 4px; font-size: 0.85rem; }
.btn-dash { display: inline-block; margin-top: 12px; background: #4a9eff; color: #fff; padding: 10px 22px; border-radius: 8px; font-weight: 600; font-size: 0.9rem; }

@media (max-width: 500px) {
  .wrap { padding: 1.2rem 1rem 3rem; }
  .dropzone { padding: 2rem 1rem; }
}
</style>
</head>
<body>
<nav>
  <span class="logo">Boss PDX</span>
  <div class="links"><a href="/dashboard">Dashboard</a></div>
</nav>
<div class="wrap">
  <h1>Upload a Video</h1>
  <p class="sub">Record a room with your phone and we will build a 3D model you can measure.</p>

  <button class="tips-toggle" id="tipsToggle">
    <span class="arrow">&#9654;</span> Recording tips for best results
  </button>
  <div class="tips-box" id="tipsBox">
    <ul>
      <li><b>Length:</b> 30 seconds to 5 minutes is ideal. Under 15 seconds usually fails.</li>
      <li><b>Movement:</b> Walk slowly so each frame overlaps at least 60% with the last.</li>
      <li><b>Lighting:</b> Even lighting works best. Avoid strong shadows or bright windows.</li>
      <li><b>Coverage:</b> Film all walls from floor to ceiling. Walk the full perimeter.</li>
      <li><b>Stability:</b> Hold your phone vertically at a steady pace. No tripod needed.</li>
    </ul>
  </div>

  <div class="dropzone" id="dropzone">
    <div class="icon">&#128249;</div>
    <strong>Drop your video here</strong>
    <p>or click to browse. MP4, MOV, WEBM up to 500 MB.</p>
  </div>

  <div class="warnings" id="warnings"></div>

  <div class="progress-wrap" id="progressWrap">
    <div class="progress-bar"><div class="progress-fill" id="progressFill"></div></div>
    <div class="status" id="status">Preparing upload...</div>
  </div>

  <div class="result" id="result"></div>
</div>
<script>
(function() {
  var dropzone = document.getElementById('dropzone');
  var progressWrap = document.getElementById('progressWrap');
  var progressFill = document.getElementById('progressFill');
  var statusEl = document.getElementById('status');
  var resultEl = document.getElementById('result');
  var warningsEl = document.getElementById('warnings');
  var tipsToggle = document.getElementById('tipsToggle');
  var tipsBox = document.getElementById('tipsBox');
  var fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm';

  var pendingFile = null;
  var ALLOWED = ['video/mp4', 'video/quicktime', 'video/webm'];

  tipsToggle.addEventListener('click', function() {
    tipsToggle.classList.toggle('open');
    tipsBox.classList.toggle('show');
  });

  dropzone.addEventListener('click', function() { fileInput.click(); });
  dropzone.addEventListener('dragover', function(e) { e.preventDefault(); dropzone.classList.add('dragover'); });
  dropzone.addEventListener('dragleave', function() { dropzone.classList.remove('dragover'); });
  dropzone.addEventListener('drop', function(e) { e.preventDefault(); dropzone.classList.remove('dragover'); if (e.dataTransfer.files.length) validateFile(e.dataTransfer.files[0]); });
  fileInput.addEventListener('change', function() { if (fileInput.files.length) validateFile(fileInput.files[0]); });

  function validateFile(file) {
    var issues = [];
    var blocked = false;
    pendingFile = file;

    // Format check
    var ext = file.name.split('.').pop().toLowerCase();
    if (ALLOWED.indexOf(file.type) === -1 && ['mp4','mov','webm'].indexOf(ext) === -1) {
      issues.push({ text: 'Unsupported format. Please use MP4, MOV, or WEBM.', block: true });
      blocked = true;
    }

    // Size checks
    if (file.size > 500 * 1024 * 1024) {
      issues.push({ text: 'File is over 500 MB. Please use a shorter or more compressed video.', block: true });
      blocked = true;
    }
    if (file.size < 1024 * 1024) {
      issues.push({ text: 'File is under 1 MB, which is very small for a room video.', block: false });
    }

    // Duration and resolution check via video element
    var video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.onloadedmetadata = function() {
      URL.revokeObjectURL(video.src);
      var dur = video.duration;
      var w = video.videoWidth;
      var h = video.videoHeight;

      if (dur < 15) {
        issues.push({ text: 'Video is only ' + Math.round(dur) + ' seconds. We recommend at least 30 seconds for good results.', block: false });
      }
      if (dur > 600) {
        issues.push({ text: 'Video is over 10 minutes. Longer videos take much longer to process and may time out.', block: false });
      }
      if (w > 0 && h > 0 && Math.max(w, h) < 720) {
        issues.push({ text: 'Resolution is ' + w + 'x' + h + ', which is below 720p. Quality may be limited.', block: false });
      }

      showValidation(issues, blocked);
    };
    video.onerror = function() {
      URL.revokeObjectURL(video.src);
      showValidation(issues, blocked);
    };
    video.src = URL.createObjectURL(file);

    if (blocked && issues.length) {
      showValidation(issues, blocked);
    }
  }

  function showValidation(issues, blocked) {
    if (!issues.length) {
      uploadFile(pendingFile);
      return;
    }

    var html = '';
    for (var i = 0; i < issues.length; i++) {
      var cls = issues[i].block ? 'warn-item block-msg' : 'warn-item';
      html += '<div class="' + cls + '"><span class="wi">' + (issues[i].block ? '&#10060;' : '&#9888;&#65039;') + '</span> ' + issues[i].text + '</div>';
    }

    if (!blocked) {
      html += '<div class="warn-actions">';
      html += '<button class="btn-proceed" id="proceedBtn">Upload anyway</button>';
      html += '<button class="btn-cancel" id="cancelBtn">Choose another file</button>';
      html += '</div>';
    } else {
      html += '<div class="warn-actions">';
      html += '<button class="btn-cancel" id="cancelBtn">Choose another file</button>';
      html += '</div>';
    }

    warningsEl.innerHTML = html;
    warningsEl.style.display = 'block';

    var proceedBtn = document.getElementById('proceedBtn');
    var cancelBtn = document.getElementById('cancelBtn');
    if (proceedBtn) {
      proceedBtn.addEventListener('click', function() {
        warningsEl.style.display = 'none';
        uploadFile(pendingFile);
      });
    }
    if (cancelBtn) {
      cancelBtn.addEventListener('click', function() {
        warningsEl.style.display = 'none';
        pendingFile = null;
        fileInput.value = '';
      });
    }
  }

  function uploadFile(file) {
    if (!file) return;
    dropzone.style.display = 'none';
    warningsEl.style.display = 'none';
    progressWrap.style.display = 'block';
    statusEl.className = 'status';
    statusEl.textContent = 'Uploading video...';
    progressFill.style.width = '0%';

    var xhr = new XMLHttpRequest();
    xhr.upload.addEventListener('progress', function(e) {
      if (e.lengthComputable) {
        var pct = Math.round(e.loaded / e.total * 100);
        progressFill.style.width = pct + '%';
        statusEl.textContent = 'Uploading... ' + pct + '%';
      }
    });

    xhr.onload = function() {
      if (xhr.status >= 200 && xhr.status < 300) {
        var data = JSON.parse(xhr.responseText);
        statusEl.className = 'status success';
        statusEl.textContent = 'Upload complete. Processing started.';
        resultEl.style.display = 'block';
        resultEl.innerHTML = '<h3>Processing submitted</h3>'
          + '<p>Job ID: <span class="job-id">' + data.job_id + '</span></p>'
          + '<p style="margin-top:0.5rem">Your video is being processed into a 3D model. This typically takes 20 to 60 minutes depending on video length.</p>'
          + '<p style="margin-top:0.5rem">We will email you when it is ready.</p>'
          + '<a class="btn-dash" href="/dashboard">Go to Dashboard</a>';
      } else {
        var msg = 'Upload failed';
        try { msg = JSON.parse(xhr.responseText).error || msg; } catch(e) {}
        showError(msg);
      }
    };

    xhr.onerror = function() { showError('Network error. Please check your connection and try again.'); };

    xhr.open('POST', '/api/upload');
    xhr.setRequestHeader('X-Filename', encodeURIComponent(file.name));
    xhr.setRequestHeader('Content-Type', file.type || 'video/mp4');
    xhr.send(file);
  }

  function showError(msg) {
    statusEl.className = 'status error';
    statusEl.textContent = msg;
    // Show dropzone again after a moment
    setTimeout(function() { dropzone.style.display = 'block'; }, 2000);
  }
})();
</script>
</body>
</html>`;
