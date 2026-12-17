/**
 * API route handlers for the Worker.
 * Extracted from the monolithic index.js into separate functions.
 */

import { corsHeaders } from '../lib/cors.js';
import { authenticateRequest, addUserJob, getCredits, deductCredit, refundCredit, addCredits, generateShareToken, isJobOwner, getUserJobs, getUser } from '../lib/auth.js';
import { sendScanReadyEmail, sendScanFailedEmail } from '../lib/email.js';
import { createCheckoutSession, verifyWebhookSignature } from '../lib/stripe.js';

// ---- Dashboard API ----
export async function handleDashboard(request, env, user) {
  const email = user.email;
  const jobIds = await getUserJobs(env, email);
  const credits = await getCredits(env, email);

  // Fetch job details for each job
  const jobs = [];
  for (const jobId of jobIds.slice(0, 50)) {
    const jobObj = await env.BUCKET.get(`jobs/${jobId}.json`);
    if (!jobObj) continue;
    const job = JSON.parse(await jobObj.text());

    // For in-progress jobs, check RunPod status
    if (job.status !== 'COMPLETED' && job.status !== 'FAILED' && job.runpodId) {
      try {
        const statusRes = await fetch(
          `https://api.runpod.ai/v2/${env.RUNPOD_ENDPOINT_ID}/status/${job.runpodId}`,
          { headers: { 'Authorization': `Bearer ${env.RUNPOD_API_KEY}` } }
        );
        if (statusRes.ok) {
          const statusData = await statusRes.json();
          job.runpodStatus = statusData.status;
        }
      } catch {}
    }

    jobs.push({
      jobId: job.jobId,
      filename: job.filename || 'Unknown',
      status: job.status || 'UNKNOWN',
      stage: job.stage || null,
      error: job.errorClass || job.error || null,
      createdAt: job.createdAt,
      retryCount: job.retryCount || 0,
      hasResults: !!(job.r2_keys && Object.keys(job.r2_keys).length > 0),
    });
  }

  return Response.json({ user, credits, jobs }, { headers: corsHeaders });
}

// ---- Upload API ----
export async function handleUpload(request, env, user, url) {
  const email = user.email;

  // Check credits
  const credits = await getCredits(env, email);
  if (credits.balance <= 0) {
    return Response.json(
      { error: 'No credits remaining', needsCredits: true },
      { status: 402, headers: corsHeaders }
    );
  }

  const filename = decodeURIComponent(request.headers.get('X-Filename') || 'video.mp4');
  const jobId = crypto.randomUUID();
  const key = `uploads/${jobId}/${filename}`;

  // Stream body to R2
  await env.BUCKET.put(key, request.body, {
    httpMetadata: { contentType: request.headers.get('Content-Type') || 'video/mp4' },
    customMetadata: { originalName: filename, jobId },
  });

  const videoUrl = `${url.origin}/api/download/${key}`;

  // Trigger RunPod with webhook callback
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
          frame_interval: 0.25,
          max_frames: 400,
          mesh: false,
          r2_upload: {
            worker_url: url.origin,
            upload_token: env.UPLOAD_TOKEN,
            job_id: jobId,
          },
        },
        webhook: `${url.origin}/api/callback/${jobId}`,
      }),
    }
  );

  if (!runpodRes.ok) {
    const errText = await runpodRes.text();
    return Response.json({ error: 'Failed to start processing', details: errText }, { status: 502, headers: corsHeaders });
  }

  const runpodData = await runpodRes.json();

  // Store job with owner
  await env.BUCKET.put(`jobs/${jobId}.json`, JSON.stringify({
    jobId,
    runpodId: runpodData.id,
    filename,
    owner: email,
    createdAt: new Date().toISOString(),
    status: 'IN_QUEUE',
    retryCount: 0,
  }), { httpMetadata: { contentType: 'application/json' } });

  // Add to user's job list and deduct credit
  await addUserJob(env, email, jobId);
  await deductCredit(env, email, jobId);

  return Response.json({ job_id: jobId, runpod_id: runpodData.id }, { headers: corsHeaders });
}

