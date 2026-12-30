/**
 * PREVIEW ONLY. The damage arrows, the plate and the corners (docs/design/combat/ARROWS_CONTRACT.md), measured on every frame
 * of the page's stopped clock from the damage to the closed lane, with a picture every 50 ms.
 * `--only lane --scenes arrows`; ARROWS=ar1,ar2,ar3,srb,nw,ar1c,menu; STORY_TAG names the pictures. arrowsTable.mjs reads the measures.
 */
import fs from 'node:fs'; import path from 'node:path';
/** In the page: what every arrow, card, life, plan and frame is now. */
export const ARROWS = `(()=>{const n=(x)=>Math.round(x*10)/10,n3=(x)=>Math.round(x*1000)/1000,R=(e)=>{const r=e.getBoundingClientRect();return[n(r.x),n(r.y),n(r.width),n(r.height)]},o1=(e)=>+getComputedStyle(e).opacity,O=(e)=>{let v=1;for(let x=e;x&&x!==document.body;x=x.parentElement)v*=o1(x);return n3(v)},q=(s,r=document)=>[...r.querySelectorAll(s)],id=(s)=>document.querySelector('[data-testid="'+s+'"]'),T=(e)=>(e?.innerText??'').replace(/\\s+/g,' ').trim();
const nm=(i)=>{const k=i.split('@')[0],c=__tp.view.cards[k]??__tp.game.t.cards[k];return c?(__tp.view.defs[c.defId]??__tp.game.t.defs[c.defId])?.name??k:k},own=(i)=>(__tp.view.cards[i.split('@')[0]]??__tp.game.t.cards[i.split('@')[0]])?.controller;
const M=(e)=>new DOMMatrix(getComputedStyle(e).transform);
window.__arrows=()=>{const out={layers:Object.fromEntries(['under','middle','over'].map((k)=>[k,id('blow-'+k)?n3(o1(id('blow-'+k))):null]))};
 const shafts=q('[data-testid="blow-shaft"]').map((e)=>{const s=getComputedStyle(e),m=M(e),k=parseFloat(s.height)/1.5;return{l:parseFloat(s.left),t:parseFloat(s.top)+parseFloat(s.height)/2,w:parseFloat(s.width),k,o:n3(+s.opacity),a:Math.atan2(m.b,m.a),long:n3(Math.hypot(m.a,m.b)),colour:s.backgroundColor,z:e.parentElement.dataset.testid.slice(5)}}).filter((s)=>s.w>4);
 out.arrows=q('[data-testid="blow-head"]').map((e,i)=>{const s=getComputedStyle(e),k=parseFloat(s.width)/9,l=parseFloat(s.left),t=parseFloat(s.top)+3.5*k,m=M(e),b=shafts.find((x)=>Math.abs(x.l-l)<.2&&Math.abs(x.t-t)<.2&&(Math.abs(Math.sin(Math.atan2(m.b,m.a)-x.a))<.01));if(!b)return null;const a=Math.atan2(m.b,m.a),L=b.w+5.9*k,g=e.parentElement.getBoundingClientRect(),far=Math.hypot(m.e,m.f);return{i,k:n3(k),L:n(L),a:n3(a),from:[n(g.x+l),n(g.y+t)],tip:[n(g.x+l+Math.cos(a)*L),n(g.y+t+Math.sin(a)*L)],head:n3(far/Math.max(1,L-8*k)),headO:n3(+s.opacity),shaft:b.long,shaftO:b.o,colour:b.colour,z:b.z}}).filter(Boolean);
 out.numbers=q('[data-testid="blow-number"]').map((e)=>({t:T(e),o:n3(o1(e)),at:R(e),px:parseFloat(getComputedStyle(e.querySelector('[dir]')??e).fontSize),colour:getComputedStyle(e).borderTopColor}));
 const PT=(e)=>{const p=q('[dir]',e).filter((x)=>/^-?\\d+\\/-?\\d+$/.test(T(x))&&!x.querySelector('[dir]')).at(-1);if(!p)return'';let c='';for(let x=p,j=0;x&&j<3;x=x.parentElement,j++){const b=getComputedStyle(x).backgroundColor;if(!/, 0\\)$|transparent/.test(b)){c=b;break}}return T(p)+' '+c};
 const cards=q('[data-testid^="stage-card-"]').filter((e)=>e.getBoundingClientRect().width>4).map((e)=>{const i=e.dataset.testid.slice(11),im=e.querySelector('img')??e;return{i,who:nm(i),seat:own(i),at:R(im),o:O(im.tagName==='IMG'?im.parentElement:im),pt:PT(e)}});
 // (With the spell's story: the cards it lights.)
 out.cards=[...cards,...q('[data-testid="board-show"] [data-testid]').filter((e)=>/^show-(hit|dead|left)-/.test(e.dataset.testid)).map((e)=>{const [,as,i]=e.dataset.testid.match(/^show-(\\w+)-(.+)$/),im=e.querySelector('img')??e;return{i,who:nm(i),seat:own(i),at:R(im),o:O(im.tagName==='IMG'?im.parentElement:im),pt:as+' '+PT(e),lit:true}})];
 // Every power and toughness written on the table itself, under the spell's show or not.
 out.small=q('[dir]').filter((e)=>/^-?\\d+\\/-?\\d+$/.test(T(e))&&!e.querySelector('[dir]')&&!e.closest('[data-testid="board-show"]')&&e.getBoundingClientRect().width>2).map((e)=>{let c='';for(let x=e,j=0;x&&j<3;x=x.parentElement,j++){const b=getComputedStyle(x).backgroundColor;if(!/, 0\\)$|transparent/.test(b)){c=b;break}}return{t:T(e)+' '+c,o:O(e),at:R(e)}});
 out.fell=q('[data-testid^="lane-fell-"]').map((e)=>e.dataset.testid.slice(10));
 out.doors=q('[data-testid="combat-lane"] [aria-label*="'+(window.__lands??'lands')+'"]').map((e)=>({t:T(e.querySelector('[dir]')),at:R(e)}));
 out.chips=[1,2,3].map((s)=>T(id('player-'+s)).match(/\\d+/)?.[0]);out.you=q('[role="button"]').filter((e)=>/^\\d+$/.test(T(e))&&e.getBoundingClientRect().y<140).map(T)[0];
 out.plan=[...q('[data-testid^="lane-total-"],[data-testid^="lane-all-"]').flatMap((e)=>{const d=[e,...q('[dir]',e)].filter((x)=>T(x));return d.length?[{k:e.dataset.testid.slice(5)+' "'+T(e)+'"',o:Math.min(...d.map(O)),at:R(e)}]:[]}),...q('[data-testid^="lane-through-"]').map((e)=>({k:e.dataset.testid.slice(5)+' "'+T(e)+'"',o:O(e),at:R(e)})),...q('[data-testid^="lane-part-"]').map((e)=>({k:e.dataset.testid.slice(5)+' "'+T(e)+'"',o:O(e),at:R(e)}))];
 const F=id('fight-frames');out.frames={o:F?n3(o1(F)):null,all:q('[data-testid^="fight-frame-"]').map((e)=>{const s=getComputedStyle(e),c=[...e.children].map((x)=>{const y=getComputedStyle(x);return[y.width,y.height,['Top','Right','Bottom','Left'].map((d)=>parseFloat(y['border'+d+'Width'])).join(''),y.borderTopColor].join(' ')});return{k:e.dataset.testid.slice(12),o:n3(o1(e)),at:R(e),fill:s.backgroundColor,round:s.borderTopLeftRadius,corners:c}})};
 const tr=id('step-track'),hr=id('lane-hairline'),la=id('combat-lane');out.track=tr?R(tr):null;out.top=hr?R(hr):null;out.lane=la?R(la):null;out.open=!!la?.getAttribute('aria-label');out.says=T(id('lane-says')??id('event-line'));
 return out};
/** Damage has been dealt and the blow begins (or not yet). */
window.__dealt=()=>{const c=__tp.game.snap.overlay;return JSON.stringify([(c.combat??c.lastCombat)?.dealt?.length??0,__tp.game.t.players.map((p)=>p.life)])};
// (A creature of Ana's blocked by several: her phone divides.)
const was=window.__others;window.__others=()=>{const g=__tp.game,p=g.snap.pending;if(!window.__still&&p?.seat===1&&g.question?.kind==='divide'){__tp.act(1,{kind:'answer',seat:1,answer:window.__divide});return}was()};
// (What is drawn: nothing of it is made by this script.)
return true})()`;

