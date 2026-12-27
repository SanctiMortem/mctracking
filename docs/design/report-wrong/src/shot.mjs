/**
 * A picture of one option file, to look at while designing:
 *   node docs/design/report-wrong/src/shot.mjs opt-NAME.mjs [th2]
 * Writes one PNG per option into SHOT_OUT (default ../shots/): its five phones side by side.
 * One browser at a time on this machine: it waits for its turn (a lock folder), so it can take a while.
 */
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { allOptions, previewPage } from './kit.mjs';
const [file, ...rest] = process.argv.slice(2);
const theme = rest.includes('th2') ? 'th2' : '';
const SC = Number(process.env.SHOT_SCALE ?? 0.8);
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
  const page = path.join(os.tmpdir(), `rw-${process.pid}.html`); fs.writeFileSync(page, previewPage(opts, theme));
  const bin = os.homedir() + '/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-x64/chrome-headless-shell';
  const port = 9400 + (process.pid % 300), dir = fs.mkdtempSync(os.tmpdir() + '/rw');
  chrome = spawn(bin, ['--headless', '--no-sandbox', `--remote-debugging-port=${port}`, '--user-data-dir=' + dir, 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 80 && !t; i++) { await sleep(250); try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'); } catch {} }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); let id = 0; const wait = new Map(); const errs = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) wait.get(m.id)?.(m.result ?? m.error); else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description?.slice(0, 400)); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errs.push(m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 400)); };
  const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.value;
  await send('Runtime.enable'); await send('Page.enable');
  const W = 5 * 375 + 6 * 18 - 4, H = 812 + 50;
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H * opts.length, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'file://' + page }); for (let i = 0; i < 80 && !(await ev('!!window.__ready')); i++) await sleep(250);
  await sleep(500);
  for (const [k, o] of opts.entries()) {
    const name = path.join(out, `${o.id}${theme ? '-th2' : ''}.png`);
    fs.writeFileSync(name, Buffer.from((await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: k * H, width: W, height: H, scale: SC } })).data, 'base64'));
    console.log('wrote', name);
  }
  if (errs.length) console.log('PAGE ERRORS:\n' + [...new Set(errs)].join('\n'));
  ws.close(); fs.rmSync(page, { force: true });
} finally { done(); }
process.exit(0);
