// Who touches a named body during the settle phase (and first seconds)?
import R from '@dimforge/rapier3d-compat';
import { buildMachine } from '../src/machine.js';
import { tiltOf } from '../src/math.js';
await R.init();
const name = process.argv[2] || 'pin9';
const m = buildMachine(R, { settleSteps: 0 });
const e = m.named[name];
const owner = new Map();
for (const d of m.dynamics) for (let i = 0; i < d.body.numColliders(); i++) owner.set(d.body.collider(i).handle, d.name);
for (let s = 0; s < 200; s++) {
  m.step();
  const hits = new Set();
  for (let i = 0; i < e.body.numColliders(); i++) {
    m.world.contactPairsWith(e.body.collider(i), (o) => {
      m.world.contactPair(e.body.collider(i), o, (man) => { if (man.numContacts()) hits.add(`${owner.get(o.handle) || 'static'}:${m.colMat.get(o.handle)}`); });
    });
  }
  if (s % 10 === 0) console.log(s, 'tilt', tiltOf(e.body.rotation()).toFixed(3), e.body.isSleeping() ? 'asleep' : 'awake', [...hits].join(' '));
}
