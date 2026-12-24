// Two white balls near the leg, each on its own white line (from hip-fracture-vr js/handles.js):
// in front of the leg = rotation, on its lateral side = abduction / adduction about the hip.
// Only the leg turns. The C-arm stays where it is in the room, so the picture changes.
import * as THREE from 'three';

const HIP = new THREE.Vector3(0, 19, -420); // mm. The scan has no hip: taken about 420 mm above the joint line. x 0, y 19 = middle of the bone at the nail holes, the rotation axis
const LIM = { rot: [-60, 60], abd: [-20, 30] }; // degrees; + = external rotation, abduction (right leg, lateral = -x)
const D = Math.PI / 180;

export class LegTurn {
  /** make this while the limb is straight and holds only the scan model */
  constructor(limb) {
    const box = new THREE.Box3().setFromObject(limb).applyMatrix4(limb.matrixWorld.clone().invert());
    // room (never turns) > hip (abduction) > axis (rotation) > limb: limb.matrixWorld is then always right
    this.room = new THREE.Group(); this.hip = new THREE.Group(); this.axis = new THREE.Group();
    this.room.position.copy(limb.position); this.room.scale.copy(limb.scale); limb.parent.add(this.room);
    this.hip.position.copy(HIP); this.room.add(this.hip); this.hip.add(this.axis); this.axis.add(limb);
    limb.scale.setScalar(1); limb.position.copy(HIP).negate();
    // ball positions, from the hip: at the foot end of the model, clear of the skin and of the X-ray beam
    const z = box.max.z - 20 - HIP.z, r = Math.max(box.max.y - HIP.y, box.max.x, -box.min.x) + 40;
    const side = new THREE.Vector3(box.min.x - 60, 0, z);
    this.at = {
      rot: a => new THREE.Vector3(-r * Math.sin(a * D), r * Math.cos(a * D), z), // in the hip group: follows abduction
      abd: a => side.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -a * D).add(HIP), // in the room group
    };
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.balls = {}; this.marks = [];
    for (const id in LIM) {
      const [a, b] = LIM[id], pts = Array.from({ length: 33 }, (_, i) => this.at[id](a + (b - a) * i / 32));
      const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 2.2, 6), white);
      const ball = this.balls[id] = new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 }));
      (id === 'rot' ? this.hip : this.room).add(line, ball); this.marks.push(line, ball);
    }
    this.show(false); this.straight();
  }

  show(on) { for (const m of this.marks) m.visible = on; }
  straight() { this.v = { rot: 0, abd: 0 }; this.apply(); }
  apply() {
    this.hip.rotation.y = -this.v.abd * D; this.axis.rotation.z = this.v.rot * D;
    for (const id in LIM) this.balls[id].position.copy(this.at[id](this.v[id]));
    this.room.updateMatrixWorld(true);
  }
  text() {
    const r = Math.round(this.v.rot), a = Math.round(this.v.abd);
    return `Leg: ${Math.abs(r)}° ${r < 0 ? 'IR' : 'ER'}, ${Math.abs(a)}° ${a < 0 ? 'adduction' : 'abduction'}`;
  }

  /** where the hand (world) is on the arc of a ball, degrees */
  angle(id, pos) {
    const p = (id === 'rot' ? this.hip : this.room).worldToLocal(pos.clone());
    return Math.atan2(-p.x, id === 'rot' ? p.y : p.z - HIP.z) / D;
  }

  /** for xr.js; say(text) when the angle shown changes, pulse(state, strength, ms) at the end of a line */
  grabbables(say, pulse) {
    return Object.keys(LIM).map(id => {
      const ball = this.balls[id]; let last = 0, raw = 0, end = false, said = '';
      return {
        id: `leg-${id}`, radius: 0.06, worldPos: out => ball.getWorldPosition(out),
        grab: pose => { last = this.angle(id, pose.pos); raw = this.v[id]; end = false; },
        move: (pose, s) => {
          const a = this.angle(id, pose.pos); let d = a - last; last = a;
          if (d > 180) d -= 360; else if (d < -180) d += 360;
          raw += d;
          const v = THREE.MathUtils.clamp(raw, ...LIM[id]), stop = v !== raw;
          if (stop && !end) pulse(s, 0.8, 60);
          end = stop;
          if (Math.abs(v - this.v[id]) < 0.05) return;
          this.v[id] = v; this.apply();
          if (this.text() !== said) say(said = this.text());
        },
        release: () => {},
        highlight: on => { ball.material.emissive.setHex(on ? 0x5a8aff : 0); ball.scale.setScalar(on ? 1.25 : 1); },
      };
    });
  }
}
