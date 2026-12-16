"""Bake the muscle-group texture for the MakeHuman body (CC0) and write the mesh as mh.json + muscles.png.

The muscles are drawn as smooth closed curves on a 2D map from the front and from the back (FRONT, BACK
below, in decimetres of the model). Shapes may overlap: where two meet they are split down the middle.
Each muscle then grows out to the body's outline, except into bare zones (joints, hands, neck). Seams
between groups are thick, lines between parts of one group thin. Every texel of the body's UV map takes
its muscle from the front or back map depending on which way its surface faces.

Usage: python bake.py ASSETS BUILD [RES] [BUILD/male.npy]
Texture: R = group id (index into GROUPS), G = coverage (0 in seams and on bare skin).
"""
import base64, json, sys
import numpy as np
import trimesh
from scipy import ndimage
from PIL import Image

D, OUT = sys.argv[1], sys.argv[2]  # assets folder, build folder
RES = int(sys.argv[3]) if len(sys.argv) > 3 else 2048

GROUPS = ["skin", "quads", "hams", "glutes", "abd", "add", "calves", "tib", "abs", "obl", "lowback",
          "chest", "fdelt", "sdelt", "rdelt", "biceps", "triceps", "fore", "upback", "lats"]
G = {g: i for i, g in enumerate(GROUPS)}

# ---------- mesh with UVs (body group only)
V, VT, FV, FT, cur = [], [], [], [], None
for line in open(f"{D}/base.obj"):
    if line.startswith("v "):
        V.append([float(x) for x in line.split()[1:4]])
    elif line.startswith("vt "):
        VT.append([float(x) for x in line.split()[1:3]])
    elif line.startswith("g "):
        cur = line.split()[1]
    elif line.startswith("f ") and cur == "body":
        tok = [t.split("/") for t in line.split()[1:]]
        iv, it = [int(t[0]) - 1 for t in tok], [int(t[1]) - 1 for t in tok]
        for k in range(1, len(iv) - 1):
            FV.append([iv[0], iv[k], iv[k + 1]]); FT.append([it[0], it[k], it[k + 1]])
V, VT, FV, FT = np.array(V), np.array(VT), np.array(FV), np.array(FT)
if len(sys.argv) > 4:
    V = np.load(sys.argv[4])  # a reshaped body (male.npy)
used = np.unique(FV)
remap = -np.ones(len(V), int); remap[used] = np.arange(len(used))
P0, FV = V[used], remap[FV]
N0 = trimesh.Trimesh(P0, FV, process=False).vertex_normals

skel = json.load(open(f"{D}/default.mhskel"))
J = {k: V[v].mean(0) for k, v in skel["joints"].items()}
B = skel["bones"]
head = lambda b: J[B[b]["head"]]
tail = lambda b: J[B[b]["tail"]]
W = json.load(open(f"{D}/default_weights.mhw"))["weights"]
CAT = {"thigh": ["upperleg01", "upperleg02"], "shin": ["lowerleg01", "lowerleg02"], "uparm": ["upperarm01", "upperarm02"],
       "fore": ["lowerarm01", "lowerarm02"], "shoulder": ["shoulder01"], "clav": ["clavicle"], "pelvis": ["pelvis"],
       "torso": ["spine01", "spine02", "spine03", "spine04", "spine05", "breast", "root"], "neck": ["neck01", "neck02", "neck03"]}
cats = list(CAT) + ["other"]
S0 = np.zeros((len(P0), len(cats)))
for bone, pairs in W.items():
    base = bone.split(".")[0]
    c = next((i for i, (k, names) in enumerate(CAT.items()) if base in names), len(cats) - 1)
    for vi, w in pairs:
        if remap[vi] >= 0:
            S0[remap[vi], c] += w

# ---------- rasterise the UV map: per texel, the triangle and barycentrics
tex_tri = -np.ones((RES, RES), np.int32)
tex_bar = np.zeros((RES, RES, 3), np.float32)
UV = VT[FT] * (RES - 1)  # (nf,3,2), v up
for fi, (a, b, c) in enumerate(UV):
    lo = np.floor(np.minimum(np.minimum(a, b), c)).astype(int); hi = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)
    xs, ys = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
    px, py = xs.ravel() + 0.0, ys.ravel() + 0.0
    d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
    if abs(d) < 1e-12:
        continue
    w0 = ((b[1] - c[1]) * (px - c[0]) + (c[0] - b[0]) * (py - c[1])) / d
    w1 = ((c[1] - a[1]) * (px - c[0]) + (a[0] - c[0]) * (py - c[1])) / d
    w2 = 1 - w0 - w1
    ok = (w0 >= -0.02) & (w1 >= -0.02) & (w2 >= -0.02)
    tx, ty = xs.ravel()[ok], ys.ravel()[ok]
    inb = (tx >= 0) & (tx < RES) & (ty >= 0) & (ty < RES)
    tex_tri[ty[inb], tx[inb]] = fi
    tex_bar[ty[inb], tx[inb]] = np.stack([w0[ok], w1[ok], w2[ok]], -1)[inb]
