// Phone / laptop test page. The headset mode (Phase 3) will reuse everything here through `app`.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadAssets, makeHU } from './assets.js';
import { CArm } from './carm.js';
import { DRR } from './drr.js';
import { fitCT } from './ctfit.js';
import { buildNail, holeView, circleHint, V } from './nail.js';
import { DrillTask } from './drill.js';
import { LegTurn } from './leg.js';
import * as result from './result.js';

const $ = id => document.getElementById(id);
const TABLE = 0.92;
const app = window.app = { shots: 0, seconds: 0, live: false, hints: true, t0: 0, aim: { z: -65, y: 18, prox: 0, ant: 0 } };

const SAW = new URLSearchParams(location.search).get('bone') === 'sawbone'; // the start page picks the bone; sawbone/ is made by tools/build_sawbone.py
const { meta, nailCfg, gltf, volume } = await loadAssets(SAW ? './sawbone/' : undefined).catch(e => { $('status').textContent = e.message; throw e; });
const hu = makeHU(volume, meta.volume);
let leg3d = null; if (SAW) { let m; gltf.scene.traverse(o => { if (o.isMesh) m = o; }); leg3d = fitCT(await loadAssets(), m); gltf.scene.add(leg3d.skin); } // X-ray and skin: the real CT leg in the shape of the sawbone

// ---------- scene (metres; the limb group holds the mm patient frame) ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); // alpha: the real room shows through in MR
renderer.xr.enabled = true;
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
$('view3d').append(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1b262d);
scene.add(new THREE.HemisphereLight(0xffffff, 0x44505a, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(-1, 2, 1); scene.add(sun);
const cam = new THREE.PerspectiveCamera(45, 1, 0.01, 20);
const rig = new THREE.Group(); rig.add(cam); scene.add(rig); // moves the user in MR
const limb = new THREE.Group(); limb.scale.setScalar(0.001); limb.position.set(0, TABLE + 0.1, 0); scene.add(limb);
limb.add(gltf.scene); limb.updateMatrixWorld(true);
const leg = app.leg = new LegTurn(limb); // turns the limb by hand in MR
const boneMat = new THREE.MeshStandardMaterial({ color: 0xead9b8, roughness: 0.6, transparent: true, opacity: 0.55 });
const skinMat = new THREE.MeshStandardMaterial({ color: 0xd4a088, transparent: true, opacity: 0.18, depthWrite: false });
gltf.scene.traverse(o => { if (o.isMesh) { o.geometry.computeVertexNormals(); o.material = o.name === 'skin' ? skinMat : boneMat; if (o.name === 'skin') o.renderOrder = 2; } });
const SKIN = { off: 0, faint: 0.18, solid: 1 };
function setSkin(k) {
  app.skin = k; skinMat.visible = k !== 'off'; skinMat.opacity = SKIN[k];
  skinMat.transparent = k !== 'solid'; skinMat.depthWrite = k === 'solid'; skinMat.side = k === 'solid' ? THREE.DoubleSide : THREE.FrontSide;
  skinMat.needsUpdate = true; $('skin').textContent = `Skin: ${k}`;
}
$('skin').onclick = () => setSkin({ off: 'faint', faint: 'solid', solid: 'off' }[app.skin]);
setSkin('faint');
if (SAW) { $('title').textContent = 'Distal Locking Trainer: Sawbone'; $('source').textContent = `Bone: Kiri scan of your sawbone. X-ray and skin: reshaped to your bone from ${$('source').textContent}`; }
const toMM = v => v.clone().applyMatrix4(limb.matrixWorld.clone().invert());
const steel = new THREE.MeshStandardMaterial({ color: 0xaab4bc, roughness: 0.3, metalness: 0.7 });
const metalGroup = new THREE.Group(), nailGroup = new THREE.Group(); limb.add(metalGroup, nailGroup);
const rod = (a, b, r, mat = steel) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 20), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); return m;
};
const controls = new OrbitControls(cam, renderer.domElement);
controls.target.set(0, TABLE + 0.115, -0.07); cam.position.set(-0.36, TABLE + 0.32, 0.16); controls.update();

