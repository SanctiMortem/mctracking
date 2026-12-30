/**
 * PREVIEW ONLY, never merged. Pictures of the real table at combat moments:
 *   (`--only drag`: lines and cards dragged with the mouse. `--size 320x568+a3+b2+c`: only those pictures.)
 *   node preview/shoot.mjs [--tag today] [--size 375x812,320x568,375x812@es] [--short] [--only a,b] [--now] [--art 0]
 * Waits until the machine is calm (1-minute load under 20; --now skips), parks app/api/_middleware.ts, starts Expo web on a
 * free port, takes the pictures into preview/shots/<tag>/, then stops everything and puts the file back, also on failure.
 */
import { board, stats } from './stats.mjs';
import { CLOCK, lane } from './lane.mjs';
import { mana } from './mana.mjs';
import { spawn, execSync } from 'node:child_process'; import fs from 'node:fs'; import net from 'node:net'; import os from 'node:os'; import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1] ?? d; };
const tag = opt('tag', 'today'), sizes = opt('size', '375x812').split(','), only = opt('only', 'a,b').split(','), art = opt('art', '1');
const MAX = Number(opt('load', '20'));
const out = path.join(root, 'preview', 'shots', tag); fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (...x) => console.log(new Date().toTimeString().slice(0, 8), ...x);
const NODE_BIN = path.dirname(process.execPath);

const mid = path.join(root, 'app/api/_middleware.ts'), parked = path.join(os.tmpdir(), 'combat-preview-middleware.ts');
const lock = path.join(os.tmpdir(), 'turn-and-show-browser.lock');
let server, chrome, locked = false, beat, profile;
const kill = (p) => { if (p?.pid) { try { process.kill(-p.pid, 'SIGKILL'); } catch {} } };
let cleaned = false;
const clean = () => {
  if (cleaned) return; cleaned = true;
  kill(chrome); kill(server); clearInterval(beat);
  if (!fs.existsSync(mid) && fs.existsSync(parked)) { fs.copyFileSync(parked, mid); fs.rmSync(parked); }
  if (locked) { try { fs.rmdirSync(lock); } catch {} }
  if (profile) { try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} }
};
process.on('exit', clean);
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit(1));
process.on('uncaughtException', (e) => { console.error('FAILED', e); process.exit(1); });
process.on('unhandledRejection', (e) => { console.error('FAILED', e); process.exit(1); });

// A run that was killed outright left the file parked.
if (!fs.existsSync(mid) && fs.existsSync(parked)) fs.copyFileSync(parked, mid);
if (!args.includes('--now')) for (let i = 0; os.loadavg()[0] > MAX; i++) { if (i % 20 === 0) say(`load ${os.loadavg()[0].toFixed(1)}, waiting`); await sleep(15_000); }
say(`load ${os.loadavg()[0].toFixed(1)}, starting`);