filled = tex_tri >= 0
ty, tx = np.nonzero(filled)
tri = FV[tex_tri[ty, tx]]
bar = tex_bar[ty, tx][..., None]
P = (P0[tri] * bar).sum(1)
N = (N0[tri] * bar).sum(1); N /= np.linalg.norm(N, axis=1, keepdims=True)
cat = np.array(cats)[(S0[tri] * bar).sum(1).argmax(1)]
side = np.where(P[:, 0] >= 0, 1, -1)
print(f"{filled.sum()} texels to classify")

# ---------- the muscle map, drawn in 2D from the front and from the back (decimetres; +x = the body's left
# from the front, the body's right from the back). Each muscle is a smooth closed curve; shapes overlap on
# purpose and are split down the middle where they meet, so the body is tiled with thin seams between muscles.
from PIL import ImageDraw
PX = 100  # pixels per dm (1 px = 1 mm)
X0, X1, Y0, Y1 = -5.4, 5.4, -8.7, 9.4
W2, H2 = int((X1 - X0) * PX), int((Y1 - Y0) * PX)
SEAM = 1.7
SEAM_GROUP, SEAM_IN = 3.2, 0.9  # half-widths in px (1 px = 1 mm)  # half-width of a seam, px

def spline(pts, k=14):
    P_ = np.array(pts, float); n = len(P_); out = []
    for i in range(n):
        p0, p1, p2, p3 = P_[i - 1], P_[i], P_[(i + 1) % n], P_[(i + 2) % n]
        for t in np.linspace(0, 1, k, endpoint=False):
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    return out
S = lambda g, pts, p=0: (g, p, pts)
FRONT = [
    S("chest", [(0.06, 5.9), (0.9, 6.18), (1.6, 6.05), (1.9, 5.35), (1.72, 4.7), (1.2, 4.22), (0.6, 4.12), (-0.05, 4.3)]),
    S("upback", [(0.42, 6.75), (0.75, 6.5), (1.45, 6.32), (1.55, 6.15), (0.95, 6.2), (0.5, 6.4)], 3),
    S("fdelt", [(1.5, 6.18), (2.05, 6.22), (2.38, 5.82), (2.5, 5.25), (2.38, 4.92), (2.12, 4.95), (1.85, 5.4), (1.6, 5.8)]),
    S("sdelt", [(2.12, 6.2), (2.48, 5.95), (2.7, 5.38), (2.6, 4.92), (2.36, 5.1), (2.22, 5.7)]),
    S("biceps", [(2.18, 5.02), (2.6, 5.08), (3.05, 4.62), (3.48, 4.12), (3.64, 3.76), (3.36, 3.52), (2.9, 3.84), (2.3, 4.38), (1.9, 4.74)]),
    S("fore", [(3.48, 3.98), (3.95, 3.72), (4.42, 3.16), (4.82, 2.72), (4.62, 2.58), (4.15, 2.95), (3.62, 3.45)], 0),
    S("fore", [(3.3, 3.52), (3.72, 3.46), (4.22, 2.94), (4.66, 2.54), (4.5, 2.38), (3.95, 2.74), (3.38, 3.18)], 1),
    S("biceps", [(3.05, 4.58), (3.5, 4.18), (3.66, 3.86), (3.38, 3.92), (2.98, 4.28)], 1),
    S("chest", [(1.25, 4.55), (1.75, 4.95), (1.95, 4.55), (1.55, 4.3)], 1),
    S("abs", [(-0.05, 4.18), (0.72, 4.18), (0.76, 3.52), (-0.05, 3.5)], 0),
    S("abs", [(-0.05, 3.56), (0.78, 3.58), (0.8, 2.92), (-0.05, 2.9)], 1),
    S("abs", [(-0.05, 2.96), (0.8, 2.98), (0.8, 2.32), (-0.05, 2.3)], 2),
    S("abs", [(-0.05, 2.36), (0.78, 2.38), (0.66, 1.5), (0.36, 1.02), (-0.05, 0.92)], 3),
    S("obl", [(0.95, 4.2), (1.75, 4.55), (1.65, 3.6), (1.4, 3.0), (1.5, 2.2), (1.62, 1.4), (1.05, 1.22), (0.74, 1.8), (0.76, 3.0)]),
    S("abd", [(1.28, 1.4), (1.8, 1.25), (1.98, 0.45), (1.8, -0.15), (1.45, 0.45)]),
    S("add", [(0.18, 0.28), (0.75, 0.62), (1.06, 0.42), (1.02, -0.8), (0.96, -1.9), (0.74, -2.3), (0.42, -1.4), (0.12, -0.2)]),
    S("quads", [(1.0, 0.78), (1.36, 0.82), (1.52, -0.5), (1.52, -2.2), (1.38, -2.98), (1.18, -2.92), (1.08, -2.0), (0.94, -0.5)], 0),
    S("quads", [(1.44, 0.62), (1.88, 0.42), (2.05, -1.0), (1.98, -2.3), (1.76, -3.08), (1.5, -2.92), (1.56, -1.5)], 1),
    S("quads", [(1.02, -1.88), (1.3, -2.28), (1.42, -2.9), (1.26, -3.22), (0.98, -3.06), (0.78, -2.6), (0.84, -2.12)], 2),
    S("tib", [(1.55, -3.74), (1.88, -3.78), (2.2, -4.6), (2.18, -5.6), (2.02, -6.62), (1.84, -6.5), (1.74, -5.5), (1.6, -4.5)]),
    S("calves", [(1.12, -3.74), (1.46, -3.8), (1.62, -4.5), (1.58, -5.5), (1.46, -5.82), (1.24, -5.0), (1.08, -4.3)], 0),
    S("calves", [(1.28, -5.58), (1.62, -5.38), (1.86, -6.6), (1.7, -6.92), (1.44, -6.4)], 2),
]
BACK = [
    S("upback", [(-0.05, 6.92), (0.45, 6.86), (0.75, 6.45), (1.6, 6.26), (1.92, 6.05), (1.45, 5.75), (0.9, 5.3), (0.5, 4.4), (0.25, 3.66), (-0.05, 3.5)], 0),
    S("upback", [(0.95, 5.62), (1.6, 5.78), (1.92, 5.32), (1.78, 4.86), (1.3, 4.76), (0.84, 5.0)], 1),
    S("rdelt", [(1.75, 6.16), (2.22, 6.06), (2.5, 5.6), (2.56, 5.05), (2.3, 4.86), (2.0, 5.25), (1.7, 5.66)]),
    S("sdelt", [(2.12, 6.2), (2.48, 5.95), (2.7, 5.38), (2.6, 4.92), (2.36, 5.1), (2.22, 5.7)]),
    S("triceps", [(2.18, 5.02), (2.6, 5.08), (3.05, 4.62), (3.48, 4.12), (3.64, 3.76), (3.36, 3.52), (2.9, 3.84), (2.3, 4.38), (1.9, 4.74)]),
    S("fore", [(3.48, 3.98), (3.95, 3.72), (4.42, 3.16), (4.82, 2.72), (4.62, 2.58), (4.15, 2.95), (3.62, 3.45)], 0),
    S("fore", [(3.3, 3.52), (3.72, 3.46), (4.22, 2.94), (4.66, 2.54), (4.5, 2.38), (3.95, 2.74), (3.38, 3.18)], 1),
    S("triceps", [(2.0, 4.76), (2.5, 4.46), (3.1, 3.9), (3.36, 3.56), (2.95, 3.78), (2.28, 4.34)], 1),
    S("lats", [(0.6, 4.76), (1.3, 4.7), (1.78, 4.76), (1.72, 4.0), (1.46, 3.1), (1.36, 2.3), (0.9, 2.0), (0.46, 2.2), (0.4, 3.2), (0.5, 4.1)]),
    S("lowback", [(-0.05, 3.62), (0.36, 3.7), (0.52, 2.6), (0.52, 1.75), (0.32, 1.42), (-0.05, 1.42)]),
    S("obl", [(1.28, 2.95), (1.6, 2.75), (1.66, 1.82), (1.52, 1.46), (1.08, 1.56), (1.02, 2.12)], 1),
    S("abd", [(0.58, 1.78), (1.2, 1.78), (1.72, 1.56), (1.92, 1.0), (1.6, 0.94), (1.1, 1.25), (0.62, 1.42)]),
    S("glutes", [(-0.05, 1.38), (0.6, 1.44), (1.3, 1.18), (1.82, 0.72), (1.88, 0.1), (1.52, -0.26), (0.9, -0.38), (0.35, -0.28), (-0.05, 0.0)]),
    S("add", [(0.18, -0.08), (0.56, -0.2), (0.76, -1.4), (0.8, -2.3), (0.55, -1.6), (0.28, -0.9)]),
    S("hams", [(1.2, -0.12), (1.68, 0.0), (1.94, -1.2), (1.88, -2.4), (1.72, -3.22), (1.5, -3.12), (1.4, -2.0), (1.24, -1.0)], 0),
    S("hams", [(0.46, -0.26), (1.06, -0.22), (1.36, -1.1), (1.42, -2.3), (1.3, -3.12), (1.1, -3.22), (0.86, -2.4), (0.56, -1.3)], 1),
    S("calves", [(1.04, -3.6), (1.5, -3.55), (1.56, -4.4), (1.52, -5.4), (1.36, -5.72), (1.14, -5.0), (0.98, -4.2)], 0),
    S("calves", [(1.56, -3.55), (1.96, -3.6), (2.22, -4.4), (2.12, -5.2), (1.76, -5.5), (1.6, -4.5)], 1),
    S("calves", [(1.3, -5.5), (2.06, -5.3), (1.96, -6.5), (1.8, -6.9), (1.56, -6.6)], 2),
]
FRONT_SKIN = [  # joints and places that stay bare
    S("skin", [(1.2, -3.12), (1.75, -3.15), (1.9, -3.45), (1.7, -3.72), (1.2, -3.7), (1.05, -3.4)]),
    S("skin", [(3.3, 3.62), (3.62, 3.82), (3.75, 3.62), (3.5, 3.4)]),
    S("skin", [(4.5, 2.62), (4.95, 2.85), (5.1, 2.4), (4.6, 2.2)]),
    S("skin", [(-0.2, 0.9), (0.22, 0.92), (0.85, 0.78), (1.08, 0.58), (0.35, 0.12), (0.12, -0.1), (-0.2, -0.1)]),
    S("skin", [(-0.2, 7.4), (0.66, 7.4), (0.6, 6.62), (0.32, 6.42), (-0.2, 6.38)]),
    S("skin", [(4.42, 2.78), (5.4, 3.05), (5.7, 1.4), (4.2, 1.5)]),
    S("skin", [(1.6, -6.75), (2.3, -6.7), (2.4, -8.6), (1.5, -8.6)]),
]
BACK_SKIN = [
    S("skin", [(4.42, 2.78), (5.4, 3.05), (5.7, 1.4), (4.2, 1.5)]),
    S("skin", [(-0.2, 7.6), (0.7, 7.6), (0.62, 7.0), (-0.2, 7.0)]),
    S("skin", [(1.1, -3.3), (1.95, -3.32), (2.0, -3.56), (1.1, -3.56)]),
    S("skin", [(3.3, 3.62), (3.62, 3.82), (3.75, 3.62), (3.5, 3.4)]),
    S("skin", [(4.5, 2.62), (4.95, 2.85), (5.1, 2.4), (4.6, 2.2)]),
    S("skin", [(1.6, -6.95), (2.3, -6.9), (2.4, -8.6), (1.5, -8.6)]),
]
GROW = 45  # px a muscle may grow to reach the body's outline

