// Frame-by-frame trebuchet trace: throwing-arm angle, spin, marble pos/vel.
import R from '@dimforge/rapier3d-compat';
import { buildMachine } from '../src/machine.js';
await R.init();
const layout = JSON.parse(process.argv[2] || '{}');
const span = Number(process.argv[3] || 0.25);
const m = buildMachine(R, { layout });
m.start();
const lev = m.refs.lever.body, b = m.refs.ballB.body;
const slab = m.refs.growth[m.refs.growth.length - 1].body;
let t0 = null;
while (m.time < 20) {
  m.step();
  if (t0 == null && Math.abs(lev.angvel().z) > 0.05) t0 = m.time - 0.01;
  if (t0 == null || m.time < t0) continue;
  if (m.time > t0 + span) break;
  const q = lev.rotation();
  const rot = (2 * Math.atan2(q.z, q.w) * 180) / Math.PI;
  const arm = m.layout.tbRest + rot;
  const p = b.translation(), v = b.linvel();
  const sq = slab.rotation();
  console.log(m.time.toFixed(4), `arm ${arm.toFixed(1)}deg w ${lev.angvel().z.toFixed(2)}`, `ball p(${p.x.toFixed(3)},${p.y.toFixed(3)}) v(${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)})`, `slab ${(2 * Math.atan2(-sq.z, sq.w) * 180 / Math.PI).toFixed(1)}deg`);
}
