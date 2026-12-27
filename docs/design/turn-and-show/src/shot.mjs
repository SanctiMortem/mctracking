/**
 * Pictures of one option file, to look at while designing:
 *   node docs/design/turn-and-show/src/shot.mjs opt-NAME.mjs [th2] [ms,ms,…]
 * Writes /tmp-like PNGs next to the scratch folder given by SHOT_OUT (default: this folder's ../shots/): one sheet per option,
 * its three phones side by side at each time after the animation starts (default 150, 500, 1000, 1800, 3200, 6000 ms).
 * One browser at a time on this machine: it waits for its turn (a lock folder), so it can take a while.
 */
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { allOptions, previewPage } from './kit.mjs';
const [file, ...rest] = process.argv.slice(2);
const theme = rest.includes('th2') ? 'th2' : '';
const times = (rest.find((a) => /^\d/.test(a)) ?? '150,500,1000,1800,3200,6000').split(',').map(Number);
const SC = Number(process.env.SHOT_SCALE ?? 0.7);
const here = path.dirname(new URL(import.meta.url).pathname);
const out = process.env.SHOT_OUT ?? path.join(here, '..', 'shots'); fs.mkdirSync(out, { recursive: true });
const opts = await allOptions([file]);
const lock = path.join(os.tmpdir(), 'turn-and-show-browser.lock');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; ; i++) { try { fs.mkdirSync(lock); break; } catch { try { if (Date.now() - fs.statSync(lock).mtimeMs > 180000) fs.rmdirSync(lock); } catch {} if (i > 600) throw new Error('browser busy'); await sleep(1000); } }
let chrome;
const done = () => { try { chrome?.kill(); } catch {} try { fs.rmdirSync(lock); } catch {} };
process.on('exit', done); process.on('SIGINT', () => process.exit(1)); process.on('SIGTERM', () => process.exit(1));
try {
  const page = path.join(os.tmpdir(), `tas-${process.pid}.html`); fs.writeFileSync(page, previewPage(opts, theme));
  const bin = os.homedir() + '/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-x64/chrome-headless-shell';
  const port = 9400 + (process.pid % 300), dir = fs.mkdtempSync(os.tmpdir() + '/tas');
  chrome = spawn(bin, ['--headless', '--no-sandbox', `--remote-debugging-port=${port}`, '--user-data-dir=' + dir, 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 80 && !t; i++) { await sleep(250); try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'); } catch {} }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); let id = 0; const wait = new Map(); const errs = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) wait.get(m.id)?.(m.result ?? m.error); else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description?.slice(0, 400)); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errs.push(m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 400)); };
  const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.value;
  await send('Runtime.enable'); await send('Page.enable');
  const W = 3 * 375 + 4 * 18 - 4, H = 812 + 50;
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H * opts.length, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'file://' + page }); for (let i = 0; i < 80 && !(await ev('!!window.__ready')); i++) await sleep(250);
  await sleep(400);
  for (const [k, o] of opts.entries()) {
    const shots = [];
    await ev('window.__still=true;window.__replay()'); const t0 = Date.now();
    for (const ms of times) { await sleep(Math.max(0, ms - (Date.now() - t0))); shots.push((await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: k * H, width: W, height: H, scale: SC } })).data); }
    const name = path.join(out, `${o.id}${theme ? '-th2' : ''}.png`);
    await send('Page.navigate', { url: 'about:blank' });
    await send('Emulation.setDeviceMetricsOverride', { width: Math.ceil(W * SC) * (SC > 0.8 ? 1 : 2) + 8, height: Math.ceil(times.length / (SC > 0.8 ? 1 : 2)) * (Math.ceil(H * SC) + 22), deviceScaleFactor: 1, mobile: false });
    await send('Page.setDocumentContent', { frameId: (await send('Page.getFrameTree')).frameTree.frame.id, html: '<body style="margin:0;background:#555;display:flex;flex-wrap:wrap;gap:8px;font:12px sans-serif;color:#fff">' + shots.map((d, i) => `<div><div style="height:14px">${o.id} @ ${times[i]} ms (left to right: ${opts[k].piece === 'turn' ? 'begin, rest, waiting' : 'aimed, could, recap'})</div><img src="data:image/png;base64,${d}" width="${Math.ceil(W * SC)}"></div>`).join('') });
    await sleep(300);
    fs.writeFileSync(name, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    console.log('wrote', name);
    if (k < opts.length - 1) { await send('Emulation.setDeviceMetricsOverride', { width: W, height: H * opts.length, deviceScaleFactor: 1, mobile: false }); await send('Page.navigate', { url: 'file://' + page }); for (let i = 0; i < 80 && !(await ev('!!window.__ready')); i++) await sleep(250); await sleep(400); }
  }
  if (errs.length) console.log('PAGE ERRORS:\n' + [...new Set(errs)].join('\n'));
  ws.close(); fs.rmSync(page, { force: true });
} finally { done(); }
process.exit(0);
