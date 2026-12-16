# Photogrammetry RunPod Endpoint

Video-to-3D reconstruction (COLMAP, GPU) on RunPod Serverless, with a Cloudflare Worker front end (upload page, R2 storage, 3D viewer with measurement tool).

## Flow

Browser → Worker (`worker/`) → R2 (video) → RunPod `handler.py` → R2 (PLY results via Worker `/api/result`) → Worker viewer.

## Pipeline (handler.py)

1. Download video, extract frames (FFmpeg)
2. COLMAP SfM (sequential matching, GPU with CPU fallback); each disconnected sub-model is kept as one room
3. Dense reconstruction per room (uploaded as soon as each finishes)
4. Optional Poisson mesh (`mesh: true`) and `remesh` mode that re-meshes a stored `fused.ply`

## Input

```json
{ "input": { "video_url": "...", "frame_interval": 1, "max_frames": 200,
             "dense": true, "mesh": false,
             "r2_upload": { "worker_url": "...", "upload_token": "...", "job_id": "..." } } }
```

Remesh: `{ "input": { "remesh": { "job_id": "...", "worker_url": "...", "upload_token": "..." } } }`

## Worker (worker/)

- Routes: `/` upload page, `/view/<job>` viewer, `/api/upload`, `/api/status`, `/api/files`, `/api/remesh`, `/api/reprocess`, `/api/download`, plus token-authenticated `/api/result` and `/api/job` for the handler.
- Setup: create R2 bucket `photogrammetry`; `wrangler secret put RUNPOD_API_KEY` and `UPLOAD_TOKEN`; `cd worker && npm install && npm run deploy`.

## Docker image

`ghcr.io/lucasbsommer/photogrammetry-endpoint:latest`, built by GitHub Actions on push to main (base: `colmap/colmap`).

## Auto-measurement (`analyze`)

After dense reconstruction the handler exports `cameras*.json` (camera centers and up-vectors) and runs plane detection (`analyze.py`, numpy + scipy), writing `layout*.json` next to each `fused*.ply` in R2: planes (wall/floor/ceiling/other), wall-to-wall distances and floor-to-ceiling height, all in model units. Re-run it on a stored job without SfM/dense:

```json
{ "input": { "analyze": { "job_id": "...", "worker_url": "https://upload.bosspdx.com", "upload_token": "..." } } }
```

The Worker exposes this as `POST /api/analyze/{job}`; the viewer draws planes and dimension labels from `layout.json`. If `/api/scale/{job}` has a calibration for the model it is recorded in `scale.m_per_unit`; otherwise distances stay in COLMAP units. Synthetic test: `python3 tests/test_analyze.py`.
