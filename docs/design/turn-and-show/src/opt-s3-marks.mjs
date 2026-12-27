/**
 * The live show, direction "small marks": the board is left alone. Each card involved wears a small seal on its corner
 * (a dagger: it will be destroyed; a star: the thing doing it) and one slim line of serif type resting on the middle line
 * says it as a sentence with the same two seals in it, so the eye matches the seal in the words to the seal on the card.
 */
import { card } from './kit.mjs';

const DAGGER = '<circle cx="8" cy="1.900" r="1.250"/><rect x="7.250" y="2.400" width="1.500" height="3"/><rect x="3.700" y="4.800" width="8.600" height="2" rx="1"/><path d="M6.300 6.600h3.400L8 15.200z"/>';
const STAR = '<path d="M8 1.200C8.500 5.600 10.400 7.500 14.800 8 10.400 8.500 8.500 10.400 8 14.800 7.500 10.400 5.600 8.500 1.200 8 5.600 7.500 7.500 5.600 8 1.200z"/>';
/** A mark: `x` the dagger (will be destroyed / died), `a` the star (the thing acting). The shape itself, with a thin dark edge so it reads on any picture. */
const seal = (k) => { const g = k === 'x' ? DAGGER : STAR; return `<svg class="mk-sl mk-${k}" viewBox="0 0 16 16"><g class="mk-e">${g}</g><g class="mk-f">${g}</g></svg>`; };
const strip = (one, two) => `<div class="mk-st"><div class="mk-s1">${one}</div>${two ? `<div class="mk-s2">${two}</div>` : ''}</div>`;
const spell = (name) => `<div class="mk-sp">${card(name, 26)}${seal('a')}</div>`;
const dl = (n) => `<i class="mk-dl ${n < 0 ? 'mk-h' : 'mk-u'}">${n < 0 ? '−' : '+'}${Math.abs(n)}</i>`;