def outline(sx):
    im = Image.new("L", (W2, H2), 0); d = ImageDraw.Draw(im)
    for t in P0[FV]:
        d.polygon([((sx * x - X0) * PX, (Y1 - y) * PX) for x, y, z in t], fill=255)
    return np.asarray(im) > 0

def poly_mask(pts, sgn):
    im = Image.new("L", (W2, H2), 0)
    ImageDraw.Draw(im).polygon([((sgn * x - X0) * PX, (Y1 - y) * PX) for x, y in spline(pts)], fill=255)
    return np.asarray(im) > 0

def paint(shapes, skins, sx):
    sil = outline(sx)
    ds, gs = [], []
    for g, p, pts in shapes:
        for sgn in (1, -1):
            ds.append(ndimage.distance_transform_edt(poly_mask(pts, sgn)).astype(np.float32)); gs.append(G[g])
    D_ = np.stack(ds)
    inst = D_.argmax(0) + 1
    inst[D_.max(0) <= 0] = 0
    del D_
    # grow every muscle out to the outline (nearest muscle wins), but not into bare zones
    dist, (iy, ix) = ndimage.distance_transform_edt(inst == 0, return_indices=True)
    inst = np.where(dist <= GROW, inst[iy, ix], 0)
    bare = np.zeros_like(sil)
    for g, p, pts in skins:
        for sgn in (1, -1):
            bare |= poly_mask(pts, sgn)
    inst[bare | ~sil] = 0
    # seams: distance to any other muscle or to bare skin, ignoring the outside of the body
    # thick seams between groups (and against bare skin), thin contour lines between parts of one group
    cov = np.zeros((H2, W2), np.float32)
    gi = np.concatenate([[0], gs])[inst]
    for k in range(1, len(gs) + 1):
        reg = inst == k
        if not reg.any():
            continue
        same = (gi == gs[k - 1]) & (inst > 0)
        d_any = ndimage.distance_transform_edt(reg | ~sil)
        d_grp = ndimage.distance_transform_edt(same | ~sil)
        c_in = np.clip((d_any[reg] - SEAM_IN) / 1.2, 0, 1)
        c_grp = np.clip((d_grp[reg] - SEAM_GROUP) / 1.5, 0, 1)
        cov[reg] = np.minimum(c_in, c_grp)
    lab = np.concatenate([[0], gs]).astype(np.int16)[inst]
    return lab, cov

