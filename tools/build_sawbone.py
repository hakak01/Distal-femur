# Makes sawbone/ (meta.json, bone.glb, volume.gz) from the owner's Kiri scan 3DModel.glb, in the same format as assets/ct.
# Run from the repo root: pip install numpy scipy fast-simplification; python3 tools/build_sawbone.py
# Pose: right femur, +x medial, +y front, +z foot. z = 0 is the line under both condyles; both condyles also touch one plane at the back.
# The scan has only the outer surface. Cortex, all HU values, skin, fat, muscle, patella, tibia and fibula below are MADE UP, to look like the CT module on X-ray.
# Patella and tibia follow the shape of his own condyles. They are only on the X-ray, not in the 3D view.
import gzip, json, os, struct, sys
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree
import fast_simplification

SCALE = 1.0                      # true size / scan size. Change after the caliper check
S = 0.7                          # voxel, mm
CORTEX = [(-200, 5.0), (-120, 4.2), (-85, 2.8), (-60, 1.6), (-40, 1.2), (0, 1.2)]   # z mm, thickness mm
HU_CORTEX = [(-200, 1500), (-85, 1300), (-40, 950), (0, 900)]
HU_INSIDE = [(-200, -40), (-120, 0), (-70, 130), (-40, 220), (0, 260)]
SPONGE = [(-200, 20), (-120, 35), (-70, 65), (0, 80)]                               # HU, how strong the spongy bone pattern is
SKIN = [(-200, -75, 64, -78, 62), (-130, -69, 62, -72, 61), (-75, -61, 59, -63, 60), (-38, -54, 55, -55, 63), (0, -50, 51, -53, 51), (30, -47, 47, -55, 44), (75, -47, 45, -62, 40)]  # z, then lateral, medial, back, front edge
FAT = [(-200, 10), (-75, 8), (-30, 5), (75, 5)]                                     # z mm, thickness mm
HU_MUSCLE = [(-200, 50), (-90, 48), (-40, 20), (10, 15), (60, 55)]                  # less muscle, more fat around the knee
FOOT = 70                                                                           # the made-up leg ends here, mm below the joint line
curve = lambda tab, z: np.interp(z, *zip(*tab))

def load(path):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; g = json.loads(b[20:20 + n]); body = b[28 + n:]
    def acc(k):
        a = g['accessors'][k]; v = g['bufferViews'][a['bufferView']]; t = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']]
        c = {'SCALAR': 1, 'VEC3': 3}[a['type']]
        return np.frombuffer(body, t, a['count'] * c, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, c)
    p = g['meshes'][0]['primitives'][0]
    P = acc(p['attributes']['POSITION']).astype(float) * 1000 * SCALE; F = acc(p['indices']).reshape(-1, 3).astype(int)
    U, inv = np.unique(np.round(P, 4), axis=0, return_inverse=True); F = inv.ravel()[F]
    return U, F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]

def rot(axis, a):
    i, j = [(1, 2), (2, 0), (0, 1)][axis]; R = np.eye(3); R[i, i] = R[j, j] = np.cos(a); R[i, j] = -np.sin(a); R[j, i] = np.sin(a); return R

def pose(U):
    A = np.diag([-1., 1., -1.])  # Kiri axes to limb axes, a pure rotation (no mirror)
    for _ in range(25):
        P = U @ A.T; z0 = P[:, 2].max(); c = P[P[:, 2] > z0 - 45]; mid = (c[:, 0].max() + c[:, 0].min()) / 2
        m, l = c[c[:, 0] > mid + 6], c[c[:, 0] < mid - 6]
        back = m[m[:, 1].argmin()] - l[l[:, 1].argmin()]; low = m[m[:, 2].argmax()] - l[l[:, 2].argmax()]
        zs = np.arange(z0 - 185, z0 - 100, 5.); ym = [np.mean([f(P[abs(P[:, 2] - z) < 1.5][:, 1]) for f in (np.min, np.max)]) for z in zs]
        a, b, s = np.arctan2(back[1], back[0]), np.arctan2(low[2], low[0]), np.arctan(np.polyfit(zs, ym, 1)[0])
        A = rot(0, .7 * s) @ rot(1, .7 * b) @ rot(2, -.7 * a) @ A
    assert max(abs(a), abs(b), abs(s)) < 1e-3 and np.linalg.det(A) > 0.999
    y75 = P[abs(P[:, 2] - z0 + 75) < 1][:, 1]
    return P - [mid, (y75.min() + y75.max()) / 2 - 19, z0]   # shaft centre at y = 19 at the locking holes, like the CT bone

