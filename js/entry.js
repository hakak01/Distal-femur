// Retrograde nail entry: canal line, notch edge (front end of Blumensaat's line), guide wire task and score. Pure maths, no three.js.
// Frame: mm, +x medial (right leg), +y front, +z foot. bone = { inside(p), hu(p), other(p) -> 0, 'tibia' or 'patella' }
import { V } from './nail.js';
const DEG = 180 / Math.PI;

/** middle of the canal at each level, measured on the CT volume behind the X-ray: 36 rays from the middle to the inner cortex. seed = rough centreline */
export function canalCentre(hu, seed, from = -86, to = -190, step = 4) {
  const out = [], s = [...seed].sort((a, b) => a[2] - b[2]);
  const near = z => { let i = s.findIndex(c => c[2] >= z); if (i < 1) i = i < 0 ? s.length - 1 : 1; const a = s[i - 1], b = s[i], t = (z - a[2]) / (b[2] - a[2]); return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), z]; };
  for (let z = from; z >= to; z -= step) {
    let c = near(z), ok = false;
    for (let n = 0; n < 4; n++) {
      const pts = [];
      for (let k = 0; k < 36; k++) {
        const a = k * Math.PI / 18, d = [Math.cos(a), Math.sin(a), 0];
        for (let r = 2; r < 30; r += 0.25) if (hu(V.add(c, d, r)) > 600) { pts.push(V.add(c, d, r)); break; }
      }
      ok = pts.length > 32; if (!ok) break;
      const mid = k => { const v = pts.map(p => p[k]).sort((a, b) => a - b); return (v[0] + v[1] + v.at(-1) + v.at(-2)) / 4; };
      c = [mid(0), mid(1), z]; // half way between the inner cortices, as seen on the AP and on the lateral picture
    }
    if (ok) out.push(c);
  }
  return out;
}

const lineFit = (z, y) => { const n = z.length, mz = z.reduce((a, b) => a + b) / n, my = y.reduce((a, b) => a + b) / n; let s = 0, t = 0; z.forEach((v, i) => { s += (v - mz) * (y[i] - my); t += (v - mz) ** 2; }); return [my - s / t * mz, s / t]; };

/** where a nail lying in the middle of the canal comes out at the joint, and the notch landmarks */
export function planEntry(centre, bone, cfg) {
  const z = centre.map(c => c[2]), k = 1 / (2 * cfg.nailBowRadiusMm);
  const [x0, x1] = lineFit(z, centre.map(c => c[0])), [y0, y1] = lineFit(z, centre.map(c => c[1] + k * c[2] ** 2));
  const at = s => [x0 + x1 * s, y0 + y1 * s - k * s * s, s];
  const face = (x, y) => { for (let s = 25; s > -60; s -= 0.2) if (bone.inside([x, y, s])) return s; return null; };
  let e = at(-12); for (let i = 0; i < 20; i++) e = at(face(e[0], e[1]) ?? -12);
  const dir = V.norm(V.sub(at(e[2] - 80), e));                 // straight wire: from the entry to the middle of the canal, 80 mm up
  const medial = V.norm(V.add([1, 0, 0], dir, -dir[0])), front = V.cross(medial, dir);
  // notch: walk back from the entry until the surface falls into the notch, then take its middle and repeat
  let mid = e[0], edge = null, roof = null;
  for (let n = 0; n < 6; n++) {
    const found = [];
    for (let dx = -2; dx <= 2; dx++) for (let y = e[1], low = -99, rim = null; y > e[1] - 40; y -= 0.4) {
      const f = face(mid + dx, y); // low = lowest joint surface so far, rim = last place still on it
      if (f === null || f < low - 4) { if (rim) found.push(rim); break; }
      low = Math.max(low, f); if (f > low - 1.5) rim = [y, f];
    }
    if (!found.length) break;
    found.sort((a, b) => a[0] - b[0]); const m = found[found.length >> 1]; edge = [mid, m[0], m[1]];
    const wall = s => { for (let x = 0; x < 25; x += 0.2) if (bone.inside([mid + s * x, edge[1] - 5, edge[2] - 7])) return mid + s * x; return null; };
    const a = wall(-1), b = wall(1); if (a === null || b === null) break; mid = (a + b) / 2;
  }
  if (edge) { edge[0] = mid; for (let y = edge[1] - 2; y > edge[1] - 9; y -= 0.4) { const f = face(mid, y); if (f !== null) roof = [mid, y, f]; } }
  return { entry: e, dir, medial, front, at, edge, roof, notchMid: mid, clear: Math.max(...centre.map(c => V.len(V.sub(c, at(c[2]))))) };
}

