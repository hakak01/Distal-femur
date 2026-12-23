// Nail geometry, "perfect circle" measurement and drill-line scoring. Pure maths, no three.js.
// Frame: mm, +x patient left, +y anterior, +z inferior (right leg: lateral = -x).
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, s = 1) => [a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(...a);
const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const DEG = 180 / Math.PI;
export const V = { sub, add, dot, cross, len, norm };

/** least squares y = b0 + b1 z after removing the nail's own bow */
function fitLine(z, y) {
  const n = z.length, mz = z.reduce((a, b) => a + b) / n, my = y.reduce((a, b) => a + b) / n;
  let s = 0, t = 0;
  z.forEach((v, i) => { s += (v - mz) * (y[i] - my); t += (v - mz) ** 2; });
  return [my - s / t * mz, s / t];
}

/** Nail lying in the canal. centreline = meta.canalCentreline; rotDeg = nail twist about its long axis. */
export function buildNail(cfg, centreline, rotDeg = 0) {
  const zTip = -cfg.tipAboveJointMm, k = 1 / (2 * cfg.bowRadiusMm);
  const bow = z => -k * (z - zTip) ** 2;                       // convex forwards, like the femur
  const z = centreline.map(c => c[2]);
  const [x0, x1] = fitLine(z, centreline.map(c => c[0]));
  const [y0, y1] = fitLine(z, centreline.map(c => c[1] - bow(c[2])));
  const at = s => [x0 + x1 * s, y0 + y1 * s + bow(s), s];
  const straight = Math.max(...cfg.holesFromTipMm) + 15;       // hole zone is one straight piece
  const zs = [zTip, zTip - straight];
  while (zs[zs.length - 1] > -340) zs.push(zs[zs.length - 1] - 35);
  const pts = zs.map(at);
  const tip = pts[0], up = norm(sub(pts[1], pts[0]));          // towards the hip
  let lat = norm(add([-1, 0, 0], up, -dot([-1, 0, 0], up)));   // lateral, square to the nail
  const ant = cross(up, lat)[1] > 0 ? cross(up, lat) : cross(lat, up);
  const r = rotDeg / DEG;
  const axis = norm(add(add([0, 0, 0], lat, Math.cos(r)), ant, Math.sin(r))); // hole axis, pointing lateral
  const fwd = norm(add(add([0, 0, 0], ant, Math.cos(r)), lat, -Math.sin(r))); // "anterior" as seen along the hole
  return {
    cfg, pts, tip, up, axis, fwd, rotDeg,
    r: cfg.diameterMm / 2, rb: cfg.boreMm / 2, rh: cfg.holeDiameterMm / 2,
    holes: cfg.holesFromTipMm.map(d => add(tip, up, d)),
    clearance: Math.max(...centreline.map(c => len(sub(c, at(c[2]))))),
  };
}

/** How round hole i looks from X-ray source src: 100 = perfect circle, 0 = closed. */
export function holeView(nail, i, src) {
  let d = norm(sub(nail.holes[i], src));
  if (dot(d, nail.axis) < 0) d = d.map(v => -v);
  const c = dot(d, nail.axis);
  const alongDeg = Math.atan2(dot(d, nail.up), c) * DEG;       // fix with wig-wag
  const aroundDeg = Math.atan2(dot(d, nail.fwd), c) * DEG;     // fix with orbit (or leg rotation)
  const shift = 2 * nail.r * Math.hypot(dot(d, nail.up), dot(d, nail.fwd)) / Math.max(c, 1e-3);
  const w = 2 * nail.rh - shift, h = 2 * Math.sqrt(Math.max(0, nail.rh ** 2 - (shift / 2) ** 2));
  return { roundness: w > 0 ? 100 * w / h : 0, alongDeg, aroundDeg };
}

export function circleHint(v) {
  if (v.roundness >= 95) return 'Perfect circle.';
  const along = Math.abs(v.alongDeg) >= Math.abs(v.aroundDeg);
  const how = v.roundness ? '' : 'Hole closed. ';
  return how + (along
    ? `Narrow along the leg: swing the C-arm (wig-wag) about ${Math.abs(v.alongDeg).toFixed(0)}°.`
    : `Narrow front to back: orbit the C-arm (or rotate the leg) about ${Math.abs(v.aroundDeg).toFixed(0)}°.`);
}

/** Drill line through point p, direction d (towards medial). Which hole, how far off, and what happens. */
export function scoreLine(nail, p, d) {
  d = norm(d);
  const cfg = nail.cfg, inward = nail.axis.map(v => -v), c = dot(d, inward);
  const at = (h, s) => {                                       // drill position where it crosses the plane s mm lateral of the hole centre
    const plane = add(h, nail.axis, s), t = dot(sub(plane, p), inward) / c;
    const e = sub(add(p, d, t), plane);
    return { along: dot(e, nail.up), around: dot(e, nail.fwd), t };
  };
  if (c < 0.3) return { result: 'missed', text: 'Drill is not pointing at the nail.', hole: 0, off: Infinity };
  let best = null;
  nail.holes.forEach((h, i) => {
    const near = at(h, nail.r), far = at(h, -nail.r), mid = at(h, 0);
    const off = Math.max(Math.hypot(near.along, near.around), Math.hypot(far.along, far.around));
    if (!best || Math.hypot(mid.along, mid.around) < Math.hypot(best.mid.along, best.mid.around)) best = { hole: i, near, far, mid, off };
  });
  const clear = (cfg.holeDiameterMm - cfg.drillMm) / 2;
  const angleDeg = Math.acos(Math.min(1, c)) * DEG;
  const n = best.near, where = [];
  if (Math.abs(n.along) > 0.5) where.push(`${Math.abs(n.along).toFixed(1)} mm too ${n.along > 0 ? 'proximal' : 'distal'}`);
  if (Math.abs(n.around) > 0.5) where.push(`${Math.abs(n.around).toFixed(1)} mm too ${n.around > 0 ? 'anterior' : 'posterior'}`);
  const err = `${where.join(', ') || 'entry centred'}; angle off ${angleDeg.toFixed(1)}°`;
  let result, text;
  if (best.off <= clear) { result = 'through'; text = `Clean through hole ${best.hole + 1}.`; }
  else if (best.off <= clear + cfg.assistMm) { result = 'scraped'; text = `Through hole ${best.hole + 1}, but scraped the edge (${err}).`; }
  else if (Math.abs(best.mid.around) > nail.r + cfg.drillMm / 2) { result = 'missed'; text = `Missed the nail ${best.mid.around > 0 ? 'in front' : 'behind'} (${err}).`; }
  else if (nail.tip && dot(sub(add(p, d, best.mid.t), nail.tip), nail.up) < -cfg.drillMm / 2) { result = 'missed'; text = `Passed distal to the nail tip (${err}).`; }
  else { result = 'blocked'; text = `Hit solid nail (${err}).`; }
  return { result, text, hole: best.hole, off: best.off, clear, angleDeg, near: best.near, far: best.far, tNail: best.near.t };
}