def inside(P, F, lo, dims):
    """ray along x through every voxel row; the cut end gets a flat cap"""
    E = np.sort(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1); e, n = np.unique(E, axis=0, return_counts=True); rim = e[n == 1]
    P = np.vstack([P, P[np.unique(rim)].mean(0)]); F = np.vstack([F, np.c_[rim, np.full(len(rim), len(P) - 1)]])
    T = P[F]; nx, ny, nz = dims; j0 = np.floor((T[:, :, 1:].min(1) - lo[1:]) / S - .5).astype(int); j1 = np.ceil((T[:, :, 1:].max(1) - lo[1:]) / S - .5).astype(int)
    cross = np.zeros((nz, ny, nx + 1), np.int32); size = (j1 - j0).max(0) + 1
    A, B, C = T[:, 0], T[:, 1], T[:, 2]; D = (B[:, 1] - A[:, 1]) * (C[:, 2] - A[:, 2]) - (C[:, 1] - A[:, 1]) * (B[:, 2] - A[:, 2]); ok = abs(D) > 1e-12; D[~ok] = 1
    for dj in range(size[0]):
        for dk in range(size[1]):
            j, k = j0[:, 0] + dj, j0[:, 1] + dk; y, z = lo[1] + (j + .5) * S + 1.3e-5, lo[2] + (k + .5) * S + 1.7e-5
            v = ((y - A[:, 1]) * (C[:, 2] - A[:, 2]) - (C[:, 1] - A[:, 1]) * (z - A[:, 2])) / D; w = ((B[:, 1] - A[:, 1]) * (z - A[:, 2]) - (y - A[:, 1]) * (B[:, 2] - A[:, 2])) / D
            h = ok & (v >= 0) & (w >= 0) & (v + w <= 1)
            i = np.clip(np.ceil((A + v[:, None] * (B - A) + w[:, None] * (C - A))[h, 0] / S - lo[0] / S - .5).astype(int), 0, nx)
            np.add.at(cross, (k[h], j[h], i), 1)
    assert (cross.sum(2) % 2 == 0).all(), 'surface has a hole'
    return np.cumsum(cross, 2)[:, :, :nx] % 2 == 1

def write_glb(path, parts):
    g = {'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(parts)))}], 'nodes': [], 'meshes': [], 'bufferViews': [], 'accessors': []}; body = b''
    for n, (name, P, F) in enumerate(parts):
        g['nodes'].append({'mesh': n, 'name': name}); g['meshes'].append({'name': name, 'primitives': [{'attributes': {'POSITION': 2 * n}, 'indices': 2 * n + 1}]})
        for raw, acc in ((P.astype('<f4').tobytes(), {'componentType': 5126, 'count': len(P), 'type': 'VEC3', 'min': P.min(0).round(4).tolist(), 'max': P.max(0).round(4).tolist()}),
                         (F.astype('<u4').tobytes(), {'componentType': 5125, 'count': F.size, 'type': 'SCALAR'})):
            g['accessors'].append({'bufferView': len(g['bufferViews']), **acc}); g['bufferViews'].append({'buffer': 0, 'byteOffset': len(body), 'byteLength': len(raw)}); body += raw
    g['buffers'] = [{'byteLength': len(body)}]; j = json.dumps(g).encode(); j += b' ' * (-len(j) % 4)
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(body)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(body), b'BIN\0') + body)