/** guide wire. Same shape as DrillTask (js/drill.js), so js/steady.js works with it */
export class EntryTask {
  constructor(plan, bone, cfg) { this.plan = plan; this.bone = bone; this.cfg = cfg; this.attempts = 0; this.reset(); }
  reset() { this.tip = this.dir = this.line = this.done = null; this.depth = 0; this.deep = false; this.reamed = false; }
  get locked() { return !!this.line && this.depth >= 2; }

  aim(tip, dir) {
    if (this.locked) return;
    this.tip = [...tip]; this.dir = V.norm(dir); this.depth = 0; this.done = null; this.deep = false;
    this.line = this.trace(this.tip, this.dir);
  }

  /** first = where the line meets the femur, last = where it leaves it again; null if it misses */
  trace(p, d) {
    let first = null, last = null;
    for (let t = -10; t < 200; t += 0.4) {
      const on = this.bone.inside(V.add(p, d, t));
      if (on) { first ??= t; last = t; } else if (first !== null && t - last > 2) { if (last - first < 5) first = last = null; else break; }
    }
    return first === null || last - first < 5 ? null : { p, d, first, last };
  }
  toBone() { if (this.line && !this.locked) { this.tip = V.add(this.line.p, this.line.d, this.line.first); this.line = this.trace(this.tip, this.dir); this.depth = 0; } }
  tipNow() { return V.add(this.line.p, this.line.d, this.line.first + this.depth); }

  /** events: locked (2 mm in), deep (far enough to ream), breach (out through the cortex), end (longest depth) */
  advance(mm) {
    const L = this.line;
    if (!L || this.reamed) return { load: 0, event: null };
    if (mm < 0) { this.depth = Math.max(0, this.depth + mm); if (this.depth < 2) this.deep = false; this.done = null; return { load: 0.1, event: null }; }
    const old = this.depth, out = L.last - L.first, max = Math.min(out + 4, this.cfg.maxWireDepthMm);
    this.depth = Math.min(max, old + mm); let event = null;
    if (old < 2 && this.depth >= 2) { event = 'locked'; this.attempts++; }
    if (!this.deep && this.depth >= this.cfg.minWireDepthMm && this.depth < out) { this.deep = true; event = 'deep'; }
    if (this.depth >= max && !this.done) { this.done = max < this.cfg.maxWireDepthMm ? 'breach' : 'end'; event = this.done; }
    return { load: Math.min(1, Math.max(0.1, this.bone.hu(this.tipNow()) / 1200)), event };
  }
  get canReam() { return this.deep && !this.reamed && this.done !== 'breach'; }
  ream() { if (!this.canReam) return null; this.reamed = true; return this.score(); }

  /** score of the present line: entry offset (mm), wire direction (degrees), what that does to a fracture, the notch */
  score(L = this.line) {
    if (!L) return null;
    const { entry, dir, medial, front, edge } = this.plan, c = this.cfg, at = V.add(L.p, L.d, L.first), e = V.sub(at, entry);
    const off = V.add(e, dir, -V.dot(e, dir)), up = V.dot(L.d, dir);
    const ml = V.dot(off, medial), ap = V.dot(off, front), cor = Math.atan2(V.dot(L.d, medial), up) * DEG, sag = Math.atan2(V.dot(L.d, front), up) * DEG;
    const r = c.reamerMm / 2, a = V.norm(V.cross(L.d, [1, 0, 0])), back = a[1] < 0 ? a : a.map(v => -v), side = V.cross(L.d, back);
    let open = 0; // mm of the reamer track that is open to the notch
    for (let s = 6; s <= c.reamDepthMm; s += 1) if ([-40, -20, 0, 20, 40].some(g => !this.bone.inside(V.add(V.add(V.add(at, L.d, s), back, r * Math.cos(g / DEG)), side, r * Math.sin(g / DEG))))) open++;
    const far = c.fractureAboveJointMm + entry[2], q = V.add(at, L.d, far), m = V.sub(q, V.add(entry, dir, far)), miss = V.len(V.add(m, dir, -V.dot(m, dir)));
    const mm = Math.max(Math.abs(ml), Math.abs(ap)), deg = Math.max(Math.abs(cor), Math.abs(sag));
    let touch = 0; for (let s = 4; s < 160 && !touch; s += 1) touch = this.bone.other(V.add(at, L.d, -s));
    const behind = !!edge && at[1] < edge[1];
    const grade = mm > c.amberMm || deg > c.amberDeg || open > 0 || behind || touch ? 'red' : mm > c.greenMm || deg > c.greenDeg ? 'amber' : 'green';
    return { at, ml, ap, cor, sag, miss, open, behind, touch, front: edge ? at[1] - edge[1] : null, midline: at[0] - this.plan.notchMid, mm, deg, grade };
  }

