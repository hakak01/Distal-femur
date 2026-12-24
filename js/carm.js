// Mobile C-arm with real movements. The X-ray image is always computed from where the C-arm is.
//
// Movements (all about the isocentre, which starts at the nail holes):
//   orbit   AP (0°) <-> true lateral of the neck (90°); the C slides in its sleeve and rolls
//           so its back goes under the table: source lateral, intensifier distal between the
//           legs (AO Surgery Reference, axial view)
//   tilt    rotation of the C about the horizontal arm ("angular" / cranio-caudal tilt)
//   wig     wig-wag: swing of the C about the vertical
//   up / head / med   moving the whole C-arm (mm): up-down, towards the head-foot, towards the midline
// Orbit is allowed to 110° here, so a rotated nail can still be brought to a perfect circle.
import * as THREE from 'three';

export const SID = 1.0;    // source-to-image distance (m)
export const SOD = 0.62;   // source-to-isocentre distance (m)
export const DET_R = 0.15; // image intensifier radius (12 inch)
const C_R = 0.72;          // radius of the C
const UP = new THREE.Vector3(0, 1, 0);
const D2R = Math.PI / 180;
const smooth = t => t * t * (3 - 2 * t);

export const LIMITS = {
  orbit: [-15, 110], tilt: [-35, 35], wig: [-35, 35],
  up: [-120, 120], head: [-150, 150], med: [-120, 120],
};
export const PRESETS = {
  AP: { orbit: 0, tilt: 0, wig: 0 },
  LAT: { orbit: 90, tilt: 0, wig: 0 },
};
const clamp = (k, v) => Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], v));

export class CArm {
  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'c-arm';
    const white = new THREE.MeshStandardMaterial({ color: 0xe9edf0, roughness: 0.45 });
    const grey = new THREE.MeshStandardMaterial({ color: 0x59636a, roughness: 0.5 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1c2226, roughness: 0.4 });
    this.handleMat = new THREE.MeshStandardMaterial({ color: 0x3a7bd5, roughness: 0.5 });
    this.handleMatT = this.handleMat.clone(); // tube ring
    this.handleMat2 = new THREE.MeshStandardMaterial({ color: 0x3a7bd5, roughness: 0.5 });