def pattern(mm, seed):
    """soft random pattern, average 0, spread 1; mm = grain size along z, y, x"""
    a = gaussian_filter(np.random.default_rng(seed).standard_normal(dims[::-1], np.float32), np.array(mm) / S, truncate=3); return (a / a.std()).ravel()

U, F = load('3DModel.glb'); P = pose(U)
T = P[F]; N = np.zeros_like(P); fn = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
for c in range(3): np.add.at(N, F[:, c], fn)
N /= np.linalg.norm(N, axis=1, keepdims=True)
rim = PchipInterpolator([a[0] for a in SKIN], [a[1:] for a in SKIN]); top = P[:, 2].min(); ends = rim([top, FOOT])
lo = np.floor([*ends.min(0)[[0, 2]], top]) - 3; dims = np.ceil(([*ends.max(0)[[1, 3]], FOOT] - lo + 3) / S).astype(int); nx, ny, nz = dims
solid = inside(P, F, lo, dims)
k, j, i = np.meshgrid(*map(np.arange, (nz, ny, nx)), indexing='ij'); Q = np.stack([i, j, k], -1).reshape(-1, 3) * S + lo + S / 2
d, near = cKDTree(P).query(Q, workers=-1, distance_upper_bound=12); d = np.minimum(d, 12); near = np.minimum(near, len(P) - 1)   # 12 = 12 mm or more
plane = np.einsum('ij,ij->i', Q - P[near], N[near]); sign = np.where(solid.ravel(), -1, 1)
dist = np.where(d < 1.2, plane, sign * d)                      # signed distance to the scan surface, minus = inside
dist = np.where((d >= .6) & (np.sign(dist) != sign), sign * np.abs(dist), dist)
x, y, z = Q.T; e = rim(z); u, v = (2 * x - e[:, 0] - e[:, 1]) / (e[:, 1] - e[:, 0]), (2 * y - e[:, 2] - e[:, 3]) / (e[:, 3] - e[:, 2])
skin = (1 - (abs(u) ** 2.3 + abs(v) ** 2.3) ** (1 / 2.3)) * (e[:, 1] - e[:, 0]) / 2                    # mm under the skin
skin[(z < top + .5) | (z > FOOT)] = -9
grain = .85 * pattern((1.3, .8, .8), 1) + .5 * pattern((3.5, 3, 3), 2); flesh = pattern((14, 4, 4), 3)
step = lambda mm, w: np.clip(mm / w + .5, 0, 1)                                                        # 0 to 1 over w mm
soft = -100 + 8 * flesh + step(skin - curve(FAT, z) - 3 * (u - v) - flesh, 3) * (100 + curve(HU_MUSCLE, z) + 22 * flesh); soft[skin < 2] = 30
hu = np.where(skin > 0, soft, -1000.)
def bone(dist, thick, hard, inner, sponge):
    global hu
    c = step(thick + .35 * grain + dist, 1.8); cover = step(-dist, S); hu = cover * (c * hard + (1 - c) * (inner + sponge * grain)) + (1 - cover) * hu
