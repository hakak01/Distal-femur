// Block placement (MR): 3 touches with the rod tip on the block face that looks at him, then small nudges. Saved in localStorage.
// Everything here is in the room frame (rig local, metres). main.js moves the rig, not the limb, so the limb stays unrotated.
import * as THREE from 'three';

export const FACE = [-26, 19, -75]; // mm, limb frame: the point of the limb that sits at the centre of the block face
const MARK = ['top corner, hip end', 'top corner, foot end', 'bottom corner, foot end'];
/** name, minus button, plus button, axis of the limb, turn? One tap = 1 mm or 1 degree */
const NUDGE = [['Hip-foot', 'Hip', 'Foot', [0, 0, 1]], ['Up-down', 'Down', 'Up', [0, 1, 0]], ['In-out', 'Out', 'In', [1, 0, 0]],
  ['Tilt', 'Foot up', 'Hip up', [1, 0, 0], true], ['Swing', 'Foot out', 'Foot in', [0, 1, 0], true], ['Rotate', 'IR', 'ER', [0, 0, 1], true]];

export class Block {
  /** place(c, q): c = centre of the face, q = directions of the limb; head() = eyes. All in the room frame */
  constructor(calib, place, head, key = 'dlt.block', names = MARK) { // js/match.js gives its own key and names
    this.key = key; this.names = names; this.calib = calib; this.place = place; this.head = head; this.pts = []; this.axis = 0; this.old = true; // old = from an earlier session
    try { this.data = JSON.parse(localStorage.getItem(this.key) || 'null'); } catch (e) { this.data = null; } // { c, q, err }
  }

  label() { return !this.data ? 'none' : this.old ? 'check' : this.data.err > 3 ? 'HIGH' : 'OK'; }
  ask() { return `Touch ${this.pts.length + 1}: ${this.names[this.pts.length]}`; }

  /** put the leg back where it was; not if that is far from here (the headset's zero point has moved) */
  restore() { this.old = true; this.back(); }
  back() { if (this.data && Math.hypot(this.data.c[0], this.data.c[2]) < 2) this.apply(); }
  apply() { this.place(new THREE.Vector3().fromArray(this.data.c), new THREE.Quaternion().fromArray(this.data.q)); }
  save(c, q, err) {
    this.data = { c: c.toArray(), q: q.toArray(), err }; this.old = false; this.apply();
    try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch (e) { /* ignore */ }
  }

  /** half a second of tip positions = one touch. Returns true when another touch is needed */
  touch(state, tips) {
    const cal = this.calib, p = new THREE.Vector3();
    tips.forEach(t => p.add(t)); p.divideScalar(tips.length || 1);
    if (tips.length < 10 || tips.some(t => t.distanceTo(p) > 0.004)) { cal.fail(state, `Moved. Redo touch ${this.pts.length + 1}`); return true; }
    this.pts.push(p); cal.xr.pulse(state, 1, 120);
    if (this.pts.length < this.names.length) { cal.say(this.ask()); return true; }
    return this.solve(state);
  }

  solve(state) {
    const cal = this.calib, [hip, foot, low] = this.pts, z = foot.clone().sub(hip), y = foot.clone().sub(low); // z to the foot, y up
    const long = z.length(), high = y.length(), err = Math.abs(90 - THREE.MathUtils.radToDeg(z.angleTo(y)));
    if (long < 0.05 || high < 0.03) { cal.fail(state, 'Too close. Tap Block to redo'); return false; }
    z.normalize(); y.addScaledVector(z, -y.dot(z)).normalize();
    const x = new THREE.Vector3().crossVectors(y, z), c = hip.clone().add(low).multiplyScalar(0.5); // x into the block
    if (y.y < 0.7 || x.dot(c.clone().sub(this.head())) < 0) { cal.fail(state, 'Wrong order. Tap Block to redo'); return false; }
    this.save(c, new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)), err);
    cal.say(err > 3 ? `HIGH: corner ${err.toFixed(1)}° off. Redo Block` : `Block ${(long * 100).toFixed(1)} x ${(high * 100).toFixed(1)} cm, ${err.toFixed(1)}° off`);
    return false;
  }

  nextAxis() { this.axis = (this.axis + 1) % NUDGE.length; }
  name() { return NUDGE[this.axis][0]; }
  side(s) { return NUDGE[this.axis][s < 0 ? 1 : 2]; }
  /** s = -1 or 1; turns are about the centre of the face */
  nudge(s) {
    if (!this.data) { this.calib.say('Place the bone first'); return; }
    const [, , , a, turn] = NUDGE[this.axis], v = new THREE.Vector3(...a);
    const c = new THREE.Vector3().fromArray(this.data.c), q = new THREE.Quaternion().fromArray(this.data.q);
    if (turn) q.multiply(new THREE.Quaternion().setFromAxisAngle(v, THREE.MathUtils.degToRad(s))).normalize();
    else c.addScaledVector(v.applyQuaternion(q), s * 0.001);
    this.save(c, q, 0);
    this.calib.say(`Leg moved: ${this.side(s)} 1 ${turn ? 'degree' : 'mm'}`);
  }
}