  /** steel for the X-ray: guide wire with a sharp point; after reaming also the reamer over it */
  metal(shaft = 230) {
    if (!this.line && !this.tip) return [];
    const c = this.cfg, R = c.wireMm / 2, d = this.dir, e = this.line && this.depth > 0 ? this.tipNow() : this.tip, mu = 0.25;
    const out = [{ a: V.add(e, d, -shaft), b: V.add(e, d, -2 * R), r: R, mu }];
    for (let i = 3; i >= 0; i--) out.push({ a: V.add(e, d, -R * (i + 1) / 2), b: V.add(e, d, -R * i / 2), r: R * (i + 0.5) / 4, mu });
    if (this.reamed) {
      const at = V.add(this.line.p, d, this.line.first);
      out.push({ a: V.add(at, d, c.reamDepthMm - 18), b: V.add(at, d, c.reamDepthMm), r: c.reamerMm / 2, mu: 0.12 }, { a: V.add(at, d, -120), b: V.add(at, d, c.reamDepthMm - 18), r: 4, mu: 0.12 });
    }
    return out;
  }
}

const way = (v, plus, minus, unit, lim) => Math.abs(v) < lim ? null : `${Math.abs(v).toFixed(unit === '°' ? 0 : 1)}${unit === '°' ? '°' : ' mm'} ${v > 0 ? plus : minus}`;
/** what the last picture can tell: AP = medial / lateral only, lateral = front / back only */
export function viewHint(s, view) {
  if (!s) return 'The wire is not pointing at the femur.';
  const [p, a] = view === 'AP' ? [way(s.ml, 'too medial', 'too lateral', 'mm', 1.5), way(s.cor, 'to medial', 'to lateral', '°', 1.5)] : [way(s.ap, 'too far front', 'too far back', 'mm', 1.5), way(s.sag, 'to the front', 'to the back', '°', 1.5)];
  return `Entry ${p ?? 'good'}. Wire ${a ? `leans ${a}` : 'in line with the canal'}.`;
}
/** effect of a nail in this track on a distal fracture (right angles between track and canal line). Geometry only */
export function effect(s) {
  const out = [];
  if (Math.abs(s.cor) >= 1.5) out.push(`${Math.abs(s.cor).toFixed(0)}° ${s.cor > 0 ? 'varus' : 'valgus'}`);
  if (Math.abs(s.sag) >= 1.5) out.push(`${Math.abs(s.sag).toFixed(0)}° ${s.sag > 0 ? 'recurvatum (extension)' : 'procurvatum (flexion)'}`);
  return out.join(' and ') || 'none worth noting';
}
export function report(s) {
  const pos = [way(s.ml, 'medial', 'lateral', 'mm', 0.5), way(s.ap, 'front', 'back', 'mm', 0.5)].filter(Boolean).join(', ') || 'centred';
  return [`${{ green: 'Good entry', amber: 'Acceptable, can be better', red: 'Poor entry' }[s.grade]}. Off the canal line: ${pos}.`,
    `If the nail follows this track, tilt of the distal fragment: ${effect(s)}.`,
    s.front === null ? '' : `Wire is ${Math.abs(s.front).toFixed(1)} mm ${s.front >= 0 ? 'in front of' : 'BEHIND'} the notch edge (Blumensaat) and ${Math.abs(s.midline).toFixed(1)} mm ${s.midline >= 0 ? 'medial' : 'lateral'} to the middle of the notch.`,
    s.behind || s.open ? `The reamer breaks into the notch${s.open ? ` over ${s.open} mm` : ''}: cruciate ligaments at risk.` : '',
    s.touch ? `The wire passes through the ${s.touch}: not possible in a real knee.` : ''].filter(Boolean).join('\n');
}