front_lab, front_cov = paint(FRONT, FRONT_SKIN, 1)
back_lab, back_cov = paint(BACK, BACK_SKIN, -1)
Image.fromarray((np.hstack([front_cov, back_cov]) * 255).astype(np.uint8)).save(f"{OUT}/map2d.png")
np.save(f"{OUT}/map2d_lab.npy", np.hstack([front_lab, back_lab]))

def look(lab, cov, x, yy):
    i = np.clip(((Y1 - yy) * PX).astype(int), 0, H2 - 1); j = np.clip(((x - X0) * PX).astype(int), 0, W2 - 1)
    return lab[i, j], cov[i, j]
lf, cf = look(front_lab, front_cov, P[:, 0], P[:, 1])
lb, cb = look(back_lab, back_cov, -P[:, 0], P[:, 1])
nz = N[:, 2]
wf = np.clip(nz / 0.05, 0, 1); wb = np.clip(-nz / 0.05, 0, 1)
cf = cf * wf; cb = cb * wb
use_f = cf >= cb
glab = np.where(use_f, lf, lb); gcov = np.where(use_f, cf, cb)
body = ~np.isin(cat, ["other"])  # no muscles on head, hands, feet
gcov[~body] = 0; glab[~body] = 0
grp_img = np.zeros((RES, RES), np.uint8); cov_img = np.zeros((RES, RES), np.float32)
grp_img[ty, tx] = glab; cov_img[ty, tx] = gcov
# spread into empty texels so UV borders do not show
_, (iy, ix) = ndimage.distance_transform_edt(~filled, return_indices=True)
grp_img = grp_img[iy, ix]; cov_img = cov_img[iy, ix]
rgb = np.zeros((RES, RES, 3), np.uint8)
rgb[..., 0] = grp_img; rgb[..., 1] = (cov_img * 255).astype(np.uint8)
Image.fromarray(rgb[::-1]).save(f"{OUT}/muscles.png", optimize=True)

