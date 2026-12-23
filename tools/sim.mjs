// Headless run of the machine. Usage:
//   node tools/sim.mjs [seconds] [--trace name] [--layout '{"pendAngle":0.6}'] [--every 0.1]
import R from '@dimforge/rapier3d-compat';
import { buildMachine, DT } from '../src/machine.js';
import { tiltOf } from '../src/math.js';

await R.init();
const args = process.argv.slice(2);
const secs = Number(args.find((a) => /^\d+(\.\d+)?$/.test(a)) || 12);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const traces = args.flatMap((a, i) => (a === '--trace' ? [args[i + 1]] : []));
const every = Number(opt('--every', 0.1));
const layout = JSON.parse(opt('--layout', '{}'));

const t0 = performance.now();
const seed = Number(opt('--seed', 0));
const m = buildMachine(R, { layout, seed, jitter: seed ? Number(opt('--jitter', 0.0003)) : 0 });
const tb = performance.now();
m.start();
const f = (v) => v.toFixed(3);
let nextTrace = 0;
const n = Math.round(secs / DT);
for (let i = 0; i < n; i++) {
  m.step();
  if (traces.length && m.time >= nextTrace) {
    nextTrace += every;
    const row = traces.map((name) => {
      const e = m.named[name];
      if (!e) return `${name}:?`;
      const p = e.body.translation(), v = e.body.linvel();
      return `${name} p(${f(p.x)},${f(p.y)},${f(p.z)}) |v| ${f(Math.hypot(v.x, v.y, v.z))} tilt ${f(tiltOf(e.body.rotation()))}`;
    });
    console.log(m.time.toFixed(2).padStart(6), row.join('  '));
  }
}
const te = performance.now();
console.log(`\nbuild ${(tb - t0).toFixed(0)} ms, ${n} steps in ${(te - tb).toFixed(0)} ms (${((te - tb) / n).toFixed(3)} ms/step), bodies ${m.dynamics.length}, colliders ${m.world.colliders.len()}`);
for (const s of m.stages) console.log(`${s.t == null ? '  --  ' : s.t.toFixed(2).padStart(6)}  ${s.name}`);
if (globalThis.__extra) globalThis.__extra(m);
export { m };
