"""
Room layout analysis for dense COLMAP point clouds.

Detects planes (walls / floor / ceiling) with normal-guided sequential RANSAC and
computes wall-to-wall distances and floor-to-ceiling height. Output is a
`layout.json`-shaped dict (see analyze_cloud). All distances are in model units
(arbitrary COLMAP scale); scale.m_per_unit converts when known.

Only numpy + scipy are required, so it builds on any base image.
"""

import json
import math
import os
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import ConvexHull, cKDTree

LAYOUT_VERSION = 1
TARGET_POINTS = 300_000
MAX_PLANES = 12
MIN_REMAINING_FRAC = 0.015      # stop when fewer than this fraction of points remain
INLIER_FRAC_OF_D = 0.005        # RANSAC inlier distance as fraction of scene size D
NORMAL_TOL_DEG = 25.0           # inlier normals must agree with plane normal
WALL_TOL_DEG = 10.0             # normal perpendicular to up within this => wall
HORIZ_TOL_DEG = 15.0            # normal parallel to up within this => floor/ceiling
PARALLEL_TOL_DEG = 5.0
MIN_OVERLAP = 0.30


# ---------------------------------------------------------------- PLY / poses

_PLY_DTYPES = {
    "char": "i1", "int8": "i1", "uchar": "u1", "uint8": "u1",
    "short": "<i2", "int16": "<i2", "ushort": "<u2", "uint16": "<u2",
    "int": "<i4", "int32": "<i4", "uint": "<u4", "uint32": "<u4",
    "float": "<f4", "float32": "<f4", "double": "<f8", "float64": "<f8",
}


def read_ply_points(path):
    """Return (xyz float64 Nx3, normals float32 Nx3 or None) from a vertex-only PLY."""
    with open(path, "rb") as f:
        header = []
        while True:
            line = f.readline()
            if not line:
                raise ValueError("bad PLY header")
            line = line.decode("ascii", "replace").strip()
            header.append(line)
            if line == "end_header":
                break
        fmt = next(h.split()[1] for h in header if h.startswith("format"))
        n = 0
        props = []
        in_vertex = False
        for h in header:
            p = h.split()
            if p[:1] == ["element"]:
                in_vertex = p[1] == "vertex"
                if in_vertex:
                    n = int(p[2])
                elif int(p[2]) > 0:
                    break  # faces etc. come after vertices; ignore
            elif p[:1] == ["property"] and in_vertex:
                if p[1] == "list":
                    raise ValueError("list property in vertex element")
                props.append((p[2], _PLY_DTYPES[p[1]]))
        if fmt == "ascii":
            data = np.loadtxt(f, max_rows=n)
            cols = {name: data[:, i] for i, (name, _) in enumerate(props)}
        else:
            endian = ">" if fmt == "binary_big_endian" else "<"
            dt = np.dtype([(nm, endian + t.lstrip("<>|")) for nm, t in props])
            arr = np.frombuffer(f.read(n * dt.itemsize), dtype=dt, count=n)
            cols = {nm: arr[nm] for nm, _ in props}
    xyz = np.stack([cols["x"], cols["y"], cols["z"]], 1).astype(np.float64)
    nrm = None
    if all(k in cols for k in ("nx", "ny", "nz")):
        nrm = np.stack([cols["nx"], cols["ny"], cols["nz"]], 1).astype(np.float32)
    return xyz, nrm


def _qvec_to_rot(q):
    w, x, y, z = q
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
        [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
        [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
    ])


def read_camera_poses(images_txt):
    """Parse COLMAP images.txt -> {'centers': [[x,y,z]..], 'ups': [[x,y,z]..]} (world frame).

    COLMAP camera frame is x right, y down, z forward, so world 'up' of a camera
    is -R^T * (0,1,0) and its center is -R^T * t.
    """
    centers, ups = [], []
    with open(images_txt) as f:
        lines = [l for l in f if l.strip() and not l.startswith("#")]
    for l in lines[0::2]:  # every other line is the 2D-points line
        p = l.split()
        if len(p) < 10:
            continue
        q = np.array([float(v) for v in p[1:5]])
        t = np.array([float(v) for v in p[5:8]])
        R = _qvec_to_rot(q)
        centers.append((-R.T @ t).tolist())
        ups.append((-R.T @ np.array([0.0, 1.0, 0.0])).tolist())
    return {"centers": centers, "ups": ups}


