// Inspect contacts and spin of one body over time.
import R from '@dimforge/rapier3d-compat';
import { buildMachine } from '../src/machine.js';
await R.init();
const name = process.argv[2] || 'ballA';
const t1 = Number(process.argv[3] || 3), t2 = Number(process.argv[4] || 3.2);
const layout = JSON.parse(process.argv[5] || '{}');
const m = buildMachine(R, { layout });
m.start();
const e = m.named[name];
const f = (v) => v.toFixed(3);
while (m.time < t2) {
  m.step();
  if (m.time < t1) continue;
  const p = e.body.translation(), v = e.body.linvel(), w = e.body.angvel();
  const cs = [];
  for (let i = 0; i < e.body.numColliders(); i++) {
    const c = e.body.collider(i);
    m.world.contactPairsWith(c, (o) => {
      m.world.contactPair(c, o, (man) => {
        if (man.numContacts() > 0) {
          const n = man.normal();
          cs.push(`${m.colMat.get(o.handle)}#${o.handle.toString().slice(0, 6)} n(${f(n.x)},${f(n.y)},${f(n.z)}) d${f(man.contactDist(0) * 1000)}mm imp${f(man.contactImpulse(0) * 1000)}`);
        }
      });
    });
  }
  console.log(f(m.time), `p(${f(p.x)},${f(p.y)},${f(p.z)}) v(${f(v.x)},${f(v.y)},${f(v.z)}) w(${f(w.x)},${f(w.y)},${f(w.z)})`, cs.join(' | '));
}