// ---- RunPod Callback ----
export async function handleCallback(request, env, url) {
  const jobId = url.pathname.replace('/api/callback/', '');
  if (!/^[0-9a-f-]{36}$/.test(jobId)) {
    return Response.json({ error: 'Bad job id' }, { status: 400, headers: corsHeaders });
  }

  const body = await request.json();
  const jobObj = await env.BUCKET.get(`jobs/${jobId}.json`);
  if (!jobObj) {
    return Response.json({ error: 'Job not found' }, { status: 404, headers: corsHeaders });
  }

  const job = JSON.parse(await jobObj.text());
  const status = body.status || 'UNKNOWN';
  const output = body.output || null;

  // Update job record
  const updated = { ...job, status, updatedAt: new Date().toISOString() };
  if (output) updated.output = output;
  if (body.stream && body.stream.length) {
    const last = body.stream[body.stream.length - 1];
    if (last.output && last.output.status) updated.stage = last.output.status;
    if (last.output && last.output.r2_keys) updated.r2_keys = last.output.r2_keys;
  }
  if (output && output.r2_keys) updated.r2_keys = output.r2_keys;
  if (output && output.error) {
    updated.error = output.error;
    updated.errorClass = classifyError(output.error);
  }

  await env.BUCKET.put(`jobs/${jobId}.json`, JSON.stringify(updated), {
    httpMetadata: { contentType: 'application/json' },
  });

  // Send notifications on terminal states
  if (job.owner && (status === 'COMPLETED' || status === 'FAILED')) {
    try {
      const user = await getUser(env, job.owner);
      if (user && user.notifyEmail !== false) {
        if (status === 'COMPLETED') {
          await sendScanReadyEmail(env, job.owner, jobId, url.origin);
        } else {
          const errorMsg = updated.errorClass || updated.error || 'Processing failed';
          await sendScanFailedEmail(env, job.owner, jobId, errorMsg, url.origin);
          // Refund credit on failure
          await refundCredit(env, job.owner, jobId, 'scan_failed');
        }
      }
    } catch (e) {
      console.error('Notification error:', e);
    }
  }

  return Response.json({ ok: true }, { headers: corsHeaders });
}

// ---- Error Classification ----
function classifyError(errorStr) {
  if (!errorStr) return 'Processing encountered an error. Try again, or contact support.';
  const e = errorStr.toLowerCase();
  if (e.includes('only') && e.includes('frames')) return 'Video too short. Record at least 30 seconds of footage.';
  if (e.includes('no model') || e.includes('no reconstruction')) return 'Could not reconstruct - not enough visual features. Try slower movement with more overlap between views.';
  if (e.includes('timeout') && e.includes('patch_match')) return 'Scene too complex for processing. Try a shorter video focusing on one room at a time.';
  if (e.includes('stereo_fusion') || e.includes('0 points')) return 'Reconstruction failed - insufficient depth data. Ensure good lighting and textured surfaces.';
  if (e.includes('ffmpeg')) return 'Could not read your video file. Try a different video format (MP4 is best).';
  return 'Processing encountered an error. Try again, or contact support.';
}

// ---- Checkout ----
export async function handleCheckout(request, env, user, url) {
  const body = await request.json();
  const product = body.product || 'single';
  const session = await createCheckoutSession(env, user.email, product, url.origin);
  return Response.json({ url: session.url }, { headers: corsHeaders });
}

// ---- Stripe Webhook ----
export async function handleStripeWebhook(request, env) {
  const body = await request.text();
  const signature = request.headers.get('stripe-signature');

  if (signature && env.STRIPE_WEBHOOK_SECRET) {
    const valid = await verifyWebhookSignature(env, body, signature);
    if (!valid) {
      return Response.json({ error: 'Invalid signature' }, { status: 400, headers: corsHeaders });
    }
  }

  const event = JSON.parse(body);

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const email = session.metadata?.email || session.customer_email;
    const credits = parseInt(session.metadata?.credits || '1');
    if (email) {
      await addCredits(env, email, credits, session.id);
    }
  }

  return Response.json({ received: true }, { headers: corsHeaders });
}

// ---- Share Token ----
export async function handleShare(request, env, user, url) {
  const jobId = url.pathname.replace('/api/share/', '');
  if (!/^[0-9a-f-]{36}$/.test(jobId)) {
    return Response.json({ error: 'Bad job id' }, { status: 400, headers: corsHeaders });
  }

  const owns = await isJobOwner(env, user.email, jobId);
  if (!owns) {
    return Response.json({ error: 'Not your scan' }, { status: 403, headers: corsHeaders });
  }

  const token = await generateShareToken(env, jobId);
  const shareUrl = `${url.origin}/view/${jobId}?token=${token}`;
  return Response.json({ shareUrl, token }, { headers: corsHeaders });
}

