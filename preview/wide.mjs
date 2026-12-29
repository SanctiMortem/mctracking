/** PREVIEW ONLY. One opponent's side at the full width (bfeefcba), called from lane.mjs. Real taps (touch) and drags (mouse); the page clock is stepped. */
const SEE = `(()=>{const n=(x)=>Math.round(x*10)/10,o=(e)=>{let v=1;for(let x=e;x&&x!==document.body;x=x.parentElement)v*=+getComputedStyle(x).opacity;return Math.round(v*100)/100},R=(e)=>{const r=e.getBoundingClientRect();return[n(r.x),n(r.y),n(r.right),n(r.bottom)]},T=(e)=>(e?.innerText??'').replace(/\\s+/g,' ').trim(),q=(s)=>[...document.querySelectorAll('[data-testid="combat-lane"] '+s)];
const cards=q('[data-testid^="stage-card-"]').map((e)=>{const i=e.dataset.testid.slice(11),c=__tp.view.cards[i.split('@')[0]],img=e.querySelector('img')??e.querySelector('[data-testid^="lane-card-"]')??e,r=img.getBoundingClientRect(),pt=[...e.querySelectorAll('[dir="auto"]')].find((x)=>/^-?\\d+\\/-?\\d+$/.test(x.innerText)),p=pt?.getBoundingClientRect();
  return{i,who:__tp.view.defs[c?.defId]?.name??i,seat:c?.controller,x:n(r.x),y:n(r.y),w:n(r.width),h:n(r.height),o:o(e),z:+getComputedStyle(e).zIndex||0,touch:!!e.querySelector('[data-testid^="lane-card-"]'),pt:p?{t:pt.innerText,box:[n(p.x),n(p.y),n(p.right),n(p.bottom)],font:n(parseFloat(getComputedStyle(pt).fontSize)*(p.height/Math.max(1,pt.offsetHeight)))}:null}});
const seen=cards.filter((c)=>c.o>.05);for(const c of seen){c.on=seen.filter((d)=>d!==c&&d.z>=c.z&&(d.z>c.z||seen.indexOf(d)>seen.indexOf(c))&&d.x<c.x+c.w-.5&&c.x<d.x+d.w-.5&&d.y<c.y+c.h-.5&&c.y<d.y+d.h-.5).length;c.ptHidden=!!c.pt&&seen.some((d)=>d!==c&&(d.z>c.z||(d.z===c.z&&seen.indexOf(d)>seen.indexOf(c)))&&d.x<c.pt.box[2]-1&&c.pt.box[0]<d.x+d.w-1&&d.y<c.pt.box[3]-1&&c.pt.box[1]<d.y+d.h-1)}
const names=q('[data-testid^="lane-name-"]').map((e)=>({k:e.dataset.testid.slice(10),t:T(e),on:q('[data-testid^="lane-name-"]').filter((x)=>getComputedStyle(x).borderTopColor===getComputedStyle(e).borderTopColor).length===1,at:R(e),o:o(e),font:n(parseFloat(getComputedStyle(e.querySelector('[dir="auto"]')).fontSize)),cut:[...e.querySelectorAll('[dir="auto"]')].map((x)=>x.scrollWidth>x.clientWidth+1?T(x)+' CUT':T(x)).join('|'),out:[...e.querySelectorAll('[dir="auto"]')].some((x)=>{const a=x.getBoundingClientRect(),b=e.getBoundingClientRect();return a.right>b.right+.5||a.x<b.x-.5})}));
const doors=[...new Set(q('*').filter((e)=>/^(\\S+) \\d+ ?(\\d+ lands? up)?$/.test(T(e))&&e.getBoundingClientRect().width&&!e.closest('[data-testid^="lane-name-"]')).map((e)=>T(e)+' o'+o(e)))];
const L=__look();return{upper:L.upper,line:L.line,open:L.open,wide:names.find((x)=>x.on&&x.k!=='all')?.k??null,names,doors,totals:q('[data-testid^="lane-total-"],[data-testid^="lane-all-"]').map((e)=>e.dataset.testid.slice(5)+' "'+T(e)+'" '+R(e)[0]+' o'+o(e)),cards}})()`;

