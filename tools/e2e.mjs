// End-to-end UI check with real (CDP) mouse input in headless Chrome:
// Run -> sim advances; Pause -> clock freezes; Speed cycles; Reset -> 0.
import { spawn } from 'node:child_process';
import { rmSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const url = process.argv[2] || 'http://localhost:47912/';
const port = 9800 + Math.floor(Math.random() * 150);
const profile = join(tmpdir(), `rge2e-${port}`);
mkdirSync(profile, { recursive: true });
const chrome = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
  '--no-first-run', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--window-size=1280,800', 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 60 && !ws; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const page = list.find((t) => t.type === 'page');
    if (page) ws = new WebSocket(page.webSocketDebuggerUrl);
  } catch { /* not up */ }
  await sleep(250);
}
if (ws.readyState !== 1) await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url });
for (let i = 0; i < 120 && !(await ev('(window.__frames||0) >= 3')); i++) await sleep(500);

async function click(sel) {
  const r = await ev(`(() => { const b = document.querySelector('${sel}').getBoundingClientRect(); const x = b.x + b.width / 2, y = b.y + b.height / 2; const hit = document.elementFromPoint(x, y); return { x, y, ok: !!hit && !!hit.closest('${sel}') }; })()`);
  if (!r.ok) throw new Error(`${sel} is covered at its centre`);
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
    await send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 });
  }
}
const state = () => ev(`({ t: window.__machine().time, running: window.__machine().running, stage: document.getElementById('stageName').textContent, clock: document.getElementById('clock').textContent, play: document.querySelector('#play .label').textContent, speed: document.getElementById('speedBtn').textContent, audio: !!(window.__foley && window.__foley.ctx), audioState: window.__foley && window.__foley.ctx && window.__foley.ctx.state })`);
const log = (k, v) => console.log(k.padEnd(14), JSON.stringify(v));

log('loaded', await state());
await click('#play'); await sleep(6000);
const a = await state(); log('after Run 6s', a);
await click('#play'); await sleep(300);
const p1 = await state(); await sleep(1500); const p2 = await state();
log('paused', { t1: p1.t, t2: p2.t, label: p2.play });
await click('#speed'); log('speed', (await state()).speed);
await click('#play'); await sleep(2000); log('resumed slow', await state());
await click('#reset'); await sleep(1500); log('after Reset', await state());
const pass = a.t > 0.5 && a.running && p1.t === p2.t && (await state()).t === 0;
console.log(pass ? 'PASS' : 'FAIL', errors.length ? `errors: ${errors.join(' | ')}` : 'no page errors');
ws.close(); chrome.kill(); await sleep(400);
try { rmSync(profile, { recursive: true, force: true }); } catch { /* held */ }
process.exit(pass ? 0 : 1);
