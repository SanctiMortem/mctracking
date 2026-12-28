/**
 * PREVIEW ONLY. The new combat lane's motion and words (`--only lane`). The page's clock is ours (CLOCK): stopped at the
 * press and stepped 1/60 s at a time, so a frame "at 320 ms" is the app's own animation at 320 ms, however busy the machine.
 */
import fs from 'node:fs'; import path from 'node:path';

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
window.__others=()=>{const g=__tp.game,s=g.snap,p=s.pending;if(window.__still)return;if(p&&p.seat>0){if(window.__blocks&&p.seat===1&&p.kind==='combat'){const b=window.__blocks;window.__blocks=null;g.anaBlocksBy(b)}else if(!window.__ask)__tp.act(p.seat,{kind:'answer',seat:p.seat,answer:[]})}else if(!p&&s.stack.priority>0)__tp.act(s.stack.priority,{kind:'pass',seat:s.stack.priority})};
window.__hold=()=>{window.__mine=__tp.view.players[0].zones.battlefield.map((i)=>({i,e:__tp.elementOf(i)})).filter((c)=>c.e);window.__new=[];window.__mo?.disconnect();window.__mo=new MutationObserver((l)=>{for(const m of l)for(const x of [...m.addedNodes,...m.removedNodes])window.__new.push(([...m.addedNodes].includes(x)?'+':'-')+(x.dataset?.testid??x.nodeName))});window.__mo.observe(id('pane-mine'),{childList:true,subtree:true});window.__was=null};
window.__look=()=>{const lane=id('combat-lane'),h=id('lane-hairline'),light=h&&lane.querySelector('svg')?.closest('[style*="transform"]'),sh=box(id('split-handle')),th=id('pane-theirs');
  const far=[...document.querySelectorAll('[data-testid^="lane-card-"],[data-testid="combat-lane"] [aria-label]')].filter((e)=>e.querySelector('img')||/^lane-card/.test(e.dataset.testid??'')).map((e)=>{const b=box(e);return{who:(e.getAttribute('aria-label')??'?').split(',')[0],x:n(b.x),y:n(b.y),w:n(b.width),o:dim(e)}});
  const mine=(window.__mine??[]).map((c)=>{const b=box(c.e);return[c.i,c.e.isConnected,n(b.x),n(b.y),n(b.width),dim(c.e)]});const was=window.__was;window.__was??=mine;
  const moved=was?mine.filter((m,k)=>m.slice(1,5).join()!==was[k].slice(1,5).join()).length:0,d=was?Math.max(0,...mine.map((m,k)=>Math.abs(m[3]-was[k][3]))):0,wide=was?Math.max(0,...mine.map((m,k)=>Math.abs(m[4]-was[k][4]))):0;
  return{open:!!lane?.getAttribute('aria-label'),lane:!!lane,line:sh&&n(sh.y+sh.height/2),mineTop:n(box(id('pane-mine')).y),upper:h&&n(box(h).y),upperSeen:h&&dim(h),light:light&&n(box(light).height),lightSeen:light&&dim(light),theirBoard:dim(th),track:T(id('step-track'))||null,trackSeen:id('step-track')&&dim(id('step-track')),far,mineMoved:moved,mineBy:n(d),mineWider:n(wide),nodes:window.__new?.length??0}};
