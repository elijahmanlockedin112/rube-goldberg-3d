// Dump rail point heights near an x range for the switchback track.
import R from '@dimforge/rapier3d-compat';
import { buildMachine } from '../src/machine.js';
await R.init();
const [x0 = -0.75, x1 = -0.62] = process.argv.slice(2).map(Number);
const m = buildMachine(R, { settleSteps: 0 });
const { trackRails, track } = m.refs;
const f = (v) => (v * 1000).toFixed(2);
for (let i = 0; i < track.length; i++) {
  const p = track[i].p;
  if (p[0] < x0 || p[0] > x1 || p[2] > -0.55) continue;
  const l = trackRails.left[i], r = trackRails.right[i];
  console.log(`s ${track[i].s.toFixed(3)} P(${f(p[0])},${f(p[1])},${f(p[2])}) bank ${track[i].bankS.toFixed(3)} guard ${track[i].guardS} L(${f(l[0])},${f(l[1])},${f(l[2])}) R(${f(r[0])},${f(r[1])},${f(r[2])})`);
}
