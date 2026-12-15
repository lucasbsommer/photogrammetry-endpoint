"""
RunPod Serverless Handler: Video-to-3D Photogrammetry (v1 - COLMAP only)
Pipeline: Video -> Frames (FFmpeg) -> COLMAP SfM -> Dense reconstruction -> PLY output
Results are uploaded to Cloudflare R2 via the upload Worker.
"""

import os
import subprocess
import shutil
import tempfile
import time
import requests
import runpod

FRAME_INTERVAL = 1
MAX_FRAMES = 200
COLMAP_GPU_INDEX = "0"


def upload_to_r2(file_path, r2_key, worker_url, upload_token):
    with open(file_path, "rb") as f:
        resp = requests.put(
            f"{worker_url}/api/result/{r2_key}",
            data=f,
            headers={
                "Authorization": f"Bearer {upload_token}",
                "Content-Type": "application/octet-stream",
            },
            timeout=600,
        )
        resp.raise_for_status()
    return r2_key


def update_job(r2_config, status, **fields):
    """Merge status fields into jobs/{job_id}.json in R2 via the Worker. Never raises."""
    if not r2_config:
        return
    try:
        resp = requests.put(
            f"{r2_config['worker_url']}/api/job/{r2_config['job_id']}",
            json={"status": status, "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), **fields},
            headers={"Authorization": f"Bearer {r2_config['upload_token']}"},
            timeout=60,
        )
        resp.raise_for_status()
    except Exception as e:
        print(f"update_job failed: {e}", flush=True)


def upload_results(r2_config, files):
    """Upload {name: local_path} to results/{job_id}/ and return {name: r2_key}."""
    keys = {}
    job_id = r2_config["job_id"]
    for name, path in files.items():
        if path and os.path.isfile(path):
            keys[name] = upload_to_r2(
                path, f"results/{job_id}/{name}",
                r2_config["worker_url"], r2_config["upload_token"])
    return keys


def download_video(url, dest_path):
    resp = requests.get(url, stream=True, timeout=120)
    resp.raise_for_status()
    with open(dest_path, "wb") as f:
        for chunk in resp.iter_content(chunk_size=8192):
            f.write(chunk)
    return dest_path


def extract_frames(video_path, output_dir, interval=FRAME_INTERVAL, max_frames=MAX_FRAMES):
    os.makedirs(output_dir, exist_ok=True)
    cmd = [
        "ffmpeg", "-i", video_path,
        "-vf", f"fps=1/{interval}",
        "-frames:v", str(max_frames),
        "-q:v", "2",
        os.path.join(output_dir, "frame_%04d.jpg")
    ]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
    if result.returncode != 0:
        raise RuntimeError(f"FFmpeg failed: {result.stderr[:500]}")

    frames = sorted(f for f in os.listdir(output_dir) if f.endswith(".jpg"))
    return len(frames)


def run_colmap_sfm(image_dir, workspace_dir):
    db_path = os.path.join(workspace_dir, "database.db")
    sparse_dir = os.path.join(workspace_dir, "sparse")
    os.makedirs(sparse_dir, exist_ok=True)

    subprocess.run([
        "colmap", "feature_extractor",
        "--database_path", db_path,
        "--image_path", image_dir,
        "--ImageReader.single_camera", "1",
        "--SiftExtraction.use_gpu", "1",
        "--SiftExtraction.gpu_index", COLMAP_GPU_INDEX,
    ], check=True, capture_output=True, text=True, timeout=600)

    subprocess.run([
        "colmap", "sequential_matcher",
        "--database_path", db_path,
        "--SiftMatching.use_gpu", "1",
        "--SiftMatching.gpu_index", COLMAP_GPU_INDEX,
    ], check=True, capture_output=True, text=True, timeout=600)

    subprocess.run([
        "colmap", "mapper",
        "--database_path", db_path,
        "--image_path", image_dir,
        "--output_path", sparse_dir,
    ], check=True, capture_output=True, text=True, timeout=1200)

    model_dir = os.path.join(sparse_dir, "0")
    if not os.path.isdir(model_dir):
        dirs = [d for d in os.listdir(sparse_dir) if os.path.isdir(os.path.join(sparse_dir, d))]
        if dirs:
            model_dir = os.path.join(sparse_dir, dirs[0])
        else:
            raise RuntimeError("COLMAP reconstruction failed: no model produced")

    return model_dir


def run_colmap_dense(image_dir, sparse_model_dir, workspace_dir):
    dense_dir = os.path.join(workspace_dir, "dense")
    os.makedirs(dense_dir, exist_ok=True)

    # Undistort images
    subprocess.run([
        "colmap", "image_undistorter",
        "--image_path", image_dir,
        "--input_path", sparse_model_dir,
        "--output_path", dense_dir,
        "--output_type", "COLMAP",
    ], check=True, capture_output=True, text=True, timeout=600)

    # Patch match stereo (GPU-accelerated dense reconstruction)
    subprocess.run([
        "colmap", "patch_match_stereo",
        "--workspace_path", dense_dir,
        "--PatchMatchStereo.gpu_index", COLMAP_GPU_INDEX,
    ], check=True, capture_output=True, text=True, timeout=1800)

    # Stereo fusion to point cloud
    fused_path = os.path.join(dense_dir, "fused.ply")
    subprocess.run([
        "colmap", "stereo_fusion",
        "--workspace_path", dense_dir,
        "--output_path", fused_path,
    ], check=True, capture_output=True, text=True, timeout=600)

    return fused_path


def run_colmap_mesh(fused_ply, workspace_dir):
    mesh_path = os.path.join(workspace_dir, "meshed.ply")

    subprocess.run([
        "colmap", "poisson_mesher",
        "--input_path", fused_ply,
        "--output_path", mesh_path,
    ], check=True, capture_output=True, text=True, timeout=600)

    return mesh_path


def handler(event):
    job_input = event.get("input", {})
    video_url = job_input.get("video_url")
    frame_interval = job_input.get("frame_interval", FRAME_INTERVAL)
    max_frames = job_input.get("max_frames", MAX_FRAMES)
    dense = job_input.get("dense", True)
    mesh = job_input.get("mesh", True)
    r2_config = job_input.get("r2_upload")

    if not video_url:
        update_job(r2_config, "FAILED", error="video_url is required")
        yield {"error": "video_url is required"}
        return

    work_dir = tempfile.mkdtemp(prefix="photogrammetry_")
    files = {}
    r2_keys = {}
    stats = {}

    try:
        update_job(r2_config, "IN_PROGRESS", stage="downloading_video")
        yield {"status": "downloading_video"}
        video_path = os.path.join(work_dir, "input.mp4")
        download_video(video_url, video_path)
        stats["video_bytes"] = os.path.getsize(video_path)
        yield {"status": "video_downloaded", "size_bytes": stats["video_bytes"]}

        update_job(r2_config, "IN_PROGRESS", stage="extracting_frames")
        yield {"status": "extracting_frames"}
        frames_dir = os.path.join(work_dir, "frames")
        num_frames = extract_frames(video_path, frames_dir, frame_interval, max_frames)
        stats["num_frames"] = num_frames
        yield {"status": "frames_extracted", "num_frames": num_frames}

        if num_frames < 3:
            raise RuntimeError(f"Only {num_frames} frames extracted, need at least 3")

        # Sparse reconstruction (SfM)
        update_job(r2_config, "IN_PROGRESS", stage="running_sfm")
        yield {"status": "running_sfm"}
        colmap_dir = os.path.join(work_dir, "colmap")
        os.makedirs(colmap_dir, exist_ok=True)
        sparse_model = run_colmap_sfm(frames_dir, colmap_dir)

        sparse_ply = os.path.join(work_dir, "sparse.ply")
        subprocess.run([
            "colmap", "model_converter",
            "--input_path", sparse_model,
            "--output_path", sparse_ply,
            "--output_type", "PLY",
        ], check=True, capture_output=True, text=True, timeout=120)
        stats["sparse_ply_bytes"] = os.path.getsize(sparse_ply)
        files["sparse.ply"] = sparse_ply
        yield {"status": "sfm_complete", "sparse_ply_bytes": stats["sparse_ply_bytes"]}

        # Upload the sparse cloud right away so partial results survive later failures
        if r2_config:
            r2_keys.update(upload_results(r2_config, {"sparse.ply": sparse_ply}))
            update_job(r2_config, "IN_PROGRESS", stage="sfm_complete", r2_keys=r2_keys)

        mode = "sparse_only"
        if dense:
            update_job(r2_config, "IN_PROGRESS", stage="running_dense_reconstruction")
            yield {"status": "running_dense_reconstruction"}
            fused_ply = run_colmap_dense(frames_dir, sparse_model, colmap_dir)
            stats["fused_ply_bytes"] = os.path.getsize(fused_ply)
            files["fused.ply"] = fused_ply
            mode = "dense_only"
            yield {"status": "dense_complete", "fused_ply_bytes": stats["fused_ply_bytes"]}

            if mesh:
                update_job(r2_config, "IN_PROGRESS", stage="generating_mesh")
                yield {"status": "generating_mesh"}
                mesh_path = run_colmap_mesh(fused_ply, colmap_dir)
                stats["mesh_ply_bytes"] = os.path.getsize(mesh_path)
                files["meshed.ply"] = mesh_path
                mode = "full_pipeline"

        if r2_config:
            update_job(r2_config, "IN_PROGRESS", stage="uploading_results")
            yield {"status": "uploading_results"}
            r2_keys.update(upload_results(r2_config, files))

        result = {
            "status": "complete",
            "mode": mode,
            **stats,
            "r2_keys": r2_keys if r2_keys else None,
        }
        update_job(r2_config, "COMPLETED", stage="done", r2_keys=r2_keys, output=result)
        yield result

    except subprocess.TimeoutExpired as e:
        err = f"Pipeline timeout: {str(e)[:200]}"
    except subprocess.CalledProcessError as e:
        stderr = e.stderr[-500:] if e.stderr else "no stderr"
        err = f"Pipeline failed: {e.cmd[0] if e.cmd else 'unknown'} - {stderr}"
    except Exception as e:
        err = f"Unexpected error: {str(e)[:500]}"
    else:
        err = None
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)

    if err:
        print(err, flush=True)
        update_job(r2_config, "FAILED", error=err, r2_keys=r2_keys)
        yield {"error": err, "r2_keys": r2_keys if r2_keys else None}


runpod.serverless.start({"handler": handler, "return_aggregate_stream": True})
