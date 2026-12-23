// Print a body's vertical velocity and height every step in a window.
import R from '@dimforge/rapier3d-compat';
import { buildMachine } from '../src/machine.js';
await R.init();
const [name = 'ballA', a = '0.4', b = '0.6', every = '1'] = process.argv.slice(2);
const layout = JSON.parse(process.argv[6] || '{}');
const m = buildMachine(R, { layout });
m.start();
const e = m.named[name];
let k = 0;
while (m.time < Number(b)) {
  m.step();
  if (m.time < Number(a) || (k++ % Number(every))) continue;
  const p = e.body.translation(), v = e.body.linvel();
  console.log(m.time.toFixed(4), 'x', p.x.toFixed(4), 'y', (p.y * 1000).toFixed(2), 'mm vy', v.y.toFixed(4), 'vx', v.x.toFixed(3), 'vz', v.z.toFixed(3), e.body.isSleeping() ? 'SLEEP' : '');
}
