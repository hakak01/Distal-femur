// node tools/test_entry.mjs  : checks the retrograde entry maths on the CT leg and on the sawbone
import fs from 'node:fs'; import zlib from 'node:zlib';
import { canalCentre, planEntry, EntryTask, effect, report, viewHint } from '../js/entry.js';
import { V } from '../js/nail.js';
const ok = (n, c, x = '') => { console.log(c ? 'PASS' : 'FAIL', n, x); if (!c) process.exitCode = 1; }, cfg = JSON.parse(fs.readFileSync('entry.json'));
const load = (dir, file, vm) => { const a = new Uint8Array(zlib.gunzipSync(fs.readFileSync(dir + file))), nx = vm.dims[0]; for (let r = 0; r < a.length; r += nx) for (let i = r, s = 0; i < r + nx; i++) { s = (s + a[i]) & 255; a[i] = s; } return a; };
const at = (a, vm, none) => p => { const [i, j, k] = p.map((v, c) => Math.floor((v - vm.corner[c]) / vm.spacing)), [nx, ny, nz] = vm.dims; return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? none : a[(k * ny + j) * nx + i]; };
const f = v => v.map(x => +x.toFixed(1)).join(', '), run = (name, meta, bone, hu) => {
  const t0 = Date.now(), cen = canalCentre(hu, meta.canalCentreline), p = planEntry(cen, bone, cfg), t = new EntryTask(p, bone, cfg), from = V.add(p.entry, p.dir, -40);
  console.log(`--- ${name}: entry ${f(p.entry)} | direction ${f(p.dir.map(v => v * 100))} | notch edge ${f(p.edge)} roof ${f(p.roof)} middle ${p.notchMid.toFixed(1)} | canal fit ${p.clear.toFixed(1)} mm, ${cen.length} levels, ${Date.now() - t0} ms`);
  ok('medial, front and dir point the right way', p.medial[0] > 0.9 && p.front[1] > 0.9 && p.dir[2] < -0.9); ok('entry is in front of the notch edge', p.entry[1] > p.edge[1] && p.roof[1] < p.edge[1] && p.roof[2] < p.edge[2] - 8);
  const go = (dx, dy, cor, sag) => { t.reset(); const c = Math.tan(cor / 57.29578), s = Math.tan(sag / 57.29578), d = V.norm(V.add(V.add(p.dir, p.medial, c), p.front, s)); const q = V.add(V.add(p.entry, p.medial, dx), p.front, dy); t.aim(V.add(q, d, -40), d); t.toBone(); return t.score(); };
  let s = go(0, 0, 0, 0); ok('wire on the canal line scores 0', s.mm < 0.6 && s.deg < 0.1 && s.grade === 'green', JSON.stringify(s, (k, v) => typeof v === 'number' ? +v.toFixed(1) : v));
  s = go(5, 0, 0, 0); ok('5 mm medial is read as medial', Math.abs(s.ml - 5) < 0.6 && s.grade === 'amber', s.ml.toFixed(1));
  s = go(0, 0, -7, 0); ok('leaning to lateral = valgus', Math.abs(s.cor + 7) < 0.3 && /7° valgus/.test(effect(s)) && s.grade === 'red', effect(s));
  s = go(0, 0, 0, 7); ok('leaning to the front = recurvatum', Math.abs(s.sag - 7) < 0.3 && /recurvatum/.test(effect(s)), effect(s));
  s = go(p.notchMid - p.entry[0], p.edge[1] - p.entry[1] - 4, 0, 0); ok('behind the notch edge is caught', s.behind && s.grade === 'red', report(s).split('\n').at(-1));
  go(0, 0, 0, 0); const ev = []; for (let i = 0; i < 300; i++) { const r = t.advance(0.5); if (r.event) ev.push(`${r.event}@${t.depth}`); } ok('events in order', /^locked@2 deep@40/.test(ev.join(' ')) && !/breach/.test(ev), ev.join(' ')); ok('can ream', !!t.ream() && t.metal().length === 7);
  go(0, 0, 0, 30); let br = ''; for (let i = 0; i < 300; i++) br ||= t.advance(0.5).event === 'breach' ? `out at ${t.depth} mm` : ''; ok('30° to the front comes out of the cortex', !!br && !t.canReam, br);
  return p;
};
const km = JSON.parse(fs.readFileSync('assets/knee/meta.json')), kv = load('assets/knee/', 'volume.bin.gz', km.volume), kl = load('assets/knee/', 'labels.gz', km.volume), hv = at(kv, km.volume, 0), lab = at(kl, km.volume, 0), hu = p => hv(p) * 12 - 1000;
const p = run('CT leg', km, { inside: q => lab(q) === 1, hu, other: q => ['', '', 'tibia', 'patella'][lab(q)] || 0 }, hu);
const cen = canalCentre(hu, km.canalCentreline), ref = km.canalCentreline; ok('canal middle agrees with the CT segmentation', cen.every(c => ref.some(r => Math.abs(r[2] - c[2]) < 3 && Math.hypot(r[0] - c[0], r[1] - c[1]) < 1.2)), 'max ' + Math.max(...cen.map(c => Math.min(...ref.filter(r => Math.abs(r[2] - c[2]) < 3).map(r => Math.hypot(r[0] - c[0], r[1] - c[1]))))).toFixed(2) + ' mm');
ok('the ideal wire clears tibia and patella', !new EntryTask(p, { inside: q => lab(q) === 1, hu, other: q => lab(q) > 1 ? 'x' : 0 }, cfg).score({ p: p.entry, d: p.dir, first: 0, last: 50 }).touch);
const sm = JSON.parse(fs.readFileSync('sawbone/meta.json')), sv = at(load('sawbone/', 'volume.gz', sm.volume), sm.volume, 0), sh = q => sv(q) * 12 - 1000;
run('Sawbone', sm, { inside: q => sh(q) > -300, hu: sh, other: () => 0 }, sh);
