"""
RunPod Serverless Handler: Video-to-3D Photogrammetry
Pipeline: Video -> Frames (FFmpeg) -> COLMAP SfM -> OpenMVS Dense+Mesh -> OBJ/PLY output
"""

import os
import subprocess
import shutil
import tempfile
import time
import json
import requests
import runpod

FRAME_INTERVAL = 1  # extract 1 frame per second by default
MAX_FRAMES = 200
COLMAP_GPU_INDEX = "0"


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


def run_colmap(image_dir, workspace_dir):
    db_path = os.path.join(workspace_dir, "database.db")
    sparse_dir = os.path.join(workspace_dir, "sparse")
    os.makedirs(sparse_dir, exist_ok=True)

    # Feature extraction (GPU)
    subprocess.run([
        "colmap", "feature_extractor",
        "--database_path", db_path,
        "--image_path", image_dir,
        "--ImageReader.single_camera", "1",
        "--SiftExtraction.use_gpu", "1",
        "--SiftExtraction.gpu_index", COLMAP_GPU_INDEX,
    ], check=True, capture_output=True, text=True, timeout=600)

    # Feature matching (GPU)
    subprocess.run([
        "colmap", "sequential_matcher",
        "--database_path", db_path,
        "--SiftMatching.use_gpu", "1",
        "--SiftMatching.gpu_index", COLMAP_GPU_INDEX,
    ], check=True, capture_output=True, text=True, timeout=600)

    # Sparse reconstruction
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


def run_colmap_undistort(image_dir, sparse_model_dir, workspace_dir):
    dense_dir = os.path.join(workspace_dir, "dense")
    os.makedirs(dense_dir, exist_ok=True)

    subprocess.run([
        "colmap", "image_undistorter",
        "--image_path", image_dir,
        "--input_path", sparse_model_dir,
        "--output_path", dense_dir,
        "--output_type", "COLMAP",
    ], check=True, capture_output=True, text=True, timeout=600)

    return dense_dir


def run_openmvs(dense_dir, workspace_dir):
    mvs_dir = os.path.join(workspace_dir, "mvs")
    os.makedirs(mvs_dir, exist_ok=True)

    scene_path = os.path.join(mvs_dir, "scene.mvs")

    # Convert COLMAP to OpenMVS format
    subprocess.run([
        "InterfaceCOLMAP" if shutil.which("InterfaceCOLMAP") else "colmap2openmvs",
        "--working-folder", mvs_dir,
        "--input-file", dense_dir,
        "--output-file", scene_path,
    ], check=True, capture_output=True, text=True, timeout=300)

    # Dense point cloud
    subprocess.run([
        "DensifyPointCloud",
        "--input-file", scene_path,
        "--working-folder", mvs_dir,
        "--resolution-level", "1",
    ], check=True, capture_output=True, text=True, timeout=1800)

    dense_scene = os.path.join(mvs_dir, "scene_dense.mvs")

    # Mesh reconstruction
    subprocess.run([
        "ReconstructMesh",
        "--input-file", dense_scene,
        "--working-folder", mvs_dir,
    ], check=True, capture_output=True, text=True, timeout=900)

    mesh_scene = os.path.join(mvs_dir, "scene_dense_mesh.mvs")

    # Texture the mesh
    subprocess.run([
        "TextureMesh",
        "--input-file", mesh_scene,
        "--working-folder", mvs_dir,
        "--export-type", "obj",
    ], check=True, capture_output=True, text=True, timeout=900)

    return mvs_dir


def collect_outputs(mvs_dir, output_dir):
    os.makedirs(output_dir, exist_ok=True)
    outputs = {}

    for ext in ["obj", "mtl", "ply", "png", "jpg"]:
        for f in os.listdir(mvs_dir):
            if f.endswith(f".{ext}"):
                src = os.path.join(mvs_dir, f)
                dst = os.path.join(output_dir, f)
                shutil.copy2(src, dst)
                size = os.path.getsize(dst)
                outputs[f] = {"path": dst, "size_bytes": size}

    return outputs


def handler(event):
    job_input = event.get("input", {})
    video_url = job_input.get("video_url")
    frame_interval = job_input.get("frame_interval", FRAME_INTERVAL)
    max_frames = job_input.get("max_frames", MAX_FRAMES)
    skip_openmvs = job_input.get("skip_openmvs", False)

    if not video_url:
        return {"error": "video_url is required"}

    work_dir = tempfile.mkdtemp(prefix="photogrammetry_")

    try:
        # 1. Download video
        yield {"status": "downloading_video"}
        video_path = os.path.join(work_dir, "input_video.mp4")
        download_video(video_url, video_path)
        video_size = os.path.getsize(video_path)
        yield {"status": "video_downloaded", "size_bytes": video_size}

        # 2. Extract frames
        yield {"status": "extracting_frames"}
        frames_dir = os.path.join(work_dir, "frames")
        num_frames = extract_frames(video_path, frames_dir, frame_interval, max_frames)
        yield {"status": "frames_extracted", "num_frames": num_frames}

        if num_frames < 3:
            return {"error": f"Only {num_frames} frames extracted, need at least 3"}

        # 3. COLMAP sparse reconstruction
        yield {"status": "running_colmap_sfm"}
        colmap_dir = os.path.join(work_dir, "colmap")
        os.makedirs(colmap_dir, exist_ok=True)
        sparse_model = run_colmap(frames_dir, colmap_dir)
        yield {"status": "sfm_complete"}

        if skip_openmvs:
            # Export sparse point cloud as PLY
            ply_path = os.path.join(work_dir, "output", "sparse.ply")
            os.makedirs(os.path.dirname(ply_path), exist_ok=True)
            subprocess.run([
                "colmap", "model_converter",
                "--input_path", sparse_model,
                "--output_path", ply_path,
                "--output_type", "PLY",
            ], check=True, capture_output=True, text=True, timeout=120)

            return {
                "status": "complete",
                "mode": "sparse_only",
                "num_frames": num_frames,
                "output_files": {"sparse.ply": {"size_bytes": os.path.getsize(ply_path)}},
            }

        # 4. Undistort images for dense reconstruction
        yield {"status": "undistorting_images"}
        dense_dir = run_colmap_undistort(frames_dir, sparse_model, colmap_dir)
        yield {"status": "undistortion_complete"}

        # 5. OpenMVS dense reconstruction + meshing
        yield {"status": "running_openmvs_dense"}
        mvs_dir = run_openmvs(dense_dir, work_dir)
        yield {"status": "mesh_complete"}

        # 6. Collect outputs
        output_dir = os.path.join(work_dir, "output")
        outputs = collect_outputs(mvs_dir, output_dir)

        return {
            "status": "complete",
            "mode": "full_pipeline",
            "num_frames": num_frames,
            "output_files": {k: {"size_bytes": v["size_bytes"]} for k, v in outputs.items()},
        }

    except subprocess.TimeoutExpired as e:
        return {"error": f"Pipeline timeout at step: {str(e)[:200]}"}
    except subprocess.CalledProcessError as e:
        stderr = e.stderr[:500] if e.stderr else "no stderr"
        return {"error": f"Pipeline failed: {e.cmd[0] if e.cmd else 'unknown'} - {stderr}"}
    except Exception as e:
        return {"error": f"Unexpected error: {str(e)[:500]}"}
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


runpod.serverless.start({"handler": handler, "return_aggregate_stream": True})
