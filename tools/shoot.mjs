// Headless-Chrome screenshot of a WebGL page over CDP, with console capture.
// usage: node tools/shoot.mjs <url> <out.png> [width=1440] [height=900] [waitFrames=30] [mobile=0]
import { spawn } from 'node:child_process';
import { writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const [url, out, W = '1440', H = '900', frames = '30', mobile = '0'] = process.argv.slice(2);
const port = 9300 + Math.floor(Math.random() * 500);
const profile = join(tmpdir(), `rgshot-${port}`);
mkdirSync(profile, { recursive: true });
const chrome = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio',
  '--no-first-run', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  `--window-size=${W},${H}`, 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 60; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const page = list.find((t) => t.type === 'page');
    if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); break; }
  } catch { /* not up yet */ }
  await sleep(250);
}
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
const logs = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.consoleAPICalled') logs.push(`[${msg.params.type}] ${msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
  if (msg.method === 'Runtime.exceptionThrown') logs.push(`[exception] ${msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text}`);
  if (msg.method === 'Log.entryAdded') logs.push(`[log ${msg.params.entry.level}] ${msg.params.entry.text}`);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: Number(W), height: Number(H), deviceScaleFactor: 1, mobile: mobile === '1' });
if (mobile === '1') await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Page.navigate', { url });
const t0 = Date.now();
let n = 0;
while (Date.now() - t0 < 180000) {
  const r = await send('Runtime.evaluate', { expression: 'window.__frames || 0', returnByValue: true });
  n = r.result?.result?.value || 0;
  if (n >= Number(frames)) break;
  await sleep(500);
}
const info = await send('Runtime.evaluate', { expression: 'JSON.stringify({frames: window.__frames, t: window.__machine && window.__machine().time, sw: document.documentElement.scrollWidth, iw: innerWidth, dbg: window.__dbg && window.__dbg()})', returnByValue: true });
const shot = await send('Page.captureScreenshot', { format: 'png' });
writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
console.log('saved', out, 'after', ((Date.now() - t0) / 1000).toFixed(1), 's', info.result?.result?.value);
for (const l of logs.slice(0, 30)) console.log(l);
ws.close();
chrome.kill();
await sleep(500);
try { rmSync(profile, { recursive: true, force: true }); } catch { /* chrome may still hold it */ }
process.exit(0);