    // the C itself, in a frame where +Y is the beam and +X is the back of the C
    this.c = new THREE.Group();
    const silver = new THREE.MeshStandardMaterial({ color: 0xb4bbc2, roughness: 0.3, metalness: 0.45 });
    const drum = new THREE.MeshStandardMaterial({ color: 0x5b6066, roughness: 0.45, metalness: 0.2 });
    const cable = new THREE.MeshStandardMaterial({ color: 0x4f93c9, roughness: 0.4 });
    // thick rounded silver C with a blue cable along its inner side
    const arc = new THREE.Mesh(new THREE.TorusGeometry(C_R, 0.06, 14, 64, Math.PI), silver);
    arc.rotation.z = -Math.PI / 2;
    arc.scale.z = 1.5;
    const cab = new THREE.Mesh(new THREE.TorusGeometry(C_R - 0.075, 0.009, 6, 56, Math.PI * 0.9), cable);
    cab.rotation.z = -Math.PI / 2 + Math.PI * 0.05;
    cab.position.z = 0.05;
    // X-ray tube: grey drum with a collimator
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.22, 36), silver);
    tube.position.y = -SOD - 0.01;
    const tubeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.05, 36), drum);
    tubeCap.position.y = -SOD - 0.145;
    const coll = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.16), drum);
    coll.position.y = -SOD + 0.12;
    // detector: big dark drum, lighter rim at its lower edge, domed cap
    const ii = new THREE.Mesh(new THREE.CylinderGeometry(DET_R + 0.05, DET_R + 0.05, 0.28, 48), drum);
    ii.position.y = SID - SOD + 0.17;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(DET_R + 0.062, DET_R + 0.062, 0.06, 48), silver);
    rim.position.y = SID - SOD + 0.03;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(DET_R + 0.01, DET_R + 0.05, 0.04, 48), drum);
    cap.position.y = SID - SOD + 0.33;
    const face = new THREE.Mesh(new THREE.CircleGeometry(DET_R + 0.015, 40), dark);
    face.rotation.x = Math.PI / 2;
    face.position.y = SID - SOD - 0.001;
    // handle ring around the detector (grab it to rotate the C)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(DET_R + 0.09, 0.012, 8, 48), this.handleMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = SID - SOD + 0.08;
    // same ring on the X-ray tube: in the lateral position the tube is on the surgeon's side
    const ringT = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.012, 8, 48), this.handleMatT);
    ringT.rotation.x = Math.PI / 2;
    ringT.position.y = -SOD - 0.05;
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.14), silver);
    bracket.position.set(0.06, C_R - 0.05, 0);
    const bracket2 = bracket.clone();
    bracket2.position.set(0.06, -C_R + 0.05, 0);
    // central beam (shown red while the X-ray is on)
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, SID - 0.2, 6),
      new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.55 }));
    beam.position.y = -SOD + 0.15 + (SID - 0.2) / 2 - 0.02;
    this.beam = beam;
    beam.visible = false;
    this.c.add(arc, cab, tube, tubeCap, coll, ii, rim, cap, face, ring, ringT, bracket, bracket2, beam);
    this.c.matrixAutoUpdate = false;
    this.root.add(this.c);
    this.iiHandleLocal = new THREE.Vector3(0, SID - SOD + 0.08, 0);
    this.tubeHandleLocal = new THREE.Vector3(0, -SOD - 0.05, 0);

    // support: sleeve, horizontal arm with a steering handle, column and wheeled base
    this.support = new THREE.Group();
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, 0.26), silver);
    const armLen = 0.5;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(armLen, 0.13, 0.15), silver);
    arm.position.x = 0.09 + armLen / 2;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.36, 12), this.handleMat2);
    bar.position.set(0.32, 0.14, 0);
    bar.rotation.x = Math.PI / 2;
    const post1 = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.08, 0.02), grey);
    post1.position.set(0.32, 0.09, 0.14);
    const post2 = post1.clone(); post2.position.z = -0.14;
    this.column = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1, 0.3), white);
    // cart: dark lower base, tall light body with blue stripe, keypad panel, brake lever
    this.base = new THREE.Group();
    const cartGrey = new THREE.MeshStandardMaterial({ color: 0x8c949b, roughness: 0.5 });
    const lower = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.2, 0.62), cartGrey);
    lower.position.y = -0.04;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.5, 0.52), white);
    body.position.set(0.12, 0.31, 0);
    const front = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.5, 24, 1, false, Math.PI, Math.PI), white);
    front.position.set(-0.19, 0.31, 0);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.025, 0.535), this.handleMat2);
    stripe.position.set(0.12, 0.45, 0);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, 0.24), grey);
    pad.position.set(0.3, 0.58, 0);
    pad.rotation.z = 0.5;
    const keys = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.18),
      new THREE.MeshStandardMaterial({ color: 0xd5d9dc, roughness: 0.6 }));
    keys.rotation.set(-Math.PI / 2, 0, 0); keys.position.y = 0.016;
    pad.add(keys);
    const brass = new THREE.MeshStandardMaterial({ color: 0xb8996a, roughness: 0.4, metalness: 0.3 });
    const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 10), brass);
    brake.position.set(-0.5, -0.04, 0.2); brake.rotation.z = Math.PI / 2;
    const brakeT = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.12), brass);
    brakeT.position.set(-0.56, -0.04, 0.2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x24292d, roughness: 0.7 });
    for (const [wx, wz] of [[-0.38, 0.26], [-0.38, -0.26], [0.38, 0.26], [0.38, -0.26]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 16), wheelMat);
      w.rotation.x = Math.PI / 2; w.position.set(wx, -0.09, wz);
      this.base.add(w);
    }
    this.base.add(lower, body, front, stripe, pad, brake, brakeT);
    this.support.add(sleeve, arm, bar, post1, post2, this.column, this.base);
    this.support.matrixAutoUpdate = false;
    this.armLen = armLen;
    this.barLocal = new THREE.Vector3(0.32, 0.14, 0);
    this.root.add(this.support);

    // laser cross where the central beam meets the patient
    const lmat = new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.9, depthTest: false });
    this.laser = new THREE.Group();
    const l1 = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.0018), lmat);
    const l2 = new THREE.Mesh(new THREE.PlaneGeometry(0.0018, 0.09), lmat);
    this.laser.add(l1, l2);
    this.laser.renderOrder = 5;
    this.laser.visible = false;
    this.root.add(this.laser);
    this.laserOn = true;

    this.state = { orbit: 0, tilt: 0, wig: 0, up: 0, head: 0, med: 0 };
    this.anim = null;
    this.mag = 1; // 1, 1.5 or 2: image intensifier magnification
    this.version = 0; // increases whenever the pose changes
  }

  /** isoBase = world point (m) the beam passes through at the start; right leg, supine, head towards -z. */
  configure(isoBase, side = 'right') {
    this.isoBase = isoBase.clone();
    this.sideSign = side === 'right' ? 1 : -1;
    this.dLat = new THREE.Vector3(-this.sideSign, 0, 0); // lateral
    this.e1 = this.dLat.clone().negate();                // medial: towards the C-arm
    this.nC = new THREE.Vector3().crossVectors(this.e1, UP);
    this.E = new THREE.Matrix4().makeBasis(this.e1, UP, this.nC);
    this.apply();
  }

  // ---------- pose ----------
  iso(out = new THREE.Vector3()) {
    const s = this.state;
    return out.copy(this.isoBase).add(new THREE.Vector3(this.sideSign * s.med, s.up, -s.head).multiplyScalar(0.001));
  }

  /** rotation of the C (world) from the three angles */
  rotation(out = new THREE.Matrix4()) {
    const s = this.state;
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(s.tilt * D2R, s.wig * D2R, -s.orbit * D2R, 'YXZ'));
    return out.copy(this.E).multiply(m).multiply(this.E.clone().transpose());
  }

  /** beam direction d (source -> detector) and back of the C, b */
  axes() {
    const R = this.rotation();
    const d = UP.clone().applyMatrix4(R).normalize();
    const b = this.e1.clone().applyMatrix4(R).normalize();
    return { d, b, R };
  }

  apply() {
    const { d, b } = this.axes();
    const iso = this.iso();
    const z = new THREE.Vector3().crossVectors(b, d);
    this.c.matrix.makeBasis(b, d, z).setPosition(iso);
    this.c.matrixWorldNeedsUpdate = true;
    // support follows the translation and wig-wag; the C slides through the sleeve (orbit)
    // and turns about the arm (tilt), so the sleeve stays where it is
    const Rw = new THREE.Matrix4().makeRotationAxis(UP, this.state.wig * D2R);
    const sx = this.e1.clone().applyMatrix4(Rw), sz = new THREE.Vector3().crossVectors(sx, UP);
    const sleeve = iso.clone().addScaledVector(sx, C_R);
    this.support.matrix.makeBasis(sx, UP, sz).setPosition(sleeve);
    this.support.matrixWorldNeedsUpdate = true;
    const h = sleeve.y;
    this.column.scale.y = h - 0.2;
    this.column.position.set(0.09 + this.armLen + 0.1, -(h - 0.2) / 2, 0);
    this.base.position.set(0.09 + this.armLen + 0.1, -h + 0.14, 0);
    this.version++;
  }

  set(changes) {
    for (const [k, v] of Object.entries(changes)) if (k in this.state) this.state[k] = clamp(k, v);
    this.anim = null;
    this.apply();
  }

  /** Swing to a preset (keeps the translation). Calls done() when in position. */
  moveTo(view, done) {
    const to = { ...this.state, ...PRESETS[view] };
    const dist = Math.max(...['orbit', 'tilt', 'wig'].map(k => Math.abs(to[k] - this.state[k])));
    if (dist < 0.1) { this.anim = null; done && done(); return; }
    this.anim = { from: { ...this.state }, to, t: 0, dur: 0.8 + dist / 90 * 0.9, done };
  }

  /** Move to an exact state (e.g. after "Centre on wire"). */
  moveToState(target, done) {
    this.anim = { from: { ...this.state }, to: { ...this.state, ...target }, t: 0, dur: 0.9, done };
  }

  update(dt) {
    if (!this.anim) return;
    const a = this.anim;
    a.t = Math.min(1, a.t + dt / a.dur);
    const k = smooth(a.t);
    for (const key of Object.keys(this.state)) this.state[key] = a.from[key] + (a.to[key] - a.from[key]) * k;
    this.apply();
    if (a.t >= 1) { this.anim = null; a.done && a.done(); }
  }

  /** Which monitor screen an image from the current position goes to. */
  screen() { return this.state.orbit < 45 ? 'AP' : 'LAT'; }

  /** Short name for the image overlay. */
  viewName() {
    const s = this.state, near = (a, b) => Math.abs(a - b) < 2.5;
    const straight = near(s.tilt, 0) && near(s.wig, 0);
    if (straight && near(s.orbit, 0)) return 'AP';
    if (straight && near(s.orbit, 90)) return 'LAT';
    return this.screen() === 'AP' ? 'AP*' : 'LAT*';
  }

  angleText() {
    const s = this.state;
    return `ORB ${s.orbit.toFixed(0)}°  TILT ${s.tilt.toFixed(0)}°  WIG ${s.wig.toFixed(0)}°`;
  }

  /** World-space projection geometry for the current position (used by the DRR). */
  projection() {
    const { d, b } = this.axes();
    const iso = this.iso();
    const src = iso.clone().addScaledVector(d, -SOD);
    const det = iso.clone().addScaledVector(d, SID - SOD);
    // the picture is fixed to the detector, as on a real C-arm, so it changes smoothly at every angle:
    // AP = hip up, patient's left on the right; orbiting to the lateral keeps hip up, front of the thigh on the left
    const u = b.clone(), v = new THREE.Vector3().crossVectors(d, b);
    const screen = this.screen(); // only names the view; it does not change the picture
    return { src, det, u, v, radius: DET_R / this.mag, screen };
  }

  // ---------- hands-on control (VR) ----------
  /** grab the ring on the image intensifier ('ring') or on the X-ray tube ('tube'): the C turns about the isocentre to follow the hand */
  grabRing(handPos, mode = 'ring') {
    const iso = this.iso();
    this.grab = { mode, iso, offset: handPos.clone().sub(this.ringWorld(undefined, mode)) };
    this.anim = null;
  }

  /** grab the steering bar on the arm: the whole C-arm moves with the hand */
  grabBar(handPos) {
    this.grab = { mode: 'bar', h0: handPos.clone(), s0: { ...this.state } };
    this.anim = null;
  }

  dragTo(handPos) {
    const g = this.grab;
    if (!g) return;
    if (g.mode === 'bar') {
      const d = handPos.clone().sub(g.h0).multiplyScalar(1000);
      this.set({ up: g.s0.up + d.y, head: g.s0.head - d.z, med: g.s0.med + this.sideSign * d.x });
      return;
    }
    const v = handPos.clone().sub(g.offset).sub(g.iso);
    if (v.lengthSq() < 1e-6) return;
    v.normalize().multiplyScalar(g.mode === 'tube' ? -1 : 1).applyMatrix4(this.E.clone().transpose()); // wanted beam direction
    // beam = Ry(wig) Rx(tilt) (sin orbit, cos orbit, 0). Two clean movements, the third angle stays:
    const { orbit, tilt, wig } = this.state, t = tilt * D2R, w = wig * D2R;
    if (orbit < 45) { // near AP: roll and tilt
      const x = v.x * Math.cos(w) - v.z * Math.sin(w), z = v.x * Math.sin(w) + v.z * Math.cos(w);
      this.set({ orbit: Math.asin(Math.min(1, Math.max(-1, x))) / D2R, tilt: Math.atan2(z, v.y) / D2R });
    } else { // near lateral: hand up/down = roll (orbit), hand to hip/foot = swing in the coronal plane (wig-wag)
      const o = Math.acos(Math.min(1, Math.max(-1, v.y / Math.cos(t))));
      this.set({ orbit: o / D2R, wig: (Math.atan2(-v.z, v.x) - Math.atan2(-Math.cos(o) * Math.sin(t), Math.sin(o))) / D2R });
    }
  }

  release() { this.grab = null; }

  ringWorld(out = new THREE.Vector3(), mode = 'ring') { return out.copy(mode === 'tube' ? this.tubeHandleLocal : this.iiHandleLocal).applyMatrix4(this.c.matrix); }
  barWorld(out = new THREE.Vector3()) { return out.copy(this.barLocal).applyMatrix4(this.support.matrix); }

  highlight(which, on) {
    ({ ring: this.handleMat, tube: this.handleMatT }[which] || this.handleMat2).emissive.setHex(on ? 0x335533 : 0x000000);
  }

  /** place the laser cross on whatever the central beam hits first */
  updateLaser(targets) {
    if (!this.laserOn) { this.laser.visible = false; return; }
    const { d } = this.axes();
    const det = this.iso().addScaledVector(d, SID - SOD);
    const ray = new THREE.Raycaster(det, d.clone().negate(), 0, SID);
    const hit = ray.intersectObjects(targets, false)[0];
    this.laser.visible = !!hit;
    if (!hit) return;
    this.laser.position.copy(hit.point).addScaledVector(d, 0.002);
    this.laser.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.clone().negate());
  }
}
