"""Builds assets/ct/ from thigh_R_CT.nrrd + bones_R.glb (VSDFullBody subject 019). Already run; only needed to rebuild.
usage: python tools/build_assets.py <folder with the two source files> <out folder>
Output frame: mm, +x patient left, +y anterior, +z inferior (same as hip-fracture-vr).
Origin: joint line, midway between the condyles. z axis = distal femoral shaft; x axis = posterior condylar line."""
import sys, json, gzip, os
import numpy as np, SimpleITK as sitk, trimesh
from scipy import ndimage as ndi
from skimage import measure
src, out = sys.argv[1:3]
sc = trimesh.load(f"{src}/bones_R.glb"); G = sc.geometry
fem = G["Femur"].vertices; canal = G["FemurCanal"]
zmin = fem[:, 2].min()
# canal centreline from the inner cortex surface (LPS)
C = []
for h in range(80, 300, 5):
    s = canal.section([0, 0, 1], [0, 0, zmin + h])
    p = max(s.discrete, key=lambda d: np.ptp(d[:, 0]) * np.ptp(d[:, 1]))
    q = trimesh.path.polygons.Polygon(p[:, :2]).centroid
    C.append([q.x, q.y, zmin + h])
C = np.array(C)
D = C[(C[:, 2] - zmin < 200)]
up = np.linalg.svd(D - D.mean(0))[2][0]; up *= np.sign(up[2])
con = fem[fem[:, 2] < zmin + 45]; xm = np.median(con[:, 0])
lat = con[con[:, 0] < xm]; med = con[con[:, 0] >= xm]
for _ in range(5):                                   # posterior condylar line, refined in the tilted frame
    Z = -up; X = (med[med[:, 1].argmax()] - lat[lat[:, 1].argmax()]) if _ == 0 else X
    X = X - (X @ Z) * Z; X /= np.linalg.norm(X); Y = np.cross(Z, X)
    if Y[1] > 0: Y = -Y
    a = lat[(lat @ Y).argmin()]; b = med[(med @ Y).argmin()]; X = b - a
X = X - (X @ Z) * Z; X /= np.linalg.norm(X); Y = np.cross(Z, X)
R = np.array([X, Y, Z]); assert np.linalg.det(R) > 0.999 and Y[1] < 0
o = (lat.mean(0) + med.mean(0)) / 2
c2 = (con - o) @ R.T; o = o + R.T @ np.array([(c2[:, 0].min() + c2[:, 0].max()) / 2, 0, c2[:, 2].max()])
T = lambda v: (np.asarray(v) - o) @ R.T
print("condyle external rotation removed (deg)", np.degrees(np.arctan2(X[1], X[0])).round(1), "width", np.ptp(c2[:, 0]).round(1))
cen = T(C); print("canal centreline (frame):\n", cen[::6].round(1))
# ---- volume
im = sitk.ReadImage(f"{src}/thigh_R_CT.nrrd", sitk.sitkFloat32)
SP = 0.8; lo = np.array([-95., -115., -235.]); hi = np.array([100., 85., 105.])
dims = np.ceil((hi - lo) / SP).astype(int)
f = sitk.ResampleImageFilter(); f.SetSize([int(d) for d in dims]); f.SetOutputSpacing([SP] * 3); f.SetOutputOrigin([0, 0, 0]); f.SetInterpolator(sitk.sitkLinear); f.SetDefaultPixelValue(-1000)
t = sitk.AffineTransform(3); t.SetMatrix(R.T.flatten().tolist()); t.SetTranslation((o + R.T @ (lo + SP / 2)).tolist()); f.SetTransform(t)
H = sitk.GetArrayFromImage(f.Execute(im))
bone = ndi.binary_dilation(H > 150, iterations=2); sm = ndi.gaussian_filter(H, 1.0); H = np.where(bone, H, np.where(H < -400, -1000, sm))
body = ndi.binary_opening(H > -400, iterations=2); l, n = ndi.label(body); body = l == 1 + np.argmax(ndi.sum(body, l, range(1, n + 1))); body = ndi.binary_dilation(body, iterations=2)
H = np.where(body, H, -1000)
u = np.clip(np.round((H + 1000) / 12), 0, 255).astype(np.uint8)
bb = [np.where((u > 5).any(a))[0] for a in ((1, 2), (0, 2), (0, 1))]; print("body index box", [(int(b[0]), int(b[-1])) for b in bb], u.shape)
s = tuple(slice(max(0, b[0] - 2), b[-1] + 3) for b in bb); u = u[s]; lo = lo + SP * np.array([s[2].start, s[1].start, s[0].start])
d = u.copy(); d[..., 1:] = u[..., 1:] - u[..., :-1]
with gzip.open(f"{out}/volume.bin.gz", "wb", 9) as fh: fh.write(d.tobytes())
print("volume", u.shape[::-1], u.size / 1e6, "M voxels", os.path.getsize(f"{out}/volume.bin.gz") / 1e6, "MB")
# ---- meshes
S = trimesh.Scene()
v, fa, _, _ = measure.marching_cubes(ndi.gaussian_filter(np.pad((u > 40).astype(np.float32), 2), 1.5), 0.5, step_size=2)
skin = trimesh.Trimesh((v[:, ::-1] - 2 + 0.5) * SP + lo, fa[:, ::-1]); k = max(skin.split(only_watertight=False), key=lambda m: len(m.faces))
def add(m, name, n):
    from trimesh.graph import connected_component_labels as cl
    m.merge_vertices(); lab = cl(m.face_adjacency, node_count=len(m.faces)); top = np.argsort(-np.bincount(lab))[:4]; m.update_faces(lab == max(top, key=lambda q: np.prod(np.ptp(m.vertices[m.faces[lab == q]].reshape(-1, 3), axis=0))))  # outer surface only
    m = m.simplify_quadric_decimation(face_count=n) if len(m.faces) > n else m
    m = trimesh.Trimesh(m.vertices.astype(np.float32), m.faces); m.fix_normals(); S.add_geometry(m, node_name=name, geom_name=name); print(name, len(m.faces), m.bounds.round().tolist())
for name, key, n in (("femur", "Femur", 60000), ("tibia", "Tibia", 16000), ("fibula", "Fibula", 6000), ("patella", "Patella", 6000)):
    add(trimesh.Trimesh(T(G[key].vertices), G[key].faces), name, n)
add(k, "skin", 24000); S.export(f"{out}/anatomy.glb"); print("glb", os.path.getsize(f"{out}/anatomy.glb") / 1e6, "MB")
json.dump({
 "case": "VSDFullBody 019", "patient": "male, 56 years, 1.70 m, right thigh and knee, post-mortem CT",
 "citation": "Fischer MCM. Sci Data 2023. doi:10.1038/s41597-023-02669-z. Data: zenodo.org/records/8302449", "licence": "CC BY-NC-SA 4.0",
 "frame": "mm; +x patient left, +y anterior, +z inferior; origin at the joint line midway between the condyles; z = distal shaft axis; x = posterior condylar line",
 "side": "right", "canalCentreline": cen.round(2).tolist(),
 "volume": {"file": "volume.bin.gz", "dims": [int(x) for x in u.shape[::-1]], "spacing": SP, "corner": lo.round(3).tolist(), "layout": "uint8, x fastest, byte-delta along x", "huScale": 12, "huOffset": -1000},
 "meshes": {"file": "anatomy.glb", "names": ["femur", "tibia", "fibula", "patella", "skin"]}}, open(f"{out}/meta.json", "w"), indent=1)