// ---------- C-arm + X-ray ----------
const carm = app.carm = new CArm(); scene.add(carm.root);
carm.configure(new THREE.Vector3(0, 19, -75).applyMatrix4(limb.matrixWorld));
carm.support.visible = false; carm.c.visible = false; // hidden on the phone page: they block the 3D view
const drr = app.drr = new DRR(renderer, leg3d?.volume ?? volume, leg3d?.meta ?? meta);
drr.sideLetter = 'R';

/** source position in mm for the current C-arm pose */
const srcMM = () => toMM(carm.projection().src).toArray();
app.bestHole = () => app.nail.holes.map((_, i) => ({ i, ...holeView(app.nail, i, srcMM()) })).sort((a, b) => b.roundness - a.roundness)[0];

app.shoot = () => {
  if (drr.busy) return;
  const p = carm.projection(), turn = limb.getWorldQuaternion(new THREE.Quaternion()).invert(); // the C-arm stays in the room, the leg may be turned
  const dir = v => v.clone().applyQuaternion(turn).multiplyScalar(p.radius * 1000);
  app.shots += app.live ? 0 : 1; app.seconds += app.live ? 0.2 : 0.5;
  app.lastView = app.nail.holes.map((_, i) => holeView(app.nail, i, toMM(p.src).toArray()));
  if (carm.screen() === 'LAT') app.latView = app.lastView; // for the result card
  drr.shoot(p.screen, { src: toMM(p.src), det: toMM(p.det), U: dir(p.u), V: dir(p.v) },
    { cyl: allMetal().map(c => ({ ...c, a: new THREE.Vector3(...c.a), b: new THREE.Vector3(...c.b) })), box: [] },
    { label: carm.viewName(), angles: carm.angleText(), count: app.shots, seconds: app.seconds });
};
const xrayTex = new THREE.CanvasTexture($('xray')); xrayTex.colorSpace = THREE.SRGBColorSpace; xrayTex.anisotropy = 4; // headset monitor
drr.onImage = view => { app.view = view; $('xray').getContext('2d').drawImage(drr.canvases[view], 0, 0); xrayTex.needsUpdate = true; status(); };

// ---------- case ----------
app.newCase = (rot = (Math.random() * 2 - 1) * nailCfg.maxRotationDeg) => {
  leg.straight(); if (app.xr?.calib) app.xr.calib.msg = ''; // no old leg angle on the panel
  app.nail = buildNail(nailCfg, meta.canalCentreline, rot);
  app.task = new DrillTask(app.nail, hu); app.err = ''; app.card = ''; app.latView = null; app.round = app.nail.holes.map(() => null);
  app.shots = 0; app.seconds = 0; app.t0 = performance.now(); app.msg = 'New case. The nail has a hidden twist.\nFind the perfect circle, then drill.';
  drr.setNail(app.nail);
  nailGroup.clear();
  app.nail.pts.slice(1).forEach((q, i) => nailGroup.add(rod(app.nail.pts[i], q, app.nail.r)));
  const dark = new THREE.MeshBasicMaterial({ color: 0x111111 });
  for (const h of app.nail.holes) nailGroup.add(rod(V.add(h, app.nail.axis, -app.nail.r - 0.15), V.add(h, app.nail.axis, app.nail.r + 0.15), app.nail.rh, dark));
  aimFromSliders(); app.shoot(); status();
};

