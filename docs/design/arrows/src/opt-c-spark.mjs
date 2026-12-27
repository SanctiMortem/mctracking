/**
 * Arrows for combat and damage, direction "The spark and its trace": a small point of light leaves what deals the
 * damage and flies to what takes it along a gentle arc; the hairline it leaves behind grows brighter toward its end
 * and closes in a minute chevron, so the still picture reads "from here to there". Where it lands a fine ring opens
 * once: it fades when the hit is survived, and stays as a thin red circle with a small dagger when it kills.
 */
import { card } from './kit.mjs';

export default [{
  id: 'a-spark', piece: 'arrow', name: 'The spark',
  idea: 'A small spark of light flies from the attacker to what it hits and leaves a hairline of gold behind it, faint where it started and brighter where it ends in a tiny arrowhead. Where it lands a fine ring opens once and the number appears beside it: the ring fades if the creature lives, and stays as a thin red circle with a small dagger if it dies.',
  loop: 7000,
  css: `
.o-a-spark{--sk:color-mix(in srgb,var(--g) 62%,var(--tx))}
.o-a-spark .sk-svg{position:absolute;left:0;top:0;overflow:visible}
.o-a-spark .sk-src{position:absolute;opacity:0}
.o-a-spark .sk-src .cd{box-shadow:0 1px 4px rgba(0,0,0,.5)}
.o-a-spark .sk-un,.o-a-spark .sk-tr,.o-a-spark .sk-sp,.o-a-spark .sk-ha,.o-a-spark .sk-tl{fill:none;stroke-linecap:round;stroke-dasharray:1;stroke-dashoffset:1}
.o-a-spark .sk-un{stroke:var(--bg);stroke-width:3;stroke-opacity:.42}
.o-a-spark .sk-tr{stroke-width:1}
.o-a-spark .sk-sp{stroke:var(--tx);stroke-width:2.6;stroke-dasharray:0 2;stroke-dashoffset:0;opacity:0}
.o-a-spark .sk-ha{stroke:var(--sk);stroke-width:9;stroke-opacity:.22;stroke-dasharray:0 2;stroke-dashoffset:0;opacity:0}
.o-a-spark .sk-tl{stroke:var(--sk);stroke-width:1.5;stroke-dasharray:.12 2;stroke-dashoffset:.12;opacity:0}
.o-a-spark .sk-st{fill:var(--sk);opacity:0}
.o-a-spark .sk-hd{fill:none;stroke:var(--sk);stroke-width:1;stroke-linecap:round;stroke-linejoin:round;opacity:0}
.o-a-spark .sk-rg{fill:none;stroke:var(--r);stroke-width:.9;opacity:0;transform-box:fill-box;transform-origin:center}
.o-a-spark .sk-rg.dead{fill:color-mix(in srgb,var(--bg) 62%,transparent)}
.o-a-spark .sk-dg{fill:none;stroke:var(--r);stroke-width:1;stroke-linecap:round;opacity:0;transform-box:fill-box;transform-origin:center}
.o-a-spark .sk-n{font:600 13.5px/1 NS;fill:var(--r);text-anchor:middle;dominant-baseline:central;paint-order:stroke;stroke:var(--bg);stroke-width:3px;stroke-opacity:.78;stroke-linejoin:round;opacity:0}
.o-a-spark .sk-n.soft{font-weight:400;fill:color-mix(in srgb,var(--r) 72%,var(--tx))}

.o-a-spark.play .sk-out{animation:a-spark-out .55s ease-in both}
.o-a-spark.play .sk-src{animation:a-spark-in .3s ease-out both}
.o-a-spark.play .sk-un{animation:a-spark-draw .56s cubic-bezier(.5,0,.2,1) both}
.o-a-spark.play .sk-tr{animation:a-spark-trace 1.5s cubic-bezier(.5,0,.2,1) both}
.o-a-spark.play .sk-sp,.o-a-spark.play .sk-ha{animation:a-spark-fly .56s cubic-bezier(.5,0,.2,1) both}
.o-a-spark.play .sk-tl{animation:a-spark-tail .56s cubic-bezier(.5,0,.2,1) both}
.o-a-spark.play .sk-st{animation:a-spark-st .3s ease-out both}
.o-a-spark.play .sk-hd{animation:a-spark-hd .3s ease-out both}
.o-a-spark.play .sk-rg{animation:a-spark-pulse .6s cubic-bezier(.2,.7,.3,1) both}
.o-a-spark.play .sk-rg.dead{animation:a-spark-ring .45s cubic-bezier(.2,.8,.3,1) both}
.o-a-spark.play .sk-dg{animation:a-spark-dg .35s ease-out both}
.o-a-spark.play .sk-n{animation:a-spark-n .4s ease-out both}

@keyframes a-spark-out{from{opacity:1}to{opacity:0}}
@keyframes a-spark-in{from{opacity:0;transform:translateY(-5px) scale(.94)}to{opacity:1;transform:none}}
@keyframes a-spark-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes a-spark-trace{0%{stroke-dashoffset:1;opacity:1}37.4%{stroke-dashoffset:0;opacity:1}100%{stroke-dashoffset:0;opacity:.72}}
@keyframes a-spark-fly{0%{stroke-dashoffset:0;opacity:0}14%{opacity:1}84%{opacity:1}100%{stroke-dashoffset:-1;opacity:0}}
@keyframes a-spark-tail{0%{stroke-dashoffset:.12;opacity:0}16%{opacity:.85}80%{opacity:.85}100%{stroke-dashoffset:-.88;opacity:0}}
@keyframes a-spark-st{from{opacity:0}to{opacity:.55}}
@keyframes a-spark-hd{from{opacity:0}to{opacity:1}}
@keyframes a-spark-pulse{0%{opacity:0;transform:scale(.25)}25%{opacity:.85}100%{opacity:0;transform:scale(1.7)}}
@keyframes a-spark-ring{from{opacity:0;transform:scale(1.9)}to{opacity:1;transform:none}}
@keyframes a-spark-dg{from{opacity:0;transform:scale(.5)}to{opacity:1;transform:none}}
@keyframes a-spark-n{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}
`,
  cases: { one: {}, three: {}, trade: {}, spell: { over: `<div class="sk-src">${card('bolt', 30)}</div>` } },
  mount(ph, kase, h) {
    const NS = 'http://www.w3.org/2000/svg';
    const uid = 'sk' + Math.random().toString(36).slice(2, 8);
    const lay = h.layer();
    lay.setAttribute('class', 'lay sk-out');
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'sk-svg'); svg.setAttribute('width', h.tb.clientWidth); svg.setAttribute('height', h.tb.clientHeight);
    lay.appendChild(svg);
    const r1 = (v) => Math.round(v * 10) / 10;
    const players = ['you', 'ana', 'beto', 'caro'];

    // a spell: its small card, hung just under the box of who cast it
    let spellBox = null, t0 = 0;
    const sp = h.hits.find((x) => x.from === 'spell');
    if (sp) {
      const cb = h.end(sp.by);
      const el = ph.querySelector('.sk-src');
      lay.appendChild(el);
      el.style.left = r1(cb.cx - el.offsetWidth / 2) + 'px'; el.style.top = r1(cb.y + cb.h + 5) + 'px';
      spellBox = h.box(el);
      t0 = 320;
    }

    // where a ray from a box's centre toward a point leaves the box (a few points off its edge)
    const edge = (b, p, pad) => {
      const dx = p.x - b.cx, dy = p.y - b.cy;
      const t = Math.min(Math.abs(dx) > .01 ? (b.w / 2 + pad) / Math.abs(dx) : 1e9, Math.abs(dy) > .01 ? (b.h / 2 + pad) / Math.abs(dy) : 1e9);
      return { x: b.cx + dx * t, y: b.cy + dy * t };
    };

    const STEP = 330, FLY = 560;
    let html = '', last = 0;
    h.hits.forEach((hit, i) => {
      const A = hit.from === 'spell' ? spellBox : h.end(hit.from), B = h.end(hit.to);
      if (!A || !B) return;
      const toPlayer = players.includes(hit.to);
      const both = h.hits.some((o) => o.from === hit.to && o.to === hit.from);
      const dx = B.cx - A.cx, dy = B.cy - A.cy, dist = Math.hypot(dx, dy) || 1;
      // the bow: always to the left of the way it travels, so a pair that trades opens like a lens; lines that run
      // mostly sideways bow upward-left the same way, never into each other
      const bow = Math.max(10, Math.min(34, dist * (both ? .2 : .13)));
      const nx = dy / dist, ny = -dx / dist;
      const c = { x: (A.cx + B.cx) / 2 + nx * bow, y: (A.cy + B.cy) / 2 + ny * bow };
      // a line that runs flat along the top row comes up to the box from underneath, never along the boxes' edge
      if (toPlayer) c.y = Math.max(c.y, B.y + B.h + 14);
      // on a player the line lands on the bottom edge of their box, in the clear strip under the top row
      const E = toPlayer ? { x: Math.max(B.x + 13, Math.min(B.x + B.w - 13, B.cx + (c.x - B.cx) * .25)), y: B.y + B.h + 4 } : edge(B, c, 3);
      const S = edge(A, c, 3);
      const tl = Math.hypot(E.x - c.x, E.y - c.y) || 1, tx = (E.x - c.x) / tl, ty = (E.y - c.y) / tl;
      const ang = Math.atan2(ty, tx) * 180 / Math.PI;
      const d = `M${r1(S.x)} ${r1(S.y)}Q${r1(c.x)} ${r1(c.y)} ${r1(E.x)} ${r1(E.y)}`;
      const t = t0 + i * STEP, land = t + FLY - 60;
      last = Math.max(last, land);
      const dl = (ms) => `style="animation-delay:${ms}ms"`;
      const g = `${uid}-${i}`;
      // the ring: on the target, just past the line's end (on a player's box it sits on the edge, clear of the total)
      const rr = Math.min(hit.lethal ? 7 : 5.5, B.w * .23);
      const R = { x: E.x + tx * (toPlayer ? 0 : rr + .5), y: E.y + ty * (toPlayer ? 0 : rr + .5) };
      // the number: beside the line's end, on the outer side of its bow
      let px = -ty, py = tx; if (px * nx + py * ny < 0) { px = -px; py = -py; }
      const N = toPlayer ? { x: E.x + (tx > 0 ? 11 : -11), y: B.y + B.h + 10 } : { x: E.x - tx * 8 + px * 11, y: E.y - ty * 8 + py * 11 };
      html += `<defs><linearGradient id="${g}" gradientUnits="userSpaceOnUse" x1="${r1(S.x)}" y1="${r1(S.y)}" x2="${r1(E.x)}" y2="${r1(E.y)}"><stop offset="0" style="stop-color:var(--sk);stop-opacity:.34"/><stop offset=".55" style="stop-color:var(--sk);stop-opacity:.72"/><stop offset="1" style="stop-color:var(--sk);stop-opacity:1"/></linearGradient></defs>`
        + `<path class="sk-un" pathLength="1" d="${d}" ${dl(t)}/>`
        + `<path class="sk-tr" pathLength="1" d="${d}" stroke="url(#${g})" ${dl(t)}/>`
        + `<circle class="sk-st" cx="${r1(S.x)}" cy="${r1(S.y)}" r="1.1" ${dl(t)}/>`
        + `<path class="sk-hd" d="M-4.2 -2.6L0 0L-4.2 2.6" transform="translate(${r1(E.x)} ${r1(E.y)}) rotate(${r1(ang)})" ${dl(land)}/>`
        + `<circle class="sk-rg${hit.lethal ? ' dead' : ''}" cx="${r1(R.x)}" cy="${r1(R.y)}" r="${rr}" ${dl(land)}/>`
        + (hit.lethal ? `<path class="sk-dg" d="M0 -4.2V4.4M-2.3 -1.5H2.3" transform="translate(${r1(R.x)} ${r1(R.y)})" ${dl(land + 180)}/>` : '')
        + `<text class="sk-n${hit.lethal || toPlayer ? '' : ' soft'}" x="${r1(N.x)}" y="${r1(N.y)}" ${dl(land + 60)}>${hit.n}</text>`
        + `<path class="sk-tl" pathLength="1" d="${d}" ${dl(t)}/><path class="sk-ha" pathLength="1" d="${d}" ${dl(t)}/><path class="sk-sp" pathLength="1" d="${d}" ${dl(t)}/>`;
    });
    svg.innerHTML = html;
    // the arrows are a moment: gone about 2.5 s after the last one lands
    lay.style.animationDelay = (last + 2500) + 'ms';
  },
}];
