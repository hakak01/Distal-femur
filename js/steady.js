// Steady hand for a rod that touches nothing real: calms hand shake and sticks the drill tip to the virtual bone, where only the angle follows the hand; with the grip button held it slides. Pure maths, mm, limb frame.
import { V } from './nail.js';

const ON = 4;    // mm from the bone, along the drill: the tip rests on the bone
const OFF = 8;   // mm lifted back along the drill: the tip is free again
const FAR = 100; // mm in any direction: the hand has gone elsewhere, the tip is free again
const SHAKE = 1; // mm of hand movement ignored while sliding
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

  /** Stick the tip to the near cortex: only the angle changes. slide (grip held) moves it along the bone with the hand. Lifting the rod frees it. Sets gap (mm to bone, null = not aimed at bone) and held; returns the tip to use. */
  touch(task, slide = false) {
    if (this.held?.task !== task) this.held = null;
    const h = this.held;
    if (h) {
      if (h.slide !== slide) Object.assign(h, { slide, hand: this.tip, dir: this.dir }); // grip pressed or let go: count from here, so nothing jumps
      const m = V.sub(this.tip, h.hand), far = V.len(m);
      if (slide && far > SHAKE) {
        const step = V.add([0, 0, 0], m, 1 - SHAKE / far), side = V.add(step, this.dir, -V.dot(step, this.dir)); // push or pull along the drill does not slide it
        const q = V.add(V.add(h.at, side), this.dir, -BACK), l = task.trace(q, this.dir); // back onto the bone surface
        if (l) { h.hand = V.add(h.hand, step); h.at = V.add(q, this.dir, l.first); } // past the edge of the bone it waits there for the hand
      }
      // lift along the middle of the old and new angle: tilting the wrist swings the tip but is no lift
      if (far > FAR || (!slide && -V.dot(m, V.norm(V.add(h.dir, this.dir))) > OFF)) this.held = null;
    }
    if (!this.held) {
      const p = V.add(this.tip, this.dir, -BACK), line = task.trace(p, this.dir);
      this.gap = line ? line.first - BACK : null;
      if (line && this.gap <= ON) this.held = { task, slide, hand: this.tip, dir: this.dir, at: V.add(p, this.dir, line.first), start: null, used: null };
    }
    return this.held ? this.held.at : this.tip;
  }
}