# ----------------------------------------------------------------- utilities

def _unit(v):
    n = np.linalg.norm(v)
    return v / n if n > 0 else v


def _ang(a, b):
    return math.degrees(math.acos(float(np.clip(np.dot(_unit(a), _unit(b)), -1, 1))))


def robust_scene_size(xyz):
    lo = np.percentile(xyz, 3, axis=0)
    hi = np.percentile(xyz, 97, axis=0)
    return float(np.linalg.norm(hi - lo)), lo, hi


def voxel_downsample(xyz, nrm, target):
    n = len(xyz)
    if n <= target:
        return xyz, nrm
    lo = xyz.min(0)
    span = np.maximum(xyz.max(0) - lo, 1e-12)
    # pick voxel size so that occupied voxels ~ target (volume heuristic, then refine)
    vox = (np.prod(span) / target) ** (1 / 3) * 0.8
    for _ in range(6):
        keys = np.floor((xyz - lo) / vox).astype(np.int64)
        _, idx = np.unique(keys[:, 0] * 73856093 ^ keys[:, 1] * 19349663 ^ keys[:, 2] * 83492791, return_index=True)
        if len(idx) <= target * 1.3:
            break
        vox *= 1.25
    idx = np.sort(idx)
    if len(idx) > target * 1.3:
        idx = np.sort(np.random.default_rng(0).choice(idx, int(target), replace=False))
    return xyz[idx], (nrm[idx] if nrm is not None else None)


def remove_outliers(xyz, nrm, k=16, std_ratio=2.5):
    tree = cKDTree(xyz)
    d, _ = tree.query(xyz, k=k + 1)
    md = d[:, 1:].mean(1)
    keep = md < md.mean() + std_ratio * md.std()
    return xyz[keep], (nrm[keep] if nrm is not None else None)


def estimate_normals(xyz, k=24):
    tree = cKDTree(xyz)
    _, idx = tree.query(xyz, k=k)
    nb = xyz[idx] - xyz[idx].mean(1, keepdims=True)
    cov = np.einsum("nki,nkj->nij", nb, nb)
    _, vecs = np.linalg.eigh(cov)
    return vecs[:, :, 0].astype(np.float32)


def fit_plane(pts):
    c = pts.mean(0)
    _, _, vt = np.linalg.svd(pts - c, full_matrices=False)
    n = vt[2]
    return n, -float(n @ c), c


def _ransac_plane(xyz, nrm, thr, rng, hyps=400, sample_n=60_000):
    """Normal-guided RANSAC: each hypothesis is a random point + its normal."""
    n = len(xyz)
    sub = rng.choice(n, min(n, sample_n), replace=False)
    sx, sn = xyz[sub], nrm[sub].astype(np.float64)
    cand = rng.choice(n, min(n, hyps), replace=False)
    cos_tol = math.cos(math.radians(NORMAL_TOL_DEG))
    best, best_cnt = None, 0
    for i in cand:
        pn = nrm[i].astype(np.float64)
        d = -float(pn @ xyz[i])
        dist = np.abs(sx @ pn + d)
        cnt = int(np.count_nonzero((dist < thr) & (np.abs(sn @ pn) > cos_tol)))
        if cnt > best_cnt:
            best, best_cnt = (pn, d), cnt
    if best is None:
        return None, 0
    return best, best_cnt * n / len(sub)


def _inliers(xyz, nrm, pn, d, thr):
    cos_tol = math.cos(math.radians(NORMAL_TOL_DEG))
    return (np.abs(xyz @ pn + d) < thr) & (np.abs(nrm @ pn) > cos_tol)


def _split_components(pts, link):
    """Connected components of pts within `link` distance (DBSCAN with min_samples=1)."""
    if len(pts) == 0:
        return np.zeros(0, int), 0
    tree = cKDTree(pts)
    pairs = tree.query_pairs(link, output_type="ndarray")
    if len(pairs) == 0:
        return np.arange(len(pts)), len(pts)
    m = coo_matrix((np.ones(len(pairs)), (pairs[:, 0], pairs[:, 1])), shape=(len(pts),) * 2)
    n, labels = connected_components(m, directed=False)
    return labels, n


