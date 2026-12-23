// Phone / laptop test page. The headset mode (Phase 3) will reuse everything here through `app`.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadAssets, makeHU } from './assets.js';
import { CArm } from './carm.js';
import { DRR } from './drr.js';
import { buildNail, holeView, circleHint, V } from './nail.js';
import { DrillTask } from './drill.js';

const $ = id => document.getElementById(id);
const TABLE = 0.92;
const app = window.app = { shots: 0, seconds: 0, live: false, hints: true, t0: 0, aim: { z: -65, y: 18, prox: 0, ant: 0 } };

const { meta, nailCfg, gltf, volume } = await loadAssets().catch(e => { $('status').textContent = e.message; throw e; });
const hu = makeHU(volume, meta.volume);

// ---------- scene (metres; the limb group holds the mm patient frame) ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
$('view3d').append(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1b262d);
scene.add(new THREE.HemisphereLight(0xffffff, 0x44505a, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(-1, 2, 1); scene.add(sun);
const cam = new THREE.PerspectiveCamera(45, 1, 0.01, 20);
const limb = new THREE.Group(); limb.scale.setScalar(0.001); limb.position.set(0, TABLE + 0.1, 0); scene.add(limb);
limb.add(gltf.scene); limb.updateMatrixWorld(true);
const boneMat = new THREE.MeshStandardMaterial({ color: 0xead9b8, roughness: 0.6, transparent: true, opacity: 0.55 });
const skinMat = new THREE.MeshStandardMaterial({ color: 0xd4a088, transparent: true, opacity: 0.18, depthWrite: false });
gltf.scene.traverse(o => { if (o.isMesh) { o.geometry.computeVertexNormals(); o.material = o.name === 'skin' ? skinMat : boneMat; if (o.name === 'skin') o.renderOrder = 2; } });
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
const drr = app.drr = new DRR(renderer, volume, meta);
drr.sideLetter = 'R';

/** source position in mm for the current C-arm pose */
const srcMM = () => toMM(carm.projection().src).toArray();
app.bestHole = () => app.nail.holes.map((_, i) => ({ i, ...holeView(app.nail, i, srcMM()) })).sort((a, b) => b.roundness - a.roundness)[0];

app.shoot = () => {
  if (drr.busy) return;
  const p = carm.projection(), dir = v => v.clone().multiplyScalar(p.radius * 1000); // frames are parallel, so directions carry over
  app.shots += app.live ? 0 : 1; app.seconds += app.live ? 0.2 : 0.5;
  app.lastView = app.nail.holes.map((_, i) => holeView(app.nail, i, toMM(p.src).toArray()));
  drr.shoot(p.screen, { src: toMM(p.src), det: toMM(p.det), U: dir(p.u), V: dir(p.v) },
    { cyl: app.task.metal().map(c => ({ ...c, a: new THREE.Vector3(...c.a), b: new THREE.Vector3(...c.b) })), box: [] },
    { label: carm.viewName(), angles: carm.angleText(), count: app.shots, seconds: app.seconds });
};
drr.onImage = view => { app.view = view; $('xray').getContext('2d').drawImage(drr.canvases[view], 0, 0); status(); };

// ---------- case ----------
app.newCase = (rot = (Math.random() * 2 - 1) * nailCfg.maxRotationDeg) => {
  app.nail = buildNail(nailCfg, meta.canalCentreline, rot);
  app.task = new DrillTask(app.nail, hu);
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
function drawMetal() { metalGroup.clear(); for (const c of app.task.metal()) metalGroup.add(rod(c.a, c.b, c.r)); }

function status() {
  const v = app.hints && app.view === 'LAT' ? app.lastView.map((h, i) => `Hole ${i + 1}: ${h.roundness.toFixed(0)}% round. ${circleHint(h)}`).join('\n') : '';
  const s = app.task.screws.map(x => `Screw ${x.hole + 1}: ${x.length} mm, ${x.score.text}`).join('\n');
  $('status').textContent = [app.msg, v, s, `Shots ${app.shots}, drill attempts ${app.task.attempts}, time ${Math.round((performance.now() - app.t0) / 1000)} s`].filter(Boolean).join('\n');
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
$('screw').onclick = () => { const s = app.task.placeScrew(); app.msg = s ? `Locking screw placed, ${s.length} mm.` : 'Drill through a nail hole and both cortices first.'; drawMetal(); app.shoot(); status(); }; // the drill comes back when a drill slider moves
app.drillBy = mm => {
  const r = app.task.advance(mm); drawMetal();
  if (r.event === 'locked') app.msg = 'Drill locked in bone.';
  if (r.event === 'metal' || r.event === 'far-cortex') app.msg = `${app.task.done.text}${r.event === 'far-cortex' ? ` Screw length ${app.task.screwLength} mm.` : ''}`;
  if (r.event) status();
  return r;
};

// ---------- loop ----------
const fit = () => { const b = $('view3d'); renderer.setSize(b.clientWidth, b.clientHeight); cam.aspect = b.clientWidth / b.clientHeight; cam.updateProjectionMatrix(); };
addEventListener('resize', fit); fit();
let last = 0;
renderer.setAnimationLoop(t => {
  const dt = Math.min(0.1, (t - last) / 1000); last = t;
  if (drilling) app.drillBy(12 * dt);
  if (app.live) app.shoot();
  carm.update(dt); drr.tick(); controls.update(); renderer.render(scene, cam);
});
carm.set({ orbit: 90 }); cs.orbit.set(90); app.newCase(); app.ready = true;
