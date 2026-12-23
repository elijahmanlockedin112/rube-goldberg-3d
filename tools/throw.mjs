// Per seed: trebuchet spin just before the stop and the marble's velocity
// 30 ms after it (separates "arm varies" from "release varies").
import R from '@dimforge/rapier3d-compat';
import { buildMachine } from '../src/machine.js';
await R.init();
const [runs = 6, jitter = 0.0003] = process.argv.slice(2, 4).map(Number);
const layout = JSON.parse(process.argv[4] || '{}');
for (let seed = 0; seed < runs; seed++) {
  const m = buildMachine(R, { layout, jitter: seed ? jitter : 0, seed });
  m.start();
  const lev = m.refs.lever.body, b = m.refs.ballB.body;
  let wMax = 0, stopT = null, vAfter = null, w0 = null;
  while (m.time < 12) {
    m.step();
    const w = Math.abs(lev.angvel().z);
    if (w0 == null && w > 0.3) w0 = w;
    if (stopT == null) { if (w > wMax) wMax = w; else if (wMax > 5 && w < 0.5) stopT = m.time; }
    if (stopT != null && !vAfter && m.time > stopT + 0.03) vAfter = b.linvel();
  }
  const v = vAfter;
  console.log(`seed ${seed}: nudge w ${w0 && w0.toFixed(2)}  w at stop ${wMax.toFixed(2)}  marble after (${v ? [v.x, v.y].map((a) => a.toFixed(2)).join(',') : '-'}) |v| ${v ? Math.hypot(v.x, v.y).toFixed(2) : '-'}`);
}
