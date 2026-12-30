/** PREVIEW ONLY. The show redesign (combat-show-contract.md): each of its cases from the act to gone, a frame and a measure every 50 ms.
 *  `--only lane --scenes st,st-1,st-2`; STORY_TAG names the pictures. Works on the older show too, for its times (`st-u1`, `st-u2`). */
import fs from 'node:fs'; import path from 'node:path';
import { ARROWS, closeUps } from './arrows.mjs';
const S3 = ['Swamp', 'Swamp', 'Swamp'], ME = [[0, 'Centaur Courser']];
// id: moment, seat, card, lands, at, options.
const CASES = {
  '1': ['sr', 1, 'Murder', S3, ME], '2': ['srk', 1, 'Murder', S3, ME], '3b': ['sr2', 2, 'Murder', S3, ME], '3c': ['sr3', 3, 'Murder', S3, ME],
  '4': ['sr0', 0, 'Shock', ['Mountain'], [[1, 'Grizzly Bears']], { own: true }], '5': ['sr', 1, 'Unsummon', ['Island'], ME], '6t': ['sr', 1, 'Pressure Point', ['Plains', 'Plains'], ME], '6e': ['sr', 1, 'Swords to Plowshares', ['Plains'], ME],
  '7': ['sr', 1, 'Shock', ['Mountain'], ME], '8': ['sr', 1, 'Giant Growth', ['Forest'], ME], '9': ['sr', 1, 'Lightning Strike', ['Mountain', 'Mountain'], [0]], '9b': ['sr', 1, 'Lightning Strike', ['Mountain', 'Mountain'], [2], { hold: true }],
  '10': ['srb', 1, 'Murder', S3, [[0, 'Serra Angel']]], '11': ['srl', 1, 'Perilous Voyage', ['Island', 'Island'], [[0, 'Skithiryx, the Blight Dragon']]],
  '13': ['sr', 1, 'Murder', S3, ME, { calm: true }], '13b': ['sr', 1, 'Unsummon', ['Island'], ME, { calm: true }], '14': ['srk', 1, 'Murder', S3, ME],
  'late': ['sr2', 2, 'Murder', S3, ME, { late: 3500 }], 'ability': ['sr', 1, 'Prodigal Pyromancer', [], ME, { ability: true }], 'sweep': ['sr', 1, 'Wrath of God', ['Plains', 'Plains', 'Plains', 'Plains'], [], { hold: true }],
  'a1': ['sra', 1, 'Murder', S3, ME], 'm3': ['srm', 1, 'Last Gasp', ['Swamp', 'Swamp'], ME], 'm1': ['srm', 1, 'Fleeting Distraction', ['Island'], ME], 'next': ['sr', 1, 'Murder', S3, [[2, 'Serra Angel']], { hold: 'next' }],
  'touch': ['sr', 1, 'Murder', S3, ME, { touch: true }],
  's5': ['as5', 1, 'Pyroclasm', ['Mountain', 'Mountain'], [], { own: true, mode: 'all' }], 's7': ['as6', 1, 'Pyroclasm', ['Mountain', 'Mountain'], [], { hold: true }], 's6': ['as6', 1, 'Pyroclasm', ['Mountain', 'Mountain'], [], { own: true, mode: 'all' }],
  'u1': ['sr0', 0, 'Shock', ['Mountain'], [[1, 'Grizzly Bears']], { own: true }], 'u2': ['sr', 1, 'Murder', S3, [[2, 'Serra Angel']], { own: true, mode: 'all' }],
};
const PAGE = `(()=>{const n=(x)=>Math.round(x*10)/10,R=(e)=>{const r=e.getBoundingClientRect();return[n(r.x),n(r.y),n(r.width),n(r.height)]},O=(e)=>{let v=1;for(let x=e;x&&x!==document.body;x=x.parentElement)v*=+getComputedStyle(x).opacity;return Math.round(v*100)/100},id=(s,r=document)=>r.querySelector('[data-testid="'+s+'"]'),T=(e)=>(e?.innerText??'').replace(/\\s+/g,' ').trim();
const nm=(i)=>{const k=i.split('@')[0],c=__tp.view.cards[k]??__tp.game.t.cards[k];return c?(__tp.view.defs[c.defId]??__tp.game.t.defs[c.defId])?.name??k:k};
/** What of a text is really seen: cut at its clamp. */
const seen=(e)=>{const b=e.getBoundingClientRect(),w=document.createTreeWalker(e,4),r=document.createRange();let s='',cut=false,x;while((x=w.nextNode()))for(let i=0;i<x.length;i++){r.setStart(x,i);r.setEnd(x,i+1);const q=r.getClientRects()[0];if(q&&(q.bottom>b.bottom+2||q.right>b.right+2)){cut=true;continue}s+=x.data[i]}return{seen:s.replace(/\\s+/g,' ').trim(),cut:cut||e.scrollHeight>e.clientHeight+2||e.scrollWidth>e.clientWidth+1,lines:[...new Set([...(()=>{const g=document.createRange();g.selectNodeContents(e);return g.getClientRects()})()].filter((q)=>q.width>1&&q.bottom<=b.bottom+2).map((q)=>Math.round(q.y)))].length}};
const pics=()=>[...document.querySelectorAll('[data-testid="pane-mine"] img,[data-testid="pane-theirs"] img,[data-testid="combat-lane"] img')].filter((e)=>!e.closest('[data-testid="board-show"]')&&e.getBoundingClientRect().width>6);
const where=(e)=>e.closest('[data-testid="combat-lane"]')?'lane':e.closest('[data-testid="pane-mine"]')?'mine':'theirs';
window.__base=()=>{window.__b=pics().map((e)=>({e,at:R(e),in:where(e)}));return window.__b.length};
window.__story=()=>{const root=id('board-show'),out={live:!!root&&root.children.length>0};
 const line=id('event-line'),bar=id('bottom-bar');if(line){const ts=[...line.querySelectorAll('[dir]')].filter((e)=>T(e)&&!e.querySelector('[dir]')&&!e.closest('[role="button"] [role="button"]'));out.line={at:R(line),o:O(line),texts:ts.slice(0,4).map((e)=>({t:T(e),...seen(e)}))}}out.bar=R(bar)[1];
 const now=pics(),moved=(window.__b??[]).map((b)=>b.e.isConnected?{in:b.in,d:Math.max(...R(b.e).map((v,i)=>Math.abs(v-b.at[i])))}:{in:b.in,gone:true}),old=new Set((window.__b??[]).map((b)=>b.e));
 out.rows={};for(const k of ['mine','theirs','lane']){const m=moved.filter((x)=>x.in===k);out.rows[k]={of:m.length,moved:m.filter((x)=>x.d>.6).length,by:n(Math.max(0,...m.map((x)=>x.d??0))),gone:m.filter((x)=>x.gone).length,fresh:now.filter((e)=>!old.has(e)&&where(e)===k).length}}
 const sl=id('split-line')??id('lane-hairline');out.split=sl?R(sl)[1]:null;out.stack=__tp.game.snap.stack.items.length;out.prio=__tp.game.snap.stack.priority;
 const hr=id('hand-row'),ha=id('hand-arc');out.hand={says:T(hr).slice(0,14),n:ha?ha.querySelectorAll('img').length:null,at:ha?R(ha):null};
 out.totals=[...document.querySelectorAll('[data-testid^="lane-total-"],[data-testid^="lane-all-"]')].filter((e)=>e.getBoundingClientRect().width).map(T);out.foot=T(document.querySelector('[data-testid="event-line"]')??document.querySelector('[data-testid^="combat-bar"]')).slice(0,80);
 if(!out.live)return out;
 const sp=root.querySelector('[data-testid^="show-spell-"]'),dim=id('show-dim',root);
 if(sp)out.spell={at:R(sp),o:O(sp)};if(dim)out.dim={at:R(dim),o:O(dim),colour:getComputedStyle(dim).backgroundColor};
 out.cards=[...root.querySelectorAll('[data-testid]')].filter((e)=>/^show-(did|hit|dead|left|ghost)-/.test(e.dataset.testid)).map((e)=>{const [,as,i]=e.dataset.testid.match(/^show-(\\w+)-(.+)$/),im=e.querySelector('img'),ed=id('show-edge-'+i,e),st=[...e.querySelectorAll('stop')].map((s)=>getComputedStyle(s).stopColor)[0];const k=[...document.querySelectorAll('[data-testid^="stage-card-'+i+'"]')].filter((x)=>O(x)>.05&&x.dataset.testid.slice(11).split('@')[0]===i)[0],real=k?R(k.querySelector('img')??k):(()=>{const t=__tp.elementOf(i);return t?R(t):null})();return{as,i,who:nm(i),at:R(im??e),o:im?O(im.parentElement):O(e),edge:ed?getComputedStyle(ed).borderTopColor+' '+O(ed):null,light:st??null,mark:e.querySelector('[data-testid^="show-mark-"]')?.dataset.testid.slice(10)??null,real,lane:!!k}});
 const w=id('show-words',root)??id('show-aim',root);if(w){const p=w.parentElement;out.plate={says:w.dataset.testid,t:T(w),at:R(p),o:O(w),...seen(w)}}
 const L=id('blow-lines',root)??id('show-strokes',root);out.lines=L?[...L.children].filter((e)=>+getComputedStyle(e).opacity>.02).map((e)=>R(e.firstElementChild??e)):[];
 out.lit=out.cards.reduce((m,c)=>{const k=__tp.game.t.cards[c.i]?.owner??'?';m[k]=(m[k]??0)+1;return m},{});out.nums=[...root.querySelectorAll('[data-testid^="show-n"]')].map((e)=>({t:T(e),at:R(e),o:O(e)}));return out};
/** What the spell, the plate and the numbers lie on. */
window.__lies=()=>{const root=id('board-show');if(!root)return null;const q=(s)=>[...document.querySelectorAll(s)].filter((e)=>!e.closest('[data-testid="board-show"]')&&O(e)>.2&&e.getBoundingClientRect().width>2),things=[...q('[data-testid="step-track"]').map((e)=>['step track',e]),...q('[data-testid^="lane-total-"],[data-testid^="lane-all-"]').map((e)=>['total "'+T(e)+'"',e]),...q('[data-testid="turn-label"]').map((e)=>['turn label',e]),...q('[data-testid^="lane-name-"]').map((e)=>['name "'+T(e)+'"',e]),...q('[data-testid^="stage-card-"]').map((e)=>['lane card '+nm(e.dataset.testid.slice(11)),e.querySelector('img')??e]),...q('[data-testid="hand-arc"]').map((e)=>['THE HAND',e]),...q('[data-testid="hand-row"] [role="button"]').slice(0,1).map((e)=>['"'+T(e)+'"',e]),...q('[data-testid="event-line"]').map((e)=>['THE EVENT LINE',e]),...q('[data-testid="split-line"],[data-testid="lane-hairline"]').map((e)=>['gold line '+e.dataset.testid,e]),...q('[data-testid="pane-mine"] img').map((e)=>['his row card',e]),...q('[data-testid^="player-"]').map((e)=>['box '+e.dataset.testid.slice(7),e])];
 const hit=(a,l)=>l.map(([w,e])=>{const b=e.getBoundingClientRect(),x=Math.min(a.right,b.right)-Math.max(a.x,b.x),y=Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y);return x>.5&&y>.5?w+' '+n(x)+'x'+n(y):null}).filter(Boolean);
 const lit=[...root.querySelectorAll('[data-testid^="show-hit-"],[data-testid^="show-dead-"],[data-testid^="show-left-"]')].map((e)=>['lit '+nm(e.dataset.testid.replace(/^show-\\w+-/,'')),e.querySelector('img')??e]);
 const o={};const sp=root.querySelector('[data-testid^="show-spell-"]'),w=id('show-words',root)??id('show-aim',root);if(sp)o.spell=hit(sp.getBoundingClientRect(),[...things,...lit]);if(w)o.plate=hit(w.parentElement.getBoundingClientRect(),[...things,...lit]);for(const [k,e] of lit)o[k]=hit(e.getBoundingClientRect(),things.filter(([t])=>!t.endsWith(k.slice(4))));
 const h=id('lane-hairline'),b=id('combat-lane');o.laneTop=b?R(b):null;o.hairline=h?R(h):null;o.wrap=R(id('table-wrap'));o.split=id('split-line')?R(id('split-line')):null;return o};
window.__boxes=()=>[1,2,3].map((s)=>{const e=id('player-'+s);if(!e)return null;const r=e.getBoundingClientRect();return[n(r.x+r.width/2),n(r.y+r.height/2)]})})()`;

