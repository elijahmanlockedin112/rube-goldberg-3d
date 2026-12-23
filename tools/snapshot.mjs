// Progress snapshot: plan + front elevation of every collider (Rapier debug
// lines) plus the simulated paths of the balls, written as SVG.
// usage: node tools/snapshot.mjs out.svg [seconds=10]
import R from '@dimforge/rapier3d-compat';
import { writeFileSync } from 'node:fs';
import { buildMachine } from '../src/machine.js';
await R.init();
const out = process.argv[2] || 'progress.svg';
const secs = Number(process.argv[3] || 10);
const m = buildMachine(R);

function lines() {
  const { vertices, colors } = m.world.debugRender();
  const segs = [];
  for (let i = 0, v = 0; i + 5 < vertices.length; i += 6, v += 2) {
    // keep collider outlines only (static 0.8,0.4,0 / dynamic 0.6,0,0.2); skip body axes and joints
    const r = colors[v * 4], g = colors[v * 4 + 1];
    if (!((Math.abs(r - 0.8) < 0.01 && Math.abs(g - 0.4) < 0.01) || (Math.abs(r - 0.6) < 0.01 && g < 0.01))) continue;
    segs.push([vertices[i], vertices[i + 1], vertices[i + 2], vertices[i + 3], vertices[i + 4], vertices[i + 5]]);
  }
  return segs;
}
const before = lines();
const paths = { ballA: [], ballB: [] };
m.start();
let k = 0;
while (m.time < secs) {
  m.step();
  if (k++ % 6) continue;
  for (const n of Object.keys(paths)) { const p = m.named[n].body.translation(); paths[n].push([p.x, p.y, p.z]); }
}
const after = lines();

const S = 420, W = 3.0 * S, x0 = -1.5;
const topH = 1.6 * S, frontH = 0.6 * S, pad = 40;
const px = (x) => (x - x0) * S;
const tz = (z) => pad + (z + 0.8) * S;
const fy = (y) => pad * 2 + topH + frontH - y * S;
const seg = (s, view) => (view === 'top'
  ? `M${px(s[0]).toFixed(1)} ${tz(s[2]).toFixed(1)}L${px(s[3]).toFixed(1)} ${tz(s[5]).toFixed(1)}`
  : `M${px(s[0]).toFixed(1)} ${fy(s[1]).toFixed(1)}L${px(s[3]).toFixed(1)} ${fy(s[4]).toFixed(1)}`);
const big = (segs) => segs.filter((s) => !(Math.abs(s[1]) < 0.0001 && Math.abs(s[4]) < 0.0001) && Math.abs(s[0]) < 1.45 && Math.abs(s[3]) < 1.45);
const path = (pts, view) => 'M' + pts.map((p) => (view === 'top' ? `${px(p[0]).toFixed(1)} ${tz(p[2]).toFixed(1)}` : `${px(p[0]).toFixed(1)} ${fy(p[1]).toFixed(1)}`)).join('L');

const stageTxt = m.stages.map((s) => `${s.t == null ? '  --' : s.t.toFixed(2).padStart(5)}s  ${s.name}`);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${topH + frontH + pad * 4 + 120}" font-family="Consolas, monospace">
<rect width="100%" height="100%" fill="#f4f1ea"/>
<text x="20" y="26" font-size="18" fill="#222">Rube Goldberg machine - physics layout (Rapier, 1:1 scale, metres). Grey = parts at rest, orange = after ${secs}s</text>
<rect x="0" y="${pad}" width="${W}" height="${topH}" fill="#e9e3d6"/>
<text x="20" y="${pad + 20}" font-size="14" fill="#555">PLAN VIEW (from above)</text>
<path d="${big(before).map((s) => seg(s, 'top')).join('')}" stroke="#777" stroke-width="0.6" fill="none"/>
<path d="${big(after).map((s) => seg(s, 'top')).join('')}" stroke="#d2691e" stroke-width="0.5" fill="none" opacity="0.55"/>
<path d="${path(paths.ballA, 'top')}" stroke="#1f5fbf" stroke-width="2" fill="none"/>
<path d="${path(paths.ballB, 'top')}" stroke="#b0221b" stroke-width="2" fill="none"/>
<rect x="0" y="${pad * 2 + topH}" width="${W}" height="${frontH}" fill="#e9e3d6"/>
<text x="20" y="${pad * 2 + topH + 20}" font-size="14" fill="#555">FRONT VIEW (side elevation)</text>
<path d="${big(before).map((s) => seg(s, 'front')).join('')}" stroke="#777" stroke-width="0.6" fill="none"/>
<path d="${path(paths.ballA, 'front')}" stroke="#1f5fbf" stroke-width="2" fill="none"/>
<path d="${path(paths.ballB, 'front')}" stroke="#b0221b" stroke-width="2" fill="none"/>
<text x="20" y="${pad * 3 + topH + frontH + 10}" font-size="14" fill="#1f5fbf">blue = steel ball A path</text>
<text x="260" y="${pad * 3 + topH + frontH + 10}" font-size="14" fill="#b0221b">red = glass marble B path</text>
${stageTxt.map((t, i) => `<text x="${560 + Math.floor(i / 3) * 330}" y="${pad * 3 + topH + frontH + 10 + (i % 3) * 20}" font-size="14" fill="#222" xml:space="preserve">${t}</text>`).join('\n')}
</svg>`;
writeFileSync(out, svg);
console.log('wrote', out, 'stages:', stageTxt.join(' | '));
