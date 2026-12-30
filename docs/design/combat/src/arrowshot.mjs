/**
 * Pictures of the playing board:  node playshot.mjs <out.png> <width> <height> <js to run> [ms,ms,…] [clip selector]
 * Runs the script in the page, then takes a picture at each time. One browser at a time on this machine (a lock folder).
 */
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const [out, w, h, js, times = '600', sel = ''] = process.argv.slice(2);
const here = path.dirname(new URL(import.meta.url).pathname), lock = path.join(os.tmpdir(), 'turn-and-show-browser.lock');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; ; i++) { try { fs.mkdirSync(lock); break; } catch { try { if (Date.now() - fs.statSync(lock).mtimeMs > 180000) fs.rmdirSync(lock); } catch {} if (i > 600) throw new Error('browser busy'); await sleep(1000); } }
let chrome; const done = () => { try { chrome?.kill(); } catch {} try { fs.rmdirSync(lock); } catch {} };
process.on('exit', done); process.on('SIGINT', () => process.exit(1)); process.on('SIGTERM', () => process.exit(1));
try {
  const bin = os.homedir() + '/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-x64/chrome-headless-shell';
  const port = 9400 + (process.pid % 300), dir = fs.mkdtempSync(os.tmpdir() + '/cbt');
  chrome = spawn(bin, ['--headless', '--no-sandbox', `--remote-debugging-port=${port}`, '--user-data-dir=' + dir, 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 80 && !t; i++) { await sleep(250); try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'); } catch {} }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); let id = 0; const wait = new Map(); const errs = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) wait.get(m.id)?.(m.result ?? m.error); else if (m.method === 'Runtime.exceptionThrown') errs.push(JSON.stringify(m.params.exceptionDetails).slice(0, 400)); };
  const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: false }); if (r.exceptionDetails) errs.push(JSON.stringify(r.exceptionDetails).slice(0, 400)); return r.result?.value; };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: Number(w), height: Number(h), deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__still=true' });
  await send('Page.navigate', { url: 'file://' + path.join(here, '..', 'arrows.html') }); for (let i = 0; i < 120 && !(await ev('!!window.__ready')); i++) await sleep(250);
  await sleep(300);
  await ev(js); const t0 = Date.now(), shots = [];
  for (const ms of times.split(',').map(Number)) {
    await sleep(Math.max(0, ms - (Date.now() - t0)));
    const clip = sel ? JSON.parse(await ev(`JSON.stringify((()=>{const b=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return{x:b.left+scrollX,y:b.top+scrollY,width:b.width,height:b.height,scale:1}})())`)) : undefined;
    shots.push((await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, ...(clip ? { clip } : {}) })).data);
  }
  if (shots.length === 1) fs.writeFileSync(out, Buffer.from(shots[0], 'base64'));
  else {
    await send('Page.navigate', { url: 'about:blank' });
    await send('Emulation.setDeviceMetricsOverride', { width: 4000, height: 2400, deviceScaleFactor: 1, mobile: false });
    await send('Page.setDocumentContent', { frameId: (await send('Page.getFrameTree')).frameTree.frame.id, html: '<body style="margin:0;background:#555"><div id="r" style="display:inline-flex;gap:6px;padding:6px">' + shots.map((s) => `<img src="data:image/png;base64,${s}">`).join('') + '</div></body>' });
    await sleep(500);
    const r = JSON.parse(await ev('JSON.stringify((()=>{const b=document.getElementById("r").getBoundingClientRect();return{x:0,y:0,width:b.width,height:b.height,scale:1}})())'));
    fs.writeFileSync(out, Buffer.from((await send('Page.captureScreenshot', { format: 'png', clip: r })).data, 'base64'));
  }
  console.log('wrote', out); if (errs.length) console.log('PAGE ERRORS:\n' + [...new Set(errs)].join('\n'));
  ws.close();
} finally { done(); }
process.exit(0);
