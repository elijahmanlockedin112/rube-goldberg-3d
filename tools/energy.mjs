// Ball energy + per-contact-kind impulse sums through a window.
import R from '@dimforge/rapier3d-compat';
import { buildMachine } from '../src/machine.js';
await R.init();
const [name = 'ballA', a = '0.9', b = '1.6', every = '12'] = process.argv.slice(2);
const layout = JSON.parse(process.argv[6] || '{}');
const m = buildMachine(R, { layout });
m.start();
const e = m.named[name];
const c = e.body.collider(0);
const mass = e.body.mass();
const I = 0.4 * mass * 0.0125 ** 2;
let k = 0;
const sums = {};
while (m.time < Number(b)) {
  m.step();
  if (m.time < Number(a)) continue;
  m.world.contactPairsWith(c, (o) => {
    m.world.contactPair(c, o, (man) => {
      let imp = 0, tang = 0;
      for (let i = 0; i < man.numContacts(); i++) { imp += man.contactImpulse(i); tang += Math.hypot(man.contactTangentImpulse(i), man.contactTangentImpulseY ? man.contactTangentImpulseY(i) : 0); }
      const kind = m.colMat.get(o.handle);
      sums[kind] = sums[kind] || { n: 0, t: 0 };
      sums[kind].n += imp; sums[kind].t += tang;
    });
  });
  if (k++ % Number(every)) continue;
  const p = e.body.translation(), v = e.body.linvel(), w = e.body.angvel();
  const ke = 0.5 * mass * (v.x ** 2 + v.y ** 2 + v.z ** 2), re = 0.5 * I * (w.x ** 2 + w.y ** 2 + w.z ** 2), pe = mass * 9.81 * p.y;
  console.log(m.time.toFixed(3), `v ${Math.hypot(v.x, v.y, v.z).toFixed(3)} E ${((ke + re + pe) * 1000).toFixed(3)} mJ  trans ${(ke * 1000).toFixed(3)} rot ${(re * 1000).toFixed(3)}  w(${w.x.toFixed(1)},${w.y.toFixed(1)},${w.z.toFixed(1)})`, JSON.stringify(Object.fromEntries(Object.entries(sums).map(([k2, s]) => [k2, [+(s.n * 1000).toFixed(1), +(s.t * 1000).toFixed(1)]]))));
}
