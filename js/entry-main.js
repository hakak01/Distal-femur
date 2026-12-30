// Retrograde nail entry page: entry.html (CT leg, knee bent 45°) and entry.html?bone=sawbone (his own sawbone). Built from js/main.js; the locking pages are not touched.
// He stands at the foot. The rod = guide wire. `window.app` holds plan, task, carm, drr, shoot(), newCase(), drillBy(mm), ream().
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadAssets, makeHU } from './assets.js';
import { CArm } from './carm.js';
import { DRR } from './drr.js';
import { fitCT } from './ctfit.js';
import { V } from './nail.js';
import { canalCentre, planEntry, EntryTask, viewHint, report, effect } from './entry.js';

const $ = id => document.getElementById(id), TABLE = 0.92, KNEE = './assets/knee/', RAD = Math.PI / 180;
const SAW = new URLSearchParams(location.search).get('bone') === 'sawbone';
const app = window.app = { shots: 0, seconds: 0, live: false, hints: true, lines: false, level: 'easy', bias: 0, t0: 0, aim: { ml: -7, ap: 3, cor: 0, sag: 0 } };

// ---------- bone and X-ray data
const cfg = await (await fetch('./entry.json', { cache: 'no-store' })).json();
const main = await loadAssets(SAW ? './sawbone/' : KNEE).catch(e => { $('status').textContent = e.message; throw e; }), { meta, gltf } = main;
const hu = makeHU(main.volume, meta.volume);
let xray = main, bone;
if (SAW) { // drill the scan of the sawbone; X-ray and skin = the bent CT leg in the shape of the sawbone
  let m; gltf.scene.traverse(o => { if (o.isMesh) m = o; });
  xray = fitCT(await loadAssets(KNEE), m); gltf.scene.add(xray.skin);
  bone = { inside: p => hu(p) > -300, hu, other: () => 0 };
} else {
  const lab = makeHU(await labels(), { ...meta.volume, huScale: 1, huOffset: 0 }); // 1 femur, 2 tibia and fibula, 3 patella
  bone = { inside: p => lab(p) === 1, hu, other: p => ({ 2: 'tibia', 3: 'patella' })[lab(p)] ?? 0 };
}
async function labels() {
  const z = await (await fetch(`${KNEE}${meta.labels.file}?v=3`)).blob(), a = new Uint8Array(await new Response(z.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), nx = meta.volume.dims[0];
  for (let r = 0; r < a.length; r += nx) for (let i = r, s = 0; i < r + nx; i++) { s = (s + a[i]) & 255; a[i] = s; }
  return a;
}
const plan = app.plan = planEntry(canalCentre(makeHU(xray.volume, { huScale: 12, huOffset: -1000, ...xray.meta.volume }), meta.canalCentreline), bone, cfg);

// ---------- scene (metres; the limb group holds the mm patient frame and never moves)
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.xr.enabled = true; renderer.setPixelRatio(Math.min(2, devicePixelRatio)); $('view3d').append(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1b262d);
scene.add(new THREE.HemisphereLight(0xffffff, 0x44505a, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(-1, 2, 1); scene.add(sun);
const cam = new THREE.PerspectiveCamera(45, 1, 0.01, 20), rig = new THREE.Group(); rig.add(cam); scene.add(rig);
const limb = new THREE.Group(); limb.scale.setScalar(0.001); limb.position.set(0, TABLE + 0.1, 0); scene.add(limb); limb.add(gltf.scene); limb.updateMatrixWorld(true);
const boneMat = new THREE.MeshStandardMaterial({ color: 0xead9b8, roughness: 0.6 }), skinMat = new THREE.MeshStandardMaterial({ color: 0xd4a088, transparent: true, opacity: 0.18, depthWrite: false });
gltf.scene.traverse(o => { if (o.isMesh) { o.geometry.computeVertexNormals(); o.material = o.name === 'skin' ? skinMat : boneMat; if (o.name === 'skin') o.renderOrder = 2; } });
function setSkin(k) {
  app.skin = k; skinMat.visible = k !== 'off'; skinMat.opacity = { off: 0, faint: 0.18, solid: 1 }[k];
  skinMat.transparent = k !== 'solid'; skinMat.depthWrite = k === 'solid'; skinMat.side = k === 'solid' ? THREE.DoubleSide : THREE.FrontSide; skinMat.needsUpdate = true; $('skin').textContent = `Skin: ${k}`;
}
$('skin').onclick = () => setSkin({ off: 'faint', faint: 'solid', solid: 'off' }[app.skin]); setSkin('off');
if (SAW) { $('title').textContent += ': Sawbone'; $('source').textContent = `Bone: Kiri scan of your sawbone. X-ray and skin: reshaped to your bone from ${$('source').textContent}`; }
const toMM = v => v.clone().applyMatrix4(limb.matrixWorld.clone().invert());
const steel = new THREE.MeshStandardMaterial({ color: 0xaab4bc, roughness: 0.3, metalness: 0.7 });
const rod = (a, b, r, mat) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 20), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); return m;
};
// guide wire: point at +y, 230 mm
const WIRE = 230, wire = new THREE.Group(), R = cfg.wireMm / 2, tipCone = new THREE.Mesh(new THREE.ConeGeometry(R, 2 * R, 20), steel), shaft = new THREE.Mesh(new THREE.CylinderGeometry(R, R, WIRE - 2 * R, 20), steel);
tipCone.position.y = -R; shaft.position.y = -R - WIRE / 2; wire.add(tipCone, shaft); limb.add(wire); // the origin of the group is the tip
const reamer = new THREE.Group(); limb.add(reamer);
const answer = new THREE.Group(); limb.add(answer); { // green = canal line and best entry, blue = front end of Blumensaat's line. Seen through the bone
  const green = new THREE.MeshBasicMaterial({ color: 0x35d07f, depthTest: false }), blue = new THREE.MeshBasicMaterial({ color: 0x4aa8ff, depthTest: false });
  const dot = new THREE.Mesh(new THREE.SphereGeometry(2.2, 20, 14), green); dot.position.fromArray(plan.entry);
  answer.add(rod(V.add(plan.entry, plan.dir, -90), V.add(plan.entry, plan.dir, 130), 0.7, green), dot);
  if (plan.roof) answer.add(rod(plan.edge, plan.roof, 0.7, blue)); for (const m of answer.children) m.renderOrder = 9;
}
const controls = new OrbitControls(cam, renderer.domElement);
controls.target.set(0, TABLE + 0.1, -0.03); cam.position.set(-0.17, TABLE + 0.23, 0.4); controls.update();

