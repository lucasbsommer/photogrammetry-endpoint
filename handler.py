"""
RunPod Serverless Handler: Video-to-3D Photogrammetry (v1 - COLMAP only)
Pipeline: Video -> Frames (FFmpeg) -> COLMAP SfM -> Dense reconstruction -> PLY output
Results are uploaded to Cloudflare R2 via the upload Worker.
"""

import os
import subprocess
import shutil
import tempfile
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
        return {"error": "video_url is required"}

    work_dir = tempfile.mkdtemp(prefix="photogrammetry_")

    try:
        yield {"status": "downloading_video"}
        video_path = os.path.join(work_dir, "input.mp4")
        download_video(video_url, video_path)
        video_size = os.path.getsize(video_path)
        yield {"status": "video_downloaded", "size_bytes": video_size}

        yield {"status": "extracting_frames"}
        frames_dir = os.path.join(work_dir, "frames")
        num_frames = extract_frames(video_path, frames_dir, frame_interval, max_frames)
        yield {"status": "frames_extracted", "num_frames": num_frames}

        if num_frames < 3:
            return {"error": f"Only {num_frames} frames extracted, need at least 3"}

        # Sparse reconstruction (SfM)
        yield {"status": "running_sfm"}
        colmap_dir = os.path.join(work_dir, "colmap")
        os.makedirs(colmap_dir, exist_ok=True)
        sparse_model = run_colmap_sfm(frames_dir, colmap_dir)

        # Export sparse PLY
        sparse_ply = os.path.join(work_dir, "sparse.ply")
        subprocess.run([
            "colmap", "model_converter",
            "--input_path", sparse_model,
            "--output_path", sparse_ply,
            "--output_type", "PLY",
        ], check=True, capture_output=True, text=True, timeout=120)
        yield {"status": "sfm_complete", "sparse_ply_bytes": os.path.getsize(sparse_ply)}

        r2_keys = {}

        if not dense:
            if r2_config:
                yield {"status": "uploading_results"}
                job_id = r2_config["job_id"]
                r2_keys["sparse.ply"] = upload_to_r2(
                    sparse_ply, f"results/{job_id}/sparse.ply",
                    r2_config["worker_url"], r2_config["upload_token"])
            return {
                "status": "complete",
                "mode": "sparse_only",
                "num_frames": num_frames,
                "sparse_ply_bytes": os.path.getsize(sparse_ply),
                "r2_keys": r2_keys if r2_keys else None,
            }

        # Dense reconstruction
        yield {"status": "running_dense_reconstruction"}
        fused_ply = run_colmap_dense(frames_dir, sparse_model, colmap_dir)
        fused_size = os.path.getsize(fused_ply)
        yield {"status": "dense_complete", "fused_ply_bytes": fused_size}

        if not mesh:
            if r2_config:
                yield {"status": "uploading_results"}
                job_id = r2_config["job_id"]
                r2_keys["fused.ply"] = upload_to_r2(
                    fused_ply, f"results/{job_id}/fused.ply",
                    r2_config["worker_url"], r2_config["upload_token"])
            return {
                "status": "complete",
                "mode": "dense_only",
                "num_frames": num_frames,
                "fused_ply_bytes": fused_size,
                "r2_keys": r2_keys if r2_keys else None,
            }

        # Poisson mesh
        yield {"status": "generating_mesh"}
        mesh_path = run_colmap_mesh(fused_ply, colmap_dir)
        mesh_size = os.path.getsize(mesh_path)

        # Upload results to R2
        if r2_config:
            yield {"status": "uploading_results"}
            job_id = r2_config["job_id"]
            worker_url = r2_config["worker_url"]
            token = r2_config["upload_token"]
            r2_keys["fused.ply"] = upload_to_r2(
                fused_ply, f"results/{job_id}/fused.ply", worker_url, token)
            r2_keys["meshed.ply"] = upload_to_r2(
                mesh_path, f"results/{job_id}/meshed.ply", worker_url, token)

        return {
            "status": "complete",
            "mode": "full_pipeline",
            "num_frames": num_frames,
            "fused_ply_bytes": fused_size,
            "mesh_ply_bytes": mesh_size,
            "r2_keys": r2_keys if r2_keys else None,
        }

    except subprocess.TimeoutExpired as e:
        return {"error": f"Pipeline timeout: {str(e)[:200]}"}
    except subprocess.CalledProcessError as e:
        stderr = e.stderr[:500] if e.stderr else "no stderr"
        return {"error": f"Pipeline failed: {e.cmd[0] if e.cmd else 'unknown'} - {stderr}"}
    except Exception as e:
        return {"error": f"Unexpected error: {str(e)[:500]}"}
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


runpod.serverless.start({"handler": handler, "return_aggregate_stream": True})
