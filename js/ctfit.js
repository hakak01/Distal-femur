// Sawbone page: the real CT leg (assets/ct) reshaped to the owner's sawbone, so its X-ray is the same picture as on the CT page. Runs once when the page opens. mm, limb frame.
// The whole leg gets one scale (width of the condyles). Then, level by level, each side of the CT femur is shifted onto that side of the sawbone; muscle, skin, patella and tibia move with the nearest side. The drill still uses the sawbone scan itself (sawbone/volume.gz).
import * as THREE from 'three';

const STEP = 3, N = 100, LOW = 4; // levels every 3 mm above the joint line; below level 4 (12 mm) the stretch stays the same
const mix = (a, b, t) => a + (b - a) * t;

/** outline of a bone at each level: [x min, x max, y min, y max], null where there is no bone */
function outline(mesh) {
  const p = mesh.geometry.attributes.position, ix = mesh.geometry.index, v = Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld));
  const out = Array.from({ length: N }, () => null), n = ix ? ix.count : p.count, at = i => v[ix ? ix.getX(i) : i];
  for (let i = 0; i < n; i++) {
    const a = at(i), b = at(i % 3 === 2 ? i - 2 : i + 1), z0 = Math.min(a.z, b.z), z1 = Math.max(a.z, b.z);
    for (let k = Math.max(0, Math.ceil(-z1 / STEP)); k <= -z0 / STEP && k < N; k++) {
      const t = z1 > z0 ? (-k * STEP - a.z) / (b.z - a.z) : 0, x = mix(a.x, b.x, t), y = mix(a.y, b.y, t), o = out[k] ??= [x, x, y, y];
      o[0] = Math.min(o[0], x); o[1] = Math.max(o[1], x); o[2] = Math.min(o[2], y); o[3] = Math.max(o[3], y);
    }
  }
  const last = out.findLastIndex(o => o) - 2; // the cut end is not level: leave out the last 2
  const get = z => { const f = Math.min(last, Math.max(LOW, -z / STEP)), k = Math.min(last - 1, Math.floor(f)); return out[k].map((q, c) => mix(q, out[k + 1][c], f - k)); };
  const width = Math.max(...out.slice(LOW, 15).map(o => o[1] - o[0])), back = z => get(z)[2], shaft = back(-0.9 * width); let deep = 0, top = -0.9 * width;
  for (let z = -LOW * STEP; z > top; z--) deep = Math.min(deep, back(z));
  while (back(top) > (shaft + deep) / 2) top += 0.5; // where the back of the condyles starts
  return { get, width, top };
}

