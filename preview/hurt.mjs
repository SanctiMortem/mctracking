/** PREVIEW ONLY. A hurt token and its pile (`--only lane --scenes hurt`): hpA on two boards, hpB attacking; one frame each, and every card's width and what of it is out of sight. */
import fs from 'node:fs'; import path from 'node:path';
const PAGE = `(()=>{const n=(x)=>Math.round(x*10)/10,R=(e)=>{const r=e.getBoundingClientRect();return[n(r.x),n(r.y),n(r.width),n(r.height)]},T=(e)=>(e?.innerText??'').replace(/\\s+/g,' ').trim(),name=(i)=>__tp.view.defs[__tp.view.cards[i]?.defId]?.name??i;
  const boxOf=(s)=>{const e=document.querySelector('[data-testid="'+s+'"]');return e?R(e):null};
  /** How much of it shows inside every box that clips it, and the screen. */
  const hidden=(e)=>{const r=e.getBoundingClientRect();let l=Math.max(0,r.left),t=Math.max(0,r.top),x=Math.min(innerWidth,r.right),b=Math.min(innerHeight,r.bottom);for(let p=e.parentElement;p&&p!==document.body;p=p.parentElement){const c=getComputedStyle(p);if(c.overflowX!=='visible'||c.overflowY!=='visible'){const q=p.getBoundingClientRect();l=Math.max(l,q.left);t=Math.max(t,q.top);x=Math.min(x,q.right);b=Math.min(b,q.bottom)}}return Math.round(100*(1-Math.max(0,x-l)*Math.max(0,b-t)/(r.width*r.height)))};
  const board=(s)=>{const seen=new Set();return __tp.view.players[s].zones.battlefield.map((i)=>[i,__tp.elementOf(i)]).filter(([,e])=>e&&!seen.has(e)&&seen.add(e)&&e.getBoundingClientRect().width).map(([i,e])=>{const im=e.querySelector('img')??e;return{i,who:name(i),at:R(im),t:T(e),hidden:hidden(im)}}).sort((a,b)=>a.at[1]-b.at[1]||a.at[0]-b.at[0])};
  const lane=[...document.querySelectorAll('[data-testid^="stage-card-"]')].filter((e)=>e.getBoundingClientRect().width).map((e)=>{const i=e.dataset.testid.slice(11).split('@')[0],im=e.querySelector('img')??e;return{i,who:name(i),by:__tp.view.cards[i]?.controller,at:R(im),t:T(e),hidden:hidden(im)}});
  return{mine:board(0),ana:board(1),lane,panes:{mine:boxOf('pane-mine'),theirs:boxOf('pane-theirs')}}})()`;
export async function hurt({ size, ev, send, say, sleep, start, out, taken }) {
  const tag = process.env.STORY_TAG ?? 'x';
  for (const m of ['hpA', 'hpB']) {
    await start(m); await sleep(1800); const f = path.join(out, `show-${tag}-${m === 'hpA' ? 'hurtA' : 'hurtB'}-${size}.png`);
    fs.writeFileSync(f, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); taken.push(f);
    const x = await ev(PAGE); say(`HURT ${tag} ${m} ${size}:`, await ev('__tp.where()'), JSON.stringify(x.panes));
    for (const k of ['mine', 'ana', 'lane']) {
      const rows = {}; for (const c of x[k]) (rows[`${k === 'lane' ? c.by + ' ' : ''}${Math.round(c.at[1])}`] ??= []).push(c);
      for (const [y, l] of Object.entries(rows)) console.log(`    ${k} y ${y}: ${l.length} cards, wide ${[...new Set(l.map((c) => c.at[2]))].join('/')}, from ${Math.min(...l.map((c) => c.at[0]))} to ${Math.max(...l.map((c) => c.at[0] + c.at[2]))}: ${l.map((c) => `${c.who}${/Zombie/.test(c.who) ? ' "' + c.t + '" at ' + c.at : ''}${c.hidden ? ' HIDDEN ' + c.hidden + '%' : ''}`).join(', ')}`);
    }
    fs.writeFileSync(f.replace('.png', '.json'), JSON.stringify(x));
  }
}
