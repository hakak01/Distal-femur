"""Builds assets/knee/ = the CT leg of assets/ct with the knee bent, for the retrograde entry page. Already run; only needed to rebuild.
usage (repo root): pip install numpy scipy trimesh scikit-image fast-simplification rtree; python3 tools/build_knee.py [degrees, default 45]
Femur: not moved, same frame as assets/ct. Tibia + fibula: turned about the axis through the middle of both posterior condyles, then slid until the joint gap is as in the CT.
Patella: turned 0.65 x knee angle, slid down the groove with the tendon length kept. Muscle and skin: bent smoothly between thigh and leg (a model, not a scan of a bent knee)."""
import gzip, json, os, sys
import numpy as np, trimesh
from scipy import ndimage as ndi
from scipy.optimize import brentq
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation as Ro
from skimage import measure

TH = float(sys.argv[1]) if len(sys.argv) > 1 else 45.0
SRC, OUT = 'assets/ct/', 'assets/knee/'
meta = json.load(open(SRC + 'meta.json')); vm = meta['volume']; SP = vm['spacing']; lo = np.array(vm['corner'])
nx, ny, nz = vm['dims']
U = np.cumsum(np.frombuffer(gzip.open(SRC + vm['file']).read(), np.uint8).reshape(nz, ny, nx), axis=2, dtype=np.uint8)
g = trimesh.load(SRC + 'anatomy.glb').geometry
fem, tib, fib, pat = (g[k] for k in ('femur', 'tibia', 'fibula', 'patella'))

# ---------- flexion axis: circles on both posterior condyles
P = fem.vertices[fem.vertices[:, 2] > -60]; ax = []
for sgn in (-1, 1):
    q = P[(P[:, 0] * sgn > 12) & (P[:, 0] * sgn < 36) & (P[:, 1] < 0) & (P[:, 2] > -42)]; c = np.array([-10., -22.])
    for _ in range(15):
        d = q[:, 1:] - c; a = np.degrees(np.arctan2(-d[:, 0], d[:, 1])); r = np.hypot(*d.T)
        e = np.array([q[np.where(k)[0][r[k].argmax()]] for k in ((a > t) & (a < t + 5) for t in range(10, 110, 5)) if k.any()])
        x = np.linalg.lstsq(np.c_[2 * e[:, 1:], np.ones(len(e))], (e[:, 1:] ** 2).sum(1), rcond=None)[0]; c = x[:2]
    ax.append([e[:, 0].mean(), *c])
ax = np.array(ax); c0 = ax.mean(0); u = ax[1] - ax[0]; u /= np.linalg.norm(u)
print('flexion axis: lateral', ax[0].round(1), 'medial', ax[1].round(1))

# ---------- bone positions
KF = cKDTree(fem.vertices[fem.vertices[:, 2] > -110]); T0 = tib.vertices[tib.vertices[:, 2] < 40]
gap = lambda V: min(KF.query(V)[0][V[:, 0] < -8].min(), KF.query(V)[0][V[:, 0] > 8].min())
RT = Ro.from_rotvec(u * np.radians(TH)).as_matrix(); down = RT @ np.array([0, .028, .9996]); g0 = gap(T0)
sh = max(s for s in np.linspace(-6, 6, 49) if gap((T0 - c0) @ RT.T + c0 - down * s) >= g0)
oT = c0 - down * sh; leg = lambda V: (V - c0) @ RT.T + oT
p = pat.vertices; pole = p[p[:, 2].argmax()]; b = tib.vertices[abs(tib.vertices[:, 2] - 40) < 1.5]; tub = b[b[:, 1].argmax()]; L = np.linalg.norm(tub - pole)
RP = Ro.from_rotvec([np.radians(.65 * TH), 0, 0]).as_matrix(); cp = p.mean(0); q = (p - cp) @ RP.T; pg = KF.query(p)[0].min()
def yat(z):
    f = lambda y: KF.query(q + [cp[0], y, z])[0].min() - pg
    y = next(y for y in np.arange(75, 15, -1.) if f(y) < 0); return brentq(f, y, y + 1)