# ---------- mesh out: one vertex per (v, vt) pair
pairs = np.stack([FV.ravel(), FT.ravel()], 1)
uniq, inv = np.unique(pairs, axis=0, return_inverse=True)
idx = inv.reshape(-1, 3)
pos, uv, nor = P0[uniq[:, 0]] * 0.1, VT[uniq[:, 1]], N0[uniq[:, 0]]
pos[:, 1] -= pos[:, 1].min()
pos[:, 2] -= (pos[:, 2].max() + pos[:, 2].min()) / 2
lo, hi = pos.min(0), pos.max(0)
qpos = np.round((pos - lo) / (hi - lo) * 65535 - 32768).astype(np.int16)
quv = np.round(np.clip(uv, 0, 1) * 65535).astype(np.uint16)
qn = np.round(nor * 127).astype(np.int8)
qi = idx.astype(np.uint16 if len(uniq) < 65536 else np.uint32)
meta, off, blobs = {"count": len(uniq), "min": lo.tolist(), "max": hi.tolist(), "groups": GROUPS,
                    "index32": bool(len(uniq) >= 65536), "views": {}}, 0, []
for name, arr in [("position", qpos), ("normal", qn), ("uv", quv), ("index", qi)]:
    b = arr.tobytes(); pad = (-len(b)) % 4
    meta["views"][name] = [off, arr.size]; blobs.append(b + b"\0" * pad); off += len(b) + pad
meta["data"] = base64.b64encode(b"".join(blobs)).decode()
json.dump(meta, open(f"{OUT}/mh.json", "w"), separators=(",", ":"))
np.save(f"{OUT}/mh_tex_preview.npy", {"p": pos, "f": idx, "uv": uv, "n": nor}, allow_pickle=True)
print(f"{len(uniq)} verts {len(idx)} tris, mh.json {len(meta['data']) / 1e6:.2f} MB")