half = lambda c, t: np.hypot((x - c[0]) / curve(t[0], z), (y - c[1]) / curve(t[1], z))
shin = half((0, -4), ([(0, 38), (12, 37), (35, 23), (70, 15)], [(0, 25), (10, 26), (35, 19), (70, 14)]))
shin = np.maximum.reduce([(shin - 1) * 24, 5 - dist, 4 + 30 * np.clip(shin - .8, 0, 1) - 11 * np.exp(-((abs(x) - 5) / 3.5) ** 2 - ((y + 2) / 12) ** 2) - z])   # joint space 5 mm, two spines in the middle
fibula = np.maximum(np.hypot(x + 31, y + 19) - curve([(15, 8), (30, 7), (45, 5)], z), 16 - z)
cap = np.sqrt(((x - 1) / (21 - .22 * (z + 38))) ** 2 + ((z + 38) / 22) ** 2 + ((y - 41) / 16) ** 2)       # patella: narrow at the lower end, flat front, back follows the groove
cap = np.maximum.reduce([(cap - 1) * 13, y - 53 + .06 * (z + 42) ** 2 / 10, 4 - dist])
bone(shin, curve([(0, 2.2), (15, 1.2), (70, 3)], z), 800, curve([(0, 260), (70, 0)], z), 75); bone(fibula, 1.2, 700, 100, 80); bone(cap, 2, 750, 110, 65)
femur = dist.copy(); femur[z < top + .5] = 9; bone(femur, curve(CORTEX, z), curve(HU_CORTEX, z), curve(HU_INSIDE, z), curve(SPONGE, z))
hu = gaussian_filter(hu.reshape(nz, ny, nx).astype(np.float32), .4 / S)                                  # as soft as a real CT
vol = np.clip(np.round((hu + 1000) / 12), 0, 255).astype(np.uint8).reshape(nz, ny, nx)
line = []
for zz in np.arange(np.ceil(P[:, 2].min() / 5) * 5 + 5, -84, 5.):          # middle of the shaft, for the nail
    a = solid[int((zz - lo[2]) / S)]; jj, ii = np.nonzero(a); line.append([round(float(ii.mean() * S + lo[0] + S / 2), 2), round(float(jj.mean() * S + lo[1] + S / 2), 2), float(zz)])
small, tri = fast_simplification.simplify(P.astype(np.float32), F.astype(np.int32), target_count=40000)
off = cKDTree(P).query(small)[0]
zs, n = np.linspace(top + .5, FOOT, 50), 72; t = np.arange(n) / n * 2 * np.pi; e = rim(zs)[:, :, None]; pw = lambda a: np.sign(a) * abs(a) ** (2 / 2.3)   # skin: 50 rings and two ends
ring = np.stack([(e[:, 0] + e[:, 1] + (e[:, 1] - e[:, 0]) * pw(np.cos(t))) / 2, (e[:, 2] + e[:, 3] + (e[:, 3] - e[:, 2]) * pw(np.sin(t))) / 2, np.repeat(zs[:, None], n, 1)], -1)
a = np.arange(49 * n).reshape(49, n); b = np.roll(a, -1, 1); m = 50 * n
sF = np.vstack([np.stack(q, -1).reshape(-1, 3) for q in ((a, b, a + n), (b, b + n, a + n), (b[0], a[0], 0 * a[0] + m), (a[-1] + n, b[-1] + n, 0 * a[0] + m + 1))])
sP = np.vstack([ring.reshape(-1, 3), ring[0].mean(0), ring[-1].mean(0)])
os.makedirs('sawbone', exist_ok=True); write_glb('sawbone/bone.glb', [('femur', small, tri), ('skin', sP, sF)])
raw = np.diff(vol, axis=2, prepend=np.uint8(0)).astype(np.uint8).tobytes()   # js/assets.js adds the row up again
open('sawbone/volume.gz', 'wb').write(gzip.compress(raw, 9, mtime=0))
json.dump({'source': 'Kiri scan of the owner\'s sawbone, right distal femur. Inside, skin and soft tissue made up.', 'scale': SCALE, 'meshes': {'file': 'bone.glb'},
           'volume': {'file': 'volume.gz', 'dims': dims.tolist(), 'corner': lo.tolist(), 'spacing': S, 'huScale': 12, 'huOffset': -1000}, 'canalCentreline': line},
          open('sawbone/meta.json', 'w'), indent=1)
if len(sys.argv) > 1: open(sys.argv[1], 'wb').write(vol.tobytes())          # plain copy for checks
T = T - P[P[:, 2] < P[:, 2].min() + .3].mean(0)               # seen from the open cut end, so the missing cap adds nothing
mesh = np.einsum('ij,ij->i', T[:, 0], np.cross(T[:, 1], T[:, 2])).sum() / 6000
print('dims', dims, 'box', P.min(0).round(1), P.max(0).round(1)); print('volume cm3: voxels %.1f, scan %.1f' % (solid.sum() * S ** 3 / 1000, mesh))
print('small mesh', len(tri), 'triangles, off by mean %.2f max %.2f mm' % (off.mean(), off.max())); print('centreline', line[0], line[-1])
