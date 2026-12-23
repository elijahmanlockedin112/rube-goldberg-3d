// List every contact touching any collider of a named body in a time window.
import R from '@dimforge/rapier3d-compat';
import { buildMachine } from '../src/machine.js';
await R.init();
const [name = 'lever', a = '10', b = '10.05'] = process.argv.slice(2);
const m = buildMachine(R);
m.start();
const e = m.named[name];
const owner = new Map();
for (const d of m.dynamics) for (let i = 0; i < d.body.numColliders(); i++) owner.set(d.body.collider(i).handle, d.name);
while (m.time < Number(b)) {
  m.step();
  if (m.time < Number(a)) continue;
  const hits = [];
  for (let i = 0; i < e.body.numColliders(); i++) {
    const c = e.body.collider(i);
    m.world.contactPairsWith(c, (o) => {
      m.world.contactPair(c, o, (man) => {
        let imp = 0;
        for (let k = 0; k < man.numContacts(); k++) imp += man.contactImpulse(k);
        if (imp > 1e-4) hits.push(`${m.colMat.get(c.handle)}->${owner.get(o.handle) || 'static'}:${m.colMat.get(o.handle)} ${imp.toFixed(4)}`);
      });
    });
  }
  if (hits.length) console.log(m.time.toFixed(4), `w ${e.body.angvel().z.toFixed(2)}`, hits.join(' | '));
}