window.__words=()=>({step:(document.body.innerText.match(/(?:Your|Ana's|Beto's) turn[^\\n]*/)??[''])[0],strip:T(id('lane-says'))||T(id('combat-pick'))||T(id('event-line')),track:id('step-track')?T(id('step-track'))+' | '+id('step-track').getAttribute('aria-label'):null,bar:[...(id('bottom-bar')?.querySelectorAll('[role="button"]')??[])].filter((e)=>box(e).width).map(T).filter(Boolean),lane:T(id('combat-lane'))||'none',
  cut:[...document.querySelectorAll('[data-testid="combat-lane"] [dir="auto"],[data-testid="lane-says"] [dir="auto"],[data-testid="combat-pick"] [dir="auto"],[data-testid="bottom-bar"] [dir="auto"]')].filter((e)=>e.innerText&&(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+2)).map(T)});})()`;

export async function lane({ size, width, height, open, ev, send, say, press, button, tap, out, sleep, taken, profile, want }) {
  const real = size.split('x')[1], strips = [];
  const grab = async () => (await send('Page.captureScreenshot', { format: 'png' })).data;
  const keep = (name, data) => { const f = path.join(out, `real-${real}-${name}.png`); fs.writeFileSync(f, Buffer.from(data, 'base64')); taken.push(f); };
  const start = async (m) => { await open(m); await ev(PAGE); await ev('window.__still=true,window.__ask=false,window.__blocks=null,__hold()'); };
  const words = async (what) => say(`  ${what}:`, JSON.stringify(await ev('__words()')));
  const still = async (name, what) => { const d = await grab(); keep(`still-${name}`, d); await words(what); };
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
    for (const [ms, x] of samples) { const { far, ...rest } = x; const o = far.map((c) => `${c.who.slice(0, 9)} ${c.x},${c.y} w${c.w} o${c.o}`); console.log(`    ${String(ms).padStart(7)}: line ${rest.line} mineTop ${rest.mineTop} upper ${rest.upper} (${rest.upperSeen}) light ${rest.light} (${rest.lightSeen}) board ${rest.theirBoard} track ${rest.track} (${rest.trackSeen}) | mine moved ${rest.mineMoved} by ${rest.mineBy}, wider ${rest.mineWider}, nodes ${rest.nodes} | ${o.length} cards: ${o.slice(0, 3).join('; ')}`); }
    fs.writeFileSync(path.join(out, `real-${real}-${name}.json`), JSON.stringify(samples, null, 1));
    say('  nodes added or taken in his half:', JSON.stringify(await ev('window.__new.slice(0,30)')));
    await words('settled'); await ev('__clock.go()');
    strips.push([`real-${real}-${name}-${[...marks, 'settled'].join('-')}`, frames.slice(1)]);
  };
  const OPEN = [0, 160, 320, 640], CLOSE = [0, 480, 960];
  const appears = `!!document.querySelector('[data-testid="lane-hairline"]')`, leaves = `!document.querySelector('[data-testid="combat-lane"]')?.getAttribute('aria-label')`;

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
  }
  if (want('few')) {
    await start('q'); await film('few-scene1-open', () => button('Next step'), appears, OPEN); await film('few-scene8b-close-no-attack', () => button("Don't attack"), leaves, CLOSE);
  }
  if (want('path')) {
    await start('m'); await button('Next step'); for (let i = 0; i < 12 && !(await ev('__tp.asked(0)')); i++) { await ev('window.__still=false,window.__ask=false,__others()'); await sleep(200); }
    await ev('window.__still=true'); await sleep(1500);
    await carry('Centaur Courser', 1); await carry('Serra Angel', 2); await words('two sent');
    await button('Attack with'); for (let i = 0; i < 8; i++) { say('   ', await ev('__tp.where()'), JSON.stringify((await ev('__words()')).bar)); await sleep(150); }
    await sleep(800); await still('path-declared', 'attackers declared, from his main phase');
    for (let i = 0; i < 14 && !(await ev('__tp.asked(1)')); i++) { if ((await ev('__tp.game.snap.stack.priority')) === 0) await button('Next step'); else await ev('window.__still=false,window.__ask=true,__others()'); await sleep(300); }
    await ev(`window.__blocks=[['Hill Giant','Centaur Courser']],window.__ask=false,void 0`); for (let i = 0; i < 14 && !(await ev('!__tp.game.snap.pending&&__tp.game.snap.stack.priority===0')); i++) { await ev('__others()'); await sleep(200); }
    await ev('window.__still=true'); await sleep(1500); say(await ev('__tp.where()')); await still('path-blocks', 'blocks in'); say('  line:', await ev('__look().line'));
    await film('path-scene8-close', () => button('Next step'), leaves, CLOSE, async () => { if ((await ev('__tp.game.snap.stack.priority')) === 0) { say('  he is stopped again'); await button('Next step'); } });
  }
  // The frames side by side, as the board's strips are (6 points of grey between).
  for (const [name, frames] of strips) {
    const page = path.join(profile, 's.html'); fs.writeFileSync(page, `<body style="margin:0;padding:6px;background:#555;display:flex;gap:6px;width:max-content">${frames.map((f) => `<img width="${width}" src="data:image/png;base64,${f[1]}">`).join('')}</body>`);
    await send('Emulation.setDeviceMetricsOverride', { width: frames.length * (width + 6) + 6, height: height + 12, deviceScaleFactor: 1, mobile: false }); await send('Page.navigate', { url: `file://${page}` }); await sleep(1200);
    const f = path.join(out, `${name}.png`); fs.writeFileSync(f, Buffer.from(await grab(), 'base64')); taken.push(f);
  }
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false });
}
