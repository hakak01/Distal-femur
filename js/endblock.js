// Block placement for the retrograde entry page (MR): 3 touches with the rod tip on the END face of the thermocol block, the face that looks at him when he stands at the foot.
// That face becomes the joint surface at the entry point. Uses the saving, nudges and messages of js/block.js.
import * as THREE from 'three';
import { Block } from './block.js';

const MARK = ['top corner, lateral side', 'top corner, medial side', 'bottom corner, medial side'];

export class EndBlock extends Block {
  constructor(calib, place, head) { super(calib, place, head, 'dlt.endblock', MARK); }

  solve(state) {
    const cal = this.calib, [lat, med, low] = this.pts, x = med.clone().sub(lat), y = med.clone().sub(low); // x to medial, y up
    const wide = x.length(), high = y.length(), err = Math.abs(90 - THREE.MathUtils.radToDeg(x.angleTo(y)));
    if (wide < 0.03 || high < 0.03) { cal.fail(state, 'Too close. Tap Block to redo'); return false; }
    x.normalize(); y.addScaledVector(x, -y.dot(x)).normalize();
    const z = new THREE.Vector3().crossVectors(x, y), c = lat.clone().add(low).multiplyScalar(0.5); // z out of the block, towards him
    if (y.y < 0.7 || z.dot(this.head().sub(c)) < 0) { cal.fail(state, 'Wrong order. Tap Block to redo'); return false; }
    this.save(c, new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)), err);
    cal.say(err > 3 ? `HIGH: corner ${err.toFixed(1)}° off. Redo Block` : `Block ${(wide * 100).toFixed(1)} x ${(high * 100).toFixed(1)} cm, ${err.toFixed(1)}° off`);
    return false;
  }
}
