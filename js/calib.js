// Rod-tip pivot calibration: rod tip held in a dent, controller rotated for 5 s,
// least-squares solve for the tip offset (controller frame). The rod is on the right controller. Saved in localStorage.
// Then the axis: the rod slides in a tight straight hole for 5 s; the tip path is the drill direction.
import * as THREE from 'three';

const KEY = 'dlt.rodTip.'; // own name: hip-fracture-vr is on the same site and shares the storage
const SECONDS = 5;

export class RodCalib {
  constructor(xr) {
    this.xr = xr;
    this.armed = false;       // false, 'tip', 'axis' or 'block'
    this.block = null;        // js/block.js, or js/match.js on the sawbone page; set by main.js
    this.tune = false;        // fine-tune by stick: false, 'tip' or 'axis'
    this.cap = null;          // { kind, state, samples: [{q, p}], t }
    this.msg = '';
    this.onChange = null;
    this.markers = new Map(); // grip -> marker mesh
  }

  arm(kind) {
    this.cap = null; this.tune = false;
    for (const c of this.xr.controllers) this.xr.drop(c); // a held C-arm would swallow the trigger
    if (kind !== 'tip' && !this.read()) { this.armed = false; this.say('Set the rod tip first'); return; }
    this.armed = this.armed === kind ? false : kind;
    if (kind === 'block') this.block.pts = [];
    this.say(!this.armed ? 'Cancelled' : kind === 'block' ? this.block.ask() : kind === 'tip' ? 'Tip in dent, trigger, rotate 5 s' : 'Rod in hole, trigger, slide 5 s');
  }

  right() { return this.xr.controllers.find(c => c.source?.handedness === 'right' && !c.source.hand); }

  /** the rod hand is calibrating or tuning: it must not grab the C-arm or the monitor */
  uses(state) { return !!(this.armed || this.cap || this.tune) && state === this.right(); }

  /** fine-tune button: off, tip, axis, off */
  nextTune() {
    const a = this.read();
    this.armed = false; this.cap = null;
    this.tune = !a ? false : !this.tune ? 'tip' : this.tune === 'tip' && a.length === 8 ? 'axis' : false;
    this.say(!a ? 'Set the rod tip first' : this.tune === 'tip' ? 'Right stick moves the yellow ball' : this.tune ? 'Right stick tilts the yellow line' : 'Fine-tune off');
  }

