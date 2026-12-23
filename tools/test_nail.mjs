// node tools/test_nail.mjs  : checks the nail maths
import fs from 'node:fs';
import { buildNail, holeView, scoreLine, V } from '../js/nail.js';
const cfg = JSON.parse(fs.readFileSync('nail.json')), cl = JSON.parse(fs.readFileSync('assets/ct/meta.json')).canalCentreline;
const ok = (n, c, x = '') => { console.log(c ? 'PASS' : 'FAIL', n, x); if (!c) process.exitCode = 1; };
for (const rot of [0, 9, -9]) {
  const n = buildNail(cfg, cl, rot), h = n.holes[0], inn = n.axis.map(v => -v), src = V.add(h, n.axis, 620), p = V.add(h, n.axis, 40);
  ok(`rot ${rot}: beam on hole axis is round`, holeView(n, 0, src).roundness > 99.9);
  const v = holeView(n, 0, V.add(src, n.up, 620 * Math.tan(10 * Math.PI / 180)));
  ok('10 deg along leg is read as along leg', Math.abs(Math.abs(v.alongDeg) - 10) < 0.1 && Math.abs(v.aroundDeg) < 0.1, v.roundness.toFixed(0) + '% round');
  ok('centred drill goes through', scoreLine(n, p, inn).result === 'through');
  ok('1.2 mm off scrapes', scoreLine(n, V.add(p, n.up, 1.2), inn).result === 'scraped');
  ok('3 mm off is blocked', scoreLine(n, V.add(p, n.up, 3), inn).result === 'blocked');
  const f = scoreLine(n, V.add(p, n.fwd, 9), inn); ok('9 mm forward misses in front', f.result === 'missed' && /in front/.test(f.text), f.text);
  ok('distal to tip', /distal to the nail tip/.test(scoreLine(n, V.add(p, n.up, -26), inn).text));
  ok('second hole found', scoreLine(n, V.add(p, n.up, 20), inn).hole === 1);
  ok('fwd is anterior', n.fwd[1] > 0.9); ok('nail inside canal', n.clearance < 2.4, `max offset from canal centre ${n.clearance.toFixed(1)} mm`);
}