h = lambda z: np.linalg.norm(np.array([cp[0], yat(z), z]) + RP @ (pole - cp) - leg(tub)) - L
zs = np.arange(-55, 25, 2.5); zp = next(brentq(h, a, a + 2.5, xtol=.1) for a in zs if h(a) > 0 >= h(a + 2.5)); oP = np.array([cp[0], yat(zp), zp])
print('tibia moved up', round(sh, 1), 'mm; patella centre', cp.round(1), '->', oP.round(1), 'tendon', round(L, 1))

# ---------- bone masks in the CT grid
def inside(mesh, lo, dims):
    P = mesh.vertices; T = P[mesh.faces]; nx, ny, nz = dims; cross = np.zeros((nz, ny, nx + 1), np.int32)
    j0 = np.floor((T[:, :, 1:].min(1) - lo[1:]) / SP - .5).astype(int); size = (np.ceil((T[:, :, 1:].max(1) - lo[1:]) / SP - .5).astype(int) - j0).max(0) + 1
    A, B, C = T[:, 0], T[:, 1], T[:, 2]; D = (B[:, 1] - A[:, 1]) * (C[:, 2] - A[:, 2]) - (C[:, 1] - A[:, 1]) * (B[:, 2] - A[:, 2]); ok = abs(D) > 1e-12; D = np.where(ok, D, 1)
    for dj in range(size[0]):
        for dk in range(size[1]):
            j, k = j0[:, 0] + dj, j0[:, 1] + dk; y, z = lo[1] + (j + .5) * SP + 1.3e-5, lo[2] + (k + .5) * SP + 1.7e-5
            v = ((y - A[:, 1]) * (C[:, 2] - A[:, 2]) - (C[:, 1] - A[:, 1]) * (z - A[:, 2])) / D; w = ((B[:, 1] - A[:, 1]) * (z - A[:, 2]) - (y - A[:, 1]) * (B[:, 2] - A[:, 2])) / D
            m = ok & (v >= 0) & (w >= 0) & (v + w <= 1) & (j >= 0) & (j < ny) & (k >= 0) & (k < nz)
            i = np.clip(np.ceil((A + v[:, None] * (B - A) + w[:, None] * (C - A))[m, 0] / SP - lo[0] / SP - .5).astype(int), 0, nx); np.add.at(cross, (k[m], j[m], i), 1)
    odd = (cross.sum(2) % 2).sum(); print('  rows with an open edge', odd); s = np.cumsum(cross, 2)[:, :, :nx] % 2 == 1; s[cross.sum(2) % 2 == 1] = False
    return ndi.binary_closing(s, iterations=1) | s
EX = 75                                                   # the scan ends 105 mm below the joint: its last slice is repeated for 60 mm
H = np.concatenate([U, np.repeat(U[-1:], EX, 0)]).astype(np.float32) * vm['huScale'] + vm['huOffset']; dims = (nx, ny, nz + EX)
M = {n: inside(m, lo, dims) for n, m in (('femur', fem), ('tibia', tib), ('fibula', fib), ('patella', pat))}
allb = ndi.binary_dilation(np.any(list(M.values()), 0), iterations=2)
w = ndi.gaussian_filter((~allb).astype(np.float32), 4); soft = np.where(allb, ndi.gaussian_filter(np.where(allb, 0, H), 4) / np.maximum(w, 1e-3), H)
soft = np.where(allb & (soft < -150), -80, soft)            # no air left where a bone was taken out
edge = lambda m: np.clip(ndi.gaussian_filter(m.astype(np.float32), 1.0) * 4, 0, 1)   # soft edge, about 1 voxel outside the bone

