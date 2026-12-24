// Digitally reconstructed radiographs (DRR) from the CT volume.
// GPU ray-casting gives the X-ray line integral; the CPU then applies C-arm style image processing.
// Adapted from hip-fracture-vr: one fixed bone (single-channel CT) plus an exact nail with bore and see-through holes.
import * as THREE from 'three';

const SIZE = 512;        // image resolution
const STRIPS = 8;        // image is rendered in strips over several frames
const L_MAX = 24;        // range of the encoded line integral
const MAX_SEG = 10, MAX_HOLE = 4;
const MAX_CYL = 10;
const MAX_BOX = 3;
const M_MAX = 6;         // range of the encoded metal line integral

const vertexShader = /* glsl */`
  out vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const fragmentShader = /* glsl */`
  precision highp float;
  precision highp sampler3D;
  uniform sampler3D uVol;   // CT, HU-coded
  uniform vec3 uCorner;
  uniform vec3 uSize;
  uniform vec3 uSrc;
  uniform vec3 uDetC;
  uniform vec3 uDetU;
  uniform vec3 uDetV;
  uniform float uStep;
  uniform float uMuW;
  uniform float uBoneGain;
  // nail: chain of tube pieces A-B (outer radius uNR, bore uNB) with cross holes
  uniform int uNSeg;
  uniform vec3 uSegA[${MAX_SEG}];
  uniform vec3 uSegB[${MAX_SEG}];
  uniform float uNR;
  uniform float uNB;
  uniform float uNMu;
  uniform int uNHole;
  uniform vec3 uHoleC[${MAX_HOLE}];
  uniform vec3 uHoleAx;
  uniform float uHoleR;
  // metal objects (steel): cylinders A-B with radius R, and boxes (centre, half size, world->box rotation)
  uniform int uNCyl;
  uniform vec3 uCylA[${MAX_CYL}];
  uniform vec3 uCylB[${MAX_CYL}];
  uniform float uCylR[${MAX_CYL}];
  uniform float uCylMu[${MAX_CYL}];
  // twist drill: cylinder number uFlK (-1 = none) has two spiral grooves over the last 60 mm, same shape as drillBit in main.js
  uniform int uFlK;
  uniform vec3 uFlX;       // drill frame, across the drill
  uniform vec3 uFlZ;
  uniform float uFlTip;    // mm from end B to the sharp tip
  uniform int uNBox;
  uniform vec3 uBoxC[${MAX_BOX}];
  uniform vec3 uBoxH[${MAX_BOX}];
  uniform mat3 uBoxR[${MAX_BOX}];
  uniform float uBoxMu[${MAX_BOX}];
  in vec2 vUv;
  layout(location = 0) out highp vec4 fragOut;

  vec3 safeInv(vec3 d) {
    vec3 sd = mix(vec3(-1.0), vec3(1.0), step(0.0, d)) * max(abs(d), vec3(1e-8));
    return 1.0 / sd;
  }

  // entry and exit distance of the ray through cylinder A-B; x > y = no hit
  vec2 cylIv(vec3 S, vec3 dir, float len, vec3 A, vec3 B, float R) {
    vec2 none = vec2(1.0, 0.0);
    vec3 ax = B - A;
    float L = length(ax);
    if (L < 1e-4) return none;
    vec3 u = ax / L;
    vec3 w0 = S - A;
    vec3 wp = w0 - dot(w0, u) * u;
    vec3 dp = dir - dot(dir, u) * u;
    float a = dot(dp, dp), b = 2.0 * dot(wp, dp), c = dot(wp, wp) - R * R;
    float t0, t1;
    if (a < 1e-7) {
      if (c > 0.0) return none;
      t0 = -1e6; t1 = 1e6;
    } else {
      // nearest approach first: keeps 32-bit precision for thin cylinders far from the source
      float tm = -b / (2.0 * a);
      vec3 q = wp + tm * dp;
      float h2 = (R * R - dot(q, q)) / a;
      if (h2 <= 0.0) return none;
      float h = sqrt(h2);
      t0 = tm - h; t1 = tm + h;
    }
    float s0 = dot(w0, u), du = dot(dir, u);
    if (abs(du) < 1e-7) {
      if (s0 < 0.0 || s0 > L) return none;
    } else {
      float ta = -s0 / du, tb = (L - s0) / du;
      t0 = max(t0, min(ta, tb));
      t1 = min(t1, max(ta, tb));
    }
    return vec2(max(t0, 0.0), min(t1, len));
  }
  float ivLen(vec2 v) { return max(0.0, v.y - v.x); }
  vec2 ivAnd(vec2 a, vec2 b) { return vec2(max(a.x, b.x), min(a.y, b.y)); }

  float fluteChord(vec3 S, vec3 dir, float len, vec3 A, vec3 B, float R) {
    vec2 I = cylIv(S, dir, len, A, B, R);
    if (I.y <= I.x) return 0.0;
    vec3 u = normalize(B - A);
    float n = 0.0, dt = (I.y - I.x) / 16.0;
    for (int i = 0; i < 16; i++) {
      vec3 w = S + dir * (I.x + (float(i) + 0.5) * dt) - B;
      float s = dot(w, u), up = uFlTip - s; // up = mm above the tip
      float a = atan(dot(w, uFlZ), dot(w, uFlX));
      float g = pow(max(0.0, cos(2.0 * a - 12.566371 * (70.0 - up) / 22.0)), 0.7) * clamp((60.0 - up) / 6.0, 0.0, 1.0);
      n += clamp((R * (1.0 - 0.55 * g) - length(w - s * u)) / 0.3 + 1.0, 0.0, 1.0);
    }
    return n * dt;
  }

  float nailChord(vec3 S, vec3 dir, float len) {
    float m = 0.0;
    for (int k = 0; k < ${MAX_SEG}; k++) {
      if (k >= uNSeg) break;
      vec2 O = cylIv(S, dir, len, uSegA[k], uSegB[k], uNR);
      if (O.y <= O.x) continue;
      vec2 I = ivAnd(O, cylIv(S, dir, len, uSegA[k], uSegB[k], uNB));
      m += ivLen(O) - ivLen(I);
      for (int h = 0; h < ${MAX_HOLE}; h++) {
        if (h >= uNHole) break;
        vec2 H = cylIv(S, dir, len, uHoleC[h] - uHoleAx * 20.0, uHoleC[h] + uHoleAx * 20.0, uHoleR);
        if (H.y > H.x) m -= ivLen(ivAnd(O, H)) - ivLen(ivAnd(I, H));
      }
    }
    return max(0.0, m);
  }

  float boxChord(vec3 S, vec3 dir, float len, vec3 C, vec3 H, mat3 R) {
    vec3 o = R * (S - C);
    vec3 inv = safeInv(R * dir);
    vec3 ta = (-H - o) * inv, tb = (H - o) * inv;
    vec3 tn = min(ta, tb), tf = max(ta, tb);
    float t0 = max(max(max(tn.x, tn.y), tn.z), 0.0);
    float t1 = min(min(min(tf.x, tf.y), tf.z), len);
    return max(0.0, t1 - t0);
  }

  float muOf(float v) {
    float hu = v * 3060.0 - 1000.0;
    float g = hu > 0.0 ? uBoneGain : 1.0;
    return uMuW * max(0.0, 1.0 + g * hu / 1000.0);
  }

  void main() {
    vec3 D = uDetC + (vUv.x * 2.0 - 1.0) * uDetU + (vUv.y * 2.0 - 1.0) * uDetV;
    vec3 dir = D - uSrc;
    float len = length(dir);
    dir /= len;
    vec3 inv = safeInv(dir);
    vec3 t0 = (uCorner - uSrc) * inv;
    vec3 t1 = (uCorner + uSize - uSrc) * inv;
    vec3 tmin = min(t0, t1), tmax = max(t0, t1);
    float ta = max(max(max(tmin.x, tmin.y), tmin.z), 0.0);
    float tb = min(min(min(tmax.x, tmax.y), tmax.z), len);
    float L = 0.0;
    if (tb > ta) {
      float t = ta + uStep * fract(sin(dot(vUv, vec2(12.9898, 78.233))) * 43758.5453);
      for (int i = 0; i < 1400; i++) {
        if (t >= tb) break;
        vec3 p = uSrc + dir * t;
        float mu = muOf(texture(uVol, (p - uCorner) / uSize).r);
        L += mu * uStep;
        t += uStep;
      }
    }
    float M = uNMu * nailChord(uSrc, dir, len);
    for (int k = 0; k < ${MAX_CYL}; k++) {
      if (k >= uNCyl) break;
      if (k == uFlK) M += uCylMu[k] * fluteChord(uSrc, dir, len, uCylA[k], uCylB[k], uCylR[k]);
      else M += uCylMu[k] * ivLen(cylIv(uSrc, dir, len, uCylA[k], uCylB[k], uCylR[k]));
    }
    for (int k = 0; k < ${MAX_BOX}; k++) {
      if (k >= uNBox) break;
      M += uBoxMu[k] * boxChord(uSrc, dir, len, uBoxC[k], uBoxH[k], uBoxR[k]);
    }
    float q = floor(clamp(L / ${L_MAX.toFixed(1)}, 0.0, 1.0) * 65535.0 + 0.5);
    float hi = floor(q / 256.0);
    fragOut = vec4(hi / 255.0, (q - hi * 256.0) / 255.0, clamp(M / ${M_MAX.toFixed(1)}, 0.0, 1.0), 1.0);
  }
