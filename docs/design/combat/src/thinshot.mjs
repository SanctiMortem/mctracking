/**
 * Stills of the thinner arrows, for the owner's pick:  node thinshot.mjs <out folder>
 * Each option on the two busy cases (a full lane with eight arrows, a spell with six), at phone size and 3 pixels a point,
 * plus one sheet per case with all four side by side. "today" carries the sizes of the build. One browser at a time.
 */
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
export const OPTIONS = {
  today: {},
  A: { sw: 2, ol: 1, oa: 0.5, hl: 10, hw: 8, notch: 3, hs: 1, ha: 0.6, fs: 11, fw: 600, lh: 14, pad: 4, ba: 1 },
  B: { sw: 1.5, ol: 0.5, oa: 0.65, hl: 9, hw: 7, notch: 2.5, hs: 0.5, ha: 0.7, fs: 10, fw: 600, lh: 14, pad: 3, ba: 0.75 },
  C: { sw: 1, ol: 0.5, oa: 0.65, hl: 9, hw: 5, notch: 1.8, hs: 0.5, ha: 0.7, fs: 10, fw: 500, lh: 13, pad: 3, ba: 0.55 },
};
const CASES = { 'full-lane': ['eight', 3500], 'six-target-spell': ['six', 2300] };
const out = process.argv[2]; if (!out) throw new Error('out folder'); fs.mkdirSync(out, { recursive: true });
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
  const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true }); if (r.exceptionDetails) errs.push(JSON.stringify(r.exceptionDetails).slice(0, 400)); return r.result?.value; };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 1000, deviceScaleFactor: 3, mobile: false });
  await send('Page.navigate', { url: 'file://' + path.join(here, '..', 'arrows.html') }); for (let i = 0; i < 120 && !(await ev('!!window.__ready')); i++) await sleep(250);
  const shots = {};
  for (const [name, [scene, ms]] of Object.entries(CASES)) for (const [o, sizes] of Object.entries(OPTIONS)) {
    await ev(`window.__arrow=${JSON.stringify(sizes)};window.__go('c','${scene}',2,'tray','final')`); await sleep(ms);
    const clip = JSON.parse(await ev(`JSON.stringify((()=>{const b=document.querySelector('.ph.ar').getBoundingClientRect();return{x:b.left+scrollX,y:b.top+scrollY,width:b.width,height:b.height,scale:1}})())`));
    const data = (await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip })).data;
    fs.writeFileSync(path.join(out, `${name}-${o}.png`), Buffer.from(data, 'base64')); (shots[name] ??= []).push([o, data]);
  }
  await send('Page.navigate', { url: 'about:blank' });
  await send('Emulation.setDeviceMetricsOverride', { width: 1700, height: 900, deviceScaleFactor: 2, mobile: false });
  for (const [name, list] of Object.entries(shots)) {
    const html = '<body style="margin:0;background:#0b0e13;font:600 15px/20px -apple-system,sans-serif;color:#e8ecf4"><div id="r" style="display:inline-flex;gap:14px;padding:14px">' + list.map(([o, s]) => `<div><div style="margin:0 0 8px">${o === 'today' ? 'Today' : 'Option ' + o}</div><img width="375" src="data:image/png;base64,${s}"></div>`).join('') + '</div></body>';
    await send('Page.setDocumentContent', { frameId: (await send('Page.getFrameTree')).frameTree.frame.id, html }); await sleep(700);
    const r = JSON.parse(await ev('JSON.stringify((()=>{const b=document.getElementById("r").getBoundingClientRect();return{x:0,y:0,width:b.width,height:b.height,scale:1}})())'));
    fs.writeFileSync(path.join(out, `${name}-side-by-side.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png', clip: r })).data, 'base64'));
  }
  console.log('wrote', fs.readdirSync(out).join(' ')); if (errs.length) console.log('PAGE ERRORS:\n' + [...new Set(errs)].join('\n'));
  ws.close();
} finally { done(); }
process.exit(0);
