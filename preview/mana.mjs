/** PREVIEW ONLY. The sheet that asks which floating mana to spend (`--only mana`), every step a real click. */
const LOOK = `(()=>{const n=(x)=>Math.round(x*10)/10,vis=(e)=>{const b=e.getBoundingClientRect();return b.width>0&&b.height>0},R=(e)=>{const b=e.getBoundingClientRect();return[n(b.x),n(b.y),n(b.right),n(b.bottom)]},T=(e)=>(e?.innerText??'').replace(/\\s+/g,' ').trim(),q=(s)=>document.querySelector(s);
const words=(e)=>e?[...e.querySelectorAll('[aria-label],img,[dir="auto"]')].map((x)=>x.getAttribute('aria-label')||T(x)).filter(Boolean):[];
const count=q('[data-testid="spend-count"]'),left=q('[data-testid="will-have"]'),pips=[...document.querySelectorAll('[data-testid^="spend-"]')].filter((e)=>/^spend-[A-Z]+\\d+$/.test(e.dataset.testid)).map((e)=>{const c=getComputedStyle(e);return{id:e.dataset.testid.slice(6),says:e.getAttribute('aria-label'),selected:e.getAttribute('aria-selected'),off:e.getAttribute('aria-disabled'),border:c.borderTopColor+' '+c.borderTopWidth,ground:c.backgroundColor,at:R(e)}});
const ok=[...document.querySelectorAll('[role="button"]')].filter((e)=>vis(e)&&/^(Confirm|Confirmar)$/.test(T(e))).at(-1);
const title=[...document.querySelectorAll('[dir="auto"]')].filter((e)=>vis(e)&&/which floating mana|maná flotante/.test(T(e))&&!e.children.length).map((e)=>({t:T(e),at:R(e),cut:e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+2}));
const parts=[['count',count],['left',left],['confirm',ok],...[...document.querySelectorAll('[data-testid^="spend-"]')].filter((e)=>/\\d$/.test(e.dataset.testid)).map((e)=>[e.dataset.testid,e])].filter(([,e])=>e).map(([k,e])=>[k,R(e)]),hits=[];
parts.forEach(([a,x],i)=>parts.slice(i+1).forEach(([b,y])=>{if(x[0]<y[2]&&y[0]<x[2]&&x[1]<y[3]&&y[1]<x[3])hits.push(a+' on '+b)}));
const cover=parts.filter(([k])=>k!=='left').filter(([k,r])=>{const e=k==='count'?count:k==='confirm'?ok:q('[data-testid="'+k+'"]'),at=document.elementFromPoint((r[0]+r[2])/2,(r[1]+r[3])/2);return!e.contains(at)}).map(([k])=>k);
return{title,count:T(count),pips,left:left&&{text:T(left),marks:words(left),kids:left.children[1]?left.children[1].children.length:0,at:R(left)},confirm:ok&&{off:ok.getAttribute('aria-disabled')==='true'||ok.disabled===true,ground:getComputedStyle(ok).backgroundColor,opacity:getComputedStyle(ok).opacity,at:R(ok)},outside:parts.filter(([,r])=>r[0]<0||r[2]>innerWidth||r[3]>innerHeight).map(([k])=>k),hits,cover}})()`;
const GAME = `(()=>{const g=__tp.game,s=g.snap,c=(n)=>g.t.cards[g.field(0,n)[0]].tapped;return{pool:s.pool?.['0']??{},signetTapped:c('Selesnya Signet'),lanternTapped:c("Seer's Lantern"),stack:s.stack.items.map((i)=>i.source.name),asked:s.pending&&s.pending.seat+' '+s.pending.kind+' '+s.pending.text}})()`;
const BUTTONS = `[...document.querySelectorAll('[role="button"],button')].filter((e)=>e.getBoundingClientRect().width).map((e)=>(e.innerText||e.getAttribute('aria-label')||'').replace(/\\s+/g,' ').trim()+(e.getAttribute('aria-disabled')==='true'?' (off)':'')).filter(Boolean)`;