def detect_planes(xyz, nrm, D, rng):
    thr = INLIER_FRAC_OF_D * D
    N = len(xyz)
    min_inl = max(200, int(0.008 * N))
    remaining = np.ones(N, bool)
    planes = []
    misses = 0
    # link distance for splitting coplanar-but-disjoint surfaces
    nn = cKDTree(xyz).query(xyz[rng.choice(N, min(N, 5000), replace=False)], k=2)[0][:, 1]
    link = max(4.0 * float(np.median(nn)), 0.01 * D)
    while len(planes) < MAX_PLANES and remaining.sum() > MIN_REMAINING_FRAC * N and misses < 3:
        ridx = np.flatnonzero(remaining)
        best, cnt = _ransac_plane(xyz[ridx], nrm[ridx], thr, rng)
        if best is None or cnt < min_inl:
            misses += 1
            continue
        pn, d = best
        sel = ridx[_inliers(xyz[ridx], nrm[ridx], pn, d, thr)]
        for _ in range(3):  # least-squares refinement
            if len(sel) < 10:
                break
            pn, d, _c = fit_plane(xyz[sel])
            sel = ridx[_inliers(xyz[ridx], nrm[ridx], pn, d, thr)]
        comp, ncomp = _split_components(xyz[sel], link)
        if ncomp > 1:
            counts = np.bincount(comp, minlength=ncomp)
            keep_comps = [c for c in np.argsort(-counts) if counts[c] >= min_inl][:4]
        else:
            keep_comps = [0] if len(sel) >= min_inl else []
        if not keep_comps:
            misses += 1
            continue
        misses = 0
        for c in keep_comps:
            idx = sel[comp == c]
            n_, d_, cen = fit_plane(xyz[idx])
            resid = xyz[idx] @ n_ + d_
            planes.append({
                "idx": idx, "n": n_, "d": d_, "centroid": cen,
                "rms": float(np.sqrt(np.mean(resid ** 2))),
            })
            remaining[idx] = False
            if len(planes) >= MAX_PLANES:
                break
    return planes


# ----------------------------------------------------------- classification

def _plane_frame(n, up):
    ref = up if abs(np.dot(n, up)) < 0.9 else np.array([1.0, 0, 0])
    u = _unit(np.cross(ref, n))
    v = np.cross(n, u)
    return u, v


def _weighted_up(planes, up0):
    """Snap the up vector to the biggest near-horizontal planes when they agree."""
    acc = np.zeros(3)
    for p in planes:
        if _ang(p["n"], up0) < HORIZ_TOL_DEG or _ang(-p["n"], up0) < HORIZ_TOL_DEG:
            s = np.sign(np.dot(p["n"], up0)) or 1.0
            acc += s * p["n"] * len(p["idx"])
    if np.linalg.norm(acc) == 0:
        return up0, False
    return _unit(acc), True


def _height(p, up):
    return float(np.dot(up, p["centroid"]))


def classify(planes, xyz, up0, cam_centers):
    up, snapped = _weighted_up(planes, _unit(up0))
    warnings = []
    disagreement = _ang(up, up0)
    if disagreement > 10:
        warnings.append(f"up vector from cameras and dominant planes differ by {disagreement:.0f} deg; using planes")
    if cam_centers is not None and len(cam_centers):
        hc = float(np.median(cam_centers @ up))
    else:
        hc = float(np.median(xyz @ up))
        warnings.append("no camera poses: floor/ceiling split by median point height")
    for p in planes:
        a = min(_ang(p["n"], up), _ang(-p["n"], up))
        p["tilt"] = a
        if a > 90 - WALL_TOL_DEG:
            p["type"] = "wall"
        elif a < HORIZ_TOL_DEG:
            p["type"] = "horizontal"
        else:
            p["type"] = "other"
    horiz = sorted([p for p in planes if p["type"] == "horizontal"], key=lambda p: -len(p["idx"]))
    floor = next((p for p in horiz if _height(p, up) < hc), None)
    ceil = next((p for p in horiz if _height(p, up) >= hc), None)
    for p in horiz:
        p["type"] = "floor" if p is floor else "ceiling" if p is ceil else "other"
    if floor is None:
        warnings.append("no floor plane found")
    if ceil is None:
        warnings.append("no ceiling plane found")
    return up, warnings, hc


