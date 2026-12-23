// Which debug-render colours produce which line lengths (to filter noise).
import R from '@dimforge/rapier3d-compat';
import { buildMachine } from '../src/machine.js';
await R.init();
const m = buildMachine(R);
const { vertices, colors } = m.world.debugRender();
const by = {};
for (let i = 0, v = 0; i + 5 < vertices.length; i += 6, v += 2) {
  const c = [colors[v * 4], colors[v * 4 + 1], colors[v * 4 + 2]].map((a) => a.toFixed(2)).join(',');
  const l = Math.hypot(vertices[i] - vertices[i + 3], vertices[i + 1] - vertices[i + 4], vertices[i + 2] - vertices[i + 5]);
  by[c] = by[c] || { n: 0, max: 0, sum: 0 };
  by[c].n++; by[c].max = Math.max(by[c].max, l); by[c].sum += l;
}
for (const [c, s] of Object.entries(by)) console.log(c, s.n, 'avg', (s.sum / s.n).toFixed(4), 'max', s.max.toFixed(3));
