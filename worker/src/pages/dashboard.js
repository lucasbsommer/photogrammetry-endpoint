export const DASHBOARD_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Boss PDX - Dashboard</title>
<style>
* { margin: 0; padding: 0; box-sizing: border-box; }
body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #0a0a0a; color: #e0e0e0; min-height: 100vh; }
a { color: #4a9eff; text-decoration: none; }
a:hover { text-decoration: underline; }

/* Nav */
.nav { display: flex; align-items: center; justify-content: space-between; padding: 14px 24px; border-bottom: 1px solid #1a1a1a; background: #0f0f0f; }
.nav-left { display: flex; align-items: center; gap: 16px; }
.nav-logo { font-size: 1.1rem; font-weight: 700; color: #fff; }
.nav-right { display: flex; align-items: center; gap: 14px; font-size: 0.88rem; }
.nav-email { color: #888; }
.btn { display: inline-flex; align-items: center; gap: 6px; background: #4a9eff; color: #fff; border: none; border-radius: 8px; padding: 8px 16px; font-size: 0.88rem; font-weight: 600; cursor: pointer; text-decoration: none; }
.btn:hover { background: #3b8de6; text-decoration: none; }
.btn-outline { background: transparent; border: 1px solid #333; color: #ccc; }
.btn-outline:hover { border-color: #4a9eff; color: #fff; background: rgba(74,158,255,0.08); }
.btn-sm { padding: 5px 12px; font-size: 0.82rem; }
.btn-danger { background: transparent; border: 1px solid #444; color: #ff6b6b; }
.btn-danger:hover { border-color: #ff6b6b; background: rgba(255,107,107,0.08); }

/* Content */
.container { max-width: 860px; margin: 0 auto; padding: 24px 20px; }

/* Credits bar */
.credits-bar { display: flex; align-items: center; justify-content: space-between; background: #111; border: 1px solid #1e1e1e; border-radius: 10px; padding: 14px 18px; margin-bottom: 24px; }
.credits-info { font-size: 0.92rem; color: #aaa; }
.credits-info strong { color: #fff; font-size: 1.1rem; }

/* Scan cards */
.section-title { font-size: 1rem; color: #fff; margin-bottom: 14px; }
.scan-list { display: flex; flex-direction: column; gap: 10px; }
.scan-card { display: flex; align-items: center; justify-content: space-between; gap: 12px; background: #111; border: 1px solid #1e1e1e; border-radius: 10px; padding: 14px 18px; }
.scan-info { flex: 1; min-width: 0; }
.scan-name { font-weight: 600; color: #fff; font-size: 0.92rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.scan-meta { font-size: 0.8rem; color: #666; margin-top: 4px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.scan-actions { display: flex; gap: 8px; flex-shrink: 0; }

/* Status badges */
.badge { display: inline-block; font-size: 0.75rem; font-weight: 600; padding: 2px 8px; border-radius: 6px; text-transform: uppercase; letter-spacing: 0.03em; }
.badge-complete { background: rgba(81,207,102,0.12); color: #51cf66; }
.badge-processing { background: rgba(255,193,7,0.12); color: #ffc107; }
.badge-failed { background: rgba(255,107,107,0.12); color: #ff6b6b; }
.badge-queued { background: rgba(136,136,136,0.12); color: #888; }

/* Stage progress */
.stage-text { font-size: 0.78rem; color: #ffc107; }

/* Empty state */
.empty { text-align: center; padding: 60px 20px; color: #555; }
.empty-icon { font-size: 2.5rem; margin-bottom: 12px; }
.empty p { margin-bottom: 16px; }

/* Loading */
.loading { text-align: center; padding: 60px 20px; color: #555; }

/* Modal overlay */
.modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.7); display: flex; align-items: center; justify-content: center; z-index: 100; }
.modal { background: #151515; border: 1px solid #222; border-radius: 14px; padding: 28px 24px; max-width: 440px; width: 90%; }
.modal h2 { color: #fff; font-size: 1.15rem; margin-bottom: 14px; }
.modal p { color: #aaa; font-size: 0.9rem; line-height: 1.6; margin-bottom: 10px; }
.modal ul { color: #aaa; font-size: 0.88rem; line-height: 1.7; padding-left: 20px; margin-bottom: 18px; }
.modal .btn { width: 100%; justify-content: center; padding: 11px 20px; }

/* Share popup */
.share-popup { position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%); background: #1a1a1a; border: 1px solid #333; border-radius: 10px; padding: 12px 18px; z-index: 50; display: flex; align-items: center; gap: 10px; box-shadow: 0 8px 24px rgba(0,0,0,0.5); }
.share-popup input { background: #0a0a0a; border: 1px solid #333; border-radius: 6px; color: #fff; padding: 6px 10px; font-size: 0.82rem; width: 320px; }
.share-popup .close { cursor: pointer; color: #666; font-size: 1rem; padding: 4px; }

/* Responsive */
@media (max-width: 600px) {
  .scan-card { flex-direction: column; align-items: flex-start; }
  .scan-actions { width: 100%; }
  .scan-actions .btn { flex: 1; justify-content: center; }
  .credits-bar { flex-direction: column; gap: 10px; align-items: flex-start; }
  .share-popup input { width: 200px; }
}
</style>
</head>
<body>
<nav class="nav">
  <div class="nav-left">
    <a href="/" class="nav-logo">Boss PDX</a>
  </div>
  <div class="nav-right">
    <span class="nav-email" id="navEmail"></span>
    <a href="/upload" class="btn btn-sm">Upload</a>
    <a href="/cdn-cgi/access/logout" class="btn-outline btn-sm btn" style="font-weight:400">Log out</a>
  </div>
</nav>

<div class="container">
  <div class="credits-bar" id="creditsBar" style="display:none">
    <div class="credits-info">Credits: <strong id="creditCount">-</strong></div>
    <button class="btn btn-sm btn-outline" id="buyBtn">Buy credits</button>
  </div>

  <div class="loading" id="loadingEl">Loading your scans...</div>

  <div id="content" style="display:none">
    <h2 class="section-title">Your scans</h2>
    <div class="scan-list" id="scanList"></div>
  </div>
</div>

<div class="modal-overlay" id="onboardModal" style="display:none">
  <div class="modal">
    <h2>Welcome! Let's create your first 3D scan.</h2>
    <p>Record a short video walking through the space and upload it. We will build a 3D model you can measure and share.</p>
    <p><strong>Tips for a good scan:</strong></p>
    <ul>
      <li>Walk slowly with steady, smooth movement</li>
      <li>Keep good, even lighting (avoid dark rooms)</li>
      <li>Cover the full space: walls, floor, ceiling</li>
      <li>Record for at least 30 seconds</li>
      <li>Overlap your path so frames connect well</li>
    </ul>
    <button class="btn" id="onboardDismiss">Got it, let's go</button>
  </div>
</div>

<div class="share-popup" id="sharePopup" style="display:none">
  <input type="text" id="shareUrl" readonly>
  <button class="btn btn-sm" id="shareCopy">Copy</button>
  <span class="close" id="shareClose">x</span>
</div>

<script>
var state = { user: null, credits: null, jobs: [] };
var pollTimer = null;

var STAGE_LABELS = {
  downloading_video: 'Downloading video',
  extracting_frames: 'Extracting frames',
  running_sfm: 'Building structure',
  running_dense_reconstruction: 'Building 3D model',
  'running_dense_reconstruction_1_of_1': 'Building 3D model',
  uploading_results: 'Uploading results',
  sfm_complete: 'Structure complete',
  quality_check: 'Checking video quality'
};

function formatStage(stage) {
  if (!stage) return 'Processing';
  if (STAGE_LABELS[stage]) return STAGE_LABELS[stage];
  var m = stage.match(/running_dense_reconstruction_(\\d+)_of_(\\d+)/);
  if (m) return 'Building room ' + m[1] + ' of ' + m[2];
  return stage.replace(/_/g, ' ');
}

function formatDate(iso) {
  if (!iso) return '';
  var d = new Date(iso);
  var now = new Date();
  var diff = now - d;
  if (diff < 60000) return 'just now';
  if (diff < 3600000) return Math.floor(diff / 60000) + 'm ago';
  if (diff < 86400000) return Math.floor(diff / 3600000) + 'h ago';
  return d.toLocaleDateString();
}

function statusBadge(job) {
  var s = (job.status || 'IN_QUEUE').toUpperCase();
  if (s === 'COMPLETED') return '<span class="badge badge-complete">Complete</span>';
  if (s === 'FAILED') return '<span class="badge badge-failed">Failed</span>';
  if (s === 'IN_PROGRESS') return '<span class="badge badge-processing">Processing</span>';
  return '<span class="badge badge-queued">Queued</span>';
}

function renderJobs(jobs) {
  var list = document.getElementById('scanList');
  if (!jobs || jobs.length === 0) {
    list.innerHTML = '<div class="empty"><div class="empty-icon">&#x1F4F9;</div><p>No scans yet. Upload your first video to get started.</p><a href="/upload" class="btn">Upload a video</a></div>';
    return;
  }
  var html = '';
  for (var i = 0; i < jobs.length; i++) {
    var j = jobs[i];
    var id = j.jobId || j.job_id || '';
    var name = j.filename || 'Untitled scan';
    var actions = '';
    var stageHtml = '';
    var s = (j.status || 'IN_QUEUE').toUpperCase();

    if (s === 'COMPLETED') {
      actions = '<a href="/view/' + id + '" class="btn btn-sm">View</a><button class="btn btn-sm btn-outline" data-share="' + id + '">Share</button>';
    } else if (s === 'FAILED') {
      actions = '<button class="btn btn-sm btn-danger" data-retry="' + id + '">Retry</button>';
    } else if (s === 'IN_PROGRESS' && j.stage) {
      stageHtml = '<span class="stage-text">' + formatStage(j.stage) + '</span>';
    }

    html += '<div class="scan-card">'
      + '<div class="scan-info">'
      + '<div class="scan-name">' + escapeHtml(name) + '</div>'
      + '<div class="scan-meta">' + statusBadge(j) + stageHtml + '<span>' + formatDate(j.createdAt) + '</span></div>'
      + '</div>'
      + '<div class="scan-actions">' + actions + '</div>'
      + '</div>';
  }
  list.innerHTML = html;
}

function escapeHtml(s) {
  var d = document.createElement('div');
  d.appendChild(document.createTextNode(s));
  return d.innerHTML;
}

async function loadDashboard() {
  try {
    var res = await fetch('/api/dashboard');
    if (res.status === 401 || res.status === 403) {
      window.location.href = '/login';
      return;
    }
    var data = await res.json();
    state = data;

    document.getElementById('navEmail').textContent = data.user ? data.user.email : '';

    if (data.credits) {
      document.getElementById('creditCount').textContent = data.credits.balance;
      document.getElementById('creditsBar').style.display = '';
    }

    document.getElementById('loadingEl').style.display = 'none';
    document.getElementById('content').style.display = '';

    renderJobs(data.jobs || []);

    if (data.user && !data.user.onboarded) {
      document.getElementById('onboardModal').style.display = '';
    }

    var hasProcessing = (data.jobs || []).some(function(j) {
      var s = (j.status || '').toUpperCase();
      return s === 'IN_QUEUE' || s === 'IN_PROGRESS';
    });
    if (hasProcessing) {
      if (pollTimer) clearTimeout(pollTimer);
      pollTimer = setTimeout(loadDashboard, 15000);
    }
  } catch (e) {
    document.getElementById('loadingEl').textContent = 'Failed to load dashboard. Please refresh.';
  }
}

async function shareJob(jobId) {
  try {
    var res = await fetch('/api/share/' + jobId, { method: 'POST' });
    var data = await res.json();
    if (data.url) {
      document.getElementById('shareUrl').value = data.url;
      document.getElementById('sharePopup').style.display = '';
    }
  } catch (e) {
    alert('Could not generate share link.');
  }
}

async function retryJob(jobId) {
  if (!confirm('Retry this scan? This will use 1 credit.')) return;
  try {
    var res = await fetch('/api/reprocess/' + jobId, { method: 'POST' });
    var data = await res.json();
    if (data.job_id) {
      loadDashboard();
    } else {
      alert(data.error || 'Retry failed.');
    }
  } catch (e) {
    alert('Retry failed.');
  }
}

document.getElementById('buyBtn').addEventListener('click', async function() {
  try {
    var res = await fetch('/api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product: 'single' })
    });
    var data = await res.json();
    if (data.url) window.location.href = data.url;
    else alert(data.error || 'Could not start checkout.');
  } catch (e) {
    alert('Checkout failed.');
  }
});

document.getElementById('onboardDismiss').addEventListener('click', async function() {
  document.getElementById('onboardModal').style.display = 'none';
  try { await fetch('/api/onboard', { method: 'POST' }); } catch (e) {}
});

document.getElementById('shareCopy').addEventListener('click', function() {
  var input = document.getElementById('shareUrl');
  input.select();
  document.execCommand('copy');
  document.getElementById('shareCopy').textContent = 'Copied!';
  setTimeout(function() { document.getElementById('shareCopy').textContent = 'Copy'; }, 2000);
});

document.getElementById('shareClose').addEventListener('click', function() {
  document.getElementById('sharePopup').style.display = 'none';
});

// Event delegation for scan actions
document.getElementById('scanList').addEventListener('click', function(e) {
  var shareId = e.target.getAttribute('data-share');
  if (shareId) { shareJob(shareId); return; }
  var retryId = e.target.getAttribute('data-retry');
  if (retryId) { retryJob(retryId); return; }
});

// Check for payment result
if (window.location.search.indexOf('payment=success') !== -1) {
  setTimeout(function() { alert('Payment successful! Credits have been added.'); }, 300);
  history.replaceState(null, '', '/dashboard');
}

loadDashboard();
</script>
</body>
</html>`;
