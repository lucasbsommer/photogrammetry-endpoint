"""
RunPod Serverless Handler: Video-to-3D Photogrammetry (v1 - COLMAP only)
Pipeline: Video -> Frames (FFmpeg) -> COLMAP SfM -> Dense reconstruction -> PLY output
Results are uploaded to Cloudflare R2 via the upload Worker.
"""

import os
import subprocess
import shutil
import tempfile
import re
import time
import requests
import json
import runpod

import numpy as np
from scipy.ndimage import convolve
from PIL import Image

import analyze

FRAME_INTERVAL = 1
MAX_FRAMES = 200
COLMAP_GPU_INDEX = "0"
MAX_MODELS = 4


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
        if not resp.ok:
            print(f"update_job HTTP {resp.status_code}: {resp.text[:200]}", flush=True)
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


def check_frame_quality(frames_dir):
    """Pre-flight quality check on extracted frames. Catches blur and exposure
    issues before burning GPU time on COLMAP."""
    frames = sorted(f for f in os.listdir(frames_dir) if f.endswith(".jpg"))
    n = len(frames)
    if n == 0:
        return {"frame_count": 0, "blur_ratio": 1.0, "dark_ratio": 0.0,
                "bright_ratio": 0.0, "quality": "fail",
                "message": "No frames extracted from video."}

    # Sample every 5th frame, up to 20
    step = max(1, n // 20)
    sample = frames[::step][:20]

    laplacian_kernel = np.array([[0, 1, 0], [1, -4, 1], [0, 1, 0]], dtype=np.float64)
    blur_count = 0
    dark_count = 0
    bright_count = 0

    for fname in sample:
        try:
            img = Image.open(os.path.join(frames_dir, fname)).convert("L")
            arr = np.asarray(img, dtype=np.float64)
            lap = convolve(arr, laplacian_kernel)
            variance = float(np.var(lap))
            mean_brightness = float(np.mean(arr))

            if variance < 100:
                blur_count += 1
            if mean_brightness < 30:
                dark_count += 1
            elif mean_brightness > 225:
                bright_count += 1
        except Exception as e:
            print(f"quality check skipped {fname}: {e}", flush=True)

    total = len(sample) or 1
    blur_ratio = blur_count / total
    dark_ratio = dark_count / total
    bright_ratio = bright_count / total

    result = {
        "frame_count": n,
        "blur_ratio": round(blur_ratio, 2),
        "dark_ratio": round(dark_ratio, 2),
        "bright_ratio": round(bright_ratio, 2),
    }

    if blur_ratio > 0.5:
        result["quality"] = "fail"
        result["message"] = (
            "Most frames are too blurry for 3D reconstruction. "
            "Try recording with slower, steadier movement and ensure good lighting."
        )
    elif dark_ratio > 0.5:
        result["quality"] = "warning"
        result["message"] = "Many frames are very dark. Results may be poor - try better lighting."
    elif bright_ratio > 0.5:
        result["quality"] = "warning"
        result["message"] = "Many frames are overexposed. Avoid pointing the camera at windows or bright lights."
    else:
        result["quality"] = "good"
        result["message"] = None

    return result


def classify_error(error_str, stage=None):
    """Map raw pipeline errors to customer-friendly messages."""
    if not error_str:
        return "Processing encountered an error. Try again, or contact support."
    e = error_str.lower()
    if "only" in e and "frame" in e:
        return "Video too short. Record at least 30 seconds of footage."
    if "no model" in e or "no reconstruction" in e or "no model produced" in e:
        return ("Could not reconstruct - not enough visual features. "
                "Try slower movement with more overlap between views.")
    if "timeout" in e and "patch_match" in e:
        return ("Scene too complex for processing. "
                "Try a shorter video focusing on one room at a time.")
    if "stereo_fusion" in e or "0 points" in e:
        return ("Reconstruction failed - insufficient depth data. "
                "Ensure good lighting and textured surfaces.")
    if "ffmpeg" in e:
        return "Could not read your video file. Try a different video format (MP4 is best)."
    if "timeout" in e:
        return "Processing took too long. Try a shorter video."
    return "Processing encountered an error. Try again, or contact support."


def check_gpu():
    """Check if CUDA GPU is available for COLMAP."""
    try:
        result = subprocess.run(
            ["nvidia-smi", "--query-gpu=name,driver_version,memory.total", "--format=csv,noheader"],
            capture_output=True, text=True, timeout=10)
        if result.returncode == 0:
            gpu_info = result.stdout.strip()
            print(f"GPU detected: {gpu_info}", flush=True)
            return True
        print(f"nvidia-smi failed (rc={result.returncode}): {result.stderr[:200]}", flush=True)
        return False
    except Exception as e:
        print(f"GPU check failed: {e}", flush=True)
        return False


def run_colmap_step(cmd, step_name, timeout=600):
    """Run a single COLMAP command with logging. Returns (success, stderr)."""
    print(f"COLMAP {step_name}: {' '.join(cmd)}", flush=True)
    t0 = time.time()
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        elapsed = time.time() - t0
        if result.returncode != 0:
            print(f"COLMAP {step_name} FAILED (rc={result.returncode}, {elapsed:.1f}s): {result.stderr[-500:]}", flush=True)
            raise subprocess.CalledProcessError(result.returncode, cmd, result.stdout, result.stderr)
        print(f"COLMAP {step_name} OK ({elapsed:.1f}s)", flush=True)
        return result
    except subprocess.TimeoutExpired:
        print(f"COLMAP {step_name} TIMEOUT after {timeout}s", flush=True)
        raise


def gpu_opts(subcommand, new_prefix, old_prefix, use_gpu=True):
    """COLMAP >=3.12 renamed Sift{Extraction,Matching}.* to Feature{Extraction,Matching}.*; pick whichever this build accepts."""
    help_text = subprocess.run(["colmap", subcommand, "--help"], capture_output=True, text=True)
    help_text = help_text.stdout + help_text.stderr
    prefix = new_prefix if f"{new_prefix}.use_gpu" in help_text else old_prefix
    opts = [f"--{prefix}.use_gpu", "1" if use_gpu else "0"]
    if use_gpu:
        opts += [f"--{prefix}.gpu_index", COLMAP_GPU_INDEX]
    return opts


def run_colmap_sfm(image_dir, workspace_dir, use_gpu=True):
    db_path = os.path.join(workspace_dir, "database.db")
    sparse_dir = os.path.join(workspace_dir, "sparse")
    os.makedirs(sparse_dir, exist_ok=True)

    gpu_flag = "1" if use_gpu else "0"

    run_colmap_step([
        "colmap", "feature_extractor",
        "--database_path", db_path,
        "--image_path", image_dir,
        "--ImageReader.single_camera", "1",
        *gpu_opts("feature_extractor", "FeatureExtraction", "SiftExtraction", use_gpu),
    ], "feature_extractor")

    # Sequential matching is fast; rooms that COLMAP cannot link stay as separate models (accepted).
    run_colmap_step([
        "colmap", "sequential_matcher",
        "--database_path", db_path,
        *gpu_opts("sequential_matcher", "FeatureMatching", "SiftMatching", use_gpu),
    ], "sequential_matcher")

    mapper_cmd = [
        "colmap", "mapper",
        "--database_path", db_path,
        "--image_path", image_dir,
        "--output_path", sparse_dir,
    ]
    try:
        # more permissive registration so weakly-connected frames still join the main model
        run_colmap_step(mapper_cmd + [
            "--Mapper.abs_pose_min_num_inliers", "15",
            "--Mapper.abs_pose_min_inlier_ratio", "0.15",
            "--Mapper.min_num_matches", "10",
        ], "mapper", timeout=1500)
    except subprocess.CalledProcessError as e:
        print(f"mapper with tuned options failed ({(e.stderr or '')[-200:]}); retrying with defaults", flush=True)
        shutil.rmtree(sparse_dir, ignore_errors=True)
        os.makedirs(sparse_dir, exist_ok=True)
        run_colmap_step(mapper_cmd, "mapper", timeout=1500)

    # COLMAP writes one sub-model per disconnected reconstruction (e.g. one per room).
    # Keep every reasonably large one, biggest first.
    models = []
    for d in os.listdir(sparse_dir):
        p = os.path.join(sparse_dir, d)
        imgs = os.path.join(p, "images.bin")
        if os.path.isdir(p) and os.path.isfile(imgs):
            models.append((os.path.getsize(imgs), p))
    if not models:
        raise RuntimeError("COLMAP reconstruction failed: no model produced in sparse/")
    models.sort(reverse=True)
    biggest = models[0][0]
    keep = [p for size, p in models if size >= max(2000, biggest * 0.1)][:MAX_MODELS]
    print(f"COLMAP produced {len(models)} models, keeping {len(keep)}", flush=True)
    return keep


def run_colmap_dense(image_dir, sparse_model_dir, workspace_dir, use_gpu=True, tag="", pm_timeout=900):
    dense_dir = os.path.join(workspace_dir, "dense" + tag)
    os.makedirs(dense_dir, exist_ok=True)

    run_colmap_step([
        "colmap", "image_undistorter",
        "--image_path", image_dir,
        "--input_path", sparse_model_dir,
        "--output_path", dense_dir,
        "--output_type", "COLMAP",
        "--max_image_size", "1200",   # smaller than default: much faster dense stereo, plenty for room measurements
    ], "image_undistorter")

    run_colmap_step([
        "colmap", "patch_match_stereo",
        "--workspace_path", dense_dir,
        *(["--PatchMatchStereo.gpu_index", COLMAP_GPU_INDEX] if use_gpu else []),
    ], "patch_match_stereo", timeout=pm_timeout)

    fused_path = os.path.join(dense_dir, "fused.ply")
    run_colmap_step([
        "colmap", "stereo_fusion",
        "--workspace_path", dense_dir,
        "--output_path", fused_path,
    ], "stereo_fusion")

    return fused_path


def run_colmap_mesh(fused_ply, workspace_dir, depth=11, trim=5, point_weight=1):
    """Poisson mesh. Defaults are looser than COLMAP's (trim=10) so sparse
    walls/ceilings are not trimmed away, which left only the floor."""
    mesh_path = os.path.join(workspace_dir, "meshed.ply")

    run_colmap_step([
        "colmap", "poisson_mesher",
        "--input_path", fused_ply,
        "--output_path", mesh_path,
        "--PoissonMeshing.depth", str(depth),
        "--PoissonMeshing.trim", str(trim),
        "--PoissonMeshing.point_weight", str(point_weight),
    ], "poisson_mesher")

    return mesh_path


REMESH_VARIANTS = {
    # name: (depth, trim, point_weight)
    "mesh_balanced.ply": (10, 6, 1),
    "mesh_detailed.ply": (11, 4, 1),
    "mesh_closed.ply": (10, 2, 2),
}


def remesh(job_input):
    """Re-run Poisson meshing on an existing job's fused.ply (no video / SfM / dense)."""
    cfg = job_input["remesh"]
    job_id = cfg["job_id"]
    worker_url = cfg["worker_url"]
    token = cfg["upload_token"]
    work_dir = tempfile.mkdtemp(prefix="remesh_")
    try:
        fused = os.path.join(work_dir, "fused.ply")
        download_video(f"{worker_url}/api/download/results/{job_id}/fused.ply", fused)
        yield {"status": "fused_downloaded", "bytes": os.path.getsize(fused)}
        r2_config = {"worker_url": worker_url, "upload_token": token, "job_id": job_id}
        keys = {}
        for name, (depth, trim, weight) in REMESH_VARIANTS.items():
            out_dir = os.path.join(work_dir, name.replace(".ply", ""))
            os.makedirs(out_dir, exist_ok=True)
            try:
                path = run_colmap_mesh(fused, out_dir, depth=depth, trim=trim, point_weight=weight)
                path_named = os.path.join(work_dir, name)
                shutil.move(path, path_named)
                keys.update(upload_results(r2_config, {name: path_named}))
                yield {"status": "variant_done", "variant": name, "bytes": os.path.getsize(path_named) if os.path.exists(path_named) else None}
            except Exception as e:
                print(f"remesh variant {name} failed: {e}", flush=True)
                yield {"status": "variant_failed", "variant": name, "error": str(e)[:300]}
        yield {"status": "complete", "mode": "remesh", "r2_keys": keys}
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


def fetch_optional_json(url):
    """GET a JSON file from the Worker; None on any failure (404 etc.)."""
    try:
        r = requests.get(url, timeout=60)
        return r.json() if r.ok else None
    except Exception:
        return None


def export_cameras(sparse_model, out_path):
    """Write camera centers + world up-vectors of a sparse model to JSON (for gravity estimation)."""
    txt_dir = tempfile.mkdtemp(prefix="cams_")
    try:
        run_colmap_step([
            "colmap", "model_converter", "--input_path", sparse_model,
            "--output_path", txt_dir, "--output_type", "TXT",
        ], "model_converter_txt", timeout=120)
        cams = analyze.read_camera_poses(os.path.join(txt_dir, "images.txt"))
        with open(out_path, "w") as f:
            json.dump(cams, f)
        return out_path
    finally:
        shutil.rmtree(txt_dir, ignore_errors=True)


def layout_for(fused_path, cameras_path, model_name, scale_map):
    cams = None
    if cameras_path and os.path.isfile(cameras_path):
        with open(cameras_path) as f:
            cams = json.load(f)
    m = (scale_map or {}).get(model_name)
    return analyze.analyze_file(fused_path, cams, model_name, float(m) if m else None)


def run_analyze(job_input):
    """Re-run plane detection / wall-to-wall dimensions on stored fused*.ply files (no SfM / dense)."""
    cfg = job_input["analyze"]
    job_id = cfg["job_id"]
    worker_url = cfg["worker_url"]
    token = cfg["upload_token"]
    r2_config = {"worker_url": worker_url, "upload_token": token, "job_id": job_id}
    work_dir = tempfile.mkdtemp(prefix="analyze_")
    try:
        listing = fetch_optional_json(f"{worker_url}/api/files/{job_id}") or {}
        names = {f["name"] for f in listing.get("files", [])}
        fused = sorted(n for n in names if re.fullmatch(r"fused(_\d+)?\.ply", n))
        if not fused:
            yield {"error": "No fused*.ply found for this job"}
            return
        scale_map = (fetch_optional_json(f"{worker_url}/api/scale/{job_id}") or {}).get("scales") or {}
        keys = {}
        for name in fused:
            suffix = name[len("fused"):-len(".ply")]
            ply = os.path.join(work_dir, name)
            download_video(f"{worker_url}/api/download/results/{job_id}/{name}", ply)
            yield {"status": "analyzing", "model": name, "bytes": os.path.getsize(ply)}
            cam_name = f"cameras{suffix}.json"
            cam_path = None
            if cam_name in names:
                cam_path = os.path.join(work_dir, cam_name)
                download_video(f"{worker_url}/api/download/results/{job_id}/{cam_name}", cam_path)
            t0 = time.time()
            layout = layout_for(ply, cam_path, name, scale_map)
            layout["stats"] = {**layout.get("stats", {}), "seconds": round(time.time() - t0, 1),
                               "cameras": bool(cam_path)}
            out = os.path.join(work_dir, f"layout{suffix}.json")
            with open(out, "w") as f:
                json.dump(layout, f)
            keys.update(upload_results(r2_config, {f"layout{suffix}.json": out}))
            yield {"status": "layout_done", "model": name, "planes": len(layout.get("planes", [])),
                   "dimensions": len(layout.get("dimensions", []))}
        yield {"status": "complete", "mode": "analyze", "r2_keys": keys}
    except Exception as e:
        yield {"error": f"analyze failed: {str(e)[:500]}"}
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


def handler(event):
    job_input = event.get("input", {})
    if job_input.get("remesh"):
        yield from remesh(job_input)
        return
    if job_input.get("analyze"):
        yield from run_analyze(job_input)
        return
    video_url = job_input.get("video_url")
    frame_interval = job_input.get("frame_interval", FRAME_INTERVAL)
    max_frames = job_input.get("max_frames", MAX_FRAMES)
    dense = job_input.get("dense", True)
    mesh = job_input.get("mesh", False)  # dense points only by default
    r2_config = job_input.get("r2_upload")

    if not video_url:
        update_job(r2_config, "FAILED", error="video_url is required")
        yield {"error": "video_url is required"}
        return

    has_gpu = check_gpu()
    yield {"status": "gpu_check", "gpu_available": has_gpu}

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

        update_job(r2_config, "IN_PROGRESS", stage="quality_check")
        yield {"status": "checking_quality"}
        quality = check_frame_quality(frames_dir)
        yield {"status": "quality_result", **quality}
        if quality["quality"] == "fail":
            msg = quality.get("message") or "Video quality too low for 3D reconstruction."
            update_job(r2_config, "FAILED", error=msg, errorClass="quality", quality=quality)
            yield {"error": msg, "errorClass": "quality", "quality": quality}
            return

        update_job(r2_config, "IN_PROGRESS", stage="running_sfm")
        yield {"status": "running_sfm", "use_gpu": has_gpu}
        colmap_dir = os.path.join(work_dir, "colmap")
        os.makedirs(colmap_dir, exist_ok=True)

        try:
            sparse_models = run_colmap_sfm(frames_dir, colmap_dir, use_gpu=has_gpu)
        except (subprocess.CalledProcessError, RuntimeError) as sfm_err:
            if has_gpu:
                print(f"GPU SFM failed, retrying on CPU: {sfm_err}", flush=True)
                yield {"status": "sfm_gpu_failed_retrying_cpu", "error": str(sfm_err)[:200]}
                shutil.rmtree(colmap_dir, ignore_errors=True)
                os.makedirs(colmap_dir, exist_ok=True)
                sparse_models = run_colmap_sfm(frames_dir, colmap_dir, use_gpu=False)
            else:
                raise
        stats["num_models"] = len(sparse_models)
        yield {"status": "sfm_models", "num_models": len(sparse_models)}

        # Model 0 (largest) keeps the legacy file names; extra rooms get _1, _2, ...
        def fname(base, i):
            return base + ".ply" if i == 0 else f"{base}_{i}.ply"

        mode = "sparse_only"
        for i, sparse_model in enumerate(sparse_models):
            sparse_ply = os.path.join(work_dir, fname("sparse", i))
            run_colmap_step([
                "colmap", "model_converter",
                "--input_path", sparse_model,
                "--output_path", sparse_ply,
                "--output_type", "PLY",
            ], "model_converter", timeout=120)
            files[fname("sparse", i)] = sparse_ply
            try:
                cams_path = os.path.join(work_dir, fname("cameras", i).replace(".ply", ".json"))
                files[os.path.basename(cams_path)] = export_cameras(sparse_model, cams_path)
            except Exception as cam_err:
                print(f"camera export failed for model {i}: {cam_err}", flush=True)
            stats[f"sparse_ply_bytes_{i}"] = os.path.getsize(sparse_ply)
        stats["sparse_ply_bytes"] = stats["sparse_ply_bytes_0"]
        yield {"status": "sfm_complete", "num_models": len(sparse_models)}

        if r2_config:
            r2_keys.update(upload_results(r2_config, dict(files)))
            update_job(r2_config, "IN_PROGRESS", stage="sfm_complete", r2_keys=r2_keys)

        if dense:
            for i, sparse_model in enumerate(sparse_models):
                update_job(r2_config, "IN_PROGRESS", stage=f"running_dense_reconstruction_{i + 1}_of_{len(sparse_models)}")
                yield {"status": "running_dense_reconstruction", "model": i}
                try:
                    fused_ply = run_colmap_dense(frames_dir, sparse_model, colmap_dir, use_gpu=has_gpu, tag=str(i), pm_timeout=2400 if i == 0 else 1200)
                except Exception as e:
                    if i == 0:
                        raise
                    raw = getattr(e, "stderr", None) or str(e)
                    err_tail = (raw.decode("utf-8", "replace") if isinstance(raw, bytes) else str(raw))[-300:]
                    print(f"dense for model {i} failed: {err_tail}", flush=True)
                    yield {"status": "dense_failed", "model": i, "error": err_tail}
                    continue
                stats[f"fused_ply_bytes_{i}"] = os.path.getsize(fused_ply)
                files[fname("fused", i)] = fused_ply
                mode = "dense_only"
                if r2_config:  # upload right away so a later failure cannot lose finished rooms
                    try:
                        r2_keys.update(upload_results(r2_config, {fname("fused", i): fused_ply}))
                        update_job(r2_config, "IN_PROGRESS", stage=f"dense_{i + 1}_uploaded", r2_keys=r2_keys)
                    except Exception as up_err:
                        print(f"early upload failed: {up_err}", flush=True)
                yield {"status": "dense_complete", "model": i}

                if job_input.get("analyze_layout", True):
                    try:
                        cam_json = files.get(fname("cameras", i).replace(".ply", ".json"))
                        scale_map = {}
                        if r2_config:
                            scale_map = (fetch_optional_json(f"{r2_config['worker_url']}/api/scale/{r2_config['job_id']}") or {}).get("scales") or {}
                        layout = layout_for(fused_ply, cam_json, fname("fused", i), scale_map)
                        lpath = os.path.join(work_dir, fname("layout", i).replace(".ply", ".json"))
                        with open(lpath, "w") as lf:
                            json.dump(layout, lf)
                        files[os.path.basename(lpath)] = lpath
                        if r2_config:
                            r2_keys.update(upload_results(r2_config, {os.path.basename(lpath): lpath}))
                        yield {"status": "layout_complete", "model": i, "planes": len(layout.get("planes", []))}
                    except Exception as lay_err:  # never fail the job over layout analysis
                        print(f"layout analysis for model {i} failed: {lay_err}", flush=True)
                        yield {"status": "layout_failed", "model": i, "error": str(lay_err)[:200]}

                if mesh:
                    update_job(r2_config, "IN_PROGRESS", stage=f"generating_mesh_{i + 1}_of_{len(sparse_models)}")
                    yield {"status": "generating_mesh", "model": i}
                    try:
                        mesh_dir = os.path.join(colmap_dir, f"mesh{i}")
                        os.makedirs(mesh_dir, exist_ok=True)
                        mesh_path = run_colmap_mesh(
                            fused_ply, mesh_dir,
                            depth=job_input.get("poisson_depth", 11),
                            trim=job_input.get("poisson_trim", 5),
                        )
                        files[fname("meshed", i)] = mesh_path
                        mode = "full_pipeline"
                    except Exception as e:
                        print(f"mesh for model {i} failed: {e}", flush=True)
            stats["fused_ply_bytes"] = stats.get("fused_ply_bytes_0")
            stats["mesh_ply_bytes"] = os.path.getsize(files["meshed.ply"]) if files.get("meshed.ply") else None

        # Format conversion (PLY to OBJ and glTF)
        try:
            import trimesh
            for key, path in list(files.items()):
                if path.endswith(".ply") and os.path.exists(path):
                    update_job(r2_config, "IN_PROGRESS", stage="converting_formats")
                    yield {"status": "converting_formats", "source": key}
                    try:
                        cloud = trimesh.load(path)
                        obj_path = path.replace(".ply", ".obj")
                        cloud.export(obj_path, file_type="obj")
                        files[key.replace(".ply", ".obj")] = obj_path

                        glb_path = path.replace(".ply", ".glb")
                        cloud.export(glb_path, file_type="glb")
                        files[key.replace(".ply", ".glb")] = glb_path
                    except Exception as conv_err:
                        print(f"format conversion for {key} failed: {conv_err}", flush=True)
                        yield {"status": "conversion_warning", "file": key, "error": str(conv_err)[:200]}
        except ImportError:
            print("trimesh not available, skipping format conversion", flush=True)

        # ZIP bundle of all outputs
        try:
            import zipfile
            zip_path = os.path.join(work_dir, "scan_bundle.zip")
            with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
                for key, path in files.items():
                    if os.path.exists(path):
                        zf.write(path, key)
            files["scan_bundle.zip"] = zip_path
            yield {"status": "bundle_created", "size": os.path.getsize(zip_path)}
        except Exception as zip_err:
            print(f"ZIP bundle failed: {zip_err}", flush=True)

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
        friendly = classify_error(err, "timeout")
        print(f"HANDLER ERROR: {err}", flush=True)
        update_job(r2_config, "FAILED", error=err, errorClass="timeout", friendlyError=friendly, r2_keys=r2_keys)
        yield {"error": err, "errorClass": "timeout", "friendlyError": friendly, "r2_keys": r2_keys if r2_keys else None}
    except subprocess.CalledProcessError as e:
        stderr = e.stderr[-500:] if e.stderr else "no stderr"
        err = f"Pipeline failed at {e.cmd[0] if e.cmd else 'unknown'}: {stderr}"
        friendly = classify_error(err)
        print(f"HANDLER ERROR: {err}", flush=True)
        update_job(r2_config, "FAILED", error=err, errorClass="pipeline", friendlyError=friendly, r2_keys=r2_keys)
        yield {"error": err, "errorClass": "pipeline", "friendlyError": friendly, "r2_keys": r2_keys if r2_keys else None}
    except Exception as e:
        err = f"Unexpected error: {str(e)[:500]}"
        friendly = classify_error(err)
        print(f"HANDLER ERROR: {err}", flush=True)
        update_job(r2_config, "FAILED", error=err, errorClass="unknown", friendlyError=friendly, r2_keys=r2_keys)
        yield {"error": err, "errorClass": "unknown", "friendlyError": friendly, "r2_keys": r2_keys if r2_keys else None}
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


runpod.serverless.start({"handler": handler, "return_aggregate_stream": True})
