"""Synthetic-room test: python3 tests/test_analyze.py"""
import os, sys, time
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import analyze


def room(W=4.0, L=3.0, H=2.5, per=60000, noise=0.004, seed=1):
    r = np.random.default_rng(seed)
    pts, nrm = [], []
    def face(axis, val, a_rng, b_rng, n):
        a = r.uniform(*a_rng, n); b = r.uniform(*b_rng, n)
        p = np.zeros((n, 3)); idx = [i for i in range(3) if i != axis]
        p[:, axis] = val; p[:, idx[0]] = a; p[:, idx[1]] = b
        nn = np.zeros((n, 3)); nn[:, axis] = 1
        pts.append(p + r.normal(0, noise, p.shape)); nrm.append(nn)
    face(2, 0, (0, W), (0, L), per)       # floor z=0
    face(2, H, (0, W), (0, L), per // 2)  # ceiling
    face(0, 0, (0, L), (0, H), per // 2)  # walls
    face(0, W, (0, L), (0, H), per // 2)
    face(1, 0, (0, W), (0, H), per // 2)
    face(1, L, (0, W), (0, H), per // 2)
    # table top (horizontal clutter) and floaters
    face(2, 0.75, (1, 2), (1, 2), per // 8)
    pts.append(r.uniform(-1, 5, (2000, 3)))
    nrm.append(np.tile([0, 0, 1.0], (2000, 1)))
    return np.vstack(pts), np.vstack(nrm)


def run(use_normals, rot, scale):
    xyz, nrm = room()
    cams = np.stack([np.array([2, 1.5, 1.4]) + r for r in np.random.default_rng(3).normal(0, .3, (30, 3))])
    ups = np.tile([0, 0, 1.0], (30, 1))
    R = np.linalg.qr(np.random.default_rng(rot).normal(size=(3, 3)))[0]
    if np.linalg.det(R) < 0: R[:, 0] *= -1
    xyz2, cams2, ups2 = (xyz @ R.T) * scale, (cams @ R.T) * scale, ups @ R.T
    nrm2 = nrm @ R.T
    t = time.time()
    out = analyze.analyze_cloud(xyz2, nrm2 if use_normals else None,
                                {"centers": cams2.tolist(), "ups": ups2.tolist()})
    return out, time.time() - t, scale


for un in (True, False):
    out, dt, sc = run(un, 7, 3.7)
    types = [p["type"] for p in out["planes"]]
    d = sorted(round(x["dist"] / sc, 2) for x in out["dimensions"] if x["kind"] == "wall_wall")
    h = [round(x["dist"] / sc, 2) for x in out["dimensions"] if x["kind"] == "height"]
    print(f"normals={un} {dt:.1f}s types={types} manhattan={out['manhattan']} wall_dists={d} height={h} warn={out['warnings']}")
    assert types.count("floor") == 1 and types.count("ceiling") == 1 and types.count("wall") == 4, types
    assert d == [3.0, 4.0] or all(abs(a - b) < 0.05 for a, b in zip(d, [3.0, 4.0])), d
    assert h and abs(h[0] - 2.5) < 0.05, h
print("OK")
