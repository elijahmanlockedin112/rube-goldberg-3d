// Per seed: big slab state at strike, lever spin, and marble launch vector.
import R from '@dimforge/rapier3d-compat';
import { buildMachine } from '../src/machine.js';
await R.init();
const [runs = 6, jitter = 0.0003] = process.argv.slice(2, 4).map(Number);
const layout = JSON.parse(process.argv[4] || '{}');
for (let seed = 0; seed < runs; seed++) {
  const m = buildMachine(R, { layout, jitter: seed ? jitter : 0, seed });
  m.start();
  const slab = m.refs.growth[m.refs.growth.length - 1].body;
  const lev = m.refs.lever.body, b = m.refs.ballB.body;
  let hit = null, launch = null, prevW = 0;
  while (m.time < 11) {
    const ws = slab.angvel();
    const sp = slab.linvel();
    m.step();
    const lw = Math.abs(lev.angvel().x);
    if (!hit && lw > 0.5 && prevW <= 0.5) {
      const p = slab.translation();
      hit = `t ${m.time.toFixed(3)} slab w(${ws.x.toFixed(2)},${ws.y.toFixed(2)},${ws.z.toFixed(2)}) v(${sp.x.toFixed(2)},${sp.y.toFixed(2)},${sp.z.toFixed(2)}) p(${p.x.toFixed(3)},${p.y.toFixed(3)},${p.z.toFixed(3)})`;
    }
    prevW = lw;
    if (hit && !launch) {
      const v = b.linvel();
      if (Math.hypot(v.x, v.y, v.z) > 0.5) launch = { t: m.time, v };
    }
    if (launch && m.time - launch.t < 0.05) launch.v = b.linvel();
  }
  const v = launch && launch.v;
  console.log(`seed ${seed}: ${hit} | marble v after 50ms (${v ? [v.x, v.y, v.z].map((a) => a.toFixed(2)).join(',') : '-'})`);
}
