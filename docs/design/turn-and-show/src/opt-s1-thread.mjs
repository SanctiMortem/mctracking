/**
 * The live show, direction "The thread": one fine line ties the thing that acts to what it acts on,
 * a small diamond marks what will be hit, and one plain sentence in small serif type says it in words.
 */
import { card } from './kit.mjs';

const delta = (n, cls = '') => `<i class="th-dl ${n > 0 ? 'up' : ''} ${cls}">${n > 0 ? '+' : '−'}${Math.abs(n)}</i>`;

export default [{
  id: 's-thread', piece: 'show', name: 'The thread',
  idea: 'The spell sits by the player who cast it, and one hairline runs from it to the card it will hit, ending in a small diamond; one sentence above the middle line says what will happen and why the game stopped. A spell that hits everything puts the same diamond on each card; a passed turn is one faint picture of what died and who lost life, then it is gone.',
  loop: 8000,
  css: `
.o-s-thread .th-src,.o-s-thread .th-cap,.o-s-thread .th-sum{position:absolute;z-index:25;pointer-events:none;opacity:0}
.o-s-thread .th-src .cd{box-shadow:0 1px 4px rgba(0,0,0,.5)}
/* the words: one sentence, and under it why the game stopped */
.o-s-thread .th-cap{white-space:nowrap;font:400 13px/17px NS;color:var(--tx)}
.o-s-thread .th-cap b{font-weight:700}
.o-s-thread .th-cap span{display:block;font:400 11px/15px NS;color:var(--v)}
/* the thread: a wipe made of two opposite moves, so only transform animates */
.o-s-thread .th-wp{position:absolute;left:0;right:0;overflow:hidden}
.o-s-thread .th-wi{position:absolute;inset:0}
.o-s-thread .th-wi svg{position:absolute;left:0;overflow:visible}
.o-s-thread .th-ln{fill:none;stroke:var(--v);stroke-width:1.25;stroke-linecap:round}
.o-s-thread .th-un{fill:none;stroke:var(--bg2);stroke-width:4;stroke-opacity:.55;stroke-linecap:round}
.o-s-thread .th-dot{fill:var(--v)}
/* the mark: a small diamond pinned to the top edge of a card */
.o-s-thread .th-dm{position:absolute;width:8px;height:8px;margin:-4px 0 0 -4px;background:var(--v);box-shadow:0 0 0 1.5px var(--bg);transform:rotate(45deg);opacity:0}
.o-s-thread .th-dm.sm{width:6px;height:6px;margin:-3px 0 0 -3px}

/* aimed */
.o-s-thread.c-aimed.play .th-src{animation:s-thread-in .35s ease-out both}
.o-s-thread.c-aimed .th-wp{transform:translateY(-100%)}.o-s-thread.c-aimed .th-wi{transform:translateY(100%)}
.o-s-thread.c-aimed.play .th-wp{animation:s-thread-wa .75s .3s cubic-bezier(.45,.05,.3,1) both}
.o-s-thread.c-aimed.play .th-wi{animation:s-thread-wb .75s .3s cubic-bezier(.45,.05,.3,1) both}
.o-s-thread.c-aimed.play .th-dm{animation:s-thread-dm .4s .95s cubic-bezier(.2,.8,.3,1) both}
.o-s-thread.c-aimed.play .th-cap{animation:s-thread-cap .45s .5s ease-out both}

/* could */
.o-s-thread.c-could.play .th-src{animation:s-thread-in .35s ease-out both}
.o-s-thread.c-could.play .th-cap{animation:s-thread-cap .45s .25s ease-out both}
.o-s-thread.c-could.play .th-dm{animation:s-thread-dm .4s cubic-bezier(.2,.8,.3,1) both}

/* recap: one picture, in and out */
.o-s-thread.c-recap .cd.gone{visibility:visible;opacity:0;filter:grayscale(.7)}
.o-s-thread.c-recap.play .cd.gone{animation:s-thread-gh 5.4s ease-in-out both}
.o-s-thread.c-recap .th-dm{background:var(--r);width:6px;height:6px;margin:-3px 0 0 -3px}
.o-s-thread.c-recap .th-dm.sm{width:5px;height:5px;margin:-2.5px 0 0 -2.5px}
.o-s-thread.c-recap.play .th-dm{animation:s-thread-rcd 5.4s ease-in-out both}
.o-s-thread .th-sum{white-space:nowrap;color:var(--tx)}
.o-s-thread .th-sum>div{display:flex;align-items:center;gap:9px;height:34px}
.o-s-thread .th-sum small{display:block;font:600 9.5px/13px WS;letter-spacing:1.3px;text-transform:uppercase;color:var(--t2)}
.o-s-thread .th-sum b{display:block;font:400 13px/19px NS}
.o-s-thread .th-sum b i{color:var(--t2);margin:0 3px}
.o-s-thread .th-sum p{font:400 11.5px/15px NS;margin-top:2px}
.o-s-thread.c-recap.play .th-sum{animation:s-thread-rc 5.4s ease-in-out both}
/* life changes: inside each box, under its total; under your own pill */
.o-s-thread .th-dl{position:absolute;right:6px;bottom:1px;font:700 11.5px/13px NS;color:var(--r);opacity:0}
.o-s-thread .ch.on .th-dl{right:5px;bottom:0}
.o-s-thread .th-dl.up{color:#4a9e6a;color:color-mix(in srgb,#4a9e6a 80%,var(--tx))}
.o-s-thread .th-dl.you{left:0;right:0;top:100%;bottom:auto;margin-top:1px;text-align:center}
.o-s-thread.c-recap.play .th-dl{animation:s-thread-dl 5.2s .2s ease-in-out both}

@keyframes s-thread-in{from{opacity:0;transform:translateY(-5px) scale(.94)}to{opacity:1;transform:none}}
@keyframes s-thread-wa{from{transform:translateY(-100%)}to{transform:none}}
@keyframes s-thread-wb{from{transform:translateY(100%)}to{transform:none}}
@keyframes s-thread-dm{from{opacity:0;transform:rotate(45deg) scale(2.2)}to{opacity:1;transform:rotate(45deg)}}
@keyframes s-thread-cap{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}
@keyframes s-thread-gh{0%{opacity:0}9%{opacity:.36}88%{opacity:.36}100%{opacity:0}}
@keyframes s-thread-rc{0%{opacity:0;transform:translateY(3px)}9%{opacity:1;transform:none}88%{opacity:1;transform:none}100%{opacity:0;transform:none}}
@keyframes s-thread-rcd{0%{opacity:0;transform:rotate(45deg) scale(2)}9%{opacity:.9;transform:rotate(45deg)}88%{opacity:.9;transform:rotate(45deg)}100%{opacity:0;transform:rotate(45deg)}}
@keyframes s-thread-dl{0%{opacity:0;transform:translateY(-3px)}9%{opacity:1;transform:none}88%{opacity:1;transform:none}100%{opacity:0;transform:none}}
@media (prefers-reduced-motion:reduce){.o-s-thread.c-recap .cd.gone{animation:none!important;opacity:.36}.o-s-thread.c-recap .th-dm,.o-s-thread.c-recap .th-sum,.o-s-thread.c-recap .th-dl{animation:none!important;opacity:1}}
`,
  cases: {
    aimed: { over: `<div class="th-src">${card('vindicate', 40)}</div><div class="th-cap"><b>Beto’s Vindicate</b> will destroy<br>your <b>Atarka</b><span>Stopped for you: it targets your card</span></div>` },
    could: { over: `<div class="th-src">${card('damnation', 40)}</div><div class="th-cap"><b>Ana’s Damnation</b> will destroy<br>every creature<span>Stopped for you: you could answer</span></div>` },
    recap: {
      over: `<div class="th-sum"><div>${card('damnation', 24)}<span><small>Ana’s turn</small><b>Damnation<i>·</i>every creature died</b></span></div><p>then Caro’s Blood Artist drained the table</p></div>`,
      chips: { you: delta(-5, 'you'), ana: delta(-4), beto: delta(-4), caro: delta(12) },
    },
  },
  mount(ph, kase, h) {
    const lay = h.layer();
    const sp = h.box('.sp');
    const mark = (el, delay) => {
      const b = h.box(el), small = el.classList.contains('tn');
      const m = document.createElement('i');
      m.className = 'th-dm' + (small ? ' sm' : '');
      m.style.left = b.cx + 'px'; m.style.top = b.y + 'px';
      if (delay != null) m.style.animationDelay = delay + 'ms';
      lay.appendChild(m);
      return m;
    };
    const src = ph.querySelector('.th-src'), cap = ph.querySelector('.th-cap');
    // the words sit just above the middle line (clear of it and of its handle)
    const capAt = (x) => { cap.style.left = x + 'px'; cap.style.top = (sp.y - 12 - cap.offsetHeight) + 'px'; };
    if (kase === 'aimed') {
      // the spell, wholly inside its caster's small board
      const bt = h.box('.sm[data-s="beto"]'), a = h.box(h.card('atarka'));
      const sx = bt.x + bt.w - 49, sy = bt.y + bt.h - 67;
      src.style.left = sx + 'px'; src.style.top = sy + 'px';
      // the thread: out of the card, bowing through the open ground between the boards (never along a panel's edge),
      // across the middle line, and in to the card it is aimed at
      const x0 = sx - 3, y1 = sy + 22, gx = bt.x - 12, yb = bt.y + bt.h + 4, ex = a.cx + 7, ey = a.y - 1.5, yc = sp.y - 2;
      const d = `M${x0} ${y1}C${x0 - 30} ${y1} ${gx} ${y1 + 8} ${gx} ${yb}C${gx} ${yb + 48} ${gx - 30} ${yc - 70} ${gx - 8} ${yc}C${gx - 3} ${yc + 16} ${ex + 30} ${ey + .5} ${ex} ${ey}`;
      const y0 = y1 - 6, hh = a.y + 4 - y0;
      const wp = document.createElement('div');
      wp.className = 'th-wp'; wp.style.top = y0 + 'px'; wp.style.height = hh + 'px';
      wp.innerHTML = `<div class="th-wi"><svg width="${h.tb.clientWidth}" height="${hh}" style="top:${-y0}px"><path class="th-un" d="${d}"/><path class="th-ln" d="${d}"/><circle class="th-dot" cx="${x0}" cy="${y1}" r="2"/></svg></div>`;
      lay.appendChild(wp);
      mark(h.card('atarka'));
      capAt(12);
    } else if (kase === 'could') {
      // the spell under its caster's board, the words beside it
      const sx = 12, sy = sp.y - 10 - 56;
      src.style.left = sx + 'px'; src.style.top = sy + 'px';
      capAt(sx + 51);
      for (const k of ['shinobi', 'goldspanA', 'celebrant', 'strix', 'b1', 'b2', 'b3', 'cutthroat', 'c1', 'c2', 'artist', 'shaman', 'hoarder', 'atarka', 'tyrant', 'lathliss']) {
        const el = h.card(k); if (!el) continue;
        const b = h.box(el);
        mark(el, 450 + Math.round(Math.hypot(b.cx - (sx + 20), b.y - (sy + 28)) * 2.2));
      }
    } else if (kase === 'recap') {
      const sum = ph.querySelector('.th-sum');
      sum.style.left = '12px'; sum.style.top = (sp.y - 12 - sum.offsetHeight) + 'px';
      for (const el of ph.querySelectorAll('.tb .cd.gone')) mark(el);
    }
  },
}];
