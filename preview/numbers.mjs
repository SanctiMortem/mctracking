/** PREVIEW ONLY. A creature's numbers wherever they are drawn (f2f5582f), and what a blow draws again. Called from lane.mjs. */
/** Counts what React drew at each commit, by the component's name (the rule React's own tools use: the fibre did work). */
const HOOK = `(()=>{const L=window.__draws=[],had=window.__REACT_DEVTOOLS_GLOBAL_HOOK__;if(had&&had.__mine)return;const name=(f)=>{const t=f.type?.type??f.type?.render??f.type;return typeof t==='function'?t.name||t.displayName:f.type?.displayName};
const walk=(f,out)=>{const p=f.alternate;if([0,1,11,14,15].includes(f.tag)&&(!p||(f.flags&1))){const n=name(f);if(n&&/^(LightCard|Standing|BoardCard|Tile|TableBoard|GoldfishTable|CombatStage|OpponentGlance|DraggableCard|BoardSide|PlayerField|FieldRow)$/.test(n))(out[(p?'':'new ')+n]??=[]).push(f.memoizedProps?.iid??f.memoizedProps?.card?.iid??'')}if(p&&p.child===f.child)return;for(let c=f.child;c;c=c.sibling)walk(c,out)};
window.__REACT_DEVTOOLS_GLOBAL_HOOK__={__mine:true,renderers:new Map(),supportsFiber:true,inject(r){const id=this.renderers.size+1;this.renderers.set(id,r);return id},onScheduleFiberRoot(){},onCommitFiberUnmount(){},onPostCommitFiberRoot(){},checkDCE(){},onCommitFiberRoot(id,root){if(!window.__counting)return;const out={};try{walk(root.current,out)}catch(e){out.error=String(e)}if(Object.keys(out).length)L.push([performance.now(),out])}}})()`;
/** Every power/toughness on the screen: text, box, size as seen, colours, the contrast of the digits on their box. */
const NUMS = `(()=>{const n=(x)=>Math.round(x*10)/10,rgb=(c)=>(c.match(/[\\d.]+/g)??[]).map(Number),lum=([r,g,b])=>[r,g,b].map((v)=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
const seen=(e)=>{let o=1;for(let x=e;x&&x!==document.body;x=x.parentElement)o*=+getComputedStyle(x).opacity;return o};
const nameOf=(e)=>{for(let x=e;x;x=x.parentElement){const i=(x.dataset?.testid??'').match(/(?:stage-card-|lane-card-|row-)([^@]+)/)?.[1];if(i)return[__tp.view.defs[__tp.view.cards[i]?.defId]?.name??i,x.dataset.testid.split('-')[0]];const a=x.getAttribute?.('aria-label');if(a&&/^[A-Z]/.test(a)&&/\\d+\\/\\d+/.test(a)&&a!==e.innerText)return[a,'label']}return['?','']};
return[...document.querySelectorAll('[dir="auto"]')].filter((e)=>/^-?\\d+\\/-?\\d+$/.test(e.innerText.trim())&&seen(e)>.05).map((e)=>{const b=e.getBoundingClientRect(),c=getComputedStyle(e);if(!b.width||b.bottom<0||b.top>innerHeight)return null;let x=e,bg=rgb(c.backgroundColor);while(x&&(bg.length>3&&bg[3]<.5)){x=x.parentElement;bg=x?rgb(getComputedStyle(x).backgroundColor):[0,0,0]}const fg=rgb(c.color),A=lum(fg),B=lum(bg),box=(x??e).getBoundingClientRect();
return{t:e.innerText.trim(),said:e.getAttribute('aria-label'),who:nameOf(e).join('/'),font:n(parseFloat(c.fontSize)*b.height/Math.max(1,e.offsetHeight)),box:[n(box.x),n(box.y),n(box.width),n(box.height)],bg:bg.slice(0,3).join(),fg:fg.slice(0,3).join(),contrast:n((Math.max(A,B)+.05)/(Math.min(A,B)+.05)),o:n(seen(e))}}).filter(Boolean)})()`;
export async function numbers(k) {
  const { want: asks, width, height, real, ev, send, say, button, sleep, grab, keep, start, grids, click, words, goOn } = k, want = (x) => asks('num-' + x);
  await send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK });
  const list = (l) => l.map((x) => `\n      ${x.t} ${x.who}${x.said && x.said !== x.t ? ` (said "${x.said}")` : ''} font ${x.font} box ${x.box} on ${x.bg} digits ${x.fg} contrast ${x.contrast}${x.o < 1 ? ' o' + x.o : ''}`).join('');
  const look = async (name) => { keep(name, await grab()); const l = await ev(NUMS); say(`== ${name}:`, list(l), '\n    the word dmg on the screen:', await ev(`/\\bdmg\\b/.test(document.body.innerText)`)); return l; };
  const crop = async (name, x, y, w, h, scale) => keep(name, (await send('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, x), y: Math.max(0, y), width: w, height: h, scale } })).data);
  /** The same 44 x 30 points about each number, eight times larger; and all of them in one frame at four times. */
  const crops = async (name, l) => { if (!l.length) return; const x0 = Math.min(...l.map((c) => c.box[0])), y0 = Math.min(...l.map((c) => c.box[1])), x1 = Math.max(...l.map((c) => c.box[0] + c.box[2])), y1 = Math.max(...l.map((c) => c.box[1] + c.box[3])); await crop(`${name}-all`, x0 - 50, y0 - 70, Math.min(width, x1 - x0 + 60), Math.min(height, y1 - y0 + 80), 4);
    for (const c of l) await crop(`${name}-${c.t.replace('/', '-')}-${c.who.split(/[ /]/)[0].toLowerCase()}`, c.box[0] + c.box[2] / 2 - 22, c.box[1] + c.box[3] / 2 - 15, 44, 30, 8); };
  const mineOf = (l, line) => l.filter((c) => c.box[1] > line);
  if (want('board')) { await start('nb'); await sleep(1200); const l = await look('numbers-board'); const names = ['Centaur Courser', 'Hill Giant', 'Grizzly Bears', 'Giant Spider', 'Serra Angel', 'Boggart Brute', 'Colossal Dreadmaw'];
    for (const n of names) { const r = await ev(`__tp.rectOf(__tp.find(0,${JSON.stringify(n)})[0])`); say('   ', n, JSON.stringify(r)); if (r) await crop(`numbers-board-card-${n.split(' ')[0].toLowerCase()}`, r.left - 4, r.top - 4, r.w + 8, r.h + 8, 4); }
    await crops('numbers-board', mineOf(l, (await ev('__look().line')) ?? 0)); }
  if (want('lane4')) for (const [what, four] of [['four', ['Centaur Courser', 'Hill Giant', 'Grizzly Bears', 'Giant Spider']], ['seven', ['Centaur Courser', 'Hill Giant', 'Grizzly Bears', 'Giant Spider', 'Serra Angel', 'Boggart Brute', 'Colossal Dreadmaw']]]) {
    await start('na'); await sleep(900); for (const n of four) { const i = await ev(`__tp.find(0,${JSON.stringify(n)})[0]`), r = await ev(`__tp.rectOf('${i}')`); if (r?.free) await click(r.x, r.y); else await ev(`__tp.tapDirect('${i}')`); await sleep(300); }
    await look(`numbers-lane-${what}-lifted`); const p = await ev(`(()=>{const e=document.querySelector('[data-testid="lane-side-1"]')??document.querySelector('[data-testid="lane-place-p1"]');if(!e)return null;const b=e.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height*.6}})()`); say('  Ana\'s side', JSON.stringify(p)); if (p) await click(p.x, p.y); await sleep(1100);
    const l = await look(`numbers-lane-${what}`); await crops(`numbers-lane-${what}`, l.filter((c) => /stage|lane/.test(c.who))); }
  if (want('tiles')) { await start('nt'); await sleep(1200); const l = await look('numbers-tiles'); await crops('numbers-tiles', l.filter((c) => c.font < 9.6)); }
  if (want('list')) { await start('nb'); await sleep(900);
    const r = await ev(`(()=>{const e=[...document.querySelectorAll('[role="button"]')].filter((x)=>x.getBoundingClientRect().width&&/^•••$|^···$|^⋯$/.test(x.innerText.trim())).at(-1);if(!e)return null;const b=e.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2}})()`); if (!r) return say('  no menu'); await click(r.x, r.y); await sleep(900);
    const s = await ev(`(()=>{const e=[...document.querySelectorAll('*')].filter((x)=>/^Show the board as a list/.test((x.innerText??'').trim())).at(-1);if(!e)return null;e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return{x:b.x+20,y:b.y+b.height/2}})()`); if (!s) return say('  no list row'); await click(s.x, s.y); await sleep(1200);
    const l = await look('numbers-list'); await crops('numbers-list', l.filter((c) => /row/.test(c.who)).slice(0, 14)); }
  for (const [what, m] of [['blow', 'nw'], ['blowfs', 'nf']]) if (want(what)) {
    await start(m); await sleep(1200); await look(`numbers-${what}-before`); say('  hook:', await ev(`!!window.__REACT_DEVTOOLS_GLOBAL_HOOK__?.__mine+' renderers '+window.__REACT_DEVTOOLS_GLOBAL_HOOK__?.renderers?.size`));
    await ev('__clock.stop(),window.__counting=true,window.__draws.length=0'); const t = await ev('__clock.now()'); await button('Next step'); await ev('window.__still=false'); let at = t; const L = `!!document.querySelector('[data-testid="blow-lines"]')`;
    while (at < t + 9000 && !(await ev(L))) at = await ev(`__clock.to(${at}+1000/60,__others)`);
    if (!(await ev(L))) { say(`  ${what} NOT REACHED`, await ev('__tp.where()')); keep(`numbers-${what}-not-reached`, await grab()); await ev('__clock.go()'); continue; }
    say(`  the blow begins ${Math.round(at - t)} ms after the press`); const t0 = at, frames = []; let was = '', closed = null, end = null;
    for (let ms = 0; ms <= 7000 && (end === null || ms < end); ms += 1000 / 60) {
      if (ms) await ev(`__clock.to(${t0 + ms},__others)`);
      const x = await ev(`(()=>({n:${NUMS}.filter((c)=>/stage|lane/.test(c.who)).map((c)=>c.t+' '+c.who.split(/[ /]/)[0]+' '+(c.bg)+(c.o<1?' o'+c.o:'')),skulls:[...document.querySelectorAll('[data-testid^="lane-fell-"]')].map((e)=>__tp.view.defs[__tp.view.cards[e.dataset.testid.slice(10).split('@')[0]]?.defId]?.name),lines:[...(document.querySelector('[data-testid="blow-lines"]')?.children??[])].filter((e)=>+getComputedStyle(e.firstElementChild??e).opacity>.02).length,open:!!document.querySelector('[data-testid="combat-lane"]')?.getAttribute('aria-label')}))()`), key = JSON.stringify([x.n, x.skulls]);
      const lab = String(Math.round(ms)).padStart(4, '0'); if (key !== was) { console.log(`      ${lab}: lines ${x.lines} open ${x.open} skulls ${x.skulls.join(', ') || '-'}\n        ${x.n.join(' | ')}`); keep(`numbers-${what}-${lab}`, await grab()); was = key; }
      if (Math.round(ms * 3 / 50) % 6 === 0) frames.push([lab, await grab()]);
      if (!x.open && closed === null) { closed = ms; end = ms + 1200; say(`  the lane lets go at ${lab}`); }
    }
    const draws = await ev('window.__draws'); say('  DRAWN AGAIN, commit by commit (ms after the blow began):'); const names = await ev('Object.fromEntries(Object.entries(__tp.view.cards).map(([i,c])=>[i,(__tp.view.defs[c.defId]?.name??i).split(" ")[0]+(c.controller?"*":"")]))');
    for (const [when, o] of draws) console.log(`      ${Math.round(when - t0)}: ${Object.entries(o).map(([n, l]) => `${n} ${l.length}${l.some(Boolean) && l.length < 12 ? ` (${l.map((i) => names[i] ?? i).join(', ')})` : ''}`).join('; ')}`);
    grids.push([`real-${real}-numbers-${what}-every-100`, frames]); await ev('window.__counting=false,__clock.go()'); await sleep(600);
    say(' ', await ev('__tp.where()')); await look(`numbers-${what}-after`); await goOn('__tp.game.t.turn>5'); await sleep(1000); await look(`numbers-${what}-next-turn`);
  }
}