export async function wide(k) {
  const { width, height, real, ev, send, say, press, button, sleep, grab, keep, start, words, grids, mouse, goOn, want, fs, path, out } = k;
  const tid = (s) => `document.querySelector('[data-testid="${s}"]')`;
  const see = () => ev(SEE);
  const flat = (c) => `${c.who.split(' ')[0]}${c.seat ? '' : '*'} ${c.x},${c.y} w${c.w}${c.o < 1 ? ' o' + c.o : ''}`;
  const over = (x) => ({ upper: x.upper, line: x.line, wide: x.wide, names: x.names.map((q) => `${q.t}${q.on ? ' [on]' : ''}${q.o < 1 ? ' o' + q.o : ''}`).join(' · '), doors: x.doors.join(' · '), totals: x.totals.join(' ; ') });
  const sizes = async (what) => {
    const x = await see(), v = x.cards.filter((c) => c.o > 0.05), mine = v.filter((c) => c.seat === 0).sort((a, b) => a.x - b.x), his = v.filter((c) => c.seat > 0 && c.y < x.upper);
    say(`  SIZES ${what}:`, JSON.stringify(over(x)));
    say(`    his ${mine.length}: widths ${[...new Set(mine.map((c) => c.w))]}, heights ${[...new Set(mine.map((c) => c.h))]}, steps ${mine.slice(1).map((c, i) => Math.round((c.x - mine[i].x) * 10) / 10)}, number font ${[...new Set(mine.map((c) => c.pt?.font))]}, number box ${mine[0]?.pt?.box}, covered by another: ${mine.filter((c) => c.on).length}, numbers covered: ${mine.filter((c) => c.ptHidden).length}, first ${mine[0]?.x}, last ends ${mine.at(-1) && mine.at(-1).x + mine.at(-1).w}`);
    const by = {}; for (const c of his) (by[c.seat] ??= []).push(c);
    for (const [s, l] of Object.entries(by)) say(`    pictures of seat ${s}: ${l.length}, widths ${[...new Set(l.map((c) => c.w))]}, number font ${[...new Set(l.map((c) => c.pt?.font))]}, numbers covered ${l.filter((c) => c.ptHidden).length}, lowest ${Math.max(...l.map((c) => c.y + c.h))} (the lane begins at ${x.upper}), sides ${Math.min(...l.map((c) => c.x))} to ${Math.max(...l.map((c) => c.x + c.w))}`);
    return x;
  };
  const zoom = async (name, scale = 4) => { const x = await see(); const v = x.cards.filter((c) => c.o > 0.05 && c.seat === 0 && c.y > x.upper - 60); if (!v.length) return; const y0 = Math.min(...v.map((c) => c.y)) - 6, x0 = Math.max(0, Math.min(...v.map((c) => c.x)) - 6), x1 = Math.min(width, Math.max(...v.map((c) => c.x + c.w)) + 8); keep(name, (await send('Page.captureScreenshot', { format: 'png', clip: { x: x0, y: y0, width: x1 - x0, height: Math.max(...v.map((c) => c.y + c.h)) + 8 - y0, scale } })).data); };
  const finger = async (x, y, hold = 0) => { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); if (hold) await sleep(hold); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  const under = (p) => ev(`(()=>{let e=document.elementFromPoint(${p.x},${p.y});while(e&&!e.dataset?.testid)e=e.parentElement;return e?.dataset.testid??null})()`);
  /** Points of a side: an empty one, its name block, a picture. */
  const empty = (seat) => ev(`(()=>{const e=${tid(`lane-place-p${seat}`)}??${tid(`lane-side-${seat}`)};if(!e)return null;const b=e.getBoundingClientRect(),at=[];for(let y=b.bottom-4;y>b.y+30;y-=6)for(let x=b.x+8;x<b.right-8;x+=6)if(document.elementFromPoint(x,y)===e)at.push({x,y});return at[Math.floor(at.length/2)]??null})()`);
  const block = (seat) => ev(`(()=>{const e=${tid(`lane-place-p${seat}`)}??${tid(`lane-side-${seat}`)};if(!e)return null;const b=e.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+${width >= 700 ? 30 : 8}}})()`);
  const picture = (seat, nth = 0) => ev(`(()=>{const l=[...document.querySelectorAll('[data-testid="combat-lane"] [data-testid^="lane-card-"]')].filter((e)=>__tp.view.cards[e.dataset.testid.slice(10)]?.controller===${seat});const e=l[${nth}];if(!e)return null;const b=e.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2,who:e.getAttribute('aria-label')}})()`);
  const name = (key) => ev(`(()=>{const e=${tid(`lane-name-${key}`)};if(!e)return null;const b=e.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2}})()`);
  const tapAt = async (p, what) => { if (!p) return say(`  TAP ${what}: NOTHING THERE`), false; say(`  TAP ${what} at ${Math.round(p.x)},${Math.round(p.y)}${p.who ? ` (${p.who})` : ''}, under it: ${await under(p)}`); await finger(p.x, p.y); return true; };
  /** A motion from one press: positions at the marks (as pictures too) and settled; every frame watched for jumps. */
  const glide = async (what, act, { marks = [0, 90, 180, 280], until, settle = 900 } = {}) => {
    await ev('__clock.stop()'); const before = await see(), pic = await grab(); let t = await ev('__clock.now()'); const t0 = t; await act();
    if (until) { while (t < t0 + 9000 && !(await ev(until))) t = await ev(`__clock.to(${t}+1000/60,__others)`); if (!(await ev(until))) { say(`GLIDE ${what} NOT REACHED`, await ev('__tp.where()')); keep(`${what}-not-reached`, await grab()); return ev('__clock.go()'); } say(`  begins ${Math.round(t - t0)} ms after`); }
    else t = await ev(`__clock.to(${t}+1)`);
    const rows = [['before', before]], frames = [['before', pic]];
    for (const ms of [...new Set([...marks, ...Array.from({ length: 13 }, (_, i) => i * 30)])].sort((a, b) => a - b)) { if (ms) await ev(`__clock.to(${t + ms})`); rows.push([ms, await see()]); if (marks.includes(ms)) { const d = await grab(); frames.push([String(ms), d]); keep(`${what}-${String(ms).padStart(4, '0')}`, d); } }
    await ev(`__clock.to(${t + 400 + settle})`); rows.push(['settled', await see()]); const d = await grab(); frames.push(['settled', d]); keep(`${what}-settled`, d); await ev('__clock.go()');
    say(`GLIDE ${what}`); const shows = (m) => typeof m === 'string' || marks.includes(m);
    for (const [ms, x] of rows.filter((r) => shows(r[0]))) console.log(`    ${String(ms).padStart(7)}: ${JSON.stringify(over(x))}\n             his: ${x.cards.filter((c) => c.seat === 0 && c.o > 0.03).map(flat).join('; ') || 'none'}\n             theirs: ${x.cards.filter((c) => c.seat > 0 && c.o > 0.03).map((c) => `${c.seat}:${flat(c)}`).join('; ') || 'none'}`);
    let jump = [0]; const num = rows.filter((r) => typeof r[0] === 'number'); for (let i = 1; i < num.length; i++) for (const c of num[i][1].cards) { const w = num[i - 1][1].cards.find((d) => d.i === c.i); if (w && w.o > 0.05 && c.o > 0.05) { const j = Math.hypot(w.x - c.x, w.y - c.y); if (j > jump[0]) jump = [Math.round(j), c.who, num[i - 1][0], num[i][0]]; } }
    console.log(`      largest step between two looks 30 ms apart: ${jump.join(' ')}`);
    fs.writeFileSync(path.join(out, `real-${real}-${what}.json`), JSON.stringify(rows)); grids.push([`real-${real}-${what}-steps`, frames]);
  };
  /** Creatures of his, tapped one after another in his rows. */
  const lift = async (list) => { let direct = 0; const used = {}; for (const n of list) { const c = used[n] = (used[n] ?? -1) + 1, i = await ev(`__tp.find(0,${JSON.stringify(n)})[${c}]`), r = await ev(`__tp.rectOf('${i}')`); if (r?.free) await finger(r.x, r.y); else { direct++; await ev(`__tp.tapDirect('${i}')`); } await sleep(260); } say(`  lifted ${list.length}${direct ? `, ${direct} not by a finger (covered)` : ''}:`, (await ev('__words()')).strip); };
  const bar = async (what) => { const w = await ev('__words()'); say(`  ${what}: strip "${w.strip}", bar ${JSON.stringify(w.bar)}, cut ${JSON.stringify(w.cut)}`); };
  const ALL = ['Colossal Dreadmaw', 'Serra Angel', 'Boggart Brute', 'Centaur Courser', 'Hill Giant', 'Giant Spider', 'Grizzly Bears', 'Wind Drake', 'Vampire Nighthawk', 'Alaborn Grenadier', 'Youthful Knight', 'Typhoid Rats', 'Savannah Lions'];
  const send1 = async (list, seat) => { await lift(list); const p = await empty(seat); await tapAt(p, `side ${seat}, sending`); await sleep(900); };
  /** A drag by the mouse from his row to a point; frames mid-way and settled. */
  const drag = async (what, to, label) => {
    const r = await ev(`(()=>{const l=__tp.find(0,${JSON.stringify(what)});const i=l.find((i)=>__tp.rectOf(i)?.free&&__tp.rectOf(i).y>__look().line)??l.find((i)=>__tp.rectOf(i)?.free)??l[0];return __tp.rectOf(i)})()`);
    if (!r) return say(`DRAG ${what}: no card`); await mouse('mouseMoved', r.x, r.y); await sleep(50); await mouse('mousePressed', r.x, r.y, true); await sleep(40);
    for (let i = 1; i <= 12; i++) { await mouse('mouseMoved', r.x + ((to.x - r.x) * i) / 12, r.y + ((to.y - r.y) * i) / 12, true); await sleep(30); }
    await sleep(400); const lit = await ev(`[...document.querySelectorAll('[data-testid="part-light"]')].map((e)=>{const b=e.getBoundingClientRect();return Math.round(b.x)+'-'+Math.round(b.right)})`); keep(`${label}-mid`, await grab());
    await mouse('mouseReleased', to.x, to.y); await sleep(1100); keep(`${label}-settled`, await grab()); const x = await see();
    say(`DRAG ${what} from ${Math.round(r.x)},${Math.round(r.y)}${r.free ? '' : ' COVERED'} to ${Math.round(to.x)},${Math.round(to.y)}; lit ${JSON.stringify(lit)}; after:`, JSON.stringify(over(x)), `in the lane: ${x.cards.filter((c) => c.seat === 0 && c.o > 0.05).map((c) => c.who).join(', ')}`);
  };
  const opened = () => ev(`/Battlefield · |Campo de batalla · /.test(document.body.innerText)`);
  const cardOpen = async (what) => say(`  ${what}: a card is open ${await opened()}; sheets ${JSON.stringify(await ev(`[...document.querySelectorAll('[role="dialog"],[data-testid="focus-panel"]')].length`))}; wide ${(await see()).wide}`);

  if (want('wide1') || want('wide7')) {
    for (const [key, list] of [['wide1', ALL], ['wide7', ALL.slice(0, 7)]]) {
      if (!want(key)) continue;
      await start('wa'); await sleep(500); await send1(list, 1); await bar('all sent at Ana'); await sizes('overview'); keep(`${key}-overview`, await grab()); await zoom(`${key}-overview-zoom`);
      const p = await empty(1); await glide(`${key}-in-empty`, () => tapAt(p, 'an empty spot of Ana')); await sizes('wide'); await zoom(`${key}-wide-zoom`); await bar('wide');
      const b = await name(2); await glide(`${key}-across`, () => tapAt(b, "Beto's name")); await sizes('Beto wide');
      const a = await name('all'); await glide(`${key}-back`, () => tapAt(a, 'All')); await sizes('overview again');
      const c = await picture(1, 2); await glide(`${key}-in-picture`, () => tapAt(c, 'a picture of Ana')); await sizes('wide by a picture'); await cardOpen('after that tap');
      const d = await name('all'); await tapAt(d, 'All'); await sleep(900); const e = await block(1); await tapAt(e, 'the name block of Ana'); await sleep(900); say('  by the name block: wide', (await see()).wide);
    }
  }
  if (want('wide2')) {
    await start('wa'); await sleep(500); await send1(['Colossal Dreadmaw', 'Hill Giant'], 1); await tapAt(await empty(1), 'Ana'); await sleep(900); keep('wide2-start', await grab()); const g = await see(), hi = await ev(`(()=>{const b=document.querySelector('[data-testid="lane-place-p1"]').getBoundingClientRect();return Math.round(b.y)+5})()`), mid = (g.upper + hi) / 2;
    await drag('Serra Angel', { x: 6, y: mid }, 'wide2-left'); await drag('Boggart Brute', { x: width - 6, y: mid }, 'wide2-right'); say('  top of the side is y', hi - 5); await drag('Centaur Courser', { x: width * 0.6, y: hi }, 'wide2-top'); await drag('Giant Spider', { x: width * 0.8, y: g.upper + 20 }, 'wide2-lane');
    const n2 = await name(2); await drag('Grizzly Bears', { x: n2.x, y: n2.y }, 'wide2-on-beto-name');
    await drag('Soldier', { x: width / 2, y: mid }, 'wide2-pile-one'); await bar('one token at Ana'); await drag('Soldier', { x: width / 2, y: mid }, 'wide2-pile-two');
    await glide('wide2-to-beto', async () => tapAt(await name(2), "Beto's name")); await drag('Soldier', { x: width / 2, y: mid }, 'wide2-pile-beto'); await bar('one at Beto');
    await sizes('split'); say('  the pile by the picks:', JSON.stringify((await see()).cards.filter((c) => c.who === 'Soldier').map(flat)));
    const l = await ev(`(()=>{const e=document.querySelector('[data-testid^="lane-all-p"]');if(!e)return null;const b=e.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2}})()`); await glide('wide2-all', () => tapAt(l, '+ All')); await sizes('after + All'); await bar('after + All');
  }
  if (want('wide3')) {
    await start('wa'); await sleep(500); await send1(['Colossal Dreadmaw', 'Hill Giant'], 1); await tapAt(await empty(1), 'Ana'); await sleep(900);
    await lift(['Serra Angel', 'Boggart Brute']); keep('wide3-lifted', await grab()); await glide('wide3-across-lifted', async () => tapAt(await name(2), "Beto's name")); await bar('Beto wide, still lifted?');
    await glide('wide3-sent', async () => tapAt(await empty(2), 'Beto, wide')); await sizes('sent at Beto'); await bar('sent');
    await tapAt(await name('all'), 'All'); await sleep(900); await lift(['Giant Spider']); await tapAt(await empty(3), 'Caro in the overview, one lifted'); await sleep(900); await sizes('sent at Caro, not wide'); keep('wide3-caro', await grab());
    await lift(['Grizzly Bears']); await tapAt(await picture(1, 0), 'a picture of Ana, one lifted'); await sleep(900); await sizes('lifted, on a picture'); await cardOpen('after it'); keep('wide3-picture-lifted', await grab());
  }
  /** Declared: three at Ana, two at Beto, wide at `seat`, and on until Ana is asked for blocks. */
  const declare = async (seat, a = ['Colossal Dreadmaw', 'Centaur Courser', 'Hill Giant'], b = ['Serra Angel', 'Giant Spider'], look = false) => {
    await start('wa'); await sleep(500); await send1(a, 1); await send1(b, 2); await tapAt(await empty(seat), `side ${seat}`); await sleep(900); if (look) await sizes('before it is declared');
    const go = () => button('Attack with'); if (look) await glide(look, go); else await go(); await sleep(1200); await ev('window.__still=true'); say('  declared:', await ev('__tp.where()'), 'wide', (await see()).wide);
  };
  const asked1 = async () => { const ok = await goOn('__tp.asked(1)'); await sleep(900); const x = await see(); say('  Ana is asked for blocks:', ok, 'wide', x.wide, JSON.stringify(over(x))); return ok; };
  const BLOCKS = [['Craw Wurm', 'Colossal Dreadmaw'], ['Goblin', 'Colossal Dreadmaw'], ['Boggart Brute', 'Hill Giant']];
  /** Ana's blocks, then Beto's "none": only then does the table show them. */
  const anaBlocks = async (l) => { await ev(`void __tp.game.anaBlocksBy(${JSON.stringify(l)})`); for (let i = 0; i < 30 && !(await ev('__tp.asked(2)')); i++) await sleep(150); const ok = await ev('__tp.asked(2)'); say('  Beto is asked for blocks:', ok); return ok; };
  const betoNone = () => ev("void __tp.act(2,{kind:'answer',seat:2,answer:[]})");
  if (want('wide4')) {
    await declare(1, undefined, undefined, 'wide4-declared'); await sizes('declared'); await bar('declared'); keep('wide4-after', await grab());
    await glide('wide4-to-beto', async () => tapAt(await name(2), "Beto's name")); await sizes('declared, Beto wide'); await tapAt(await name('all'), 'All'); await sleep(900); await sizes('declared, overview'); keep('wide4-all', await grab());
    await tapAt(await empty(1), 'Ana, declared'); await sleep(900); say('  wide', (await see()).wide); await asked1(); keep('wide4-ana-asked', await grab());
  }
  if (want('wide5')) for (const seat of [1, 2]) {
    await declare(seat); if (!(await asked1()) || !(await anaBlocks(BLOCKS))) continue; await glide(`wide5-blocks-wide-${seat}`, betoNone, { marks: [0, 90, 160, 280], until: '!__tp.asked(2)' }); await sizes('blocks in'); await words('blocks in');
    await tapAt(await empty(1), 'Ana with her blocks'); await sleep(900); await sizes('blocks, Ana wide'); keep(`wide5-blocks-reopened-${seat}`, await grab()); await zoom(`wide5-blocks-reopened-${seat}-zoom`, 3);
  }
  if (want('wide6')) {
    await start('wa'); await sleep(500); await send1(ALL.slice(0, 7), 1); await tapAt(await empty(1), 'Ana'); await sleep(900); await sizes('wide'); const link = async () => ev(`(()=>{const b=${tid('whole-table')}.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2}})()`);
    await glide('wide6-fold', async () => tapAt(await link(), 'Whole table')); await words('folded'); await glide('wide6-unfold', async () => tapAt(await link(), 'Whole table again')); await sizes('back');
  }
  if (want('wide8')) {
    const kind = async (label, seat, hold, wideFirst) => { await start('wa'); await sleep(500); await send1(ALL.slice(0, 3), 1); if (wideFirst) { await tapAt(await empty(1), 'Ana'); await sleep(900); } const p = await picture(seat, 1); say(`  ${hold ? 'HELD' : 'TAPPED'} ${label}: ${p?.who} at ${Math.round(p?.x)},${Math.round(p?.y)}`); await finger(p.x, p.y, hold); await sleep(1200); await cardOpen(label); keep(`wide8-${label}`, await grab()); };
    await kind('hold-overview', 1, 700, false); await kind('tap-wide', 1, 0, true); await kind('hold-wide', 1, 700, true);
  }
  /** From the press until the first line of the blow; what is wide, and where the lane stands, all the way. */
  const blow = async (label, act) => {
    await ev('__clock.stop()'); const t = await ev('__clock.now()'), frames = [['before', await grab()]]; await act(); await ev('window.__still=false'); let at = t, in0 = null, back = null, line0 = null, settledAt = null, was = '';
    const L = `(()=>{const L=document.querySelector('[data-testid="blow-lines"]'),x=__look();return{blow:!!L,line:!!L&&[...L.children].some((e)=>{const c=e.firstElementChild,g=getComputedStyle(c),m=new DOMMatrix(g.transform);return +g.opacity>.02&&m.a>.01}),names:!!document.querySelector('[data-testid^="lane-name-"]')&&+getComputedStyle(document.querySelector('[data-testid^="lane-name-"]').parentElement).opacity>.5,at:[...document.querySelectorAll('[data-testid^="stage-card-"]')].map((e)=>{const r=e.getBoundingClientRect();return[Math.round(r.x),Math.round(r.y)]}).join(' '),upper:x.upper,open:x.open}})()`;
    while (at < t + 12000) { at = await ev(`__clock.to(${at}+1000/60,__others)`); const x = await ev(L), ms = Math.round(at - t); if (x.blow && in0 === null) in0 = ms; if (in0 !== null && !x.names && back === null) back = ms; if (in0 !== null && x.at !== was) settledAt = ms; was = x.at; if (in0 !== null && [0, 90, 180, 280, 350, 400, 480].some((m) => Math.abs(ms - in0 - m) < 9)) { const d = await grab(); frames.push([String(ms - in0), d]); keep(`${label}-${String(ms - in0).padStart(4, '0')}`, d); } if (x.line) { line0 = ms; const d = await grab(); frames.push([`line ${ms - in0}`, d]); keep(`${label}-line`, d); break; } if (in0 === null && ms % 600 < 17 && ms > 100 && (await ev('__tp.game.snap.stack.priority')) === 0) await button('Next step'); }
    say(`BLOW ${label}: the blow's moment ${in0} ms after the press; the overview's names there ${back === null ? 'never' : back - in0} ms after that; cards last moved ${settledAt === null ? '-' : settledAt - in0} ms after it; the first line ${line0 === null ? 'NOT REACHED' : line0 - in0} ms after it`); say('  then', JSON.stringify(over(await see())), await ev('__tp.where()'));
    await ev(`__clock.to(${at + 400},__others)`); const d = await grab(); frames.push(['+400', d]); keep(`${label}-line-400`, d); await ev(`__clock.to(${at + 5000},__others)`); keep(`${label}-after`, await grab()); await ev('__clock.go()'); await words('after it'); grids.push([`real-${real}-${label}-steps`, frames]);
  };
  const deal = async () => (await button('Deal')) || (await button('Confirm')) || (await button('Done'));
  if (want('wide7d')) for (const [label, seat] of [['divide-at-wide', 1], ['divide-elsewhere', 2], ['divide-overview', 0]]) {
    await declare(1); if (!(await asked1()) || !(await anaBlocks(BLOCKS))) continue; await betoNone(); await sleep(1300);
    const reach = `__tp.asked(0)||__tp.game.question?.kind==='divide'`;
    await ev('window.__still=false'); for (let i = 0; i < 20 && !(await ev(`!__tp.game.snap.pending&&__tp.game.snap.stack.priority===0`)) && !(await ev(reach)); i++) { await ev('__others()'); await sleep(250); } say('  wide after everybody answered', (await see()).wide); await sleep(600); if (seat) { await tapAt(await empty(seat), `side ${seat} with the blocks in`); await sleep(900); say('  wide', (await see()).wide); keep(`wide7-${label}-before`, await grab()); }
    await glide(`wide7-${label}-asked`, () => button('Next step').then(() => {}), { until: reach }); await sizes('dividing'); await bar('dividing'); keep(`wide7-${label}-dividing`, await grab());
    if (seat === 2) { await tapAt(await empty(2), 'Beto while it is divided at Ana'); await sleep(900); say('  wide', (await see()).wide); await tapAt(await empty(1), 'Ana while it is divided'); await sleep(900); say('  wide', (await see()).wide); await sizes('dividing, Ana wide'); keep('wide7-dividing-ana-wide', await grab()); }
    await blow(`wide7-${label}-blow`, deal);
  }
  if (want('wide7n')) for (const [label, seat] of [['from-wide', 1], ['from-overview', 0]]) {
    await declare(1, ['Centaur Courser', 'Hill Giant'], ['Serra Angel']); if (!(await asked1())) continue; if (!(await anaBlocks([['Boggart Brute', 'Hill Giant']]))) continue; await betoNone(); await sleep(1300); await ev('window.__still=false'); for (let i = 0; i < 20 && !(await ev(`!__tp.game.snap.pending&&__tp.game.snap.stack.priority===0`)); i++) { await ev('__others()'); await sleep(250); } await sleep(600);
    if (seat) { await tapAt(await empty(seat), 'Ana with the blocks in'); await sleep(900); } say('  wide', (await see()).wide); await blow(`wide7-nodivide-${label}`, () => button('Next step'));
  }
  if (want('wide9')) for (const m of ['wa', 'wal', 'wall']) {
    await start(m); await sleep(500); await send1(ALL, 1); await send1(['Soldier', 'Soldier'].slice(0, 1), 2); const x0 = await empty(3); if (x0) await tapAt(x0, 'Caro'); await sleep(900); const x = await sizes(`${m}, Caro wide`); say('  NAMES', JSON.stringify(x.names)); keep(`wide9-${m}-caro`, await grab());
    const b = width >= 700 ? 100 : 62; keep(`wide9-${m}-names`, (await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: (x.names[0]?.at[1] ?? 100) - 8, width, height: width >= 700 ? 54 : 38, scale: 4 } })).data);
    await tapAt(await name(1), 'the long name'); await sleep(900); const y = await see(); say('  NAMES, that one wide', JSON.stringify(y.names)); keep(`wide9-${m}-ana`, await grab()); await bar('there');
  }
  /** Three at three players with a round trip between question and answer: does the lane close in between? */
  if (want('ways')) {
    const WAY = `(()=>{const l=__look(),c=[...document.querySelectorAll('[data-testid^="stage-card-"]')].filter((e)=>{let v=1;for(let x=e;x&&x!==document.body;x=x.parentElement)v*=+getComputedStyle(x).opacity;return v>.05&&__tp.view.cards[e.dataset.testid.slice(11).split('@')[0]]?.controller===__tp.game.t.activeSeat}).map((e)=>{const r=e.getBoundingClientRect();return[Math.round(r.x),Math.round(r.y)].join()});return{open:l.open,upper:l.upper,line:l.line,n:c.length,at:c.join(' '),q:__tp.game.snap.pending?.text??null,atk:__tp.game.snap.overlay.combat?.attackers.length??0}})()`;
    const run = async (label, act, again) => { await ev('__clock.stop()'); const t = await ev('__clock.now()'), frames = [['before', await grab()]], rows = [['before', await ev(WAY)]]; await act(); let at = t, closed = 0; while (at < t + 2600) { at = await ev(`__clock.to(${at}+1000/60)`); const ms = Math.round(at - t); if (again) await again(ms); const x = await ev(WAY); if (!x.open) closed++; rows.push([ms, x]); if (ms % 200 < 17) { const d = await grab(); frames.push([String(ms), d]); keep(`${label}-${String(ms).padStart(4, '0')}`, d); } } await ev('__clock.go()');
      let was = ''; say(`WAYS ${label}: frames counted closed ${closed} of ${rows.length - 1}`); for (const [ms, x] of rows) { const s = JSON.stringify({ open: x.open, upper: Math.round(x.upper), line: Math.round(x.line), n: x.n, q: x.q, atk: x.atk }); if (s !== was) console.log(`    ${String(ms).padStart(7)}: ${s} at ${x.at}`); was = s; } fs.writeFileSync(path.join(out, `real-${real}-${label}.json`), JSON.stringify(rows)); grids.push([`real-${real}-${label}-steps`, frames]); };
    await start('wa'); await sleep(500); await send1(['Centaur Courser', 'Giant Spider'], 1); await send1(['Serra Angel'], 2); await send1(['Hill Giant'], 3); await ev('window.__lag=250'); await run('ways-his', () => button('Attack with')); await words('declared'); await ev('window.__lag=0');
    await start('w'); await sleep(900); const L = JSON.stringify([['Wind Drake', 0], ['Hill Giant', 2], ['Craw Wurm', 3]]); let next = 250; await run('ways-watch', () => ev(`void __tp.game.anaNext(${L})`), async (ms) => { if (ms >= next && (await ev('__tp.asked(1)'))) { next += 250; await ev(`void __tp.game.anaNext(${L})`); } }); await words('Ana has declared');
  }
  // ── The recheck of a80c6e57: totals beside their group, names, cards that fade where they stand ──
  /** Every frame for 420 ms from a press: each word's left edge and how much it shows; his cards in the lane, grouped by whom they were sent at; what his rows show of them. */
  const GROUPS = `(()=>{const n=(x)=>Math.round(x*10)/10,O=(e)=>{let v=1;for(let x=e;x&&x!==document.body;x=x.parentElement)v*=+getComputedStyle(x).opacity;return Math.round(v*100)/100},ink=(e)=>{const r=document.createRange();r.selectNodeContents(e);return n(r.getBoundingClientRect().left)};
    const totals=[...document.querySelectorAll('[data-testid^="lane-total-"],[data-testid^="lane-all-"]')].map((e)=>{const all=[...e.querySelectorAll('[dir="auto"]')].find((x)=>/^\\+/.test(x.innerText)),b=e.getBoundingClientRect();return{k:e.dataset.testid.replace(/^lane-(total|all)-/,''),t:e.innerText.replace(/\\s+/g,' ').trim(),x:ink(e),box:n(b.x),y:n(b.y),plus:all?ink(all):null,o:O(e)}});
    const cards=[...document.querySelectorAll('[data-testid^="stage-card-"]')].map((e)=>{const i=e.dataset.testid.slice(11).split('@')[0],c=__tp.view.cards[i];if(c?.controller!==0)return null;const b=(e.querySelector('img')??e).getBoundingClientRect();return{i:e.dataset.testid.slice(11),who:__tp.view.defs[c.defId]?.name,x:n(b.x),y:n(b.y),w:n(b.width),o:O(e)}}).filter(Boolean);
    const line=__look().line,rows=Object.fromEntries(cards.map((c)=>{const r=__tp.elementOf(c.i.split('@')[0]);if(!r||r.closest('[data-testid="combat-lane"]'))return[c.i,'none'];const b=r.getBoundingClientRect();return[c.i,b.y>line?O(r):'none']}));
    return{totals,cards,rows,line}})()`;
  const SENT = { p1: ['Colossal Dreadmaw', 'Hill Giant', 'Centaur Courser'], p2: ['Serra Angel', 'Giant Spider'], p3: ['Boggart Brute'] };
  const walk = async (label, act, until, shots = [0, 30, 60, 90, 180, 280]) => {
    await ev('__clock.stop()'); const rows = [['before', await ev(GROUPS)]], frames = [['before', await grab()]]; let t = await ev('__clock.now()'); const t0 = t; await act();
    if (until) { while (t < t0 + 9000 && !(await ev(until))) { const was = await ev(GROUPS); t = await ev(`__clock.to(${t}+1000/60,__others)`); rows[0] = ['before', was]; } } else t = await ev(`__clock.to(${t}+1)`);
    for (let k = 0; k <= 26; k++) { const ms = Math.round((k * 1000) / 60); if (k) await ev(`__clock.to(${t}+${(k * 1000) / 60})`); rows.push([ms, await ev(GROUPS)]); if (shots.some((m) => Math.abs(m - ms) < 9)) { const d = await grab(); frames.push([String(ms), d]); keep(`${label}-${String(ms).padStart(4, '0')}`, d); } }
    await ev(`__clock.to(${t + 1600})`); rows.push(['settled', await ev(GROUPS)]); const d = await grab(); frames.push(['settled', d]); keep(`${label}-settled`, d); await ev('__clock.go()'); await sleep(300);
    say(`WALK ${label}`); const keys = [...new Set(rows.flatMap((r) => r[1].totals.map((q) => q.k)))], seen = (r) => typeof r[0] === 'string' || shots.some((m) => Math.abs(m - r[0]) < 9);
    const group = (x, k) => { const l = x.cards.filter((c) => SENT[k]?.includes(c.who)); return l.length ? { x: Math.min(...l.map((c) => c.x)), mid: (Math.min(...l.map((c) => c.x)) + Math.max(...l.map((c) => c.x + c.w))) / 2, o: Math.max(...l.map((c) => c.o)) } : null; };
    for (const k of keys) {
      console.log(`    ${k}: ` + rows.filter(seen).map(([ms, x]) => { const q = x.totals.find((y) => y.k === k), g = group(x, k); return `${ms}: ${q ? `"${q.t}" ${q.x}${q.plus !== null ? ` (+All ${q.plus})` : ''} o${q.o}` : '-'} | group ${g ? `${g.x} o${g.o}` : '-'}`; }).join('\n        '));
      let hop = [0]; for (let i = 1; i < rows.length - 1; i++) { const a = rows[i - 1][1].totals.find((y) => y.k === k), b = rows[i][1].totals.find((y) => y.k === k); if (a && b && Math.min(a.o, b.o) > 0.03 && Math.abs(a.x - b.x) > Math.abs(hop[0])) hop = [Math.round((b.x - a.x) * 10) / 10, rows[i - 1][0], rows[i][0], `shown ${a.o} -> ${b.o}`, `"${a.t}" -> "${b.t}"`]; }
      let ghop = [0]; for (let i = 1; i < rows.length - 1; i++) { const a = group(rows[i - 1][1], k), b = group(rows[i][1], k); if (a && b && Math.min(a.o, b.o) > 0.03 && Math.abs(a.x - b.x) > Math.abs(ghop[0])) ghop = [Math.round((b.x - a.x) * 10) / 10, rows[i - 1][0], rows[i][0]]; }
      console.log(`        largest step in one frame: the words ${hop.join(' ')}; the group ${ghop.join(' ')}`);
    }
    for (const n of Object.values(SENT).flat()) console.log(`    ${n}: ` + rows.filter(seen).map(([ms, x]) => { const c = x.cards.filter((q) => q.who === n); return `${ms}: ${c.map((q) => `${q.x},${q.y} w${q.w} o${q.o} row ${x.rows[q.i]}`).join(' & ') || 'none'}`; }).join(' | '));
    fs.writeFileSync(path.join(out, `real-${real}-${label}.json`), JSON.stringify(rows)); grids.push([`real-${real}-${label}-steps`, frames]);
  };
  const threeWays = async (m = 'wa', at = SENT) => { await start(m); await sleep(500); for (const [k, l] of Object.entries(at)) await send1(l, Number(k[1])); };
  if (want('re1')) {
    await threeWays(); keep('re-start', await grab()); await walk('re-all-to-ana', async () => tapAt(await empty(1), 'Ana')); await walk('re-ana-to-beto', async () => tapAt(await name(2), "Beto's name")); await walk('re-beto-to-caro', async () => tapAt(await name(3), "Caro's name")); await walk('re-caro-to-all', async () => tapAt(await name('all'), 'All'));
    await tapAt(await empty(1), 'Ana'); await sleep(900); await walk('re-ana-to-all', async () => tapAt(await name('all'), 'All'));
  }
  if (want('re2')) for (const seat of [1, 2]) { await declare(seat, SENT.p1, SENT.p2); if (!(await asked1()) || !(await anaBlocks([['Craw Wurm', 'Colossal Dreadmaw'], ['Boggart Brute', 'Hill Giant']]))) continue; await walk(`re-blocks-wide-${seat}`, betoNone, '!__tp.asked(2)'); }
  if (want('re3')) for (const m of ['wa', 'wal', 'wall']) for (const [kind, at] of [['tens', { p1: ['Colossal Dreadmaw', 'Serra Angel'], p2: ['Boggart Brute', 'Centaur Courser', 'Hill Giant', 'Giant Spider'], p3: ['Grizzly Bears', 'Wind Drake', 'Vampire Nighthawk', 'Alaborn Grenadier', 'Youthful Knight'] }], ['all13', { p1: ALL }]]) {
    if (m === 'wa' && kind === 'all13') continue; await threeWays(m, at);
    for (const on of [3, 1]) { await tapAt((await name(on)) ?? (await empty(on)), `side ${on}`); await sleep(900); const x = await see(), label = `re-names-${m}-${kind}-${on === 1 ? 'ana' : 'caro'}`;
      say(`  NAMES ${m} ${kind}, wide ${x.wide}:`, JSON.stringify(await ev(`[...document.querySelectorAll('[data-testid^="lane-name-"]')].map((e)=>{const n=(v)=>Math.round(v*10)/10,b=e.getBoundingClientRect();return{k:e.dataset.testid.slice(10),box:[n(b.x),n(b.width)],parts:[...e.querySelectorAll('[dir="auto"]')].map((q)=>{const w=q.getBoundingClientRect().width,full=q.scrollWidth,c=document.createElement('canvas').getContext('2d'),s=getComputedStyle(q);c.font=s.fontWeight+' '+s.fontSize+' '+s.fontFamily;let k=q.innerText.length;if(full>q.clientWidth+1){while(k>0&&c.measureText(q.innerText.slice(0,k)+'\u2026').width>w)k--}return{t:q.innerText,font:parseFloat(s.fontSize),w:n(w),full,letters:full>q.clientWidth+1?k+' of '+q.innerText.length:'whole'}})}})`)));
      keep(label, await grab()); keep(`${label}-crop`, (await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: (x.names[0]?.at[1] ?? 100) - 8, width, height: 38, scale: 4 } })).data); }
  }
}
