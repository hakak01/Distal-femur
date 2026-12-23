// Drill + screw task. Works from a line (tip, direction in mm, patient frame), whoever supplies it:
// sliders on the phone page now, the rod on the controller later.
import { V, scoreLine } from './nail.js';

const BONE = 250;       // HU that counts as cortex
const LOCK = 2;         // mm in bone before the drill line is locked

export class DrillTask {
  constructor(nail, hu) { this.nail = nail; this.hu = hu; this.screws = []; this.attempts = 0; this.log = []; this.reset(); }

  reset() { this.tip = null; this.dir = null; this.depth = 0; this.line = null; this.done = null; }
  get locked() { return !!this.line && this.depth >= LOCK; }

  /** Free drill: tip and direction follow the hand. Ignored once locked in bone. Returns 'air' | 'soft' | 'bone'. */
  aim(tip, dir) {
    if (this.locked) return 'bone';
    this.tip = [...tip]; this.dir = V.norm(dir); this.depth = 0; this.done = null;
    this.line = this.trace(this.tip, this.dir);
    const h = this.hu(this.tip);
    return h > BONE ? 'bone' : h > -300 ? 'soft' : 'air';
  }

  /** Cortex entry / exit along a line, distances in mm from p. null if it misses the bone. */
  trace(p, d) {
    let first = null, last = null;
    for (let t = -10; t < 200; t += 0.4) if (this.hu(V.add(p, d, t)) > BONE) { if (first === null) first = t; last = t; }
    if (first === null || last - first < 5) return null;
    const score = scoreLine(this.nail, p, d);
    // solid nail stops the drill where it first touches the metal
    const stop = score.result === 'blocked' ? Math.max(first, score.tNail - 0.5) : Infinity;
    return { p, d, first, last, stop, score };
  }

  /** Put the tip on the near cortex of the current line (phone page). */
  toBone() { if (this.line && !this.locked) { this.tip = V.add(this.line.p, this.line.d, this.line.first); this.line = this.trace(this.tip, this.dir); this.depth = 0; } }

  /** Advance (or pull back, negative mm). Returns { load 0..1, event } for sound and haptics. */
  advance(mm) {
    const L = this.line;
    if (!L) return { load: 0, event: 'no-bone' };
    if (mm < 0) { this.depth = Math.max(0, this.depth + mm); if (this.depth === 0) this.done = null; return { load: 0.1, event: null }; }
    const before = this.depth, max = Math.min(L.stop, L.last + 6) - L.first;
    this.depth = Math.min(max, this.depth + mm);
    let event = null;
    if (before < LOCK && this.depth >= LOCK) { event = 'locked'; this.attempts++; }
    if (this.depth >= max && !this.done) { this.done = L.score; this.log.push(L.score.result); event = L.stop < L.last ? 'metal' : 'far-cortex'; }
    const h = this.hu(this.tipNow());
    return { load: Math.min(1, Math.max(0.1, h / 1200)), event };
  }
  tipNow() { return V.add(this.line.p, this.line.d, this.line.first + this.depth); }

  get screwLength() {
    if (!this.line) return null;
    const s = this.nail.cfg.screwStepMm || 5;
    return Math.ceil((this.line.last - this.line.first + 1) / s) * s;
  }

  /** Put a locking screw in the finished drill hole. */
  placeScrew() {
    const r = this.done && this.done.result;
    if (r !== 'through' && r !== 'scraped') return null;
    const L = this.line, a = V.add(L.p, L.d, L.first), s = { hole: this.done.hole, a, b: V.add(a, L.d, this.screwLength), d: L.d, length: this.screwLength, score: this.done };
    this.screws.push(s); this.reset();
    return s;
  }

  /** steel cylinders for the X-ray */
  metal() {
    const c = this.nail.cfg, out = [];
    for (const s of this.screws) {
      out.push({ a: s.a, b: s.b, r: c.screwMm / 2, mu: 0.25 }, { a: V.add(s.a, s.d, -4), b: s.a, r: c.screwMm / 2 + 1.7, mu: 0.25 });
    }
    if (this.line) { const e = this.depth > 0 ? this.tipNow() : this.tip; out.push({ a: V.add(e, this.dir, -140), b: e, r: c.drillMm / 2, mu: 0.25 }); }
    return out;
  }
}