const STEP = 1000 / 60;
/** Once every arrow of `a` is drawn and every number stands: each head, each number and its arrow, drawn again large (not an enlarged picture). True when taken. */
export async function closeUps(a, send, width, keep) {
  if (!a?.arrows?.length || a.arrows.some((x) => x.head < 0.999 || x.headO < 0.999) || a.numbers.some((x) => x.o < 0.999)) return false;
  const crop = async (what, cx, cy, w, h, scale) => keep(what, (await send('Page.captureScreenshot', { format: 'png', clip: { x: Math.min(width - w, Math.max(0, cx - w / 2)), y: cy - h / 2, width: w, height: h, scale } })).data);
  for (const x of a.arrows) { const [tx, ty] = x.tip; await crop(`close-head-${x.i}`, tx - Math.cos(x.a) * 6, ty - Math.sin(x.a) * 6, 26, 26, 7); }
  for (const [i, x] of a.numbers.entries()) await crop(`close-number-${i}`, x.at[0] + x.at[2] / 2, x.at[1] + x.at[3] / 2, 90, 80, 4);
  return true;
}
export async function arrows({ size, width, height, ev, send, say, sleep, start, click, out, taken, grids, button }) {
  const tag = process.env.STORY_TAG ?? 'x', lang = size.split('@')[1] ?? 'en', words = JSON.parse(fs.readFileSync(`locales/${lang}.json`, 'utf8')).table, t = (key) => key.split('.').reduce((o, x) => o?.[x], words) ?? key;
  const grab = async () => (await send('Page.captureScreenshot', { format: 'png' })).data;
  const name = (m, what) => `arrows-${tag}-${m}-${size}-${what}`;
  const save = (m, what, d) => { const f = path.join(out, name(m, what) + '.png'); fs.writeFileSync(f, Buffer.from(d, 'base64')); taken.push(f); };
  const hit = async (what, first) => {
    const r = await ev(`(()=>{const w=${JSON.stringify(what)},T=(e)=>(e.innerText??'').replace(/\\s+/g,' ').trim(),l=[...document.querySelectorAll('[role="button"]')].filter((e)=>e.getBoundingClientRect().width&&(T(e).startsWith(w)||(e.getAttribute('aria-label')??'').startsWith(w))),e=l.at(${first ? 0 : -1});if(!e)return null;e.scrollIntoView?.({block:'nearest'});const b=e.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;return{x,y,t:T(e)||w,free:e.contains(document.elementFromPoint(x,y))}})()`);
    if (!r) { say(`  NOT THERE: ${what}`); return false; } say(`  tap "${r.t.slice(0, 60)}"${r.free ? '' : ' COVERED'}`); await click(r.x, r.y); await sleep(800); return true;
  };
  const shut = async () => { for (let i = 0; i < 4 && (await ev(`!!document.querySelector('[aria-modal="true"]')`)); i++) { await hit(t('common.close')); await sleep(300); } };
  /** Every line of the open sheet that says the switch: its box, its lines, whether it is cut. */
  const row = () => ev(`(()=>{const s=[...document.querySelectorAll('[aria-modal="true"]')].at(-1);if(!s)return'NO SHEET';const R=(e)=>{const r=e.getBoundingClientRect();return[r.x,r.y,r.width,r.height].map((x)=>Math.round(x*10)/10)},a=${JSON.stringify(t('show.framePlate').split(':')[0])},b=[...s.querySelectorAll('[role="button"]')].find((e)=>e.innerText.includes(a));if(!b)return'NOT IN THIS SHEET: '+[...s.querySelectorAll('[role="button"]')].map((e)=>e.innerText.split('\\n')[0]).join(' | ');return{row:R(b),texts:[...b.querySelectorAll('[dir]')].filter((e)=>e.innerText&&!e.querySelector('[dir]')).map((e)=>{const g=document.createRange();g.selectNodeContents(e);return{t:e.innerText,at:R(e),lines:new Set([...g.getClientRects()].filter((r)=>r.width>1).map((r)=>Math.round(r.y))).size,cut:e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+2,off:e.getBoundingClientRect().right>innerWidth}})}})()`);
  const toSwitch = async () => { await hit(t('bar.more'), true); if (typeof (await row()) === 'string') await hit(t('menu.show')); await sleep(300); };
  for (const m of (process.env.ARROWS ?? 'ar1').split(',')) {
    if (m === 'menu') {
      await start('me&host=1&visit=1'); await sleep(900); await toSwitch(); say(`ARROWS menu ${size}:`); console.log('    ' + JSON.stringify(await row())); save(m, 'a-plate', await grab());
      await hit(t('show.framePlate').split(':')[0]); console.log('    after a tap: ' + JSON.stringify(await row())); save(m, 'b-corners', await grab()); await hit(t('show.framePlate').split(':')[0]); await shut(); continue;
    }
    const corners = m === 'ar1c', scene = corners ? 'ar1' : m;
    await start(scene); await ev(ARROWS); await ev(`window.__lands=${JSON.stringify(t('stage.landsUp').split(' ').find((x) => /^[a-z]/i.test(x)) ?? 'lands')},window.__divide=[[2,1],[4,2]],void 0`); await sleep(1500);
    say(`ARROWS ${m} ${size}:`, await ev('__tp.where()'));
    if (corners) { console.log('    plate before the switch: ' + JSON.stringify((await ev('__arrows()')).frames)); await toSwitch(); await hit(t('show.framePlate').split(':')[0]); save(m, 'switch', await grab()); await shut(); await sleep(600); console.log('    after it: ' + JSON.stringify((await ev('__arrows()')).frames)); }
    // His own division first, on a running clock: only the damage is filmed.
    const divides = `__tp.asked(0)&&__tp.game.question?.kind==='divide'`; let press = 'Next step';
    if (scene === 'ar1') { await button('Next step'); for (let i = 0; i < 24 && !(await ev(divides)); i++) { await ev('window.__still=false,__others(),window.__still=true'); await sleep(300); } if (!(await ev(divides))) { say('  NOT REACHED: the division', await ev('__tp.where()')); save(m, 'not-reached', await grab()); continue; } }
    if (await ev(divides)) press = 'Deal damage';
    // Ana passes first; then his own pass is what brings the damage.
    if (m === 'srb') { press = 'Pass to'; for (let i = 0; i < 8 && (await ev('__tp.game.snap.stack.priority')) !== 0; i++) { await ev('window.__still=false,__others(),window.__still=true'); await sleep(400); } }
    await sleep(1800); save(m, '0-before', await grab()); const before = await ev('__arrows()');
    console.log('    BEFORE ' + JSON.stringify({ frames: before.frames, plan: before.plan, track: before.track, top: before.top, lane: before.lane }));
    await ev('__clock.stop()'); const t0 = await ev('__clock.now()'), dealt = await ev('__dealt()');
    say(`  pressed ${press}:`, await button(press)); await ev('window.__still=false');
    // On until the damage is there: that moment is 0.
    let at = t0, k = 0; while ((await ev('__dealt()')) === dealt && k < 400) { k++; at = await ev(`__clock.to(${t0 + k * STEP + k * 1e-3},__others)`); }
    if ((await ev('__dealt()')) === dealt) { say('  NOT REACHED: no damage', await ev('__tp.where()')); save(m, 'not-reached', await grab()); await ev('__clock.go()'); continue; }
    say(`  the damage is dealt ${Math.round(at - t0)} ms after the press;`, await ev('__tp.where()'));
    await ev('window.__still=true'); let close = false; const rows = [], frames = []; let shut1 = null, next = 0;
    for (let j = 0; j < 330; j++) {
      const ms = j * STEP; if (j) await ev(`__clock.to(${at + ms + j * 1e-3})`); const x = await ev('__arrows()'); x.ms = Math.round(ms * 10) / 10; rows.push(x);
      if (!close && (close = await closeUps(x, send, width, (what, d) => save(m, what, d)))) { say(`  close-ups at ${Math.round(ms)}: numbers ${JSON.stringify(x.numbers)}`); save(m, 'close-whole', await grab()); }
      if (ms >= next - 0.5) { const d = await grab(); frames.push([String(next), d]); if (next % 50 === 0) fs.writeFileSync(path.join(out, `${name(m, 'f-' + String(next).padStart(4, '0'))}.png`), Buffer.from(d, 'base64')); next += 50; }
      const down = x.arrows.filter((a) => a.head >= 0.999).length; if (down > (rows.at(-2)?.arrows.filter((a) => a.head >= 0.999).length ?? 0)) save(m, `land-${String(Math.round(ms)).padStart(4, '0')}`, await grab());
      if (!x.open && shut1 === null) { shut1 = ms; say(`  the lane lets go at ${Math.round(ms)}`); }
      if (shut1 !== null && ms > shut1 + 1100) break;
    }
    if (shut1 === null) say('  THE LANE NEVER LET GO');
    fs.writeFileSync(path.join(out, name(m, 'rows') + '.json'), JSON.stringify({ before, rows })); grids.push([name(m, 'every-50'), frames]);
    await ev('__clock.go()'); await sleep(700); save(m, 'z-after', await grab());
  }
}