def _snap(p, up, kind):
    """Make walls exactly vertical and floor/ceiling exactly level (keeps centroid)."""
    n = p["n"]
    if kind == "wall":
        n = n - np.dot(n, up) * up
    else:
        n = up * (1.0 if np.dot(n, up) >= 0 else -1.0)
    p["n"] = _unit(n)
    p["d"] = -float(p["n"] @ p["centroid"])


def _manhattan(walls, up):
    """If wall directions cluster on a 90-degree grid, snap them. Returns bool."""
    if len(walls) < 2:
        return False
    a1 = _unit(np.cross(up, [1.0, 0.0, 0.0]) if abs(up[0]) < 0.9 else np.cross(up, [0.0, 1.0, 0.0]))
    a2 = np.cross(up, a1)
    th = np.array([math.atan2(w["n"] @ a2, w["n"] @ a1) for w in walls])
    wt = np.array([len(w["idx"]) for w in walls], float)
    c4 = np.sum(wt * np.exp(4j * th)) / wt.sum()
    if abs(c4) < 0.9:
        return False
    base = np.angle(c4) / 4
    dev = np.degrees(np.abs(((th - base) + np.pi / 4) % (np.pi / 2) - np.pi / 4))
    if (wt[dev < 8].sum() / wt.sum()) < 0.8:
        return False
    for w, t in zip(walls, th):
        q = base + round((t - base) / (np.pi / 2)) * (np.pi / 2)
        w["n"] = _unit(math.cos(q) * a1 + math.sin(q) * a2)
        w["d"] = -float(w["n"] @ w["centroid"])
    return True


# ------------------------------------------------------------- measurements

def _extent_axes(p, up):
    """Return (t, up) axes for a wall: horizontal tangent and vertical."""
    t = _unit(np.cross(up, p["n"]))
    return t, up


def _wall_extents(p, up):
    t, _ = _extent_axes(p, up)
    pts = p["pts"]
    s, h = pts @ t, pts @ up
    return (float(np.percentile(s, 2)), float(np.percentile(s, 98)),
            float(np.percentile(h, 2)), float(np.percentile(h, 98)))


def wall_dimensions(walls, up, D, N):
    dims = []
    cos_par = math.cos(math.radians(180 - PARALLEL_TOL_DEG))
    for i in range(len(walls)):
        for j in range(i + 1, len(walls)):
            a, b = walls[i], walls[j]
            c = float(a["n"] @ b["n"])
            if c > cos_par:  # not facing each other (angle < 175 deg)
                continue
            gap = b["centroid"] - a["centroid"]
            if a["n"] @ gap <= 0 or b["n"] @ gap >= 0:
                continue  # inward normals must point toward the other wall
            # tangent: use wall a's; project both extents on it
            t = _unit(np.cross(up, a["n"]))
            sa = a["pts"] @ t
            sb = b["pts"] @ t
            a0, a1 = np.percentile(sa, [2, 98])
            b0, b1 = np.percentile(sb, [2, 98])
            lo, hi = max(a0, b0), min(a1, b1)
            ha, hb = a["pts"] @ up, b["pts"] @ up
            h0 = max(np.percentile(ha, 2), np.percentile(hb, 2))
            h1 = min(np.percentile(ha, 98), np.percentile(hb, 98))
            if hi <= lo or h1 <= h0:
                continue
            frac = (hi - lo) / max(min(a1 - a0, b1 - b0), 1e-9)
            if frac < MIN_OVERLAP:
                continue
            # measure at the middle of the overlap on wall a
            s_mid, h_mid = (lo + hi) / 2, (h0 + h1) / 2
            base = a["centroid"] - (a["centroid"] @ t) * t - (a["centroid"] @ up) * up
            m = base + s_mid * t + h_mid * up
            m = m - (a["n"] @ m + a["d"]) * a["n"]  # land exactly on plane a
            dist = abs(float(b["n"] @ m + b["d"]))
            par_err = 180 - _ang(a["n"], b["n"])
            conf = _confidence(min(len(a["idx"]), len(b["idx"])), N,
                               max(a["rms"], b["rms"]), D, par_err, frac)
            dims.append({
                "a": a["id"], "b": b["id"], "kind": "wall_wall",
                "dist": round(dist, 6), "conf": conf,
                "p0": [round(float(x), 6) for x in m],
                "p1": [round(float(x), 6) for x in (m - (b["n"] @ m + b["d"]) * b["n"])],
            })
    return dims