function aimFromSliders() {
  const a = app.aim, r = Math.PI / 180;
  const d = V.norm([1, Math.tan(a.ant * r), -Math.tan(a.prox * r)]);
  app.task.aim(V.add([0, a.y, a.z], d, -75), d); app.task.toBone(); drawMetal();
}
/** screws only; when the drill points at bone, task.metal() has the drill last */
const screwMetal = () => { const m = app.task.metal(); return app.task.line ? m.slice(0, -1) : m; };
const drillEnd = () => { const t = app.task; return t.line ? t.metal().at(-1).b : t.tip; }; // null = no drill
/** for the X-ray: screws, then the drill = shaft + 4 thin steps that make the sharp point (drr.js takes 10 cylinders, 2 screws use 4) */
function allMetal() {
  const m = screwMetal(), e = drillEnd(), d = app.task.dir, R = app.nail.cfg.drillMm / 2, mu = 0.25;
  if (!e) return m;
  const across = (x, z) => new THREE.Vector3(x, 0, z).applyQuaternion(drillMesh.quaternion); // same spiral position as the 3D drill
  m.push({ a: V.add(e, d, -140), b: V.add(e, d, -R), r: R, mu, flute: { x: across(1, 0), z: across(0, 1), tip: R } });
  for (let i = 3; i >= 0; i--) m.push({ a: V.add(e, d, -R * (i + 1) / 4), b: V.add(e, d, -R * i / 4), r: R * (i + 0.5) / 4, mu });
  return m;
}
/** twist drill, 140 mm, point at +y: 90 degree point, two spiral grooves over the last 60 mm. Looks only: tip and diameter are the scored ones */
function drillBit(R) {
  const g = new THREE.CylinderGeometry(R, R, 140, 32, 280), p = g.attributes.position, col = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), up = 70 - y; // up = mm above the tip
    const groove = Math.max(0, Math.cos(2 * (Math.atan2(z, x) - 2 * Math.PI * y / 22))) ** 0.7 * THREE.MathUtils.clamp((60 - up) / 6, 0, 1);
    const k = Math.min(1 - 0.55 * groove, up / R), c = 1 - 0.75 * groove;
    p.setXYZ(i, x * k, y, z * k); col.push(c, c, c);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  const mat = steel.clone(); mat.vertexColors = true;
  return new THREE.Mesh(g, mat);
}
const drillMesh = drillBit(nailCfg.drillMm / 2); limb.add(drillMesh);
function placeDrill(tip, dir) {
  drillMesh.position.fromArray(V.add(tip, dir, -70)); // middle of the 140 mm drill
  drillMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir));
}
function drawMetal() {
  for (const m of metalGroup.children) m.geometry.dispose();
  metalGroup.clear(); for (const c of screwMetal()) metalGroup.add(rod(c.a, c.b, c.r));
  const e = drillEnd(); drillMesh.visible = !!e; if (e) placeDrill(e, app.task.dir);
}

function status() {
  const v = app.hints && app.view === 'LAT' ? app.lastView.map((h, i) => `Hole ${i + 1}: ${h.roundness.toFixed(0)}% round. ${circleHint(h)}`).join('\n') : '';
  const s = app.task.screws.map(x => `Screw ${x.hole + 1}: ${x.length} mm, ${x.score.text} ${trueError(x.score)}.`).join('\n');
  $('status').textContent = [app.msg, v, s, `Shots ${app.shots}, drill attempts ${app.task.attempts}, time ${Math.round((performance.now() - app.t0) / 1000)} s`].filter(Boolean).join('\n');
  if (app.panel && renderer.xr.isPresenting) app.panel.draw();
}
/** one short hint line for the headset panel */
function shortHint(i) {
  const h = app.hints && app.view === 'LAT' && app.lastView[i];
  if (!h) return '';
  const a = Math.abs(h.alongDeg), b = Math.abs(h.aroundDeg);
  return `Hole ${i + 1}: ${h.roundness.toFixed(0)}% round, ${h.roundness >= 95 ? 'perfect circle' : a >= b ? `wig-wag ${a.toFixed(0)}°` : `orbit ${b.toFixed(0)}°`}`;
}

// ---------- controls ----------
function slider(box, name, min, max, step, val, unit, fn) {
  const l = document.createElement('label'); l.className = 's';
  l.innerHTML = `<span>${name}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${val}"><output></output>`;
  const i = l.querySelector('input'), o = l.querySelector('output');
  const show = () => { o.textContent = `${i.value}${unit}`; };
  i.oninput = () => { show(); fn(+i.value); }; show(); $(box).append(l);
  return { set: x => { i.value = x; show(); } };
}
const cs = {};
for (const [k, name, a, b, u] of [['orbit', 'Orbit', -15, 110, '°'], ['wig', 'Wig-wag', -35, 35, '°'], ['tilt', 'Tilt', -35, 35, '°'], ['head', 'To hip / foot', -100, 100, ''], ['up', 'Up / down', -80, 80, '']])
  cs[k] = slider('carm', name, a, b, 1, 0, u, x => carm.set({ [k]: x }));
