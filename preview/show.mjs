/** PREVIEW ONLY. "Board show" turned on by hand, and what it draws of a kill, a bounce, a sacrifice, a fight and a turn's recap. Called from lane.mjs. */
const MARKS = `(()=>{const n=(x)=>Math.round(x*10)/10,R=(e)=>{const r=e.getBoundingClientRect();return[n(r.x),n(r.y),n(r.width),n(r.height)]},o=(e)=>{let v=1;for(let x=e;x&&x!==document.body;x=x.parentElement)v*=+getComputedStyle(x).opacity;return Math.round(v*100)/100},root=document.querySelector('[data-testid="board-show"]');if(!root)return null;
const P=[...root.querySelectorAll('path')],sk=P.filter((p)=>(p.getAttribute('d')??'').startsWith('M7.4 0Q7.6 0')),dagger=P.filter((p)=>/6\\.3 6\\.6h3\\.4L8 15\\.2/.test(p.getAttribute('d')??'')||/^M[\\d.-]+ [\\d.-]+V[\\d.-]+M[\\d.-]+ [\\d.-]+H[\\d.-]+$/.test(p.getAttribute('d')??''));
const inMark=(p)=>p.closest('[data-testid^="show-mark-"],[data-testid^="show-w"]');
return{words:root.innerText.replace(/\\s+/g,' ').trim(),marks:[...root.querySelectorAll('[data-testid^="show-mark-"]')].map((e)=>({kind:e.dataset.testid.slice(10),at:R(e),o:o(e),colour:getComputedStyle([...e.querySelectorAll('path')].at(-1)).fill,on:e.parentElement.dataset.testid.replace(/c\\d+$/,(i)=>i+' '+(__tp.view.defs[__tp.view.cards[i]?.defId]?.name??'')),says:e.getAttribute('aria-label')})),tallies:[...root.querySelectorAll('[data-testid^="show-w"]')].map((e)=>({t:e.innerText,at:R(e),skull:e.querySelector('svg')?R(e.querySelector('svg')):null,o:o(e),says:e.getAttribute('aria-label')})),hits:sk.filter((p)=>!inMark(p)).map((p)=>({at:R(p),fill:getComputedStyle(p).fill,o:+getComputedStyle(p).fillOpacity})),skulls:sk.length,daggers:dagger.length}})()`;
export async function show(k) {
  const { width, height, real, ev, send, say, button, sleep, grab, keep, start, grids, click } = k;
  const look = async (what) => { const x = await ev(MARKS); say(`  SHOW ${what}:`, JSON.stringify(x)); return x; };
  const near = async (name, box, pad = 34, scale = 6) => { const [x, y, w, h] = box, X = Math.max(0, x + w / 2 - pad), Y = Math.max(0, y + h / 2 - pad); keep(name, (await send('Page.captureScreenshot', { format: 'png', clip: { x: X, y: Y, width: pad * 2, height: pad * 2, scale } })).data); };
  const crops = async (name, x) => { for (const [i, m] of (x?.marks ?? []).entries()) await near(`${name}-mark-${i}-${m.kind}`, m.at); for (const [i, m] of (x?.hits ?? []).entries()) if (m.o > 0.1) await near(`${name}-hit-${i}`, m.at, 24, 8); for (const [i, m] of (x?.tallies ?? []).entries()) if (m.skull) await near(`${name}-count-${i}`, m.skull); };
  const on = async (times = 1) => {
    const r = await ev(`(()=>{const e=[...document.querySelectorAll('[role="button"]')].filter((x)=>x.getBoundingClientRect().width&&(/^•••$|^···$|^⋯$/.test(x.innerText.trim())||/^(Table menu|More|Menu)/.test(x.getAttribute('aria-label')??''))).at(-1);if(!e)return null;const b=e.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2,t:e.innerText+'/'+e.getAttribute('aria-label')}})()`);
    if (!r) return say('  NO MENU BUTTON', JSON.stringify(await ev(`[...document.querySelectorAll('[role="button"]')].filter((x)=>x.getBoundingClientRect().width).map((e)=>(e.innerText||'')+'/'+e.getAttribute('aria-label')).slice(-30)`)));
    await click(r.x, r.y); await sleep(900);
    for (let i = 0; i < times; i++) { const at = await ev(`(()=>{const e=[...document.querySelectorAll('*')].filter((x)=>/^Board show: /.test((x.innerText??'').trim())).at(-1);if(!e)return null;e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return{x:b.x+20,y:b.y+b.height/2,t:e.innerText}})()`); if (!at) { say('  no row for the show'); break; } await click(at.x, at.y); await sleep(500); }
    say('  the menu says:', await ev(`[...document.querySelectorAll('*')].filter((x)=>/^Board show: /.test((x.innerText??'').trim())).at(-1)?.innerText`)); keep('show-menu', await grab());
    // (Closed by a click outside the sheet, or its own way out.)
    for (let i = 0; i < 3 && (await ev(`[...document.querySelectorAll('*')].some((x)=>/^Board show: /.test((x.innerText??'').trim())&&x.getBoundingClientRect().width>0)`)); i++) { if (i === 0) await click(width / 2, 12); else if (!(await button('Close')) && !(await button('Done'))) { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); } await sleep(800); }
    say('  menu closed:', !(await ev(`[...document.querySelectorAll('*')].some((x)=>/^Board show: /.test((x.innerText??'').trim())&&x.getBoundingClientRect().width>0)`)));
  };
  const cast = async (n, l, at) => { say(`  Ana casts ${n}`); say('   ', JSON.stringify(await ev(`__tp.game.anaCasts(${JSON.stringify(n)},${JSON.stringify(l)},${JSON.stringify(at)})`)).slice(0, 300)); await ev(`if(__tp.game.snap.stack.priority===1&&!__tp.game.snap.pending)__tp.act(1,{kind:'pass',seat:1})`); await sleep(2600); };
  /** He lets it happen; the frames of what comes of it. */
  const happens = async (name, act = () => button('Pass'), until = 7000) => {
    await ev('__clock.stop()'); const t = await ev('__clock.now()'); await act(); await ev('window.__still=false'); const frames = []; let at = t, zero = null, best = null, was = '';
    while (at < t + until) { at = await ev(`__clock.to(${at}+50,__others)`); const x = await ev(MARKS), live = x && !/will|would/.test(x.words) && (x.marks.length || x.hits.length || x.tallies.length); if (live && zero === null) zero = at; if (zero === null) { if (Math.round(at - t) % 900 < 50 && at - t > 100 && (await ev('__tp.game.snap.stack.priority')) === 0) await button(await ev(`__tp.game.snap.stack.items.length>0`) ? 'Pass' : 'Next step'); continue; }
      const ms = Math.round(at - zero), key = JSON.stringify([x?.marks.map((m) => [m.kind, m.o]), x?.hits.map((h) => h.o), x?.tallies.map((m) => m.o)]); if (key !== was) console.log(`      ${ms}: ${key}`); was = key;
      if (ms % 200 < 40) frames.push([String(ms), await grab()]);
      const full = x && x.marks.every((m) => m.o > 0.95) && x.hits.every((h) => h.o > 0.95) && x.tallies.every((m) => m.o > 0.95) && (x.marks.length || x.tallies.length); if (full && !best && ms > 900) { best = x; keep(`${name}-end`, await grab()); await look(`${name} at ${ms} ms`); await crops(name, x); }
      if (ms > 3200 || (!x && ms > 600)) break; }
    if (zero === null) { say(`  ${name} NOT SHOWN`, await ev('__tp.where()'), JSON.stringify((await ev('__words()')).bar)); keep(`${name}-not-shown`, await grab()); } else { if (!best) { say(`  ${name}: never all full at once`); await look(name); } grids.push([`real-${real}-${name}-every-200`, frames.slice(0, 20)]); }
    await ev('__clock.go()'); await sleep(900); await ev('window.__still=true'); return zero !== null;
  };
  const before = async (name) => { const x = await look(`${name}, before it happens`); keep(`${name}-before`, await grab()); await crops(`${name}-before`, x); };
  /** The same moment on any version, the card at the same place: 160 x 200 points about it. */
  if (k.want('marks')) {
    for (const [name, n, l] of [['strike', 'Lightning Strike', ['Mountain', 'Mountain']], ['bounce', 'Unsummon', ['Island']], ['murder', 'Murder', ['Swamp', 'Swamp', 'Swamp']]]) {
      say(`== marks ${name}`); await start('sh'); await sleep(500); await on(); await cast(n, l, [[0, 'Centaur Courser']]); await look(`${name}, before it happens`); keep(`mark-${name}-whole`, await grab());
      const c = await ev(`(()=>{const e=document.querySelector('[data-testid^="show-hit-"]');if(!e)return null;const b=e.getBoundingClientRect(),m=e.querySelector('[data-testid^="show-mark-"]'),svg=[...document.querySelectorAll('[data-testid="board-show"] svg')].map((x)=>x.closest('[data-testid]')?.dataset.testid);return{x:b.x,y:b.y,w:b.width,h:b.height,edge:m?[...m.querySelectorAll('g')].map((g)=>g.getAttribute('fill')+' '+g.getAttribute('stroke')+' '+g.getAttribute('stroke-width')):null,drawings:[...new Set(svg)]}})()`);
      say('  THE CARD', JSON.stringify(c)); if (c) keep(`mark-${name}-crop`, (await send('Page.captureScreenshot', { format: 'png', clip: { x: c.x + c.w / 2 - 80, y: c.y + c.h / 2 - 100, width: 160, height: 200, scale: 4 } })).data);
    }
  }
  if (!k.want('show')) return;
  if (height > 500) {
    for (const [name, n, l, at] of [['murder', 'Murder', ['Swamp', 'Swamp', 'Swamp'], [[0, 'Grizzly Bears']]], ['bounce', 'Unsummon', ['Island'], [[0, 'Serra Angel']]], ['bolt', 'Lightning Strike', ['Mountain', 'Mountain'], [[0, 'Centaur Courser']]], ['edict', 'Diabolic Edict', ['Swamp', 'Swamp'], [0]], ['fight', 'Prey Upon', ['Forest'], [[1, 'Colossal Dreadmaw'], [0, 'Grizzly Bears']]]]) {
      say(`== ${name}`); await start('sh'); await sleep(500); await on(); await cast(n, l, at); await before(name); if (name === 'edict') { await ev('window.__still=false'); } await happens(name);
    }
    say('== recap'); await start('sh'); await sleep(500); await on(); say('  pass this turn:', await button('Pass this turn')); await sleep(600);
    for (const c of ['Alaborn Grenadier', 'Savannah Lions']) await cast('Murder', ['Swamp', 'Swamp', 'Swamp'], [[2, c]]).then(async () => { await ev('window.__still=false'); for (let i = 0; i < 12 && (await ev('__tp.game.snap.stack.items.length')); i++) { await ev('__others()'); await sleep(250); } await ev('window.__still=true'); });
    say('  before the turn ends', await ev('__tp.where()'), JSON.stringify((await ev('__words()')).bar)); keep('recap-before', await grab()); await happens('recap', async () => {}, 9000);
  } else {
    say('== combat, sideways'); await start('k'); await sleep(800); await on(); await happens('combat', () => button('Next step'), 9000);
  }
}
