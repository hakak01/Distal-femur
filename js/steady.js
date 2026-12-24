// Steady hand for a rod that touches nothing real: calms hand shake and plants the drill tip on the virtual bone. Pure maths, mm, limb frame.
import { V } from './nail.js';

const ON = 4;    // mm from the bone, along the drill: the tip plants
const OFF = 12;  // mm lifted out of the bone: the tip lets go
const SIDE = 20; // mm sideways from where it was planted: the tip lets go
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

  /** Plant the tip on the near cortex or let it go. Sets gap (mm to bone, null = not aimed at bone) and held; returns the tip to use. */
  touch(task) {
    if (this.held?.task !== task) this.held = null;
    const p = V.add(this.tip, this.dir, -BACK), line = task.trace(p, this.dir);
    this.gap = line ? line.first - BACK : null;
    if (this.held) {
      const m = V.sub(this.tip, this.held.hand);
      if (!line || this.gap > OFF || V.len(V.add(m, this.dir, -V.dot(m, this.dir))) > SIDE) this.held = null;
    }
    if (!this.held && line && this.gap <= ON) this.held = { task, hand: this.tip, at: V.add(p, this.dir, line.first), start: null, used: false };
    return this.held ? this.held.at : this.tip;
  }
}
