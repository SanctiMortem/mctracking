/**
 * Arrows for combat and damage, direction "The quill stroke": each hit is one tapered stroke of a fine nib.
 * It starts as nothing at what deals the damage, swells to at most about 2.4 points and runs out to a needle point on
 * what takes it: the point is the head. It is written in one sweep in bright wet ink and dries to a pale gold (paler
 * than the gold of the buttons and the middle line, so it never reads as part of them); only the point turns red.
 * A hit that kills is red for its whole last half, struck through at the point with a tiny cross-stroke, and its number is red.
 */
import { card } from './kit.mjs';

export default [{
  id: 'a-quill', piece: 'arrow', name: 'The quill stroke',
  idea: 'Each hit is one pen stroke: it starts from nothing, swells a little and runs out to a needle point on what it hits, so there is no arrowhead, only the point. It is written in one quick sweep of pale gold ink and only its point turns red; a hit that kills runs red for its last half, gets a tiny cross-stroke at the point and a red number.',
  loop: 7000,
  css: `
.o-a-quill .q-out{position:absolute;inset:0;pointer-events:none}
.o-a-quill .q-out svg{position:absolute;left:0;top:0;overflow:visible}
/* the ink: a slim filled shape, shown through a mask whose centre line draws itself */
.o-a-quill .q-ink{stroke:var(--bg);stroke-opacity:.55;stroke-width:1.3;paint-order:stroke;stroke-linejoin:round}
.o-a-quill .q-wet{fill:var(--tx);opacity:0}
.o-a-quill .q-rv{fill:none;stroke:#fff;stroke-width:14;stroke-dasharray:1 2;stroke-dashoffset:1.02}
.o-a-quill .q-a{stop-color:color-mix(in srgb,var(--g) 38%,var(--tx))}
.o-a-quill .q-b{stop-color:var(--r)}
/* a kill: a tiny cross-stroke through the point */
.o-a-quill .q-x{fill:var(--r);stroke:var(--bg);stroke-opacity:.5;stroke-width:1;paint-order:stroke;opacity:0;transform-box:fill-box;transform-origin:center}
/* the number: small serif, no pill; a thin halo of the table's own dark keeps it readable on a card */
.o-a-quill .q-n{font:600 13px/1 NS;fill:var(--tx);stroke:var(--bg);stroke-width:3;stroke-opacity:.78;stroke-linejoin:round;paint-order:stroke;text-anchor:middle;dominant-baseline:central;opacity:0}
.o-a-quill .q-n.k{fill:var(--r)}
/* a spell's small card, hung under its caster */
.o-a-quill .q-sp{position:absolute;opacity:0}
.o-a-quill .q-sp .cd{display:block;box-shadow:0 1px 4px rgba(0,0,0,.5),0 0 0 1px color-mix(in srgb,var(--g) 45%,transparent)}

.o-a-quill.play .q-rv{animation:a-quill-draw .5s cubic-bezier(.3,0,.12,1) both}
.o-a-quill.play .q-wet{animation:a-quill-dry .9s ease-out both}
.o-a-quill.play .q-x{animation:a-quill-x .28s cubic-bezier(.2,.8,.3,1) both}
.o-a-quill.play .q-n{animation:a-quill-n .34s ease-out both}
.o-a-quill.play .q-h.s{animation:a-quill-soft .8s ease-in-out both}
.o-a-quill.play .q-sp{animation:a-quill-sp .3s ease-out both}
.o-a-quill.play .q-out{animation:a-quill-out 3.4s linear both}

@keyframes a-quill-draw{from{stroke-dashoffset:1.02}to{stroke-dashoffset:0}}
@keyframes a-quill-dry{0%{opacity:.95}45%{opacity:.95}100%{opacity:0}}
@keyframes a-quill-x{from{opacity:0;transform:scale(.2)}to{opacity:1;transform:none}}
@keyframes a-quill-n{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}
@keyframes a-quill-soft{0%{opacity:1}40%{opacity:.4}100%{opacity:1}}
@keyframes a-quill-sp{from{opacity:0;transform:translateY(-4px) scale(.94)}to{opacity:1;transform:none}}
@keyframes a-quill-out{0%,80%{opacity:1}100%{opacity:0}}
`,
  cases: { one: {}, three: {}, trade: {}, spell: { over: `<div class="q-sp">${card('bolt', 30)}</div>` } },
  mount(ph, kase, h) {
    const lay = h.layer();
    const out = document.createElement('div');
    out.className = 'q-out';
    lay.appendChild(out);
    const W = h.tb.clientWidth, H = h.tb.clientHeight;
    const uid = 'q' + Math.random().toString(36).slice(2, 8);
    const players = ['you', 'ana', 'beto', 'caro'];
    const r1 = (v) => Math.round(v * 10) / 10;

    // a spell: its small card hangs just under its caster's box, and the strokes start from it
    let spellBox = null;
    const sp = ph.querySelector('.q-sp');
    const spellHit = h.hits.find((x) => x.from === 'spell');
    if (sp && spellHit) {
      const c = h.end(spellHit.by);
      const x = c.cx - 15, y = c.y + c.h + 6;
      sp.style.left = x + 'px'; sp.style.top = y + 'px';
      out.appendChild(sp);
      spellBox = { x, y, w: 30, h: sp.offsetHeight || 42 };
      spellBox.cx = x + 15; spellBox.cy = y + spellBox.h / 2;
    }

    // where a box's edge is, seen from a point (a few points off the edge)
    const edge = (b, tx, ty, pad) => {
      const dx = tx - b.cx, dy = ty - b.cy, hw = b.w / 2 + pad, hh = b.h / 2 + pad;
      const s = Math.min(dx ? hw / Math.abs(dx) : 1e9, dy ? hh / Math.abs(dy) : 1e9);
      return { x: b.cx + dx * s, y: b.cy + dy * s };
    };

    let t0 = spellBox ? 260 : 0;
    const plan = h.hits.map((hit, i) => {
      const a = hit.from === 'spell' ? spellBox : h.end(hit.from), b = h.end(hit.to);
      const back = h.hits.findIndex((x) => x.from === hit.to && x.to === hit.from);
      const toPlayer = players.includes(hit.to);
      // a player's box is small: land on the middle of its lower edge, leaning a little towards where the hit comes from
      const p1 = toPlayer
        ? { x: b.cx + Math.max(-b.w * 0.22, Math.min(b.w * 0.22, (a.cx - b.cx) * 0.12)), y: b.y + b.h + 3 }
        : edge(b, a.cx, a.cy, 3.5);
      const p0 = edge(a, p1.x, p1.y, 2.5);
      return { hit, i, back, toPlayer, p0, p1 };
    });

    // what a number must not sit on: every card, the boxes of the top row, the labels, the handle of the middle line
    const walls = [...ph.querySelectorAll('.tb .cd,.hd .ch,.hd .me,.tb .sp i,.tb .tl,.tb .nm')].map((el) => h.box(el));
    if (spellBox) walls.push(spellBox);

    let svg = `<svg width="${W}" height="${H}"><defs>`;
    let body = '';
    let last = 0;
    plan.forEach((p, i) => {
      let { p0, p1 } = p;
      let dx = p1.x - p0.x, dy = p1.y - p0.y, L = Math.hypot(dx, dy) || 1;
      let ux = dx / L, uy = dy / L;
      // its own left, as it travels
      const nx = uy, ny = -ux;
      const pair = p.back >= 0;
      // two creatures hitting each other: each stroke keeps to its own left, so the two lie apart like a lens
      let side = 1;
      if (pair) { p0 = { x: p0.x + nx * 4.5, y: p0.y + ny * 4.5 }; p1 = { x: p1.x + nx * 4.5, y: p1.y + ny * 4.5 }; }
      else side = dx * dy < 0 ? -1 : 1; // sweep out first, arrive straight
      const bow = (pair ? Math.min(8, L * 0.12) : Math.min(18, L * 0.075)) * side;
      const c1 = { x: p0.x + ux * L * 0.3 + nx * bow * 1.5, y: p0.y + uy * L * 0.3 + ny * bow * 1.5 };
      const c2 = { x: p0.x + ux * L * 0.72 + nx * bow * 0.55, y: p0.y + uy * L * 0.72 + ny * bow * 0.55 };
      const P = (t) => { const m = 1 - t; return { x: m * m * m * p0.x + 3 * m * m * t * c1.x + 3 * m * t * t * c2.x + t * t * t * p1.x, y: m * m * m * p0.y + 3 * m * m * t * c1.y + 3 * m * t * t * c2.y + t * t * t * p1.y }; };
      const D = (t) => { const m = 1 - t; const x = 3 * m * m * (c1.x - p0.x) + 6 * m * t * (c2.x - c1.x) + 3 * t * t * (p1.x - c2.x), y = 3 * m * m * (c1.y - p0.y) + 6 * m * t * (c2.y - c1.y) + 3 * t * t * (p1.y - c2.y); const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };
      // the nib: nothing, a swell a third of the way along, then a long run out to the point
      // (a hairline all the way, with one calligraphic swell of at most about 2.4 points)
      const wMax = Math.max(1.5, Math.min(2.4, L / 55));
      const prof = (t) => Math.pow(t, 1.1) * Math.pow(1 - t, 1.7);
      const peak = prof(1.1 / 2.8);
      const half = (t) => (wMax / 2 - 0.3) * prof(t) / peak + 0.3 * Math.min(1, t * 6) * Math.min(1, (1 - t) * 14);
      const N = 44, up = [], dn = [];
      for (let k = 1; k < N; k++) { const t = k / N, q = P(t), d = D(t), w = half(t); up.push(`${r1(q.x + d.y * w)} ${r1(q.y - d.x * w)}`); dn.unshift(`${r1(q.x - d.y * w)} ${r1(q.y + d.x * w)}`); }
      const shape = `M${r1(p0.x)} ${r1(p0.y)}L${up.join('L')}L${r1(p1.x)} ${r1(p1.y)}L${dn.join('L')}Z`;
      const centre = `M${r1(p0.x)} ${r1(p0.y)}C${r1(c1.x)} ${r1(c1.y)} ${r1(c2.x)} ${r1(c2.y)} ${r1(p1.x)} ${r1(p1.y)}`;
      const lethal = !!p.hit.lethal;

      // when: one after another; the blow that comes back follows its partner closely
      const prev = plan[i - 1];
      const delay = i === 0 ? t0 : prev && prev.back === i ? t0 + 170 : t0 + 270;
      t0 = delay;
      const dur = Math.round(Math.max(380, Math.min(620, 340 + L * 0.6)));
      const land = delay + dur;
      last = Math.max(last, land);
      p.delay = delay;

      const g = `${uid}g${i}`, m = `${uid}m${i}`;
      svg += `<linearGradient id="${g}" gradientUnits="userSpaceOnUse" x1="${r1(p0.x)}" y1="${r1(p0.y)}" x2="${r1(p1.x)}" y2="${r1(p1.y)}"><stop offset="0" class="q-a"/><stop offset="${lethal ? 0.46 : 0.72}" class="q-a"/><stop offset="${lethal ? 0.84 : 0.95}" class="q-b"/></linearGradient>`
        + `<mask id="${m}" maskUnits="userSpaceOnUse" x="-60" y="-260" width="${W + 120}" height="${H + 520}"><path class="q-rv" pathLength="1" d="${centre}" style="animation-delay:${delay}ms;animation-duration:${dur}ms"/></mask>`;

      // the number: just beside the point, on the stroke's outer side, a step back from what it hits
      // (of the places beside the point, the first that lies on no card, no box and no other number)
      const e = D(1), s = pair ? 1 : side;
      const nw = 9 * String(p.hit.n).length + 3, nh = 13;
      let tx = 0, ty = 0, best = 1e9;
      for (const backOff of [10, 16, 23]) for (const sd of [s, -s]) {
        const x = p1.x - e.x * backOff + e.y * 9.5 * sd, y = p1.y - e.y * backOff - e.x * 9.5 * sd;
        let sc = 0;
        for (const o of walls) { const ox = Math.min(x + nw / 2, o.x + o.w) - Math.max(x - nw / 2, o.x), oy = Math.min(y + nh / 2, o.y + o.h) - Math.max(y - nh / 2, o.y); if (ox > 0 && oy > 0) sc += ox * oy * (o.n ? 6 : 1); }
        if (sc < best - 0.5) { best = sc; tx = x; ty = y; }
      }
      walls.push({ x: tx - nw / 2 - 2, y: ty - nh / 2 - 2, w: nw + 4, h: nh + 4, n: 1 });
      // a kill: a tiny tapered cross-stroke through the point
      let cross = '';
      if (lethal) {
        const q = P(0.955), a = Math.atan2(e.y, e.x) + 1.12, cx = Math.cos(a), cy = Math.sin(a), l = 5.2, w = 0.75;
        cross = `<path class="q-x" style="animation-delay:${land - 90}ms" d="M${r1(q.x - cx * l)} ${r1(q.y - cy * l)}L${r1(q.x + cy * w)} ${r1(q.y - cx * w)}L${r1(q.x + cx * l)} ${r1(q.y + cy * l)}L${r1(q.x - cy * w)} ${r1(q.y + cx * w)}Z"/>`;
      }
      const next = plan[i + 1];
      const soft = next && p.back !== i + 1;
      body += `<g class="q-h${soft ? ' s' : ''}" data-i="${i}">`
        + `<g mask="url(#${m})"><path class="q-ink" fill="url(#${g})" d="${shape}"/><path class="q-wet" d="${shape}" style="animation-delay:${delay}ms;animation-duration:${dur + 520}ms"/></g>`
        + cross
        + `<text class="q-n${lethal ? ' k' : ''}" x="${r1(tx)}" y="${r1(ty)}" style="animation-delay:${land - 110}ms">${p.hit.n}</text></g>`;
    });
    svg += `</defs>${body}</svg>`;
    out.insertAdjacentHTML('beforeend', svg);
    // an earlier stroke softens while the next one is being written, then comes back
    out.querySelectorAll('.q-h.s').forEach((el) => { const n = plan[+el.dataset.i + 1]; el.style.animationDelay = n.delay + 'ms'; });
    // the arrows are a moment: about 2.5 s after the last one lands they are gone
    out.style.animationDuration = Math.round((last + 2100) / 0.8) + 'ms';
  },
}];