export default [{
  id: 's-marks', piece: 'show', name: 'Marks and a sentence',
  idea: 'Nothing is drawn across the board. The card that will die wears a small red dagger on its corner, the spell doing it a pale star, and a short sentence resting on the middle line says it, with the same two marks before the two names.',
  loop: 9000,
  css: `
.o-s-marks .mk-sl{display:inline-block;width:12px;height:12px;vertical-align:-2px;overflow:visible}
.o-s-marks .mk-e{fill:var(--bg);stroke:var(--bg);stroke-width:2.200;stroke-linejoin:round}
.o-s-marks .mk-x .mk-f{fill:var(--r)}.o-s-marks .mk-a .mk-f{fill:var(--tx)}
.o-s-marks .mk-sl.mk-on{position:absolute;opacity:0}
.o-s-marks .mk-pl{position:absolute;border:1px solid var(--r);border-radius:50%;opacity:0}
.o-s-marks .mk-ct{position:absolute;display:flex;align-items:center;gap:1px;font:600 11px/14px WS;color:var(--r);opacity:0}
.o-s-marks .mk-ct .mk-sl{width:11px;height:11px;vertical-align:0}
.o-s-marks .mk-sp{position:absolute;opacity:0;z-index:25;pointer-events:none}
.o-s-marks .mk-sp .cd{box-shadow:0 2px 6px rgba(0,0,0,.5);transform:rotate(-5deg)}
.o-s-marks .mk-sp .mk-sl{position:absolute;right:-6px;top:-6px;width:14px;height:14px;opacity:0}
/* the strip: two short lines of a sentence resting on the middle line, in the empty band under the large board; the reason under it */
.o-s-marks .mk-st{position:absolute;left:10px;bottom:326px;width:245px;pointer-events:none;z-index:26}
.o-s-marks .mk-s1,.o-s-marks .mk-s2{white-space:nowrap;opacity:0}
.o-s-marks .mk-s1{font:400 12.500px/17px NS;color:var(--t2)}
.o-s-marks .mk-s1 b{font-weight:700;color:var(--tx)}
.o-s-marks .mk-s2{margin-top:2px;font:600 10.500px/14px WS;color:var(--v);letter-spacing:.01em}
.o-s-marks .mk-h{color:var(--r)}.o-s-marks .mk-u{color:color-mix(in srgb,#4a9e6a 72%,var(--tx))}
/* the life changes: inside each player's box, under your own */
.o-s-marks .mk-dl{position:absolute;right:7px;bottom:2px;font:700 11px/13px NS;opacity:0}
.o-s-marks .ch.on .mk-dl{right:6px;bottom:1px}
.o-s-marks .me .mk-dl{right:0;left:0;bottom:-15px;text-align:center}

/* aimed, could: plays once and stays until you pass or answer */
.o-s-marks.play .mk-sp{animation:s-marks-rise .36s cubic-bezier(.2,.7,.3,1) 80ms both}
.o-s-marks.play .mk-sp .mk-sl{animation:s-marks-stamp .34s cubic-bezier(.2,.8,.3,1) 330ms both}
.o-s-marks.play .mk-s1{animation:s-marks-rise .42s cubic-bezier(.2,.7,.3,1) 420ms both}
.o-s-marks.play .mk-s2{animation:s-marks-rise .42s cubic-bezier(.2,.7,.3,1) 1050ms both}
.o-s-marks.play .mk-sl.mk-on{animation:s-marks-stamp .34s cubic-bezier(.2,.8,.3,1) both}
.o-s-marks.play .mk-ct{animation:s-marks-rise .36s cubic-bezier(.2,.7,.3,1) both}
.o-s-marks.play .mk-pl{animation:s-marks-pulse .8s ease-out both}
@keyframes s-marks-rise{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
@keyframes s-marks-stamp{from{opacity:0;transform:scale(1.9)}55%{opacity:1}to{opacity:1;transform:none}}
@keyframes s-marks-pulse{from{opacity:0;transform:none}12%{opacity:.85;transform:none}to{opacity:0;transform:scale(2.7)}}

/* recap: in, held about four seconds, out; nothing stays */
.o-s-marks.c-recap .cd.gone{visibility:visible;opacity:0}
.o-s-marks.c-recap.play .cd.gone{animation:s-marks-ghost 4.9s linear 150ms both}
.o-s-marks.c-recap.play .mk-sl.mk-on{animation:s-marks-once 4.7s linear both}
.o-s-marks.c-recap.play .mk-s1{animation:s-marks-hold 5s linear 150ms both}
.o-s-marks.c-recap.play .mk-ct{animation:s-marks-hold 4.7s linear both}
.o-s-marks.c-recap.play .mk-dl{animation:s-marks-hold 4.5s linear 650ms both}
@keyframes s-marks-ghost{from{opacity:0}7%{opacity:.3}90%{opacity:.3}to{opacity:0}}
@keyframes s-marks-once{from{opacity:0;transform:scale(1.7)}7%{opacity:.95;transform:none}90%{opacity:.95;transform:none}to{opacity:0;transform:none}}
@keyframes s-marks-hold{from{opacity:0;transform:translateY(4px)}8%{opacity:1;transform:none}90%{opacity:1;transform:none}to{opacity:0;transform:none}}`,
  cases: {
    aimed: { over: spell('vindicate') + strip(`Beto’s ${seal('a')} <b>Vindicate</b><br>will destroy ${seal('x')} <b>your Atarka</b>`, 'Stopped: it is aimed at your card') },
    could: { over: spell('damnation') + strip(`Ana’s ${seal('a')} <b>Damnation</b><br>will destroy ${seal('x')} <b>all creatures</b>`, 'Stopped: you could answer') },
    recap: {
      over: strip(`Ana’s turn · <b>Damnation</b><br>${seal('x')} <b>every creature died</b>`),
      chips: { you: dl(-5), ana: dl(-4), beto: dl(-4), caro: dl(12) },
    },
  },
  mount(ph, kase, h) {
    const L = h.layer();
    const tpl = ph.querySelector('.mk-s1 .mk-x');
    /** A dagger on a card's top right corner, a little over the edge so less of the picture is covered. */
    const put = (k, delay) => {
      const b = h.box(h.card(k)); const s = 17, o = 5;
      const n = tpl.cloneNode(true); n.setAttribute('class', 'mk-sl mk-x mk-on');
      const x = b.x + b.w - s + o, y = b.y - o;
      n.style.cssText = `left:${x}px;top:${y}px;width:${s}px;height:${s}px;animation-delay:${Math.round(delay)}ms`;
      L.appendChild(n); return { x, y, s };
    };
    /** The small boards' cards are too small to mark one by one: one dagger and a count by the board's name. */
    const count = (who, n, delay) => {
      const b = h.box(`.sm[data-s="${who}"] .sh b`); const e = document.createElement('span'); e.className = 'mk-ct';
      e.appendChild(tpl.cloneNode(true)); e.appendChild(document.createTextNode(n));
      e.style.cssText = `left:${b.x + b.w + 7}px;top:${b.y}px;animation-delay:${Math.round(delay)}ms`; L.appendChild(e);
    };
    const sp = ph.querySelector('.mk-sp');
    if (kase === 'aimed') {
      const sm = h.box('.sm[data-s="beto"]');
      sp.style.left = `${sm.x + sm.w - 26 - 12}px`; sp.style.top = `${sm.y + sm.h - 36 - 12}px`;
      const m = put('atarka', 760);
      const p = document.createElement('i'); p.className = 'mk-pl';
      p.style.cssText = `left:${m.x}px;top:${m.y}px;width:${m.s}px;height:${m.s}px;animation-delay:960ms`; L.appendChild(p);
      return;
    }
    const big = ['shinobi', 'goldspanA', 'celebrant', 'strix', 'shaman', 'hoarder', 'atarka', 'tyrant', 'lathliss'];
    // The spell: beside Ana's first row, clear of her name and of the turn label.
    if (sp) { const r = h.box(h.card('aisle')); sp.style.left = `${r.x + r.w + 4}px`; sp.style.top = `${r.y + (r.h - 36) / 2}px`; }
    // The ripple starts on Ana's side and goes outward.
    const a = h.box(h.card('goldspanA')), c = h.box(h.card('celebrant')); const ox = (a.cx + c.cx) / 2, oy = a.cy;
    const t = (b) => { const d = Math.hypot(b.cx - ox, b.cy - oy); return kase === 'could' ? 520 + d * 1.7 : 200 + d * 0.9; };
    for (const k of big) put(k, t(h.box(h.card(k))));
    count('beto', 4, t(h.box('.sm[data-s="beto"]'))); count('caro', 3, t(h.box('.sm[data-s="caro"]')));
  },
}];
