# Spec 2: Job Status + Notifications

## Goal
Give customers real-time visibility into their scan's progress and notify them when it's ready.

## Current State
- Status is polled client-side every 10s via `/api/status/{id}` which proxies to RunPod's status API.
- Job metadata in R2 (`jobs/{id}.json`) gets stage updates from the RunPod handler.
- No email or webhook notifications. Customer must keep the tab open.

## Architecture

### Status Flow (improved)
```
Upload -> IN_QUEUE -> IN_PROGRESS (with stages) -> COMPLETED / FAILED
                      |
                      +-> downloading_video
                      +-> extracting_frames
                      +-> running_sfm
                      +-> running_dense_reconstruction
                      +-> uploading_results
```

### Dashboard Status Display
- Each job shows a progress card with:
  - Current stage as human-readable text
  - Progress bar (stage-based, not percentage)
  - Estimated time remaining (based on historical averages stored in KV)
  - Elapsed time
- Completed jobs show: point count, room count, viewer link, download links

### Email Notifications (Cloudflare Workers + MailChannels or Resend)
- **On completion**: "Your 3D scan is ready" with viewer link
- **On failure**: "Your scan could not be processed" with explanation and retry link
- Use **Resend** (simple API, free tier covers initial volume, Cloudflare-friendly)
- Store Resend API key as a Worker secret

### Webhook Notifications (future, for API customers)
- `POST /api/webhooks` to register a callback URL
- Worker fires webhook on status change
- Store webhook URLs in KV: `webhooks:{email}` -> `[{ url, events }]`

### RunPod Callback (replace polling)
- RunPod supports a `webhook` field in the `/run` request
- Set it to `https://upload.bosspdx.com/api/callback/{jobId}`
- New endpoint receives RunPod's status POST, updates R2, triggers notifications
- Client-side polling stays as a fallback but can be less frequent (30s)

## Implementation Steps

1. **Add RunPod webhook callback endpoint**
   - `POST /api/callback/{jobId}` - receives RunPod status updates
   - Validate using RunPod's webhook signature or the UPLOAD_TOKEN
   - Update `jobs/{id}.json` in R2
   - Trigger email notification on terminal states

2. **Update `/api/upload`** to include `webhook` in RunPod `/run` payload
   - `webhook: "https://upload.bosspdx.com/api/callback/{jobId}"`

3. **Add email notification service**
   - Set up Resend account, add API key as Worker secret
   - Create email templates: scan-ready, scan-failed
   - Send from `scans@bosspdx.com` (add DNS records for Resend)
   - Include: viewer link, download links, scan stats

4. **Enhance dashboard status cards**
   - Show stage-based progress with human-readable labels
   - Add elapsed time counter
   - Auto-refresh via SSE or polling (keep polling for simplicity)
   - Show notification preferences toggle

5. **Add notification preferences**
   - Store in user KV record: `{ notifyEmail: true, notifyWebhook: null }`
   - Settings page or inline on dashboard

6. **Store processing stats for time estimates**
   - On completion, write `{ videoBytes, numFrames, numModels, durationSeconds }` to KV
   - Use rolling average of last 20 jobs to estimate remaining time

## Files to Change
- `worker/src/index.js` - callback endpoint, email sending, enhanced status
- `worker/wrangler.toml` - add Resend API key secret
- `handler.py` - no changes needed (already reports stages)
- DNS - add Resend verification records

## Dependencies
- Spec 1 (Auth) for user email and dashboard
- Can stub email without auth by using the job's associated email

## Testing
- Upload video, close tab, verify email arrives when scan completes
- Upload video that will fail (too short), verify failure email
- Check dashboard shows real-time stage updates
- Verify callback endpoint processes RunPod webhooks correctly