  /** stick (x right, y up, as he sees it) moves the tip, or tilts the line about the tip. Full push: 3 mm or 2 degrees per second */
  nudge(x, y, dt, head) {
    const state = this.right(), a = this.read(), i = this.tune === 'tip' ? 3 : 7; // a[i] = error, null once tuned by hand
    if (!state || !a || Math.hypot(x, y) < 0.2) return;
    const v = new THREE.Vector3(x, y, 0).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion())).applyQuaternion(this.xr.gripPose(state).quat.invert()); // controller frame
    if (i === 3) new THREE.Vector3().fromArray(a).addScaledVector(v, 0.003 * dt).toArray(a);
    else new THREE.Vector3().fromArray(a, 4).addScaledVector(v, -THREE.MathUtils.degToRad(2) * dt).normalize().toArray(a, 4); // the hand end follows the stick
    const first = a[i] !== null; a[i] = null;
    this.store(state, a);
    const m = this.markers.get(state.grip); if (m) this.place(state, m);
    if (first) this.say(this.msg);
  }

  /** either trigger starts it; the right controller is always the one measured */
  start() {
    const state = this.right();
    const kind = this.armed;
    this.armed = false;
    if (!state) { this.say('Right controller not found'); return; }
    this.cap = { kind, state, samples: [], t: 0 };
    this.xr.pulse(state, 0.5, 60);
    this.say(kind === 'block' ? 'Hold still' : kind === 'tip' ? 'Rotating… keep the tip still' : 'Slide slowly in and out');
  }

  say(m) { this.msg = m; if (this.onChange) this.onChange(); }

  hand(state) { return (state.source && state.source.handedness) || 'right'; }

  /** saved [x, y, z (metres, controller frame), error (mm)] or null; the axis step adds [dx, dy, dz, error (degrees)]. Error null = tuned by hand */
  read(hand = 'right') {
    try { return JSON.parse(localStorage.getItem(KEY + hand) || 'null'); } catch (e) { return null; }
  }

  /** saved tip offset (controller frame, metres) or null */
  load(state) { const a = this.read(this.hand(state)); return a ? new THREE.Vector3(a[0], a[1], a[2]) : null; }

  /** saved drill direction (unit, controller frame, towards the tip) or null */
  loadDir(state) { const a = this.read(this.hand(state)); return a?.length === 8 ? new THREE.Vector3(a[4], a[5], a[6]) : null; }

  store(state, a) { try { localStorage.setItem(KEY + this.hand(state), JSON.stringify(a)); } catch (e) { /* ignore */ } }

  /** saves and redraws the marker. A new tip saves 4 numbers only, so the old axis is cleared */
  save(state, a) {
    this.store(state, a);
    const m = this.markers.get(state.grip);
    if (m) { m.removeFromParent(); this.markers.delete(state.grip); }
    this.xr.pulse(state, 1, 200);
  }

  /** saved errors as text for the panel buttons */
  err() { const a = this.read(); return !a ? 'none' : a[3] === null ? 'tuned' : `${a[3].toFixed(1)} mm`; }
  axisErr() { const a = this.read(); return a?.length !== 8 ? 'none' : a[7] === null ? 'tuned' : `${a[7].toFixed(1)}°`; }

  /** rod tip in world space, or null if not calibrated */
  tipWorld(state) {
    const t = this.load(state);
    if (!t) return null;
    state.grip.updateMatrixWorld();
    return t.applyMatrix4(state.grip.matrixWorld);
  }

  update(dt) {
    for (const s of this.xr.controllers) this.showMarker(s);
    this.block.show?.(this.armed === 'block' || this.cap?.kind === 'block'); // the dots of Match
    const c = this.cap;
    if (!c) return;
    const g = c.state.grip;
    if (g.visible) c.samples.push({ q: g.quaternion.clone(), p: g.position.clone() }); // not visible = tracking lost
    c.t += dt;
    if (c.kind === 'block') { // one touch = half a second; stays armed until all are done
      if (c.t < 0.5) return;
      const t = this.load(c.state); this.cap = null;
      if (this.block.touch(c.state, c.samples.map(({ q, p }) => t.clone().applyQuaternion(q).add(p)))) this.armed = 'block';
      if (this.onChange) this.onChange(); // button colour
      return;
    }
    const left = Math.ceil(SECONDS - c.t), m = `${c.kind === 'tip' ? 'Rotating' : 'Sliding'}… ${left} s`;
    if (left > 0 && this.msg !== m) this.say(m);
    if (c.t >= SECONDS) { this.cap = null; if (c.kind === 'tip') this.solve(c.state, c.samples); else this.solveAxis(c.state, c.samples); }
  }

  solve(state, samples) {
    // unknowns x = [t (tip in controller frame), P (pivot in rig frame)]; rows R t - P = -p
    if (samples.length < 30) { this.fail(state, 'Tracking lost. Tap Tip to redo'); return; }
    const M = Array.from({ length: 6 }, () => new Array(7).fill(0));
    const R = new THREE.Matrix3(), m4 = new THREE.Matrix4();
    let maxAng = 0;
    const q0 = samples[0].q;
    for (const { q, p } of samples) {
      maxAng = Math.max(maxAng, q.angleTo(q0));
      R.setFromMatrix4(m4.makeRotationFromQuaternion(q));
      const e = R.elements; // column-major
      const row = k => [e[k], e[k + 3], e[k + 6], k === 0 ? -1 : 0, k === 1 ? -1 : 0, k === 2 ? -1 : 0];
      const b = [-p.x, -p.y, -p.z];
      for (let k = 0; k < 3; k++) {
        const a = row(k);
        for (let i = 0; i < 6; i++) {
          for (let j = 0; j < 6; j++) M[i][j] += a[i] * a[j];
          M[i][6] += a[i] * b[k];
        }
      }
    }
    const x = gauss(M);
    if (maxAng < 0.5 || !x) { this.fail(state, 'Rotate more. Tap Tip to redo'); return; }
    const t = new THREE.Vector3(x[0], x[1], x[2]), P = new THREE.Vector3(x[3], x[4], x[5]);
    let ss = 0;
    for (const { q, p } of samples) ss += t.clone().applyQuaternion(q).add(p).distanceToSquared(P);
    const rms = Math.sqrt(ss / samples.length) * 1000;
    if (!(t.length() <= 0.6)) { this.fail(state, 'Tilt all ways. Tap Tip to redo'); return; } // over 60 cm from the hand = wrong
    this.save(state, [...t.toArray(), rms]);
    this.say(rms > 2 ? `HIGH error ${rms.toFixed(1)} mm. Tap Tip to redo` : `Tip saved: ${(t.length() * 100).toFixed(1)} cm, error ${rms.toFixed(1)} mm`);
  }

  /** the tip path in the hole is a straight line = the rod direction */
  solveAxis(state, samples) {
    const t = this.load(state), fit = fitLine(samples.map(({ q, p }) => t.clone().applyQuaternion(q).add(p)));
    if (!fit || fit.range < 0.02) { this.fail(state, 'Slide 5 cm. Tap Axis to redo'); return; }
    const d = new THREE.Vector3(), qi = new THREE.Quaternion();
    for (const { q } of samples) d.add(fit.dir.clone().applyQuaternion(qi.copy(q).invert()));
    d.normalize();
    if (d.dot(t) < 0) d.negate(); // from the controller towards the tip
    const deg = THREE.MathUtils.radToDeg(Math.atan2(2 * fit.rms, fit.range));
    this.save(state, [...this.read(this.hand(state)).slice(0, 4), ...d.toArray(), deg]);
    this.say(deg > 2 ? `HIGH error ${deg.toFixed(1)}°. Tap Axis to redo` : `Axis saved: slide ${(fit.range * 100).toFixed(1)} cm, error ${deg.toFixed(1)}°`);
  }

  fail(state, m) {
    this.xr.pulse(state, 1, 60);
    setTimeout(() => this.xr.pulse(state, 1, 60), 150);
    this.say(m);
  }

  /** small yellow ball at the calibrated rod tip; thin yellow line, 15 cm, along the calibrated axis */
  showMarker(state) {
    const old = this.markers.get(state.grip);
    if (old && state.source && old.userData.hand !== this.hand(state)) { old.removeFromParent(); this.markers.delete(state.grip); } // the headset swapped the controllers
    if (!state.source || this.markers.has(state.grip)) return;
    if (!this.load(state)) return;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.004, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe08a }));
    if (this.loadDir(state)) ball.add(new THREE.Mesh(new THREE.CylinderGeometry(0.001, 0.001, 0.15, 8), ball.material));
    this.place(state, ball); ball.userData.hand = this.hand(state);
    state.grip.add(ball);
    this.markers.set(state.grip, ball);
  }

  place(state, ball) {
    const line = ball.children[0], d = this.loadDir(state)?.negate(); // from the tip back to the controller
    ball.position.copy(this.load(state));
    if (line && d) { line.position.copy(d).multiplyScalar(0.075); line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); }
  }
}