/** ct = loadAssets() of the CT page, saw = the sawbone mesh. Returns { volume, meta } for the X-ray and the skin mesh, both in the shape of the sawbone */
export function fitCT(ct, saw) {
  const vm = ct.meta.volume, s = vm.spacing, [nx, ny, nz] = vm.dims, V = ct.volume, meshes = [], mid = ct.meta.canalCentreline.at(-1);
  ct.gltf.scene.updateMatrixWorld(true); ct.gltf.scene.traverse(o => { if (o.isMesh) meshes.push(o); });
  const femur = meshes.find(o => o.name !== 'skin' && new THREE.Box3().setFromObject(o).containsPoint(new THREE.Vector3(...mid)));
  const A = outline(femur), B = outline(saw), big = A.width / B.width, low = A.top / B.top; // A = CT, B = sawbone
  const toCT = z => z > 0 ? z * big : z > B.top ? z * low : A.top + (z - B.top) * big, toSaw = z => z > 0 ? z / big : z > A.top ? z / low : B.top + (z - A.top) / big;
  const raw = Array.from({ length: N }, (_, k) => { const b = B.get(-k * STEP); return A.get(toCT(-k * STEP)).map((q, c) => q - big * b[c]); }); // shift of the 4 sides
  const calm = (k, c, w) => { let t = 0, n = 0; for (let i = -3 * w; i <= 3 * w; i++) { const g = Math.exp(-i * i / (2 * w * w)); n += g; t += g * raw[Math.min(N - 1, Math.max(0, k + i))][c]; } return t / n; }; // smooth along the leg
  const tab = raw.map((_, k) => [...B.get(-k * STEP), ...[0, 1, 2, 3].map(c => calm(k, c, 1)), ...[0, 1, 2, 3].map(c => calm(k, c, 10))]); // 4 sides of the sawbone, 4 shifts at the bone, 4 smoother shifts for the soft tissue
  const map = z => { const f = Math.min(N - 1.001, Math.max(0, -z / STEP)), k = Math.floor(f); return tab[k].map((q, c) => mix(q, tab[k + 1][c], f - k)); };
  const shift = (m, o, q) => { // o = 0 for x, 2 for y. CT place = big * q + shift
    const t = Math.min(1, Math.max(0, (q - m[o]) / (m[o + 1] - m[o]))), far = Math.min(1, Math.max(m[o] - q, q - m[o + 1], 0) / 25);
    return mix(mix(m[o + 4], m[o + 5], t), mix(m[o + 8], m[o + 9], t), far);
  };
  const span = (c, n, o) => { const e = tab.flatMap(m => [c, c + n * s].flatMap(q => [(q - m[o + 8]) / big, (q - m[o + 9]) / big])); return [Math.min(...e), Math.max(...e)]; };
  const box = [span(vm.corner[0], nx, 0), span(vm.corner[1], ny, 2), [toSaw(vm.corner[2]), toSaw(vm.corner[2] + nz * s)]], lo = box.map(b => b[0]), dims = box.map(b => Math.ceil((b[1] - b[0]) / s)), [mx, my, mz] = dims;
  const out = new Uint8Array(mx * my * mz), cell = (q, c) => (q - vm.corner[c]) / s - 0.5;
  const at = new Int32Array(mx), part = new Float32Array(mx); // the same for every row of a level
  for (let k = 0; k < mz; k++) {
    const z = lo[2] + (k + 0.5) * s, m = map(z), fz = cell(toCT(z), 2), kk = Math.floor(fz), tz = fz - kk; if (kk < 0 || kk >= nz - 1) continue;
    for (let i = 0; i < mx; i++) { const x = lo[0] + (i + 0.5) * s, f = cell(big * x + shift(m, 0, x), 0); at[i] = Math.floor(f); part[i] = f - at[i]; }
    for (let j = 0; j < my; j++) {
      const y = lo[1] + (j + 0.5) * s, fy = cell(big * y + shift(m, 2, y), 1), jj = Math.floor(fy), ty = fy - jj; if (jj < 0 || jj >= ny - 1) continue;
      const w00 = (1 - ty) * (1 - tz), w10 = ty * (1 - tz), w01 = (1 - ty) * tz, w11 = ty * tz, r = (kk * ny + jj) * nx, u = r + nx * ny;
      for (let i = 0, q = (k * my + j) * mx; i < mx; i++) {
        const a = at[i], t = part[i]; if (a < 0 || a >= nx - 1) continue;
        const f = e => V[e + a] * (1 - t) + V[e + a + 1] * t;
        out[q + i] = f(r) * w00 + f(r + nx) * w10 + f(u) * w01 + f(u + nx) * w11 + 0.5;
      }
    }
  }
  const skin = meshes.find(o => o.name === 'skin'), p = skin.geometry.attributes.position, pos = new Float32Array(p.count * 3), v = new THREE.Vector3();
  const back = (m, o, c) => { let q = c / big; for (let i = 0; i < 12; i++) q = (c - shift(m, o, q)) / big; return q; }; // CT place to sawbone place
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(skin.matrixWorld); const z = toSaw(v.z), m = map(z); pos.set([back(m, 0, v.x), back(m, 2, v.y), z], i * 3); }
  const mesh = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)).setIndex(skin.geometry.index)); mesh.name = 'skin';
  return { volume: out, meta: { volume: { ...vm, dims, corner: lo } }, skin: mesh };
}