/** The page's clock goes on by this much at a time (a picture each 50 ms all the same): STORY_STEP=10 for the exact times. */
const STEP = Number(process.env.STORY_STEP ?? 50);
export async function story(k) {
  const { size, width, height, ev, send, say, sleep, start, click, out, taken, grids, button } = k, tag = process.env.STORY_TAG ?? 'x';
  const asked = (process.env.STORY ?? '1').split(',').filter((x) => CASES[x]);
  const words = JSON.parse(fs.readFileSync(`locales/${size.split('@')[1] ?? 'en'}.json`, 'utf8')).table, flat = JSON.stringify(words);
  const MENU = ['modeStops', 'modeAll', 'modeOff'].map((x) => flat.match(new RegExp(`"${x}":"([^"]*)"`))[1]), PRE = MENU[0].split(':')[0] + ':';
  const grab = async () => (await send('Page.captureScreenshot', { format: 'png' })).data;
  const name = (id, what) => `show-${tag}-${id}-${size}-${what}`;
  const save = (id, what, data) => { const f = path.join(out, name(id, what) + '.png'); fs.writeFileSync(f, Buffer.from(data, 'base64')); taken.push(f); };
  /** The table's own menu, by real clicks, until its row says the mode. */
  const setMode = async (mode) => {
    const rowSays = `[...document.querySelectorAll('*')].filter((x)=>(x.innerText??'').trim().startsWith(${JSON.stringify(PRE)})&&x.getBoundingClientRect().width>0).at(-1)`;
    const r = await ev(`(()=>{const e=[...document.querySelectorAll('[data-testid="bottom-bar"] [role="button"]')].filter((x)=>x.getBoundingClientRect().width&&!/[\\p{L}\\d]/u.test(x.innerText)).at(0);if(!e)return null;const b=e.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2}})()`); if (!r) return say('  NO MENU BUTTON');
    await click(r.x, r.y); await sleep(900);
    // (Newer menus keep it one page in.)
    if (!(await ev(`!!${rowSays}`)) && words.menu?.show) { const at = await ev(`(()=>{const e=[...document.querySelectorAll('[aria-modal="true"] [role="button"]')].find((x)=>x.innerText.startsWith(${JSON.stringify(words.menu.show)}));if(!e)return null;const b=e.getBoundingClientRect();return{x:b.x+20,y:b.y+b.height/2}})()`); if (at) { await click(at.x, at.y); await sleep(900); } }
    const wish = MENU[mode === 'all' ? 1 : 0]; let is = '';
    for (let i = 0; i < 4; i++) { is = await ev(`${rowSays}?.innerText.trim()`); if (is === wish) break; const at = await ev(`(()=>{const e=${rowSays};if(!e)return null;e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return{x:b.x+20,y:b.y+b.height/2}})()`); if (!at) break; await click(at.x, at.y); await sleep(500); }
    for (let i = 0; i < 3 && (await ev(`!!${rowSays}`)); i++) { if (!i) await click(width / 2, 12); else await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(800); }
    say(`  the menu: "${is}"${is === wish ? '' : ' NOT WHAT WAS ASKED'}; closed ${!(await ev(`!!${rowSays}`))}`);
  };
  const short = (x) => [x.spell ? `spell ${x.spell.at} o${x.spell.o}` : 'no spell', `dim ${x.dim?.o ?? '-'}`, ...(x.cards ?? []).slice(0, 3).map((c) => `${c.as} ${c.who} ${c.at} o${c.o}${c.edge ? ' EDGE ' + c.edge : ''}${c.mark ? ' mark ' + c.mark : ''}`), x.cards?.length > 3 ? `(${x.cards.length} lit)` : '', x.plate ? `plate "${x.plate.t}" o${x.plate.o}` : '', x.lines?.length ? `lines ${x.lines.length}` : '', x.nums?.length ? 'nums ' + x.nums.map((q) => `${q.t} o${q.o}`).join() : '', `line ${x.line ? x.line.at[1] + '+' + x.line.at[3] : 'none'}`, `rows ${['mine', 'theirs', 'lane'].map((r) => `${r} ${x.rows[r].moved}/${x.rows[r].of} by ${x.rows[r].by}${x.rows[r].gone ? ' gone ' + x.rows[r].gone : ''}${x.rows[r].fresh ? ' new ' + x.rows[r].fresh : ''}`).join(', ')}`].filter(Boolean).join(' | ');
  for (const id of asked) {
    const [m, seat, card, lands, at, o = {}] = CASES[id], rows = [], J = JSON.stringify; let clock = 0, t0 = 0, close = false;
    say(`CASE ${id} ${size}: ${card} by ${seat}`);
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: o.calm ? 'reduce' : 'no-preference' }] });
    await start(m); await ev(PAGE); if (process.env.STORY_ARROWS) await ev(ARROWS); await ev('window.__stackOnly=true'); await sleep(700); if (o.calm) say('  reduce motion in the page:', await ev(`matchMedia('(prefers-reduced-motion: reduce)').matches`));
    await setMode(o.mode ?? 'stops'); if (o.hold) say('  hold everything:', (await ev(`__tp.act(0,{kind:'hold',seat:0,on:true,mode:'${o.hold === 'next' ? 'next' : 'all'}'})`)) ?? 'yes'); await sleep(600);
    say('  boxes of 1, 2, 3 (middle):', J(await ev('__boxes()')), '| pictures watched', await ev('__base()'), '|', await ev('__tp.where()')); save(id, '0-before', await grab());
    await ev('__clock.stop()'); clock = t0 = await ev('__clock.now()'); if (process.env.STORY_ARROWS) rows.push({ ...(await ev('__story()')), arr: await ev('__arrows()'), ms: 0, phase: 'before' });
    /** On from here, a measure and a frame each 50 ms; `phase` names the grid. Stops when `end(row, ms)` says so. */
    const film = async (phase, end, { most = 8000, marks = [] } = {}) => {
      const from = clock, frames = []; let zero = null, prev = ''; const todo = [...marks];
      while (clock - from < most) {
        clock = await ev(`__clock.to(${clock}+${STEP},__others)`); const x = await ev('__story()'); if (process.env.STORY_ARROWS) x.arr = await ev('__arrows()'); x.ms = Math.round(clock - t0); x.phase = phase; rows.push(x);
        if (x.arr && !close && (close = await closeUps(x.arr, send, width, (what, d) => save(id, what, d)))) { say(`   close-ups at ${x.ms}`); save(id, 'close-whole', await grab()); }
        const drawn = !!(x.spell || x.cards?.length); if (zero === null && drawn) { zero = clock; if (phase === 'enter' || o.own) { say('   moved before it was drawn:', JSON.stringify(x.rows)); await ev('__base()'); } say(`   ${phase}: first drawn at ${x.ms} ms (${Math.round(clock - from)} after this began)`); }
        if (process.env.STORY_ARROWS && x.ms % 50 < Math.min(STEP, 16)) fs.writeFileSync(path.join(out, `${name(id, 'f-' + String(Math.round(x.ms / 50) * 50).padStart(4, '0'))}.png`), Buffer.from(await grab(), 'base64'));
        if (process.env.STORY_FILM && clock - from < (o.own ? 3200 : 4000)) fs.writeFileSync(path.join(out, `${name(id, 'g-' + String(x.ms).padStart(4, '0'))}.png`), Buffer.from(await grab(), 'base64'));
        const s = short(x); if (s !== prev) console.log(`      ${String(x.ms).padStart(5)}${zero === null ? '' : ' +' + Math.round(clock - zero)}: ${s}`); prev = s;
        if (Math.round(clock - from) % 50 < STEP && (drawn || (zero !== null && frames.length < 90))) { const d = await grab(); frames.push([`${Math.round(clock - (zero ?? from))}`, d]); while (todo.length && clock - zero >= todo[0] - 5) save(id, `${phase}-${String(todo.shift()).padStart(4, '0')}`, d); }
        if (end(x, clock - (zero ?? Infinity), clock - from)) break;
      }
      if (zero === null) { say(`   ${phase}: NOTHING DRAWN`, await ev('__tp.where()')); save(id, `${phase}-nothing`, await grab()); }
      else grids.push([name(id, `${phase}-every-50`), frames.slice(0, 90)]);
      if (zero !== null && phase === 'result') {
        const R = rows.filter((x) => x.phase === phase), full = R.findLastIndex((x) => x.spell?.o > 0.98), k = JSON.stringify(R[full]?.spell?.at), away = R.findIndex((x, i) => i > R.findIndex((y) => JSON.stringify(y.spell?.at) === k) && JSON.stringify(x.spell?.at) !== k);
        if (away > 0) { const z = t0 + R[away].ms - zero; say(`   the spell first moves at ${R[away].ms}; the hit's look from ${R.find((x) => x.cards?.some((c) => c.as === 'dead'))?.ms}`); grids.push([name(id, 'leaves-every-50'), frames.filter(([ms]) => +ms >= z - 55).map(([ms, d]) => [`${Math.round(+ms - z)}`, d])]); }
      }
      return zero;
    };
    const rest = async (what) => { save(id, `rest-${what}`, await grab()); const x = await ev('__story()'); say(`  AT REST, ${what}:`, short(x)); console.log('      CARDS ' + J(x.cards)); console.log('      PLATE ' + J(x.plate)); console.log('      LINE ' + J(x.line)); console.log('      LIES ' + J(await ev('__lies()'))); console.log('      DIM ' + J(x.dim) + ' NUMS ' + J(x.nums)); };
    for (let i = 0; i < 4 && (await ev('__tp.game.snap.stack.priority')) !== seat; i++) await ev(`__tp.act(__tp.game.snap.stack.priority,{kind:'pass',seat:__tp.game.snap.stack.priority})`);
    say('  asked:', J(await ev(`__tp.game.puts(${seat},${J(card)},${J(lands)},${J(at)},${!!o.ability})`)));
    if (o.late) say('  Ana holds every priority:', (await ev(`__tp.act(1,{kind:'hold',seat:1,on:true,mode:'all'})`)) ?? 'yes');
    if (o.own) await ev(`__tp.game.snap.stack.priority===${seat}&&__tp.act(${seat},{kind:'pass',seat:${seat}})`);
    await ev('window.__still=false');
    // The way back and the closing up: 700 ms with nothing drawn, or 6 s.
    let none = 0; const over = (x, z, all) => { none = x.live ? 0 : none + STEP; return Number.isFinite(z) && none >= 700; };
    if (o.own) { await film('result', over, { marks: [100, 250, 450, 750, 1000, 1900, 2100] }); }
    else {
      const z = await film('enter', (x, ms) => ms >= 1100, { marks: [0, 100, 200, 300, 450] }); if (z === null) { await ev('__clock.go()'); continue; } await rest('stop');
      if (o.touch) {
        const p = await ev(`(()=>{const b=document.querySelector('[data-testid="pane-mine"]').getBoundingClientRect(),l=document.querySelector('[data-testid="event-line"]')?.getBoundingClientRect().y??b.bottom;for(let y=b.y+20;y<l-10;y+=8)for(let x=8;x<b.right-8;x+=8){const h=document.elementFromPoint(x,y);if(h&&!h.closest('[role="button"]')&&!h.querySelector('img')&&h.tagName!=='IMG'&&h.closest('[data-testid="pane-mine"]'))return{x,y}}return null})()`), bar = await ev(`(()=>{const b=document.querySelector('[data-testid="bottom-bar"]').getBoundingClientRect(),B=[...document.querySelectorAll('[role="button"]')].map((e)=>e.getBoundingClientRect()).filter((r)=>r.width&&r.bottom>b.y);let best=null;for(let y=b.y+3;y<b.bottom-2;y+=3)for(let x=4;x<b.right-3;x+=3){const h=document.elementFromPoint(x,y);if(!h||!h.closest('[data-testid="bottom-bar"]')||h.closest('[role="button"]'))continue;const d=Math.min(...B.map((r)=>Math.hypot(Math.max(r.x-x,0,x-r.right),Math.max(r.y-y,0,y-r.bottom))));if(!best||d>best.d)best={x,y,d}}return best&&{x:best.x,y:best.y}})()`);
        const finger = async (type, q) => send('Input.dispatchTouchEvent', { type, touchPoints: q ? [q] : [] });
        await ev('__base()');
        say('  a finger on the bottom bar at', J(bar)); await finger('touchStart', bar); await film('touch-bar', (x, ms, all) => all >= 300); await finger('touchEnd'); await film('touch-bar-after', (x, ms, all) => all >= 1300);
        say('  a finger on the table at', J(p)); await finger('touchStart', p); await film('touch-down', (x, ms, all) => all >= 300); save(id, 'finger-down', await grab()); await finger('touchEnd'); say('  the finger is up at', Math.round(clock - t0)); await film('touch-return', (x, ms, all) => all >= 1700, { marks: [] }); await rest('returned');
      }
      if (o.late) await ev('window.__still=true');
      let ok = false; const pass = ['Pass', 'Pasar', 'Next step', 'Siguiente paso']; const bars = await ev(`[...document.querySelectorAll('[data-testid="bottom-bar"] [role="button"]')].map((e)=>e.innerText.replace(/\\s+/g,' ').trim())`); say('  the bar:', J(bars)); const press = Math.round(clock - t0);
      const stackWas = await ev('__tp.game.snap.stack.priority'); for (const w of pass) if (bars.some((b) => b.startsWith(w))) { await button(w); ok = (await ev('__tp.game.snap.stack.priority')) !== stackWas || !(await ev('__tp.game.snap.stack.items.length')); if (ok) break; } if (!ok) { say('  THE BUTTON DID NOT PASS; passed directly'); await ev(`__tp.act(0,{kind:'pass',seat:0})`); }
      say('  passed at', press);
      if (o.late) { await film('thinking', (x, ms, all) => all >= o.late); save(id, 'thinking-away', await grab()); await ev('window.__still=false'); say('  the others pass at', Math.round(clock - t0)); }
      let held = null; none = 0; await film('result', (x, z, all) => { if (!held && x.nums && (x.cards?.some((c) => c.as !== 'hit' && c.as !== 'did') || x.nums.some((q) => q.o > 0.9)) && all > 700) held = true; return over(x, z, all); }, { marks: o.late ? [100, 250, 450, 800, 1000, 1800, 2100] : [100, 250, 350, 450, 700, 1000, 1300, 1500, 1600, 1700, 1800, 1950] });
    }
    save(id, 'z-after', await grab()); const last = await ev('__story()'); say('  after it: rows', J(last.rows), '| line', J(last.line?.at ?? null), '|', await ev('__tp.where()'));
    // In one line each: what the contract asks to be measured.
    const S = rows.filter((x) => x.spell), full = S.filter((x) => x.spell.o > 0.98), live = rows.filter((x) => x.spell || x.cards?.length), at1 = live[0]?.ms, at2 = live.at(-1)?.ms, uniq = (l) => [...new Set(l.map(String))];
    say(`  SUM ${id} ${size}: drawn from ${at1} to ${at2} ms; stack empty at ${rows.find((x, i) => !x.stack && rows.slice(0, i).some((y) => y.stack))?.ms}; spell at full: ${uniq(full.map((x) => x.spell.at)).slice(0, 4).join(' / ')}; first seen ${J(S[0]?.spell)} last ${J(S.at(-1)?.spell)}`);
    say(`    dim: most ${Math.max(0, ...rows.map((x) => x.dim?.o ?? 0))}; line heights while drawn: ${uniq(live.map((x) => (x.line ? x.line.at[3] : 'none'))).join(', ')}, tops ${uniq(live.map((x) => (x.line ? x.line.at[1] : 'none'))).join(', ')}; rows moved while drawn: ${['mine', 'theirs', 'lane'].map((r) => `${r} ${Math.max(0, ...live.map((x) => x.rows[r].moved))} by ${Math.max(0, ...live.map((x) => x.rows[r].by))}`).join(', ')}; after: ${['mine', 'theirs', 'lane'].map((r) => `${r} ${last.rows[r].moved} by ${last.rows[r].by}`).join(', ')}`);
    fs.writeFileSync(path.join(out, name(id, 'rows') + '.json'), J(rows)); await ev('__clock.go()'); await send('Emulation.setEmulatedMedia', { features: [] });
  }
}
