/** PREVIEW ONLY. Damage divided over a pile of identical blockers (8d7d37dd): `--only lane --scenes pile`; PILE=z2,z3,z2x,z8,z14 the scenes, PILE_FILM=z3 those whose opening out is filmed every 50 ms, STORY_TAG names the pictures. */
import fs from 'node:fs'; import path from 'node:path';
const PAGE = `(()=>{const n=(x)=>Math.round(x*10)/10,R=(e)=>{const r=e.getBoundingClientRect();return[n(r.x),n(r.y),n(r.width),n(r.height)]},O=(e)=>{let v=1;for(let x=e;x&&x!==document.body;x=x.parentElement)v*=+getComputedStyle(x).opacity;return Math.round(v*100)/100},T=(e)=>(e?.innerText??'').replace(/\\s+/g,' ').trim(),q=(s)=>[...document.querySelectorAll(s)].filter((e)=>e.getBoundingClientRect().width);
window.__pile=()=>{const lane=document.querySelector('[data-testid="combat-lane"]'),name=(i)=>__tp.view.defs[__tp.view.cards[i]?.defId]?.name??i;
 const cards=q('[data-testid^="stage-card-"]').map((e)=>{const k=e.dataset.testid.slice(11),i=k.split('@')[0];return{k,who:name(i),by:__tp.view.cards[i]?.controller,at:R(e.querySelector('img')??e),o:O(e),t:T(e)}}).filter((c)=>/^(Zombie|Craw Wurm|Hill Giant)$/.test(c.who)&&(c.by===1||c.who==='Craw Wurm'));
 const parts=q('[data-testid^="lane-part-"]').map((e)=>{const a=e.querySelector('[data-testid^="lane-amount-"]'),r=e.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return{k:+e.dataset.testid.split('-').at(-1),who:e.getAttribute('aria-label'),n:T(a),at:R(e),skull:!!e.querySelector('[data-testid^="lane-dies-"]'),o:O(e),free:e.contains(h),off:r.x<0||r.right>innerWidth,cut:!!a&&(a.scrollWidth>a.clientWidth+1||a.scrollHeight>a.clientHeight+2)}});
 const over=[];parts.forEach((a,i)=>parts.slice(i+1).forEach((b)=>{const w=Math.min(a.at[0]+a.at[2],b.at[0]+b.at[2])-Math.max(a.at[0],b.at[0]),h=Math.min(a.at[1]+a.at[3],b.at[1]+b.at[3])-Math.max(a.at[1],b.at[1]);if(w>.5&&h>.5)over.push(a.k+' on '+b.k+' '+n(w)+'x'+n(h))}));
 const list=q('[aria-label]').map((e)=>e.getAttribute('aria-label')).filter((t)=>/^(Zombie|Hill Giant|Ana).*: \\d+$/.test(t));
 const pills=q('[data-testid="combat-lane"] [dir]').filter((e)=>/^×\\d+$/.test(T(e))&&!e.querySelector('[dir]')).map((e)=>({t:T(e),at:R(e.parentElement)})),words=q('[data-testid^="lane-total-"],[data-testid^="lane-all-"]').map((e)=>({t:T(e),at:R(e)}));
 const left=__tp.find(1,'Zombie'),fell=q('[data-testid^="lane-fell-"]').map((e)=>e.dataset.testid.slice(10)+' o'+O(e)),dmg=__tp.game.snap.overlay.damage??{};
 return{pills,words,left:left.map((i)=>i+(dmg[i]?' hurt '+dmg[i]:'')),fell,blow:!!document.querySelector('[data-testid="blow-lines"]'),where:__tp.where(),cards,parts,over,ask:T(q('[data-testid="damage-ask"]')[0]),buttons:q('[data-testid="damage-buttons"] [role="button"]').map((e)=>T(e)+(e.getAttribute('aria-disabled')==='true'?' (off)':'')),sheet:!!q('[data-testid="prompt-minimise"]').length,list,lethal:q('[dir]').filter((e)=>!e.querySelector('[dir]')&&/lethal/i.test(T(e))).map((e)=>({t:T(e),y:n(e.getBoundingClientRect().y),cut:e.scrollWidth>e.clientWidth+1}))}}})()`;
