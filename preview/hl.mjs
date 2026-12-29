/** PREVIEW ONLY. The live show's highlights as they are: each one from its first drawing to gone, a frame each 100 ms, its box against the real card's. Called from lane.mjs. */
const SHOW = `(()=>{const n=(x)=>Math.round(x*10)/10,R=(e)=>{const r=e.getBoundingClientRect();return[n(r.x),n(r.y),n(r.width),n(r.height)]},O=(e)=>{let v=1;for(let x=e;x&&x!==document.body;x=x.parentElement)v*=+getComputedStyle(x).opacity;return Math.round(v*100)/100},root=document.querySelector('[data-testid="board-show"]');if(!root)return null;
const nm=(i)=>__tp.view.defs[__tp.view.cards[i]?.defId]?.name??i,real=(i)=>{const l=[...document.querySelectorAll('[data-testid^="stage-card-'+i+'"]')].filter((e)=>e.dataset.testid.slice(11).split('@')[0]===i&&O(e)>.05)[0],t=__tp.rectOf(i);return{table:t&&[n(t.left),n(t.top),n(t.w),n(t.h)],lane:l?R(l.querySelector('img')??l):null}};
const cards=[...root.querySelectorAll('[data-testid]')].filter((e)=>/^show-(did|hit|dead|left|ghost)-/.test(e.dataset.testid)).map((e)=>{const [,as,i]=e.dataset.testid.match(/^show-(\\w+)-(.+)$/),im=e.querySelector('img'),c=e.firstElementChild?.firstElementChild??e,cs=getComputedStyle(c),is=im&&getComputedStyle(im);return{as,who:nm(i),i,at:R(e),o:O(e.firstElementChild??e),real:real(i),face:im?{at:R(im),fit:is.objectFit,radius:is.borderRadius,natural:[im.naturalWidth,im.naturalHeight]}:'words',shape:{radius:cs.borderRadius,border:cs.borderWidth+' '+cs.borderColor,shadow:cs.boxShadow}}});
const w=root.querySelector('[data-testid="show-wash"]'),t=root.querySelector('[data-testid="show-aim"],[data-testid="show-words"]');
return{cards,wash:w&&{at:R(w),colour:getComputedStyle(w).backgroundColor,o:O(w)},words:t&&{t:t.innerText.replace(/\\n/g,' / '),at:R(t),o:O(t),cut:t.scrollHeight>t.clientHeight+2},marks:[...root.querySelectorAll('[data-testid^="show-mark-"]')].map((e)=>[e.dataset.testid.slice(10),...R(e)]),nums:[...root.querySelectorAll('[data-testid^="show-n"]')].map((e)=>[e.innerText,...R(e),O(e)]),strokes:root.querySelector('[data-testid="show-strokes"]')?.children.length??0,lane:(()=>{const l=document.querySelector('[data-testid="combat-lane"]');return l?.getAttribute('aria-label')?R(l):null})()}})()`;
export async function highlights(k) {
  const { want: asks, width, height, real, ev, send, say, button, sleep, grab, keep, start, grids, click, words, goOn } = k, want = (x) => asks('hl-' + x);
  const isMenu = `[...document.querySelectorAll('*')].some((x)=>/^Board show: /.test((x.innerText??'').trim())&&x.getBoundingClientRect().width>0)`;
  /** The menu's own row: 1, "what stops you, and a recap"; 2, everything. */
  const on = async (times = 2) => {
    const r = await ev(`(()=>{const e=[...document.querySelectorAll('[role="button"]')].filter((x)=>x.getBoundingClientRect().width&&(/^•••$|^···$|^⋯$/.test(x.innerText.trim())||/^(Table menu|More|Menu)/.test(x.getAttribute('aria-label')??''))).at(-1);if(!e)return null;const b=e.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2}})()`); if (!r) return say('  NO MENU BUTTON');
    await click(r.x, r.y); await sleep(900);
    for (let i = 0; i < times; i++) { const at = await ev(`(()=>{const e=[...document.querySelectorAll('*')].filter((x)=>/^Board show: /.test((x.innerText??'').trim())).at(-1);if(!e)return null;e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return{x:b.x+20,y:b.y+b.height/2}})()`); if (!at) { say('  no row for the show'); break; } await click(at.x, at.y); await sleep(500); }
    say('  the menu says:', await ev(`[...document.querySelectorAll('*')].filter((x)=>/^Board show: /.test((x.innerText??'').trim())).at(-1)?.innerText`));
    for (let i = 0; i < 3 && (await ev(isMenu)); i++) { if (i === 0) await click(width / 2, 12); else if (!(await button('Close')) && !(await button('Done'))) await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(800); }
    if (await ev(isMenu)) say('  THE MENU IS STILL OPEN');
  };
  const c1 = (c) => `${c.as} ${c.who} ${c.at} o${c.o} | real: ${c.real.lane ? 'lane ' + c.real.lane + ' ' : ''}table ${c.real.table}`;
  /** From the act: every highlight that comes until nothing is shown for `quiet` ms (or `until`); each new picture's first drawing is its 0. */
  const film = async (name, act, { until = 9000, quiet = 1600, hold = false } = {}) => {
    say(`HIGHLIGHT ${name}`); await ev('__clock.stop()'); const t = await ev('__clock.now()'); keep(`hl-${name}-before`, await grab()); const frames = [['before', await grab()]]; await act(); await ev('window.__still=false');
    let at = t, zero = null, sig = '', none = 0, count = 0, last = null, shape = null, prev = '', lane = null;
    while (at < t + until) {
      at = await ev(`__clock.to(${at}+1000/60*2,__others)`); const x = await ev(SHOW), live = !!x && (x.cards.length || x.words);
      if (!live) { if (zero !== null && last) { say(`   gone at ${Math.round(at - zero)} ms`); zero = null; last = null; sig = ''; } none += 33; if ((count || at - t > 4000) && none > quiet) break; continue; }
      none = 0; const s = x.cards.map((c) => c.as + c.i).sort().join() + (x.words?.t ?? '');
      if (s !== sig) { if (zero !== null) say(`   replaced at ${Math.round(at - zero)} ms`); sig = s; zero = at; count++; prev = ''; shape = null; say(`   picture ${count}, first drawn ${Math.round(at - t)} ms after the act: "${x.words?.t ?? ''}"`); }
      const ms = Math.round(at - zero), line = JSON.stringify([x.cards.map(c1), x.wash?.o, x.words?.o, x.nums.map((q) => q.at(-1)), x.strokes]);
      if (line !== prev && (ms < 700 || ms % 100 < 34)) console.log(`      ${String(ms).padStart(5)}: ${x.cards.map(c1).join(' ;; ')} || wash ${x.wash ? x.wash.o : 'none'} words ${x.words?.o ?? '-'} ${x.words?.at ?? ''} nums ${JSON.stringify(x.nums)} strokes ${x.strokes}${x.lane ? ' LANE ' + x.lane : ''}`); prev = line;
      if (!shape && ms > 700) { shape = x; say('   SHAPE', JSON.stringify(x.cards.map((c) => ({ who: c.who, face: c.face, shape: c.shape }))), 'wash', JSON.stringify(x.wash), 'words cut', x.words?.cut, 'marks', JSON.stringify(x.marks)); keep(`hl-${name}-${count}-full`, await grab()); }
      if (ms % 100 < 34) { const d = await grab(); frames.push([`${count}: ${ms}`, d]); }
      last = x; if (hold && ms > 1300) break;
    }
    if (!count) { say(`   NOTHING SHOWN; ${await ev('__tp.where()')}`); keep(`hl-${name}-nothing`, await grab()); }
    grids.push([`real-${real}-hl-${name}-every-100`, frames.slice(0, 60)]); await ev('__clock.go()'); await sleep(500); await ev('window.__still=true'); return count;
  };
  const anaCast = (n, l, at) => ev(`(()=>{const s=__tp.game.anaCasts(${JSON.stringify(n)},${JSON.stringify(l)},${JSON.stringify(at)});if(__tp.game.snap.stack.priority===1&&!__tp.game.snap.pending)__tp.act(1,{kind:'pass',seat:1});return s})()`);
  /** Ana's spell: the stop before it, then he lets it happen. */
  const spell = async (name, m, n, l, at, mode = 2) => { await start(m); await sleep(600); await on(mode); await film(`${name}-1-stop`, () => anaCast(n, l, at), { hold: true }); await film(`${name}-2-result`, () => button('Pass')); };
  const manual = (seat, events) => ev(`__tp.act(${seat},{kind:'manual',seat:${seat},events:${JSON.stringify(events)}})`);
  if (want('creature')) await spell('ana-creature', 'hl', 'Grizzly Bears', ['Forest', 'Swamp'], []);
  if (want('mine')) { await start('hm'); await sleep(600); await on(); await film('his-creature', async () => { await ev(`(()=>{const g=__tp.game,i=g.t.players[0].zones.hand.find((x)=>g.t.defs[g.t.cards[x].defId].name==='Craw Wurm');return __tp.act(0,{kind:'cast',seat:0,iid:i,pay:{sources:[...g.field(0,'Plains'),...g.field(0,'Forest')].map((l)=>({iid:l,index:0}))}})})()`); await button('Pass'); }); say('  ', await ev('__tp.where()'));
    await film('his-land', () => ev(`(()=>{const g=__tp.game,i=g.t.players[0].zones.hand.find((x)=>g.t.defs[g.t.cards[x].defId].name==='Forest');return __tp.act(0,{kind:'play_land',seat:0,iid:i})})()`), { until: 5000 }); }
  for (const [name, n, l, at] of [['dies', 'Murder', ['Swamp', 'Swamp', 'Swamp'], [[0, 'Grizzly Bears']]], ['bounce', 'Unsummon', ['Island'], [[0, 'Serra Angel']]], ['hurt', 'Shock', ['Mountain'], [[0, 'Centaur Courser']]], ['face', 'Lightning Strike', ['Mountain', 'Mountain'], [0]], ['other', 'Murder', ['Swamp', 'Swamp', 'Swamp'], [[2, 'Serra Angel']]], ['fight', 'Prey Upon', ['Forest'], [[1, 'Craw Wurm'], [0, 'Centaur Courser']]]]) if (want(name)) await spell(name, 'hl', n, l, at);
  if (want('draw')) { await start('n'); await sleep(600); await on(); await film('turn-passes-a-draw', () => ev(`(()=>{const g=__tp.game;return __tp.act(1,{kind:'pass',seat:1})})()`), { until: 9000, quiet: 5000 }); say('  ', await ev('__tp.where()')); }
  if (want('recap')) { await start('hl'); await sleep(600); await on(1); await button('Pass this turn'); await sleep(500);
    for (const [n, l, at] of [['Murder', ['Swamp', 'Swamp', 'Swamp'], [[2, 'Alaborn Grenadier']]], ['Lightning Strike', ['Mountain', 'Mountain'], [2]], ['Grizzly Bears', ['Forest', 'Swamp'], []]]) { await anaCast(n, l, at); await ev('window.__still=false'); for (let i = 0; i < 14 && (await ev('__tp.game.snap.stack.items.length')); i++) { await ev('__others()'); await sleep(200); } await ev('window.__still=true'); }
    say('  ', await ev('__tp.where()')); await film('turn-recap', async () => {}, { until: 12000, quiet: 2500 }); }
  if (want('away')) { await start('hl&visit=1'); await sleep(900); await on(1); await ev('void window.__away(false)'); await sleep(400);
    for (const [n, l, at] of [['Murder', ['Swamp', 'Swamp', 'Swamp'], [[2, 'Alaborn Grenadier']]], ['Murder', ['Swamp', 'Swamp', 'Swamp'], [[0, 'Grizzly Bears']]], ['Lightning Strike', ['Mountain', 'Mountain'], [0]], ['Grizzly Bears', ['Forest', 'Swamp'], []]]) { await anaCast(n, l, at); for (let i = 0; i < 20 && (await ev('__tp.game.snap.stack.items.length')); i++) { await ev(`(()=>{const s=__tp.game.snap;if(!s.pending&&s.stack.priority!==null)__tp.act(s.stack.priority,{kind:'pass',seat:s.stack.priority})})()`); await sleep(120); } }
    await sleep(2500); say('  ', await ev('__tp.where()')); await film('coming-back', () => ev('void window.__away(true)'), { until: 14000, quiet: 2500 }); keep('hl-away-after', await grab()); say('  a Recap button:', await button('Recap')); }
  // With the lane open: his Courser, Bears and Angel attack Ana, the Giant blocks the Courser.
  if (want('lane')) for (const [name, seat, n, l, at] of [['lane-murder', 1, 'Murder', ['Swamp', 'Swamp', 'Swamp'], [[0, 'Centaur Courser']]], ['lane-hurt', 1, 'Shock', ['Mountain'], [[0, 'Serra Angel']]], ['lane-blocker', 0, 'Shock', ['Mountain'], [[1, 'Grizzly Bears']]]]) {
    await start('hk'); await sleep(1000); await on(); keep(`hl-${name}-lane`, await grab()); say('  ', await ev('__tp.where()'));
    if (seat) { await film(`${name}-1-stop`, async () => { await ev(`__tp.act(0,{kind:'pass',seat:0})`); await anaCast(n, l, at); }, { hold: true }); await film(`${name}-2-result`, () => button('Pass')); }
    else await film(name, async () => { say('  he casts:', await ev(`(()=>{const g=__tp.game,i=g.t.players[0].zones.hand.find((x)=>g.t.defs[g.t.cards[x].defId].name==='Shock');__tp.act(0,{kind:'cast',seat:0,iid:i,pay:{sources:[{iid:g.field(0,'Mountain')[0],index:0}]}});const q=g.question;return __tp.act(0,{kind:'answer',seat:0,answer:[g.field(1,'Grizzly Bears')[0]]})??(q&&q.text)})()`)); await ev(`__tp.act(0,{kind:'pass',seat:0})`); });
  }
  if (want('blow')) { await start('hk'); await sleep(1000); await on(); await film('lane-blow', () => button('Next step'), { until: 12000, quiet: 5000 }); await sleep(500); keep('hl-lane-blow-after', await grab()); }
  if (want('watch')) { await start('v'); await sleep(1000); await on(); await film('watching-a-fight', async () => { await button('Pass'); }, { until: 14000, quiet: 5000 }); }
}
