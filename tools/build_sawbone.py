# Makes sawbone/ (meta.json, bone.glb, volume.gz) from the owner's Kiri scan 3DModel.glb, in the same format as assets/ct.
# Run from the repo root: pip install numpy scipy fast-simplification; python3 tools/build_sawbone.py
# Pose: right femur, +x medial, +y front, +z foot. z = 0 is the line under both condyles; both condyles also touch one plane at the back.
# The scan has only the outer surface. Cortex thickness and all HU values below are MADE UP.
import gzip, json, os, struct, sys
import numpy as np
from scipy.spatial import cKDTree
import fast_simplification

SCALE = 1.0                      # true size / scan size. Change after the caliper check
S = 0.7                          # voxel, mm
CORTEX = [(-200, 5.0), (-120, 4.2), (-85, 2.8), (-60, 1.6), (-40, 1.2), (0, 1.2)]   # z mm, thickness mm
HU_CORTEX = [(-200, 1500), (-85, 1300), (-40, 900), (0, 900)]
HU_INSIDE = [(-200, -50), (-120, -30), (-70, 100), (-40, 190), (0, 200)]            # stays under 250 = "bone" in js/drill.js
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

def write_glb(path, P, F):
    v, i = P.astype('<f4').tobytes(), F.astype('<u4').tobytes()
    g = {'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0, 'name': 'femur'}],
         'meshes': [{'name': 'femur', 'primitives': [{'attributes': {'POSITION': 0}, 'indices': 1}]}], 'buffers': [{'byteLength': len(v + i)}],
         'bufferViews': [{'buffer': 0, 'byteOffset': 0, 'byteLength': len(v)}, {'buffer': 0, 'byteOffset': len(v), 'byteLength': len(i)}],
         'accessors': [{'bufferView': 0, 'componentType': 5126, 'count': len(P), 'type': 'VEC3', 'min': P.min(0).round(4).tolist(), 'max': P.max(0).round(4).tolist()},
                       {'bufferView': 1, 'componentType': 5125, 'count': F.size, 'type': 'SCALAR'}]}
    j = json.dumps(g).encode(); j += b' ' * (-len(j) % 4)
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(v + i)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(v + i), b'BIN\0') + v + i)

U, F = load('3DModel.glb'); P = pose(U)
T = P[F]; N = np.zeros_like(P); fn = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
for c in range(3): np.add.at(N, F[:, c], fn)
N /= np.linalg.norm(N, axis=1, keepdims=True)
lo = np.floor(P.min(0)) - 3; dims = np.ceil((P.max(0) + 3 - lo) / S).astype(int); nx, ny, nz = dims
solid = inside(P, F, lo, dims)
k, j, i = np.meshgrid(*map(np.arange, (nz, ny, nx)), indexing='ij'); Q = np.stack([i, j, k], -1).reshape(-1, 3) * S + lo + S / 2
d, near = cKDTree(P).query(Q, workers=-1)
plane = np.einsum('ij,ij->i', Q - P[near], N[near]); sign = np.where(solid.ravel(), -1, 1)
dist = np.where(d < 1.2, plane, sign * d)                      # signed distance to the scan surface, minus = inside
dist = np.where((d >= .6) & (np.sign(dist) != sign), sign * np.abs(dist), dist)
z = Q[:, 2]; cort = np.clip((curve(CORTEX, z) + dist) / S + .5, 0, 1)   # 1 in the cortex, 0 deeper
hu = cort * curve(HU_CORTEX, z) + (1 - cort) * curve(HU_INSIDE, z); cover = np.clip(.5 - dist / S, 0, 1)
cover[z < P[:, 2].min() + .5] = 0
hu = cover * hu + (1 - cover) * -1000
vol = np.clip(np.round((hu + 1000) / 12), 0, 255).astype(np.uint8).reshape(nz, ny, nx)
line = []
for zz in np.arange(np.ceil(P[:, 2].min() / 5) * 5 + 5, -84, 5.):          # middle of the shaft, for the nail
    a = solid[int((zz - lo[2]) / S)]; jj, ii = np.nonzero(a); line.append([round(float(ii.mean() * S + lo[0] + S / 2), 2), round(float(jj.mean() * S + lo[1] + S / 2), 2), float(zz)])
small, tri = fast_simplification.simplify(P.astype(np.float32), F.astype(np.int32), target_count=40000)
off = cKDTree(P).query(small)[0]
os.makedirs('sawbone', exist_ok=True); write_glb('sawbone/bone.glb', small, tri)
raw = np.diff(vol, axis=2, prepend=np.uint8(0)).astype(np.uint8).tobytes()   # js/assets.js adds the row up again
open('sawbone/volume.gz', 'wb').write(gzip.compress(raw, 9, mtime=0))
json.dump({'source': 'Kiri scan of the owner\'s sawbone, right distal femur. Inside made up.', 'scale': SCALE, 'meshes': {'file': 'bone.glb'},
           'volume': {'file': 'volume.gz', 'dims': dims.tolist(), 'corner': lo.tolist(), 'spacing': S, 'huScale': 12, 'huOffset': -1000}, 'canalCentreline': line},
          open('sawbone/meta.json', 'w'), indent=1)
if len(sys.argv) > 1: open(sys.argv[1], 'wb').write(vol.tobytes())          # plain copy for checks
T = T - P[P[:, 2] < P[:, 2].min() + .3].mean(0)               # seen from the open cut end, so the missing cap adds nothing
mesh = np.einsum('ij,ij->i', T[:, 0], np.cross(T[:, 1], T[:, 2])).sum() / 6000
print('dims', dims, 'box', P.min(0).round(1), P.max(0).round(1)); print('volume cm3: voxels %.1f, scan %.1f' % (solid.sum() * S ** 3 / 1000, mesh))
print('small mesh', len(tri), 'triangles, off by mean %.2f max %.2f mm' % (off.mean(), off.max())); print('centreline', line[0], line[-1])