def _confidence(min_inl, N, rms, D, par_err, overlap):
    t_inl = min(1.0, min_inl / (0.03 * N))
    t_rms = max(0.0, 1 - (rms / D) / 0.01)
    t_par = max(0.0, 1 - par_err / PARALLEL_TOL_DEG)
    t_ovl = min(1.0, overlap / 0.6)
    ts = [t_inl, t_rms, t_par, t_ovl]
    return round(0.5 * float(np.mean(ts)) + 0.5 * float(min(ts)), 3)


def height_dimension(floor, ceil, up, D, N):
    if floor is None or ceil is None:
        return None
    pts = floor["pts"]
    cdot = float(ceil["n"] @ up)
    if abs(cdot) < 1e-6:
        return None
    # keep floor points that lie under the ceiling's footprint
    t = _unit(np.cross(up, [1.0, 0.0, 0.0]) if abs(up[0]) < 0.9 else np.cross(up, [0.0, 1.0, 0.0]))
    w = np.cross(up, t)
    cp = ceil["pts"]
    box = [(cp @ t).min(), (cp @ t).max(), (cp @ w).min(), (cp @ w).max()]
    m = (pts @ t > box[0]) & (pts @ t < box[1]) & (pts @ w > box[2]) & (pts @ w < box[3])
    sample = pts[m] if m.sum() >= 50 else pts
    hs = np.abs(-(sample @ ceil["n"] + ceil["d"]) / cdot)
    dist = float(np.median(hs))
    conf = _confidence(min(len(floor["idx"]), len(ceil["idx"])), N,
                       max(floor["rms"], ceil["rms"]), D, 0.0, 1.0 if m.sum() >= 50 else 0.3)
    c = floor["centroid"]
    p0 = c - (floor["n"] @ c + floor["d"]) * floor["n"]
    p1 = p0 - (ceil["n"] @ p0 + ceil["d"]) / cdot * up
    return {"a": floor["id"], "b": ceil["id"], "kind": "height", "dist": round(dist, 6),
            "conf": conf, "p0": [round(float(x), 6) for x in p0],
            "p1": [round(float(x), 6) for x in p1]}


# --------------------------------------------------------------------- main

def _plane_json(p, up, kind_override=None):
    u, v = _plane_frame(p["n"], up)
    origin = p["centroid"]
    pts = p["pts"]
    uv = np.stack([(pts - origin) @ u, (pts - origin) @ v], 1)
    lo, hi = np.percentile(uv, 1, axis=0), np.percentile(uv, 99, axis=0)
    uv = uv[np.all((uv >= lo) & (uv <= hi), axis=1)]
    boundary = []
    if len(uv) >= 3:
        try:
            h = ConvexHull(uv)
            boundary = [[round(float(x), 5), round(float(y), 5)] for x, y in uv[h.vertices]]
        except Exception:
            boundary = []
    if not boundary:
        boundary = [[float(lo[0]), float(lo[1])], [float(hi[0]), float(lo[1])],
                    [float(hi[0]), float(hi[1])], [float(lo[0]), float(hi[1])]]
    return {
        "id": p["id"], "type": p["type"],
        "n": [round(float(x), 6) for x in p["n"]], "d": round(float(p["d"]), 6),
        "inliers": int(len(p["idx"])), "rms": round(p["rms"], 6),
        "boundary": boundary,
        "frame": {"origin": [round(float(x), 6) for x in origin],
                  "u": [round(float(x), 6) for x in u], "v": [round(float(x), 6) for x in v]},
    }


