// Steady hand for a rod that touches nothing real: calms hand shake and rests the drill tip on the virtual bone, where it slides with the hand. Pure maths, mm, limb frame.
import { V } from './nail.js';

const ON = 4;    // mm from the bone, along the drill: the tip rests on the bone
const OFF = 8;   // mm lifted out of the bone: the tip is free again
const SHAKE = 1; // mm of hand movement ignored on bone; anything more slides the tip along the bone
const BACK = 110; // mm behind the tip where the search for the near cortex starts, so a tip deep in bone still finds it

export class Steady {
  constructor() { this.tip = this.dir = this.held = this.gap = null; }

  /** Smooth the raw rod: strong when nearly still (shake), weak when it really moves (no delay). */
  smooth(tip, dir, dt) {
    if (!this.tip) { this.tip = tip; this.dir = dir; return; }
    const ease = (old, now, size) => { const d = V.sub(now, old); return V.add(old, d, 1 - Math.exp(-dt * (3 + 2 * size * V.len(d)))); };
    this.tip = ease(this.tip, tip, 1);
    this.dir = V.norm(ease(this.dir, dir, 57.3)); // 57.3: size in degrees
  }

  /** Rest the tip on the near cortex, slide it with the hand (a tilt alone does not move it), or let it go. Sets gap (mm to bone, null = not aimed at bone) and held; returns the tip to use. */
  touch(task) {
    if (this.held?.task !== task) this.held = null;
    const p = V.add(this.tip, this.dir, -BACK), line = task.trace(p, this.dir);
    this.gap = line ? line.first - BACK : null;
    if (this.held) {
      const h = this.held, m = V.sub(this.tip, h.hand), far = V.len(m);
      if (!line || this.gap > OFF) this.held = null;
      else if (far > SHAKE) {
        const step = V.add([0, 0, 0], m, 1 - SHAKE / far), side = V.add(step, this.dir, -V.dot(step, this.dir)); // push or pull along the drill does not slide it
        const q = V.add(V.add(h.at, side), this.dir, -BACK), l = task.trace(q, this.dir); // back onto the bone surface
        h.hand = V.add(h.hand, step);
        if (l) h.at = V.add(q, this.dir, l.first); else this.held = null; // slid off the bone
      }
    }
    if (!this.held && line && this.gap <= ON) this.held = { task, hand: this.tip, at: V.add(p, this.dir, line.first), start: null, used: null };
    return this.held ? this.held.at : this.tip;
  }
}
