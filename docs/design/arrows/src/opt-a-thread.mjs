/**
 * Arrows for combat and damage, direction "The thread": one pale hairline draws itself from what deals the damage to
 * what takes it, along a gentle curve, and ends in a small leaf. Red is kept for the harm itself: the small serif
 * number where it lands and, for a creature that dies of it, a fine red frame around the card and a small dagger.
 */
import { card } from './kit.mjs';

export default [{
  id: 'a-thread', piece: 'arrow', name: 'The thread',
  idea: 'A single pale hairline, faint where it starts and clear where it lands, draws itself in one quick stroke along a gentle curve and ends in a tiny leaf. Only the harm is red: a small serif number where it lands, and a fine red frame with a small dagger on a creature that dies of it.',
  loop: 7000,
  css: `
.o-a-thread .th-out{--th:color-mix(in srgb,var(--tx) 78%,var(--g))}
.o-a-thread .th-out svg{position:absolute;left:0;top:0;overflow:visible}
/* the thread: a soft dark bed under it so it reads over any card, then the hairline itself */
.o-a-thread .th-un{fill:none;stroke:var(--bg);stroke-width:3.4;stroke-opacity:.42;stroke-dasharray:1;stroke-dashoffset:1}
.o-a-thread .th-ln{fill:none;stroke-width:1.1;stroke-dasharray:1;stroke-dashoffset:1}
.o-a-thread .th-s0{stop-color:var(--th);stop-opacity:.26}
.o-a-thread .th-s1{stop-color:var(--th);stop-opacity:1}
.o-a-thread .th-kn{fill:var(--bg);stroke:var(--th);stroke-width:.9;opacity:0}
.o-a-thread .th-hd{fill:var(--th);opacity:0;transform-box:fill-box;transform-origin:100% 50%}
/* the harm: the only red */
.o-a-thread .th-n{opacity:0}
.o-a-thread .th-n text{font:700 13.5px/1 NS;fill:var(--r);paint-order:stroke;stroke:var(--bg);stroke-width:3.2px;stroke-linejoin:round;text-anchor:middle;dominant-baseline:central}
.o-a-thread .th-dg{fill:var(--r);stroke:var(--bg);stroke-width:2.4px;paint-order:stroke;stroke-linejoin:round}
.o-a-thread .th-rg{fill:none;stroke:var(--r);stroke-width:1;stroke-dasharray:1;stroke-dashoffset:1}
/* the spell: its small card, hung under the player who cast it */
.o-a-thread .th-sp{position:absolute;opacity:0}
.o-a-thread .th-sp .cd{box-shadow:0 0 0 1px var(--bd2),0 2px 6px rgba(0,0,0,.55)}

.o-a-thread.play .th-out{animation:a-thread-out var(--th-t,4s) linear both}
.o-a-thread.play .th-un,.o-a-thread.play .th-ln{animation:a-thread-draw .46s cubic-bezier(.3,.65,.2,1) both}
.o-a-thread.play .th-l{animation:a-thread-settle .7s ease-out both}
.o-a-thread.play .th-kn{animation:a-thread-kn .3s ease-out both}
.o-a-thread.play .th-hd{animation:a-thread-hd .34s cubic-bezier(.2,.9,.3,1.25) both}
.o-a-thread.play .th-n{animation:a-thread-n .4s cubic-bezier(.2,.8,.3,1) both}
.o-a-thread.play .th-rg{animation:a-thread-draw .55s cubic-bezier(.4,.1,.3,1) both}
.o-a-thread.play .th-sp{animation:a-thread-sp .32s ease-out both}

@keyframes a-thread-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes a-thread-settle{from{opacity:1}to{opacity:var(--th-o,.74)}}
@keyframes a-thread-kn{from{opacity:0}to{opacity:.8}}
@keyframes a-thread-hd{from{opacity:0;transform:scale(.2)}to{opacity:1;transform:none}}
@keyframes a-thread-n{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}
@keyframes a-thread-sp{from{opacity:0;transform:translateY(-5px) scale(.94)}to{opacity:1;transform:none}}
@keyframes a-thread-out{0%,87%{opacity:1}100%{opacity:0}}
`,
  cases: { one: {}, three: {}, trade: {}, spell: { over: `<div class="th-sp">${card('bolt', 30)}</div>` } },
  mount(ph, kase, h) {
    const NS = 'http://www.w3.org/2000/svg';
    const lay = h.layer();
    lay.setAttribute('class', 'lay th-out');
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('width', h.tb.clientWidth); svg.setAttribute('height', h.tb.clientHeight);
    lay.appendChild(svg);
    const uid = 'th' + Math.random().toString(36).slice(2, 8);
    const PLAYERS = ['you', 'ana', 'beto', 'caro'];
    const f = (n) => Math.round(n * 10) / 10;

    // everything a thread should keep off: the cards, the players' boxes
    const walls = [...ph.querySelectorAll('.tb .cd'), ...ph.querySelectorAll('.ch'), ph.querySelector('.me')].filter(Boolean).map((e) => ({ e, b: h.box(e) }));

    // the spell's small card, under the box of the player who cast it
    let spell = null;
    const sp = h.hits.find((x) => x.from === 'spell');
    if (sp) {
      const c = h.end(sp.by), w = 30, hh = 42;
      const el = ph.querySelector('.th-sp');
      el.style.left = f(c.cx - w / 2) + 'px'; el.style.top = f(c.y + c.h + 5) + 'px';
      lay.appendChild(el);
      const r = h.box(el.firstElementChild || el);
      spell = r && r.w ? r : { x: c.cx - w / 2, y: c.y + c.h + 5, w, h: hh, cx: c.cx, cy: c.y + c.h + 5 + hh / 2 };
    }
    const t0 = spell ? 320 : 60;

    // where a ray from a box's centre towards a point leaves the box (a few points off its edge)
    const leave = (b, to, pad) => {
      const dx = to.x - b.cx, dy = to.y - b.cy, s = 1 / Math.max(Math.abs(dx) / (b.w / 2 + pad), Math.abs(dy) / (b.h / 2 + pad), 1e-6);
      return { x: b.cx + dx * s, y: b.cy + dy * s };
    };
    // a player's box is small: the thread lands under its bottom edge, clear of the life total and of the round corners
    // (the number sits in the free corner of the box, under the life total; under your own pill, beside the leaf)
    const land = (b, to, key) => (key === 'you' ? { x: b.cx - 7, y: b.y + b.h + 4.5 } : { x: b.x + b.w - 13, y: b.y + b.h + 4.5 });
    const numAt = (b, key) => (key === 'you' ? { x: b.cx + 8, y: b.y + b.h + 10 } : { x: b.x + b.w - 13, y: b.y + b.h - 10 });
    const at = (A, C, B, t) => ({ x: (1 - t) * (1 - t) * A.x + 2 * t * (1 - t) * C.x + t * t * B.x, y: (1 - t) * (1 - t) * A.y + 2 * t * (1 - t) * C.y + t * t * B.y });
    const inside = (p, b, m) => p.x > b.x - m && p.x < b.x + b.w + m && p.y > b.y - m && p.y < b.y + b.h + m;

    const drawn = [];   // the threads already placed (their points), so the next keeps its distance
    const nums = [];    // the numbers already placed
    const bows = {};    // which way a pair bows
    const build = (hit, sgnForced) => {
      const a = hit.from === 'spell' ? spell : h.end(hit.from), b = h.end(hit.to);
      const toPlayer = PLAYERS.includes(hit.to);
      const dx = b.cx - a.cx, dy = b.cy - a.cy, len = Math.hypot(dx, dy) || 1, nx = dy / len, ny = -dx / len;
      const mid = { x: (a.cx + b.cx) / 2, y: (a.cy + b.cy) / 2 };
      const paired = h.hits.some((x) => x.from === hit.to && x.to === hit.from);
      let best = null;
      for (const fr of paired ? [0.07, 0.1] : [0.06, 0.11, 0.17, 0.24]) for (const sg of sgnForced ? [sgnForced] : [1, -1]) {
        const o = sg * Math.min(paired ? 20 : 48, Math.max(paired ? 12 : 9, fr * len));
        const C = { x: mid.x + nx * o, y: mid.y + ny * o };
        const A = leave(a, C, 3.5), B = toPlayer ? land(b, C, hit.to) : leave(b, C, 3.5);
        const pts = []; for (let i = 0; i <= 28; i++) pts.push(at(A, C, B, i / 28));
        let cost = Math.abs(o) * 0.02;
        for (const p of pts) {
          for (const w of walls) if (w.b !== a && !(Math.abs(w.b.x - a.x) < 0.5 && Math.abs(w.b.y - a.y) < 0.5) && !(Math.abs(w.b.x - b.x) < 0.5 && Math.abs(w.b.y - b.y) < 0.5) && inside(p, w.b, 1)) cost += 1;
          for (const d of drawn) for (const q of d) if (Math.abs(q.x - p.x) < 7 && Math.abs(q.y - p.y) < 7) { cost += 0.12; break; }
        }
        if (!best || cost < best.cost) best = { cost, A, B, C, sg, pts };
      }
      return best;
    };

    let last = 0;
    h.hits.forEach((hit, i) => {
      const pairKey = [hit.from, hit.to].sort().join('|');
      const p = build(hit, bows[pairKey]);
      bows[pairKey] = p.sg; drawn.push(p.pts);
      const { A, B, C } = p;
      const delay = t0 + i * 270, landAt = delay + 460;
      last = Math.max(last, landAt);
      const ms = (n) => `style="animation-delay:${Math.round(n)}ms"`;
      const d = `M${f(A.x)} ${f(A.y)}Q${f(C.x)} ${f(C.y)} ${f(B.x)} ${f(B.y)}`;
      // the direction the thread arrives in, and the outer side of its bow
      let tx = B.x - C.x, ty = B.y - C.y; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      const ang = Math.atan2(ty, tx) * 180 / Math.PI;
      const dx = B.x - A.x, dy = B.y - A.y, cross = dx * (C.y - A.y) - dy * (C.x - A.x);
      let side = cross > 0 ? -1 : 1;                       // normal (−ty, tx) × side points away from the bow's inside
      // the number: beside the leaf, on the outer side, a little back from the target; never on another number or a life total
      const spot = (sd, back) => ({ x: B.x - tx * back + -ty * sd * 10.5, y: B.y - ty * back + tx * sd * 10.5 });
      const bad = (q) => nums.some((n) => Math.abs(n.x - q.x) < 17 && Math.abs(n.y - q.y) < 15);
      let N = spot(side, 9);
      if (PLAYERS.includes(hit.to)) N = numAt(h.end(hit.to), hit.to);
      else {
        // first choice: clear of the other numbers and of every card; failing that, clear of the other numbers
        const tries = [[side, 9], [-side, 9], [side, 15], [-side, 15], [side, 21], [-side, 21]].map(([sd, back]) => spot(sd, back)).filter((q) => !bad(q));
        N = tries.find((q) => !walls.some((w) => inside(q, w.b, 4))) || tries[0] || N;
      }
      nums.push(N);
      const digits = String(hit.n).length, dgx = N.x + 3.6 * digits + 5.2;
      let ring = '';
      if (hit.lethal && !PLAYERS.includes(hit.to)) {
        const el = h.card(hit.to), tb = h.end(hit.to);
        const rr = (parseFloat(getComputedStyle(el).borderTopLeftRadius) || 3) + 1.5;
        ring = `<rect class="th-rg" pathLength="1" x="${f(tb.x - 1.5)}" y="${f(tb.y - 1.5)}" width="${f(tb.w + 3)}" height="${f(tb.h + 3)}" rx="${f(rr)}" ${ms(landAt - 60)}/>`;
      }
      const g = document.createElementNS(NS, 'g');
      g.innerHTML = `
<defs><linearGradient id="${uid}-${i}" gradientUnits="userSpaceOnUse" x1="${f(A.x)}" y1="${f(A.y)}" x2="${f(B.x)}" y2="${f(B.y)}"><stop class="th-s0" offset="0"/><stop class="th-s1" offset=".62"/></linearGradient></defs>
${ring}
<g class="th-l" style="animation-delay:${landAt}ms;--th-o:${h.hits.length > 2 ? 0.6 : 0.76}">
<path class="th-un" pathLength="1" d="${d}" ${ms(delay)}/>
<path class="th-ln" pathLength="1" d="${d}" stroke="url(#${uid}-${i})" ${ms(delay)}/>
<circle class="th-kn" cx="${f(A.x)}" cy="${f(A.y)}" r="1.7" ${ms(delay)}/>
<g transform="translate(${f(B.x)} ${f(B.y)}) rotate(${f(ang)})"><path class="th-hd" d="M0 0C-2.3-2-5.6-2.2-9 0C-5.6 2.2-2.3 2 0 0Z" ${ms(landAt - 120)}/></g>
</g>
<g class="th-n" ${ms(landAt - 70)}><text x="${f(N.x)}" y="${f(N.y)}">${hit.n}</text>${hit.lethal ? `<path class="th-dg" transform="translate(${f(dgx)} ${f(N.y - 0.5)})" d="M-.6-6.2H.6V-3.2H2.9V-2.1H.85L0 6.6L-.85-2.1H-2.9V-3.2H-.6Z"/>` : ''}</g>`;
      svg.appendChild(g);
    });
    // a moment, not furniture: about 2.5 s after the last one lands the whole thing goes
    lay.style.setProperty('--th-t', Math.round((last + 2500) / 0.87) + 'ms');
  },
}];