const preset = o => { carm.set({ orbit: o, wig: 0, tilt: 0 }); for (const k of ['orbit', 'wig', 'tilt']) cs[k].set(carm.state[k]); app.shoot(); };
const ds = (k, name, a, b, st, u) => slider('drill', name, a, b, st, app.aim[k], u, x => { app.aim[k] = x; if (app.task.locked) { app.msg = 'Drill is locked in bone. Pull out first.'; status(); } else aimFromSliders(); });
ds('z', 'Along the leg', -110, -40, 0.5, ''); ds('y', 'Front / back', 0, 40, 0.5, ''); ds('prox', 'Aim to hip / foot', -25, 25, 0.5, '°'); ds('ant', 'Aim up / down', -25, 25, 0.5, '°');

$('shoot').onclick = () => app.shoot();
$('live').onclick = e => { app.live = !app.live; e.target.setAttribute('aria-pressed', app.live); };
$('ap').onclick = () => preset(0); $('lat').onclick = () => preset(90);
$('mag').onclick = e => { carm.mag = { 1: 1.5, 1.5: 2, 2: 1 }[carm.mag]; e.target.textContent = `Zoom ${carm.mag}×`; app.shoot(); };
$('inv').onclick = e => { drr.invert = !drr.invert; e.target.setAttribute('aria-pressed', drr.invert); drr.reprocess(); if (app.view) drr.onImage(app.view); };
$('hints').onclick = e => { app.hints = !app.hints; e.target.setAttribute('aria-pressed', app.hints); status(); };
$('new').onclick = () => app.newCase();
let drilling = false;
$('hold').onpointerdown = () => { drilling = true; }; for (const e of ['pointerup', 'pointercancel', 'blur']) addEventListener(e, () => { drilling = false; });
$('back').onclick = () => { app.task.advance(-999); aimFromSliders(); app.msg = 'Drill pulled out.'; status(); };
$('screw').onclick = () => { const s = app.task.placeScrew(); app.msg = s ? `Locking screw placed, ${s.length} mm.` : 'Drill through a nail hole and both cortices first.'; if (s) finish(); drawMetal(); app.shoot(); status(); }; // the drill comes back when a drill slider moves
/** a screw in every hole: show the result card and save it, once per case */
function finish() {
  if (app.card || !result.finished(app.nail, app.task.screws)) return;
  const r = result.record({ bone: SAW ? 'Sawbone' : 'CT', mr: renderer.xr.isPresenting, shots: app.shots, seconds: app.seconds, tries: app.task.attempts, time: (performance.now() - app.t0) / 1000, screws: app.task.screws, round: app.round });
  result.draw($('cases'), result.save(r)); app.msg = result.card(r); [app.card, app.err] = result.shortCard(r);
}
result.draw($('cases'));
/** true error of a finished hole, also when assistMm forgave it: furthest distance from the hole's centre line inside the nail, and angle */
const trueError = d => Number.isFinite(d.off) ? `Error ${d.off.toFixed(1)} mm, ${d.angleDeg.toFixed(1)}°` : 'Error: not aimed at the nail';
app.drillBy = mm => {
  const r = app.task.advance(mm); drawMetal();
  if (r.event === 'locked') { app.msg = 'Drill locked in bone.'; app.err = ''; const h = app.task.line.score.hole; app.round[h] = app.latView?.[h].roundness ?? null; }
  if (r.event === 'metal' || r.event === 'far-cortex') app.msg = `${app.task.done.text} ${app.err = trueError(app.task.done)}.${r.event === 'far-cortex' ? ` Screw length ${app.task.screwLength} mm.` : ''}`;
  if (r.event) status();
  return r;
};