// ---------- C-arm + X-ray. bias = hidden rotation of the leg (level normal): the C-arm shows 0 or 90°, the picture is a little oblique
const carm = app.carm = new CArm(); scene.add(carm.root);
carm.configure(new THREE.Vector3(0, plan.entry[1], -45).applyMatrix4(limb.matrixWorld)); carm.support.visible = carm.c.visible = false;
const drr = app.drr = new DRR(renderer, xray.volume, xray.meta); drr.sideLetter = 'R'; drr.setNail(null);
const shown = () => carm.state.orbit - app.bias, geoms = {};
app.shoot = () => {
  if (drr.busy) return;
  const p = carm.projection(), g = { src: toMM(p.src), det: toMM(p.det), U: p.u.clone().multiplyScalar(p.radius * 1000), V: p.v.clone().multiplyScalar(p.radius * 1000) };
  app.shots += app.live ? 0 : 1; app.seconds += app.live ? 0.2 : 0.5;
  const s = app.task.score(), off = p.screen === 'AP' ? carm.state.orbit : carm.state.orbit - 90; // off = degrees away from a true view
  drr.shoot(p.screen, g, { cyl: app.task.metal(WIRE).map(c => ({ ...c, a: new THREE.Vector3(...c.a), b: new THREE.Vector3(...c.b) })), box: [] },
    { label: p.screen, angles: `ORB ${shown().toFixed(0)}°  TILT ${carm.state.tilt.toFixed(0)}°  WIG ${carm.state.wig.toFixed(0)}°`, count: app.shots, seconds: app.seconds });
  geoms[p.screen] = { g, s, off };
};
const xrayTex = new THREE.CanvasTexture($('xray')); xrayTex.colorSpace = THREE.SRGBColorSpace; xrayTex.anisotropy = 4;
/** place of a point (mm) on the picture, pixels */
function pixel({ src, det, U, V: up }, p) {
  const n = U.clone().cross(up), P = new THREE.Vector3(...p).sub(src), q = P.multiplyScalar(det.clone().sub(src).dot(n) / P.dot(n)).add(src).sub(det);
  return [256 + 256 * q.dot(U) / U.lengthSq(), 256 - 256 * q.dot(up) / up.lengthSq()];
}
function drawXray() {
  const c = $('xray').getContext('2d'), v = app.view; if (!v) return;
  c.drawImage(drr.canvases[v], 0, 0);
  if (app.lines && geoms[v]) {
    c.save(); c.beginPath(); c.arc(256, 256, 252, 0, 7); c.clip(); c.lineWidth = 2;
    const line = (a, b, col, dash) => { c.strokeStyle = col; c.setLineDash(dash); c.beginPath(); c.moveTo(...pixel(geoms[v].g, a)); c.lineTo(...pixel(geoms[v].g, b)); c.stroke(); };
    line(V.add(plan.entry, plan.dir, -90), V.add(plan.entry, plan.dir, 130), '#35d07f', [9, 7]);
    if (v === 'LAT' && plan.roof) { const d = V.norm(V.sub(plan.edge, plan.roof)); line(V.add(plan.roof, d, -4), V.add(plan.edge, d, 22), '#4aa8ff', []); }
    c.restore();
  }
  xrayTex.needsUpdate = true;
}
drr.onImage = view => { app.view = view; drawXray(); status(); };