// ---- Credits API ----
export async function handleCredits(request, env, user) {
  const credits = await getCredits(env, user.email);
  return Response.json(credits, { headers: corsHeaders });
}

// ---- Onboard flag ----
export async function handleOnboard(request, env, user) {
  if (env.USERS) {
    user.onboarded = true;
    await env.USERS.put(`user:${user.email}`, JSON.stringify(user));
  }
  return Response.json({ ok: true }, { headers: corsHeaders });
}

// ---- Files listing ----
export async function handleFiles(request, env, url) {
  const jobId = url.pathname.replace('/api/files/', '');
  if (!/^[0-9a-f-]{36}$/.test(jobId)) {
    return Response.json({ error: 'Bad job id' }, { status: 400, headers: corsHeaders });
  }
  const listed = await env.BUCKET.list({ prefix: `results/${jobId}/` });
  const files = listed.objects.map(o => ({ name: o.key.split('/').pop(), key: o.key, size: o.size }));
  return Response.json({ files }, { headers: { 'Cache-Control': 'no-store', ...corsHeaders } });
}

// ---- Scale calibration ----
export async function handleScale(request, env, url) {
  const parts = url.pathname.replace('/api/scale/', '').split('/').filter(Boolean);
  const jobId = parts[0];
  if (!jobId || !/^[0-9a-f-]{36}$/.test(jobId) || parts.length > 2) {
    return Response.json({ error: 'Bad job id' }, { status: 400, headers: corsHeaders });
  }
  const skey = `scale/${jobId}.json`;
  const readAll = async () => {
    const o = await env.BUCKET.get(skey);
    return o ? JSON.parse(await o.text()) : {};
  };
  const noStore = { 'Cache-Control': 'no-store', ...corsHeaders };
  if (request.method === 'GET') {
    const all = await readAll();
    if (parts.length === 1) return Response.json({ scales: all }, { headers: noStore });
    const model = decodeURIComponent(parts[1]);
    if (!(model in all)) return Response.json({ error: 'Not calibrated' }, { status: 404, headers: noStore });
    return Response.json({ model, scale: all[model] }, { headers: noStore });
  }
  if (request.method === 'PUT' && parts.length === 2) {
    const model = decodeURIComponent(parts[1]);
    if (!/^[\w.-]{1,100}$/.test(model)) {
      return Response.json({ error: 'Bad model name' }, { status: 400, headers: corsHeaders });
    }
    let body;
    try { body = await request.json(); } catch { body = null; }
    const f = Number(body && body.scale);
    if (!Number.isFinite(f) || f <= 0 || f > 1e9) {
      return Response.json({ error: 'scale must be a positive number' }, { status: 400, headers: corsHeaders });
    }
    const all = await readAll();
    all[model] = f;
    await env.BUCKET.put(skey, JSON.stringify(all), { httpMetadata: { contentType: 'application/json' } });
    return Response.json({ ok: true, model, scale: f }, { headers: corsHeaders });
  }
  return Response.json({ error: 'Method not allowed' }, { status: 405, headers: corsHeaders });
}

// ---- Job status ----
export async function handleStatus(request, env, url) {
  const jobId = url.pathname.replace('/api/status/', '');
  const jobObj = await env.BUCKET.get(`jobs/${jobId}.json`);
  if (!jobObj) {
    return Response.json({ error: 'Job not found' }, { status: 404, headers: corsHeaders });
  }
  const jobData = JSON.parse(await jobObj.text());

  const statusRes = await fetch(
    `https://api.runpod.ai/v2/${env.RUNPOD_ENDPOINT_ID}/status/${jobData.runpodId}`,
    { headers: { 'Authorization': `Bearer ${env.RUNPOD_API_KEY}` } }
  );
  const statusData = statusRes.ok ? await statusRes.json() : { status: jobData.status };

  if (jobData.status === 'COMPLETED' || jobData.status === 'FAILED') {
    statusData.status = jobData.status;
    statusData.output = jobData.status === 'FAILED'
      ? { error: jobData.errorClass || jobData.error || 'Processing failed', r2_keys: jobData.r2_keys }
      : (jobData.output || { r2_keys: jobData.r2_keys });
  } else if (jobData.stage) {
    statusData.stage = jobData.stage;
  }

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
}

