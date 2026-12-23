// Velocities of ball B and the Newton row marbles around the impact.
import R from '@dimforge/rapier3d-compat';
import { buildMachine } from '../src/machine.js';
await R.init();
const [a = 15.9, b = 16.4, every = 3] = process.argv.slice(2, 5).map(Number);
const m = buildMachine(R, { layout: JSON.parse(process.argv[5] || '{}') });
m.start();
const bs = [m.refs.ballB, ...m.refs.row].map((e) => e.body);
let k = 0;
while (m.time < b) {
  m.step();
  if (m.time < a || k++ % every) continue;
  console.log(m.time.toFixed(4), bs.map((x) => `${(x.linvel().x).toFixed(3)}${x.isSleeping() ? 'z' : ''}`).join('  '), '| gaps(mm)', bs.slice(1).map((x, i) => ((bs[i].translation().x - x.translation().x - 0.025) * 1000).toFixed(1)).join(' '));
}
