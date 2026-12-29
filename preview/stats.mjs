/** PREVIEW ONLY. The Stats page (`--only stats`): the frames ST1 to ST7 of the design session, with the board's own page drawn beside them (STATS_BOARD=<board.html>). */
import fs from 'node:fs'; import path from 'node:path';
import { answers } from './statsData.mjs';

export async function stats(k) {
  const { size, width, height, insets, base, ev, send, say, sleep, out, taken } = k, lang = size.split('@')[1] ?? 'en';
  const still = async (name) => { const f = path.join(out, `${size}-${name}.png`); fs.writeFileSync(f, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); taken.push(f); };
  const open = async (kind) => {
    const src = `(()=>{if(!/combat=stats/.test(location.search))return;const A=${JSON.stringify(answers(kind))},real=window.fetch.bind(window);window.__asked=[];
      window.fetch=(u,o)=>{const s=typeof u==='string'?u:u.url,i=s.indexOf('/api/');if(i<0)return real(u,o);const p=s.slice(i);window.__asked.push(p+(p in A?'':' UNKNOWN'));return Promise.resolve(new Response(JSON.stringify({success:true,data:A[p]??null}),{status:200,headers:{'Content-Type':'application/json'}}))}})()`;
    const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: src });
    await send('Page.navigate', { url: 'about:blank' });
    await send('Page.navigate', { url: `${base}/auth?combat=stats&insets=${insets}&lang=${lang}` });
    let up = false; for (let i = 0; i < 120 && !up; i++) { await sleep(500); up = await ev(`!!document.querySelector('[data-testid="stats-podium"]')&&!!document.querySelector('[data-testid="vs-chart"]')`).catch(() => false); }
    for (let i = 0; i < 40; i++) { await sleep(500); if (await ev('[...document.images].every((x)=>x.complete)')) break; }
    await sleep(2500); await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    say(`page ${kind}: ${up ? 'up' : 'NOT UP ' + (await ev('document.body.innerText.slice(0,300)'))}; asked`, JSON.stringify(await ev('window.__asked')));
  };
  /** The page's own scroller. */
  const PAGE = `[...document.querySelectorAll('*')].filter((e)=>/auto|scroll/.test(getComputedStyle(e).overflowY)&&e.scrollHeight>e.clientHeight+2).sort((a,b)=>b.clientHeight-a.clientHeight)[0]`;
  const id = (x) => `document.querySelector('[data-testid="${x}"]')`;
  /** Scrolls until that part's top is `top` from the page's top (or its bottom at the foot). */
  const to = async (x, top = 12, foot = false) => { await ev(`(()=>{const s=${PAGE},e=${id(x)};if(!e)return;const b=e.getBoundingClientRect(),p=s.getBoundingClientRect();s.scrollTop+=${foot ? `b.bottom-p.bottom+${top}` : `b.top-p.top-${top}`}})()`); await sleep(1200); };
  /** Every part of the page in order with the gap before it, and each group of facts measured. */
  const parts = () => ev(`(()=>{const n=(v)=>Math.round(v*10)/10,ids=['stats-podium','fact-pager-decks','chase-row','race-chart','player-medallions','fact-pager-players','vs-chart','fact-pager-games','tile-leaderboards'];const s=${PAGE},o=s.scrollTop-s.getBoundingClientRect().top;
    const kids=[...(s.firstElementChild?.children??[])].map((e)=>{const b=e.getBoundingClientRect(),d=e.dataset.testid??ids.find((i)=>e.querySelector('[data-testid="'+i+'"]'))??(e.innerText||'').replace(/\\s+/g,' ').slice(0,24);return{d,y:n(b.top+o),h:n(b.height)}});
    return{content:s.scrollHeight,view:s.clientHeight,parts:kids.map((k,i)=>k.d+' y'+k.y+' h'+k.h+(i?' gap '+n(k.y-kids[i-1].y-kids[i-1].h):''))}})()`);
  const facts = (x) => ev(`(()=>{const n=(v)=>Math.round(v*10)/10,p=${id(x)};if(!p)return 'ABSENT';const pb=p.getBoundingClientRect(),cards=[...p.querySelectorAll('[data-testid="fact-card"]')],sc=[...p.querySelectorAll('*')].find((e)=>/auto|scroll/.test(getComputedStyle(e).overflowX)&&e.scrollWidth>e.clientWidth+2);
    const box=(e)=>{const b=e.getBoundingClientRect();return[n(b.x),n(b.y),n(b.width),n(b.height)]};const c=${id(x + '-count')};
    return{pager:box(p),scroller:sc?[...box(sc),'x '+n(sc.scrollLeft)]:null,screenW:innerWidth,cards:cards.map((k)=>{const t=[...k.querySelectorAll('[dir="auto"]')].filter((e)=>!e.parentElement.closest('[dir="auto"]'));return{box:box(k),shows:n(Math.max(0,Math.min(innerWidth,k.getBoundingClientRect().right)-Math.max(0,k.getBoundingClientRect().left))),texts:t.map((e)=>{const cs=getComputedStyle(e),lh=parseFloat(cs.lineHeight)||parseFloat(cs.fontSize)*1.2;return(e.innerText.replace(/\\s+/g,' '))+' {'+Math.round(e.getBoundingClientRect().height/lh)+' lines'+(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+3?' CUT':'')+'}'})}}),count:c?[c.innerText,...box(c)]:null,dots:c?[...(c.parentElement.firstElementChild?.children??[])].map(box):null}})()`);
  const show = async (label, x) => { const r = await facts(x); if (typeof r === 'string') return console.log(`    ${label}: ${r}`); console.log(`    ${label}: pager ${r.pager} scroller ${r.scroller} count ${r.count} dots ${r.dots?.length ?? 0}${r.dots?.length ? ` from ${r.dots[0]}` : ''}`); for (const c of r.cards) console.log(`      card ${c.box} shows ${c.shows} | ${c.texts.join(' | ')}`); };
  /** Each fact of a group brought to rest, one after another: is any of its words cut? */
  const every = async (x) => { await to(x, 200); const n = await ev(`Number(${id(x + '-count')}?.innerText.split('/')[1]??1)`), seen = {}; const step = await ev(`(()=>{const c=[...${id(x)}.querySelectorAll('[data-testid="fact-card"]')];return c[1]?c[1].getBoundingClientRect().x-c[0].getBoundingClientRect().x:0})()`);
    for (let i = 0; i < n; i++) { await ev(`(()=>{const s=[...${id(x)}.querySelectorAll('*')].find((e)=>/auto|scroll/.test(getComputedStyle(e).overflowX)&&e.scrollWidth>e.clientWidth+2);if(s)s.scrollLeft=${i * step}})()`); await sleep(450); const r = await facts(x); for (const c of r.cards) seen[c.texts.join(' | ')] = c.box[3]; }
    console.log(`    every fact of ${x} (${n}, one step ${step}):`); for (const [t, h] of Object.entries(seen)) console.log(`      h${h} ${t}`); };

  await open('full');
  await still('st1-top'); await show('decks', 'fact-pager-decks'); console.log('    ', JSON.stringify(await parts()));
  await to('fact-pager-decks', 16, true); await still('st1b-to-the-fact-card'); await show('decks', 'fact-pager-decks');
  if (lang === 'en') { await to('chase-row', 40); await still('st2-chase-and-race'); }
  await to('player-medallions', 50); await still('st3-players'); await show('players', 'fact-pager-players');
  if (lang !== 'en') { for (const g of ['decks', 'players', 'games']) await every(`fact-pager-${g}`); return; }
  await ev(`${PAGE}.scrollTop=1e6`); await sleep(1200); await still('st4-end'); await show('games', 'fact-pager-games');
  // A finger swipes the decks' card: pressed, drawn left, held half way, then on and let go.
  await open('full'); await to('fact-pager-decks', 120);
  const b = await ev(`(()=>{const b=${id('fact-pager-decks')}.getBoundingClientRect();return{x:b.x+b.width*.85,y:b.y+30,w:b.width}})()`);
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const finger = (type, x) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: b.y }] });
  const under = async (l) => console.log(`    page under it, ${l}:`, await ev(`${PAGE}.scrollTop`), JSON.stringify((await parts()).parts.slice(4, 7)));
  await still('st5-at-rest-on-1'); await show('at rest on 1', 'fact-pager-decks'); await under('at rest on 1');
  await finger('touchStart', b.x); for (let i = 1; i <= 12; i++) { await finger('touchMove', b.x - (b.w * 0.55 * i) / 12); await sleep(16); }
  await sleep(150); await still('st5-half-way'); await show('half way', 'fact-pager-decks'); await under('half way');
  for (let i = 1; i <= 6; i++) { await finger('touchMove', b.x - b.w * (0.55 + 0.04 * i)); await sleep(16); } await finger('touchEnd'); await sleep(1500);
  await still('st5-let-go'); await show('let go', 'fact-pager-decks');
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  // (A browser has no snapping and never says a swipe has ended: the list is put where the phone's snap would leave it, and told so.)
  const r = await ev(`(()=>{const p=${id('fact-pager-decks')},c=[...p.querySelectorAll('[data-testid="fact-card"]')],step=c[1].getBoundingClientRect().x-c[0].getBoundingClientRect().x,s=[...p.querySelectorAll('*')].find((e)=>/auto|scroll/.test(getComputedStyle(e).overflowX)&&e.scrollWidth>e.clientWidth+2);s.scrollLeft=step;let f=s[Object.keys(s).find((k)=>k.startsWith('__reactFiber$'))];for(;f;f=f.return)if(typeof f.memoizedProps?.onMomentumScrollEnd==='function'&&f.memoizedProps.data){f.memoizedProps.onMomentumScrollEnd({nativeEvent:{contentOffset:{x:step,y:0}}});return'told, '+step}return'no list'})()`);
  await sleep(700); say('  at rest on the second (by hand):', r); await still('st5-at-rest-on-2'); await show('at rest', 'fact-pager-decks');
  const told = (g, i) => ev(`(()=>{const p=${id('fact-pager-' + g)},s=[...p.querySelectorAll('*')].find((e)=>/auto|scroll/.test(getComputedStyle(e).overflowX)&&e.scrollWidth>e.clientWidth+2);let f=s[Object.keys(s).find((k)=>k.startsWith('__reactFiber$'))];for(;f;f=f.return)if(typeof f.memoizedProps?.onMomentumScrollEnd==='function'&&f.memoizedProps.data){f.memoizedProps.onMomentumScrollEnd({nativeEvent:{contentOffset:{x:${i}*351,y:0}}});return}})()`);
  const page = async (g, i) => { await ev(`(()=>{const p=${id('fact-pager-' + g)},s=[...p.querySelectorAll('*')].find((e)=>/auto|scroll/.test(getComputedStyle(e).overflowX)&&e.scrollWidth>e.clientWidth+2);s.scrollLeft=${i}*351})()`); await sleep(500); };
  await page('decks', 2); await page('decks', 4); await told('decks', 4); await sleep(400); await still('st5-three-line-fact'); await show('three lines', 'fact-pager-decks'); await under('three lines'); console.log('    ', JSON.stringify((await parts()).parts));
  await to('fact-pager-games', 300); await page('games', 1); await told('games', 1); await sleep(400); await still('st5-play-time-fact'); await show('play time', 'fact-pager-games');
  if (process.env.STATS_SWIPE) return;
  for (const g of ['decks', 'players', 'games']) await every(`fact-pager-${g}`);
  await open('none'); console.log('    ', JSON.stringify(await parts())); for (const g of ['decks', 'players', 'games']) await show(g, `fact-pager-${g}`);
  await still('st6-none-top'); await to('player-medallions', 50); await still('st6-none-players'); await ev(`${PAGE}.scrollTop=1e6`); await sleep(1200); await still('st6-none-end');
  await open('one'); console.log('    ', JSON.stringify(await parts())); await show('games, one fact', 'fact-pager-games'); await ev(`${PAGE}.scrollTop=1e6`); await sleep(1200); await still('st6-one-end');
}

/** The board's page beside them, "today" metals with the facts as picked (number 1). */
export async function board(k) {
  const { ev, send, say, sleep, out, taken } = k, file = process.env.STATS_BOARD; if (!file) return;
  await send('Emulation.setDeviceMetricsOverride', { width: 391, height: 812, deviceScaleFactor: 2, mobile: false });
  await send('Page.navigate', { url: `file://${file}#today` }); await sleep(3000);
  const h = await ev(`(()=>{document.body.innerHTML='<div id="ref" style="width:375px">'+page({look:'today',place:'1',theme:'j'})+'</div>';document.body.style.margin='0';document.body.style.padding='0';return Math.ceil(document.getElementById('ref').getBoundingClientRect().height)})()`);
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: h, deviceScaleFactor: 2, mobile: false }); await sleep(800);
  const f = path.join(out, 'board-today-facts-1.png'); fs.writeFileSync(f, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); taken.push(f); say('board drawn', h);
}