// ---- Download ----
export async function handleDownload(request, env, url) {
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

// ---- Result upload from RunPod ----
export async function handleResultUpload(request, env, url) {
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

// ---- Job update from RunPod ----
export async function handleJobUpdate(request, env, url) {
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

// ---- Reprocess ----
export async function handleReprocess(request, env, user, url) {
  const oldId = url.pathname.replace('/api/reprocess/', '');
  if (!/^[0-9a-f-]{36}$/.test(oldId)) {
    return Response.json({ error: 'Bad job id' }, { status: 400, headers: corsHeaders });
  }
  const oldJob = await env.BUCKET.get(`jobs/${oldId}.json`);
  if (!oldJob) return Response.json({ error: 'Job not found' }, { status: 404, headers: corsHeaders });
  const { filename, retryCount = 0 } = JSON.parse(await oldJob.text());

  if (retryCount >= 3) {
    return Response.json({ error: 'Maximum retries reached (3)' }, { status: 400, headers: corsHeaders });
  }

  // Check credits
  const credits = await getCredits(env, user.email);
  if (credits.balance <= 0) {
    return Response.json({ error: 'No credits remaining', needsCredits: true }, { status: 402, headers: corsHeaders });
  }

  const newId = crypto.randomUUID();
  const videoKey = `uploads/${oldId}/${filename}`;
  const r = await fetch(`https://api.runpod.ai/v2/${env.RUNPOD_ENDPOINT_ID}/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${env.RUNPOD_API_KEY}` },
    body: JSON.stringify({
      input: {
        video_url: `${url.origin}/api/download/${videoKey}`,
        frame_interval: 0.25, max_frames: 400, mesh: false,
        r2_upload: { worker_url: url.origin, upload_token: env.UPLOAD_TOKEN, job_id: newId },
      },
      webhook: `${url.origin}/api/callback/${newId}`,
    }),
  });
  if (!r.ok) return Response.json({ error: 'RunPod error', details: await r.text() }, { status: 502, headers: corsHeaders });
  const d = await r.json();

  await env.BUCKET.put(`jobs/${newId}.json`, JSON.stringify({
    jobId: newId, runpodId: d.id, filename, owner: user.email, reprocessOf: oldId,
    createdAt: new Date().toISOString(), status: 'IN_QUEUE', retryCount: retryCount + 1,
  }), { httpMetadata: { contentType: 'application/json' } });

  await addUserJob(env, user.email, newId);
  await deductCredit(env, user.email, newId);

  return Response.json({ job_id: newId, runpod_id: d.id, viewer: `${url.origin}/view/${newId}` }, { headers: corsHeaders });
}

// ---- Analyze ----
export async function handleAnalyze(request, env, url) {
  const jobId = url.pathname.replace('/api/analyze/', '');
  if (!/^[0-9a-f-]{36}$/.test(jobId)) {
    return Response.json({ error: 'Bad job id' }, { status: 400, headers: corsHeaders });
  }
  if (!(await env.BUCKET.head(`results/${jobId}/fused.ply`))) {
    return Response.json({ error: 'No fused.ply for this job' }, { status: 404, headers: corsHeaders });
  }
  const r = await fetch(`https://api.runpod.ai/v2/${env.RUNPOD_ENDPOINT_ID}/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${env.RUNPOD_API_KEY}` },
    body: JSON.stringify({ input: { analyze: { job_id: jobId, worker_url: url.origin, upload_token: env.UPLOAD_TOKEN } } }),
  });
  if (!r.ok) return Response.json({ error: 'RunPod error', details: await r.text() }, { status: 502, headers: corsHeaders });
  const d = await r.json();
  return Response.json({ runpod_id: d.id, status: d.status }, { headers: corsHeaders });
}

// ---- Remesh ----
export async function handleRemesh(request, env, url) {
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

// ---- Remesh status ----
export async function handleRemeshStatus(request, env, url) {
  const id = url.pathname.replace('/api/remesh-status/', '');
  const r = await fetch(`https://api.runpod.ai/v2/${env.RUNPOD_ENDPOINT_ID}/status/${encodeURIComponent(id)}`, {
    headers: { 'Authorization': `Bearer ${env.RUNPOD_API_KEY}` },
  });
  return new Response(await r.text(), { status: r.status, headers: { 'Content-Type': 'application/json', ...corsHeaders } });
}
