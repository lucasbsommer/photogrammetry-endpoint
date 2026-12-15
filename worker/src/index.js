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
