/** Pictures of ../board.html, one per section, with every device at the given time (ms): node boardshot.mjs [ms] [th2]. Out: SHOT_OUT or ../shots/. */
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const ms = Number(process.argv[2] ?? 14000), th2 = process.argv.includes('th2');
const here = path.dirname(new URL(import.meta.url).pathname), out = process.env.SHOT_OUT ?? path.join(here, '..', 'shots'); fs.mkdirSync(out, { recursive: true });
const lock = path.join(os.tmpdir(), 'turn-and-show-browser.lock'), sleep = (t) => new Promise((r) => setTimeout(r, t));
for (let i = 0; ; i++) { try { fs.mkdirSync(lock); break; } catch { try { if (Date.now() - fs.statSync(lock).mtimeMs > 180000) fs.rmdirSync(lock); } catch {} if (i > 600) throw new Error('browser busy'); await sleep(1000); } }
let chrome; const done = () => { try { chrome?.kill(); } catch {} try { fs.rmdirSync(lock); } catch {} }; process.on('exit', done);
try {
  const bin = os.homedir() + '/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-x64/chrome-headless-shell';
  const port = 9400 + (process.pid % 300), dir = fs.mkdtempSync(os.tmpdir() + '/cbb');
  chrome = spawn(bin, ['--headless', '--no-sandbox', `--remote-debugging-port=${port}`, '--user-data-dir=' + dir, 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 80 && !t; i++) { await sleep(250); try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'); } catch {} }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); let id = 0; const wait = new Map(); const errs = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) wait.get(m.id)?.(m.result ?? m.error); else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description?.slice(0, 400)); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errs.push(m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 400)); };
  const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.value;
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1380, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'file://' + path.join(here, '..', 'board.html') }); for (let i = 0; i < 160 && !(await ev('!!window.__ready')); i++) await sleep(250);
  if (th2) await ev('document.body.classList.add("th2")');
  await sleep(600); await ev('window.__still=true;window.__replay()'); await sleep(ms);
  const secs = JSON.parse(await ev('JSON.stringify([...document.querySelectorAll("section")].map(s=>{const b=s.getBoundingClientRect();return{id:s.id,y:b.top+scrollY,h:b.height}}))'));
  const full = JSON.parse(await ev('JSON.stringify({h:document.documentElement.scrollHeight,over:[...document.querySelectorAll(".rowp")].filter(r=>r.scrollWidth>r.clientWidth+2).map(r=>r.previousElementSibling.textContent+" "+r.scrollWidth+">"+r.clientWidth)})'));
  await send('Emulation.setDeviceMetricsOverride', { width: 1380, height: Math.ceil(full.h), deviceScaleFactor: 1, mobile: false }); await sleep(800);
  for (const s of secs) { const parts = Math.ceil(s.h / 1700); for (let k = 0; k < parts; k++) { const d = (await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: s.y + k * 1700, width: 1380, height: Math.min(1700, s.h - k * 1700), scale: 1 } })).data; fs.writeFileSync(path.join(out, `board-${s.id}-${k + 1}${th2 ? '-th2' : ''}.png`), Buffer.from(d, 'base64')); } }
  console.log('sections', secs.map((s) => `${s.id}:${Math.round(s.h)}`).join(' '), '\nrows that scroll sideways:', full.over.join(' | ') || 'none');
  if (errs.length) console.log('PAGE ERRORS:\n' + [...new Set(errs)].join('\n'));
  ws.close();
} finally { done(); }
process.exit(0);
