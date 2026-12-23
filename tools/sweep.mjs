// Sweep layout params; report the catapult flight of ball B.
// usage: node tools/sweep.mjs '{"pivotY":[0.05,0.06]}' [until=11]
import R from '@dimforge/rapier3d-compat';
import { buildMachine } from '../src/machine.js';
await R.init();
const grid = JSON.parse(process.argv[2] || '{}');
const until = Number(process.argv[3] || 11);
const keys = Object.keys(grid);
const combos = keys.reduce((acc, k) => acc.flatMap((c) => grid[k].map((v) => ({ ...c, [k]: v }))), [{}]);
for (const layout of combos) {
  const m = buildMachine(R, { layout });
  m.start();
  const b = m.refs.ballB.body;
  let launched = null, apex = { y: -1 }, vmax = 0, cross = null;
  while (m.time < until) {
    m.step();
    const p = b.translation(), v = b.linvel();
    const sp = Math.hypot(v.x, v.y, v.z);
    if (m.stages.find((s) => s.key === 'catapult').t != null && !launched) launched = m.time;
    if (launched && m.time - launched < 0.3) vmax = Math.max(vmax, sp);
    if (p.y > apex.y) apex = { y: p.y, z: p.z, x: p.x, t: m.time };
    if (apex.y > 0.2 && !cross && v.y < 0 && p.y < 0.2) cross = { z: p.z, x: p.x, t: m.time };
  }
  const f = (v) => (v == null ? '-' : v.toFixed(3));
  console.log(JSON.stringify(layout), `launch ${f(launched)} vmax ${f(vmax)} apex y ${f(apex.y)} z ${f(apex.z)} | y=0.2 down at z ${f(cross && cross.z)} x ${f(cross && cross.x)} t ${f(cross && cross.t)}`);
}