`;

function boxBlur(src, dst, tmp, w, h, r) {
  // separable box blur with clamped edges
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let acc = 0;
    for (let i = -r; i <= r; i++) acc += src[row + Math.min(w - 1, Math.max(0, i))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = acc * inv;
      acc += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let i = -r; i <= r; i++) acc += tmp[Math.min(h - 1, Math.max(0, i)) * w + x];
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = acc * inv;
      acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
}

export class DRR {
  constructor(renderer, volume, meta) {
    this.renderer = renderer;
    const vm = meta.volume;
    const [nx, ny, nz] = vm.dims;
    const vol = new THREE.Data3DTexture(volume, nx, ny, nz);
    vol.format = THREE.RedFormat;
    vol.type = THREE.UnsignedByteType;
    vol.minFilter = vol.magFilter = THREE.LinearFilter;
    vol.unpackAlignment = 1;
    vol.needsUpdate = true;
    const sp = vm.spacing;
    this.uniforms = {
      uVol: { value: vol },
      uCorner: { value: new THREE.Vector3().fromArray(vm.corner) },
      uSize: { value: new THREE.Vector3(nx * sp, ny * sp, nz * sp) },
      uSrc: { value: new THREE.Vector3() },
      uDetC: { value: new THREE.Vector3() },
      uDetU: { value: new THREE.Vector3() },
      uDetV: { value: new THREE.Vector3() },
      uStep: { value: 1.0 },
      uMuW: { value: 0.02 },
      uBoneGain: { value: 3.0 },
      uNSeg: { value: 0 }, uSegA: { value: Array.from({ length: MAX_SEG }, () => new THREE.Vector3()) }, uSegB: { value: Array.from({ length: MAX_SEG }, () => new THREE.Vector3()) },
      uNR: { value: 5 }, uNB: { value: 2 }, uNMu: { value: 0.22 },
      uNHole: { value: 0 }, uHoleC: { value: Array.from({ length: MAX_HOLE }, () => new THREE.Vector3()) }, uHoleAx: { value: new THREE.Vector3(1, 0, 0) }, uHoleR: { value: 2.6 },
      uNCyl: { value: 0 },
      uCylA: { value: Array.from({ length: MAX_CYL }, () => new THREE.Vector3()) },
      uCylB: { value: Array.from({ length: MAX_CYL }, () => new THREE.Vector3()) },
      uCylR: { value: new Array(MAX_CYL).fill(1) },
      uCylMu: { value: new Array(MAX_CYL).fill(0) },
      uFlK: { value: -1 }, uFlX: { value: new THREE.Vector3(1, 0, 0) }, uFlZ: { value: new THREE.Vector3(0, 0, 1) }, uFlTip: { value: 0 },
      uNBox: { value: 0 },
      uBoxC: { value: Array.from({ length: MAX_BOX }, () => new THREE.Vector3()) },
      uBoxH: { value: Array.from({ length: MAX_BOX }, () => new THREE.Vector3(1, 1, 1)) },
      uBoxR: { value: Array.from({ length: MAX_BOX }, () => new THREE.Matrix3()) },
      uBoxMu: { value: new Array(MAX_BOX).fill(0) },
    };

    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: this.uniforms, vertexShader, fragmentShader,
      depthTest: false, depthWrite: false,
    });
    this.scene = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.rt = new THREE.WebGLRenderTarget(SIZE, SIZE, {
      depthBuffer: false, stencilBuffer: false, type: THREE.UnsignedByteType,
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    });
    this.pixels = new Uint8Array(SIZE * SIZE * 4);
    this.A = new Float32Array(SIZE * SIZE);
    this.B = new Float32Array(SIZE * SIZE);
    this.T = new Float32Array(SIZE * SIZE);
    this.noise = new Float32Array(SIZE * SIZE * 2);
    for (let i = 0; i < this.noise.length; i++) {
      this.noise[i] = Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
    }
    this.canvases = {};
    for (const v of ['AP', 'LAT']) {
      const c = document.createElement('canvas');
      c.width = c.height = SIZE;
      const g = c.getContext('2d');
      g.fillStyle = '#000'; g.fillRect(0, 0, SIZE, SIZE);
      this.canvases[v] = c;
    }
    this.job = null;
    this.Lv = {};   // stored line-integral images per screen
    this.Mv = {};   // stored metal line integrals per screen
    this.info = {}; // overlay text per screen
    this.time = {};
    this.params = { harm: 0.35, harmR: 30, sharp: 1.5, sharpR: 4, lo: 0.01, hi: 0.997, gamma: 0.8, noise: 0.02 };
    this.invert = false;
    this.sideLetter = 'R';
    this.onImage = null; // callback(view)
  }

  /** nail from buildNail(), or null */
  setNail(nail) {
    const u = this.uniforms;
    if (!nail) { u.uNSeg.value = u.uNHole.value = 0; return; }
    const n = Math.min(MAX_SEG, nail.pts.length - 1);
    for (let i = 0; i < n; i++) { u.uSegA.value[i].fromArray(nail.pts[i]); u.uSegB.value[i].fromArray(nail.pts[i + 1]); }
    u.uNSeg.value = n;
    u.uNR.value = nail.r; u.uNB.value = nail.rb; u.uHoleR.value = nail.rh;
    u.uHoleAx.value.fromArray(nail.axis);
    u.uNHole.value = Math.min(MAX_HOLE, nail.holes.length);
    nail.holes.slice(0, MAX_HOLE).forEach((h, i) => u.uHoleC.value[i].fromArray(h));
  }

  /** Start a shot. screen = 'AP' | 'LAT'; geom (patient frame, mm); metal = {cyl:[], box:[]}; info for the overlay. */
  shoot(screen, geom, metal = { cyl: [], box: [] }, info = {}) {
    const u = this.uniforms;
    u.uSrc.value.copy(geom.src);
    u.uDetC.value.copy(geom.det);
    u.uDetU.value.copy(geom.U);
    u.uDetV.value.copy(geom.V);
    const cyl = metal.cyl.slice(0, MAX_CYL), box = metal.box.slice(0, MAX_BOX);
    u.uNCyl.value = cyl.length;
    cyl.forEach((c, i) => {
      u.uCylA.value[i].copy(c.a); u.uCylB.value[i].copy(c.b);
      u.uCylR.value[i] = c.r; u.uCylMu.value[i] = c.mu ?? 0.9;
    });
    u.uFlK.value = cyl.findIndex(c => c.flute);
    const fl = cyl[u.uFlK.value]?.flute; // { x, z, tip }
    if (fl) { u.uFlX.value.copy(fl.x); u.uFlZ.value.copy(fl.z); u.uFlTip.value = fl.tip; }
    u.uNBox.value = box.length;
    box.forEach((b, i) => {
      u.uBoxC.value[i].copy(b.c); u.uBoxH.value[i].copy(b.h);
      u.uBoxR.value[i].copy(b.R); u.uBoxMu.value[i] = b.mu ?? 0.9;
    });
    // more, smaller strips in VR keep the headset frame rate smooth
    this.job = { view: screen, info, strip: 0, strips: this.renderer.xr.isPresenting ? 16 : STRIPS };
  }

  get busy() { return !!this.job; }

  /** Call once per frame. Renders a strip; finishes with image processing. */
  tick() {
    const job = this.job;
    if (!job) return;
    const r = this.renderer;
    const xrOn = r.xr.enabled;
    const prev = r.getRenderTarget();
    r.xr.enabled = false;
    const h = SIZE / job.strips;
    this.rt.scissorTest = true;
    this.rt.scissor.set(0, job.strip * h, SIZE, h);
    r.setRenderTarget(this.rt);
    r.render(this.scene, this.cam);
    r.setRenderTarget(prev);
    r.xr.enabled = xrOn;
    job.strip++;
    if (job.strip < job.strips) return;
    r.readRenderTargetPixels(this.rt, 0, 0, SIZE, SIZE, this.pixels);
    this.job = null;
    const W = SIZE, px = this.pixels, scale = L_MAX / 65535;
    const L = this.Lv[job.view] || (this.Lv[job.view] = new Float32Array(W * W));
    const Mt = this.Mv[job.view] || (this.Mv[job.view] = new Float32Array(W * W));
    for (let y = 0; y < W; y++) {
      // flip rows: read-back row 0 is the bottom of the image
      const src = (W - 1 - y) * W;
      for (let x = 0; x < W; x++) {
        const i = (src + x) * 4;
        L[y * W + x] = (px[i] * 256 + px[i + 1]) * scale;
        Mt[y * W + x] = px[i + 2] / 255 * M_MAX;
      }
    }
    this.time[job.view] = new Date();
    this.info[job.view] = job.info;
    this.process(job.view);
    if (this.onImage) this.onImage(job.view);
  }

  /** Re-run the image processing on stored shots (e.g. after Invert). */
  reprocess() {
    for (const v of Object.keys(this.Lv)) this.process(v);
  }

  process(view) {
    const W = SIZE, N = W * W, L = this.Lv[view], A = this.A, B = this.B, T = this.T, P = this.params;
    const Mt = this.Mv[view];
    if (!L) return;
    // "harmonisation": remove the slow soft-tissue thickness gradient (as C-arm processing does)
    boxBlur(L, A, T, W, W, P.harmR);
    boxBlur(A, B, T, W, W, P.harmR);
    for (let i = 0; i < N; i++) A[i] = L[i] - P.harm * B[i];
    // edge enhancement
    boxBlur(A, B, T, W, W, P.sharpR);
    for (let i = 0; i < N; i++) A[i] = A[i] + P.sharp * (A[i] - B[i]);
    // automatic brightness / contrast from the values inside the round field
    const R = W / 2, R2 = (R - 4) * (R - 4);
    const samples = [];
    for (let y = 0; y < W; y += 3) for (let x = 0; x < W; x += 3) {
      const dx = x - R + 0.5, dy = y - R + 0.5;
      if (dx * dx + dy * dy < R2 && Mt[y * W + x] < 0.05) samples.push(A[y * W + x]); // ignore metal
    }
    samples.sort((a, b) => a - b);
    const lo = samples[Math.floor(samples.length * P.lo)];
    const hi = samples[Math.floor(samples.length * P.hi)];
    const span = Math.max(1e-3, hi - lo);
    const ctx = this.canvases[view].getContext('2d');
    const img = ctx.createImageData(W, W);
    const d = img.data;
    const noff = Math.floor(Math.random() * N);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const dx = x - R + 0.5, dy = y - R + 0.5;
      const rr = Math.sqrt(dx * dx + dy * dy) / R;
      let g = 0;
      if (rr < 1) {
        let b = (A[i] - lo) / span;
        b = b < 0 ? 0 : b > 1 ? 1 : b;
        g = this.invert ? b : 1 - b;      // default: dense = dark, like the C-arm screen
        g = Math.pow(g, P.gamma);
        g += P.noise * this.noise[noff + i];
        if (Mt[i] > 0) g = this.invert ? 1 - (1 - g) * Math.exp(-1.6 * Mt[i]) : g * Math.exp(-1.6 * Mt[i]); // steel
        g *= 1 - 0.16 * rr * rr;          // intensifier vignetting
        g *= Math.min(1, (1 - rr) * R / 2.5); // soft field edge
        g = g < 0 ? 0 : g > 1 ? 1 : g;
      }
      const v = Math.round(g * 255);
      const o = i * 4;
      d[o] = v; d[o + 1] = v; d[o + 2] = v; d[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    this.drawOverlay(ctx, view);
  }

  drawOverlay(ctx, view) {
    const W = SIZE, info = this.info[view] || {};
    ctx.fillStyle = '#ffd770';
    ctx.font = '600 26px system-ui, sans-serif';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(info.label || view, 14, 12);
    ctx.font = '500 15px system-ui, sans-serif';
    if (info.angles) ctx.fillText(info.angles, 14, 44);
    ctx.textAlign = 'right';
    ctx.font = '700 40px system-ui, sans-serif';
    ctx.fillText(this.sideLetter, W - 16, 10);
    ctx.font = '500 18px system-ui, sans-serif';
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillText('68 kV  1.9 mA', 14, W - 12);
    if (info.count) ctx.fillText(`#${info.count}  ${info.seconds.toFixed(1)} s`, 14, W - 34);
    ctx.textAlign = 'right';
    const t = this.time[view] || new Date();
    ctx.fillText(t.toTimeString().slice(0, 8), W - 14, W - 12);
  }
}
