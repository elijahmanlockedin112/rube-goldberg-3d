// Marble position in the launch cup's own frame (from the floor collider's
// world pose): axial = along the cup axis, lateral = off-axis distance.
import R from '@dimforge/rapier3d-compat';
import { buildMachine } from '../src/machine.js';
import { qRot } from '../src/math.js';
await R.init();
const m = buildMachine(R, { layout: JSON.parse(process.argv[2] || "{}") });
const lev = m.refs.lever.body, b = m.refs.ballB.body;
let floor = null;
for (let i = 0; i < lev.numColliders(); i++) {
  const c = lev.collider(i);
  if (c.shape.type === R.ShapeType.Cylinder && m.colMat.get(c.handle) === 'polished') floor = c;
}
m.start();
let t0 = null, k = 0;
while (m.time < 20) {
  m.step();
  if (t0 == null && Math.abs(lev.angvel().z) > 0.05) t0 = m.time;
  if (t0 == null) continue;
  if (m.time > t0 + 0.42) break;
  if (k++ % 6) continue;
  const t = floor.translation(), q = floor.rotation(), p = b.translation();
  const ax = qRot(q, [0, 1, 0]);
  const d = [p.x - t.x, p.y - t.y, p.z - t.z];
  const axial = d[0] * ax[0] + d[1] * ax[1] + d[2] * ax[2];
  const lat = Math.hypot(d[0] - ax[0] * axial, d[1] - ax[1] * axial, d[2] - ax[2] * axial);
  const qq = lev.rotation();
  const arm = m.layout.tbRest + (2 * Math.atan2(qq.z, qq.w) * 180) / Math.PI;
  console.log(m.time.toFixed(3), `arm ${arm.toFixed(1)} axial ${(axial * 1000).toFixed(1)}mm lateral ${(lat * 1000).toFixed(2)}mm`);
}
