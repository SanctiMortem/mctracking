/**
 * PREVIEW ONLY. The new combat lane's motion and words (`--only lane`). The page's clock is ours (CLOCK): stopped at the
 * press and stepped 1/60 s at a time, so a frame "at 320 ms" is the app's own animation at 320 ms, however busy the machine.
 */
import fs from 'node:fs'; import path from 'node:path';
import { wide } from './wide.mjs';
import { show } from './show.mjs';
import { highlights } from './hl.mjs';
import { numbers } from './numbers.mjs';
import { menus, MENUS } from './menus.mjs';
import { sayings } from './say.mjs';
import { paying } from './pay.mjs';
import { story } from './story.mjs';
import { pile } from './pile.mjs';
import { hurt } from './hurt.mjs';
import { arrows } from './arrows.mjs';

export const CLOCK = `(()=>{const P=performance,pn=P.now.bind(P),nR=window.requestAnimationFrame.bind(window),nI=window.setInterval.bind(window),cT=window.clearTimeout.bind(window),cI=window.clearInterval.bind(window),epoch=Date.now()-pn();
let skew=0,froze=null,id=1e6;const v=()=>froze??pn()-skew,q=new Map();P.now=v;Date.now=()=>Math.round(epoch+v());
const add=(fn,ms,every,a)=>{const k=++id;q.set(k,{at:v()+(+ms||0),fn,every,a});return k};
window.setTimeout=(fn,ms,...a)=>add(fn,ms,0,a);window.setInterval=(fn,ms,...a)=>add(fn,ms,Math.max(4,+ms||4),a);
window.clearTimeout=(k)=>{if(!q.delete(k))cT(k)};window.clearInterval=(k)=>{if(!q.delete(k))cI(k)};
const due=()=>{const now=v();for(const [k,t] of [...q].filter(([,t])=>t.at<=now).sort((a,b)=>a[1].at-b[1].at)){if(!q.has(k))continue;if(t.every)t.at=now+t.every;else q.delete(k);try{typeof t.fn==='function'&&t.fn(...t.a)}catch(e){console.error(e)}}};
nI(due,4);window.requestAnimationFrame=(cb)=>nR(()=>cb(v()));
const beat=()=>new Promise((r)=>nR(()=>nR(()=>nR(r))));
window.__clock={stop(){froze=v();return froze},go(){skew=pn()-froze;froze=null},now:v,async to(t,each){while(froze<t){froze=Math.min(t,froze+1000/60);due();each?.();await beat();}await beat();return froze}}})()`;

/** Runs in the page: what the lane looks like now. */
const PAGE = `(()=>{const n=(x)=>Math.round(x*10)/10,id=(s)=>document.querySelector('[data-testid="'+s+'"]'),box=(e)=>e&&e.getBoundingClientRect(),T=(e)=>(e?.innerText??'').replace(/\\s+/g,' ').trim();
const dim=(e)=>{let o=1;for(let x=e;x&&x!==document.body;x=x.parentElement)o*=+getComputedStyle(x).opacity;return n(o*10)/10};
window.__others=()=>{const g=__tp.game,s=g.snap,p=s.pending;if((window.__stackOnly&&!s.stack.items.length&&!p)||(window.__turnMost&&g.t.turn>window.__turnMost)||window.__still||(window.__anaThinks&&g.t.step==='combat_damage'))return;if(p&&p.seat>0){if(window.__blocks&&p.seat===1&&p.kind==='combat'){const b=window.__blocks;window.__blocks=null;g.anaBlocksBy(b)}else if(!window.__ask)__tp.act(p.seat,{kind:'answer',seat:p.seat,answer:[]})}else if(!p&&s.stack.priority>0)__tp.act(s.stack.priority,{kind:'pass',seat:s.stack.priority})};
window.__hold=()=>{window.__mine=__tp.view.players[0].zones.battlefield.map((i)=>({i,e:__tp.elementOf(i)})).filter((c)=>c.e);window.__new=[];window.__mo?.disconnect();window.__mo=new MutationObserver((l)=>{for(const m of l)for(const x of [...m.addedNodes,...m.removedNodes])window.__new.push(([...m.addedNodes].includes(x)?'+':'-')+(x.dataset?.testid??x.nodeName))});window.__mo.observe(id('pane-mine'),{childList:true,subtree:true});window.__was=null};
window.__look=()=>{const lane=id('combat-lane'),h=id('lane-hairline'),light=h&&lane.querySelector('svg')?.closest('[style*="transform"]'),sh=box(id('split-handle')),th=id('pane-theirs');
  const far=[...document.querySelectorAll('[data-testid^="lane-card-"],[data-testid="combat-lane"] [aria-label]')].filter((e)=>e.querySelector('img')||/^lane-card/.test(e.dataset.testid??'')).map((e)=>{const b=box(e);return{who:(e.getAttribute('aria-label')??'?').split(',')[0],x:n(b.x),y:n(b.y),w:n(b.width),o:dim(e)}});
  const mine=(window.__mine??[]).map((c)=>{const b=box(c.e);return[c.i,c.e.isConnected,n(b.x),n(b.y),n(b.width),dim(c.e)]});const was=window.__was;window.__was??=mine;
  const dimmed=was?mine.filter((m,k)=>m[5]!==was[k][5]).length:0,moved=was?mine.filter((m,k)=>m.slice(1,5).join()!==was[k].slice(1,5).join()).length:0,d=was?Math.max(0,...mine.map((m,k)=>Math.abs(m[3]-was[k][3]))):0,wide=was?Math.max(0,...mine.map((m,k)=>Math.abs(m[4]-was[k][4]))):0;
  return{band:(()=>{const e=id('turn-mine');if(!e)return null;const b=box(e),l=box(id('split-line'));return{fromTheLine:l&&n(b.y-(l.y+l.height/2)),y:n(b.y),h:n(b.height),o:dim(e)}})(),open:!!lane?.getAttribute('aria-label'),lane:!!lane,line:sh&&n(sh.y+sh.height/2),mineTop:n(box(id('pane-mine')).y),upper:h&&n(box(h).y),upperSeen:h&&dim(h),light:light&&n(box(light).height),lightSeen:light&&dim(light),theirBoard:dim(th),track:T(id('step-track'))||null,trackSeen:id('step-track')&&dim(id('step-track')),far,mineMoved:moved,mineDim:dimmed,mineBy:n(d),mineWider:n(wide),nodes:window.__new?.length??0}};
window.__words=()=>({step:(document.body.innerText.match(/(?:Your|Ana's|Beto's) turn[^\\n]*/)??[''])[0],strip:T(id('lane-says'))||T(id('combat-pick'))||T(id('event-line')),track:id('step-track')?T(id('step-track'))+' | '+id('step-track').getAttribute('aria-label'):null,bar:[...(id('bottom-bar')?.querySelectorAll('[role="button"]')??[])].filter((e)=>box(e).width).map((e)=>T(e)+(e.getAttribute('aria-disabled')==='true'?' (off)':'')).filter(Boolean),note:T(id('lane-note')),lane:T(id('combat-lane'))||'none',
  cut:[...document.querySelectorAll('[data-testid="combat-lane"] [dir="auto"],[data-testid="lane-says"] [dir="auto"],[data-testid="combat-pick"] [dir="auto"],[data-testid="bottom-bar"] [dir="auto"]')].filter((e)=>e.innerText&&(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+2)).map(T)});})()`;