def analyze_cloud(xyz, nrm=None, cameras=None, model="fused.ply", m_per_unit=None, seed=0):
    rng = np.random.default_rng(seed)
    n_in = len(xyz)
    D, lo, hi = robust_scene_size(xyz)
    # clip floaters far outside the robust box, then clean
    pad = 0.25 * (hi - lo)
    ok = np.all((xyz > lo - pad) & (xyz < hi + pad), axis=1)
    xyz, nrm = xyz[ok], (nrm[ok] if nrm is not None else None)
    xyz, nrm = voxel_downsample(xyz, nrm, TARGET_POINTS)
    xyz, nrm = remove_outliers(xyz, nrm)
    nrm = estimate_normals(xyz) if nrm is None else nrm.astype(np.float32)
    nrm = nrm / np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
    N = len(xyz)

    cam_c = np.array(cameras["centers"]) if cameras and cameras.get("centers") else None
    if cameras and cameras.get("ups"):
        up0 = _unit(np.mean(np.array(cameras["ups"]), axis=0))
        up_src = "cameras"
    else:
        up0 = np.array([0.0, -1.0, 0.0])  # COLMAP world is usually Y-down
        up_src = "assumed_y_down"

    planes = detect_planes(xyz, nrm, D, rng)
    warnings = []
    if not planes:
        return {"version": LAYOUT_VERSION, "model": model, "error": "no planes found",
                "planes": [], "dimensions": [], "warnings": ["no planes found"]}
    up, w, hc = classify(planes, xyz, up0, cam_c)
    warnings += w
    for p in planes:
        p["pts"] = xyz[p["idx"]]

    # drop unclassifiable noise and snap
    for p in planes:
        if p["type"] in ("wall", "floor", "ceiling"):
            _snap(p, up, "wall" if p["type"] == "wall" else "level")
    walls = [p for p in planes if p["type"] == "wall"]
    manhattan = _manhattan(walls, up)

    # orient wall normals toward the room interior
    center = cam_c.mean(0) if cam_c is not None else np.median(xyz, axis=0)
    for p in planes:
        if p["type"] == "wall" and p["n"] @ (center - p["centroid"]) < 0:
            p["n"], p["d"] = -p["n"], -p["d"]
        elif p["type"] == "floor" and p["n"] @ up < 0:
            p["n"], p["d"] = -p["n"], -p["d"]
        elif p["type"] == "ceiling" and p["n"] @ up > 0:
            p["n"], p["d"] = -p["n"], -p["d"]
    order = {"floor": 0, "ceiling": 1, "wall": 2, "other": 3}
    planes.sort(key=lambda p: (order.get(p["type"], 3), -len(p["idx"])))
    for i, p in enumerate(planes):
        p["id"] = f"p{i}"

    floor = next((p for p in planes if p["type"] == "floor"), None)
    ceil = next((p for p in planes if p["type"] == "ceiling"), None)
    dims = wall_dimensions(walls, up, D, N)
    hd = height_dimension(floor, ceil, up, D, N)
    if hd:
        dims.append(hd)
    if len(walls) < 2:
        warnings.append("fewer than 2 walls found; no wall-to-wall dimensions")

    return {
        "version": LAYOUT_VERSION,
        "model": model,
        "units": "colmap",
        "scale": {"m_per_unit": m_per_unit, "source": "manual" if m_per_unit else "none", "ref_len_m": None},
        "up": [round(float(x), 6) for x in up],
        "up_source": up_src,
        "manhattan": bool(manhattan),
        "scene_size": round(D, 6),
        "planes": [_plane_json(p, up) for p in planes],
        "dimensions": dims,
        "stats": {"points_in": int(n_in), "points_used": int(N), "planes": len(planes),
                  "walls": len(walls), "camera_height": round(hc, 6)},
        "warnings": warnings,
    }


def analyze_file(ply_path, cameras=None, model="fused.ply", m_per_unit=None):
    xyz, nrm = read_ply_points(ply_path)
    return analyze_cloud(xyz, nrm, cameras, model, m_per_unit)


if __name__ == "__main__":
    import sys
    out = analyze_file(sys.argv[1])
    print(json.dumps(out, indent=1))