// ---------- headset (MR) ----------
async function setupMR() {
  const say = m => { app.msg = m; status(); };
  $('mr').onclick = () => say('MR is still loading. Tap again in a few seconds.');
  try {
    const { XRSystem, arSupported } = await import('./xr.js');
    const { Panel } = await import('./panel.js');
    const { RodCalib } = await import('./calib.js');
    const { Block, FACE } = await import('./block.js'), { Match } = await import('./match.js');
    const hand = new (await import('./steady.js')).Steady();
    const sounds = new (await import('./audio.js')).Sounds();
    if (!await arSupported()) { $('mr').onclick = () => say('MR is not available here. Open this page in the Quest browser.'); return; }
    // X-ray monitor with its button strip; grip on either one moves both
    const monitor = app.monitor = new THREE.Group(); monitor.visible = false; scene.add(monitor);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), new THREE.MeshBasicMaterial({ map: xrayTex, toneMapped: false }));
    const btn = (n, label, onPress, more) => ({ type: 'button', x: 10 + (n % 3) * 130, y: 76 + Math.floor(n / 3) * 76, w: 120, h: 66, size: 22, label, onPress, ...more });
    const tap = id => () => $(id).click(); // same action as the page button
    const cal = () => app.xr?.calib; // rod calibration (made below, after the panel)
    const blk = () => cal()?.block;
    const panel = app.panel = new Panel({ width: 0.4, height: 0.516, items: [
      ...[0, 1].map(i => ({ type: 'label', x: 14, y: 10 + i * 30, w: 372, h: 28, size: 21, label: () => shortHint(i) })),
      btn(0, 'X-ray', tap('shoot'), { color: '#2f6fb3' }), btn(1, 'Live', tap('live'), { active: () => app.live }), btn(2, () => $('mag').textContent, tap('mag')),
      btn(3, 'AP', tap('ap')), btn(4, 'Lateral', tap('lat')), btn(5, 'Hints', tap('hints'), { active: () => app.hints }),
      btn(6, () => $('skin').textContent, tap('skin')), btn(7, 'New case', tap('new')), btn(8, 'Exit MR', () => xr.exit(), { color: '#7a2f2f' }),
      btn(9, () => `Tip: ${cal()?.err() ?? ''}`, () => cal().arm('tip'), { size: 19, active: () => (cal()?.armed || cal()?.cap?.kind) === 'tip' }),
      btn(10, () => `Axis: ${cal()?.axisErr() ?? ''}`, () => cal().arm('axis'), { size: 19, active: () => (cal()?.armed || cal()?.cap?.kind) === 'axis' }),
      btn(11, () => `Tune: ${cal()?.tune || 'off'}`, () => cal().nextTune(), { size: 19, active: () => cal()?.tune }),
      btn(12, () => `${SAW ? 'Match' : 'Block'}: ${blk()?.label() ?? ''}`, () => cal().arm('block'), { size: 17, active: () => (cal()?.armed || cal()?.cap?.kind) === 'block' }),
      btn(13, () => `Fit: ${blk()?.name() ?? ''}`, () => blk().nextAxis(), { size: 17 }),
      btn(14, () => blk()?.side(-1) ?? '', () => blk().nudge(-1), { size: 14, w: 57 }), btn(14, () => blk()?.side(1) ?? '', () => blk().nudge(1), { size: 14, x: 333, w: 57 }),
      { type: 'label', x: 14, y: 452, w: 372, h: 28, size: 21, label: () => app.bend ? 'Drill bending. Straighten the rod' : cal()?.msg ?? '', get color() { return app.bend ? '#ff6b5e' : null; } },
      { type: 'label', x: 14, y: 482, w: 372, h: 28, size: 21, label: () => app.touch || app.err, get color() { return app.touch?.startsWith('ON') ? '#5fe08a' : null; } }] });
    panel.mesh.position.y = -0.468; panel.mesh.visible = false;
    screen.userData.moveRoot = panel.mesh.userData.moveRoot = monitor; monitor.add(screen, panel.mesh);
    const frame = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), new THREE.MeshBasicMaterial({ color: 0x2ecc71, toneMapped: false })); // green edge round the X-ray = tip on bone
    frame.position.z = -0.003; frame.visible = false; monitor.add(frame);
    // C-arm handles: ring (detector) and tube = orbit and wig-wag, bar = slide the whole C-arm. The last hand to grab is the one in control
    const handle = (mode, radius, worldPos, grab) => ({
      id: `carm-${mode}`, radius, worldPos, grab: pose => grab(pose.pos),
      move: pose => { if (carm.grab?.mode === mode) carm.dragTo(pose.pos); },
      release: () => { if (carm.grab?.mode === mode) carm.release(); },
      highlight: on => carm.highlight(mode, on),
    });
    const handles = [handle('ring', 0.26, out => carm.ringWorld(out), p => carm.grabRing(p)),
      handle('tube', 0.24, out => carm.ringWorld(out, 'tube'), p => carm.grabRing(p, 'tube')), handle('bar', 0.16, out => carm.barWorld(out), p => carm.grabBar(p))];
    const xr = app.xr = new XRSystem(renderer, rig, cam, () => [panel], () => xr.calib.block.on ? [] : app.task.depth > 0 ? handles : [...handles, ...balls], () => [screen]); // drill in the bone: the leg cannot be turned
    xr.calib = new RodCalib(xr); xr.calib.onChange = status;
    const balls = leg.grabbables(t => { app.msg = xr.calib.msg = t; status(); }, (s, a, ms) => xr.pulse(s, a, ms));
    // FACE = centre of the block face. The rig (he and the real room) moves, not the limb; a leg turned by the white balls goes back to straight, on the block
    const moveRig = move => { leg.straight(); rig.attach(monitor); move(); rig.updateMatrixWorld(true); scene.attach(monitor); }; // the monitor stays where it is in the room
    const place = (c, q) => moveRig(() => {
      rig.quaternion.copy(q).invert();
      rig.position.set(...FACE).applyMatrix4(limb.matrixWorld).sub(c.applyQuaternion(rig.quaternion));
    }), head = () => rig.worldToLocal(cam.getWorldPosition(new THREE.Vector3()));
    xr.calib.block = !SAW ? new Block(xr.calib, place, head) : new Match(xr.calib, place, head, limb, meta.scale, on => {
      carm.root.visible = !on; leg.show(!on);
      moveRig(() => { xr.goHome(); if (on) rig.position.y -= 0.35; }); // the twin floats 35 cm higher, clear of the real bone
    });
    // left stick = fine C-arm control, full push 10 degrees per second. One movement at a time.
    // Up lifts the detector; right swings it to the foot (his right when he stands lateral to the leg)
    app.stick = dt => {
      const axes = hand => { const s = xr.controllers.find(c => c.source?.handedness === hand), a = s?.source.gamepad?.axes; return a?.length >= 4 && !s.moving ? a : null; };
      const tune = xr.calib.tune && axes('right'), ax = axes('left');
      if (tune) xr.calib.nudge(tune[2], -tune[3], dt, cam); // right stick = fine-tune the rod in the same hand
      if (!ax || carm.grab) return;
      const k = Math.abs(ax[2]) > Math.abs(ax[3]) ? 'wig' : 'orbit', v = k === 'wig' ? -ax[2] : ax[3];
      if (Math.abs(v) > 0.2) carm.set({ [k]: carm.state[k] + v * 10 * dt });
    };
    // Right trigger = drill motor (a press that starts on a panel button does not count). Right A = screw, B = pull out; left X = X-ray, Y = Lateral
    let motor = false, target = 0, load = 0, wait = 0; const was = {}; // target = load now, load = smoothed, wait = s until the next buzz
    const drillHand = s => s === xr.calib.right() && !!xr.calib.loadDir(s);
    xr.keep = (s, by) => drillHand(s) && (by === 'select' || motor || app.task.depth > 0 || hand.held || /tube|leg/.test(s.near?.id)); // then this hand cannot grab the C-arm, the leg or the monitor
    const tell = m => { app.msg = xr.calib.msg = m; status(); };
    app.buttons = () => {
      const pressed = (hand, i) => { // true once per press
        const s = xr.controllers.find(c => c.source?.handedness === hand && !c.source.hand), on = !!s?.source.gamepad?.buttons[i]?.pressed, k = hand + i, first = on && !was[k];
        was[k] = on; return first;
      };
      const s = xr.calib.right(), start = pressed('right', 0), screw = pressed('right', 4), out = pressed('right', 5), shot = pressed('left', 4), lat = pressed('left', 5);
      if (shot) $('shoot').click();
      if (lat && !carm.grab) $('lat').click();
      if (!s || !was.right0 || xr.calib.uses(s) || s.held || s.moving) motor = false;
      else if (start && !s.hit && drillHand(s)) motor = true;
      if (!s || !drillHand(s) || xr.calib.uses(s)) return;
      if (out) { motor = false; app.task.advance(-999); drawMetal(); tell('Drill pulled out'); } // press the trigger again for a new hole
      else if (screw) { motor = false; const n = app.task.screws.length; $('screw').click(); const x = app.task.screws[n]; tell(x ? app.card || `Screw ${x.hole + 1} placed, ${x.length} mm` : 'Drill through both cortices first'); }
    };
    // the virtual drill follows the calibrated rod, without the hand shake; on bone its tip sticks to the cortex and only the angle follows; right grip held = it slides (js/steady.js).
    // Once drilling, the push of the rod along the line, from where the motor started, sets the depth.
    // Sawbone: the rod only touches the real bone and cannot go in, so the depth grows by itself, 12 mm/s, while the motor runs and the tip stays on the bone
    app.follow = dt => {
      const s = xr.calib.right(), dir = s && xr.calib.loadDir(s), task = app.task; target = 0;
      if (!dir || !s.grip.visible) return; // not calibrated, or tracking lost: the drill stays where it was
      const w = xr.calib.tipWorld(s), at = toMM(w), busy = xr.calib.uses(s);
      hand.smooth(at.toArray(), V.norm(toMM(w.add(dir.transformDirection(s.grip.matrixWorld))).sub(at).toArray()), dt);
      const { tip, dir: aim } = hand;
      if (!task.locked && !(motor && task.depth > 0)) {
        const before = hand.held;
        task.aim(busy ? tip : hand.touch(task, !!s.source?.gamepad?.buttons[1]?.pressed && !s.held && !s.moving), aim);
        if (busy) hand.held = null;
        else if (hand.held && hand.held !== before) { xr.pulse(s, 0.8, 80); sounds.click(); wait = 0.2; } // the tip has just touched bone
        placeDrill(task.tip, task.dir);
        drillMesh.visible = !busy; // hidden while calibrating or tuning: it would cover the yellow line
      }
      const h = hand.held;
      if (h && motor) { h.start ??= tip; if (!task.depth) h.start = V.add(tip, aim, V.dot(V.sub(h.start, tip), aim)); } // until it bites, only the push counts, not a slide or tilt
      else if (h && !task.locked) h.start = null;
      if (h && task.locked) h.used = h.at;
      const old = h?.used && V.len(V.sub(h.at, h.used)) < 5; // still at the old hole: show its result, not "on bone"
      const lift = SAW && motor && task.depth > 0 && !task.done && !!h?.start && V.dot(V.sub(h.start, tip), task.line.d) > 4; // mm the rod has come off the real bone
      const text = lift ? 'Off the bone. Touch it again' : busy || task.depth > 0 || old ? '' : h ? 'ON BONE. Grip slides, trigger drills' : hand.gap !== null && hand.gap <= 30 ? `${Math.ceil(hand.gap / 5) * 5} mm to bone` : '';
      frame.visible = !!h;
      if (text !== app.touch) { app.touch = text; panel.draw(); }
      // rod off the drilled line by over 3 mm or 5 degrees: no advance until it is back
      const off = h?.start && V.sub(tip, h.start), L = motor && task.depth > 0 && off && task.line, k = app.bend ? 0.8 : 1; // k: stops the text flickering at the limit
      const bend = !!L && (V.len(V.add(off, L.d, -V.dot(off, L.d))) > 3 * k || V.dot(aim, L.d) < Math.cos(5 * k * Math.PI / 180));
      if (bend !== !!app.bend) { app.bend = bend; status(); }
      if (bend || lift) return;
      const mm = motor && off && task.line ? Math.min(12 * dt, SAW ? Infinity : V.dot(off, task.line.d) - task.depth) : 0;
      if (mm <= 0) return;
      const { event: e, load: hard } = app.drillBy(mm), d = task.done;
      target = d?.result === 'blocked' ? 1 : hard; // steel on steel
      if (e) { // locked = short sharp, metal = double strong, far cortex = one long
        const ms = { locked: 50, metal: 120, 'far-cortex': 400 }[e];
        xr.pulse(s, 1, ms); wait = ms / 1000 + 0.12;
        if (e === 'metal') { setTimeout(() => xr.pulse(s, 1, ms), 220); wait = 0.46; }
      }
      if (e === 'locked') tell('Drill locked in bone');
      else if (e) tell(d.result === 'through' || d.result === 'scraped' ? `${d.result === 'through' ? 'Through' : 'Scraped'} hole ${d.hole + 1}. A = screw ${task.screwLength} mm` : `${d.result === 'blocked' ? 'Hit' : 'Missed'} the nail. B = pull out`);
    };
    /** drill sound and buzz while the motor runs; harder bone = stronger buzz, slower sound */
    app.feel = dt => {
      load += (target - load) * Math.min(1, dt * 12); wait -= dt;
      sounds.drill(motor, load);
      if (motor && wait <= 0) { xr.pulse(xr.calib.right(), 0.1 + 0.6 * load, 60); wait = 0.04; }
    };
    const stopMotor = () => { motor = false; app.bend = false; sounds.drill(false); };
    // stand lateral to the right leg, a little towards the foot, clear of the X-ray tube; look at the holes
    const home = new THREE.Vector3(-0.6, 0, 0.45);
    xr.setHome(home, Math.atan2(home.x, home.z + 0.07));
    const show = on => { // on = in the headset
      carm.c.visible = carm.support.visible = monitor.visible = panel.mesh.visible = on; leg.show(on);
      if (on) page.skin = app.skin;
      setSkin(on ? 'off' : page.skin); scene.background = on ? null : pageBackground;
    };
    const pageBackground = scene.background, page = {};
    xr.onStart = () => {
      renderer.xr.getSession().addEventListener('visibilitychange', stopMotor); // headset taken off or Quest menu open
      page.pos = cam.position.clone(); page.quat = cam.quaternion.clone();
      controls.enabled = false; show(true); xr.goHome();
      if (app.task.locked) { app.task.advance(-999); drawMetal(); } // pull out a drill left in bone on the page
      monitor.position.set(0.2, 1.5, 0.3); monitor.lookAt(home.x, 1.5, home.z); monitor.scale.setScalar(1);
      xr.calib.block.restore(); panel.draw();
    };
    xr.onEnd = () => { // put the page view back
      if (xr.calib.block.on) { xr.calib.armed = false; xr.calib.cap = null; xr.calib.block.show(false); } // Match not finished
      stopMotor(); show(false); leg.straight(); controls.enabled = true;
      if (!app.task.locked) aimFromSliders(); // the drill goes back to the page sliders
      carm.release(); for (const k in cs) cs[k].set(carm.state[k]); // page sliders follow the C-arm
      rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
      cam.position.copy(page.pos); cam.quaternion.copy(page.quat); cam.fov = 45; cam.zoom = 1; fit();
    };
    $('mr').onclick = () => { sounds.unlock(); if (!xr.session) xr.enter('immersive-ar').catch(e => say(`MR did not start: ${e.message}`)); };
  } catch (e) { $('mr').onclick = () => say(`MR could not load: ${e.message}`); }
}

// ---------- loop ----------
const fit = () => { if (renderer.xr.isPresenting) return; const b = $('view3d'); renderer.setSize(b.clientWidth, b.clientHeight); cam.aspect = b.clientWidth / b.clientHeight; cam.updateProjectionMatrix(); };
addEventListener('resize', fit); fit();
let last = 0;
renderer.setAnimationLoop(t => {
  const dt = Math.min(0.1, Math.max(0, (t - last) / 1000)); last = t;
  if (drilling) app.drillBy(12 * dt);
  if (app.live) app.shoot();
  carm.update(dt); drr.tick();
  if (renderer.xr.isPresenting) { app.xr.update(dt); app.stick(dt); app.buttons(); app.follow(dt); app.feel(dt); } else controls.update();
  renderer.render(scene, cam);
});
carm.set({ orbit: 90 }); cs.orbit.set(90); app.newCase(); app.ready = true;
setupMR();
