# Photogrammetry RunPod Endpoint

Video-to-3D reconstruction via COLMAP + OpenMVS on RunPod Serverless.

## Pipeline

1. Download video from URL
2. Extract frames (FFmpeg, 1fps default)
3. COLMAP Structure-from-Motion (GPU-accelerated SIFT)
4. COLMAP image undistortion
5. OpenMVS dense point cloud + mesh reconstruction + texturing
6. Return OBJ/PLY output

## Input

```json
{
  "input": {
    "video_url": "https://example.com/video.mp4",
    "frame_interval": 1,
    "max_frames": 200,
    "skip_openmvs": false
  }
}
```

- `video_url` (required): direct download link to video
- `frame_interval`: seconds between extracted frames (default 1)
- `max_frames`: cap on frame count (default 200)
- `skip_openmvs`: if true, returns sparse COLMAP point cloud only

## Build

Image builds via GitHub Actions on push to main. Uses NVIDIA CUDA 12.2 base with COLMAP 3.9.1 and OpenMVS 2.3.0.

## RunPod Endpoint

GPU: RTX 4090 or A5000 (24GB VRAM recommended).
Idle timeout: 5 min. Max workers: 1 (adjust as needed).

## Docker Image

`ghcr.io/lucasbsommer/photogrammetry-endpoint:latest`

Built automatically via GitHub Actions on push to main.

## Auto-measurement (`analyze`)

After dense reconstruction the handler exports `cameras*.json` (camera centers and up-vectors) and runs plane detection (`analyze.py`, numpy + scipy), writing `layout*.json` next to each `fused*.ply` in R2: planes (wall/floor/ceiling/other), wall-to-wall distances and floor-to-ceiling height, all in model units. Re-run it on a stored job without SfM/dense:

```json
{ "input": { "analyze": { "job_id": "...", "worker_url": "https://upload.bosspdx.com", "upload_token": "..." } } }
```

The Worker exposes this as `POST /api/analyze/{job}`; the viewer draws planes and dimension labels from `layout.json`. If `/api/scale/{job}` has a calibration for the model it is recorded in `scale.m_per_unit`; otherwise distances stay in COLMAP units. Synthetic test: `python3 tests/test_analyze.py`.