// ---------- case
app.newCase = () => {
  app.task = new EntryTask(plan, bone, cfg); app.result = null; app.shots = app.seconds = 0; app.t0 = performance.now(); app.bend = false; for (const k in geoms) delete geoms[k];
  app.bias = app.level === 'easy' ? 0 : (Math.random() < 0.5 ? -1 : 1) * (4 + 6 * Math.random()); // 4 to 10°
  app.msg = app.level === 'easy' ? 'New case. Find the entry on AP and lateral, then drill the wire.' : 'New case. The leg is a little rotated: first make a true lateral (condyles over each other).';
  if (app.xr?.calib) app.xr.calib.msg = ''; carm.set({ orbit: app.bias, wig: 0, tilt: 0 }); showCarm(); aimFromSliders(); app.shoot(); status();
};
function aimFromSliders() {
  const a = app.aim, d = V.norm([Math.tan(a.cor * RAD), Math.tan(a.sag * RAD), -1]);
  app.task.aim(V.add([a.ml, a.ap, plan.entry[2]], d, -45), d); app.task.toBone(); drawMetal();
}
function placeWire(tip, dir) { wire.position.fromArray(tip); wire.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir)); }
function drawMetal() {
  const t = app.task; wire.visible = !!t.tip; if (t.tip) placeWire(t.line && t.depth > 0 ? t.tipNow() : t.tip, t.dir);
  for (const m of reamer.children) m.geometry.dispose(); reamer.clear(); if (t.reamed) for (const c of t.metal(WIRE).slice(5)) reamer.add(rod(c.a, c.b, c.r, steel));
  answer.visible = app.lines || t.reamed;
}
/** hint from the last picture; nothing at level normal until the end */
function hint() {
  const g = app.hints && !app.result && app.view && geoms[app.view]; if (!g) return ['', ''];
  return [viewHint(g.s, app.view), Math.abs(g.off) > 3 ? (app.view === 'LAT' ? 'Not a true lateral: condyles not over each other. Use orbit' : 'Not a true AP: leg rotated. Use orbit') : ''];
}
const clock = s => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`, time = () => (performance.now() - app.t0) / 1000;
function status() {
  $('status').textContent = [app.msg, ...hint(), app.result ? '' : `Wire ${app.task.depth.toFixed(0)} mm deep. Shots ${app.shots}, tries ${app.task.attempts}, time ${clock(time())}`].filter(Boolean).join('\n');
  if (app.panel && renderer.xr.isPresenting) app.panel.draw();
}
app.drillBy = mm => {
  const r = app.task.advance(mm), e = r.event; drawMetal();
  if (e === 'locked') { app.msg = 'Wire is in bone. Its direction is fixed now.'; const l = geoms.LAT; app.latOff = l ? l.off : null; }
  if (e === 'deep') app.msg = `Wire ${cfg.minWireDepthMm} mm deep. Check AP and lateral, then open with the reamer, or pull out and try again.`;
  if (e === 'breach') app.msg = 'The wire has come out through the cortex. Pull out and try again.';
  if (e) status(); return r;
};
app.pullOut = () => { if (app.task.reamed) return false; app.task.advance(-999); app.msg = 'Wire pulled out.'; return true; };
app.ream = () => {
  const s = app.task.ream(); if (!s) { app.msg = app.task.reamed ? 'Already opened. Tap New case.' : app.task.done === 'breach' ? 'The wire is outside the bone. Pull out first.' : `Drill the wire at least ${cfg.minWireDepthMm} mm first.`; status(); return null; }
  app.result = s; app.msg = `${report(s)}\nShots ${app.shots}, tries ${app.task.attempts}, time ${clock(time())}.${app.latOff == null ? ' No lateral picture before drilling.' : Math.abs(app.latOff) > 3 ? ` Your last lateral was ${Math.abs(app.latOff).toFixed(0)}° away from a true lateral.` : ''}`;
  save({ d: Date.now(), b: `${SAW ? 'Sawbone' : 'CT'}, ${app.level}${renderer.xr.isPresenting ? ', MR' : ''}`, n: app.shots, k: app.task.attempts, t: Math.round(time()), ml: +s.ml.toFixed(1), ap: +s.ap.toFixed(1), c: +s.cor.toFixed(1), s: +s.sag.toFixed(1), g: s.grade });
  drawMetal(); app.shoot(); status(); return s;
};

// ---------- last 20 cases, on this device
const KEY = 'dlt.entry.results', old = () => { try { const a = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
function save(r) { const a = [r, ...old()].slice(0, 20); try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) { /* ignore */ } table(a); }
function table(a = old()) {
  const side = (v, p, m, u) => `${Math.abs(v).toFixed(1)}${u} ${v >= 0 ? p : m}`;
  $('cases').replaceChildren(...a.map(r => { const tr = document.createElement('tr'), day = new Date(r.d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    for (const x of [`${day}, ${r.b}`, r.n, r.k, clock(r.t), `${side(r.ml, 'medial', 'lateral', ' mm')}, ${side(r.ap, 'front', 'back', ' mm')}`, `${side(r.c, 'medial', 'lateral', '°')}, ${side(r.s, 'front', 'back', '°')}`, { green: 'Good', amber: 'Acceptable', red: 'Poor' }[r.g]]) tr.insertCell().textContent = x; return tr; }));
}
table();

// ---------- page controls
function slider(box, name, min, max, step, val, unit, fn) {
  const l = document.createElement('label'); l.className = 's'; l.innerHTML = `<span>${name}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${val}"><output></output>`;
  const i = l.querySelector('input'), o = l.querySelector('output'), show = () => { o.textContent = `${i.value}${unit}`; };
  i.oninput = () => { show(); fn(+i.value); }; show(); $(box).append(l); return { set: x => { i.value = x; show(); } };
}
const cs = {};
for (const [k, name, a, b, u] of [['orbit', 'Orbit', -15, 110, '°'], ['wig', 'Wig-wag', -35, 35, '°'], ['tilt', 'Tilt', -35, 35, '°'], ['head', 'To hip / foot', -100, 100, ''], ['up', 'Up / down', -80, 80, '']]) cs[k] = slider('carm', name, a, b, 1, 0, u, x => carm.set({ [k]: k === 'orbit' ? x + app.bias : x }));
function showCarm() { for (const k in cs) cs[k].set(Math.round(k === 'orbit' ? shown() : carm.state[k])); }
const preset = o => { carm.set({ orbit: o + app.bias, wig: 0, tilt: 0 }); showCarm(); app.shoot(); };
for (const [k, name, a, b, st, u] of [['ml', 'Lateral / medial', -20, 20, 0.5, ''], ['ap', 'Back / front', -12, 32, 0.5, ''], ['cor', 'Aim lateral / medial', -20, 20, 0.5, '°'], ['sag', 'Aim back / front', -20, 20, 0.5, '°']])
  slider('drill', name, a, b, st, app.aim[k], u, x => { app.aim[k] = x; if (app.task.locked) { app.msg = 'The wire is fixed in bone. Pull out first.'; status(); } else aimFromSliders(); });
