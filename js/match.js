// Match (MR, sawbone page, used instead of Block): the twin floats up with 5 dots; he touches the same spots on the real bone with the rod tip.
// Dots 1-4 place the twin on the real bone (best rigid fit; the rig moves, never the limb). Dot 5, on the lateral shaft 13 mm above the upper nail hole, is not in the fit: it tests it.
import * as THREE from 'three';
import { Block, FACE } from './block.js';

/** the owner's 5 pencil dots on the real sawbone, placed on the scan from his 3 photos (25 Dec 2026, about 1 mm): limb frame, mm, for SCALE 1 */
const MARKS = [['lateral epicondyle', -37.5, 1.8, -26], ['medial side', 37.6, 10.4, -20.2], ['front of lateral condyle', -21.1, 35.7, -32.4],
  ['front of shaft', -13.8, 36.8, -116.5], ['lateral side of shaft', -29, 21.8, -98]];

export class Match extends Block {
  /** view(on): main.js lifts the twin clear of the real bone and hides the C-arm while he touches */
  constructor(calib, place, head, limb, scale, view) {
    super(calib, place, head, 'dlt.match', MARKS.map(m => m[0]));
    this.view = view; this.on = false;
    this.marks = MARKS.map(([, ...p]) => new THREE.Vector3(...p).multiplyScalar(scale));
    this.dots = this.marks.map(p => { const d = new THREE.Mesh(new THREE.SphereGeometry(2.5, 20, 14), new THREE.MeshBasicMaterial()); d.position.copy(p); d.visible = false; limb.add(d); return d; });
  }

  /** every frame: the next dot is red and bigger. At the end, or when stopped, the twin goes to the last saved place */
  show(on) {
    this.dots.forEach((d, i) => { const next = i === this.pts.length; d.visible = on; d.scale.setScalar(next ? 1.8 : 1); d.material.color.setHex(next ? 0xff2a1a : 0xffffff); });
    if (on === this.on) return;
    this.on = on; this.view(on);
    if (!on) this.back();
  }

  solve(state) {
    const { marks, pts } = this, mid = a => a.slice(0, 4).reduce((s, v) => s.add(v), new THREE.Vector3()).divideScalar(4), m0 = mid(marks), p0 = mid(pts);
    const axes = ([lat, med, , shaft]) => { // x medial, y front, z foot, from the dots alone
      const x = med.clone().sub(lat).normalize(), y = lat.clone().add(med).multiplyScalar(0.5).sub(shaft).cross(x).normalize();
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
    };
    const q = axes(pts).multiply(axes(marks).invert()); // first guess; then small turns until the 4 dots lie closest to the 4 touches
    for (let n = 0; n < 200; n++) {
      const w = new THREE.Vector3(); let sum = 0;
      for (let i = 0; i < 4; i++) { const a = marks[i].clone().sub(m0).applyQuaternion(q), b = pts[i].clone().sub(p0); sum += a.dot(b); w.add(a.cross(b)); }
      const turn = w.length() / Math.abs(sum);
      q.premultiply(new THREE.Quaternion().setFromAxisAngle(w.normalize(), turn)).normalize();
    }
    const at = p => p.clone().sub(m0).applyQuaternion(q).multiplyScalar(0.001).add(p0), off = marks.map((p, i) => at(p).distanceTo(pts[i]) * 1000);
    const fit = Math.hypot(...off.slice(0, 4)) / 2, test = off[4]; // fit = root mean square of the 4 dots
    if (!(fit < 10)) this.calib.fail(state, `Dots ${fit.toFixed(0)} mm off. Tap Match to redo`);
    else if (new THREE.Vector3(0, 1, 0).applyQuaternion(q).y < 0.7) this.calib.fail(state, 'Turn the front of the bone up, redo');
    else { this.save(at(new THREE.Vector3(...FACE)), q, Math.max(fit, test)); this.calib.say(`Dots ${fit.toFixed(1)} mm, at the holes ${test.toFixed(1)} mm`); }
    return false;
  }
}
