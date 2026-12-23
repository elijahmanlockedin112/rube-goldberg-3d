// Marble position relative to the trebuchet basket, in the arm's frame.
import R from '@dimforge/rapier3d-compat';
import { buildMachine } from '../src/machine.js';
import { qRot } from '../src/math.js';
await R.init();
const layout = JSON.parse(process.argv[2] || '{}');
const m = buildMachine(R, { layout });
const L = m.layout;
const lev = m.refs.lever.body, b = m.refs.ballB.body;
const P = m.refs.trebPivot;
const deg = Math.PI / 180;
const angT = L.tbRest * deg;
const dT = [Math.cos(angT), Math.sin(angT), 0], nT = [Math.sin(angT), -Math.cos(angT), 0];
m.start();
let t0 = null, k = 0;
while (m.time < 20) {
  m.step();
  if (t0 == null && Math.abs(lev.angvel().z) > 0.05) t0 = m.time;
  if (t0 == null) continue;
  if (m.time > t0 + 0.42) break;
  if (k++ % 4) continue;
  const q = lev.rotation();
  const d = qRot(q, dT), n = qRot(q, nT);
  const p = b.translation();
  const rel = [p.x - P[0], p.y - P[1], p.z - P[2]];
  const along = rel[0] * d[0] + rel[1] * d[1], up = rel[0] * n[0] + rel[1] * n[1];
  const rot = (2 * Math.atan2(q.z, q.w) * 180) / Math.PI;
  const o = lev.translation();
  console.log(m.time.toFixed(3), `arm ${(L.tbRest + rot).toFixed(1)}`, `radial ${(along * 1000).toFixed(1)}mm  axial ${(up * 1000).toFixed(1)}mm  z ${(rel[2] * 1000).toFixed(1)}mm  axle drift ${(Math.hypot(o.x - P[0], o.y - P[1], o.z - P[2]) * 1000).toFixed(2)}mm`);
}
