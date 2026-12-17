# Spec 3: Upload Guidance + Failure Handling

## Goal
Help customers capture good video and handle failures gracefully so they don't waste time and GPU money on bad input.

## Current State
- Upload page accepts any video up to 500 MB with no guidance.
- If COLMAP fails (too few features, motion blur, insufficient overlap), the job just shows "Processing failed" with a raw error string from stderr.
- No pre-processing validation. Bad video burns 10-20 min of GPU time before failing.
- No retry mechanism.

## Architecture

### Pre-Upload Guidance (client-side)
Show tips on the upload page before the user selects a file:
- **Video length**: 30 seconds to 5 minutes ideal. Under 15s likely fails.
- **Movement**: Walk slowly, overlap at least 60% between frames. No fast pans.
- **Lighting**: Even lighting, no strong shadows or windows blowing out.
- **Coverage**: Film all walls floor-to-ceiling. Walk the full perimeter.
- **Stability**: Hold phone vertically, steady pace. Tripod not needed.

Optionally show a short example video or animated GIF demonstrating good technique.

### Client-Side Video Validation (before upload)
When the user selects a file, check:
1. **Duration**: Extract via browser `<video>` element. Warn if < 15s or > 10 min.
2. **Resolution**: Check `videoWidth`/`videoHeight`. Warn if < 720p.
3. **File size**: Already checked (500 MB max). Add min check (1 MB).
4. **Format**: Accept MP4, MOV, WEBM. Reject others.

Show warnings but allow override ("Upload anyway").

### Server-Side Frame Quality Check (before COLMAP)
Add a lightweight pre-flight in `handler.py` after frame extraction, before SfM:
1. **Frame count check**: If < 10 frames extracted, fail fast with clear message.
2. **Blur detection**: Run Laplacian variance on a sample of frames. If > 50% are blurry, fail fast.
3. **Brightness check**: If > 50% of frames are very dark or very bright (overexposed), warn.
4. **Feature count check**: Run COLMAP feature extraction, check feature counts. If median < 500 features per frame, warn about low-texture scene.

Report these as early status updates so the customer sees "Checking video quality..." before the long SfM step.

### Failure Classification
Map raw COLMAP errors to customer-friendly messages:

| Internal Error | Customer Message | Suggested Action |
|---------------|-----------------|-----------------|
| < 3 frames | "Video too short" | "Record at least 30 seconds of footage" |
| No model in sparse/ | "Could not reconstruct - not enough visual features" | "Try slower movement with more overlap between views" |
| patch_match timeout | "Scene too complex for processing" | "Try a shorter video focusing on one room at a time" |
| stereo_fusion: 0 points | "Reconstruction failed - insufficient depth data" | "Ensure good lighting and textured surfaces" |
| Generic failure | "Processing encountered an error" | "Try again, or contact support" |

### Retry Flow
- Failed jobs show a "Retry" button on the dashboard
- Retry reuses the uploaded video (already in R2) via existing `/api/reprocess/{id}`
- Allow customer to retry up to 3 times per upload
- Show retry count on dashboard

## Implementation Steps

1. **Add upload guidance UI** to the upload page
   - Tips section above the dropzone
   - Collapsible "How to record" guide
   - Optional: animated GIF showing good scanning technique

2. **Add client-side validation** in the upload page JS
   - Load selected video into `<video>` element to read duration/resolution
   - Show warnings with "Upload anyway" option
   - Block upload for hard failures (wrong format, too small)

3. **Add server-side quality pre-flight** in `handler.py`
   - New function `check_frame_quality(frames_dir)` after `extract_frames`
   - Returns `{ blur_ratio, dark_ratio, bright_ratio, median_features, frame_count }`
   - Report as status update: `{ status: "quality_check", results: {...} }`
   - Fail fast with descriptive error if quality is too low

4. **Add error classification** in `handler.py`
   - New function `classify_error(exception, stage)` returns `{ message, suggestion, retryable }`
   - Use in all except blocks
   - Include in R2 job record and status API response

5. **Update status display** in both upload page and dashboard
   - Show "Checking video quality..." stage
   - On failure: show customer-friendly message + suggestion + retry button
   - On quality warning: show warning but continue processing

6. **Add retry tracking** to job records
   - `retryCount` field in `jobs/{id}.json`
   - `retryOf` field linking to parent job
   - Cap at 3 retries

## Files to Change
- `worker/src/index.js` - upload page UI, validation JS, error display
- `handler.py` - quality pre-flight, error classification
- R2 job schema - add `retryCount`, `retryOf`, `errorClass` fields

## Dependencies
- None (can be built independently)
- Integrates with Spec 1 (dashboard retry button) but works standalone

## Testing
- Upload a 5-second video, verify client warns about duration
- Upload a blurry video, verify server catches it before SfM
- Upload a good video to a dark room, verify quality warning but processing continues
- Trigger a COLMAP failure, verify customer sees friendly message + retry button
- Retry a failed job, verify it reuses the original video