# ---------- bent volume
lo2 = np.array([lo[0], -150., lo[2]]); hi2 = np.array([lo[0] + nx * SP, lo[1] + ny * SP, 85.]); d2 = np.ceil((hi2 - lo2) / SP).astype(int)
def sample(vol, X, order=1, cval=-1000.): return ndi.map_coordinates(vol, [(X[..., 2] - lo[2]) / SP - .5, (X[..., 1] - lo[1]) / SP - .5, (X[..., 0] - lo[0]) / SP - .5], order=order, cval=cval, mode='constant')
smooth = lambda t: (lambda t: t * t * (3 - 2 * t))(np.clip(t, 0, 1))
E = {n: edge(m) for n, m in M.items()}
V = np.empty((d2[2], d2[1], d2[0]), np.float32); LB = np.zeros(V.shape, np.uint8)
xs, ys = lo2[0] + (np.arange(d2[0]) + .5) * SP, lo2[1] + (np.arange(d2[1]) + .5) * SP; Y, X = np.meshgrid(ys, xs, indexing='ij')
for k in range(d2[2]):
    z = lo2[2] + (k + .5) * SP; Q = np.stack([X, Y, np.full_like(X, z)], -1)
    f = np.degrees(np.arctan2(Y - c0[1], -(z - c0[2]))); f = np.where(f < -(180 - TH), f + 360, f)   # 0 = towards the hip, 90 = front, minus = back
    wt = np.where(f >= 0, smooth((f - 40) / (80 + TH)), smooth((-f - 30) / (100 - TH)))[..., None]
    a = -np.radians(TH) * wt; v = Q - c0 - wt * (oT - c0); S = v * np.cos(a) + np.cross(np.broadcast_to(u, v.shape), v) * np.sin(a) + u * (v @ u)[..., None] * (1 - np.cos(a)) + c0
    out = sample(soft, S)
    for n, R_, o, c in (('femur', np.eye(3), 0 * c0, 0 * c0), ('tibia', RT, oT, c0), ('fibula', RT, oT, c0), ('patella', RP, oP, cp)):
        B = (Q - o) @ R_ + c; al = sample(E[n], B, cval=0.)
        if al.max() > 0: out = out * (1 - al) + sample(H, B) * al; LB[k][sample(M[n].astype(np.float32), B, cval=0.) > .5] = {'femur': 1, 'patella': 3}.get(n, 2)
    V[k] = out
body = ndi.binary_opening(V > -400, iterations=2); l, n = ndi.label(body); body = ndi.binary_dilation(l == 1 + np.argmax(ndi.sum(body, l, range(1, n + 1))), iterations=2)
N = np.where(body, np.clip(np.round((V + 1000) / 12), 0, 255), 0).astype(np.uint8)
bb = [np.where((N > 5).any(a))[0] for a in ((1, 2), (0, 2), (0, 1))]; s = tuple(slice(max(0, b[0] - 2), b[-1] + 3) for b in bb); N, LB = N[s], LB[s]; lo2 = lo2 + SP * np.array([s[2].start, s[1].start, s[0].start])
os.makedirs(OUT, exist_ok=True); delta = lambda a: np.diff(a, axis=2, prepend=np.uint8(0)).astype(np.uint8).tobytes()
open(OUT + 'volume.bin.gz', 'wb').write(gzip.compress(delta(N), 9, mtime=0)); open(OUT + 'labels.gz', 'wb').write(gzip.compress(delta(LB), 9, mtime=0))
# ---------- meshes
W = trimesh.Scene()
def add(m, n, name):
    m = m.simplify_quadric_decimation(face_count=n) if n and len(m.faces) > n else m
    m = trimesh.Trimesh(np.asarray(m.vertices, np.float32), m.faces); m.fix_normals(); W.add_geometry(m, node_name=name, geom_name=name); print(name, len(m.faces), m.bounds.round().tolist())
add(fem, 0, 'femur')
for n, m in (('tibia', tib), ('fibula', fib)): add(trimesh.Trimesh(leg(m.vertices), m.faces), 0, n)
add(trimesh.Trimesh(q + oP, pat.faces), 0, 'patella')
v, fa, _, _ = measure.marching_cubes(ndi.gaussian_filter(np.pad((N > 40).astype(np.float32), 2), 1.5), .5, step_size=2)
skin = trimesh.Trimesh((v[:, ::-1] - 2 + .5) * SP + lo2, fa[:, ::-1]); add(max(skin.split(only_watertight=False), key=lambda m: len(m.faces)), 24000, 'skin')
W.export(OUT + 'anatomy.glb')
json.dump({**{k: meta[k] for k in ('case', 'patient', 'citation', 'licence', 'frame', 'side', 'canalCentreline')}, 'kneeFlexionDeg': TH,
           'volume': {**vm, 'dims': [int(x) for x in N.shape[::-1]], 'corner': lo2.round(3).tolist()}, 'labels': {'file': 'labels.gz', 'names': ['', 'femur', 'tibia', 'patella']},
           'meshes': meta['meshes']}, open(OUT + 'meta.json', 'w'), indent=1)
print('volume', N.shape[::-1], {f: round(os.path.getsize(OUT + f) / 1e6, 2) for f in os.listdir(OUT)})