const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const envFile = [path.join(root, '.env.local'), path.resolve(root, '../../..', '.env.local')].find((f) => fs.existsSync(f));
const key = fs.readFileSync(envFile, 'utf8').match(/^EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY=["']?([^"'\n]+)/m)[1];
const port = await freePort();
fs.copyFileSync(mid, parked); fs.rmSync(mid);
const log = fs.openSync(path.join(out, 'server.log'), 'w');
server = spawn('nice', ['-n', '10', process.execPath, path.join(root, 'node_modules/expo/bin/cli'), 'start', '--port', String(port), '--offline', '--max-workers', '2'], {
  cwd: root, detached: true, stdio: ['ignore', log, log],
  env: { ...process.env, PATH: `${NODE_BIN}:${process.env.PATH}`, CI: '1', COMBAT_PREVIEW: '1', EXPO_NO_TELEMETRY: '1', EXPO_NO_DOTENV: '1', BROWSER: 'none', EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: key, DATABASE_URL: 'postgres://preview:preview@127.0.0.1/none' },
});
const base = `http://localhost:${port}`;
let html = '';
for (let i = 0; i < 240 && !html; i++) { await sleep(1000); if (server.exitCode !== null) throw new Error('Expo stopped: see server.log'); try { const r = await fetch(`${base}/auth?combat=b`); html = await r.text(); if (!r.ok) throw new Error(`server answers ${r.status}: ${html.slice(0, 400)}`); } catch (e) { if (/server answers/.test(e.message)) throw e; } }
const src = html.match(/src="([^"]+\.bundle[^"]*)"/)?.[1]?.replace(/&amp;/g, '&');
if (!src) throw new Error(`No bundle in the page: ${html.slice(0, 400)}`);
say('server up, bundling'); const t0 = Date.now();
const bundle = await fetch(new URL(src, base), { signal: AbortSignal.timeout(1_500_000) }); const code = await bundle.text();
if (!bundle.ok) throw new Error(`Bundle ${bundle.status}: ${code.slice(0, 1500)}`);
say(`bundled in ${Math.round((Date.now() - t0) / 1000)} s, ${(code.length / 1e6).toFixed(1)} MB`);

// One browser at a time on this machine.
for (let i = 0; !locked; i++) { try { fs.mkdirSync(lock); locked = true; } catch { try { if (Date.now() - fs.statSync(lock).mtimeMs > 180_000) fs.rmdirSync(lock); } catch {} if (i > 900) throw new Error('browser busy'); await sleep(1000); } }
beat = setInterval(() => { try { const n = new Date(); fs.utimesSync(lock, n, n); } catch {} }, 30_000);
profile = fs.mkdtempSync(path.join(os.tmpdir(), 'combat-'));
const cport = await freePort();
chrome = spawn(os.homedir() + '/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-x64/chrome-headless-shell', ['--headless', '--no-sandbox', ...(process.env.DPR ? [`--force-device-scale-factor=${process.env.DPR}`] : []), `--remote-debugging-port=${cport}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', detached: true });
let t; for (let i = 0; i < 120 && !t; i++) { await sleep(250); try { t = (await (await fetch(`http://127.0.0.1:${cport}/json`)).json()).find((x) => x.type === 'page'); } catch {} }
if (!t) throw new Error('No browser');
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let onEvent = () => {}; let id = 0; const wait = new Map(); let errs = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data); onEvent(m); if (m.id) { wait.get(m.id)?.(m.result ?? m); wait.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description?.slice(0, 700)); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errs.push(m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 500)); };
const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(`page: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`); return r.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
// public/index.html (the landing page) stands in for the app's own page: the browser gets a bare one with the bundle.
const bare = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>preview</title><style>html,body{height:100%}body{margin:0;overflow:hidden}#root{display:flex;height:100%;flex:1}</style></head><body><div id="root"></div><script src="${src}" defer></script></body></html>`;
onEvent = (m) => { if (m.method === 'Fetch.requestPaused') void send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }], body: Buffer.from(bare).toString('base64') }); };
await send('Fetch.enable', { patterns: [{ urlPattern: `${base}/auth*`, resourceType: 'Document' }] });
if (only.includes('lane')) await send('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{const add=()=>{const s=document.createElement('style');s.textContent='#error-toast,#error-overlay{display:none!important}';document.documentElement.appendChild(s)};document.documentElement?add():document.addEventListener('DOMContentLoaded',add)})()` });

const taken = []; const MEASURE = fs.readFileSync(path.join(root, 'preview/measure.js'), 'utf8');
for (const spec of sizes) {
  const [size, ...wanted] = spec.split('+'), [dims, lang = 'en'] = size.split('@'), [width, height] = dims.split('x').map(Number);
  // `@es`: in Spanish; that and --short stop at the picks (a, a2, a3, b, b2).
  const short = lang !== 'en' || args.includes('--short');
  // (The large card: at the pixels the device itself has, 3 on a phone, 2 on an iPad and an SE.)
  // (DPR: the browser itself starts at it. Only pretended, it rounds a 1.5-point line to 2 and a half-point edge to 1.)
  const dpr = process.env.DPR ? +process.env.DPR : only.includes('big') && width < 820 && height !== 667 ? 3 : 2;
  const insets = height < 500 ? '0,21' : width >= 700 ? '24,20' : height < 700 ? '20,0' : '44,34';
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: false });
  const shot = async (name) => { if (wanted.length && !wanted.includes(name.split('-')[0])) return; fs.writeFileSync(path.join(out, `${size}-${name}.json`), await ev(MEASURE)); const f = path.join(out, `${size}-${name}.png`); fs.writeFileSync(f, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); taken.push(f); say('wrote', path.relative(root, f), '|', await ev('__tp.where()'), '| lane:', await ev('(document.querySelector(\'[data-testid="combat-lane"]\')?.innerText ?? "none").replace(/\\n+/g, " / ")'), '| padlock:', await ev('!!document.querySelector(\'[data-testid="split-locked"]\')')); };
  const click = async (x, y) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) { await send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 }); await sleep(60); } };
  const picks = () => ev('JSON.stringify(document.querySelector(\'[data-testid="pick-buttons"]\')?.innerText ?? "") + document.querySelectorAll(\'[data-testid^="attack-frame"]\').length + document.body.innerText.length');
  /** A finger on a card of the board (the nth of that name at that seat); by hand when nothing can reach it. */
  const tap = async (seat, name, n = 0) => {
    const iid = await ev(`__tp.find(${seat}, ${JSON.stringify(name)})[${n}]`), r = await ev(`__tp.rectOf(${JSON.stringify(iid)})`);
    const before = await picks();
    if (r?.free) { await click(r.x, r.y); await sleep(500); }
    const moved = (await picks()) !== before;
    say(`tap ${name} (seat ${seat})`, r ? `${Math.round(r.w)}x${Math.round(r.h)} at ${Math.round(r.x)},${Math.round(r.y)}${r.free ? '' : ' COVERED'}` : 'NOT DRAWN', moved ? 'finger' : 'no change seen');
    // The lane may hold the only copy a finger reaches.
    if (!r?.free && (await ev(`!!document.querySelector('[data-testid="lane-card-${iid}"]')`))) { await press(`[data-testid="lane-card-${iid}"]`); await sleep(500); return; }
    if (!r?.free) { say('  tapped directly instead:', await ev(`__tp.tapDirect(${JSON.stringify(iid)})`)); await sleep(500); }
  };
  const press = async (sel, last = true) => { const r = await ev(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(sel)})].at(${last ? -1 : 0});if(!b)return null;const q=b.getBoundingClientRect();return{x:q.x+q.width/2,y:q.y+q.height/2,t:b.innerText}})()`); if (!r) return say('no button', sel), false; say('press', JSON.stringify(r.t)); await click(r.x, r.y); return true; };
  const open = async (m) => {
    errs = [];
    await send('Page.navigate', { url: 'about:blank' });
    await send('Page.navigate', { url: `${base}/auth?combat=${m}&insets=${insets}&art=${art}&lang=${lang}` });
    let up = false;
    for (let i = 0; i < 240 && !up; i++) { await sleep(500); up = await ev('!!window.__tp && !!document.querySelector(\'[data-testid="table-wrap"]\')').catch(() => false); }
    if (!up) { fs.writeFileSync(path.join(out, 'failed.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); throw new Error(`Table not drawn for ${m}. Errors:\n${[...new Set(errs)].join('\n')}\n${await ev('document.body.innerText.slice(0,800)')}`); }
    // The cards' pictures, and the table's own opening moves.
    for (let i = 0; i < 40; i++) { await sleep(500); if (await ev('[...document.images].every((x)=>x.complete)')) break; }
    await sleep(4000);
  };
  if (only.includes('a')) {
    await open('a'); await shot('a-attackers-asked');
    await tap(0, 'Serra Angel'); await tap(0, 'Colossal Dreadmaw'); await sleep(1200); await shot('a2-two-attackers-picked');
    // The lane: what is lifted is sent at a person. The Dreadmaw goes back down first, so each goes at its own opponent.
    if (await ev('!!document.querySelector(\'[data-testid="combat-lane"]\')')) {
      const place = async (seat) => { await press(`[data-testid="lane-place-p${seat}"]`); await sleep(500); };
      await tap(0, 'Colossal Dreadmaw'); await place(1);
      await tap(0, 'Colossal Dreadmaw'); await place(2);
      await sleep(1200); await shot('a3-sent-at-two-opponents');
    }
  }
  if (only.includes('b')) {
    await open('b'); await shot('b-blockers-asked');
    await tap(0, 'Serra Angel'); await tap(1, 'Wind Drake');
    await tap(0, 'Grizzly Bears'); await tap(1, 'Boggart Brute');
    await sleep(1200); await shot('b2-two-blockers-tapped');
    if (short) continue;
    await tap(0, 'Centaur Courser'); await tap(1, 'Boggart Brute'); await sleep(800);
    await press('[data-testid="pick-buttons"] [role="button"], [data-testid="pick-buttons"] button');
    for (let i = 0; i < 20 && (await ev('__tp.asked(0)')); i++) await sleep(300);
    await sleep(2500); await shot('c-blocks-declared');
    for (let i = 0; i < 4; i++) { const p = await ev('__tp.game.snap.stack.priority'); if (p === 0 || p === null) break; await ev(`__tp.act(${p}, { kind: "pass", seat: ${p} })`); await sleep(300); }
    await sleep(1500); await shot('c2-your-priority-before-damage');
    say('after damage:', await ev('__tp.after()'));
    await sleep(900); await shot('d1-damage-just-dealt'); await sleep(4000); await shot('d-after-damage');
  }

  /**
   * A drag by real mouse events (pressed, moved in steps, held, released), saying what the page shows at each step.
   * `to`: a selector of the page, or a point. The picture is taken while the button is down.
   */
  const drag = async (label, seat, name, to, pics) => {
    const iid = await ev(`__tp.find(${seat}, ${JSON.stringify(name)})[0]`), r = await ev(`__tp.rectOf(${JSON.stringify(iid)})`);
    if (!r) return say(`DRAG ${label}: ${name} not drawn`);
    const end = typeof to === 'string' ? await ev(`(()=>{const e=document.querySelector(${JSON.stringify(to)});if(!e)return null;const b=e.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2}})()`) : to;
    if (!end) return say(`DRAG ${label}: no target ${to}`);
    const look = async (when) => say(`  ${when}:`, await ev(`(()=>{const n=(x)=>Math.round(x*10)/10,b=(e)=>{if(!e)return null;const r=e.getBoundingClientRect();return n(r.x)+','+n(r.y)+' '+n(r.width)+'x'+n(r.height)};
      const th=document.querySelector('[data-testid="aim-thread"]'),tip=th?.nextElementSibling,c=__tp.view.cards[${JSON.stringify(iid)}],host=__tp.elementOf(${JSON.stringify(iid)}),lc=document.querySelector('[data-testid="lane-card-${iid}"]');
      return JSON.stringify({thread:b(th),threadOpacity:th&&getComputedStyle(th).opacity,tip:b(tip),card:b(host),state:c?.pos,zone:Object.entries(__tp.view.players[0].zones).find(([,l])=>Array.isArray(l)&&l.includes(${JSON.stringify(iid)}))?.[0]??null,ghosts:document.querySelectorAll('[data-testid="zone-pop"]').length,asked:__tp.asked(0),laneCard:b(lc),inPlace:lc?.closest('[data-testid^="lane-place-"]')?.dataset.testid??null,inFight:lc?.closest('[data-testid^="lane-fight-"]')?.dataset.testid??null,bar:(document.querySelector('[data-testid="combat-pick"]')?.innerText??'').replace(/\\s+/g,' ')})})()`));
    const mouse = (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: type === 'mouseMoved' ? 0 : 1 });
    say(`DRAG ${label}: ${name} (${iid}) from ${r.x.toFixed(1)},${r.y.toFixed(1)}${r.free ? '' : ' COVERED'} to ${end.x.toFixed(1)},${end.y.toFixed(1)}`);
    await look('before');
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y, button: 'none', buttons: 0 }); await sleep(60);
    await mouse('mousePressed', r.x, r.y); await sleep(40);
    const far = Math.hypot(end.x - r.x, end.y - r.y), STEPS = 14;
    for (let i = 1; i <= STEPS; i++) {
      await mouse('mouseMoved', r.x + ((end.x - r.x) * i) / STEPS, r.y + ((end.y - r.y) * i) / STEPS); await sleep(25);
      if (i === Math.ceil((20 / far) * STEPS)) { await sleep(1000); await look(`after ${Math.round((far * i) / STEPS)} points`); }
    }
    await sleep(500); await look('held at the end'); if (pics) await shot(`${pics}-mid`);
    await mouse('mouseReleased', end.x, end.y); await sleep(1500); await look('after release'); if (pics) await shot(`${pics}-after`);
  };
  const laneCard = async (seat, name) => `[data-testid="lane-card-${await ev(`__tp.find(${seat}, ${JSON.stringify(name)})[0]`)}"]`;
  // (`--only drag3`: the attack, the card not asked about, the block.)
  if (only.includes('drag3')) {
    await open('a');
    await drag('attack, onto Beto', 0, 'Serra Angel', '[data-testid="lane-place-p2"]', 'a2drag');
    await drag('attack, not a creature (Sol Ring), up to Ana', 0, 'Sol Ring', '[data-testid="lane-place-p1"]', 'a2notasked');
    await open('b');
    await drag('block, onto Colossal Dreadmaw', 0, 'Grizzly Bears', await laneCard(1, 'Colossal Dreadmaw'), 'bdrag');
  }
  if (only.includes('mana')) await mana({ size, open, ev, say, click, shot, sleep });
  // (`--only panel`: is the piles panel shut for a line, and open for a card on the move?)
  if (only.includes('panel')) {
    await open('a'); await drag('attack, onto Beto', 0, 'Serra Angel', '[data-testid="lane-place-p2"]', 'a2drag');
    await open('b'); await drag('block, onto Colossal Dreadmaw', 0, 'Grizzly Bears', await laneCard(1, 'Colossal Dreadmaw'), 'bdrag');
    await open('m'); await drag('main phase, to an empty spot', 0, 'Savannah Lions', { x: 270, y: 522 }, 'maindrag');
  }
  // (`--only e`: combat damage divided in the lane. Every step a real click; what the page shows is said after each.)
    const now = async (when) => { const x = await ev(`(()=>{const T=(s)=>(document.querySelector(s)?.innerText??'').replace(/\\s+/g,' ').trim(),b=document.querySelector('[data-testid="combat-lane-band"]')?.getBoundingClientRect();
      return{at:T('[data-testid^="lane-total-"]')||(document.querySelector('[data-testid="combat-lane"]')?.innerText??'').split('\\n').slice(0,2).join(' '),numbers:[...document.querySelectorAll('[data-testid^="lane-amount-"]')].map((e)=>e.innerText).join(' / '),bar:T('[data-testid="damage-ask"]'),buttons:[...document.querySelectorAll('[data-testid="damage-buttons"] [role="button"]')].map((e)=>e.innerText.replace(/\\s+/g,' ')+(e.getAttribute('aria-disabled')==='true'||e.disabled?' (closed)':'')).join(' | '),sheet:!!document.querySelector('[data-testid="prompt-minimise"]'),band:b?Math.round(b.y*10)/10+' to '+Math.round(b.bottom*10)/10+' ('+Math.round(b.height*10)/10+')':'none',bottom:T('[data-testid="bottom-bar"]')}})()`); say(`  ${when}:`, JSON.stringify(x)); return x; };
    const part = async (k, of = '') => {
      const r = await ev(`(()=>{const e=document.querySelector('[data-testid^="lane-part-${of}"][data-testid$="-${k}"]');if(!e)return null;const b=e.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2,at=document.elementFromPoint(x,y);let o=at;while(o&&!o.dataset?.testid)o=o.parentElement;return{x,y,t:e.getAttribute('aria-label'),free:e.contains(at),over:o?.dataset.testid??at?.tagName}})()`);
      if (!r) return say(`  part ${k}: not on screen`), false;
      if (!r.free) say(`  part ${k} COVERED at its middle by ${r.over}`);
      await click(r.x, r.y); await sleep(350); await now(`clicked part ${k} (${r.t})`); return true;
    };
    const button = async (words) => {
      const r = await ev(`(()=>{const e=[...document.querySelectorAll('[role="button"],button')].filter((x)=>x.getBoundingClientRect().width&&x.innerText.replace(/\\s+/g,' ').trim().startsWith(${JSON.stringify(words)})).at(-1);if(!e)return null;const b=e.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;return{x,y,free:e.contains(document.elementFromPoint(x,y))}})()`);
      if (!r) return say(`  no button "${words}"`), false;
      say(`  click "${words}"${r.free ? '' : ' COVERED'}`); await click(r.x, r.y); await sleep(500); return true;
    };
    const toQuestion = async (m = 'e') => {
      await open(m); await now('blocks declared, nothing asked');
      return async () => {
        // Gabo goes on with the bar's own button, the others pass on their phones.
        await button('Next step'); if ((await ev('__tp.game.snap.stack.priority')) === 0) { say('  the button did not pass; passed directly'); await ev('__tp.act(0, { kind: "pass", seat: 0 })'); }
        for (let i = 0; i < 6 && !(await ev('__tp.asked(0)')); i++) { const p = await ev('__tp.game.snap.stack.priority'); if (p === null) break; await ev(`__tp.act(${p}, { kind: "pass", seat: ${p} })`); await sleep(300); }
        await sleep(1500); if (!(await ev('__tp.asked(0) && __tp.game.question?.kind === "divide"'))) throw new Error('The division was not reached: ' + (await ev('__tp.where()'))); return now('the question is open');
      };
    };
  if (only.includes('e')) {
    let go = await toQuestion(); await shot('e0-blocks-before-the-question');
    await go(); await shot('e1-question-open');
    await part(1); await part(1); await shot('e2-two-more-on-the-second');
    for (let i = 0; i < 6 && !(await ev('!!document.querySelector(\'[data-testid="damage-lethal"]\')')); i++) if (!(await part(2))) break;
    await shot('e3-lethal-first');
    await button('Deal damage'); await now('clicked the closed "Deal damage"');
    await button('Start over'); await now('after Start over'); await sleep(2000); await now('two seconds later');
    // Dealt as tapped, not as it opened.
    go = await toQuestion(); await go(); await part(1); await part(1); await button('Deal damage'); await sleep(900); await shot('e4a-just-dealt'); await sleep(4000); await now('after Deal damage'); await shot('e4-after');
    say('  the game:', await ev('__tp.where()'), '| left on the battlefield: ' + await ev(`JSON.stringify([[0,'Colossal Dreadmaw'],[1,'Hill Giant'],[1,'Goblin']].map(([s,n])=>n+' x'+__tp.find(s,n).length))`));
    // The old sheet, in a fresh game: one point from Ana to the Goblin there, and back to the lane.
    const sheet = async (when) => say(`  the sheet, ${when}:`, await ev('[...document.querySelectorAll("[aria-label]")].map((e)=>e.getAttribute("aria-label")).filter((t)=>/^(Hill Giant|Goblin|Ana).*: \\d+$/.test(t)&&true).join(" / ")'));
    const step = async (who, way) => { await press(`[aria-label^="${who}"][aria-label$="${way} 1"]`); await sleep(400); await sheet(`${who} ${way} 1`); };
    go = await toQuestion(); await go();
    await press('[data-testid="damage-list"]'); await sleep(1200); await sheet('opened'); await step('Ana', 'minus'); await step('Goblin', 'plus'); await shot('elist-the-sheet');
    await press('[data-testid="prompt-minimise"]'); await sleep(1500); await now('"Table": back'); await shot('elist-back-on-the-lane');
    // And left with a point not given to anyone.
    await press('[data-testid="damage-list"]'); await sleep(1200); await sheet('opened again'); await step('Ana', 'minus');
    await press('[data-testid="prompt-minimise"]'); await sleep(1500); await now('"Table" with one point short'); await shot('eshort-back-one-short');
    await part(1); 
  }
  // (`--only two`: two attackers, each blocked by two, divided in one question; then through the list.)
  if (only.includes('two')) {
    const left = async () => say('  the game:', await ev('__tp.where()'), '| left:', await ev(`JSON.stringify([[0,'Colossal Dreadmaw'],[0,'Centaur Courser'],[1,'Hill Giant'],[1,'Goblin'],[1,'Wind Drake'],[1,'Boggart Brute']].map(([s,n])=>n+' x'+__tp.find(s,n).length))`));
    const sheetSays = async (when) => say(`  the sheet, ${when}:`, await ev(`(()=>{const m=document.querySelector('[data-testid="prompt-minimise"]');if(!m)return 'not open';return [...document.querySelectorAll('[aria-label]')].map((e)=>e.getAttribute('aria-label')).filter((t)=>/^.+: \\d+$/.test(t)&&!/^(Hand|Library)/.test(t)).join(' / ')+' || '+(m.parentElement?.innerText??'').replace(/\\s+/g,' ')})()`));
    let go = await toQuestion('t'); await shot('two0-blocks-before-the-question'); await go(); await shot('two1-question-open');
    const courser = await ev(`__tp.find(0, 'Centaur Courser')[0]`);
    await part(1, courser + '-'); await part(1, courser + '-'); await shot('two2-two-taps-on-the-second-attacker');
    await button('Deal damage'); await sleep(900); await shot('two3a-just-dealt'); await sleep(4000); await now('after Deal damage'); await shot('two3-after'); await left();
    go = await toQuestion('t'); await go(); await press('[data-testid="damage-list"]'); await sleep(1200); await now('List'); await sheetSays('first'); await shot('two4-list-first-sheet');
    await button('Deal combat damage'); await sleep(1500); await now('answered in the first sheet'); await sheetSays('second'); await shot('two5-what-comes-next');
    if (await ev(`!!document.querySelector('[data-testid="prompt-minimise"]')`)) await button('Deal combat damage'); else await button('Deal damage');
    await sleep(1500); await now('answered the second'); await shot('two6-then'); await left();
    // Taps made on the lane before the list is opened: are they in the sheet, and still on the lane after?
    go = await toQuestion('t'); await go(); const dread = await ev(`__tp.find(0, 'Colossal Dreadmaw')[0]`);
    await part(1, dread + '-'); await part(1, courser + '-'); await press('[data-testid="damage-list"]'); await sleep(1200); await sheetSays('after one tap on each attacker'); await shot('two7-list-after-taps');
    await press('[data-testid="prompt-minimise"]'); await sleep(1500); await now('"Table": back'); await shot('two8-back-on-the-lane');
  }
  /**
   * (`--only seq`: Gabo attacks, Ana blocks, until his main phase is back. s: empty hands; h: everybody holds a useless card.)
   * A frame every 300 ms, kept when it differs; and what the page says, looked at every 50 ms, kept when it changes.
   * Ana is the script, the same in every run: 1.5 s to say her blocks, 0.7 s for a pass. Gabo presses (real clicks) 2.5 s after something waits on him.
   */
  if (only.includes('seq')) for (const m of ['s', 'h']) {
    await open(m);
    const card = async (n) => tap(0, n);
    await card('Centaur Courser'); await card('Grizzly Bears'); await press('[data-testid="lane-place-p1"]'); await sleep(1200);
    await ev(`(()=>{const T=(s)=>(document.querySelector(s)?.innerText??'').replace(/\\s+/g,' ').trim();
      const look=()=>({step:(document.body.innerText.match(/(?:Your|Ana's) turn \\d+ · [^\\n]+/)??[''])[0],lane:document.querySelector('[data-testid="combat-lane"]')?T('[data-testid="combat-lane"]')||'(empty)':'none',laneCards:[...document.querySelectorAll('[data-testid^="lane-card-"]')].map((e)=>{const c=__tp.view.cards[e.dataset.testid.slice(10)];return c?__tp.view.defs[c.defId].name:'?'}).join(', '),band:Math.round(document.querySelector('[data-testid="combat-lane-band"]')?.getBoundingClientRect().height??0)>20,line:T('[data-testid="event-line"]')||T('[data-testid="combat-pick"]'),show:T('[data-testid="show-words"]')||T('[data-testid="show-aim"]'),sheet:document.querySelector('[data-testid="prompt-minimise"]')?(document.querySelector('[data-testid="prompt-minimise"]').parentElement.innerText).replace(/\\s+/g,' '):'',bottom:T('[data-testid="bottom-bar"]'),life:__tp.view.players.map((p)=>p.life).join('/')});
      window.__log=[];let last='';window.__t0=performance.now();window.__watch=setInterval(()=>{const x=look(),k=JSON.stringify(x);if(k!==last){last=k;window.__log.push({t:Math.round(performance.now()-window.__t0),...x})}},50)})()`);
    const seq = (name) => path.join(out, `${m === 's' ? 'empty-hands' : 'cards-in-hand'}-${name}`), frames = [];
    const frame = async (ms) => { const data = (await send('Page.captureScreenshot', { format: 'png' })).data; if (frames.at(-1)?.data !== data) frames.push({ ms, data }); };
    await frame(-1);
    await ev('window.__t0=performance.now()'); const t0 = Date.now(), at = () => Date.now() - t0, did = (x) => say(`  +${at()} ms: ${x}`);
    await button('Attack with'); did('pressed "Attack with"');
    let home = 0, ana = 0, gabo = 0, end = 0, done = false;
    const players = (async () => {
      while (!done) {
        const g = JSON.parse(await ev(`JSON.stringify({ana:__tp.asked(1)?'blocks':__tp.game.snap.stack.priority===1?'pass':null,mine:__tp.asked(0)||(__tp.game.snap.stack.priority===0&&__tp.game.t.step!=='main2'),step:__tp.game.t.step,others:[2,3].includes(__tp.game.snap.stack.priority)?__tp.game.snap.stack.priority:null})`));
        if (g.ana) { ana ||= Date.now(); if (Date.now() - ana > (g.ana === 'blocks' ? 1500 : 700)) { if (g.ana === 'blocks') { await ev(`void __tp.game.anaBlocksBy([['Wind Drake','Centaur Courser']])`); did('Ana blocks the Courser with her Wind Drake (script)'); } else { await ev('__tp.act(1,{kind:"pass",seat:1})'); did('Ana passes (script)'); } ana = 0; } } else ana = 0;
        if (g.others !== null) { await ev(`__tp.act(${g.others},{kind:"pass",seat:${g.others}})`); did(`seat ${g.others} passes (script)`); }
        if (g.mine) { gabo ||= Date.now(); if (Date.now() - gabo > 2500) { const words = await ev(`(()=>{const v=[...document.querySelectorAll('[role="button"]')].filter((e)=>e.getBoundingClientRect().width).map((e)=>e.innerText.replace(/\\s+/g,' ').trim());return v.find((t)=>/^Deal combat damage/.test(t))??v.find((t)=>/^Answer/.test(t))??v.find((t)=>/^Next step/.test(t))??''})()`); if (words) { await button(words.slice(0, 18)); did(`Gabo pressed "${words}" (real click)`); } else did('Gabo is waited for, but no button is on screen'); gabo = 0; } } else gabo = 0;
        if (g.step === 'main2') home ||= Date.now();
        await sleep(40);
      }
    })();
    // (Every 150 ms in the two seconds after the damage.)
    for (let next = t0 + 300; !done; next = Math.max(next + (home && Date.now() < home + 2200 ? 150 : 300), Date.now())) {
      let w; while ((w = next - Date.now()) > 0) { if (home && Date.now() < home + 200) next = Math.min(next, Date.now() + 40); await sleep(Math.min(40, Math.max(0, w))); }
      await frame(at()); if (home) end ||= home + 7000; if ((end && Date.now() > end) || at() > 30_000) done = true;
    }
    await players;
    const log = JSON.parse(await ev('clearInterval(window.__watch),JSON.stringify(window.__log)'));
    fs.writeFileSync(seq('log.json'), JSON.stringify(log, null, 1));
    say(`  back in main 2 at +${home ? home - t0 : '?'} ms; ${frames.length} frames differ`);
    for (const f of frames) { const file = seq(`${f.ms < 0 ? '00000-before' : String(f.ms).padStart(5, '0')}.png`); fs.writeFileSync(file, Buffer.from(f.data, 'base64')); taken.push(file); }
    for (const x of log) console.log('   ', JSON.stringify(x));
    // What the line of the last combat opens, if it is still there.
    if (await press('[data-testid="event-line"] [role="button"]', false)) { await sleep(1200); const f = seq('zz-the-line-tapped.png'); fs.writeFileSync(f, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); taken.push(f); say('  the line tapped:', await ev(`(document.querySelector('[data-testid="combat-row"]')?.parentElement?.innerText??'no combat panel').replace(/\\s+/g,' ').slice(0,400)`)); }
    // All frames on one page.
    const each = frames.map((f) => `<figure style="margin:6px;display:inline-block;font:22px sans-serif;color:#fff"><img src="data:image/png;base64,${f.data}" width="300"><figcaption>${f.ms < 0 ? 'before' : `+${f.ms} ms`}</figcaption></figure>`);
    for (let p = 0; p * 10 < each.length; p++) {
      const page = path.join(profile, 'p.html'); fs.writeFileSync(page, `<body style="margin:0;background:#333">${each.slice(p * 10, p * 10 + 10).join('')}</body>`);
      await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1400, deviceScaleFactor: 1, mobile: false }); await send('Page.navigate', { url: `file://${page}` }); await sleep(1500);
      fs.writeFileSync(seq(`sheet-${p + 1}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    }
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false });
  }
  // (`--only lane [--scenes 1,2]`: the new combat lane's motion and words, lane.mjs.)
  if (only.includes('stats')) await stats({ size, width, height, insets, base, ev, send, say, sleep, out, taken });
  if (only.includes('lane')) { const scenes = opt('scenes', '1,2,2c,3,4,5,few,path').split(','); await lane({ size, width, height, open, ev, send, say, press, button, tap, click, out, sleep, taken, profile, want: (n) => scenes.includes(n) }); }
  // (`--only big`: the card read large from the panel's picture, from the stack, and a face-down one of Ana's.)
  if (only.includes('big')) {
    const png = async (name, clip) => { const f = path.join(out, `${size}-${name}.png`); fs.writeFileSync(f, Buffer.from((await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) })).data, 'base64')); taken.push(f); };
    // What the large view is on screen: the sheet, the card, its picture's own pixels, words cut or outside, what scrolls.
    const look = () => ev(`(()=>{const sc=[...document.querySelectorAll('[data-testid="sheet-scroll"]')].at(-1);if(!sc)return null;const sheet=sc.parentElement,r=(e)=>{const b=e.getBoundingClientRect();return{x:+b.x.toFixed(1),y:+b.y.toFixed(1),w:+b.width.toFixed(1),h:+b.height.toFixed(1)}};
      const s=r(sheet),imgs=[...sc.querySelectorAll('img')].map((i)=>({...r(i),natural:i.naturalWidth+'x'+i.naturalHeight,done:i.complete&&i.naturalWidth>0,kind:(i.src.match(/\\/(small|normal|large)\\//)??[,'other'])[1]}));
      const words=[...sheet.querySelectorAll('[dir="auto"]')].filter((e)=>e.innerText&&!e.querySelector('[dir="auto"]')).map((e)=>({t:e.innerText.replace(/\\s+/g,' ').slice(0,130),...r(e),cut:e.scrollHeight>e.clientHeight+1||e.scrollWidth>e.clientWidth+1}));
      const x=[...sheet.querySelectorAll('[role="button"],button')].find((e)=>e.innerText.trim()==='✕');const v=r(sc);
      return{sheet:s,above:s.y,x:x?r(x):null,imgs,words,cut:words.filter((w)=>w.cut).map((w)=>w.t),outside:words.filter((w)=>w.x<s.x-1||w.x+w.w>s.x+s.w+1).map((w)=>w.t),view:v,content:sc.scrollHeight,firstWordsUnderCard:words.filter((w)=>w.y>=v.y&&w.y+w.h<=v.y+v.h+1).map((w)=>w.t),card:r(sc.querySelector('img')?.parentElement??sc.firstElementChild.firstElementChild.firstElementChild),text:sheet.innerText.replace(/\\s+/g,' ')}})()`);
    const report = (what, o) => { if (!o) return say(`  ${what}: NOT OPEN`); say(`  ${what}: sheet ${o.sheet.w}x${o.sheet.h} at ${o.sheet.x},${o.sheet.y} | card ${o.card.w}x${o.card.h} at ${o.card.x},${o.card.y} | pictures ${JSON.stringify(o.imgs)} | needs ${Math.round(o.card.w * dpr)} px across | close ${JSON.stringify(o.x)} | scroll: shows ${o.view.h} of ${o.content} | cut ${JSON.stringify(o.cut)} | outside ${JSON.stringify(o.outside)} | words on screen ${JSON.stringify(o.firstWordsUnderCard)} | all: ${o.text.slice(0, 700)}`); };
    const ends = async (what, again) => {
      const o = await look(); if (!o) return;
      if (o.content > o.view.h + 2) { await ev(`(()=>{const s=[...document.querySelectorAll('[data-testid="sheet-scroll"]')].at(-1);s.scrollTop=1e5})()`); await sleep(500); await png(`${what}-scrolled-down`); }
      if (o.x) { await click(o.x.x + o.x.w / 2, o.x.y + o.x.h / 2); await sleep(900); say(`  ${what}: the close pressed, now`, (await look()) ? 'STILL OPEN' : 'closed', '| card panel:', await ev(`!!document.querySelector('[data-testid="focus-panel"]')`)); } else say('  no close found');
      await again(); await sleep(900); const p = await look(); if (!p) return say(`  ${what}: did not open again`);
      const at = [width / 2, p.above / 2]; say(`  ${what}: a tap above the sheet at ${at.map(Math.round)}, the strip is ${p.above} high,`); await click(...at); await sleep(900);
      say(`    now`, (await look()) ? 'STILL OPEN' : 'closed', '| card panel:', await ev(`!!document.querySelector('[data-testid="focus-panel"]')`));
    };
    const picture = async () => { const b = await ev(`(()=>{const b=document.querySelector('[data-testid="focus-picture"]')?.getBoundingClientRect();return b?{x:b.x+b.width/2,y:b.y+b.height/2,w:b.width}:null})()`); if (!b) return say('  no picture to tap'); say(`  tap the picture (${b.w} wide)`); await click(b.x, b.y); };
    const parts = size === '375x812' ? ['land', 'stack', 'down'] : size === '375x667' ? ['land', 'stack'] : ['land'];
    if (parts.includes('land')) {
      await open('g');
      const r = await ev(`__tp.rectOf(__tp.find(0,'Plains').at(-1))`);
      say('long press on Plains', JSON.stringify(r)); const m = (type, buttons) => send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: type === 'mouseMoved' ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
      await m('mouseMoved', 0); await m('mousePressed', 1); await sleep(800); await m('mouseReleased', 0); await sleep(1500);
      say('  the panel:', await ev(`(document.querySelector('[data-testid="focus-panel"]')?.innerText??'not open').replace(/\\s+/g,' ').slice(0,200)`)); await png('land1-panel');
      await picture(); await sleep(200); report('land after 0.2 s', await look()); await sleep(3500); report('land', await look()); await png('land2-large');
      const o = await look(); if (o?.card) await png('land3-the-card-close-up', { x: o.card.x, y: o.card.y + o.card.h * 0.5, width: o.card.w, height: o.card.h * 0.5, scale: 1 });
      await ends('land4', picture);
    }
    if (parts.includes('stack')) {
      await open('g'); await ev('void __tp.game.castBig()'); await sleep(2500); await png('stack0-on-the-stack');
      const item = async () => { await press('[data-testid="event-stack-item"]'); };
      await item(); await sleep(3500); report('stack', await look()); await png('stack1-large');
      const o = await look(); if (o?.card) await png('stack2-the-words-close-up', { x: o.card.x, y: o.card.y + o.card.h * 0.55, width: o.card.w, height: o.card.h * 0.45, scale: 1 });
      await ends('stack3', item);
    }
    if (parts.includes('down')) {
      await open('g'); const iid = await ev(`__tp.find(1,'Vampire Nighthawk')[0]`), r = await ev(`__tp.rectOf('${iid}')`); say("tap Ana's face-down card", JSON.stringify(r)); await click(r.x, r.y); await sleep(1500); await png('down1-panel');
      say('  what this phone was sent of it:', await ev(`JSON.stringify([__tp.view.cards['${iid}'].defId,__tp.view.defs[__tp.view.cards['${iid}'].defId]?.name??null])`));
      await picture(); await sleep(2500); const o = await look(); report('face down', o); await png('down2-large');
      say('  names it in the large view:', /nighthawk|vampire|lifelink|deathtouch/i.test(o?.text ?? '') ? 'YES' : 'no', '| card pictures in it:', o?.imgs.length);
      await ends('down3', picture);
    }
  }
  // (`--only skull`: the mark for "it dies" while dividing; and the stop after Ana's attackers are declared.)
  if (only.includes('skull')) {
    const crop = async (name, x, y, w, h, scale) => { const f = path.join(out, `${size}-${name}.png`); fs.writeFileSync(f, Buffer.from((await send('Page.captureScreenshot', { format: 'png', clip: { x, y, width: w, height: h, scale } })).data, 'base64')); taken.push(f); };
    const box = (sel) => ev(`(()=>{const b=document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect();return b?{x:b.x,y:b.y,w:b.width,h:b.height}:null})()`);
    const lines = (sel) => ev(`JSON.stringify([...document.querySelectorAll(${JSON.stringify(sel)})].map((e)=>{const r=document.createRange();r.selectNodeContents(e);const q=[...r.getClientRects()].filter((c)=>c.width),b=e.getBoundingClientRect(),cs=getComputedStyle(e);return{text:e.innerText,needs:[e.scrollWidth,e.scrollHeight],has:[e.clientWidth,e.clientHeight],words:Math.round(Math.max(...q.map((c)=>c.right))-Math.min(...q.map((c)=>c.left))),rows:new Set(q.map((c)=>Math.round(c.bottom/4))).size,clamp:cs.webkitLineClamp}}))`);
    const go = await toQuestion('t'); await go(); await sleep(800);
    await shot('skull1-dividing');
    const lane = await box('[data-testid="combat-lane"]'), bar = await box('[data-testid="damage-ask"]');
    await crop('skull2-lane-numbers', 0, lane.y + 85, 330, 62, 5); await crop('skull3-bar', 0, bar.y, bar.w, bar.h, 4);
    say('  skulls:', await ev(`(async()=>{await document.fonts.ready;return JSON.stringify({font:[...document.fonts].filter((f)=>/ionicons/i.test(f.family)).map((f)=>f.family+' '+f.status),marks:[...document.querySelectorAll('[data-testid^="lane-dies-"],[data-testid="damage-hint"] *')].map((e)=>{const c=getComputedStyle(e),p=getComputedStyle(e.parentElement),b=e.getBoundingClientRect(),q=e.parentElement.getBoundingClientRect();return{where:e.dataset.testid??'hint',code:e.textContent.codePointAt(0)?.toString(16),font:c.fontFamily,size:c.fontSize,color:c.color,numberSize:p.fontSize,numberColor:p.color,box:[b.x,b.y,b.width,b.height].map((v)=>+v.toFixed(1)),numberBox:[q.x,q.y,q.width,q.height].map((v)=>+v.toFixed(1))}})})})()`));
    say('  hint:', await lines('[data-testid="damage-hint"]'));
    await open('r'); await sleep(800); await shot('stop1-attackers-declared');
    const line = await box('[data-testid="event-line"]'), bottom = await box('[data-testid="bottom-bar"]');
    await crop('stop2-line-and-buttons', 0, line.y, 375, bottom.y + bottom.h - line.y, 4);
    say('  the line:', await lines('[data-testid="event-line"] [dir="auto"]')); say('  the buttons:', await lines('[data-testid="bottom-bar"] [role="button"] [dir="auto"]'));
  }
  // (`--only title`: the bar of the two-attacker division.)
  if (only.includes('title')) { const go = await toQuestion('t'); await go(); await shot('title-two-attackers'); say('  the bar:', await ev(`JSON.stringify([...document.querySelectorAll('[data-testid="damage-ask"] *')].filter((e)=>!e.children.length&&e.innerText).map((e)=>[e.innerText,'needs '+e.scrollWidth,'has '+e.clientWidth]))`)); }
  // (`--only touch`: a tap of 80 ms while the lane is held after the damage: on a card of Gabo's board, on a card in the lane; and the same board tap with nothing held.)
  if (only.includes('touch')) for (const [what, held] of [['board', true], ['lane', true], ['board', false]]) {
    await open('s'); const name = `touch-${what}-${held ? 'held' : 'nothing-held'}`;
    await tap(0, 'Centaur Courser'); await tap(0, 'Grizzly Bears'); await press('[data-testid="lane-place-p1"]'); await sleep(1200);
    await button('Attack with'); await sleep(1500);
    await ev(`(()=>{window.__hits=[];for(const t of ['mousedown','mouseup','click'])document.addEventListener(t,(e)=>{const c=e.target.closest?.('[aria-label]');window.__hits.push(Math.round(performance.now()-window.__s)+' ms: '+t+' on '+(c?.getAttribute('aria-label')??e.target.tagName).slice(0,60)+' | lane '+(document.querySelector('[data-testid="combat-lane"]')?'on':'off'))},true);window.__band=[];const s=performance.now();let l='';const f=()=>{const b=Math.round(document.querySelector('[data-testid="combat-lane-band"]')?.getBoundingClientRect().height??0),k=b+'|lane '+!!document.querySelector('[data-testid="combat-lane"]')+', card open '+!!document.querySelector('[data-testid="focus-panel"]');if(k!==l){l=k;window.__band.push([Math.round(performance.now()-s),k])}requestAnimationFrame(f)};f();window.__s=s})()`);
    await ev(`void __tp.game.anaBlocksBy([['Wind Drake','Centaur Courser']])`); await sleep(held ? 350 : 4000);
    const at = JSON.parse(await ev(what === 'lane' ? `JSON.stringify((()=>{const i=[...document.querySelectorAll('[data-testid^="lane-card-"]')].map((e)=>[e,__tp.view.cards[e.dataset.testid.slice(10)]]).find(([e,c])=>__tp.view.defs[c.defId].name==='Centaur Courser');if(!i)return null;const b=i[0].getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2}})())` : `JSON.stringify((()=>{const b=__tp.rectOf(__tp.find(0,'Serra Angel')[0]);return{x:b.x,y:b.y}})())`));
    if (!at) { say(`  ${name}: the lane is not there`); continue; }
    say(`  ${name}: pressing at`, JSON.stringify(at), '| lane on:', await ev(`!!document.querySelector('[data-testid="combat-lane"]')`), '| ms since the blocks:', await ev('Math.round(performance.now()-window.__s)'));
    const m = (type) => send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
    await m('mouseMoved'); await m('mousePressed'); await sleep(80); await m('mouseReleased');
    await sleep(60); await shot(`${name}-1-right-after`); await sleep(1000); await shot(`${name}-2-a-second-later`);
    say('   what was hit:', await ev('JSON.stringify(window.__hits)')); say('   lane (ms since the blocks, height|on):', await ev('JSON.stringify(window.__band.filter((x,i,a)=>i<2||i>a.length-3||x[1].split("|")[1]!==a[i-1][1].split("|")[1]))'));
    say('   on screen:', await ev(`JSON.stringify([...document.querySelectorAll('[data-testid]')].map((e)=>e.dataset.testid).filter((t)=>/focus|panel/.test(t)).slice(0,8))+' '+document.body.innerText.replace(/\\s+/g,' ').slice(-260)`));
  }
  if (only.includes('drag') && size === '375x812') {
    await open('a');
    await drag('attack, onto Beto', 0, 'Serra Angel', '[data-testid="lane-place-p2"]', 'a2drag');
    await drag('attack, not a creature (Sol Ring), up to Ana', 0, 'Sol Ring', '[data-testid="lane-place-p1"]', 'a2notasked');
    await open('b');
    await drag('block, onto Colossal Dreadmaw', 0, 'Grizzly Bears', await laneCard(1, 'Colossal Dreadmaw'), 'bdrag');
    await drag('block refused, no flying, onto Wind Drake', 0, 'Centaur Courser', await laneCard(1, 'Wind Drake'), 'brefused');
    await drag('block, not a creature (Sol Ring), to an empty spot of the board', 0, 'Sol Ring', { x: 60, y: 480 }, 'bnotasked');
    await press('[data-testid="pick-buttons"] [role="button"], [data-testid="pick-buttons"] button');
    for (let i = 0; i < 20 && (await ev('__tp.asked(0)')); i++) await sleep(300);
    await sleep(2000);
    await drag('blocks declared, nobody asked, to an empty spot', 0, 'Savannah Lions', { x: 40, y: 500 }, 'cheld');
    await open('m');
    await drag('main phase, to an empty spot', 0, 'Savannah Lions', { x: 270, y: 522 }, 'maindrag');
  }
  if (errs.length) say(`page errors at ${size}:\n` + [...new Set(errs)].slice(0, 12).join('\n---\n'));
}
if (only.includes('stats')) await board({ ev, send, say, sleep, out, taken });
ws.close(); clean();
say('done'); console.log(taken.join('\n'));
process.exit(0);
