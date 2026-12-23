// Robustness: run the machine N times with seeded domino jitter and report
// stage times plus where ball B crosses a height on the way down.
// usage: node tools/robust.mjs [runs=8] [jitter=0.0003] [until=12] [crossY=0.2] [layout json]
import R from '@dimforge/rapier3d-compat';
import { buildMachine } from '../src/machine.js';
await R.init();
const [runs = 8, jitter = 0.0003, until = 12, crossY = 0.2] = process.argv.slice(2, 6).map(Number);
const layout = JSON.parse(process.argv[6] || '{}');
const rows = [];
for (let seed = 0; seed < runs; seed++) {
  const m = buildMachine(R, { layout, jitter: seed === 0 ? 0 : jitter, seed });
  m.start();
  const b = m.refs.ballB.body;
  let apex = 0, cross = null;
  while (m.time < until) {
    m.step();
    const p = b.translation(), v = b.linvel();
    apex = Math.max(apex, p.y);
    if (!cross && apex > crossY + 0.02 && v.y < 0 && p.y < crossY) cross = { x: p.x, z: p.z, t: m.time };
  }
  const st = m.stages.map((s) => (s.t == null ? '  -- ' : s.t.toFixed(2).padStart(5))).join(' ');
  rows.push(cross);
  console.log(`seed ${seed}${seed === 0 ? ' (no jitter)' : ''}: ${st} | apex ${apex.toFixed(3)} cross ${cross ? `x ${cross.x.toFixed(3)} z ${cross.z.toFixed(3)} t ${cross.t.toFixed(2)}` : 'none'}`);
}
const ok = rows.filter(Boolean);
if (ok.length > 1) {
  const mx = ok.reduce((a, c) => a + c.x, 0) / ok.length, mz = ok.reduce((a, c) => a + c.z, 0) / ok.length;
  const worst = Math.max(...ok.map((c) => Math.hypot(c.x - mx, c.z - mz)));
  console.log(`mean landing x ${mx.toFixed(3)} z ${mz.toFixed(3)}  worst deviation ${(worst * 1000).toFixed(1)} mm  (${ok.length}/${rows.length} crossed)`);
}