/** solve a 6x7 augmented system in place; returns x or null */
export function gauss(M) {
  const n = 6;
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-9) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/** best-fit 3D line (principal direction of the covariance); rms = perpendicular RMS (m) */
function fitLine(pts) {
  if (pts.length < 20) return null;
  const c = new THREE.Vector3();
  pts.forEach(p => c.add(p)); c.divideScalar(pts.length);
  const C = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const p of pts) {
    const d = [p.x - c.x, p.y - c.y, p.z - c.z];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i * 3 + j] += d[i] * d[j];
  }
  let v = new THREE.Vector3(1, 1, 1).normalize();
  for (let it = 0; it < 60; it++) {
    const n = new THREE.Vector3(C[0] * v.x + C[1] * v.y + C[2] * v.z, C[3] * v.x + C[4] * v.y + C[5] * v.z, C[6] * v.x + C[7] * v.y + C[8] * v.z);
    if (n.lengthSq() < 1e-20) return null;
    v = n.normalize();
  }
  let ss = 0, lo = 1e9, hi = -1e9;
  for (const p of pts) {
    const d = p.clone().sub(c), s = d.dot(v);
    ss += d.lengthSq() - s * s; lo = Math.min(lo, s); hi = Math.max(hi, s);
  }
  return { dir: v, rms: Math.sqrt(Math.max(0, ss) / pts.length), range: hi - lo };
}