export async function lane({ size, width, height, open, ev, send, say, press, button, tap, click, out, sleep, taken, profile, want: asks }) {
  const IPAD = ['c1', '6', '7', 'band', '1', '4', '2c', 'path', 'pathlate', 'wide1', 'wide7', 'wide2', 'wide3', 'wide4', 'wide5', 'wide6', 'wide7d', 'wide7n', 'wide8', 'wide9', 'ways'], want = (x) => asks(x) && (width < 700 || height < 500 || IPAD.includes(x)) && (height !== 812 || !asks('rest') || ['lock', 'sheet'].includes(x));
  const real = size.split('x')[1], strips = [], grids = [];
  const grab = async () => (await send('Page.captureScreenshot', { format: 'png' })).data;
  const keep = (name, data) => { const f = path.join(out, `real-${real}-${name}.png`); fs.writeFileSync(f, Buffer.from(data, 'base64')); taken.push(f); };
  const start = async (m) => { await open(m); await ev(PAGE); await ev('window.__still=true,window.__ask=false,window.__anaThinks=false,window.__blocks=null,__hold()'); };
  const words = async (what) => say(`  ${what}:`, JSON.stringify(await ev('__words()')));
  /** What stands where: pictures against the hairline, the track, the names, the totals; the line in the table; the corner. */
  const MEASURE = `(()=>{const n=(x)=>Math.round(x*10)/10,R=(e)=>{const r=e.getBoundingClientRect();return{x:n(r.x),y:n(r.y),r:n(r.right),b:n(r.bottom),w:n(r.width)}},q=(s)=>document.querySelector('[data-testid="'+s+'"]'),l=__look(),up=l.upper,lane=q('combat-lane'),seen=(e)=>{for(let x=e;x&&x!==document.body;x=x.parentElement)if(+getComputedStyle(x).opacity<.3)return false;return e.getBoundingClientRect().width>0};
    const hit=(a,b)=>a.x<b.r-.5&&b.x<a.r-.5&&a.y<b.b-.5&&b.y<a.b-.5;
    const leaf=(re,root=document)=>[...root.querySelectorAll('div,span')].filter((e)=>seen(e)&&re.test((e.innerText??'').replace(/\\s+/g,' ').trim())&&![...e.children].some((c)=>re.test((c.innerText??'').replace(/\\s+/g,' ').trim()))).map((e)=>({t:e.innerText.replace(/\\s+/g,' ').trim(),...R(e)}));
    const pics=[...document.querySelectorAll('[data-testid^="stage-card-"]')].filter(seen).map((e)=>{const i=e.dataset.testid.slice(11).split('@')[0];return{seat:__tp.view.cards[i]?.controller,...R(e.querySelector('img')??e)}}).filter((c)=>c.seat>0&&up!=null&&c.y<up);
    const rows={};for(const c of pics)(rows[c.seat+'/'+Math.round(c.y)]??=[]).push(c);let shows=[];for(const [k,v] of Object.entries(rows)){v.sort((a,b)=>a.x-b.x);if(v.length>1){const st=v.slice(1).map((c,i)=>c.x-v[i].x);shows.push(k+': '+v.length+' of '+v[0].w+', '+n(Math.min(...st))+' apart')}}
    const track=q('step-track')&&R(q('step-track')),lands=leaf(/^\\d+ lands? up$/),totals=leaf(/^(\\d+ at \\w+|At you \\d+)( \\+ All)?$/),names=leaf(/^(Ana|Beto|Caro) \\d+$/,lane??document),pill=q('turn-label')&&{t:q('turn-label').innerText,...R(q('turn-label'))},theirs=R(q('pane-theirs')),mine=R(q('pane-mine')),nm=q('their-name')&&seen(q('their-name'))&&R(q('their-name')),wt=q('whole-table')&&R(q('whole-table'));
    const chips=q('step-track')?[...q('step-track').querySelectorAll('div')].filter((e)=>e.innerText&&!e.children.length).map((e)=>({t:e.innerText,...R(e)})):[],panel=leaf(/^⚔? ?Combat · /);
    return{line:l.line,table:n(mine.b-theirs.y),lineInTable:n(l.line-theirs.y),upper:up,pictures:pics.length,smallest:pics.length?Math.min(...pics.map((c)=>c.w)):null,lowestPicture:pics.length?Math.max(...pics.map((c)=>c.b)):null,picturesOverTheHairline:pics.filter((c)=>c.b>up+.5).length,rows:shows,trackOn:{lands:track?lands.filter((x)=>hit(x,track)).length:null,pictures:track?pics.filter((x)=>hit(x,track)).length:null,names:track?names.filter((x)=>hit(x,track)).length:null},totals:totals.map((x)=>x.t),totalsOnPictures:totals.filter((x)=>pics.some((c)=>hit(c,x))).length,totalsOnTrack:track?totals.filter((x)=>hit(x,track)).length:null,pill,pillOnNames:pill?names.filter((x)=>hit(x,pill)).length:null,link:wt,name:nm,linkOnName:!!(wt&&nm&&hit(wt,nm)),track:chips.map((c)=>c.t+' '+c.x+'-'+c.r).join(' | '),oldPanel:panel.length}})()`.replace(/\\\\/g,'\\');
  const measure = async (what) => say(`  MEASURED, ${what}:`, JSON.stringify(await ev(MEASURE).catch((e) => String(e).slice(0, 200))));
  const still = async (name, what) => { const d = await grab(); keep(`still-${name}`, d); await words(what); await measure(what);
    if (width >= 700) say('  sizes:', JSON.stringify(await ev(`(()=>{const w=[...document.querySelectorAll('[data-testid^="stage-card-"]')].map((e)=>Math.round((e.querySelector('img')??e).getBoundingClientRect().width*10)/10),b=(s)=>{const e=document.querySelector('[data-testid="'+s+'"]');if(!e)return null;const r=e.getBoundingClientRect();return[r.y,r.height].map(Math.round)},l=__look();return{pictures:w.length,narrowest:Math.min(...w),widest:Math.max(...w),line:l.line,ofTheScreen:Math.round(l.line/innerHeight*1000)/10,theirs:b('pane-theirs'),mine:b('pane-mine'),upper:l.upper}})()`))); };
  /** From here the clock is stepped until `until`, then the frames are taken from that moment. */
  const film = async (name, act, until, marks, again) => {
    await ev('__clock.stop()'); const before = await grab(); await ev('__hold(),void __look()');
    say(`FILM ${name}: before`, JSON.stringify(await ev('(({far,...x})=>x)(__look())')));
    const t = await ev('__clock.now()'); await act(); await ev('window.__still=false');
    let at = t, from = null, last = t;
    while (at < t + 15000) {
      at = await ev(`__clock.to(${at}+1000/60,__others)`);
      if (await ev(until)) { from = at; break; }
      if (again && at - last > 2500) { last = at; await again(); }
    }
    if (from === null) { say(`  NOT REACHED: ${await ev('__tp.where()')}`); await ev('__clock.go()'); return keep(`${name}-not-reached`, await grab()); }
    say(`  begins ${Math.round(from - t)} ms after the press (page clock, others answer at once)`);
    const frames = [['before', before]], samples = [];
    const t0 = from; const all = [...new Set([...marks, ...Array.from({ length: 33 }, (_, i) => i * 50)])].sort((a, b) => a - b);
    for (const ms of all) {
      if (ms) await ev(`__clock.to(${t0 + ms},__others)`);
      samples.push([ms, await ev('__look()')]);
      if (marks.includes(ms)) { const d = await grab(); frames.push([String(ms), d]); keep(`${name}-${String(ms).padStart(4, '0')}`, d); }
    }
    await ev(`__clock.to(${t0 + 3500},__others)`); const s = await ev('__look()'); samples.push(['settled', s]); const d = await grab(); frames.push(['settled', d]); keep(`${name}-settled`, d); keep(`${name}-before`, before);
    for (const [ms, x] of samples) { const { far, ...rest } = x; const o = far.map((c) => `${c.who.slice(0, 9)} ${c.x},${c.y} w${c.w} o${c.o}`); console.log(`    ${String(ms).padStart(7)}: BAND ${JSON.stringify(rest.band)} line ${rest.line} mineTop ${rest.mineTop} upper ${rest.upper} (${rest.upperSeen}) light ${rest.light} (${rest.lightSeen}) board ${rest.theirBoard} track ${rest.track} (${rest.trackSeen}) | mine moved ${rest.mineMoved} by ${rest.mineBy}, wider ${rest.mineWider}, opacity changed ${rest.mineDim}, nodes ${rest.nodes} | ${o.length} cards: ${o.slice(0, 3).join('; ')}`); }
    fs.writeFileSync(path.join(out, `real-${real}-${name}.json`), JSON.stringify(samples, null, 1));
    say('  nodes added or taken in his half:', JSON.stringify(await ev('window.__new.slice(0,30)')));
    await words('settled'); await ev('__clock.go()');
    strips.push([`real-${real}-${name}-${[...marks, 'settled'].join('-')}`, frames.slice(1)]);
  };
  const OPEN = [0, 240, 480, 960], CLOSE = [0, 480, 960];
  const appears = `!!document.querySelector('[data-testid="lane-hairline"]')`, leaves = `!document.querySelector('[data-testid="combat-lane"]')?.getAttribute('aria-label')`;

  /** Until `done` in the page: his own passes by the button, everybody else by the script. */
  const goOn = async (done, label = 'Next step') => { for (let i = 0; i < 24 && !(await ev(done)); i++) { if (!(await ev('__tp.game.snap.pending')) && (await ev('__tp.game.snap.stack.priority')) === 0) (await button(label)) || (await button('Pass')) || (await button('Deal')); else await ev('window.__still=false,window.__ask=false,__others(),window.__still=true'); await sleep(350); } const ok = await ev(done); if (!ok) say('  NOT REACHED:', await ev('__tp.where()')); return ok; };
  const BLOW = `(()=>{const L=document.querySelector('[data-testid="blow-lines"]'),R=(e)=>{const r=e.getBoundingClientRect();return[Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)]},T=(s)=>document.querySelector(s)?.innerText?.replace(/\\s+/g,' ').trim()??'';
    const lines=L?[...L.children].filter((e)=>getComputedStyle(e).opacity!=='0').map((e)=>{const c=e.firstElementChild,g=getComputedStyle(c),m=new DOMMatrix(g.transform);return{long:Math.round(m.a*100)/100,o:Math.round(g.opacity*100)/100,box:R(c)}}).filter((x)=>x.o>0.02&&x.long>0.01):null;
    return{blow:!!L,open:!!document.querySelector('[data-testid="combat-lane"]')?.getAttribute('aria-label'),lines,fell:[...document.querySelectorAll('[data-testid^="lane-fell-"]')].map((e)=>__tp.view.defs[__tp.view.cards[e.dataset.testid.slice(10).split('@')[0]]?.defId]?.name??e.dataset.testid),doors:[...document.querySelectorAll('[data-testid="combat-lane"] [aria-label*="lands"]')].map((e)=>e.innerText.split('\\n')[0]),lives:[...document.querySelectorAll('[data-testid^="player-"]')].map((e)=>e.innerText.replace(/\\s+/g,' ')).slice(0,4),strip:T('[data-testid="lane-says"]')||T('[data-testid="event-line"]')}})()`;
  /** The damage moment, a frame every 100 ms from the first drawing that has it until the lane has closed. */
  const burst = async (name, act, { touch, follow, press } = {}) => {
    if (follow) await ev(TRACK);
    await ev('__clock.stop()'); await ev('__hold(),void __look()'); const t = await ev('__clock.now()'); await act(); await ev('window.__still=false');
    let at = t; while (at < t + 9000 && !(await ev(`!!document.querySelector('[data-testid="blow-lines"]')`))) { at = await ev(`__clock.to(${at}+1000/60,__others)`); if ((at - t) % 2500 < 17 && at - t > 100 && (await ev('__tp.game.snap.stack.priority')) === 0) await button('Next step'); }
    if (!(await ev(`!!document.querySelector('[data-testid="blow-lines"]')`))) { say(`BURST ${name} NOT REACHED: ${await ev('__tp.where()')}`); keep(`${name}-not-reached`, await grab()); return ev('__clock.go()'); }
    say(`BURST ${name}: begins ${Math.round(at - t)} ms after the press`); const frames = [], rows = []; let closed = null, was = '';
    let stood = '';
    for (let ms = 0; ms <= 7000; ms += 50) {
      if (ms) await ev(`__clock.to(${at + ms},__others)`);
      if (press && ms === press.at) { await press.do(); say(`  pressed at ${ms} ms;`, await ev('__tp.where()')); }
      if (follow) {
        const f = await ev(`(()=>{const n=(x)=>Math.round(x*10)/10,op=(e)=>{let o=1;for(let x=e;x&&x!==document.body;x=x.parentElement)o*=+getComputedStyle(x).opacity;return Math.round(o*100)/100},R=(e)=>{const r=e.getBoundingClientRect();return[r.x,r.y,r.right,r.bottom].map(n)},c=__copies(${JSON.stringify(follow.map((x) => x[1]))}),skull=[...document.querySelectorAll('[data-testid^="lane-fell-"],[data-testid^="lane-fading-"]')].map((e)=>[e.dataset.testid.slice(5),op(e)]),pics=[...document.querySelectorAll('[data-testid="combat-lane"] [data-testid^="lane-card-"],[data-testid="combat-lane"] img')].filter((e)=>e.getBoundingClientRect().width>12&&op(e)>.02).map(R),thr=[...document.querySelectorAll('[data-testid="combat-lane"] [data-testid^="lane-through-"]')].map((e)=>{const b=R(e.parentElement);return{n:e.innerText,o:op(e),box:b,onCard:pics.some((p)=>p[0]<b[2]-1&&b[0]<p[2]-1&&p[1]<b[3]-1&&b[1]<p[3]-1)}});return{dead:${JSON.stringify(follow)}.map(([n,i])=>n+' '+((c[i]??[]).map((x)=>x.in+' o'+x.o).join(' & ')||'gone')),skull,thr,lives:__words().bar&&[...document.querySelectorAll('[data-testid="combat-lane"] *')].filter((e)=>!e.children.length&&/^(Ana|Beto|Caro) \\d+$/.test(e.parentElement?.innerText??'')).map((e)=>e.parentElement.innerText).filter((x,k,a)=>a.indexOf(x)===k),bar:__words().bar.slice(-3)}})()`);
        const k = JSON.stringify(f); if (k !== stood) console.log(`      @${ms}: ${k}`); stood = k;
      }
      const b = await ev(BLOW), l = await ev('(({far,...x})=>x)(__look())'); rows.push([ms, b, l]);
      const key = JSON.stringify([b, l.upper, l.line, l.mineMoved, l.mineDim, l.nodes, l.band]); if (key !== was) console.log(`    ${String(ms).padStart(5)}: blow ${b.blow} open ${b.open} lines ${JSON.stringify(b.lines?.map((x) => `${x.long}/${x.o}`))} fell ${b.fell.join(', ') || '-'} | ${b.doors.join(' · ')} | "${b.strip}" | BAND ${JSON.stringify(l.band)} line ${l.line} upper ${l.upper} moved ${l.mineMoved} by ${l.mineBy} opacity ${l.mineDim} nodes ${l.nodes}`); was = key;
      if (touch && ms === touch.at) {
        keep(`${name}-before-tap`, await grab()); say('  touched at', ms, 'ms:', touch.what); await touch.do(); await ev(`__clock.to(${at + ms + 50},__others)`); keep(`${name}-after-tap-50`, await grab()); say('  50 ms later:', JSON.stringify(await ev(BLOW)), await ev('__tp.where()'));
        await ev(`__clock.to(${at + ms + 1500},__others)`); keep(`${name}-after-tap-1500`, await grab()); await words('1500 ms after the touch'); say('  ', await ev('__tp.where()')); return ev('__clock.go()');
      }
      if (ms % 100 === 0) { const d = await grab(); frames.push([String(ms), d]); keep(`${name}-${String(ms).padStart(4, '0')}`, d); }
      if (!b.open && closed === null) { closed = ms; say(`  the lane lets go at ${ms} ms`); }
      if ((closed !== null && ms >= closed + 1100) || (!b.blow && b.open && ms > (follow ? 3400 : 1500))) break;
    }
    if (closed === null) say('  the lane stays open after it');
    fs.writeFileSync(path.join(out, `real-${real}-${name}.json`), JSON.stringify(rows)); say('  nodes in his half:', JSON.stringify(await ev('window.__new.slice(0,30)'))); await words('after it'); await ev('__clock.go()');
    grids.push([`real-${real}-${name}-every-100`, frames]);
  };
  /** A real finger (touch events), for what listens to touches only. */
  const finger = async (x, y) => { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  const count = async (what) => say(`  ${what}: his cards`, JSON.stringify(await ev(`(({mineMoved,mineBy,mineWider,mineDim,nodes,line,upper})=>({mineMoved,mineBy,mineWider,opacityChanged:mineDim,nodes,line,upper,added:window.__new.slice(0,12)}))(__look())`)));

  if (want('1')) {
    await start('m'); await words('his main phase');
    await film('scene1-open', () => button('Next step'), appears, OPEN);
    await film('scene8b-close-no-attack', () => button("Don't attack"), leaves, CLOSE);
  }
  if (want('2')) {
    await start('k'); await still('blocks', 'blocks declared, the attacker');
    await film('scene8-close', () => button('Next step').then((ok) => ok || button('Deal combat')), leaves, CLOSE, async () => { if ((await ev('__tp.game.snap.stack.priority')) === 0) { say('  he is stopped again:'); (await button('Next step')) || (await button('Deal combat')); } });
  }
  const mouse = (type, x, y, down) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !down ? 'none' : 'left', buttons: down ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
  const totals = async (what) => say(`  ${what}:`, JSON.stringify(await ev(`(()=>{const q=(s)=>[...document.querySelectorAll(s)],T=(e)=>e.innerText.replace(/\\s+/g,' ').trim(),b=(e)=>{const r=e.getBoundingClientRect();return Math.round(r.x)+','+Math.round(r.y)+' '+Math.round(r.width*10)/10+'x'+Math.round(r.height*10)/10};
    return{totals:q('[data-testid^="lane-total-"],[data-testid^="lane-all-"]').map(T),mineInLane:q('[data-testid^="lane-card-"]').filter((e)=>__tp.view.cards[e.dataset.testid.slice(10)]?.controller===0).map((e)=>(e.getAttribute('aria-label')??'')+' '+b(e)),bar:q('[data-testid="pile-bar"] [role="button"]').map((e)=>T(e)+' ['+b(e)+']'+(e.getAttribute('aria-disabled')==='true'?' off':'')),refused:q('[data-testid="lane-refused"]').map((e)=>T(e)+' '+b(e))}})()`)));
  /** A creature carried with the mouse to a player's part and let go there; `name`: a picture mid-way and after the drop. */
  const carry = async (what, seat, name) => {
    const iid = await ev(`(()=>{const l=__tp.find(0,${JSON.stringify(what)});return l.find((i)=>__tp.rectOf(i)?.free)??l[0]})()`), r = await ev(`__tp.rectOf('${iid}')`);
    const to = await ev(`(()=>{const e=document.querySelector('[data-testid="lane-place-p${seat}"]');if(!e)return null;const b=e.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height*0.6}})()`);
    if (!r || !to) return say(`CARRY ${what} at p${seat}: card ${!!r}, part ${!!to}`);
    say(`CARRY ${what} at player ${seat}: from ${Math.round(r.x)},${Math.round(r.y)} (${Math.round(r.w)} wide${r.free ? '' : ', COVERED'}) to ${Math.round(to.x)},${Math.round(to.y)}`);
    await mouse('mouseMoved', r.x, r.y); await sleep(60); await mouse('mousePressed', r.x, r.y, true); await sleep(40);
    for (let i = 1; i <= 14; i++) { await mouse('mouseMoved', r.x + ((to.x - r.x) * i) / 14, r.y + ((to.y - r.y) * i) / 14, true); await sleep(30); }
    await sleep(600);
    say('  mid-drag:', JSON.stringify(await ev(`(()=>{const c=document.querySelector('[data-testid="carried-card"]'),b=c?.getBoundingClientRect(),o=(e)=>{let v=1;for(let x=e;x&&x!==document.body;x=x.parentElement)v*=+getComputedStyle(x).opacity;return Math.round(v*100)/100};
      return{carried:b?{x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width*10)/10,h:Math.round(b.height*10)/10,opacity:o(c)}:null,fingerOnCard:!!b&&${to.x}>=b.x&&${to.x}<=b.right&&${to.y}>=b.y&&${to.y}<=b.bottom,line:!!document.querySelector('[data-testid="aim-thread"]'),lit:[...document.querySelectorAll('[data-testid="part-light"]')].map(o),ownPlaceOpacity:(()=>{const e=__tp.elementOf('${iid}');return e?o(e):'not drawn'})()}})()`)));
    if (name) keep(`${name}-mid`, await grab());
    await ev('__clock.stop()'); const t = await ev('__clock.now()'); await mouse('mouseReleased', to.x, to.y);
    await ev(`__clock.to(${t}+280)`); if (name) keep(`${name}-280`, await grab()); await totals('280 ms after the drop');
    await ev('__clock.go()'); await sleep(1300); if (name) keep(`${name}-settled`, await grab()); await totals('settled');
  };
  /** From one of his creatures toward a point (or one of Ana's attackers), by the mouse: held, then let go. */
  const pull = async (what, to, name) => {
    const iid = await ev(`(()=>{const l=__tp.find(0,${JSON.stringify(what)});return l.find((i)=>__tp.rectOf(i)?.free)??l[0]})()`), r = await ev(`__tp.rectOf('${iid}')`);
    const end = typeof to === 'string' ? await ev(`(()=>{for(const i of __tp.find(1,${JSON.stringify(to)})){const e=document.querySelector('[data-testid="lane-card-'+i+'"]');if(e){const b=e.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2}}}return null})()`) : to;
    if (!r || !end) return say(`PULL ${what}: card ${!!r}, end ${!!end}`);
    say(`PULL ${what} from ${Math.round(r.x)},${Math.round(r.y)} (${Math.round(r.w)} wide) to ${typeof to === 'string' ? to : ''} ${Math.round(end.x)},${Math.round(end.y)}`); await ev('__hold(),void __look()');
    await mouse('mouseMoved', r.x, r.y); await sleep(60); await mouse('mousePressed', r.x, r.y, true); await sleep(40);
    for (let i = 1; i <= 14; i++) { await mouse('mouseMoved', r.x + ((end.x - r.x) * i) / 14, r.y + ((end.y - r.y) * i) / 14, true); await sleep(30); }
    await sleep(500); const mid = () => ev(`(()=>{const q=(s)=>document.querySelector('[data-testid="'+s+'"]'),b=(e)=>{if(!e)return null;const r=e.getBoundingClientRect();return[r.x,r.y,r.width,r.height].map((x)=>Math.round(x*10)/10)},th=q('aim-thread'),me=__tp.elementOf('${iid}');return{line:b(th),lineSeen:th&&getComputedStyle(th).opacity,edgeOnHis:b(q('aim-from')),carried:b(q('carried-card')),card:b(me),note:q('lane-note')?.innerText??null}})()`);
    say('  held:', JSON.stringify(await mid())); if (name) keep(`${name}-mid`, await grab());
    await mouse('mouseReleased', end.x, end.y); await sleep(450); if (name) keep(`${name}-450`, await grab()); await words('450 ms after'); await sleep(1300); if (name) keep(`${name}-settled`, await grab()); await words('settled'); await count('since the press');
  };
  if (want('6')) {
    await start('w'); await still('scene4-choosing', 'Ana chooses attackers'); const mid = { x: width / 2, y: await ev('(()=>{const l=__look();return (l.line+l.upper)/2})()') };
    await pull('Grizzly Bears', mid, 'scene4-notyet'); await sleep(1500); await words('3.3 s after');
    await tap(0, 'Grizzly Bears'); await sleep(900); await still('scene4-tap', 'a tap on his Bears while she chooses'); say('  the card view is open:', await ev(`document.body.innerText.includes('Grizzly Bears')`));
    await start('w'); await film('scene4-arrive', () => ev(`void __tp.game.anaAttacksBy([['Wind Drake',0],['Boggart Brute',0],['Colossal Dreadmaw',0],['Goblin',0],['Goblin',0],['Goblin',0],['Goblin',2],['Goblin',2]])`), `document.querySelectorAll('[data-testid^="lane-through-"]').length>0`, [0, 160, 320]);
    await ev('window.__still=true'); await goOn('__tp.asked(0)', 'Pass'); await sleep(1500); await still('scene4-asked', 'he is asked to block'); await count('since the attack');
    await pull('Serra Angel', 'Wind Drake', 'scene4-block'); await pull('Grizzly Bears', 'Wind Drake', 'scene4-refused'); await pull('Grizzly Bears', 'Boggart Brute', 'scene4-menace'); await pull('Centaur Courser', 'Boggart Brute', 'scene4-double');
    await pull('Soldier', 'Goblin', 'scene4-pile'); say('  taps on:', JSON.stringify((await ev('__words()')).bar)); await button('Block'); await sleep(1800); say(await ev('__tp.where()')); await still('scene4-declared', 'his blocks are in');
  }
  if (want('7')) {
    await start('t'); await still('scene6-blocked', 'two attackers, two blockers each'); await goOn('__tp.asked(0)'); await sleep(1500); await still('scene6-asked', 'he divides the damage');
    const parts = () => ev(`[...document.querySelectorAll('[data-testid^="lane-part-"]')].map((e)=>{const b=e.getBoundingClientRect();return e.dataset.testid+' "'+e.innerText.replace(/\\s+/g,' ')+'" '+(e.querySelector('[data-testid^="lane-dies-"]')?'skull ':'')+[b.x,b.y,b.width,b.height].map(Math.round).join(',')})`);
    const list = await parts(); say('  parts:', JSON.stringify(list)); say('  cards in the lane:', JSON.stringify(await ev(`[...document.querySelectorAll('[data-testid^="lane-card-"]')].map((e)=>{const r=e.getBoundingClientRect(),c=__tp.view.cards[e.dataset.testid.slice(10).split('@')[0]];return(c.controller?'her ':'his ')+__tp.view.defs[c.defId].name+' '+[r.x,r.y,r.right,r.bottom].map(Math.round).join()})`))); say('  strip:', await ev(`document.querySelector('[data-testid="combat-pick"],[data-testid="damage-hint"]')?.innerText??''`));
    for (const [k, i] of [[1, 'one'], [0, 'two'], [list.length - 1, 'three']]) { const id = list[k]?.split(' ')[0]; if (!id) continue; await press(`[data-testid="${id}"]`); await sleep(700); say(`  after a tap on ${id}:`, JSON.stringify(await parts())); await words('after'); keep(`scene6-tap-${i}`, await grab()); }
    say('  bar:', JSON.stringify((await ev('__words()')).bar)); await still('scene6-tapped', 'after three taps');
    await button('Start over'); await sleep(600); await words('after Start over'); say('  parts:', JSON.stringify(await parts()));
    await burst('scene7c-divided', async () => (await button('Deal')) || (await button('Confirm')) || (await button('OK')) || (await button('Done')));
  }
  if (want('late')) { await start('o'); await words('empty hands, Ana is asked'); await burst('scene7b-together', () => ev(`void __tp.game.anaBlocksBy([['Hill Giant','Centaur Courser'],['Boggart Brute','Youthful Knight']])`)); }
  if (want('touch')) for (const [name, at] of [['card', 1400], ['button', 1400]]) {
    await start('k'); await burst(`scene7d-touch-${name}`, () => button('Next step'), { touch: { at, what: name, do: async () => {
      const p = name === 'card' ? await ev(`__tp.rectOf(__tp.find(0,'Grizzly Bears')[0])`) : await ev(`(()=>{const b=[...document.querySelectorAll('[data-testid="bottom-bar"] [role="button"]')].filter((e)=>e.getBoundingClientRect().width>60&&e.getAttribute('aria-disabled')!=='true').at(-1),r=b.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2,t:b.innerText}})()`);
      say('  at', JSON.stringify(p)); if (p) await finger(p.x, p.y); } } });
  }
  if (want('2c')) {
    await start('a'); await still('scene2-before', 'before'); await carry('Centaur Courser', 1, 'scene2-card'); await words('settled');
    await carry('Soldier', 2, 'scene2-pile'); await words('settled');
    for (const [id, what] of [['pile-more', 'plus'], ['pile-all', 'all'], ['pile-less', 'less'], ['pile-less', 'less-again']]) { await press(`[data-testid="${id}"]`); await sleep(700); await totals(`after ${what}`); keep(`scene2-pile-${what}`, await grab()); }
    await carry('Soldier', 3, 'scene2-pile-second'); await words('settled');
    await start('x'); await carry('Serra Angel', 1, 'scene2-refused'); await carry('Typhoid Rats', 2, 'scene2-tapped');
  }
  if (want('3')) {
    await start('a'); await still('choosing', 'he chooses attackers');
    await carry('Centaur Courser', 1); await carry('Serra Angel', 2); await carry('Colossal Dreadmaw', 3); await sleep(1500); await still('scene3-three', 'three opponents attacked');
    await button('Attack with'); await sleep(2000); await still('declaredAtk', 'attackers declared, the attacker');
    await button('Next step'); for (let i = 0; i < 12 && !(await ev('__tp.asked(1)')); i++) { await ev('window.__still=false,window.__ask=true,__others()'); await sleep(300); }
    await sleep(1500); say('  asked:', await ev('__tp.where()')); await still('waitAtk', 'Ana chooses blocks, the attacker');
    await start('w'); say(await ev('__tp.where()')); await still('waitDef', 'Ana chooses attackers, the defender');
    await start('r'); say(await ev('__tp.where()')); await still('declaredDef', 'attackers declared, the defender');
    await start('v'); say(await ev('__tp.where()')); await still('watch', 'Ana attacks Beto, declared, watching');
    for (let i = 0; i < 12 && !(await ev('__tp.asked(2)')); i++) { if ((await ev('__tp.game.snap.stack.priority')) === 0) { say('  Gabo is stopped and passes'); await button('Next step'); } else await ev('window.__still=false,window.__ask=true,__others()'); await sleep(300); }
    await sleep(1500); say(await ev('__tp.where()')); await still('watch-blocks', 'Beto chooses blocks, watching');
  }
  if (want('4')) {
    await start('a'); await press('[data-testid="whole-table"]'); await sleep(1200); await still('whole-on', 'Whole table tapped'); say('  ', JSON.stringify(await ev('(({far,...x})=>({...x,cards:far.length,seen:far.map((c)=>c.o).join()}))(__look())')));
    await press('[data-testid="whole-table"]'); await sleep(1200); await still('whole-off', 'tapped again'); say('  ', JSON.stringify(await ev('(({far,...x})=>({...x,cards:far.length}))(__look())')));
  }
  if (want('5')) {
    await start('m'); const h = await ev(`(()=>{const b=document.querySelector('[data-testid="split-handle"]').getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2}})()`);
    const mouse = (type, y, buttons) => send('Input.dispatchMouseEvent', { type, x: h.x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
    await mouse('mouseMoved', h.y, 0); await mouse('mousePressed', h.y, 1); for (let i = 1; i <= 14; i++) { await mouse('mouseMoved', h.y + ((190 - h.y) * i) / 14, 1); await sleep(30); } await mouse('mouseReleased', 190, 0); await sleep(1500);
    say(`the line dragged from ${h.y} to`, await ev('__look().line')); await still('line-high', 'the line dragged high');
    await film('line-high-open', () => button('Next step'), appears, OPEN);
    await ev('window.__still=true'); await carry('Centaur Courser', 1); await sleep(800); await button('Attack with'); await sleep(900); say('  line once declared:', await ev('__look().line'));
    for (let i = 0; i < 14 && !(await ev('__tp.asked(1)')); i++) { if ((await ev('__tp.game.snap.stack.priority')) === 0) await button('Next step'); else await ev('window.__still=false,window.__ask=true,__others(),window.__still=true'); await sleep(300); }
    await ev('window.__ask=false,void 0'); await film('line-high-blocks', () => ev(`void __tp.game.anaBlocksBy([['Hill Giant','Centaur Courser']])`), `document.querySelectorAll('[data-testid^="lane-through-"]').length>0||__tp.game.t.step==='declare_blockers'`, [0, 160, 320]);
  }
  if (want('few')) {
    await start('q'); await film('few-scene1-open', () => button('Next step'), appears, OPEN); await film('few-scene8b-close-no-attack', () => button("Don't attack"), leaves, CLOSE);
  }
  /** From his main phase: Courser and Knight at Ana, Angel at Beto, until Ana is asked to block. */
  const through = async () => {
    await button('Next step'); for (let i = 0; i < 12 && !(await ev('__tp.asked(0)')); i++) { await ev('window.__still=false,window.__ask=false,__others()'); await sleep(200); }
    await ev('window.__still=true'); await sleep(1500); await carry('Centaur Courser', 1); await carry('Youthful Knight', 1); await carry('Serra Angel', 2); await sleep(600); await button('Attack with'); await sleep(1200);
    for (let i = 0; i < 14 && !(await ev('__tp.asked(1)')); i++) { if ((await ev('__tp.game.snap.stack.priority')) === 0) await button('Next step'); else await ev('window.__still=false,window.__ask=true,__others(),window.__still=true'); await sleep(300); }
    await sleep(1200);
  };
  if (want('tapped')) {
    const bears = `(()=>{const i=__tp.find(0,'Grizzly Bears')[0];return JSON.stringify({tapped:__tp.view.cards[i].tapped,at:__tp.rectOf(i),cardOpen:/Battlefield · /.test(document.body.innerText)})})()`;
    const at = async (x, y, how) => { if (how.startsWith('quick')) { const a = Date.now(), one = send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await Promise.all([one.then(() => say('  start taken after', Date.now() - a, 'ms')), send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }).then(() => say('  end taken after', Date.now() - a, 'ms'))]); return; } if (how === 'finger') { const a = Date.now(); await finger(x, y); say('  the finger was down up to', Date.now() - a, 'ms'); return; } await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, true); await sleep(50); await mouse('mouseReleased', x, y); };
    for (const how of (process.env.QUICK ? ['quick', 'quick2', 'quick3'] : ['finger', 'mouse'])) {
      await start('k'); await burst(`scene7f-tap-${how}`, () => button('Next step'), { touch: { at: 1400, what: how, do: async () => { say('  before', await ev(bears)); const p = JSON.parse(await ev(bears)).at; await at(p.x, p.y, how); say('  just after', await ev(bears)); } } }); await sleep(800); say('  later', await ev(bears));
      // The same tap with no combat about.
      await start('k'); await goOn(`__tp.game.snap.turn?.step==='main2'||__tp.where().includes('main2')`); await sleep(5000); const p = JSON.parse(await ev(bears)); say('  main 2, before', JSON.stringify(p)); await at(p.at.x, p.at.y, how); await sleep(1500); say(`  main 2, after a ${how} tap`, await ev(bears)); keep(`scene7f-main2-${how}`, await grab());
    }
  }
  if (want('band')) {
    await start('m'); await film('band-open', () => button('Next step'), appears, OPEN); await film('band-close-no-attack', () => button("Don't attack"), leaves, CLOSE);
    await start('k'); await burst('band-blow', () => button('Next step'));
  }
  /** His cards on the table (where each is laid) and on the screen. */
  const ROWS = `(()=>{const at={};for(const e of document.querySelectorAll('[data-testid="pane-mine"] [data-testid^="slot-"]')){const i=e.dataset.testid.slice(5),c=__tp.view.cards[i];if(c?.controller!==0)continue;const r=e.getBoundingClientRect();if(!r.width)continue;at[i]={n:__tp.view.defs[c.defId].name,laid:e.style.left+','+e.style.top,x:r.x,y:r.y,w:r.width}}const lane=document.querySelector('[data-testid="combat-lane"]');return{at,open:!!lane?.getAttribute('aria-label'),blow:!!document.querySelector('[data-testid="blow-lines"]'),upper:__look().upper,card:/Battlefield · /.test(document.body.innerText),line:__look().line}})()`;
  const differ = (a, b, what) => Object.keys(b.at).filter((i) => a.at[i] && what(a.at[i], b.at[i])).map((i) => { const p = a.at[i], q = b.at[i]; return { n: q.n, dx: Math.round((q.x + q.w / 2 - p.x - p.w / 2) * 10) / 10, dy: Math.round((q.y - p.y) * 10) / 10, dw: Math.round((q.w - p.w) * 10) / 10 }; });
  const toBlow = async (m) => { await start(m); await ev('__clock.stop()'); const t = await ev('__clock.now()'); await button('Next step'); await ev('window.__still=false'); let at = t; while (at < t + 9000 && !(await ev(`!!document.querySelector('[data-testid="blow-lines"]')`))) { at = await ev(`__clock.to(${at}+1000/60,__others)`); if ((at - t) % 2500 < 17 && at - t > 100 && (await ev('__tp.game.snap.stack.priority')) === 0) await button('Next step'); } if (at >= t + 9000) { say(`${m}: BLOW NOT REACHED`, await ev('__tp.where()')); await ev('__clock.go()'); return null; } return at; };
  const big = (l) => l.sort((a, b) => Math.hypot(b.dx, b.dy) - Math.hypot(a.dx, a.dy)).slice(0, 6).map((d) => `${d.n} ${d.dx},${d.dy} (w ${d.dw})`).join('; ');
  if (want('rows')) for (const m of ['kn', 'k']) {
    const t0 = await toBlow(m); if (t0 === null) continue; let was = await ev(ROWS), pic = null, gone = null, changes = 0, last = null; const first = was, frames = [];
    say(`ROWS ${m === 'k' ? 'Courser dies' : 'nobody dies'}: ${Object.keys(was.at).length} of his on the table, laid ${new Set(Object.values(was.at).map((c) => c.laid)).size} places`);
    for (let k = 1; k < 420; k++) {
      const ms = Math.round((k * 1000) / 60); await ev(`__clock.to(${t0}+${k}*1000/60,__others)`); const is = await ev(ROWS);
      if (was.open && !is.open) { gone = ms; say(`  the lane lets go at ${ms}; then on the screen:`, big(differ(was, is, () => true))); }
      const laid = differ(was, is, (a, b) => a.laid !== b.laid), left = Object.keys(was.at).filter((i) => !is.at[i]).map((i) => was.at[i].n), came = Object.keys(is.at).filter((i) => !was.at[i]).map((i) => is.at[i].n);
      const now = gone !== null ? await grab() : null;
      if (left.length || came.length) say(`  ${ms}: left ${left.join()} came ${came.join()}`);
      if (laid.length) { changes++; last = ms; say(`  ${ms} (${gone === null ? 'lane open' : `${ms - gone} after it let go`}): LAID ANEW ${laid.length} cards, on the screen in this one frame: ${big(laid)}; hairline still there: ${is.upper}`); if (pic) { keep(`rows-${m}-${changes}-just-before`, pic); frames.push(['the frame before', pic]); } if (now) { keep(`rows-${m}-${changes}-just-after`, now); frames.push(['the frame after', now]); } }
      else { const step = differ(was, is, () => true), far = Math.max(0, ...step.map((d) => Math.hypot(d.dx, d.dy))); if (far > 6) say(`  ${ms}: a step of ${Math.round(far * 10) / 10}: ${big(step)}`); }
      if (last !== null && ms > last && [100, 200, 300, 500, 800].some((x) => ms - last >= x && ms - last < x + 1000 / 60)) { keep(`rows-${m}-plus-${ms - last}`, now); frames.push([`+${ms - last}`, now]); }
      if (gone !== null && ms - gone >= 1900) { say(`  over at ${ms}; laid anew ${changes} time(s); since the blow began: ${big(differ(first, is, () => true))}`); keep(`rows-${m}-end`, now); break; }
      was = is; pic = now;
    }
    await ev('__clock.go()'); if (frames.length) grids.push([`real-${real}-rows-${m}`, frames]);
  }
  if (want('hold')) for (const [k, [n, when, down]] of [['Grizzly Bears', 1200, 90], ['Grizzly Bears', 1400, 90], ['Grizzly Bears', 1400, 0], ['Savannah Lions', 1600, 120], ['Giant Spider', 1000, 60]].entries()) {
    const t0 = await toBlow('k'); if (t0 === null) continue; const to = (ms) => ev(`__clock.to(${t0}+${ms},__others)`); await to(when);
    const id = await ev(`__tp.find(0,${JSON.stringify(n)})[0]`), r = await ev(`__tp.rectOf('${id}')`), a = await ev(ROWS); if (k < 1) keep(`hold-${k + 1}-before`, await grab());
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y }] }); if (down) await to(when + down); const b = await ev(ROWS); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    let opened = b.card ? 0 : null, let_ = null, laid = null, was = b; const turned0 = await ev(`!!__tp.view.cards['${id}'].tapped`);
    for (let ms = 17; ms <= 2500; ms += 17) { await to(when + down + ms); const c = await ev(ROWS); if (opened === null && c.card) { opened = ms; keep(`hold-${k + 1}-opened`, await grab()); } if (let_ === null && !c.open) let_ = ms; if (laid === null && differ(was, c, (x, y) => x.laid !== y.laid).length) laid = ms; was = c; }
    say(`HOLD tap ${k + 1}, ${n}, ${when} ms into the blow (blow on: ${a.blow}, lane open ${a.open}), the finger down ${down} ms: his cards moved under it ${big(differ(a, b, (x, y) => Math.abs(x.x - y.x) + Math.abs(x.y - y.y) > .5)) || 'none'}; after it lifted: card open at ${opened} ms, lane lets go at ${let_}, rows laid anew at ${laid}; tapped ${turned0} -> ${await ev(`!!__tp.view.cards['${id}']?.tapped`)}`);
    keep(`hold-${k + 1}-after`, await grab()); await ev('__clock.go()');
  }
  if (want('tile')) for (const m of ['t', 'tl']) {
    await start(m); await goOn('__tp.asked(0)'); await sleep(1500); keep(`tile-${m}`, await grab());
    const t = await ev(`(()=>{const R=(e)=>{const r=e.getBoundingClientRect();return{l:r.left,r:r.right,t:r.top,b:r.bottom}},n=(x)=>Math.round(x*10)/10,q=(s)=>[...document.querySelectorAll(s)],parts=q('[data-testid^="lane-part-"]'),tiles=parts.filter((e)=>/past/.test(e.innerText));const cards=q('[data-testid="combat-lane"] [data-testid^="lane-card-"]').map((e)=>({what:(e.getAttribute('aria-label')??'?').split(',')[0],...R(e.querySelector('img')??e)}));const nums=parts.filter((e)=>!tiles.includes(e)).map((e)=>({what:'number '+e.innerText,...R(e)}));
      return tiles.map((e)=>{const a=R(e),near=(l)=>l.map((c)=>({what:c.what,gap:n(c.l-a.r),beside:c.t<a.b&&a.t<c.b})).filter((c)=>c.gap>-20).sort((x,y)=>x.gap-y.gap).slice(0,2),left=(l)=>l.map((c)=>({what:c.what,gap:n(a.l-c.r)})).filter((c)=>c.gap>-20).sort((x,y)=>x.gap-y.gap)[0];return{text:e.innerText.replace(/\\s+/g,' '),box:[a.l,a.t,a.r,a.b].map(n),cardsRight:near(cards),numbersRight:near(nums),cardLeft:left(cards),numberLeft:left(nums),lines:[...e.querySelectorAll('[dir]')].map((x)=>({t:x.innerText,shows:x.clientWidth,needs:x.scrollWidth}))}})})()`);
    say(`TILE ${m}:`, JSON.stringify(t)); if (t[0]) { const [l, y, r2, b] = t[0].box; keep(`tile-${m}-crop`, (await send('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, l - 70), y: y - 45, width: 250, height: b - y + 90, scale: 4 } })).data); }
  }
  /** Every drawn copy of a card: in the lane's layer or in its row; its middle, its turn in degrees, how much it shows. */
  const TRACK = `(()=>{window.__copies=(ids)=>{const out=Object.fromEntries(ids.map((i)=>[i,[]])),done=new Set(),lane=document.querySelector('[data-testid="combat-lane"]'),host=(f)=>{for(let x=f;x;x=x.child)if(x.stateNode instanceof HTMLElement&&x.stateNode.getBoundingClientRect().width)return x.stateNode;return null};
      const top=[...document.querySelectorAll('*')].map((e)=>[e,Object.keys(e).find((k)=>k.startsWith('__reactContainer$'))]).find((x)=>x[1]);const st=[top[0][top[1]].stateNode.current];
      while(st.length){const f=st.pop(),p=f.memoizedProps;if(p&&typeof p==='object'&&out[p.iid]&&(p.card||p.def||p.onTap)){const h=host(f),e=h&&(h.querySelector('img')??h);if(e&&!done.has(e)){done.add(e);let o=1,m=new DOMMatrix();for(let x=e;x&&x!==document.body;x=x.parentElement){const c=getComputedStyle(x);if(x!==e||e.tagName!=='IMG')o*=+c.opacity;if(c.transform!=='none')m=new DOMMatrix(c.transform).multiply(m);if(c.rotate&&c.rotate!=='none')m=new DOMMatrix().rotate(parseFloat(c.rotate)).multiply(m)}m.e=m.f=0;const r=e.getBoundingClientRect();const n=(v)=>Math.round(v*10)/10;if(r.width)out[p.iid].push({in:lane&&lane.contains(e)?'lane':'row',x:n(r.x+r.width/2),y:n(r.y+r.height/2),turn:n(Math.atan2(m.b,m.a)*180/Math.PI),o:Math.round(o*100)/100,w:n(Math.hypot(m.a,m.b)*e.offsetWidth)})}}
        if(f.sibling)st.push(f.sibling);if(f.child)st.push(f.child)}return out}})()`;

  /** Any motion, each named card followed: from the press until `begin`, then every frame; the marks as pictures. */
  const flight = async (name, cards, act, begin, marks, { all = 1100, until = 9000, again, extra } = {}) => {
    await ev(TRACK); const ids = []; for (const [n, seat = 0, k = 0] of cards) ids.push([n, typeof n === 'string' && n.startsWith('#') ? n.slice(1) : await ev(`(__tp.find(${seat},${JSON.stringify(n)})[${k}])`)]);
    const list = JSON.stringify(ids.map((x) => x[1])), LOOK = `(()=>{const l=__look(),b=(e)=>{if(!e)return null;const r=e.getBoundingClientRect();return[r.x,r.y,r.width].map((x)=>Math.round(x*10)/10)};return{c:__copies(${list}),line:l.line,upper:l.upper,moved:l.mineMoved,by:l.mineBy,laneSeen:(()=>{const e=document.querySelector('[data-testid="combat-lane"]');let o=1;for(let x=e;x&&x!==document.body;x=x.parentElement)o*=+getComputedStyle(x).opacity;return e?Math.round(o*100)/100:null})(),carried:b(document.querySelector('[data-testid="carried-card"]')),extra:${extra ?? 'null'}}})()`;
    say(`FLIGHT ${name}: ${ids.map((x) => x.join(' ')).join(', ')}; ${await ev('__tp.where()')}`);
    await ev('__clock.stop()'); const t = await ev('__clock.now()'); await ev('__hold(),void __look()'); const before = await grab(); keep(`${name}-before`, before); const was = await ev(LOOK); await act(); await ev('window.__still=false');
    let at = t, last = t; while (at < t + until && !(await ev(begin))) { at = await ev(`__clock.to(${at}+1000/60,__others)`); if (again && at - last > 600) { last = at; await again(); } }
    if (!(await ev(begin))) { say('  NOT REACHED', await ev('__tp.where()')); keep(`${name}-not-reached`, await grab()); return ev('__clock.go()'); }
    say(`  begins ${Math.round(at - t)} ms after`); const rows = [['before', was]], frames = [['before', before]];
    for (const ms of [...new Set([...marks, ...Array.from({ length: Math.round((all * 60) / 1000) }, (_, i) => Math.round((i * 1000) / 60))])].sort((a, b) => a - b)) { if (ms) await ev(`__clock.to(${at + ms},__others)`); rows.push([ms, await ev(LOOK)]); if (marks.includes(ms)) { const d = await grab(); frames.push([String(ms), d]); keep(`${name}-${String(ms).padStart(4, '0')}`, d); } }
    await ev(`__clock.to(${at + all + 1500},__others)`); rows.push(['settled', await ev(LOOK)]); const d = await grab(); frames.push(['settled', d]); keep(`${name}-settled`, d); await ev('__clock.go()');
    const show = (ms) => ms === 'before' || ms === 'settled' || marks.includes(ms);
    console.log('      lane seen / line / upper / his cards moved: ' + rows.filter((r) => show(r[0])).map(([ms, x]) => `${ms}: ${x.laneSeen}/${x.line}/${x.upper}/${x.moved} by ${x.by}${x.carried ? ' carried ' + x.carried : ''}${x.extra ? ' ' + JSON.stringify(x.extra) : ''}`).join(' | '));
    for (const [n, i] of ids) {
      const seen = (x) => (x.c[i] ?? []).filter((c) => c.o > 0.02); console.log(`    ${n}: ` + rows.filter((r) => show(r[0])).map(([ms, x]) => `${ms}: ${seen(x).map((c) => `${c.in} ${c.x},${c.y}${c.turn ? ' t' + c.turn : ''} w${c.w}${c.o < 1 ? ' o' + c.o : ''}`).join(' & ') || 'NOWHERE'}`).join(' | '));
      const num = rows.filter((r) => typeof r[0] === 'number'); let jump = [0, 0]; for (let k = 1; k < num.length; k++) { const a = seen(num[k - 1][1])[0], b = seen(num[k][1])[0]; if (a && b) { const j = Math.hypot(a.x - b.x, a.y - b.y); if (j > jump[0]) jump = [Math.round(j * 10) / 10, num[k][0]]; } }
      console.log(`      two at [${num.filter(([, x]) => seen(x).length > 1).map((r) => r[0])}]; none at [${num.filter(([, x]) => !seen(x).length).map((r) => r[0])}]; largest step ${jump[0]} at ${jump[1]}`);
    }
    fs.writeFileSync(path.join(out, `real-${real}-${name}.json`), JSON.stringify({ ids, rows })); grids.push([`real-${real}-${name}-steps`, frames]);
  };
  const OPENS = [0, 90, 240, 480, 720, 960];
  if (want('b1')) { await start('n'); await flight('b1-ana-attackers-step', [['Centaur Courser'], ['Wind Drake', 1], ['Serra Angel', 2]], () => ev(`window.__ask=true,void __tp.act(1,{kind:'advance',seat:1,until:'declare_attackers'})`), appears, OPENS, { again: async () => { if ((await ev('__tp.game.snap.stack.priority')) === 0) await button('Pass'); } }); await words('settled'); say(await ev('__tp.where()')); }
  if (want('b2')) { await start('n'); await flight('b2-watch-beto-attacked', [['Centaur Courser'], ['Wind Drake', 1], ['Colossal Dreadmaw', 1], ['Serra Angel', 2]], () => ev(`window.__ask=true,void __tp.act(1,{kind:'advance',seat:1,until:'declare_attackers',attackers:[__tp.find(1,'Colossal Dreadmaw')[0],__tp.find(1,'Wind Drake')[0]].map((iid)=>({iid,defender:2}))})`), appears, OPENS); await words('settled'); say(await ev('__tp.where()')); }
  if (want('b3')) for (const [m, cards] of [['mid', [['Centaur Courser'], ['Giant Spider'], ['Boggart Brute', 1], ['Serra Angel']]], ['b', [['Wind Drake', 1], ['Boggart Brute', 1], ['Serra Angel']]]]) {
    await start(m); await sleep(800); keep(`b3-${m}-was`, await grab());
    await flight(`b3-open-${m}`, cards, async () => { await ev('__show(false)'); const t = await ev('__clock.now()'); await ev(`__clock.to(${t}+100)`); say('  gone:', await ev(`!document.querySelector('[data-testid="table-wrap"]')`)); await ev('__show(true)'); await ev(`window.__still=true,window.__others0=window.__others,window.__others=()=>{},void 0`); }, `!!document.querySelector('[data-testid="table-wrap"]')`, [0, 17, 50, 100, 200, 400, 720, 960], { extra: "({far:l.theirBoard,track:l.trackSeen,name:!!document.querySelector('[data-testid=\"their-name\"]')})" });
  }


  /** Pressed on a point and carried to another by the mouse, not let go. */
  const hold = async (from, to) => { await mouse('mouseMoved', from.x, from.y); await sleep(60); await mouse('mousePressed', from.x, from.y, true); await sleep(40); for (let i = 1; i <= 14; i++) { await mouse('mouseMoved', from.x + ((to.x - from.x) * i) / 14, from.y + ((to.y - from.y) * i) / 14, true); await sleep(30); } await sleep(500); };
  const spot = (sel, fx = 0.5, fy = 0.5) => ev(`(()=>{const e=${sel.startsWith('(') ? sel : `document.querySelector(${JSON.stringify(sel)})`};if(!e)return null;const b=e.getBoundingClientRect();return{x:b.x+b.width*${fx},y:b.y+b.height*${fy},w:b.width,h:b.height}})()`);
  const inLane = async (n, seat = 0) => ev(`(()=>{for(const i of __tp.find(${seat},${JSON.stringify(n)})){const e=document.querySelector('[data-testid="lane-card-'+i+'"]');if(e){const b=e.getBoundingClientRect();return{i,x:b.x+b.width/2,y:b.y+b.height/2,w:b.width}}}return null})()`);
  /** The parts, and in each the cards of the lane: how wide, how much of each still shows. */
  const PARTS = `(()=>{const n=(x)=>Math.round(x*10)/10,P=[...document.querySelectorAll('[data-testid^="lane-place-p"]')].map((e)=>{const r=e.getBoundingClientRect();return{p:e.dataset.testid.slice(11),l:n(r.x),r:n(r.right),w:n(r.width),c:[]}});if(!P.length){const L=[0,...[...document.querySelectorAll('[data-testid="combat-lane"] *')].filter((e)=>{const r=e.getBoundingClientRect();return r.width>0&&r.width<2&&r.height>40}).map((e)=>n(e.getBoundingClientRect().x)).sort((a,b)=>a-b).filter((x,i,a)=>!i||x-a[i-1]>2),innerWidth];for(let k=1;k<L.length;k++)P.push({p:'art'+k,l:L[k-1],r:L[k],w:n(L[k]-L[k-1]),c:[]})}for(const e of document.querySelectorAll('[data-testid="combat-lane"] [data-testid^="lane-card-"]')){const i=e.dataset.testid.slice(10).split('@')[0],c=__tp.view.cards[i];if(c?.controller!==0)continue;const r=(e.querySelector('img')??e).getBoundingClientRect(),m=r.x+r.width/2,q=P.find((x)=>m>=x.l&&m<x.r);q?.c.push({n:__tp.view.defs[c.defId].name,x:n(r.x),y:n(r.y),w:n(r.width),t:e.innerText.replace(/\\s+/g,' ')})}
    return P.map((q)=>{q.c.sort((a,b)=>a.y-b.y||a.x-b.x);const gaps=[];for(let k=1;k<q.c.length;k++)if(Math.abs(q.c[k].y-q.c[k-1].y)<4)gaps.push(n(q.c[k].x-q.c[k-1].x));return'p'+q.p+' '+q.l+'-'+q.r+' ('+q.w+') '+q.c.length+' cards w'+(q.c[0]?.w??'-')+(gaps.length?' apart '+[...new Set(gaps)].join('/'):'')+' rows '+new Set(q.c.map((c)=>Math.round(c.y))).size+' ['+q.c.map((c)=>c.t).join(', ')+']'})})()`.replace(/\\\\s/g, '\\s');
  const parts = async (what) => say(`  PARTS, ${what}:`, (await ev(PARTS)).join(' || '));
  const crop = async (name, seat) => { const l = await ev('__look()'), p = (await spot(`[data-testid="lane-place-p${seat}"]`)) ?? { x: width / 2, w: width }; keep(name, (await send('Page.captureScreenshot', { format: 'png', clip: { x: p.x - p.w / 2, y: l.upper, width: p.w, height: l.line - l.upper + 6, scale: 3 } })).data); };
  const SETTLE = [0, 90, 180, 280, 400], now1 = 'true';
  if (want('back')) {
    const home = await (async () => { await start('a'); return ev(`__tp.rectOf(__tp.find(0,'Centaur Courser')[0])`); })();
    await carry('Centaur Courser', 1); let c = await inLane('Centaur Courser'); await hold(c, { x: width * 0.3, y: home.y + 40 }); keep('c1-back-held', await grab());
    await flight('c1-back-by-drag', [['Centaur Courser']], () => mouse('mouseReleased', width * 0.3, home.y + 40), now1, SETTLE, { all: 500 }); await totals('after');
    await carry('Centaur Courser', 1); await carry('Grizzly Bears', 1); c = await inLane('Centaur Courser');
    await flight('c1-back-by-tap', [['Centaur Courser'], ['Grizzly Bears']], () => finger(c.x, c.y), now1, SETTLE, { all: 500 }); await totals('after'); await words('after');
  }
  if (want('all')) {
    await start('a'); await parts('before'); await flight('c2-all', [['Centaur Courser'], ['Soldier'], ['Serra Angel']], () => press('[data-testid="lane-all-p1"]'), now1, SETTLE, { all: 500 }); await parts('all at Ana'); await words('all at Ana'); await crop('c2-all-crop', 1); await measure('all at Ana');
    await button('Attack with'); await sleep(1500); await parts('declared'); keep('c2-all-declared', await grab()); await crop('c2-all-declared-crop', 1);
  }
  if (want('join')) {
    await start('a'); await carry('Soldier', 1); await press('[data-testid="pile-more"]'); await sleep(600); await carry('Soldier', 2); await parts('two at Ana, one at Beto'); const c = await ev(`(()=>{for(const i of __tp.find(0,'Soldier')){const b=document.querySelector('[data-testid="lane-card-'+i+'"]')?.getBoundingClientRect();if(b&&b.x+b.width/2<innerWidth/3)return{i,x:b.x+b.width/2,y:b.y+b.height/2}}})()`), to = await spot('[data-testid="lane-place-p2"]', 0.5, 0.6); keep('c3-before', await grab());
    say('  from', JSON.stringify(c)); await hold(c, to); keep('c3-held', await grab()); await flight('c3-join', [['Soldier', 0, 0], ['Soldier', 0, 1], ['Soldier', 0, 2]], () => mouse('mouseReleased', to.x, to.y), now1, SETTLE, { all: 500 }); await parts('after'); await totals('after'); for (let i = 0; i < 2; i++) { const d = await inLane('Soldier'); if (d.x < width / 3) { await hold({ x: d.x, y: d.y }, to); await mouse('mouseReleased', to.x, to.y); await sleep(700); } } await parts('carried again'); keep('c3-again', await grab());
  }
  if (want('threeways')) {
    await start('a'); for (const [n, at] of [['Centaur Courser', 1], ['Giant Spider', 1], ['Grizzly Bears', 1], ['Savannah Lions', 1], ['Youthful Knight', 1], ['Serra Angel', 2], ['Colossal Dreadmaw', 2], ['Typhoid Rats', 3]]) await carry(n, at);
    await parts('eight sent'); await flight('c4-attack-with', [['Centaur Courser'], ['Serra Angel'], ['Typhoid Rats']], () => button('Attack with'), now1, [0, 90, 180, 280, 480, 960], { all: 1000, extra: PARTS.replace(/^\(\(\)=>\{/, '(()=>{') }); await parts('declared'); await words('declared'); for (const p of [1, 2, 3]) await crop(`c4-part-${p}`, p);
  }
  if (want('cannot')) {
    await start('late'); say(await ev('__tp.where()')); keep('c5-before', await grab()); await words('before');
    for (const [n, k] of [['Craw Wurm', 'sick'], ['Wall of Wood', 'defender']]) { const p = await ev(`__tp.rectOf(__tp.find(0,${JSON.stringify(n)})[0])`), to = await spot('[data-testid="lane-place-p1"]', 0.5, 0.6); await hold(p, to); keep(`c5-${k}-held`, await grab()); say(`  ${n} held: carried`, JSON.stringify(await spot('[data-testid="carried-card"]'))); await words('held');
      await flight(`c5-${k}`, [[n]], () => mouse('mouseReleased', to.x, to.y), now1, SETTLE, { all: 600, extra: `(document.querySelector('[data-testid="lane-refused"]')?.innerText??document.querySelector('[data-testid="lane-note"]')?.innerText??null)` }); await words('after'); await sleep(2500); await tap(0, n); await sleep(900); keep(`c5-${k}-tapped`, await grab()); await words(`${n} tapped`); await start('late'); }
  }
  if (want('dstep')) {
    await start('b'); await sleep(600); const a = await inLane('Wind Drake', 1), me = await ev(`__tp.rectOf(__tp.find(0,'Serra Angel')[0])`); await hold(me, a); keep('d1-held', await grab());
    await flight('d1-step-in', [['Serra Angel'], ['Wind Drake', 1]], () => mouse('mouseReleased', a.x, a.y), now1, [0, 90, 180, 280], { all: 500 }); await words('after');
    const b = await inLane('Serra Angel'); say('  she stands at', JSON.stringify(b)); await flight('d2-freed-by-tap', [['Serra Angel'], ['Wind Drake', 1]], () => finger(b.x, b.y), now1, SETTLE, { all: 500 }); await words('after');
  }
  if (want('dtwo')) {
    await start('p'); await words('Ana asked'); keep('d3-ana', await grab()); say(await ev('__tp.where()'));
    const TR = `document.querySelector('[data-testid="step-track"]')?.innerText.replace(/\\s+/g,' ')`; await flight('d3-next-defender', [['Hill Giant', 1], ['Centaur Courser'], ['Serra Angel']], () => ev(`window.__ask=true,void __tp.game.anaBlocksBy([['Hill Giant','Centaur Courser']])`), now1, [0, 90, 180, 280, 480], { all: 600, extra: `(${TR}??'')+' / '+(document.querySelector('[data-testid="lane-says"]')?.innerText??'').replace(/\\s+/g,' ')` }); say(await ev('__tp.where()')); await words('Beto asked');
    const mid = { x: width / 2, y: await ev('(()=>{const l=__look();return (l.line+l.upper)/2})()') }; await ev('window.__still=true'); await pull('Grizzly Bears', mid, 'd4b-while-beto-blocks');
    // Beto blocks the Angel with his own.
    await ev(`window.__still=false,void __tp.act(2,{kind:'answer',seat:2,answer:[__tp.find(2,'Giant Spider')[0]]})`); await sleep(1500); await words('Beto has blocked'); keep('d3-both', await grab()); say(await ev('__tp.where()'));
  }
  if (want('ddrag')) {
    await start('a'); await carry('Centaur Courser', 1); await carry('Serra Angel', 2); await button('Attack with'); await sleep(1500); say(await ev('__tp.where()')); const mid = { x: width / 2, y: await ev('(()=>{const l=__look();return (l.line+l.upper)/2})()') };
    await pull('Grizzly Bears', mid, 'd4a-after-declared'); await sleep(2500); await words('2.5 s later');
    const c = await inLane('Centaur Courser'); await hold(c, { x: width * 0.3, y: height * 0.7 }); keep('d4a-attacker-held', await grab()); await mouse('mouseReleased', width * 0.3, height * 0.7); await sleep(500); keep('d4a-attacker-let-go', await grab()); await words('an attacker of his dragged home after the declaration');
  }

  const PILL = `(()=>{const n=(x)=>Math.round(x*10)/10,A=[...document.querySelectorAll('[data-testid^="lane-part-"]')].map((e)=>{const r=e.getBoundingClientRect(),t=e.querySelector('[data-testid^="lane-amount-"]');return{who:(e.getAttribute('aria-label')??'').split(':')[0]||'tile',t:e.innerText.replace(/\\s+/g,' '),dies:!!e.querySelector('[data-testid^="lane-dies-"]'),l:n(r.left),r:n(r.right),y:n(r.top),w:n(r.width),cut:!!t&&(t.scrollWidth>t.clientWidth+1||t.scrollHeight>t.clientHeight+2)}});const over=[];for(let i=0;i<A.length;i++)for(let j=i+1;j<A.length;j++)if(A[i].l<A[j].r-.5&&A[j].l<A[i].r-.5&&Math.abs(A[i].y-A[j].y)<15)over.push(A[i].who+' x '+A[j].who);return{parts:A.map((a)=>a.who+' "'+a.t+'"'+(a.dies?' dies':'')+' '+a.l+'-'+a.r+' y'+a.y+(a.cut?' CUT':'')),over,past:A.filter((a)=>a.l<0||a.r>innerWidth).map((a)=>a.who),cards:[...document.querySelectorAll('[data-testid="combat-lane"] [data-testid^="lane-card-"]')].map((e)=>{const r=(e.querySelector('img')??e).getBoundingClientRect(),c=__tp.view.cards[e.dataset.testid.slice(10).split('@')[0]];return __tp.view.defs[c.defId].name+' '+[r.left,r.right,r.top].map(n).join()}),hint:document.querySelector('[data-testid="combat-pick"],[data-testid="damage-hint"],[data-testid="lane-says"]')?.innerText.replace(/\\s+/g,' ')}})()`;
  const divided = async (what) => say(`  DIVIDING, ${what}:`, JSON.stringify(await ev(PILL)), JSON.stringify((await ev('__words()')).bar));
  if (want('e1')) {
    await start('t3'); say(await ev('__tp.where()')); await goOn(`__tp.asked(0)||__tp.game.question?.kind==='divide'`); await sleep(1500); await divided('three blockers, fourteen'); keep('e1-asked', await grab()); await crop('e1-crop', 9);
    const id = await ev(`document.querySelector('[data-testid^="lane-part-"]').dataset.testid`); for (let i = 0; i < 2; i++) { await press(`[data-testid="${id}"]`, false); await sleep(500); } await divided('two taps on the first'); await button('Start over'); await sleep(500); await divided('start over');
    for (let i = 0; i < 12; i++) { const p = await spot(`[data-testid="${id}"]`); await finger(p.x, p.y); await sleep(180); } await sleep(500); await divided('twelve taps on the first'); keep('e1-twelve', await grab()); await crop('e1-twelve-crop', 9);
    await button('Start over'); await sleep(500); await burst('e1-blow', async () => (await button('Deal')) || (await button('Confirm')) || (await button('Done')));
  }
  if (want('e2')) {
    await start('fs'); say(await ev('__tp.where()')); await goOn(`__tp.asked(0)||__tp.game.question?.kind==='divide'`); await sleep(1500); say(await ev('__tp.where()')); await divided('the first strike'); await words('first strike'); keep('e2-asked', await grab()); await crop('e2-crop', 9);
    await burst('e2-blow', async () => (await button('Deal')) || (await button('Confirm')) || (await button('Done'))); await ev('window.__still=true'); say('  BETWEEN THE BEATS', await ev('__tp.where()')); await words('between'); keep('e2-between', await grab()); await burst('e2-second', () => button('Next step')); say('  AFTER', await ev('__tp.where()'));
  }
  const named = async (list) => Promise.all(list.map(async ([n, seat]) => [n, await ev(`__tp.find(${seat},${JSON.stringify(n)})[0]`)]));
  const deal = async () => (await button('Deal')) || (await button('Confirm')) || (await button('Done'));
  const fsAsked = async () => { await start('fs'); const who = await named([['Hill Giant', 1], ['Boggart Brute', 1], ['Goblin', 1]]); await goOn(`__tp.asked(0)||__tp.game.question?.kind==='divide'`); await sleep(1500); return who; };
  if (want('h1')) {
    const who = await fsAsked(); await burst('h1-first', deal, { follow: who }); await ev('window.__still=true'); say('  WAIT', await ev('__tp.where()')); await words('between'); keep('h1-wait', await grab()); await crop('h1-wait-crop', 9);
    await burst('h1-second', () => button('Next step'), { follow: who }); say('  AFTER', await ev('__tp.where()'));
  }
  if (want('h2')) for (const at of [1200, 500]) {
    const who = await fsAsked(); await burst(`h2-dead-pressed-${at}`, deal, { follow: who, press: { at, do: () => button('Next step') } }); say('  AFTER', await ev('__tp.where()'));
    await start('nine'); await burst(`h2-lives-pressed-${at}`, () => button('Next step'), { follow: await named([['Savannah Lions', 0]]), press: { at, do: () => button('Next step') } }); say('  AFTER', await ev('__tp.where()'));
  }
  if (want('e4')) { await start('ninth'); say(await ev('__tp.where()')); await burst('e4-first', () => button('Next step')); await ev('window.__still=true'); await burst('e4-blow', () => button('Next step')); }
  if (want('e3')) { await start('nine'); say(await ev('__tp.where()')); await parts('eleven attack'); keep('e3-before', await grab()); await burst('e3-first', () => button('Next step')); await ev('window.__still=true'); say('  BETWEEN THE BEATS', await ev('__tp.where()')); await burst('e3-blow', () => button('Next step')); say('  AFTER', await ev('__tp.where()')); }

  // The closes, each card followed (9f100e8f and the fix on close-walk): c1 to c5, copen.
  if (['c1', 'c2', 'c3', 'c4', 'c5', 'copen'].some(want)) {
    const MARKS = [0, 100, 120, 200, 240, 400, 480, 600, 720, 840, 960];
    const closing = async (name, names) => {
      await ev(TRACK); const ids = await ev(`(${JSON.stringify(names)}).map((n)=>[n,(__tp.find(0,n).find((i)=>[...document.querySelectorAll('[data-testid^="lane-card-"]')].some((e)=>e.dataset.testid.slice(10).split('@')[0]===i))??__tp.find(0,n)[0])])`);
      const list = JSON.stringify(ids.map((x) => x[1])), nameOf = Object.fromEntries(ids.map(([n, i]) => [i, n]));
      say(`CLOSE ${name}: ${ids.map((x) => x.join(' ')).join(', ')}; ${await ev('__tp.where()')}`);
      const LOOK = `(()=>{const l=__look();return{open:l.open,line:l.line,upper:l.upper,c:__copies(${list}),turned:(${list}).map((i)=>!!__tp.view.cards[i]?.tapped)}})()`;
      await ev('__clock.stop()'); const t = await ev('__clock.now()'); let at = t, last = null, zero = null, shut = null, tick = 0; const all = [];
      await ev('window.__still=false,window.__ask=false,void 0');
      while (at < t + 26000) {
        if (tick++ % 60 === 0 && shut === null && !(await ev('__tp.game.snap.pending')) && (await ev('__tp.game.snap.stack.priority')) === 0 && !(await ev(`!!document.querySelector('[data-testid="blow-lines"]')`))) (await button('Next step')) || (await button('Pass')) || (await button('Deal'));
        at = await ev(`__clock.to(${at}+1000/60,__others)`);
        const open = await ev(`!!document.querySelector('[data-testid="combat-lane"]')?.getAttribute('aria-label')`);
        if (!open && shut === null) { shut = at; }
        const x = await ev(shut === null ? `({line:__look().line,open:true,quick:true})` : LOOK);
        if (shut !== null) { all.push([at, x]); if (last !== null && Math.abs(x.line - last) > 0.04) { zero = at; break; } }
        last = x.line; if (shut !== null && at > shut + 1200) { zero = shut; say('  the line did not move; zero is where the lane let go'); break; }
      }
      if (zero === null) { say('  CLOSE NOT REACHED', await ev('__tp.where()')); keep(`${name}-not-reached`, await grab()); return ev('__clock.go()'); }
      say(`  the lane lets go ${Math.round(shut - t)} ms after the start; the line moves ${Math.round(zero - shut)} ms later (zero)`); const frames = [['0', await grab()]]; keep(`${name}-0000`, frames[0][1]);
      const rows = []; for (const [ms, x] of all.map(([a, x]) => [Math.round(a - zero), x])) rows.push([ms, x]);
      const stops = [...new Set([...MARKS, ...Array.from({ length: 66 }, (_, i) => Math.round((i + 1) * 1000 / 60))])].sort((a, b) => a - b);
      for (const ms of stops) { if (!ms) continue; await ev(`__clock.to(${zero + ms},__others)`); rows.push([ms, await ev(LOOK)]); if (MARKS.includes(ms)) { const d = await grab(); frames.push([String(ms), d]); keep(`${name}-${String(ms).padStart(4, '0')}`, d); } }
      await ev(`__clock.to(${zero + 3000},__others)`); rows.push([3000, await ev(LOOK)]); const d = await grab(); frames.push(['settled', d]); keep(`${name}-settled`, d); await ev('__clock.go()');
      for (const i of ids.map((x) => x[1])) {
        const seen = (x) => (x.c[i] ?? []).filter((c) => c.o > 0.02); console.log(`    ${nameOf[i]}:`);
        for (const [ms, x] of rows) if (ms <= 0 || MARKS.includes(ms) || ms === 3000) console.log(`      ${String(ms).padStart(5)}: line ${x.line} | ${(x.c[i] ?? []).map((c) => `${c.in} ${c.x},${c.y} turn ${c.turn} w${c.w} o${c.o}`).join(' & ') || 'NOWHERE'}`);
        const first = rows.find(([, x]) => seen(x).some((c) => c.in === 'row')); const two = rows.filter(([, x]) => seen(x).length > 1).map((r) => r[0]), none = rows.filter(([, x]) => !seen(x).length).map((r) => r[0]);
        let jump = [0, 0], turn = [0, 0]; for (let k = 1; k < rows.length - 1; k++) { const a = seen(rows[k - 1][1])[0], b = seen(rows[k][1])[0]; if (a && b) { const j = Math.hypot(a.x - b.x, a.y - b.y), r = Math.abs(a.turn - b.turn); if (j > jump[0]) jump = [Math.round(j * 10) / 10, rows[k][0]]; if (r > turn[0]) turn = [Math.round(r * 10) / 10, rows[k][0]]; } }
        console.log(`      first in its row at ${first?.[0] ?? 'never'} (turn ${first && seen(first[1]).find((c) => c.in === 'row').turn}); two places at [${two}]; none at [${none}]; largest step ${jump[0]} pt at ${jump[1]}; largest turn in one frame ${turn[0]} at ${turn[1]}`);
      }
      fs.writeFileSync(path.join(out, `real-${real}-${name}.json`), JSON.stringify({ names: nameOf, rows })); grids.push([`real-${real}-${name}-steps`, frames]);
    };
    const settleBlocks = async () => { await ev('window.__still=false,window.__ask=false'); for (let i = 0; i < 40 && !((await ev('__tp.game.snap.stack.priority')) === 0 && !(await ev('__tp.game.snap.pending'))); i++) { await ev('__others()'); await sleep(200); } await ev('window.__still=true'); await sleep(1500); };
    /** His attack from his main phase, by real drags; then Ana's blocks. */
    const attack = async (list, blocks) => {
      await start('m'); await button('Next step'); for (let i = 0; i < 12 && !(await ev('__tp.asked(0)')); i++) { await ev('window.__still=false,window.__ask=false,__others()'); await sleep(200); }
      await ev('window.__still=true'); await sleep(1500); for (const [n, seat] of list) await carry(n, seat); await sleep(500); await button('Attack with'); await sleep(1200);
      for (let i = 0; i < 14 && !(await ev('__tp.asked(1)')); i++) { if ((await ev('__tp.game.snap.stack.priority')) === 0) await button('Next step'); else await ev('window.__still=false,window.__ask=true,__others(),window.__still=true'); await sleep(300); }
      await sleep(1200); await ev(`void __tp.game.anaBlocksBy(${JSON.stringify(blocks)})`); await settleBlocks(); say('BLOCKS IN', await ev('__tp.where()'));
    };
    const three = [['Centaur Courser', 1], ['Giant Spider', 1], ['Grizzly Bears', 2]];
    if (want('copen')) { await start('m'); await film('c-open', () => button('Next step'), appears, [0, 100, 200, 240, 400, 480, 600, 840, 960]); }
    if (want('c1')) { await attack(three, [['Boggart Brute', 'Giant Spider']]); await closing('c1-survive', three.map((x) => x[0]));
      if (width >= 700) { const OPENED = `/Tap a row to see the card/.test(document.body.innerText)`; say('  rows open after the close:', await ev(OPENED)); await words('after the close'); const e = await spot('[data-testid="event-line"]'); say('  event line', JSON.stringify(e)); if (e) { await finger(e.x, e.y); await sleep(1200); say('  after a tap on it, rows open:', await ev(OPENED)); keep('c1-line-tapped', await grab()); } }
    }
    if (want('c2')) { await attack(three, [['Hill Giant', 'Centaur Courser']]); await closing('c2-one-dies', three.map((x) => x[0])); }
    if (want('c4')) { await attack([['Serra Angel', 1], ['Grizzly Bears', 2]], []); await closing('c4-vigilance', ['Serra Angel', 'Grizzly Bears']); }
    if (want('c5')) { await start('mid'); await closing('c5-joined-midway', three.map((x) => x[0])); }
    if (want('c3')) {
      await start('w'); await ev(`void __tp.game.anaAttacksBy([['Wind Drake',0],['Hill Giant',0]])`); await ev('window.__still=true'); await goOn('__tp.asked(0)', 'Pass'); await sleep(1500);
      await pull('Giant Spider', 'Wind Drake'); await pull('Colossal Dreadmaw', 'Hill Giant'); await button('Block with'); await sleep(1500); say(await ev('__tp.where()')); await closing('c3-blockers', ['Giant Spider', 'Colossal Dreadmaw']);
    }
  }
  // 84760aec: the gap closes during the walk home. Every card of his followed each 1/60 s from the moment the lane begins to close.
  if (['g1', 'g1b', 'g2', 'g3', 'gp', 'gq', 'gu', 'gl', 'go', 'gf', 'gs', 'gt'].some(want)) {
    const M = [0, 100, 200, 400, 600, 840];
    const gapClose = async (name, m, { press = 'Next step', touch, still, touchAt = 200 } = {}) => {
      await start(m); await sleep(900); await ev(TRACK); say(`GAP ${name}: ${await ev('__tp.where()')}`);
      const ids = await ev(`__tp.view.players[0].zones.battlefield.map((i)=>[i,__tp.view.defs[__tp.view.cards[i].defId].name])`), list = JSON.stringify(ids.map((x) => x[0]));
      const AT = `(()=>{const l=__look();return{open:l.open,line:l.line,upper:l.upper,marks:document.querySelectorAll('[data-testid^="lane-total-"],[data-testid^="lane-through-"]').length,c:__copies(${list})}})()`;
      await ev('__clock.stop()'); const before = await grab(); keep(`${name}-before`, before); const t = await ev('__clock.now()'); await button(press); await ev('window.__still=false'); let at = t, first = null, zero = null;
      const row = (x) => Object.fromEntries(ids.map(([i]) => [i, (x.c[i] ?? []).filter((c) => c.in === 'row' && c.o > 0.02)[0]]).filter((e) => e[1]));
      let held = 0, heldWho = '', hold = false;
      while (at < t + 15000) {
        at = await ev(`__clock.to(${at}+1000/60,__others)`); const x = await ev(AT);
        if (first === null) { if (await ev(`!!document.querySelector('[data-testid="blow-lines"]')`)) { first = { at, x }; say(`  the blow ${Math.round(at - t)} ms after the press`); keep(`${name}-blow`, await grab()); } continue; }
        if (!hold && at - first.at > 1500) { hold = true; keep(`${name}-hold`, await grab()); say('  the hold, in the lane: ' + ids.filter(([i]) => (x.c[i] ?? []).some((c) => c.in === 'lane' && c.o > 0.02)).map((e) => e[1]).join(', ')); }
        const a = row(first.x), b = row(x);
        if (still ? Object.keys(a).some((i) => b[i] && Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y) > 1.5) : !x.open || !x.marks) { zero = { at, x }; break; }
        for (const i of Object.keys(a)) if (b[i]) { const d = Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y); if (d > held) { held = Math.round(d * 10) / 10; heldWho = Object.fromEntries(ids)[i]; } }
      }
      if (!zero) { say('  NOT REACHED', await ev('__tp.where()')); keep(`${name}-not-reached`, await grab()); return ev('__clock.go()'); }
      say(`  closing begins ${Math.round(zero.at - first.at)} ms after the blow, lane open ${zero.x.open}; during the blow and the hold his board moved at most ${held} pt (${heldWho})`);
      const rows = [[0, zero.x]], frames = [['0', await grab()]]; keep(`${name}-0000`, frames[0][1]);
      for (const ms of [...new Set([...M, ...Array.from({ length: 78 }, (_, i) => Math.round(((i + 1) * 1000) / 60))])].sort((a, b) => a - b)) {
        if (!ms) continue; await ev(`__clock.to(${zero.at + ms},__others)`);
        if (touch && ms === touchAt) { const x = await ev(AT); rows.push([ms, x]); keep(`${name}-touch-before`, await grab()); { const l = await ev('__look()'); say('  touch at', touchAt, 'line', l.line); } await touch(); const y = await ev(AT); rows.push([ms + 1, y]); await ev(`__clock.to(${zero.at + ms}+1000/60,__others)`); rows.push([ms + 17, await ev(AT)]); keep(`${name}-touch-after-17`, await grab()); continue; }
        if (touch && ms > touchAt && ms <= touchAt + 17) continue;
        rows.push([ms, await ev(AT)]); if (M.includes(ms)) { const d = await grab(); frames.push([String(ms), d]); keep(`${name}-${String(ms).padStart(4, '0')}`, d); }
      }
      await ev(`__clock.to(${zero.at + 3200},__others)`); rows.push([3200, await ev(AT)]); { const d = await grab(); frames.push(['settled', d]); keep(`${name}-settled`, d); } await ev('__clock.go()');
      fs.writeFileSync(path.join(out, `real-${real}-${name}.json`), JSON.stringify({ ids, blow: first.x, rows })); grids.push([`real-${real}-${name}-steps`, frames]); say('  ', await ev('__tp.where()'));
    };
    const board = async () => { const l = await ev('__look()'); const y = Math.min(height - 200, l.line + 130); say('  finger at 24,' + Math.round(y) + ' on', await ev(`(()=>{const e=document.elementFromPoint(24,${y});return e?.closest('[role="button"]')?.getAttribute('aria-label')??'the table'})()`)); await finger(24, y); };
    if (want('g1')) await gapClose('g1-rows', 'g1'); if (want('g1b')) await gapClose('g1b-rows', 'g1b');
    if (want('g2')) await gapClose('g2-middle', 'g2'); if (want('g3')) await gapClose('g3-nobody', 'mid');
    if (want('gp')) await gapClose('gp-pile', 'gp'); if (want('gq')) await gapClose('gq-pile-front', 'gq'); if (want('gf')) await gapClose('gf-first-strike', 'gf', { still: true });
    if (want('gs')) await gapClose('gs-stop', 'rc'); if (want('gt')) await gapClose('gt-touch', 'g1', { touch: board });
    if (want('gu')) for (const at of [100, 300]) await gapClose(`gu-touch-${at}`, 'g1', { touch: board, touchAt: at });
    if (want('gl')) await gapClose('gl-lone-token', 'gl');
    if (want('go')) {
      await start('m'); await sleep(900); await ev(TRACK); const ids = await ev(`__tp.view.players[0].zones.battlefield.map((i)=>[i,__tp.view.defs[__tp.view.cards[i].defId].name])`), list = JSON.stringify(ids.map((x) => x[0]));
      const AT = `(()=>{const l=__look();return{open:l.open,line:l.line,upper:l.upper,c:__copies(${list})}})()`;
      await ev('__clock.stop()'); const t = await ev('__clock.now()'), was = (await ev(AT)).line; await button('Next step'); await ev('window.__still=false'); let at = t, zero = null;
      while (at < t + 9000) { at = await ev(`__clock.to(${at}+1000/60,__others)`); if ((await ev(AT)).line !== was) { zero = at; break; } }
      if (zero === null) { say('  OPENING NOT REACHED', await ev('__tp.where()')); await ev('__clock.go()'); }
      else {
        await ev(`__clock.to(${zero + 200},__others)`); const rows = [[200, await ev(AT)]]; keep('go-open-touch-before', await grab()); await board();
        rows.push([201, await ev(AT)]); for (const d of [217, 233, 300, 600, 1000, 3000]) { await ev(`__clock.to(${zero + d},__others)`); rows.push([d, await ev(AT)]); if (d === 217) keep('go-open-touch-after-17', await grab()); }
        keep('go-open-settled', await grab()); await ev('__clock.go()'); say(`  OPENING from line ${was}: ` + rows.map(([m, x]) => `${m}: line ${x.line} upper ${x.upper}`).join(' | ')); fs.writeFileSync(path.join(out, `real-${real}-go-open.json`), JSON.stringify({ ids, rows }));
      }
    }
  }
  // cd8f03d3: the stop's line. Zero = the lane lets go of the blow (its marks leave), or the press at the second stop.
  if (['t1', 't2', 'o1', 'o2', 'o3', 'o4'].some(want)) {
    const M = [0, 200, 300, 320, 340, 400, 500, 600, 840];
    const LINE = `(()=>{const n=(x)=>Math.round(x*10)/10,b=(e)=>{if(!e)return null;const r=e.getBoundingClientRect();return[n(r.x),n(r.y),n(r.width),n(r.height)]},e=document.querySelector('[data-testid="event-line"]'),o=(e)=>{let v=1;for(let x=e;x&&x!==document.body;x=x.parentElement)v*=+getComputedStyle(x).opacity;return n(v)};
      const texts=e?[...e.querySelectorAll('[dir="auto"]')].filter((t)=>!t.parentElement.closest('[dir="auto"]')).map((t)=>{const g=document.createRange();g.selectNodeContents(t);const r=t.getBoundingClientRect(),rows=[...new Set([...g.getClientRects()].map((c)=>Math.round(c.y)))].length;return{t:t.innerText.replace(/\\s+/g,' '),box:[n(r.width),n(r.height)],rows,cut:t.scrollHeight-t.clientHeight>1||t.scrollWidth-t.clientWidth>1}}):null;
      const img=e?.querySelector('img');const strip=document.querySelector('[data-testid="lane-says"]');
      return{at:__tp.game.t.step+' priority '+__tp.game.snap.stack.priority,open:__look().open,event:b(e),o:e?o(e):null,texts,img:img?img.src.split('/').slice(-1)[0].slice(0,40):null,strip:strip?.innerText.replace(/\\n/g,' / ')??null,line:__look().line,...(()=>{const T=document.querySelector('[data-testid="step-track"]'),R=(e)=>{const r=e.getBoundingClientRect();return[n(r.x),n(r.y),n(r.right),n(r.bottom)]};if(!T)return{};const t=R(T);
        const over=[...document.querySelectorAll('[dir="auto"],img')].filter((e)=>!T.contains(e)&&o(e)>.3).map((e)=>[(e.innerText||e.closest('[data-testid]')?.dataset.testid||'picture').replace(/\\s+/g,' '),R(e)]).filter(([,b])=>b[0]<t[2]-1&&t[0]<b[2]-1&&b[1]<t[3]-1&&t[1]<b[3]-1);
        const small=[...document.querySelectorAll('[role="button"]')].filter((e)=>/^(Next step|Avanzar|Pass|Pasar)(\\s|$)/.test(e.innerText.trim())&&e.getBoundingClientRect().width).map((e)=>({btn:R(e),lines:[...e.querySelectorAll('[dir="auto"]')].map((d)=>{const g=document.createRange();g.selectNodeContents(d);return{t:d.innerText,box:R(d),text:n(g.getBoundingClientRect().width),cut:d.scrollWidth-d.clientWidth>1||d.scrollHeight-d.clientHeight>1}})}));
        const cross=[...document.querySelectorAll('[role="button"]')].filter((e)=>{const r=e.getBoundingClientRect();return r.width>36&&r.width<60&&Math.abs(r.width-r.height)<2&&r.x>innerWidth-70&&r.y>innerHeight*.4&&r.y<innerHeight-110}).map((e)=>[e.getAttribute('aria-label'),R(e)]);
        return{track:t,mid:n((t[0]+t[2])/2),words:[...T.querySelectorAll('[dir="auto"]')].map((d)=>d.innerText+(d.scrollWidth-d.clientWidth>1?' CUT':'')).join(' '),over,small,cross}})()}})()`;
    const stop = async (name, act, blowFirst) => {
      await ev(TRACK); const hand = await ev('__tp.view.players[0].zones.hand'), mine = await ev(`__tp.view.players[0].zones.battlefield.map((i)=>[i,__tp.view.defs[__tp.view.cards[i].defId].name])`), hers = await ev(`__tp.view.players[1].zones.battlefield.map((i)=>[i,'her '+__tp.view.defs[__tp.view.cards[i].defId].name])`);
      const ids = [...hand.map((i, k) => [i, 'hand' + k]), ...mine, ...hers], C = `__copies(${JSON.stringify(ids.map((x) => x[0]))})`, MARKS = `document.querySelectorAll('[data-testid^="lane-total-"],[data-testid^="lane-through-"]').length`;
      say(`STOP ${name}: ${await ev('__tp.where()')}`); await ev('__clock.stop()'); const t = await ev('__clock.now()'), before = await grab(); keep(`${name}-before`, before); say('  before', JSON.stringify(await ev(LINE))); await act(); await ev('window.__still=false'); let at = t, zero = blowFirst ? null : t, blew = false;
      while (zero === null && at < t + 15000) { at = await ev(`__clock.to(${at}+1000/60,__others)`); if (!blew) blew = await ev(`!!document.querySelector('[data-testid="blow-lines"]')`); else if (!(await ev(MARKS))) zero = at; }
      if (zero === null) { say('  NOT REACHED', await ev('__tp.where()')); keep(`${name}-not-reached`, await grab()); return ev('__clock.go()'); }
      const rows = [], frames = []; let was = '';
      for (const ms of [...new Set([...M, ...Array.from({ length: 90 }, (_, i) => Math.round(((i + 1) * 1000) / 60))])].sort((a, b) => a - b)) {
        if (ms) await ev(`__clock.to(${zero + ms},__others)`); const x = await ev(LINE); rows.push([ms, { ...x, c: await ev(C) }]);
        const key = JSON.stringify([x.at, x.open, x.texts, x.img, x.strip, x.words, x.small?.map((b) => b.lines.map((l) => l.t))]); if (key !== was) { console.log(`    @${ms}: ${JSON.stringify(x)}`); keep(`${name}-changed-${String(ms).padStart(4, '0')}`, await grab()); } was = key;
        if (M.includes(ms)) { const d = await grab(); frames.push([String(ms), d]); keep(`${name}-${String(ms).padStart(4, '0')}`, d); }
      }
      await ev(`__clock.to(${zero + 4000},__others)`); rows.push([4000, { ...(await ev(LINE)), c: await ev(C) }]); const d = await grab(); frames.push(['settled', d]); keep(`${name}-settled`, d); say('  settled', JSON.stringify(await ev(LINE)), await ev('__tp.where()'));
      await ev('window.__still=true'); await ev('__clock.go()'); await sleep(300); fs.writeFileSync(path.join(out, `real-${real}-${name}.json`), JSON.stringify({ ids, rows })); grids.push([`real-${real}-${name}-steps`, frames]);
    };
    const pass = async () => (/@es/.test(real) ? (await button('Avanzar')) || (await button('Pasar')) : (await button('Next step')) || (await button('Pass')));
    if (want('t1')) { await start('rc'); await sleep(900); await stop('t1-after-damage', pass, true); await stop('t1-end-of-combat', pass, false); await stop('t1-out', pass, false); }
    // a30700a5: one pass after the damage ends the combat (o1); held at every chance to answer, he gets the second stop (o2); Maze of Ith, at 812 (o3).
    const quick = async (ms = 6500) => { await ev('__clock.stop()'); const t = await ev('__clock.now()'); await pass(); await ev('window.__still=false'); await ev(`__clock.to(${t + ms},__others)`); await ev('window.__still=true'); await ev('__clock.go()'); await sleep(300); };
    if (want('o1')) { await start('rc'); await sleep(900); await stop('o1-after-damage', pass, true); await stop('o1-one-pass', pass, false); }
    // (o4: the same line with other numbers put into its text by the script: is there room for them?)
    const ROOM = `(()=>{const e=[...document.querySelectorAll('[data-testid="event-line"] [dir="auto"]')].find((e)=>/Reconnaissance/.test(e.innerText)),g=document.createRange(),b=e.getBoundingClientRect();g.selectNodeContents(e);const rows={};for(const r of g.getClientRects())rows[Math.round(r.y)]=Math.max(rows[Math.round(r.y)]??0,r.right);return{width:b.width,leftOnEachRow:Object.values(rows).map((x)=>Math.round((b.right-x)*10)/10)}})()`;
    if (want('o4')) { await start('rc'); await sleep(900); await quick(); const was = await ev(`[...document.querySelectorAll('[data-testid="event-line"] [dir="auto"]')].map((e)=>e.innerText).find((t)=>/Reconnaissance/.test(t))`); say('  line:', was);
      for (const [k, to] of [['3-33', was], ['13-33', was.replace('· 3 ', '· 13 ')], ['13-133', was.replace('· 3 ', '· 13 ').replace(/33$/, '133')]]) { await ev(`(()=>{const e=[...document.querySelectorAll('[data-testid="event-line"] [dir="auto"]')].find((e)=>/Reconnaissance/.test(e.innerText));const w=document.createTreeWalker(e,4);const n=w.nextNode();n.nodeValue=${JSON.stringify(to)};let m;while(m=w.nextNode())m.nodeValue=''})()`); await sleep(200); say(`  "${to}":`, JSON.stringify((await ev(LINE)).texts[1]), JSON.stringify(await ev(ROOM))); keep(`o4-text-${k}`, await grab()); } }
    if (want('o2')) { await start('rc'); await sleep(900); say('  hand raised:', await ev(`__tp.act(0,{kind:'hold',seat:0,on:true,mode:'could'})`) ?? 'yes'); await quick(); await stop('o2-last-chance', pass, false); await stop('o2-out', pass, false); }
    if (want('o3') && height === 812) want.maze = true;
    if (want('t2') || want.maze) {
      await start('rm'); await sleep(1000); await pull('Grizzly Bears', 'Hill Giant', 't2-block'); await button(/@es/.test(real) ? 'Bloquear con' : 'Block with'); await sleep(1200); for (let i = 0; i < 12 && !((await ev('__tp.game.snap.stack.priority')) === 0 && !(await ev('__tp.game.snap.pending'))); i++) { await ev('window.__still=false,__others(),window.__still=true'); await sleep(300); }
      await stop(want.maze ? 'o3-maze' : 't2-maze', pass, true); await stop(want.maze ? 'o3-maze-one-pass' : 't2-maze-end', pass, false);
    }
  }
  // 9f62bbe8: the stop after combat damage. s1: he controls Reconnaissance. s2: he is attacked, Maze of Ith his. s3: Ana's Maze.
  if (['s1', 's2', 's3', 's4'].some(want)) {
    const INLANE = `(()=>{const o=(e)=>{let v=1;for(let x=e;x&&x!==document.body;x=x.parentElement)v*=+getComputedStyle(x).opacity;return Math.round(v*100)/100},R=(e)=>{const r=e.getBoundingClientRect();return[r.x,r.y,r.width,r.height].map((x)=>Math.round(x*10)/10).join()},q=(s)=>[...document.querySelectorAll(s)],nm=(i)=>(__tp.view.cards[i]?.controller?'hers ':'his ')+(__tp.view.defs[__tp.view.cards[i]?.defId]?.name??i),lane=document.querySelector('[data-testid="combat-lane"]');
      return{open:!!lane?.getAttribute('aria-label'),says:lane?.getAttribute('aria-label'),cards:q('[data-testid^="lane-card-"]').map((e)=>nm(e.dataset.testid.slice(10).split('@')[0])+' '+R(e)+' o'+o(e)),marks:q('[data-testid^="lane-through-"],[data-testid^="lane-total-"],[data-testid^="lane-all-"],[data-testid^="lane-fell-"],[data-testid^="lane-fading-"],[data-testid^="lane-place-"],[data-testid^="lane-slot-"],[data-testid^="lane-empty-"]').map((e)=>e.dataset.testid.replace(/c\\d+/,(i)=>nm(i))+' "'+e.innerText.replace(/\\s+/g,' ')+'" o'+o(e)),texts:[...(lane?.querySelectorAll('[dir="auto"]')??[])].filter((e)=>o(e)>.05&&e.innerText.trim()).map((e)=>e.innerText.replace(/\\s+/g,' ')),shapes:[...(lane?.querySelectorAll('svg path,svg line')??[])].filter((e)=>o(e)>.05).length,strip:document.querySelector('[data-testid="lane-says"]')?.innerText.replace(/\\n/g,' / ')??null,event:document.querySelector('[data-testid="event-line"]')?.innerText.replace(/\\n/g,' / ')??null,track:document.querySelector('[data-testid="step-track"]')?.getAttribute('aria-label')??null,upper:__look().upper,line:__look().line}})()`;
    /** From a press, a frame every 100 ms; `from`: zero is the first drawing that has it. The named cards followed, every 1/60 s. */
    const roll = async (name, act, { from, ms = 1200, who = [] } = {}) => {
      await ev(TRACK); const ids = await ev(`(${JSON.stringify(who)}).map(([n,s])=>[n,(__tp.find(s??0,n).find((i)=>document.querySelector('[data-testid="lane-card-'+i+'"]'))??__tp.find(s??0,n)[0])])`), list = JSON.stringify(ids.map((x) => x[1]));
      await ev('__clock.stop()'); const before = await grab(), t = await ev('__clock.now()'); say(`ROLL ${name}: before`, JSON.stringify(await ev(INLANE))); await act(); await ev('window.__still=false'); let at = t, zero = from ? null : t;
      while (zero === null && at < t + 9000) { at = await ev(`__clock.to(${at}+1000/60,__others)`); if (await ev(from)) zero = at; }
      if (zero === null) { say('  NOT REACHED', await ev('__tp.where()')); keep(`${name}-not-reached`, await grab()); return ev('__clock.go()'); }
      say(`  zero ${Math.round(zero - t)} ms after the press; ${await ev('__tp.where()')}`); const frames = [['before', before]], rows = []; let was = '';
      for (let k = 0; k <= ms / 100 * 6; k++) {
        const m = Math.round(k * 1000 / 60); if (k) await ev(`__clock.to(${zero + k * 1000 / 60},__others)`); const c = ids.length ? await ev(`__copies(${list})`) : {}; rows.push([m, c]);
        if (k % 6 === 0) { const x = await ev(INLANE), key = JSON.stringify(x); if (key !== was) console.log(`    @${m}: ${key}`); was = key; const d = await grab(); frames.push([String(m), d]); keep(`${name}-${String(m).padStart(4, '0')}`, d); }
      }
      for (const [n, i] of ids) { const seen = (r) => (r[1][i] ?? []).filter((c) => c.o > 0.02); let jump = [0, 0], turn = [0, 0]; for (let k = 1; k < rows.length; k++) { const a = seen(rows[k - 1])[0], b = seen(rows[k])[0]; if (a && b) { const j = Math.hypot(a.x - b.x, a.y - b.y), r = Math.abs(a.turn - b.turn); if (j > jump[0]) jump = [Math.round(j * 10) / 10, rows[k][0]]; if (r > turn[0]) turn = [Math.round(r * 10) / 10, rows[k][0]]; } }
        console.log(`    ${n}: ${rows.filter((_, k) => k % 6 === 0).map((r) => `${r[0]}: ${seen(r).map((c) => `${c.in} ${c.x},${c.y} t${c.turn} o${c.o}`).join(' & ') || 'NOWHERE'}`).join(' | ')}`); console.log(`      largest step ${jump[0]} at ${jump[1]}; largest turn ${turn[0]} at ${turn[1]}; two at [${rows.filter((r) => seen(r).length > 1).map((r) => r[0])}]; none at [${rows.filter((r) => !seen(r).length).map((r) => r[0])}]`); }
      await ev(`__clock.to(${zero + ms + 1500},__others)`); await ev('window.__still=true'); await ev('__clock.go()'); await sleep(400); const d = await grab(); frames.push(['settled', d]); keep(`${name}-settled`, d); say('  settled:', JSON.stringify(await ev(INLANE)), await ev('__tp.where()')); await words('settled');
      grids.push([`real-${real}-${name}-every-100`, frames]);
    };
    const blow = `!!document.querySelector('[data-testid="blow-lines"]')`, pass = async () => (await button('Next step')) || (await button('Pass'));
    if (want('s1')) {
      const who = [['Boggart Brute'], ['Centaur Courser'], ['Craw Wurm', 1]];
      await start('rc'); say(await ev('__tp.where()')); await sleep(800); await words('before the damage'); await roll('s1-damage', pass, { from: blow, ms: 4200, who });
      const l = await ev('__look()'); await pull('Grizzly Bears', { x: width / 2, y: (l.line + l.upper) / 2 }, 's1-drag'); await sleep(2500);
      await roll('s1-pass-one', pass, { ms: 1500, who: [who[0], who[2]] }); await roll('s1-pass-two', pass, { ms: 1500, who: [who[0], who[2]] });
    }
    if (want('s4')) { await start('rc'); await sleep(600); await pass(); await ev('window.__still=false'); for (let i = 0; i < 20; i++) { await ev('__others()'); await sleep(250); } await ev('window.__still=true'); say('USED:', await ev('__tp.where()')); await tap(0, 'Reconnaissance'); await sleep(1500); keep('s4-tapped', await grab()); await words('Reconnaissance tapped');
      const row = await ev(`(()=>{const e=[...document.querySelectorAll('[role="button"]')].find((e)=>/Remove target attacking/.test(e.innerText)&&e.getBoundingClientRect().height<120);if(!e)return null;const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`); say('  the ability', JSON.stringify(row)); await finger(row.x, row.y); await sleep(1500); keep('s4-used', await grab()); await words('the ability pressed'); say('  ', await ev('__tp.where()'));
      if (/asked 0/.test(await ev('__tp.where()'))) { const c = await ev(`(()=>{const e=[...document.querySelectorAll('[dir="auto"]')].find((e)=>e.innerText.trim()==='Boggart Brute'&&e.getBoundingClientRect().width);if(!e)return null;const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y-60}})()`); if (c) { await finger(c.x, c.y); await sleep(700); const b = await ev(`(()=>{const e=[...document.querySelectorAll('[role="button"]')].filter((e)=>/^(Choose|Done|Confirm|Answer)/.test(e.innerText.trim())&&e.getBoundingClientRect().width&&e.getAttribute('aria-disabled')!=='true').pop();if(!e)return null;const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2,t:e.innerText}})()`); say('  answer button', JSON.stringify(b)); keep('s4-aimed', await grab()); if (b) await finger(b.x, b.y); await sleep(1200); } say('  ', await ev('__tp.where()')); }
      await ev('window.__still=false'); for (let i = 0; i < 16; i++) { await ev('__others()'); await sleep(250); } await ev('window.__still=true'); keep('s4-after', await grab()); await words('after it'); say('  ', await ev('__tp.where()'), 'Brute tapped:', await ev(`__tp.view.cards[__tp.find(0,'Boggart Brute')[0]].tapped`)); await roll('s4-resolve', () => button('Resolve'), { ms: 2400, who: [['Boggart Brute']] }); say('  Brute tapped:', await ev(`__tp.view.cards[__tp.find(0,'Boggart Brute')[0]].tapped`)); }
    if (want('s3')) { await start('ra'); await ev('window.__anaThinks=true'); await sleep(800); await roll('s3-damage', pass, { from: blow, ms: 4200, who: [['Boggart Brute']] }); }
    if (want('s2')) {
      await start('rm'); await sleep(1000); await words('asked'); await pull('Grizzly Bears', 'Hill Giant', 's2-block'); await button('Block with'); await sleep(1200); for (let i = 0; i < 12 && !((await ev('__tp.game.snap.stack.priority')) === 0 && !(await ev('__tp.game.snap.pending'))); i++) { await ev('window.__still=false,__others(),window.__still=true'); await sleep(300); }
      say(await ev('__tp.where()')); await words('blocks in'); await roll('s2-damage', pass, { from: blow, ms: 4200, who: [['Wind Drake', 1], ['Hill Giant', 1], ['Grizzly Bears']] });
      await roll('s2-pass-one', pass, { ms: 1000, who: [['Wind Drake', 1]] }); await roll('s2-pass-two', pass, { ms: 1000, who: [['Wind Drake', 1]] });
    }
  }
  // "Whole table" folds the lane (94a653ce): fold, foldlift, folddmg, foldblow.
  if (['fold', 'foldglance', 'foldlift', 'folddmg', 'foldblow', 'f1', 'f2', 'f3', 'f4', 'n1', 'n2', 'n3'].some(want)) {
    const FOLD = `(()=>{const n=(x)=>Math.round(x*10)/10,q=(s)=>document.querySelector('[data-testid="'+s+'"]'),o=(e)=>{let v=1;for(let x=e;x&&x!==document.body;x=x.parentElement)v*=+getComputedStyle(x).opacity;return Math.round(v*100)/100},R=(e)=>{const r=e.getBoundingClientRect();return[r.x,r.y,r.width,r.height].map(n)},nm=(i)=>__tp.view.defs[__tp.view.cards[i]?.defId]?.name??i,l=__look();
      const own=__tp.view.players[0].zones.battlefield.map((i)=>[i,__tp.elementOf(i)]).filter((x)=>x[1]).map(([i,e])=>({i,n:nm(i),r:R(e),o:o(e)}));window.__own??=own;const was=new Map(window.__own.map((c)=>[c.i,c]));
      const moved=own.filter((c)=>was.has(c.i)&&c.r.some((v,k)=>Math.abs(v-was.get(c.i).r[k])>.2)).map((c)=>c.n+' '+was.get(c.i).r+' > '+c.r),faded=own.filter((c)=>was.has(c.i)&&c.o!==was.get(c.i).o).map((c)=>c.n+' '+c.o),came=own.filter((c)=>!was.has(c.i)).map((c)=>c.n+' '+c.o),went=window.__own.filter((c)=>!own.some((x)=>x.i===c.i)).map((c)=>c.n);
      const wide=(s)=>{const w=__tp.view.players[s].zones.battlefield.filter((i)=>/Creature/.test(__tp.view.defs[__tp.view.cards[i].defId]?.typeLine??'')).map((i)=>__tp.elementOf(i)).filter(Boolean).map((e)=>[R(e)[2],R(e)[3],o(e)]);return w.length?{cards:w.length,w:Math.min(...w.map((x)=>x[0])),h:Math.min(...w.map((x)=>x[1])),seen:Math.max(...w.map((x)=>x[2]))}:null};
      const edges=[...document.querySelectorAll('[data-testid^="fight-edge-"]')].map((e)=>{const i=e.dataset.testid.slice(11),r=R(e);return nm(i)+(__tp.view.cards[i]?.controller?' (hers)':' (his)')+' '+r+' edge '+n(parseFloat(getComputedStyle(e).borderTopWidth)*(e.offsetWidth?Math.min(e.getBoundingClientRect().width/e.offsetWidth,e.getBoundingClientRect().width/e.offsetHeight*1):1)*10)/10+' o'+o(e)});
      const cards=[...document.querySelectorAll('[data-testid^="lane-card-"]')].map((e)=>{const i=e.dataset.testid.slice(10).split('@')[0];return nm(i)+(__tp.view.cards[i]?.controller?' (hers)':' (his)')+' '+R(e)+' o'+o(e)});
      const link=q('whole-table'),says=q('lane-says');
      return{upper:l.upper,line:l.line,lane:n(l.line-l.upper),track:q('step-track')&&[R(q('step-track')),o(q('step-track'))],light:[l.light,l.lightSeen],moved,faded,came,went,large:wide(1),edges,cards,board:l.theirBoard,link:link&&[getComputedStyle(link.querySelector('[dir]')??link).color,link.getAttribute('aria-selected'),R(link)],strip:says?.innerText.replace(/\\n/g,' / ')??q('event-line')?.innerText??null,cut:__words().cut}})()`.replace(/\\\\/g, '\\');
    const log = (ms, x) => console.log(`    ${String(ms).padStart(7)}: upper ${x.upper} lane ${x.lane} line ${x.line} track ${JSON.stringify(x.track)} light ${x.light} | moved ${x.moved.length}${x.moved.length ? ` (${x.moved.slice(0, 3).join('; ')})` : ''} faded [${x.faded}] came [${x.came}] went [${x.went}] | large ${JSON.stringify(x.large)} board ${x.board} | edges ${x.edges.length}: ${x.edges.join('; ')} | cards ${x.cards.length}: ${x.cards.filter((c) => +c.split(',')[2] >= 26).join('; ')}`);
    /** Stepped from the press: a frame and a measure at each mark. */
    const steps = async (name, act, marks = [0, 50, 100, 140, 200, 240, 280, 340, 420, 600]) => {
      await ev('__clock.stop()'); await ev('window.__own=null,__hold(),void 0'); const b = await ev(FOLD); say(`STEPS ${name}`); log('before', b); const frames = [['before', await grab()]]; const t = await ev('__clock.now()'); await act();
      for (const ms of [...marks, 3000]) { await ev(`__clock.to(${t + 17 + ms})`); log(ms === 3000 ? 'settled' : ms, await ev(FOLD)); const d = await grab(), k = ms === 3000 ? 'settled' : String(ms).padStart(4, '0'); frames.push([k, d]); keep(`${name}-${k}`, d); }
      const x = await ev(FOLD); say('  settled:', JSON.stringify({ link: x.link, strip: x.strip, cut: x.cut })); say('  nodes in his half:', await ev('window.__new.length')); await ev('__clock.go()'); grids.push([`real-${real}-${name}-steps`, frames]); return x;
    };
    const crop = async (name, r, scale = 4) => keep(`${name}-crop`, (await send('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, r[0]), y: Math.max(0, r[1]), width: Math.min(r[2], width - Math.max(0, r[0])), height: r[3], scale } })).data);
    const scene5 = async () => { await start('m'); await through(); await ev(`void __tp.game.anaBlocksBy([['Hill Giant','Centaur Courser'],['Boggart Brute','Youthful Knight']])`); await ev('window.__still=false,window.__ask=false'); for (let i = 0; i < 40 && !((await ev('__tp.game.snap.stack.priority')) === 0 && !(await ev('__tp.game.snap.pending'))); i++) { await ev('__others()'); await sleep(200); } await ev('window.__still=true'); await sleep(1500); say('SCENE 5', await ev('__tp.where()')); };
    const link = () => press('[data-testid="whole-table"]'), fold = async () => { await link(); await sleep(1200); const x = await ev(FOLD); say('  folded:', x.lane === 28, 'lane', x.lane, 'link', JSON.stringify(x.link)); return x; };
    if (want('fold')) {
      await scene5(); await words('blocks in'); const x = await steps('fold', link), y = x.upper;
      await crop('fold-theirs', [0, y - 230, width, 270]); await crop('fold-his', [0, x.line - 10, width, 170]); await words('folded'); await measure('folded');
      await steps('unfold', link); await words('unfolded');
      const at = await ev(`(()=>{const r=document.querySelector('[data-testid="whole-table"]').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`); await finger(at.x, at.y); await sleep(1200); say('  by a finger: lane', (await ev(FOLD)).lane); await finger(at.x, at.y); await sleep(1200); say('  again: lane', (await ev(FOLD)).lane);
    }
    if (want('foldglance')) {
      await scene5(); await fold(); for (const n of [2, 3, 1]) { const at = await ev(`(()=>{const r=document.querySelector('[data-testid="glance-${n}"]')?.getBoundingClientRect();return r&&r.width?{x:r.x+r.width/2,y:r.y+r.height-8}:null})()`); if (!at) { say('no small board', n); continue; } await finger(at.x, at.y); await sleep(1500); const x = await ev(FOLD); say(`SMALL BOARD of ${n} tapped: name ${await ev(`document.querySelector('[data-testid="their-name"]')?.innerText`)}`, JSON.stringify({ lane: x.lane, moved: x.moved.length, edges: x.edges })); keep(`foldglance-${n}`, await grab()); await crop(`foldglance-${n}`, [0, 100, width, x.upper - 90]); if (x.lane > 40) await fold(); }
    }
    // Its four changes (f4566773): no words on the cards, the turn on the way, the small boards, the answers off.
    const TEXTS = `(()=>{const n=(x)=>Math.round(x*10)/10,o=(e)=>{let v=1;for(let x=e;x&&x!==document.body;x=x.parentElement)v*=+getComputedStyle(x).opacity;return v},leaf=(s)=>[...(document.querySelector('[data-testid="'+s+'"]')?.querySelectorAll('[dir="auto"]')??[])].filter((e)=>e.innerText.trim()&&o(e)>.1&&e.getBoundingClientRect().width).map((e)=>{const r=e.getBoundingClientRect();return{t:e.innerText.replace(/\\s+/g,' ').trim(),x:n(r.x),y:n(r.y),w:n(r.width),cut:e.scrollWidth>e.clientWidth+1}}),all=[...leaf('pane-theirs'),...leaf('pane-mine')];
      return{piles:all.filter((x)=>/^×/.test(x.t)).map((x)=>x.t+' '+x.x+','+x.y+' w'+x.w+(x.cut?' CUT':'')),words:all.filter((x)=>/dies|block|attack|→|lives|deals/i.test(x.t)).map((x)=>x.t),others:[...new Set(all.map((x)=>x.t).filter((t)=>!/^(×\\d+|-?\\d+\\/-?\\d+)$/.test(t)))],small:[1,2,3].map((i)=>document.querySelector('[data-testid="glance-'+i+'"]')).filter((e)=>e&&e.getBoundingClientRect().width).map((e)=>e.dataset.testid+': '+e.innerText.replace(/\\s+/g,' ')+' | pictures '+[...e.querySelectorAll('[data-testid^="glance-tile-"],img')].length)}})()`;
    const texts = async (what) => { const x = await ev(FOLD); say(`  TEXTS ${what}:`, JSON.stringify(await ev(TEXTS))); say(`    large ${JSON.stringify(x.large)} his ${JSON.stringify(await ev(`(()=>{const w=__tp.view.players[0].zones.battlefield.map((i)=>__tp.elementOf(i)).filter(Boolean).map((e)=>Math.round(e.getBoundingClientRect().width*10)/10);return[Math.min(...w),Math.max(...w)]})()`))} edges ${x.edges.join('; ')} strip ${x.strip}`); return x; };
    const near = async (name, x) => { await crop(`${name}-theirs`, [0, Math.max(60, x.upper - 330), width, Math.min(330, x.upper - 60) + 30]); await crop(`${name}-his`, [0, x.line - 10, width, 190]); };
    // 9f62bbe8: a pile's number whole. n1: Ana attacks him; n2: he divides (large, then her small board).
    const NUM = `(()=>{const n=(x)=>Math.round(x*10)/10,R=(e)=>{const r=e.getBoundingClientRect();return{x:n(r.x),y:n(r.y),w:n(r.width),h:n(r.height)}};return[...document.querySelectorAll('[data-testid="pane-theirs"] [dir="auto"],[data-testid^="glance-"] [dir="auto"]')].filter((e)=>/^×\\d+$/.test(e.innerText.trim())&&e.getBoundingClientRect().width).map((e)=>{const r=e.getBoundingClientRect(),pts=[];for(let i=1;i<10;i++)for(let j=1;j<6;j++)pts.push([r.x+r.width*i/10,r.y+r.height*j/6]);const at=(p)=>document.elementsFromPoint(...p),box=e.parentElement;const over=new Set();for(const p of pts){for(const x of at(p)){if(x===e||box.contains(x)||x.contains(e))break;if(x.tagName==='IMG'||parseFloat(getComputedStyle(x).borderTopWidth)>.3)over.add((x.closest('[data-testid]')?.dataset.testid??x.tagName))}}return{t:e.innerText,...R(e),over:[...over]}})})()`;
    const TILES = `[1,2,3].flatMap((k)=>{const g=document.querySelector('[data-testid="glance-'+k+'"]');if(!g)return[];const n=(x)=>Math.round(x*10)/10;return[...g.querySelectorAll('img')].filter((e)=>e.getBoundingClientRect().width).map((e)=>{let t=e;while(t.parentElement!==g&&getComputedStyle(t).overflow!=='hidden')t=t.parentElement;const a=t.getBoundingClientRect(),b=e.getBoundingClientRect();return{board:k,edge:!!e.closest('[data-testid^="fight-edge-"]'),tile:[a.x,a.y,a.width,a.height].map(n).join(),picture:[b.x-a.x,b.y-a.y,b.width,b.height].map(n).join()}})})`;
    if (want('n1')) { await start('b'); await sleep(800); await fold(); const x = await texts('Ana attacks him'); keep('n1-ana', await grab()); await near('n1-ana', x); say('  NUMBERS', JSON.stringify(await ev(NUM))); }
    if (want('n3')) {
      await start('e'); await sleep(800); await fold(); const at = await ev(`(()=>{const r=document.querySelector('[data-testid="glance-2"]').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height-8}})()`); await finger(at.x, at.y); await sleep(1500); if ((await ev(FOLD)).lane > 40) await fold(); await texts("Beto's large, a pile among her blockers"); say('  NUMBERS', JSON.stringify(await ev(NUM)));
      const g = await ev(`(()=>{const r=document.querySelector('[data-testid="glance-1"]').getBoundingClientRect();return[r.x,r.y,r.width,r.height]})()`); await crop('n3-small-board', g, 8);
    }
    if (want('n2')) {
      await start('t'); await sleep(800); await goOn(`__tp.asked(0)||__tp.game.question?.kind==='divide'`); await sleep(1500); await fold(); let x = await texts('dividing'); keep('n2-dividing', await grab()); await near('n2-dividing', x); say('  NUMBERS', JSON.stringify(await ev(NUM)));
      const at = await ev(`(()=>{const r=document.querySelector('[data-testid="glance-2"]').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height-8}})()`); await finger(at.x, at.y); await sleep(1500); if ((await ev(FOLD)).lane > 40) await fold(); x = await texts("Beto's large, dividing"); keep('n2-small', await grab()); await near('n2-small', x); say('  NUMBERS', JSON.stringify(await ev(NUM))); say('  TILES', JSON.stringify(await ev(TILES)));
      const g = await ev(`(()=>{const r=document.querySelector('[data-testid="glance-1"]').getBoundingClientRect();return[r.x,r.y,r.width,r.height]})()`); await crop('n2-small-board', g, 8);
    }
    if (want('f1')) {
      await scene5(); await fold(); let x = await texts("her blockers, her board large"); keep('f1-blocks', await grab()); await near('f1-blocks', x);
      await start('b'); await sleep(800); await fold(); x = await texts('Ana attacks him'); keep('f1-ana', await grab()); await near('f1-ana', x);
    }
    if (want('f2')) {
      const EDGES = `[...document.querySelectorAll('[data-testid^="fight-edge-"]')].map((e)=>{let v=1;for(let x=e;x&&x!==document.body;x=x.parentElement)v*=+getComputedStyle(x).opacity;const i=e.dataset.testid.slice(11);return[__tp.view.defs[__tp.view.cards[i].defId].name+(__tp.view.cards[i].controller?' hers':''),Math.round(v*100)/100]}).filter((x)=>x[1]>.02)`;
      const who = [['Centaur Courser'], ['Youthful Knight'], ['Serra Angel'], ['Hill Giant', 1], ['Boggart Brute', 1]], M = [0, 50, 100, 140, 200, 240, 280, 340, 420];
      await scene5(); await flight('f2-fold', who, link, 'true', M, { extra: EDGES, all: 600 }); await sleep(500); await flight('f2-unfold', who, link, 'true', M, { extra: EDGES, all: 600 });
    }
    if (want('f3')) {
      const other = async (name) => { const at = await ev(`(()=>{const r=document.querySelector('[data-testid="glance-2"]')?.getBoundingClientRect();return r&&{x:r.x+r.width/2,y:r.y+r.height-8}})()`); await finger(at.x, at.y); await sleep(1500); if ((await ev(FOLD)).lane > 40) await fold(); const x = await texts(`Beto's board large, ${name}`); keep(`f3-${name}`, await grab()); await near(`f3-${name}`, x); };
      await scene5(); await fold(); await other('two-blockers');
      await start('t3'); say(await ev('__tp.where()')); await sleep(800); await fold(); await other('three-blockers');
    }
    if (want('f4')) {
      const sent = `JSON.stringify([__tp.game.snap.pending,__tp.game.snap.stack,__tp.game.question??null,__tp.where()])`, bar = async () => (await ev('__words()')).bar.join(' | ');
      const off = async (name, labels, main) => {
        await words(`${name}, before the fold`); await fold(); const x = await ev(FOLD); keep(`f4-${name}`, await grab()); say(`  FOLDED ${name}: strip "${x.strip}" cut ${JSON.stringify(x.cut)}; bar ${await bar()}`); const was = await ev(sent);
        for (const l of labels) {
          const at = await ev(`(()=>{const e=[...document.querySelectorAll('[data-testid="bottom-bar"] [role="button"]')].find((e)=>e.innerText.replace(/\s+/g,' ').startsWith(${JSON.stringify(l)}));if(!e)return null;const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2,off:e.getAttribute('aria-disabled')}})()`);
          if (!at) { say(`  NO BUTTON ${l}`); continue; } await finger(at.x, at.y); await sleep(700); await mouse('mouseMoved', at.x, at.y); await mouse('mousePressed', at.x, at.y, true); await sleep(60); await mouse('mouseReleased', at.x, at.y); await sleep(700);
          say(`  pressed "${l}" (off: ${at.off}) by finger and mouse: nothing sent ${(await ev(sent)) === was}, lane ${(await ev(FOLD)).lane}`);
        }
        await link(); await sleep(1200); say(`  UNFOLDED ${name}: lane ${(await ev(FOLD)).lane}; bar ${await bar()}; still nothing sent ${(await ev(sent)) === was}`); if (name === 'dividing') await divided('unfolded'); keep(`f4-${name}-unfolded`, await grab());
        await button(main); await sleep(900); say(`  then "${main}": sent ${(await ev(sent)) !== was}`, await ev('__tp.where()'));
      };
      await start('t'); await sleep(800); await goOn(`__tp.asked(0)||__tp.game.question?.kind==='divide'`); await sleep(1500); await divided('asked');
      const id = await ev(`document.querySelector('[data-testid^="lane-part-"]')?.dataset.testid`); if (id) { const p = await ev(`(()=>{const r=document.querySelector('[data-testid="${id}"]').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`); await finger(p.x, p.y); await sleep(600); await divided('one tap on the first'); }
      await off('dividing', ['Start over', 'Deal'], 'Deal');
      await start('a'); await sleep(500); await carry('Centaur Courser', 1); await off('attackers', ["Don't attack", 'Attack with'], 'Attack with');
      await start('b'); await sleep(800); const g = await ev(`(()=>{for(const i of __tp.find(1,'Wind Drake')){const e=document.querySelector('[data-testid="lane-card-'+i+'"]');if(e){const b=e.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2}}}return null})()`), a = await ev(`(()=>{const r=__tp.rectOf(__tp.find(0,'Serra Angel')[0]);return{x:r.x,y:r.y}})()`);
      await mouse('mouseMoved', a.x, a.y); await mouse('mousePressed', a.x, a.y, true); for (let i = 1; i <= 15; i++) { await mouse('mouseMoved', a.x + ((g.x - a.x) * i) / 15, a.y + ((g.y - a.y) * i) / 15, true); await sleep(20); } await sleep(400); await mouse('mouseReleased', g.x, g.y); await sleep(1200);
      await off('blocks', ["Don't block", 'Block with'], 'Block with');
    }
    if (want('foldlift')) {
      const spot = (what) => ev(`(()=>{const l=__tp.find(0,${JSON.stringify(what)});const i=l.find((i)=>__tp.rectOf(i)?.free)??l[0];return __tp.rectOf(i)})()`);
      const tapped = async (name, what) => { const r = await spot(what); say(`TAP while folded on ${what}`, JSON.stringify(r)); await steps(name, async () => { await mouse('mouseMoved', r.x, r.y); await mouse('mousePressed', r.x, r.y, true); await ev('__clock.to(__clock.now()+50)'); await mouse('mouseReleased', r.x, r.y); }, [0, 50, 100, 150, 200, 280, 420]); await words('after the tap'); say('  the card is open:', await ev(`/Battlefield · /.test(document.body.innerText)`), await ev('__tp.where()')); };
      /** A drag that takes `took` ms to its end, let go there. */
      const dragged = async (name, what, end, took = 300) => {
        const r = await spot(what); if (!r || !end) return say(`DRAG ${what}: card ${!!r}, end ${!!end}`); say(`DRAG while folded: ${what} from ${Math.round(r.x)},${Math.round(r.y)} to ${Math.round(end.x)},${Math.round(end.y)} in ${took} ms`);
        await ev('__clock.stop()'); await ev('window.__own=null,__hold(),void 0'); const t = await ev('__clock.now()'), frames = [], n = Math.round(took / 20); log('before', await ev(FOLD));
        await mouse('mouseMoved', r.x, r.y); await mouse('mousePressed', r.x, r.y, true); await ev(`__clock.to(${t + 40})`);
        for (let i = 1; i <= n; i++) { const y = r.y + ((end.y - r.y) * i) / n; await mouse('mouseMoved', r.x + ((end.x - r.x) * i) / n, y, true); await ev(`__clock.to(${t + 40 + i * 20})`); const x = await ev(FOLD); console.log(`      ${i * 20} ms: finger at y ${Math.round(y)}, lane ${x.lane}, upper ${x.upper}, line ${x.line}, moved ${x.moved.length}`); if (i % 3 === 0 || i === n) { const d = await grab(); frames.push([String(i * 20), d]); keep(`${name}-${String(i * 20).padStart(4, '0')}`, d); } }
        await ev(`__clock.to(${t + 40 + took + 300})`); const h = await grab(); frames.push(['held', h]); keep(`${name}-held`, h); log('held', await ev(FOLD)); await mouse('mouseReleased', end.x, end.y); await ev(`__clock.to(${t + took + 900})`); await ev('__clock.go()'); await sleep(1500); const d = await grab(); frames.push(['settled', d]); keep(`${name}-settled`, d); log('settled', await ev(FOLD)); await words('after the drop'); await totals('after the drop'); say('  ', await ev('__tp.where()')); grids.push([`real-${real}-${name}-steps`, frames]);
      };
      const part = (seat) => ev(`(()=>{const e=document.querySelector('[data-testid="lane-place-p${seat}"]');if(!e)return null;const b=e.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height*0.6}})()`);
      const onto = (name) => ev(`(()=>{for(const i of __tp.find(1,${JSON.stringify(name)})){const e=document.querySelector('[data-testid="lane-card-'+i+'"]');if(e){const b=e.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2}}}return null})()`);
      await scene5(); const mid = await part(1) ?? { x: width / 6, y: await ev('(()=>{const l=__look();return(l.line+l.upper)/2})()') }; await fold(); await tapped('lift5-tap', 'Grizzly Bears');
      await scene5(); await fold(); await dragged('lift5-drag', 'Grizzly Bears', mid);
      await start('a'); await sleep(500); await carry('Centaur Courser', 1); const p2 = await part(2); await fold(); keep('lifta-folded', await grab()); await tapped('lifta-tap', 'Serra Angel'); const t2 = await part(2); if (t2) { await finger(t2.x, t2.y); await sleep(1200); await totals('then a tap on the second part'); keep('lifta-tap-sent', await grab()); }
      await start('a'); await sleep(500); await carry('Centaur Courser', 1); await fold(); await dragged('lifta-drag', 'Serra Angel', p2);
      await start('b'); await sleep(800); const g = await onto('Wind Drake'); await fold(); keep('liftb-folded', await grab()); await dragged('liftb-drag', 'Serra Angel', g);
      await start('b'); await sleep(800); await fold(); await tapped('liftb-tap', 'Serra Angel');
    }
    if (want('folddmg')) {
      await scene5(); await fold(); await burst('fold-damage', () => button('Next step'));
      await start('t'); await sleep(800); await fold(); await film('fold-divide', async () => {}, '__tp.asked(0)', [0, 100, 200, 280], async () => { if ((await ev('__tp.game.snap.stack.priority')) === 0) await button('Next step'); }); log('dividing', await ev(FOLD)); await words('asked to divide');
      const x = await fold(); keep('fold-while-dividing', await grab()); say('  strip', x.strip); await words('folded while dividing');
    }
    if (want('foldblow')) {
      await start('k'); await sleep(500);
      await burst('blow', () => button('Next step'));
    }
  }
  if (['board', 'lane4', 'tiles', 'list', 'blow', 'blowfs', 'blowtwo', 'past'].some((x) => want('num-' + x))) await numbers({ want, width, height, real, ev, send, say, button, sleep, grab, keep, start, grids, click, words, goOn, fs, path, out });
  if (['creature', 'held', 'folded', 'side', 'mine', 'dies', 'bounce', 'hurt', 'face', 'other', 'fight', 'draw', 'recap', 'away', 'lane', 'blocker', 'tap', 'two', 'last', 'wide', 'small', 'land', 'blow', 'watch'].some((x) => want('hl-' + x))) await highlights({ want, width, height, real, ev, send, say, button, sleep, grab, keep, start, grids, click, words, goOn });
  if (['one', 'off', 'none', 'two', 'four', 'free', 'conv', 'n1', 'n2', 'n3', 'n4', 'n5'].some((x) => asks('py-' + x))) await paying({ want: asks, size, ev, send, say, sleep, start, click, out, taken, mouse });
  if (asks('tokens')) await pile({ size, ev, send, say, sleep, start, click, out, taken, grids, button });
  if (asks('arrows')) await arrows({ size, width, height, ev, send, say, sleep, start, click, out, taken, grids, button });
  if (asks('hurt')) await hurt({ size, width, ev, send, say, sleep, start, out, taken });
  if (asks('st')) await story({ size, width, height, ev, send, say, sleep, start, click, out, taken, grids, button });
  if (['stop', 'words', 'list', 'note', 'block', 'attack'].some((x) => asks('sy-' + x))) await sayings({ want: asks, size, width, height, ev, send, say, sleep, start, click, out, taken, mouse });
  if (MENUS.some((x) => asks('mn-' + x))) await menus({ want: asks, size, width, height, ev, send, say, sleep, start, click, out, taken });
  if (want('show') || (want('marks') && height > 500)) await show({ want, width, height, real, ev, send, say, button, sleep, grab, keep, start, grids, click });
  await wide({ width, height, real, ev, send, say, press, button, sleep, grab, keep, start, words, grids, mouse, goOn, want, fs, path, out });
  if (want('bar') || want('steps') || want('pile')) {
    const BAR = `(()=>{const n=(x)=>Math.round(x*10)/10,B=document.querySelector('[data-testid="bottom-bar"]'),b=B.getBoundingClientRect(),W=innerWidth,pile=document.querySelector('[data-testid="pile-bar"]');
      const seen=(e)=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&e.getAttribute('aria-hidden')!=='true'};let els=[...B.querySelectorAll('[role="button"]')];if(pile)els=[...new Set([...els,...pile.children])];els=els.filter(seen).filter((e,i,a)=>!a.some((o)=>o!==e&&o.contains(e)&&o!==pile));
      const list=els.map((e)=>{const r=e.getBoundingClientRect(),texts=[...e.querySelectorAll('[dir]')].filter((t)=>t.innerText.trim()).map((t)=>{const g=document.createRange();g.selectNodeContents(t);const q=g.getBoundingClientRect(),lh=parseFloat(getComputedStyle(t).lineHeight)||q.height;return{t:t.innerText.replace(/\\s+/g,' '),size:getComputedStyle(t).fontSize,lines:Math.max(1,Math.round(t.clientHeight/lh)),cut:t.scrollWidth>t.clientWidth+1||t.scrollHeight>t.clientHeight+2,out:q.left<r.left-.5||q.right>r.right+.5||t.getBoundingClientRect().top<r.top-.5||t.getBoundingClientRect().bottom>r.bottom+.5}});return{name:texts.map((t)=>t.t).join(' / ')||e.dataset.testid||e.getAttribute('aria-label')||'?',l:n(r.left),r:n(r.right),t:n(r.top),b:n(r.bottom),w:n(r.width),h:n(r.height),texts}});
      const over=[];for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){const x=list[i],y=list[j];if(x.l<y.r-.5&&y.l<x.r-.5&&x.t<y.b-.5&&y.t<x.b-.5)over.push(x.name+' x '+y.name)}
      return{bar:[n(b.left),n(b.top),n(b.right),n(b.bottom)],list,over,outside:list.filter((x)=>x.l<-.5||x.r>W+.5||x.b>innerHeight+.5).map((x)=>x.name),cut:list.flatMap((x)=>x.texts.filter((t)=>t.cut||t.out).map((t)=>t.t+(t.out?' (past its button)':'')))}})()`;
    const bar = async (name, what) => { const m = await ev(BAR); say(`  BAR ${what}: ${m.list.map((x) => `[${x.name}] ${x.w} wide ${x.l}-${x.r}${x.texts.some((t) => t.lines > 1) ? ', 2 lines' : ''} ${x.texts.map((t) => t.size).join('+')}`).join(' | ')} || CUT ${m.cut.join('; ') || 'none'} || OVERLAP ${m.over.join('; ') || 'none'} || OUTSIDE ${m.outside.join('; ') || 'none'}`);
      keep(`bar-${name}`, await grab()); const y = m.bar[1] - 60; keep(`bar-${name}-crop`, (await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y, width, height: Math.min(height, m.bar[3]) - y, scale: 2 } })).data); };
    if (want('bar')) for (const [m, what] of [['m', 'his main phase'], ['a', 'choosing attackers, none sent'], ['k', 'blocks in, his to pass'], ['b', 'he is asked to block'], ['n', "Ana's main phase"]]) { await start(m); await sleep(700); await bar(m, what); }
    if (want('steps') || want('pile')) {
      for (const g of ['gob', 'gobl']) { await start(g); await sleep(500); await carry('Goblin', 1); await sleep(400); await bar(`pile-${g}`, `a pile sent (${g})`); await press('[data-testid="pile-all"]'); await sleep(700); await bar(`pile-${g}-all`, 'all of the pile'); await press('[data-testid="pile-less"]'); await sleep(700); await bar(`pile-${g}-less`, 'one less'); }
    }
    if (want('steps')) {
      await start('a'); await sleep(500); await carry('Centaur Courser', 1); await bar('sent-1', 'one sent'); await carry('Youthful Knight', 1); await bar('sent-2', 'two sent');
      for (const [i, c] of ['Serra Angel', 'Boggart Brute', 'Colossal Dreadmaw', 'Typhoid Rats', 'Grizzly Bears', 'Giant Spider', 'Savannah Lions'].entries()) await carry(c, i % 2 ? 1 : 2); await bar('sent-9', 'nine sent');
      await press('[data-testid="lane-all-p1"]'); await sleep(900); await bar('sent-all', 'the rest sent too');
      await start('a'); await sleep(500); await carry('Centaur Courser', 1); await button('Attack with'); await sleep(1500); await bar('declared', 'attackers declared');
      await start('t'); await goOn('__tp.asked(0)'); await sleep(1500); await bar('dividing', 'dividing the damage');
    }
  }
  if (want('give')) {
    const NOW = `(()=>{const l=[...document.querySelectorAll('[data-testid^="lane-part-"]')].map((e)=>{const r=e.getBoundingClientRect();return{id:e.dataset.testid,who:e.innerText.includes('past')?'the tile':(e.getAttribute('aria-label')??'').split(' (')[0],amount:parseInt(e.querySelector('[data-testid^="lane-amount-"]').innerText),x:r.x+r.width/2,y:r.y+r.height/2}});const cards=[...document.querySelectorAll('[data-testid="combat-lane"] [data-testid^="lane-card-"]')].map((e)=>{const r=(e.querySelector('img')??e).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2,h:r.height}});for(const p of l)p.pic=cards.filter((c)=>Math.abs(c.x-p.x)<3&&c.y<p.y&&p.y-c.y<80).sort((a,b)=>b.y-a.y)[0]??null;return{l,open:/Battlefi/.test(document.body.innerText)}})()`;
    const fresh = async () => { await start('t'); await goOn('__tp.asked(0)'); await sleep(1500); };
    const down = async (by, x, y) => { if (by === 'finger') return send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, true); };
    const up = (by, x, y) => (by === 'finger' ? send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) : mouse('mouseReleased', x, y));
    const told = (a, b) => `${a.l.map((q) => q.amount).join('/')} -> ${b.l.map((q) => q.amount).join('/')}`;
    const got = (a, b, who) => b.l.reduce((o, q, i) => { const d = q.amount - a.l[i].amount; if (q.who === who) o.it = d; else if (d > 0) o.others.push(q.who); return o; }, { it: 0, others: [] });
    await fresh(); keep('give', await grab()); say('  parts:', JSON.stringify((await ev(NOW)).l));
    let bad = 0;
    for (const by of ['finger', 'mouse']) for (const who of ['Hill Giant', 'Goblin', 'the tile', 'Wind Drake', 'Boggart Brute']) for (const where of who === 'the tile' ? ['pill'] : ['picture', 'pill']) {
      await button('Start over'); await sleep(400); const a = await ev(NOW), q = a.l.find((x) => x.who === who), p = where === 'picture' ? q.pic : q; if (!p) { say(`  NO ${where} of ${who}`); continue; }
      await down(by, p.x, p.y); await sleep(70); await up(by, p.x, p.y); await sleep(700); const b = await ev(NOW), g = got(a, b, who), ok = g.it === 1 && !g.others.length && !b.open; if (!ok) bad++;
      say(`  ${ok ? 'YES' : 'NO '} ${by} TAP ${who}, ${where}: ${told(a, b)}; card open ${b.open}`); if (b.open) await fresh();
    }
    keep('give-tapped', await grab());
    for (const by of ['finger', 'mouse']) for (const who of ['Hill Giant', 'Goblin']) {
      await fresh(); const a = await ev(NOW), p = a.l.find((x) => x.who === who).pic; await down(by, p.x, p.y); await sleep(700); const m = await ev(NOW); await up(by, p.x, p.y); await sleep(700); const b = await ev(NOW); say(`  ${b.open && told(a, b).split(' -> ')[0] === told(a, b).split(' -> ')[1] ? 'YES' : 'NO '} ${by} HOLD 700 ms on ${who}'s picture: ${told(a, b)}; card open while held ${m.open}, after ${b.open}`); keep(`give-hold-${by}-${who.split(' ')[0].toLowerCase()}`, await grab());
      await fresh(); const c = await ev(NOW), z = c.l.find((x) => x.who === who).pic, t = Date.now(); for (let i = 0; i < 3; i++) { await down(by, z.x, z.y); await sleep(30); await up(by, z.x, z.y); await sleep(60); } const took = Date.now() - t; await sleep(900); const d = await ev(NOW), g = got(c, d, who); say(`  ${g.it === 3 && !g.others.length && !d.open ? 'YES' : 'NO '} ${by} THREE QUICK TAPS on ${who}'s picture in ${took} ms: ${told(c, d)}; card open ${d.open}`); keep(`give-three-${by}-${who.split(' ')[0].toLowerCase()}`, await grab());
    }
    say('  single taps that failed:', bad);
  }
  if (want('pills')) {
    const PILLS = `(()=>{const n=(x)=>Math.round(x*10)/10;return[...document.querySelectorAll('[data-testid^="lane-part-"]')].map((e)=>{const r=e.getBoundingClientRect(),t=e.querySelector('[data-testid^="lane-amount-"]'),k=e.querySelector('[data-testid^="lane-dies-"]'),g=document.createRange();g.selectNodeContents(t);const w=g.getBoundingClientRect(),kr=k?.getBoundingClientRect();return{id:e.dataset.testid,who:(e.getAttribute('aria-label')??'').split(':')[0],tile:e.innerText.includes('past'),amount:parseInt(t.innerText),skull:k?{size:getComputedStyle(k).fontSize,w:n(kr.width)}:null,digits:getComputedStyle(t).fontSize,l:n(r.left),r:n(r.right),t:n(r.top),b:n(r.bottom),w:n(r.width),wordsLeft:n(w.left-r.left),wordsRight:n(r.right-w.right),cut:t.scrollWidth>t.clientWidth+1}})})()`;
    const look = async (what) => { const l = await ev(PILLS); say(`  PILLS, ${what}:`, l.map((x) => `${x.who || 'tile'} ${x.amount}${x.skull ? '+skull ' + x.skull.size : ''} digits ${x.digits}, ${x.l}-${x.r} (${x.w} wide; words ${x.wordsLeft} and ${x.wordsRight} from its edges${x.cut ? ', CUT' : ''})`).join(' | ')); const row = [...l].sort((a, b) => a.l - b.l); say('    gaps:', row.slice(1).map((x, i) => `${row[i].tile ? 'tile' : row[i].who}>${x.tile ? 'tile' : x.who} ${Math.round((x.l - row[i].r) * 10) / 10}`).join(' | '), '| left edge', row[0].l); return l; };
    const crop = async (name, l) => { const x = Math.max(0, Math.min(...l.map((q) => q.l)) - 6), y = Math.min(...l.map((q) => q.t)) - 50, r = Math.max(...l.map((q) => q.r)) + 10, b = Math.max(...l.map((q) => q.b)) + 8; keep(name, (await send('Page.captureScreenshot', { format: 'png', clip: { x, y, width: r - x, height: b - y, scale: 4 } })).data); };
    const amounts = (l) => l.map((x) => x.amount).join('/');
    await start('tl'); await goOn('__tp.asked(0)'); await sleep(1500); keep('pills', await grab()); const first = await look('as offered'); await crop('pills-crop', first);
    // Each time from Start over: one finger tap on the blocker's picture, the pill's middle, and 2 points inside each of its ends.
    for (const x of first) for (const [what, px, py] of x.tile ? [['its middle', (x.l + x.r) / 2, (x.t + x.b) / 2]] : [['the pill\'s middle', (x.l + x.r) / 2, (x.t + x.b) / 2], ['the pill\'s left end', x.l + 2, (x.t + x.b) / 2], ['the pill\'s right end', x.r - 2, (x.t + x.b) / 2]]) {
      await button('Start over'); await sleep(350); const a = await ev(PILLS); await finger(px, py); await sleep(450); const b = await ev(PILLS); const up = b.filter((q, i) => q.amount > a[i].amount).map((q) => q.tile ? 'tile' : q.who);
      say(`  TAP ${x.tile ? 'the tile' : x.who}, ${what}: ${amounts(a)} -> ${amounts(b)}; more: ${up.join() || 'nobody'}`);
    }
    await button('Start over'); await sleep(400); const goblin = first.filter((x) => !x.tile)[1]; for (let i = 1; i <= 3; i++) { await finger((goblin.l + goblin.r) / 2, (goblin.t + goblin.b) / 2); await sleep(500); await look(`${goblin.who} tapped ${i} time(s)`); } await crop('pills-tapped-crop', await ev(PILLS)); keep('pills-tapped', await grab());
    for (const x of first.filter((q) => !q.tile).slice(0, 2)) { await start('tl'); await goOn('__tp.asked(0)'); await sleep(1500); const a = await ev(PILLS); await finger((x.l + x.r) / 2, x.t - 22); await sleep(700); say(`  TAP ${x.who}, its picture, fresh: ${amounts(a)} -> ${amounts(await ev(PILLS))}; its card opened: ${await ev(`/Battlefi/.test(document.body.innerText)`)}`); }
    keep('pills-picture-tapped', await grab());
  }
  if (want('off')) {
    await start('b'); await sleep(800); keep('off', await grab()); await words('he is asked to block');
    const b = await ev(`(()=>{const e=[...document.querySelectorAll('[data-testid="bottom-bar"] [role="button"]')].filter((e)=>e.getAttribute('aria-disabled')==='true'&&/raw|raza|loq/.test(e.innerText))[0];if(!e)return null;const r=e.getBoundingClientRect();return{box:[r.x,r.y,r.width,r.height],lines:[...e.querySelectorAll('[dir]')].map((x)=>{const g=document.createRange();g.selectNodeContents(x);return{t:x.innerText,size:getComputedStyle(x).fontSize,shows:[x.clientWidth,x.clientHeight],needs:[x.scrollWidth,x.scrollHeight],rows:g.getClientRects().length,clamp:getComputedStyle(x).webkitLineClamp}})}})()`);
    say('OFF BUTTON:', JSON.stringify(b)); if (b) { const [x, y, w, h] = b.box; keep('off-crop', (await send('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, x - 100), y: y - 60, width: Math.min(width, w + 130), height: h + 80, scale: 3 } })).data); }
  }
  if (want('start')) { await start('m'); await sleep(500); keep('start', await grab()); say('A GAME JUST STARTED: closed', await ev(`!!document.querySelector('[data-testid="split-locked"]')`), 'open', await ev(`!!document.querySelector('[data-testid="split-open"]')`), 'the light', JSON.stringify(await ev('__look().band'))); }
  if (want('whom')) {
    const LARGE = `(()=>{const strips=[...document.querySelectorAll('[data-testid^="glance-"]')].filter((e)=>e.getBoundingClientRect().width>0).map((e)=>e.dataset.testid+' "'+e.innerText.replace(/\\s+/g,' ')+'"'),up=__look().upper,name=document.querySelector('[data-testid="their-name"]')?.innerText,seen={};for(const s of [1,2,3]){const all=Object.entries(__tp.view.cards).filter(([i,c])=>c.controller===s&&/Creature/.test(__tp.view.defs[c.defId]?.typeLine??'')&&__tp.view.players[s].zones.battlefield.includes(i)).map(([i,c])=>[__tp.view.defs[c.defId].name,__tp.rectOf(i)]);const on=all.filter(([,r])=>r&&r.free&&r.top+r.h<=up+1);seen[s]=on.length+' of '+all.length+' seen, '+(on.length?Math.round(Math.min(...on.map(([,r])=>r.w))*10)/10+' wide; not seen: '+all.filter((x)=>!on.includes(x)).map(([n])=>n).join(', '):'')}return{whole:document.querySelector('[data-testid="whole-table"]')?.getAttribute('aria-selected'),name,strips,number:[...document.querySelectorAll('[data-testid^="lane-more-"]')].map((e)=>e.dataset.testid+' '+e.innerText),seen}})()`;
    const large = async (what) => { say(`  LARGE, ${what}:`, JSON.stringify(await ev(LARGE))); keep(`whom-${what.replace(/[^a-z0-9]+/gi, '-')}`, await grab()); };
    const at = (sel) => ev(`(()=>{const r=document.querySelector('${sel}').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`), touch = async (sel) => { const p = await at(sel); await finger(p.x, p.y); await sleep(1300); };
    for (const part of ['number', 'link']) {
      await start('ten'); await through(); await ev(`void __tp.game.anaBlocksBy([['Hill Giant','Centaur Courser'],['Boggart Brute','Youthful Knight']])`); await ev('window.__still=false,window.__ask=false'); for (let i = 0; i < 40 && ((await ev('__tp.asked(1)')) || (await ev('__tp.asked(2)')) || (await ev('__tp.asked(3)'))); i++) { await ev('__others()'); await sleep(200); } await ev('window.__still=true'); await sleep(1500);
      if (part === 'number') { await large('1 blocks in'); await touch('[data-testid="lane-more-3"]'); await large('2 the number tapped'); await touch('[data-testid="whole-table"]'); await large('3 the link turned it off'); await touch('[data-testid="whole-table"]'); await large('4 the link turned it on again'); }
      else { await touch('[data-testid="whole-table"]'); await large('5 opened by the link'); await touch('[data-testid="glance-3"]'); await large('6 the strip of Caro tapped'); await touch('[data-testid="glance-2"]'); await large('7 the strip of Beto tapped'); }
    }
  }
  if (want('more')) {
    const MORE = `(()=>{const o=(e)=>{let x=1;for(let y=e;y&&y!==document.body;y=y.parentElement)x*=+getComputedStyle(y).opacity;return Math.round(x*100)/100},R=(e)=>{const r=e.getBoundingClientRect();return[r.x,r.y,r.width,r.height].map((v)=>Math.round(v*10)/10)};return{number:[...document.querySelectorAll('[data-testid^="lane-more-"]')].map((e)=>({id:e.dataset.testid,t:e.innerText,at:R(e),color:getComputedStyle(e.querySelector('[dir]')??e).color,size:getComputedStyle(e.querySelector('[dir]')??e).fontSize})),caro:[...document.querySelectorAll('[data-testid^="stage-card-"]')].filter((e)=>__tp.view.cards[e.dataset.testid.slice(11).split('@')[0]]?.controller===3&&o(e)>.3).map((e)=>R(e.querySelector('img')??e).slice(0,3).join()),wholeTable:!!document.querySelector('[data-testid="their-name"]')&&o(document.querySelector('[data-testid="pane-theirs"]'))>.5,sent:[...document.querySelectorAll('[data-testid^="lane-card-"]')].map((e)=>(e.getAttribute('aria-label')??'')+' at '+R(e).slice(0,2).join()),totals:[...document.querySelectorAll('[data-testid="combat-lane"] [aria-label*="lands"]')].length}})()`;
    const zoom = async (name) => { const b = await ev(`(()=>{const u=__look().upper;return{x:220,y:u-75,width:155,height:85,scale:4}})()`); keep(`${name}-crop`, (await send('Page.captureScreenshot', { format: 'png', clip: b })).data); };
    const more = async (what) => { const m = await ev(MORE); say(`  ${what}:`, JSON.stringify(m).slice(0, 1500)); return m; };
    if (!process.env.CONTROL) for (const n of ['ten', 'eight']) {
      await start(n); await through(); await ev(`void __tp.game.anaBlocksBy([['Hill Giant','Centaur Courser'],['Boggart Brute','Youthful Knight']])`); await ev('window.__still=false,window.__ask=false'); for (let i = 0; i < 40 && ((await ev('__tp.asked(1)')) || (await ev('__tp.asked(2)')) || (await ev('__tp.asked(3)'))); i++) { await ev('__others()'); await sleep(200); } await ev('window.__still=true'); await sleep(1500); say(n, await ev('__tp.where()'));
      await still(`more-${n}`, `Caro with ${n}, blocks in`); await zoom(`more-${n}`); const m = await more(n);
      await press('[data-testid="whole-table"]'); await sleep(1200); keep(`more-${n}-whole`, await grab()); await more('the link pressed'); await press('[data-testid="whole-table"]'); await sleep(1000); await more('and again');
      if (m.number[0]) { const [x, y, w, h] = m.number[0].at; for (const by of ['finger', 'mouse']) { if (by === 'finger') await finger(x + w / 2, y + h / 2); else { await mouse('mouseMoved', x + w / 2, y + h / 2); await mouse('mousePressed', x + w / 2, y + h / 2, true); await sleep(50); await mouse('mouseReleased', x + w / 2, y + h / 2); } await sleep(1200); await more(`a ${by} tap on the number`); keep(`more-${n}-tapped-${by}`, await grab()); await press('[data-testid="whole-table"]'); await sleep(1000); await more('the link turns it off'); } }
    }
    // While he chooses: a creature lifted by a tap, then a tap on the number; and the number alone, nothing lifted.
    if (!process.env.CONTROL) for (const by of ['finger', 'mouse']) for (const lift of [true, false]) {
      await start('crowd'); await button('Next step'); for (let i = 0; i < 12 && !(await ev('__tp.asked(0)')); i++) { await ev('window.__still=false,window.__ask=false,__others()'); await sleep(200); } await ev('window.__still=true'); await sleep(1500);
      const tap = async (x, y) => { if (by === 'finger') return finger(x, y); await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, true); await sleep(50); await mouse('mouseReleased', x, y); };
      const tag = `more-lift-${by}${lift ? '' : '-nothing'}`;
      if (lift) { const r = await ev(`__tp.rectOf(__tp.find(0,'Centaur Courser')[0])`); await tap(r.x, r.y); await sleep(900); say(`  ${by}: lifted`, JSON.stringify((await ev('__words()')).bar), await ev(`document.querySelector('[data-testid="combat-pick"]')?.innerText??''`)); keep(`${tag}-1`, await grab()); }
      const [x, y, w, h] = (await ev(MORE)).number[0].at; say('  what is under the point:', await ev(`(()=>{let e=document.elementFromPoint(${x + w / 2},${y + h / 2});const t=[];for(;e&&t.length<4;e=e.parentElement)if(e.dataset?.testid||e.getAttribute('aria-label'))t.push(e.dataset?.testid??e.getAttribute('aria-label'));return t.join(' < ')})()`));
      await tap(x + w / 2, y + h / 2); await sleep(1200); const is = await ev(MORE);
      say(`  TAPPED the number by ${by}, ${lift ? 'Courser lifted' : 'nothing lifted'}: whole table ${is.wholeTable}, lane: ${JSON.stringify(is.sent.filter((q) => +q.split(' at ')[1].split(',')[1] > 300))}`); await words('then'); keep(`${tag}-2`, await grab());
    }
    // The same with other places of the part, to tell the number from the part.
    if (process.env.CONTROL) for (const by of ['finger', 'mouse']) for (const [what, x0, dy] of [['a picture', 300, 0], ['the number', 0, 0], ['14 below the number', 0, 20], ['the lane', 312, 70], ['the name', 312, -110]]) {
      await start('crowd'); await button('Next step'); for (let i = 0; i < 12 && !(await ev('__tp.asked(0)')); i++) { await ev('window.__still=false,window.__ask=false,__others()'); await sleep(200); } await ev('window.__still=true'); await sleep(1500);
      const tap = async (x, y) => { if (by === 'finger') return finger(x, y); await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, true); await sleep(50); await mouse('mouseReleased', x, y); };
      const r = await ev(`__tp.rectOf(__tp.find(0,'Centaur Courser')[0])`); await tap(r.x, r.y); await sleep(900);
      const [nx, ny, w, h] = (await ev(MORE)).number[0].at, x = x0 || nx + w / 2, y = ny + h / 2 + dy;
      say(`  CONTROL ${by}, ${what} at ${Math.round(x)},${Math.round(y)}: the point has`, await ev(`(()=>{const t=[];for(const e of document.elementsFromPoint(${x},${y}).slice(0,9)){const n=e.dataset?.testid??e.getAttribute('aria-label');t.push((n??e.tagName.toLowerCase())+'/'+getComputedStyle(e).pointerEvents)}return t.join(' < ')})()`));
      await tap(x, y); await sleep(1100); const is = await ev(MORE); say(`    sent: ${JSON.stringify(is.sent.filter((q) => +q.split(' at ')[1].split(',')[1] > 300))}, words: ${await ev(`document.querySelector('[data-testid="combat-pick"]')?.innerText?.replace(/\\s+/g,' ')??''`)}`);
    }
    if (process.env.CONTROL) return;
    // While he chooses: a card dropped at and about the number.
    if (!process.env.QUICK) for (const [dx, dy] of [[0, 0], [0, 10], [0, -10], [-10, 0], [10, 0], [0, 30]]) {
      await start('crowd'); await button('Next step'); for (let i = 0; i < 12 && !(await ev('__tp.asked(0)')); i++) { await ev('window.__still=false,window.__ask=false,__others()'); await sleep(200); } await ev('window.__still=true'); await sleep(1500);
      const m = await ev(MORE); if (!dx && !dy) { await more('choosing attackers, Caro with 68'); keep('more-choosing', await grab()); await zoom('more-choosing'); } if (!m.number[0]) { say('  no number while he chooses'); break; }
      const [x, y, w, h] = m.number[0].at, to = { x: Math.min(width - 2, x + w / 2 + dx), y: y + h / 2 + dy }, r = await ev(`__tp.rectOf(__tp.find(0,'Centaur Courser')[0])`);
      await mouse('mouseMoved', r.x, r.y); await sleep(60); await mouse('mousePressed', r.x, r.y, true); await sleep(40); for (let i = 1; i <= 14; i++) { await mouse('mouseMoved', r.x + ((to.x - r.x) * i) / 14, r.y + ((to.y - r.y) * i) / 14, true); await sleep(25); } await sleep(300); if (!dx && !dy) keep('more-drop-mid', await grab());
      await mouse('mouseReleased', to.x, to.y); await sleep(1200); const is = await ev(MORE); say(`  DROPPED ${dx},${dy} from the number's middle: sent ${JSON.stringify(is.sent)}, whole table ${is.wholeTable}`); await words('then'); if (!dx && !dy) keep('more-drop-after', await grab());
    }
  }
  if (want('pathlate')) {
    await start('j'); say('  the line before the combat', (await ev('__look()')).line); await through(); await ev('window.__ask=false,void 0'); await measure('empty hands, played through, Ana chooses blocks');
    await burst('scene7e-together-played', () => ev(`void __tp.game.anaBlocksBy([['Hill Giant','Centaur Courser'],['Boggart Brute','Youthful Knight']])`)); await sleep(800); await measure('after it');
  }
  if (want('path')) {
    await start('m'); await button('Next step'); for (let i = 0; i < 12 && !(await ev('__tp.asked(0)')); i++) { await ev('window.__still=false,window.__ask=false,__others()'); await sleep(200); }
    await ev('window.__still=true'); await sleep(1500);
    await carry('Centaur Courser', 1); await carry('Youthful Knight', 1); await carry('Serra Angel', 2); await words('three sent'); await sleep(900);
    await button('Attack with'); for (let i = 0; i < 6; i++) { say('   ', await ev('__tp.where()'), JSON.stringify((await ev('__words()')).bar)); await sleep(150); }
    await sleep(800); await still('path-declared', 'attackers declared, from his main phase');
    for (let i = 0; i < 14 && !(await ev('__tp.asked(1)')); i++) { if ((await ev('__tp.game.snap.stack.priority')) === 0) await button('Next step'); else await ev('window.__still=false,window.__ask=true,__others(),window.__still=true'); await sleep(300); }
    await sleep(1200); await still('scene5-waiting', 'Ana chooses blocks'); await ev('window.__ask=false,void 0');
    const small = async (what) => say(`  ${what}: widths of the pictures`, JSON.stringify(await ev(`(()=>{const m={};for(const e of document.querySelectorAll('[data-testid^="stage-card-"]')){const i=e.dataset.testid.slice(11).split('@')[0],w=Math.round((e.querySelector('img')??e).getBoundingClientRect().width*10)/10,p=__tp.view.cards[i]?.controller;(m[p]??=[]).push(w)}return m})()`)));
    await small('while she chooses');
    await film('scene5-blocks', () => ev(`void __tp.game.anaBlocksBy([['Hill Giant','Centaur Courser'],['Boggart Brute','Youthful Knight']])`), `document.querySelectorAll('[data-testid^="lane-through-"]').length>0`, [0, 160, 320]);
    await ev('window.__still=true'); await sleep(600); say(await ev('__tp.where()')); await small('blocks in'); await still('scene5-settled', 'blocks in'); say('  where they stand:', JSON.stringify(await ev(`[...document.querySelectorAll('[data-testid^="lane-card-"]')].map((e)=>{const r=e.getBoundingClientRect(),i=e.dataset.testid.slice(10).split('@')[0],c=__tp.view.cards[i];return(c.controller?'her ':'his ')+__tp.view.defs[c.defId].name+' '+[r.x,r.y,r.width].map(Math.round).join(',')}).filter((x)=>!x.startsWith('her')||/Hill|Brute/.test(x))`)));
    if (width >= 700) { await press('[data-testid="lane-says"]'); await sleep(900); keep('scene5-words-tapped', await grab()); await measure('the words under the table tapped'); await press('[data-testid="lane-says"]'); await sleep(500); await start('m'); await through(); await ev('window.__ask=false,void 0'); await film('scene5-again', () => ev(`void __tp.game.anaBlocksBy([['Hill Giant','Centaur Courser'],['Boggart Brute','Youthful Knight']])`), `document.querySelectorAll('[data-testid^="lane-through-"]').length>0`, [0, 320]); await ev('window.__still=true'); }
    {
      await burst('scene7a-first-strike', () => button('Next step')); await ev('window.__still=true'); await sleep(900); say(await ev('__tp.where()')); await still('scene7-between', 'between first strike and the rest');
      if (await ev(`!!document.querySelector('[data-testid="combat-lane"]')?.getAttribute('aria-label')`)) await burst('scene7a-damage', () => button('Next step')); await sleep(1500); await still('scene7-after', 'the combat over');
    }
  }
  if ((want('lock') || asks('lock2')) && height === 812) {
    const LOCK = `(()=>{const q=(s)=>document.querySelector('[data-testid="'+s+'"]'),b=(e)=>{if(!e)return null;const r=e.getBoundingClientRect();return[r.x,r.y,r.width,r.height].map((x)=>Math.round(x*10)/10)},h=q('split-handle'),i=h?.firstElementChild;return{closed:!!q('split-locked'),open:!!q('split-open'),area:b(h),drawn:b(i),said:q('split-said')?.innerText??null,saidAt:b(q('split-said')),line:b(h)&&b(h)[1]+b(h)[3]/2,label:h?.getAttribute('aria-label')}})()`;
    const lock = async (what) => { const l = await ev(LOCK); say(`  ${what}:`, JSON.stringify(l)); return l; };
    const pos = (n) => ev(`(()=>{const at=(n)=>{const i=__tp.find(0,n)[0];if(!i)return{state:'LEFT THE BATTLEFIELD',screen:null};const r=__tp.rectOf(i),c=__tp.view.cards[i];return{state:c.pos??null,screen:r&&[r.left,r.top,r.w].map((x)=>Math.round(x*10)/10)}};return{it:at(${JSON.stringify(n)}),ring:at('Sol Ring').screen}})()`);
    const move = async (x, y, dx, dy, mid, steps = 12) => { await mouse('mouseMoved', x, y); await sleep(60); await mouse('mousePressed', x, y, true); await sleep(40); for (let i = 1; i <= steps; i++) { await mouse('mouseMoved', x + (dx * i) / steps, y + (dy * i) / steps, true); await sleep(25); } await sleep(300); if (mid) await mid(); await mouse('mouseReleased', x + dx, y + dy); await sleep(900); };
    const slide = async (n, dx, dy, name) => { const was = await pos(n), r = await ev(`__tp.rectOf(__tp.find(0,${JSON.stringify(n)})[0])`); await move(r.x, r.y, dx, dy, name ? async () => keep(`lock-${name}-mid`, await grab()) : null); const is = await pos(n); say(`  DRAG ${n} by ${dx},${dy}: on the table ${JSON.stringify(was.it.state)} -> ${JSON.stringify(is.it.state)}; on screen ${was.it.screen} -> ${is.it.screen}; Sol Ring ${was.ring} -> ${is.ring}`); if (name) keep(`lock-${name}-after`, await grab()); };
    const tapAt = async (x, y, hold = 60) => { await mouse('mouseMoved', x, y); await sleep(40); await mouse('mousePressed', x, y, true); await sleep(hold); await mouse('mouseReleased', x, y); await sleep(200); };
    const mid = async () => { const [x, y, w, h] = (await ev(LOCK)).area; return { x: x + w / 2, y: y + h / 2 }; };
    if (asks('lock2')) {
      const touch = (type, x, y) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
      // A quick press (about 150 ms) that slips.
      await start('m'); for (const by of ['mouse', 'finger']) for (const [dx, dy] of [[0, 1], [0, -1], [1, 0]]) { const got = [];
        for (const d of [0, 12, 16, 18, 19, 20, 21, 22, 23, 24, 25, 28]) { const h = await mid(), was = await ev(LOCK); if (by === 'mouse') { await mouse('mouseMoved', h.x, h.y); await sleep(30); await mouse('mousePressed', h.x, h.y, true); } else await touch('touchStart', h.x, h.y); const t = Date.now();
          for (let i = 1; i <= 4 && d; i++) { const x = h.x + (dx * d * i) / 4, y = h.y + (dy * d * i) / 4; if (by === 'mouse') await mouse('mouseMoved', x, y, true); else await touch('touchMove', x, y); await sleep(25); } await sleep(30);
          if (by === 'mouse') await mouse('mouseReleased', h.x + dx * d, h.y + dy * d); else await touch('touchEnd'); const ms = Date.now() - t; await sleep(700); const is = await ev(LOCK); got.push(`${d}:${was.closed === is.closed ? 'no' : 'TURNED'}${is.line !== was.line ? ` line ${is.line - was.line}` : ''}(${ms}ms)`); }
        say(`  a quick ${by} slipping ${dy > 0 ? 'down' : dy ? 'up' : 'sideways'}:`, got.join(' ')); }
      // One finger from a card, at a usual speed. Closed and open; and slowly, open (what the long press does without the lock).
      for (const [n, dx, dy] of [['Plains', 0, -1], ['Plains', 1, 0], ['Centaur Courser', 0, 1], ['Centaur Courser', 1, 0]]) for (const [open_, slow] of [[false, false], [true, false], ...(dx ? [[true, true]] : [])]) {
        await start('m'); if (open_) { const h = await mid(); await tapAt(h.x, h.y); await sleep(500); }
        const r = await ev(`(()=>{const l=__tp.find(0,${JSON.stringify(n)});return __tp.rectOf(l.find((i)=>__tp.rectOf(i)?.free)??l[0])})()`), was = await pos(n), seen = [], t = Date.now(); await touch('touchStart', r.x, r.y);
        for (let d = 2; d <= 60; d += 2) { await touch('touchMove', r.x + dx * d, r.y + dy * d); await sleep(slow ? 45 : 4); const c = (await pos(n)).ring; seen.push(`${d}:${Math.round((dx ? c[0] - was.ring[0] : c[1] - was.ring[1]) * 10) / 10}`); }
        const ms = Date.now() - t, k = `lock-finger-${open_ ? 'open' : 'closed'}${slow ? '-slow' : ''}-${n.split(' ')[0].toLowerCase()}-${dx ? 'side' : 'down'}`; keep(`${k}-mid`, await grab()); await touch('touchEnd'); await sleep(900); const is = await pos(n); keep(`${k}-after`, await grab());
        say(`  ${open_ ? 'OPEN' : 'LOCKED'}${slow ? ', slowly' : ''}, a finger from ${n} by ${dx * 60},${dy * 60} in ${ms} ms:`, seen.join(' '), '| on the table', JSON.stringify(was.it.state), '->', JSON.stringify(is.it.state), '| Sol Ring', was.ring.join(), '->', is.ring.join(), '| tapped', await ev(`!!__tp.view.cards[__tp.find(0,${JSON.stringify(n)})[0]]?.tapped`)); }
      // Locked: a land and a spell from the hand, to the end.
      for (const [n, b] of [['Forest', 'Play land'], ['Craw Wurm', 'Cast']]) { await start('m'); const st = `(()=>{const z=__tp.view.players[0].zones,m=(i)=>__tp.view.defs[__tp.view.cards[i].defId]?.name;return JSON.stringify({locked:!!document.querySelector('[data-testid="split-locked"]'),hand:z.hand.map(m),onTheTable:z.battlefield.filter((i)=>m(i)===${JSON.stringify(n)}).length,stack:__tp.game.snap.stack.items?.length??null,asked:__tp.game.snap.pending?.text??null})})()`, was = await ev(st);
        const c = await ev(`(()=>{const v=__tp.view,i=v.players[0].zones.hand.find((i)=>v.defs[v.cards[i].defId]?.name===${JSON.stringify(n)}),e=__tp.elementOf(i),b=e.getBoundingClientRect();for(const f of [.5,.35,.65,.2,.8]){const x=b.x+b.width*f,y=b.y+28,t=document.elementFromPoint(x,y);if(t&&e.contains(t))return{x,y}}return{x:b.x+b.width/2,y:b.y+28}})()`);
        await move(c.x, c.y, width / 2 - c.x, 520 - c.y, null, 24); await sleep(700); const hit = await ev(`(()=>{const e=[...document.querySelectorAll('[role="button"],[aria-label]')].filter((e)=>(e.innerText??'').trim().startsWith(${JSON.stringify(b)})&&e.getBoundingClientRect().width).pop();if(!e)return null;const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
        if (hit) await tapAt(hit.x, hit.y); await sleep(1800); say(`  LOCKED, ${n} from the hand, "${b}" ${hit ? 'pressed' : 'NOT FOUND'}: ${was} -> ${await ev(st)}`); keep(`lock-hand-${n.split(' ')[0].toLowerCase()}-played`, await grab()); }
    }
    if (want('lock')) {
    const crop = async (name) => { const { area: [x, y, w, h] } = await ev(LOCK), c = (px, py) => ({ x: x - px, y: y - py, width: w + 2 * px, height: h + 2 * py, scale: 4 }); for (const [k, clip] of [['tight', c(-14, -8)], ['wide', c(40, 14)]]) keep(`lock-crop-${name}-${k}`, (await send('Page.captureScreenshot', { format: 'png', clip })).data); };
    await start('m'); await lock('a game just started'); await crop('closed'); await still('lock-start', 'his main phase, as it starts');
    await slide('Savannah Lions', 70, 55, 'closed-drag');
    { const r = await ev(`__tp.rectOf(__tp.find(0,'Centaur Courser')[0])`), was = await pos('Centaur Courser'), T = (type, d) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: r.x - 15 - d, y: r.y, id: 1 }, { x: r.x + 15 + d, y: r.y, id: 2 }] });
      await T('touchStart', 0); for (let d = 4; d <= 48; d += 4) { await T('touchMove', d); await sleep(30); } await T('touchEnd', 0); await sleep(900); const is = await pos('Centaur Courser'); say('  TWO FINGERS apart over the Courser: on screen', was.it.screen.join(), '->', is.it.screen.join(), 'on the table', JSON.stringify(was.it.state), '->', JSON.stringify(is.it.state)); keep('lock-closed-pinch', await grab()); }
    await start('m'); await tap(0, 'Centaur Courser'); await sleep(700); keep('lock-closed-tap', await grab()); say('  the card is open:', await ev(`!!document.querySelector('[data-testid^="focus-"]')||document.body.innerText.includes('Centaur Courser')`));
    await start('m'); let h = await mid(); await tapAt(h.x, h.y); await sleep(500); await lock('after a tap on the handle'); await still('lock-open', 'opened'); await crop('open'); h = await mid(); await tapAt(h.x, h.y); await sleep(500); await lock('and a second tap'); h = await mid(); await tapAt(h.x, h.y); await sleep(500); await lock('and a third'); 
    await slide('Savannah Lions', 160, 90, 'open-drag'); h = await mid(); await move(h.x, h.y, 0, 60); await lock('open, the line dragged 60 down'); keep('lock-open-line', await grab());
    h = await mid(); await tapAt(h.x, h.y); await sleep(500); await lock('tapped again'); await slide('Boggart Brute', 40, 60); h = await mid(); await move(h.x, h.y, 0, -60); await lock('closed, the line dragged 60 up');
    // The line against the finger, step by step.
    for (const dir of [1, -1]) { h = await mid(); const l0 = (await ev(LOCK)).line, seen = []; await mouse('mouseMoved', h.x, h.y); await sleep(60); await mouse('mousePressed', h.x, h.y, true); await sleep(40);
      for (let d = 4; d <= 72; d += 4) { await mouse('mouseMoved', h.x, h.y + dir * d, true); await sleep(60); seen.push(`${d}:${Math.round(((await ev(LOCK)).line - l0) * 10) / 10}`); if (dir > 0 && d === 40) keep('lock-line-at-40', await grab()); }
      await mouse('mouseReleased', h.x, h.y + dir * 72); await sleep(900); say(`  the finger ${dir > 0 ? 'down' : 'up'}: how far it went, how far the line did`, seen.join(' '), '| after', Math.round((await ev(LOCK)).line - l0)); }
    for (const d of [2, 4, 6, 8, 10, 14, 20, 23, 26, 32]) { h = await mid(); const a = await ev(LOCK); await move(h.x, h.y, 0, d, null, 3); const b = await ev(LOCK); say(`  a drag of ${d}: line ${a.line} -> ${b.line}; ${a.closed === b.closed ? 'lock as it was' : 'THE LOCK TURNED'}`); }
    for (const ms of [30, 200, 400, 700]) { h = await mid(); const a = await ev(LOCK); await tapAt(h.x, h.y, ms); await sleep(500); const b = await ev(LOCK); say(`  a press of ${ms} ms: ${a.closed === b.closed ? 'nothing' : 'the lock turned'}, line ${a.line} -> ${b.line}`); }
    for (const [dx, dy] of [[-40, 0], [40, 0], [0, -18], [0, 18], [-45, 0], [0, 23]]) { h = await mid(); const a = await ev(LOCK); await tapAt(h.x + dx, h.y + dy); await sleep(500); const b = await ev(LOCK); say(`  a tap ${dx},${dy} from its middle: ${a.closed === b.closed ? 'nothing' : 'the lock turned'}`); }
    { h = await mid(); const a = await ev(LOCK); await tapAt(h.x, h.y); await sleep(-0); await tapAt(h.x, h.y); await sleep(900); const b = await ev(LOCK); say(`  two quick taps: ${a.closed ? 'closed' : 'open'} -> ${b.closed ? 'closed' : 'open'}, line ${a.line} -> ${b.line}`); }
    await start('a'); await lock('he chooses attackers'); h = await mid(); await tapAt(h.x, h.y); await lock('tapped in his combat'); keep('lock-combat-tap', await grab()); await sleep(1500); await lock('1.7 s later');
    await start('y'); say(await ev('__tp.where()')); await lock('a question asks for a creature'); await still('lock-asked-before', 'the question'); h = await mid(); say('  what a finger on the handle meets:', await ev(`(()=>{const e=document.elementFromPoint(${h.x},${h.y});return e?.closest('[data-testid]')?.dataset.testid})()`)); await tapAt(h.x, h.y); await lock('tapped while it asks'); keep('lock-asked-tap', await grab());
    // A card from the hand, board locked, then open.
    for (const open_ of [false, true]) for (const [n, y] of [['Forest', 520], ['Craw Wurm', 520]]) { await start('m'); if (open_) { h = await mid(); await tapAt(h.x, h.y); await sleep(500); }
      const st = `(()=>{const z=__tp.view.players[0].zones,n=(i)=>__tp.view.defs[__tp.view.cards[i].defId]?.name;return JSON.stringify({hand:z.hand.map(n),onTheTable:z.battlefield.filter((i)=>n(i)===${JSON.stringify(n)}).length,stack:__tp.game.snap.stack.items?.length??null,asked:__tp.game.snap.pending?.text??null})})()`, was = await ev(st);
      const c = await ev(`(()=>{const v=__tp.view,i=v.players[0].zones.hand.find((i)=>v.defs[v.cards[i].defId]?.name===${JSON.stringify(n)}),e=__tp.elementOf(i);if(!e)return null;const b=e.getBoundingClientRect();for(const f of [.5,.35,.65,.2,.8]){const x=b.x+b.width*f,y=b.y+28,t=document.elementFromPoint(x,y);if(t&&e.contains(t))return{x,y}}return{x:b.x+b.width/2,y:b.y+28,covered:true}})()`);
      if (!c) { say(`  HAND ${n}: no element`); continue; } const f = `lock-hand-${open_ ? 'open' : 'closed'}-${n.split(' ')[0].toLowerCase()}`;
      await move(c.x, c.y, width / 2 - c.x, y - c.y, async () => keep(`${f}-mid`, await grab()), 24); await sleep(900); say(`  FROM THE HAND, ${open_ ? 'open' : 'locked'}: ${n} from ${JSON.stringify(c)}: ${was} -> ${await ev(st)}`); await words('then'); keep(`${f}-after`, await grab()); }
    // Another player's attackers step, the board opened before it.
    await start('n'); say(await ev('__tp.where()')); await lock("Ana's main phase"); h = await mid(); await tapAt(h.x, h.y); await sleep(500); await lock('opened then');
    await ev(`void __tp.game.act(1,{kind:'advance',seat:1,until:'declare_attackers'}),void __tp.game.until(()=>__tp.asked(1))`); await sleep(1800); say(await ev('__tp.where()')); await lock('Ana chooses attackers, the board left open'); await still('lock-wrong-step', 'she chooses');
    { const was = await pos('Grizzly Bears'), up = { x: width / 2, y: await ev('(()=>{const l=__look();return (l.line+l.upper)/2})()') }; await pull('Grizzly Bears', up, 'lock-ana-drag'); const is = await pos('Grizzly Bears'); say('  on the table', JSON.stringify(was), '->', JSON.stringify(is)); }
    h = await mid(); await tapAt(h.x, h.y); await sleep(300); await lock('the padlock tapped then'); keep('lock-ana-tap', await grab()); await sleep(2500); await lock('later');
    await ev(`void __tp.game.act(1,{kind:'answer',seat:1,answer:[]})`); await sleep(2500); say(await ev('__tp.where()')); await lock('her combat over'); await still('lock-after-combat', 'her combat over');
    // Locked: one finger from a card, slowly. When does the camera start.
    for (const [n, dx, dy] of [['Plains', 0, -1], ['Plains', 1, 0], ['Centaur Courser', 0, 1], ['Centaur Courser', -1, 0]]) for (const by of ['finger', 'mouse']) {
      await start('m'); const r = await ev(`(()=>{const l=__tp.find(0,${JSON.stringify(n)});return __tp.rectOf(l.find((i)=>__tp.rectOf(i)?.free)??l[0])})()`), was = await pos(n), seen = [];
      const T = (type, d) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: r.x + dx * d, y: r.y + dy * d, id: 1 }] });
      if (by === 'finger') await T('touchStart', 0); else { await mouse('mouseMoved', r.x, r.y); await sleep(60); await mouse('mousePressed', r.x, r.y, true); } await sleep(40);
      for (let d = 2; d <= 60; d += 2) { if (by === 'finger') await T('touchMove', d); else await mouse('mouseMoved', r.x + dx * d, r.y + dy * d, true); await sleep(45); const c = (await pos(n)).ring; seen.push(`${d}:${Math.round((dx ? c[0] - was.ring[0] : c[1] - was.ring[1]) * 10) / 10}`); }
      if (by === 'finger') keep(`lock-${n.split(' ')[0].toLowerCase()}-${dx ? 'side' : 'up'}-mid`, await grab());
      if (by === 'finger') await T('touchEnd', 0); else await mouse('mouseReleased', r.x + dx * 60, r.y + dy * 60); await sleep(900); const is = await pos(n);
      say(`  LOCKED, a ${by} from ${n} by ${dx * 60},${dy * 60}: how far it went, how far the board did`, seen.join(' '), '| on the table', JSON.stringify(was.it.state), '->', JSON.stringify(is.it.state), '| Sol Ring', was.ring.join(), '->', is.ring.join());
    }
    // The handle, slowly: 2 points at a time, a frame of each around the catch-up.
    { await start('m'); h = await mid(); const l0 = (await ev(LOCK)).line, seen = [], frames = []; const T = (type, d) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: h.x, y: h.y + d, id: 1 }] });
      await T('touchStart', 0); await sleep(60); for (let d = 2; d <= 44; d += 2) { await T('touchMove', d); await sleep(180); seen.push(`${d}:${Math.round(((await ev(LOCK)).line - l0) * 10) / 10}`); if (d >= 20 && d <= 30) { const f = await grab(); keep(`lock-slow-${d}`, f); frames.push([String(d), f]); } }
      await T('touchEnd', 0); await sleep(900); say('  SLOW, a finger on the handle: how far it went, how far the line did', seen.join(' '), '| after', (await ev(LOCK)).line - l0); strips.push(['real-812-lock-slow-strip', frames]); }
    }
  }
  if (want('sheet') && height === 812) {
    const dir = path.join(path.dirname(out), 'lane-b50b08eb'), has = fs.readdirSync(dir);
    for (const [n, half] of [['scene1-open'], ['scene8b-close-no-attack'], ['few-scene1-open'], ['few-scene8b-close-no-attack'], ['line-high-open'], ['line-high-blocks'], ['scene4-arrive'], ['scene5-blocks'], ['scene7a-first-strike', 1], ['scene7a-damage', 1], ['scene7b-together', 1], ['scene7c-divided', 1]]) {
      const f = has.filter((x) => x.startsWith(`real-812-${n}-`) && /-(\d{4}|settled)\.png$/.test(x) && (x.replace(`real-812-${n}-`, '').length < 13)).sort().map((x) => [x.match(/-(\d{4}|settled)\.png$/)[1], fs.readFileSync(path.join(dir, x)).toString('base64')]);
      (half ? grids : strips).push([`b50-${n}-${half ? 'every-100' : 'strip'}`, f]);
    }
  }
  // The frames side by side, as the board's strips are (6 points of grey between).
  for (const [name, frames] of strips) {
    const page = path.join(profile, 's.html'); fs.writeFileSync(page, `<body style="margin:0;padding:6px;background:#555;display:flex;gap:6px;width:max-content">${frames.map((f) => `<img width="${width}" src="data:image/png;base64,${f[1]}">`).join('')}</body>`);
    await send('Emulation.setDeviceMetricsOverride', { width: frames.length * (width + 6) + 6, height: height + 12, deviceScaleFactor: 1, mobile: false }); await send('Page.navigate', { url: `file://${page}` }); await sleep(1200);
    const f = path.join(out, `${name}.png`); fs.writeFileSync(f, Buffer.from(await grab(), 'base64')); taken.push(f);
  }
  // The damage moment: ten to a row, half size, the time over each.
  for (const [name, frames] of grids) {
    const w = Math.round(width >= 700 ? width / 3 : width / 2), h = Math.round((w * height) / width) + 18, page = path.join(profile, 'g.html');
    fs.writeFileSync(page, `<body style="margin:0;padding:4px;background:#555;display:grid;grid-template-columns:repeat(10,${w}px);gap:4px;width:max-content;font:12px sans-serif;color:#fff">${frames.map((f) => `<div>${f[0]} ms<img width="${w}" style="display:block" src="data:image/png;base64,${f[1]}"></div>`).join('')}</body>`);
    await send('Emulation.setDeviceMetricsOverride', { width: 10 * (w + 4) + 8, height: Math.ceil(frames.length / 10) * (h + 4) + 8, deviceScaleFactor: 1, mobile: false }); await send('Page.navigate', { url: `file://${page}` }); await sleep(1500);
    const f = path.join(out, `${name}.png`); fs.writeFileSync(f, Buffer.from(await grab(), 'base64')); taken.push(f);
  }
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false });
}