export async function pile({ size, ev, send, say, sleep, start, click, out, taken, grids, button }) {
  const tag = process.env.STORY_TAG ?? 'x', J = JSON.stringify, films = (process.env.PILE_FILM ?? '').split(','), deals = (process.env.PILE_DEAL ?? '').split(','), crops = (process.env.PILE_CROP ?? '').split(','), only1 = !!process.env.PILE_ASKED;
  /** Close on the total and the pile's count, four times as large. */
  const crop = async (m, what) => { const x = await ev('__pile()'), P = [...x.words, ...x.pills.filter((c) => c.at[1] > (x.words[0]?.at[1] ?? 0))].map((w) => w.at); if (!P.length) return say('  nothing to crop'); const l = Math.min(...P.map((a) => a[0])) - 24, t = Math.min(...P.map((a) => a[1])) - 14; save(m, what, (await send('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, l), y: t, width: 130, height: 90, scale: 4 } })).data); say(`  ${m} ${size} the words ${J(x.words)} the counts ${J(x.pills)}`); };
  const grab = async () => (await send('Page.captureScreenshot', { format: 'png' })).data;
  const save = (m, what, d) => { const f = path.join(out, `show-${tag}-${m}-${size}-${what}.png`); fs.writeFileSync(f, Buffer.from(d, 'base64')); taken.push(f); };
  const asked = `__tp.asked(0)&&__tp.game.question?.kind==='divide'`;
  const look = async (m, what) => { save(m, what, await grab()); const x = await ev('__pile()'); say(`  ${m} ${size} ${what}: ${x.sheet ? 'THE LIST' : 'the lane'}; ${J(x.buttons)} "${x.ask}"`); console.log('      CARDS ' + J(x.cards)); console.log('      PARTS ' + J(x.parts) + ' OVER ' + J(x.over)); if (x.sheet || x.list.length) console.log('      LIST ' + J(x.list) + ' LETHAL ' + J(x.lethal)); return x; };
  for (const m of (process.env.PILE ?? 'z2').split(',')) {
    await start(m); await ev(PAGE); await sleep(1200); say(`PILE ${m} ${size}:`, await ev('__tp.where()')); await look(m, 'a-before'); if (crops.includes(m)) await crop(m, 'a-before-close');
    if (films.includes(m)) {
      await ev('__clock.stop()'); const t = await ev('__clock.now()'); await button('Next step'); await ev('window.__still=false'); let at = t, zero = null, was = ''; const frames = [['before', await grab()]], rows = [];
      while (at - t < 9000) {
        at = await ev(`__clock.to(${at}+50,__others)`); const x = await ev('__pile()'); if (zero === null && x.cards.filter((c) => c.who === 'Zombie').length > 1 && x.parts.length) { zero = at; say(`   first drawn apart ${Math.round(at - t)} ms after the press`); }
        rows.push({ ms: Math.round(at - t), from: zero === null ? null : Math.round(at - zero), ...x });
        const k = J([x.cards, x.parts, x.sheet]); if (k !== was) console.log(`      ${Math.round(at - t)}${zero === null ? '' : ' +' + Math.round(at - zero)}: ${x.cards.map((c) => `${c.who} ${c.at} o${c.o}`).join(' | ')} || ${x.parts.map((p) => `${p.n}${p.skull ? ' skull' : ''} ${p.at} o${p.o}`).join(' | ')}`); was = k;
        if (zero !== null) { const d = await grab(); frames.push([String(Math.round(at - zero)), d]); if (at - zero >= 1200) break; }
      }
      if (zero === null) say('   NOT REACHED', await ev('__tp.where()')); else grids.push([`show-${tag}-${m}-${size}-opens-every-50`, frames]);
      fs.writeFileSync(path.join(out, `show-${tag}-${m}-${size}-opens.json`), J(rows)); await ev('window.__still=true'); await ev('__clock.go()');
    } else {
      await button('Next step'); for (let i = 0; i < 24 && !(await ev(asked)); i++) { await ev('window.__still=false,__others(),window.__still=true'); await sleep(300); }
    }
    if (!(await ev(asked))) { say('  NOT REACHED', await ev('__tp.where()')); save(m, 'not-reached', await grab()); continue; }
    await sleep(1800); const x = await look(m, 'b-asked');
    if (x.sheet) {
      // (What stands below the fold of the list.)
      const down = await ev(`(()=>{const r=[...document.querySelectorAll('[aria-label]')].filter((e)=>/^Zombie.*: \\d+$/.test(e.getAttribute('aria-label'))).at(-1);if(!r)return null;const y=r.getBoundingClientRect().y;r.scrollIntoView({block:'center'});return Math.round(y-r.getBoundingClientRect().y)})()`);
      say('  the list scrolled by', down); if (down) { await sleep(500); await look(m, 'c-list-scrolled'); }
      continue;
    }
    if (only1) continue;
    // Two taps on the last of them, one on the first: real clicks, each answered before the next.
    for (const k of [x.parts.length - 1, x.parts.length - 1, 0]) { const r = await ev(`(()=>{const e=document.querySelector('[data-testid^="lane-part-"][data-testid$="-${k}"]');if(!e)return null;const b=e.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2}})()`); if (!r) { say('  no part', k); continue; } await click(r.x, r.y); await sleep(450); say(`  tapped ${k}:`, J((await ev('__pile()')).parts.map((p) => p.n + (p.skull ? ' skull' : '')))); }
    await sleep(400); await look(m, 'c-given');
    if (deals.includes(m)) {
      // "Deal damage" pressed on a stopped clock; the others pass as they would.
      await ev('__clock.stop()'); const t = await ev('__clock.now()'), frames = [['before', await grab()]], rows = []; let was = '';
      say('  pressed Deal damage:', await button('Deal damage')); await ev('window.__still=false');
      const row = (ms, x) => { rows.push({ ms, ...x }); const k = J([x.cards, x.left, x.fell, x.blow, x.where]); if (k !== was) console.log(`      ${ms}: ${x.where} | left ${J(x.left)} fell ${J(x.fell)} blow ${x.blow} | ${x.cards.filter((c) => c.at[1] > 170).map((c) => `${c.k} ${c.who} ${c.at} o${c.o} ${c.t}`).join(' | ')}`); was = k; };
      for (let ms = 0; ms <= 1500; ms += 50) { if (ms) await ev(`__clock.to(${t + ms},__others)`); row(ms, await ev('__pile()')); const d = await grab(); frames.push([String(ms), d]); if (ms % 250 === 0) save(m, `d-deal-${String(ms).padStart(4, '0')}`, d); }
      grids.push([`show-${tag}-${m}-${size}-deal-every-50`, frames]);
      await ev(`__clock.to(${t + 5000},__others)`); row(5000, await ev('__pile()')); await ev('__clock.go()'); await sleep(600); await look(m, 'e-after'); say('  after it:', J((await ev('__pile()')).left), await ev('__tp.where()'));
      fs.writeFileSync(path.join(out, `show-${tag}-${m}-${size}-deal.json`), J(rows));
    }
  }
}