export async function mana({ size, open, ev, say, click, shot, sleep }) {
  const look = async (what) => { await sleep(500); const x = await ev(LOOK); say(`  ${what}: ${JSON.stringify(x)}`); return x; };
  const game = async (what) => say(`  ${what}, the game: ${JSON.stringify(await ev(GAME))}`);
  const onto = async (find, what) => {
    const r = await ev(`(()=>{const e=${find};if(!e)return null;const b=e.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2,at=document.elementFromPoint(x,y);return{x,y,free:e.contains(at)}})()`);
    if (!r) { say(`  ${what}: NOT THERE`); return false; }
    say(`  click ${what} at ${Math.round(r.x)},${Math.round(r.y)}${r.free ? '' : ' COVERED'}`); await click(r.x, r.y); return true;
  };
  const pip = (id) => onto(`document.querySelector('[data-testid="spend-${id}"]')`, `pip ${id}`);
  const word = (re) => `[...document.querySelectorAll('[role="button"],button')].filter((e)=>e.getBoundingClientRect().width&&${re}.test((e.innerText||'').replace(/\\s+/g,' ').trim())).at(-1)`;
  /** The card is tapped with the finger, then its ability; the sheet with the question is open after it. */
  const use = async (name, ability, to) => {
    const r = await ev(`__tp.rectOf(__tp.find(0,${JSON.stringify(name)})[0])`); say(`  ${name}:`, JSON.stringify(r));
    await click(r.x, r.y); await sleep(1200); say('  what can be pressed:', JSON.stringify(await ev(BUTTONS))); await shot(`${to}-card`);
    const there = () => ev(`!!document.querySelector('[data-testid="spend-count"]')`);
    for (const [k, re] of ability.entries()) {
      if (await there()) break;
      await onto(word(re), `${re}`); await sleep(1300);
      if (!(await there())) { say('  can be pressed now:', JSON.stringify((await ev(BUTTONS)).slice(-30))); await shot(`${to}-way-${k + 1}`); await game('on the way'); }
    }
    if (!(await there())) throw new Error('The question was not reached');
  };
  const float = async (lands) => { for (const l of lands) { const no = await ev(`__tp.act(0,{kind:'activate',seat:0,iid:__tp.find(0,'${l}').find((i)=>!__tp.game.t.cards[i].tapped),index:0})`); if (no) say(`  float ${l} REFUSED: ${no}`); } await sleep(600); await game('mana floated by the script'); };
  const step = async (name, what) => { const x = await look(what); await shot(name); return x; };

  say(`== ${size} {1}: Selesnya Signet, {G}{W} floating`);
  await open('mana'); await float(['Forest', 'Plains']); await use('Selesnya Signet', ['/^\\S*\\s*Mana$/', '/Selesnya Signet/'], '1');
  let x = await step('1-open', '(1) open'); const ids = x.pips.map((p) => p.id);
  await onto(word('/^(Confirm|Confirmar)$/'), 'Confirm, before any mana'); await look('after that click');
  await pip(ids[0]); await step('2-one-tap', `(2) ${ids[0]} tapped`);
  await pip(ids[1]); await step('3-other-pip', `(3) ${ids[1]} tapped`);
  await onto(word('/^(Confirm|Confirmar)$/'), 'Confirm'); await sleep(1200); await game('(4) confirmed'); await shot('4-confirmed');

  const two = async (k, lands, taps) => {
    say(`== ${size} {2}: Seer's Lantern, ${lands.join(' ')} floating`);
    await open('mana'); await float(lands); await use("Seer's Lantern", ['/[Ss]cry|\\{2\\}|^\\S*\\s*Use/', '/[Ss]cry/'], k);
    await step(`${k}-open`, `(${k}) open`);
    for (const [n, i] of taps.entries()) {
      await pip(i); await step(`${k}-tap-${n + 1}`, `(${k}) tap ${n + 1}, ${i}`);
      if (n === 0 && taps.length > 2) { await onto(word('/^(Confirm|Confirmar)$/'), 'Confirm at one of two'); await look('after that click'); }
    }
    await onto(word('/^(Confirm|Confirmar)$/'), 'Confirm'); await sleep(1200); await game(`(${k}) confirmed`); await shot(`${k}-confirmed`);
  };
  await two('5', ['Forest', 'Plains', 'Swamp'], ['W0', 'B0', 'G0']);
  await two('6', ['Forest', 'Plains', 'Plains'], ['W1', 'G0']);
}