const press = (id, on) => $(id).setAttribute('aria-pressed', on);
$('shoot').onclick = () => app.shoot(); $('ap').onclick = () => preset(0); $('lat').onclick = () => preset(90);
$('live').onclick = () => press('live', app.live = !app.live);
$('mag').onclick = () => { carm.mag = { 1: 1.5, 1.5: 2, 2: 1 }[carm.mag]; $('mag').textContent = `Zoom ${carm.mag}×`; app.shoot(); };
$('inv').onclick = () => { press('inv', drr.invert = !drr.invert); drr.reprocess(); drawXray(); };
$('hints').onclick = () => { press('hints', app.hints = !app.hints); status(); };
$('lines').onclick = () => { press('lines', app.lines = !app.lines); drawMetal(); drawXray(); };
$('level').onclick = () => { app.level = app.level === 'easy' ? 'normal' : 'easy'; $('level').textContent = `Level: ${app.level}`; app.hints = app.level === 'easy'; press('hints', app.hints); app.lines = false; press('lines', false); app.newCase(); };
$('new').onclick = () => app.newCase(); $('ream').onclick = () => app.ream();
$('back').onclick = () => { if (app.pullOut()) aimFromSliders(); else app.msg = 'Already opened. Tap New case.'; status(); };
let drilling = false; $('hold').onpointerdown = () => { drilling = true; }; for (const e of ['pointerup', 'pointercancel', 'blur']) addEventListener(e, () => { if (drilling) { drilling = false; status(); } });

