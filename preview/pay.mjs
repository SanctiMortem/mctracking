/** PREVIEW ONLY. The pay sheet, state by state, by real clicks (`--only lane --scenes py-one,py-none,py-two,py-four,py-free,py-conv`). */
import fs from 'node:fs'; import path from 'node:path';
export async function paying(k) {
  const { want: asks, size, ev, send, say, sleep, start, click, out, taken, mouse } = k, want = (x) => asks('py-' + x);
  const lang = size.split('@')[1] ?? 'en', words = JSON.parse(fs.readFileSync(`locales/${lang}.json`, 'utf8')).table;
  const t = (key) => key.split('.').reduce((o, x) => o?.[x], words) ?? key;
  const still = async (name) => { await mouse('mouseMoved', 2, 2); await sleep(350); const f = path.join(out, `${size}-${name}.png`); fs.writeFileSync(f, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); taken.push(f); };
  /** The sheet: its box, every row of it (box, look, what holds each text), what is cut, what scrolls, what lies under the fixed foot. */
  const LOOK = `(()=>{const n=(x)=>Math.round(x*10)/10,T=(e)=>{let o='';const w=(x)=>{for(const c of x.childNodes)if(c.nodeType===3)o+=c.data;else if(c.getAttribute?.('aria-label')&&!c.innerText?.trim())o+='<'+c.getAttribute('aria-label')+'>';else w(c),o+=' '};w(e);return o.replace(/\\s+/g,' ').trim()},root=[...document.querySelectorAll('[aria-modal="true"]')].at(-1);if(!root)return'NO SHEET';
    const seen=(e)=>{const b=e.getBoundingClientRect();return b.width>0&&b.height>0},B=(e)=>{const b=e.getBoundingClientRect();return[b.x,b.y,b.width,b.height].map(n)};
    const free=(e)=>{const b=e.getBoundingClientRect();return[[.5,.5],[.1,.2],[.9,.8]].map(([x,y])=>{const X=b.x+b.width*x,Y=b.y+b.height*y;if(X<0||Y<0||X>=innerWidth||Y>=innerHeight)return'off';const a=document.elementFromPoint(X,Y);return a&&(e.contains(a)||a.contains(e))?'ok':'covered'}).join()};
    const rows=[...root.querySelectorAll('[role="button"],[role="radio"]')].filter(seen).map((e)=>{const c=getComputedStyle(e);return{t:T(e).slice(0,120)||'('+e.getAttribute('aria-label')+')',box:B(e),ground:c.backgroundColor,border:c.borderTopWidth+' '+c.borderTopColor,op:c.opacity,sel:e.getAttribute('aria-selected'),off:e.getAttribute('aria-disabled'),at:free(e)}});
    const texts=[...root.querySelectorAll('[dir="auto"]')].filter((e)=>seen(e)&&e.innerText.trim()&&!e.parentElement.closest('[dir="auto"]')),cut=texts.filter((e)=>{if(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+3)return true;const b=e.getBoundingClientRect();return b.x<-.5||b.right>innerWidth+.5}).map((e)=>T(e)+' '+[e.scrollWidth,e.clientWidth,e.scrollHeight,e.clientHeight]);
    const over=[];texts.forEach((a,i)=>texts.slice(i+1).forEach((b)=>{const x=a.getBoundingClientRect(),y=b.getBoundingClientRect(),W=Math.min(x.right,y.right)-Math.max(x.x,y.x),H=Math.min(x.bottom,y.bottom)-Math.max(x.y,y.y);if(W>1&&H>3)over.push(T(a).slice(0,40)+' / '+T(b).slice(0,40)+' '+n(W)+'x'+n(H))}));
    const scroll=[...root.querySelectorAll('*')].filter((e)=>/auto|scroll/.test(getComputedStyle(e).overflowY)&&seen(e)).map((e)=>({box:B(e),content:e.scrollHeight,view:e.clientHeight,top:e.scrollTop})).filter((x)=>x.box[3]>30);
    const life=root.querySelector('[data-testid="pay-life"]');return{life:life&&{t:T(life),box:B(life),at:free(life)},rows,cut,over,scroll,texts:texts.map((e)=>T(e).slice(0,90)+' '+B(e))}})()`;
  const look = async (name) => { await sleep(500); await still(name); const x = await ev(LOOK); say(`PAY ${size} ${name}`); if (typeof x === 'string') return console.log('    ' + x); for (const [key, v] of Object.entries(x)) for (const r of Array.isArray(v) ? v : [v]) console.log(`    ${key}: ${typeof r === 'string' ? r : JSON.stringify(r)}`); };
  const hit = async (find, first) => { const r = await ev(`(()=>{const w=${JSON.stringify(find)},T=(e)=>(e.innerText??'').replace(/\\s+/g,' ').trim();const e=[...document.querySelectorAll(/^\\[/.test(w)?w:'[role="button"],[role="radio"]')].filter((e)=>e.getBoundingClientRect().width&&(/^\\[/.test(w)||T(e).includes(w)||(e.getAttribute('aria-label')??'').includes(w))).at(${first ? 0 : -1});if(!e)return null;const b=e.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;return{x,y,t:T(e),free:e.contains(document.elementFromPoint(x,y))}})()`); if (!r) { say(`  NOT THERE: ${find}`); return false; } say(`  tap "${r.t}" at ${Math.round(r.x)},${Math.round(r.y)}${r.free ? '' : ' COVERED'}`); await click(r.x, r.y); await sleep(800); return true; };
  const open = async (m, card) => {
    await start(m); await sleep(600);
    const i = await ev(`__tp.game.t.players[0].zones.hand.find((i)=>__tp.game.t.defs[__tp.game.t.cards[i].defId].name===${JSON.stringify(card)})`);
    for (let n = 0; n < 3 && !(await ev(`!!document.querySelector('[data-testid="hand-card-buttons"]')`)); n++) { const r = await ev(`__tp.rectOf(${JSON.stringify(i)})`); say(`  card ${card}: ${r ? `${Math.round(r.x)},${Math.round(r.y)}${r.free ? '' : ' COVERED'}` : 'NOT DRAWN'}`); if (r?.free) await click(r.x, r.y); await sleep(900); }
    await hit('[data-testid="hand-card-buttons"] [role="button"]', true); await sleep(700);
  };
  const LIFE = t('pay.withLife').split('{{')[0].trim(), after = async () => console.log('    after:', await ev('__tp.where()'), await ev(`JSON.stringify([__tp.game.snap.stack.items.map((i)=>i.source.name),__tp.game.question?.text??null])`));
  if (want('one')) { await open('pay1', 'Vault Skirge'); await look('a-one-open'); await hit(LIFE); await look('b-one-life'); if (lang === 'en') { await hit(t('pay.tapCast').split('{{')[0]); await after(); await still('b-one-cast'); } }
  if (want('off')) { await open('pay1f', 'Vault Skirge'); await look('b2-no-black-open'); }
  if (want('none')) { await open('pay1n', 'Mutagenic Growth'); await look('c-one-no-mana'); await open('pay2n', 'Dismember'); await look('c-two-no-mana'); }
  if (want('two')) { await open('pay2', 'Dismember'); await look('d-two-open'); await hit('+'); await look('d-two-one-life'); await hit('+'); await look('d-two-both-life'); }
  if (want('four')) { await open('pay4', 'Snuff Out'); await look('c-snuff-open'); if (await hit(lang === 'en' ? '4 life' : '4 vidas')) await look('c-snuff-life'); }
  if (want('free')) { await open('payfree', 'Shivan Dragon'); await look('e-free-open'); if (await hit(lang === 'en' ? 'ithout paying' : 'in pagar', true)) await look('e-free-chosen'); }
  if (want('conv')) { await open('payconv', 'Ledev Guardian'); await look('f-convoke-no-mana'); await hit(t('pay.helpCast').split('{{')[0]); await after(); await still('f-convoke-next'); await open('payconv2', 'Ledev Guardian'); await look('f-convoke-two-lands'); await hit('Plains'); await look('f-convoke-one-land'); }
  // The second round: it opens on a way that can be paid.
  const PAID = t('actionWords.cast') === 'actionWords.cast' ? (lang === 'en' ? '○ Cast' : '○ Lanzar') : '○ ' + t('actionWords.cast'), FREE = lang === 'en' ? 'Without paying its' : 'Sin pagar su';
  const there = async (what) => console.log(`    ${what}:`, await ev(`JSON.stringify([!!document.querySelector('[aria-modal="true"]'),!!__tp.rules.payAsk,__tp.rules.payAsk?.way??null,__tp.game.snap.stack.items.length])`), '(sheet, asked, way, on the stack)');
  if (want('n1')) {
    await open('payfree', 'Shivan Dragon'); await look('1-free-opens');
    await hit(PAID); await look('1-paid-picked');
    await hit(t('pay.otherWay')); await there('after a tap on the off button');
    await hit(lang === 'en' ? 'Use 2' : 'Usar 2'); await look('1-paid-lands-used'); await hit(t('pay.orOtherWay')); await there('after a tap on the button then');
    await hit(FREE); await look('1-back-to-free'); await hit(PAID); await hit('✕'); await there('after ✕'); await still('1-closed');
    if (lang === 'en') { await open('payfree', 'Shivan Dragon'); await hit(t('pay.freeCast')); await after(); await open('payfree', 'Shivan Dragon'); await hit(PAID); await hit(t('pay.byHand')); await after(); console.log('    lands tapped:', await ev(`__tp.game.field(0,'Mountain').filter((i)=>__tp.game.t.cards[i].tapped).length`)); await still('1-paid-myself'); }
  }
  if (want('n2')) { await open('payfree6', 'Shivan Dragon'); await look('2-exact-opens'); await hit(t('pay.used').replace('{{n}}', '6').split(' ').slice(0, 2).join(' ')); await look('2-one-less'); }
  if (want('n3')) { await open('pay4', 'Snuff Out'); await look('3-snuff-opens'); }
  if (want('n4')) { await open('payconv1', 'Pause for Reflection'); await look('4-convoke-one-land'); await open('payconv0', 'Ledev Guardian'); await look('4-convoke-too-little'); }
  if (want('n5')) { await open('pay1', 'Vault Skirge'); await look('5-skirge-opens'); await hit(LIFE); await look('5-skirge-life'); await open('pay2', 'Dismember'); await hit('+'); await look('5-dismember'); await open('pay1n', 'Mutagenic Growth'); await look('5-only-life'); }
}
