/** PREVIEW ONLY. The combat's new sentences, one still each, with the box and the lines of the text and what it lies on (`--only lane --scenes sy-stop,sy-list,sy-note,sy-block,sy-attack`). */
import fs from 'node:fs'; import path from 'node:path';
export async function sayings(k) {
  const { want: asks, size, width, height, ev, send, say, sleep, start, click, out, taken, mouse } = k, want = (x) => asks('sy-' + x);
  const lang = size.split('@')[1] ?? 'en', words = JSON.parse(fs.readFileSync(`locales/${lang}.json`, 'utf8')).table;
  const t = (key) => key.split('.').reduce((o, x) => o?.[x], words) ?? key;
  const still = async (name) => { const f = path.join(out, `${size}-${name}.png`); fs.writeFileSync(f, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); taken.push(f); };
  /** Where a sentence is: its box, its lines, what holds it, and everything of the lane and the boards that box lies on. */
  const FIND = (s) => `(()=>{const s=${JSON.stringify(s)},n=(x)=>Math.round(x*10)/10,A=(r)=>[r.x,r.y,r.width,r.height].map(n),T=(e)=>(e.innerText??'').replace(/\\s+/g,' ').trim(),O=(e)=>{let v=1;for(let x=e;x&&x!==document.body;x=x.parentElement)v*=+getComputedStyle(x).opacity;return v},seen=(e)=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&O(e)>.3};
    const all=[...document.querySelectorAll('*')].filter((e)=>T(e).includes(s)&&seen(e)&&!['HTML','BODY','SCRIPT'].includes(e.tagName)),leaf=all.filter((e)=>![...e.children].some((c)=>T(c).includes(s)));
    const q=(x)=>[...document.querySelectorAll(x)].filter(seen),name=(i)=>__tp.view.defs[__tp.view.cards[i.split('@')[0]]?.defId]?.name??i;
    const things=[...q('[data-testid="step-track"]').map((e)=>['track',e]),...q('[data-testid^="lane-total-"],[data-testid^="lane-all-"]').map((e)=>['total '+T(e),e]),...q('[data-testid="split-locked"]').map((e)=>['lock',e]),...q('[data-testid="turn-label"]').map((e)=>['turn label',e]),...q('[data-testid="whole-table"]').map((e)=>['whole table',e]),...q('[data-testid^="lane-name-"]').map((e)=>['name '+T(e),e]),...q('[data-testid^="stage-card-"]').map((e)=>['lane card '+name(e.dataset.testid.slice(11)),e.querySelector('img')??e]),...q('[data-testid="bottom-bar"]').map((e)=>['bottom bar',e]),...__tp.view.players.flatMap((p)=>p.zones.battlefield).map((i)=>['board card '+name(i)+' of '+__tp.view.cards[i].controller,__tp.elementOf(i)]).filter((x)=>x[1]&&seen(x[1])),...__tp.view.players[0].zones.hand.map((i)=>['hand card '+name(i),__tp.elementOf(i)]).filter((x)=>x[1]&&seen(x[1]))];
    return leaf.map((e)=>{let h=e;for(let x=e;x&&x!==document.body;x=x.parentElement){h=x;const c=getComputedStyle(x),bg=(c.backgroundColor.match(/[\\d.]+/g)??[]).map(Number);if((bg[3]??1)>.4&&bg.length)break}
      const R=document.createRange();R.selectNodeContents(e);const lines=[...new Set([...R.getClientRects()].filter((r)=>r.width>1).map((r)=>Math.round(r.y)))].length,r=e.getBoundingClientRect(),b=h.getBoundingClientRect(),c=getComputedStyle(e);
      const on=things.map(([w,x])=>{const a=x.getBoundingClientRect(),W=Math.min(a.right,b.right)-Math.max(a.x,b.x),H=Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y);return W>.5&&H>.5&&!h.contains(x)&&!x.contains(h)?w+' '+n(W)+'x'+n(H)+' of '+n(a.width)+'x'+n(a.height):null}).filter(Boolean);
      return{text:T(e),box:A(r),lines,font:c.fontSize,wide:n(Math.max(...[...R.getClientRects()].map((r)=>r.width))),cut:e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+2,room:[e.scrollWidth,e.clientWidth,e.scrollHeight,e.clientHeight],offScreen:r.x<0||r.right>innerWidth,holder:A(b),on}})})()`;
  const BAR = `(()=>{const n=(x)=>Math.round(x*10)/10,B=(s)=>{const e=document.querySelector('[data-testid="'+s+'"]');if(!e)return null;const r=e.getBoundingClientRect();return[r.x,r.y,r.width,r.height].map(n)};return{bottomBar:B('bottom-bar'),laneSays:B('lane-says'),eventLine:B('event-line'),pick:B('combat-pick'),mine:B('pane-mine'),theirs:B('pane-theirs'),track:B('step-track'),hairline:B('lane-hairline'),says:(document.querySelector('[data-testid="lane-says"],[data-testid="event-line"],[data-testid="combat-pick"]')?.innerText??'').replace(/\\n+/g,' / ')}})()`;
  const look = async (name, ...keys) => { await still(name); say(`SAYS ${size} ${name}:`, await ev('__tp.where()')); console.log('    layout', JSON.stringify(await ev(BAR))); for (const key of keys) { const r = await ev(FIND(t(key))); console.log(`    ${key}: ${r.length ? '' : `NOT ON SCREEN ("${t(key)}")`}`); for (const x of r) console.log('      ' + JSON.stringify(x)); } };
  const at = (sel, first) => ev(`(()=>{const w=${JSON.stringify(sel)},s=/^\\[/.test(w),T=(e)=>(e.innerText??'').replace(/\\s+/g,' ').trim();const e=[...document.querySelectorAll(s?w:'[role="button"]')].filter((e)=>e.getBoundingClientRect().width&&(s||T(e).startsWith(w)||(e.getAttribute('aria-label')??'').startsWith(w))).at(${first ? 0 : -1});if(!e)return null;e.scrollIntoView?.({block:'nearest'});const b=e.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2,h=document.elementFromPoint(x,y);return{x,y,t:T(e)||e.getAttribute('aria-label'),free:e.contains(h)}})()`);
  const hit = async (sel, first) => { const r = await at(sel, first); if (!r) { say(`  NOT THERE: ${sel}`); return false; } say(`  tap "${r.t}"${r.free ? '' : ' COVERED'}`); await click(r.x, r.y); await sleep(800); return true; };
  const card = async (zone, name) => { const i = await ev(`__tp.game.t.players[0].zones.${zone}.find((i)=>__tp.game.t.defs[__tp.game.t.cards[i].defId].name===${JSON.stringify(name)})`), r = await ev(`__tp.rectOf(${JSON.stringify(i)})`); say(`  card ${name}: ${r ? `${Math.round(r.x)},${Math.round(r.y)}${r.free ? '' : ' COVERED'}` : 'NOT DRAWN'}`); if (r?.free) await click(r.x, r.y); else say('    by hand:', await ev(`__tp.tapDirect(${JSON.stringify(i)})`)); await sleep(900); return r; };
  const list = async () => { await hit(t('bar.more'), true); await hit(t('list.show')); for (let i = 0; i < 3 && (await ev(`!!document.querySelector('[aria-modal="true"]')`)); i++) await hit(t('common.close')); await sleep(900); };

  // 0. That stop's three sentences: the strip's two lines and the pass button's.
  if (want('words')) { await start('r'); await sleep(1200); await look('stop-words', 'stage.lastBefore', 'stage.passToBlock', 'nextSub.yourBlocks'); }
  // 1. The stop after her attack: with creatures that can block, and with all of them tapped; in the lane, and in the list (the event line's own sentence).
  for (const [m, name] of [['r', 'can-block'], ['rn', 'none-block']]) {
    if (!want('stop') && !want('list')) break;
    await start(m); await sleep(900);
    if (want('stop')) await look(`stop-${name}-lane`, m === 'rn' ? 'stage.noneBlock' : 'stage.passToBlock', m === 'rn' ? 'passingOn.stop.noBlockers' : 'passingOn.stop.attackersAtYouShort');
    if (want('list')) { await list(); await look(`stop-${name}-list`, m === 'rn' ? 'passingOn.stop.noBlockers' : 'passingOn.stop.attackersAtYouShort', 'stage.noneBlock'); }
  }
  // 2. His stop in the blockers step: a creature of his dragged at the lane.
  if (want('note')) {
    await start('rb'); await sleep(900); await look('note-before', 'stage.blocksNoteNow');
    const i = await ev(`__tp.find(0,'Grizzly Bears')[0]`), r = await ev(`__tp.rectOf('${i}')`); say('  drag Grizzly Bears from', JSON.stringify(r && [r.x, r.y, r.free]));
    await mouse('mouseMoved', r.x, r.y); await sleep(60); await mouse('mousePressed', r.x, r.y, true); await sleep(40);
    for (let s = 1; s <= 12; s++) { await mouse('mouseMoved', r.x + s * 3, r.y - s * 14, true); await sleep(25); }
    await mouse('mouseReleased', r.x + 36, r.y - 168); await sleep(400); await look('note', 'stage.blocksNoteNow', 'stage.blocksNext');
  }
  // 3 and 4. A declaration is asked: a card of the hand tried (its grey button, then its own sheet), a land tapped.
  for (const [m, key, what] of [['b', 'why.blocksFirst', 'block'], ['a', 'why.attackersFirst', 'attack']]) {
    if (!want(what)) continue;
    await start(m); await sleep(900); await look(`${what}-before`, key);
    for (let n = 0; n < 3 && !(await ev(`!!document.querySelector('[data-testid="hand-card-buttons"]')`)); n++) await card('hand', 'Giant Growth');
    await look(`${what}-lifted`, key);
    if (await hit('[data-testid="hand-card-buttons"] [role="button"]', true)) await look(`${what}-refused`, key);
    if (await hit(t('hand.more'))) { await sleep(400); await look(`${what}-card-open`, key); }
    await start(m); await sleep(900); await card('battlefield', 'Forest'); await look(`${what}-land`, key);
  }
}