// ---------- headset (MR)
async function setupMR() {
  const say = m => { app.msg = m; status(); };
  $('mr').onclick = () => say('MR is still loading. Tap again in a few seconds.');
  try {
    const { XRSystem, arSupported } = await import('./xr.js'), { Panel } = await import('./panel.js'), { RodCalib } = await import('./calib.js');
    const { FACE } = await import('./block.js'), { EndBlock } = await import('./endblock.js'), { Match } = await import('./match.js');
    const hand = new (await import('./steady.js')).Steady(), sounds = new (await import('./audio.js')).Sounds();
    if (!await arSupported()) { $('mr').onclick = () => say('MR is not available here. Open this page in the Quest browser.'); return; }
    const monitor = app.monitor = new THREE.Group(); monitor.visible = false; scene.add(monitor);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), new THREE.MeshBasicMaterial({ map: xrayTex, toneMapped: false }));
    const btn = (n, label, onPress, more) => ({ type: 'button', x: 10 + (n % 3) * 130, y: 76 + Math.floor(n / 3) * 76, w: 120, h: 66, size: 22, label, onPress, ...more });
    const tap = id => () => $(id).click(), cal = () => app.xr?.calib, blk = () => cal()?.block, doing = k => (cal()?.armed || cal()?.cap?.kind) === k;
    const short = i => app.result ? [`${{ green: 'GOOD', amber: 'ACCEPTABLE', red: 'POOR' }[app.result.grade]}: ${Math.abs(app.result.ml).toFixed(0)} mm ${app.result.ml >= 0 ? 'medial' : 'lateral'}, ${Math.abs(app.result.ap).toFixed(0)} mm ${app.result.ap >= 0 ? 'front' : 'back'}`,
      app.result.touch ? `Through the ${app.result.touch}: not possible` : app.result.behind || app.result.open ? 'Reamer breaks into the notch' : `Fracture tilt: ${effect(app.result).replace(' (extension)', '').replace(' (flexion)', '')}`][i] : (([h, off]) => [h.split('. ')[0], off ? off.split('. ')[0].split(':')[0] + ', use orbit' : h.split('. ')[1] ?? ''])(hint())[i];
    const panel = app.panel = new Panel({ width: 0.4, height: 0.592, items: [
      ...[0, 1].map(i => ({ type: 'label', x: 14, y: 10 + i * 30, w: 372, h: 28, size: 19, label: () => short(i) })),
      btn(0, 'X-ray', tap('shoot'), { color: '#2f6fb3' }), btn(1, 'Live', tap('live'), { active: () => app.live }), btn(2, () => $('mag').textContent, tap('mag')),
      btn(3, 'AP', tap('ap')), btn(4, 'Lateral', tap('lat')), btn(5, 'Lines', tap('lines'), { active: () => app.lines }),
      btn(6, 'Hints', tap('hints'), { active: () => app.hints }), btn(7, () => $('level').textContent, tap('level'), { size: 17 }), btn(8, () => $('skin').textContent, tap('skin')),
      btn(9, () => `Tip: ${cal()?.err() ?? ''}`, () => cal().arm('tip'), { size: 19, active: () => doing('tip') }), btn(10, () => `Axis: ${cal()?.axisErr() ?? ''}`, () => cal().arm('axis'), { size: 19, active: () => doing('axis') }),
      btn(11, () => `Tune: ${cal()?.tune || 'off'}`, () => cal().nextTune(), { size: 19, active: () => cal()?.tune }),
      btn(12, () => `${SAW ? 'Match' : 'Block'}: ${blk()?.label() ?? ''}`, () => cal().arm('block'), { size: 17, active: () => doing('block') }), btn(13, () => `Fit: ${blk()?.name() ?? ''}`, () => blk().nextAxis(), { size: 17 }),
      btn(14, () => blk()?.side(-1) ?? '', () => blk().nudge(-1), { size: 14, w: 57 }), btn(14, () => blk()?.side(1) ?? '', () => blk().nudge(1), { size: 14, x: 333, w: 57 }),
      btn(15, 'New case', tap('new')), btn(17, 'Exit MR', () => xr.exit(), { color: '#7a2f2f' }),
      { type: 'label', x: 14, y: 530, w: 372, h: 26, size: 19, label: () => app.bend ? 'Wire bending. Straighten the rod' : cal()?.msg ?? '', get color() { return app.bend ? '#ff6b5e' : null; } },
      { type: 'label', x: 14, y: 558, w: 372, h: 26, size: 19, label: () => app.touch || (app.result ? `${app.shots} shots, ${app.task.attempts} tries. Tap New case` : app.task.depth ? `Wire ${app.task.depth.toFixed(0)} mm deep` : ''), get color() { return app.touch?.startsWith('ON') ? '#5fe08a' : null; } }] });
    panel.mesh.position.y = -0.506; panel.mesh.visible = false;
    screen.userData.moveRoot = panel.mesh.userData.moveRoot = monitor; monitor.add(screen, panel.mesh);
    const frame = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), new THREE.MeshBasicMaterial({ color: 0x2ecc71, toneMapped: false })); frame.position.z = -0.003; frame.visible = false; monitor.add(frame); // green edge = tip on bone
    const handle = (mode, radius, worldPos, grab) => ({ id: `carm-${mode}`, radius, worldPos, grab: pose => grab(pose.pos), move: pose => { if (carm.grab?.mode === mode) carm.dragTo(pose.pos); }, release: () => { if (carm.grab?.mode === mode) carm.release(); }, highlight: on => carm.highlight(mode, on) });
    const handles = [handle('ring', 0.26, out => carm.ringWorld(out), p => carm.grabRing(p)), handle('tube', 0.24, out => carm.ringWorld(out, 'tube'), p => carm.grabRing(p, 'tube')), handle('bar', 0.16, out => carm.barWorld(out), p => carm.grabBar(p))];
    const xr = app.xr = new XRSystem(renderer, rig, cam, () => [panel], () => xr.calib.block.on ? [] : handles, () => [screen]);
    xr.calib = new RodCalib(xr); xr.calib.onChange = status;
    // the rig (he and the real room) moves, never the limb. face = the point of the limb that sits at the touched place
    const face = SAW ? FACE : plan.entry, moveRig = move => { rig.attach(monitor); move(); rig.updateMatrixWorld(true); scene.attach(monitor); };
    const place = (c, q) => moveRig(() => { rig.quaternion.copy(q).invert(); rig.position.set(...face).applyMatrix4(limb.matrixWorld).sub(c.applyQuaternion(rig.quaternion)); }), head = () => rig.worldToLocal(cam.getWorldPosition(new THREE.Vector3()));
    xr.calib.block = SAW ? new Match(xr.calib, place, head, limb, meta.scale, on => { carm.root.visible = !on; moveRig(() => { xr.goHome(); if (on) rig.position.y -= 0.35; }); }) : new EndBlock(xr.calib, place, head);
    // left stick = fine C-arm control, 10°/s, one movement at a time; right stick = fine-tune the rod
    app.stick = dt => {
      const axes = h => { const s = xr.controllers.find(c => c.source?.handedness === h), a = s?.source.gamepad?.axes; return a?.length >= 4 && !s.moving ? a : null; }, tune = xr.calib.tune && axes('right'), ax = axes('left');
      if (tune) xr.calib.nudge(tune[2], -tune[3], dt, cam);
      if (!ax || carm.grab) return;
      const k = Math.abs(ax[2]) > Math.abs(ax[3]) ? 'wig' : 'orbit', v = k === 'wig' ? -ax[2] : ax[3]; if (Math.abs(v) > 0.2) carm.set({ [k]: carm.state[k] + v * 10 * dt });
    };
    // right trigger = drill, A = open with the reamer, B = pull out; left X = X-ray, Y = other view (AP / lateral)
    let motor = false, target = 0, load = 0, wait = 0; const was = {};
    const drillHand = s => s === xr.calib.right() && !!xr.calib.loadDir(s);
    xr.keep = (s, by) => drillHand(s) && (by === 'select' || motor || app.task.depth > 0 || hand.held || /tube/.test(s.near?.id));
    const tell = m => { xr.calib.msg = m; status(); };
    app.buttons = () => {
      const pressed = (h, i) => { const s = xr.controllers.find(c => c.source?.handedness === h && !c.source.hand), on = !!s?.source.gamepad?.buttons[i]?.pressed, k = h + i, first = on && !was[k]; was[k] = on; return first; };
      const s = xr.calib.right(), start = pressed('right', 0), open = pressed('right', 4), out = pressed('right', 5), shot = pressed('left', 4), other = pressed('left', 5);
      if (shot) app.shoot(); if (other && !carm.grab) preset(carm.screen() === 'AP' ? 90 : 0);
      if (!s || !was.right0 || xr.calib.uses(s) || s.held || s.moving || app.task.reamed) motor = false; else if (start && !s.hit && drillHand(s)) motor = true;
      if (!s || !drillHand(s) || xr.calib.uses(s)) return;
      if (out) { motor = false; tell(app.pullOut() ? 'Wire pulled out' : 'Already opened. Tap New case'); drawMetal(); }
      else if (open) { motor = false; if (app.ream()) { xr.pulse(s, 1, 500); tell('Opened. See the result above'); } else tell(app.msg.split('. ')[0]); }
    };
    // the wire follows the rod without hand shake; on bone its tip sticks and only the angle follows; right grip = it slides (js/steady.js).
    // Sawbone: the rod only touches, the depth grows 12 mm/s while the trigger is held. Block: the depth follows the push of the rod
    app.follow = dt => {
      const s = xr.calib.right(), dir = s && xr.calib.loadDir(s), task = app.task; target = 0;
      if (!dir || !s.grip.visible || task.reamed) { frame.visible = false; return; }
      const w = xr.calib.tipWorld(s), at = toMM(w), busy = xr.calib.uses(s);
      hand.smooth(at.toArray(), V.norm(toMM(w.add(dir.transformDirection(s.grip.matrixWorld))).sub(at).toArray()), dt);
      const { tip, dir: aim } = hand;
      if (!task.locked && !(motor && task.depth > 0)) {
        const before = hand.held; task.aim(busy ? tip : hand.touch(task, !!s.source?.gamepad?.buttons[1]?.pressed && !s.held && !s.moving), aim);
        if (busy) hand.held = null; else if (hand.held && hand.held !== before) { xr.pulse(s, 0.8, 80); sounds.click(); wait = 0.2; }
        placeWire(task.tip, task.dir); wire.visible = !busy;
      }
      const h = hand.held;
      if (h && motor) { h.start ??= tip; if (!task.depth) h.start = V.add(tip, aim, V.dot(V.sub(h.start, tip), aim)); } else if (h && !task.locked) h.start = null;
      const lift = SAW && motor && task.depth > 0 && !task.done && !!h?.start && V.dot(V.sub(h.start, tip), task.line.d) > 4;
      const text = lift ? 'Off the bone. Touch it again' : busy || task.depth > 0 ? '' : h ? 'ON BONE. Grip slides, trigger drills' : hand.gap !== null && hand.gap <= 30 ? `${Math.ceil(hand.gap / 5) * 5} mm to bone` : '';
      frame.visible = !!h && !task.locked; if (text !== app.touch) { app.touch = text; panel.draw(); }
      const off = h?.start && V.sub(tip, h.start), L = motor && task.depth > 0 && off && task.line, k = app.bend ? 0.8 : 1;
      const bend = !!L && (V.len(V.add(off, L.d, -V.dot(off, L.d))) > 3 * k || V.dot(aim, L.d) < Math.cos(5 * k * RAD)); if (bend !== !!app.bend) { app.bend = bend; status(); }
      if (bend || lift) return;
      const mm = motor && off && task.line ? Math.min(12 * dt, SAW ? Infinity : V.dot(off, task.line.d) - task.depth) : 0; if (mm <= 0) return;
      const { event: e, load: hard } = app.drillBy(mm); target = hard;
      if (Math.floor(task.depth / 5) !== app.five) { app.five = Math.floor(task.depth / 5); panel.draw(); }
      if (e === 'deep') motor = false; // stops here by itself; press again to go deeper
      if (e) { const ms = { locked: 50, deep: 200, breach: 400, end: 120 }[e]; xr.pulse(s, 1, ms); wait = ms / 1000 + 0.12; tell({ locked: 'Wire is in bone', deep: `${cfg.minWireDepthMm} mm deep. A = open, B = pull out`, breach: 'OUT through the cortex. B = pull out', end: 'Full depth. A = open' }[e]); }
    };
    app.feel = dt => { load += (target - load) * Math.min(1, dt * 12); wait -= dt; sounds.drill(motor, load); if (motor && wait <= 0) { xr.pulse(xr.calib.right(), 0.1 + 0.6 * load, 60); wait = 0.04; } };
    const stopMotor = () => { motor = false; app.bend = false; sounds.drill(false); };
    const home = new THREE.Vector3(-0.1, 0, 0.62); xr.setHome(home, Math.atan2(home.x, home.z)); // at the foot, looking at the notch
    const page = {}, bg = scene.background, show = on => { carm.c.visible = carm.support.visible = monitor.visible = panel.mesh.visible = on; scene.background = on ? null : bg; };
    xr.onStart = () => {
      renderer.xr.getSession().addEventListener('visibilitychange', stopMotor); page.pos = cam.position.clone(); page.quat = cam.quaternion.clone(); controls.enabled = false; show(true); xr.goHome();
      if (app.task.locked && !app.task.reamed) { app.task.advance(-999); drawMetal(); }
      monitor.position.set(-0.62, 1.5, 0.22); monitor.lookAt(home.x, 1.5, home.z); monitor.scale.setScalar(1); xr.calib.block.restore(); panel.draw();
    };
    xr.onEnd = () => {
      if (xr.calib.block.on) { xr.calib.armed = false; xr.calib.cap = null; xr.calib.block.show(false); }
      stopMotor(); show(false); controls.enabled = true; if (!app.task.locked) aimFromSliders(); carm.release(); showCarm();
      rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); cam.position.copy(page.pos); cam.quaternion.copy(page.quat); cam.fov = 45; cam.zoom = 1; fit(); status();
    };
    $('mr').onclick = () => { sounds.unlock(); if (!xr.session) xr.enter('immersive-ar').catch(e => say(`MR did not start: ${e.message}`)); };
  } catch (e) { $('mr').onclick = () => say(`MR could not load: ${e.message}`); }
}

// ---------- loop
const fit = () => { if (renderer.xr.isPresenting) return; const b = $('view3d'); renderer.setSize(b.clientWidth, b.clientHeight); cam.aspect = b.clientWidth / b.clientHeight; cam.updateProjectionMatrix(); };
addEventListener('resize', fit); fit(); let last = 0;
renderer.setAnimationLoop(t => {
  const dt = Math.min(0.1, Math.max(0, (t - last) / 1000)); last = t;
  if (drilling) app.drillBy(12 * dt); if (app.live) app.shoot(); carm.update(dt); drr.tick();
  if (renderer.xr.isPresenting) { app.xr.update(dt); app.stick(dt); app.buttons(); app.follow(dt); app.feel(dt); } else controls.update();
  renderer.render(scene, cam);
});
app.newCase(); app.ready = true; setupMR();
