// Contact detail for one pin over the first steps after build.
import R from '@dimforge/rapier3d-compat';
import { buildMachine } from '../src/machine.js';
import { tiltOf } from '../src/math.js';
await R.init();
const name = process.argv[2] || 'pin9';
const m = buildMachine(R, { settleSteps: 0 });
const b = m.named[name].body;
const c = b.collider(0);
const f = (v) => v.toFixed(3);
for (let s = 0; s < 40; s++) {
  m.step();
  if (s % 4) continue;
  const v = b.linvel(), w = b.angvel(), p = b.translation();
  const cs = [];
  m.world.contactPairsWith(c, (o) => {
    m.world.contactPair(c, o, (man, flipped) => {
      const n = man.normal();
      const pts = [];
      for (let i = 0; i < man.numContacts(); i++) pts.push(`${f(man.contactDist(i) * 1000)}mm/${f(man.contactImpulse(i) * 1e6)}uNs`);
      cs.push(`${m.colMat.get(o.handle)} n(${f(n.x)},${f(n.y)},${f(n.z)})${flipped ? 'F' : ''} [${pts.join(' ')}]`);
    });
  });
  console.log(s, `tilt ${f(tiltOf(b.rotation()))} p(${f(p.x)},${(p.y * 1000).toFixed(2)}mm,${f(p.z)}) v(${f(v.x)},${f(v.y)},${f(v.z)}) w(${f(w.x)},${f(w.y)},${f(w.z)})`, b.isSleeping() ? 'Z' : '', cs.join(' | '));
}
