// Loads meta.json, nail.json, anatomy.glb and the CT volume.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const V = '?v=3'; // change when assets/ct or sawbone changes

export async function loadAssets(base = './assets/ct/') {
  const get = async u => { const r = await fetch(u); if (!r.ok) throw new Error(`Could not load ${u} (${r.status})`); return r; };
  const meta = await (await get(base + 'meta.json' + V)).json();
  const nailCfg = await (await fetch('./nail.json', { cache: 'no-store' })).json();
  const [glb, gz] = await Promise.all([get(base + meta.meshes.file + V).then(r => r.arrayBuffer()), get(base + meta.volume.file + V).then(r => r.blob())]);
  const gltf = await new GLTFLoader().parseAsync(glb, base);
  const a = new Uint8Array(await new Response(gz.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const [nx, ny, nz] = meta.volume.dims;
  if (a.length !== nx * ny * nz) throw new Error('Volume size mismatch');
  for (let r = 0; r < a.length; r += nx) for (let i = r, acc = 0; i < r + nx; i++) { acc = (acc + a[i]) & 255; a[i] = acc; }
  return { meta, nailCfg, gltf, volume: a };
}

/** HU at a point (mm, patient frame) */
export function makeHU(volume, vm) {
  const [nx, ny, nz] = vm.dims, [cx, cy, cz] = vm.corner, s = vm.spacing;
  return p => {
    const i = Math.floor((p[0] - cx) / s), j = Math.floor((p[1] - cy) / s), k = Math.floor((p[2] - cz) / s);
    if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return -1000;
    return volume[(k * ny + j) * nx + i] * vm.huScale + vm.huOffset;
  };
}
