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
