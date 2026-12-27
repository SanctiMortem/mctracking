/** The live show, one direction: light instead of lines. No arrows; the table goes calmer and what matters is left in the light. */
import { card } from './kit.mjs';

const VINDICATE = card('vindicate', 44);
const DAMNATION = card('damnation', 44);
const delta = (n) => `<i class="lf ${n < 0 ? 'dn' : 'up'}">${n < 0 ? '−' : '+'}${Math.abs(n)}</i>`;

export default [{
  id: 's-light', piece: 'show', name: 'Left in the light',
  idea: 'No arrows. The table goes a little calmer and only the card that acts and what it will hit stay bright, on a soft glow; one short sentence between them says what is about to happen, and a small violet line says why the game stopped.',
  loop: 8000,
  css: `
.o-s-light .rb,.o-s-light .sp{z-index:25}
.o-s-light .ws{position:absolute;left:0;right:0;top:0;opacity:0;background:linear-gradient(to bottom,transparent 34px,var(--bg2) 46px,var(--bg2) calc(100% - 8px),transparent)}
.o-s-light .gl{position:absolute;border-radius:50%;opacity:0;background:radial-gradient(closest-side,color-mix(in srgb,var(--gc) 62%,transparent),color-mix(in srgb,var(--gc) 24%,transparent) 58%,transparent)}
.o-s-light .gl.v{--gc:var(--v)}.o-s-light .gl.w{--gc:var(--t2)}.o-s-light .gl.r{--gc:var(--r)}
.o-s-light .cd.lit{z-index:26}
.o-s-light .sx{position:absolute;opacity:0}.o-s-light .sx .cd{border-radius:3px;box-shadow:0 4px 12px rgba(0,0,0,.55)}
.o-s-light .wd{position:absolute;display:flex;flex-direction:column;justify-content:center}
.o-s-light .wd>*{flex:none;white-space:nowrap}
.o-s-light .wd .s1{display:block;font:400 13px/17px NS,serif;color:var(--tx);opacity:0}
.o-s-light .wd .s1 b{font-weight:700}
.o-s-light .wd .s1 em{color:color-mix(in srgb,var(--r) 72%,var(--tx))}
.o-s-light .wd .s2{display:block;margin-top:4px;font:500 11px/14px WS,sans-serif;color:var(--v);opacity:0}
.o-s-light .wd .s2.q{color:var(--t2)}
.o-s-light .wd.ct{text-align:center}
.o-s-light .lf{position:absolute;right:7px;bottom:2px;font:400 13px/14px NS,serif;opacity:0}
.o-s-light .me .lf{right:auto;left:50%;bottom:-17px;margin-left:-14px;width:28px;text-align:center}
.o-s-light .lf.dn{color:color-mix(in srgb,var(--r) 80%,var(--tx))}.o-s-light .lf.up{color:color-mix(in srgb,#4a9e6a 62%,var(--tx))}

/* a stop: it settles once and stays until the player answers */
.o-s-light.c-aimed.play .ws,.o-s-light.c-could.play .ws{animation:s-light-wash .5s ease-out both}
.o-s-light.c-aimed.play .sx,.o-s-light.c-could.play .sx{animation:s-light-drop .45s cubic-bezier(.2,.7,.2,1) .12s both}
.o-s-light.c-aimed.play .gl.w,.o-s-light.c-could.play .gl.w{animation:s-light-glow .6s ease-out .15s both}
.o-s-light.c-aimed.play .wd .s1,.o-s-light.c-could.play .wd .s1{animation:s-light-word .45s ease-out .4s both}
.o-s-light.c-aimed.play .cd.lift{animation:s-light-lift .5s cubic-bezier(.2,.7,.2,1) .65s both}
.o-s-light.c-could.play .cd.lift{animation:s-light-lift2 .5s cubic-bezier(.2,.7,.2,1) .65s both}
.o-s-light.c-aimed.play .gl.v{animation:s-light-glow .7s ease-out .65s both}
.o-s-light.c-could.play .gl.r{animation:s-light-glow-r .7s ease-out .65s both}
.o-s-light.c-aimed.play .wd .s2,.o-s-light.c-could.play .wd .s2{animation:s-light-word .45s ease-out 1.05s both}

/* the recap: one still picture, played once and gone */
.o-s-light.c-recap .cd.gone{visibility:visible;opacity:0;z-index:26;filter:grayscale(.85)}
.o-s-light.c-recap.play .cd.gone{animation:s-light-once-g 5.2s ease-in-out both}
.o-s-light.c-recap.play .wd .s1,.o-s-light.c-recap.play .wd .s2{animation:s-light-once 5.2s ease-in-out both}
.o-s-light.c-recap.play .gl.r{animation:s-light-once-r 5.2s ease-in-out both}
.o-s-light.c-recap.play .lf{animation:s-light-once-l 5.2s ease-in-out both}

@keyframes s-light-wash{from{opacity:0}to{opacity:.4}}
@keyframes s-light-glow{from{opacity:0;transform:scale(.7)}to{opacity:1;transform:none}}
@keyframes s-light-glow-r{from{opacity:0;transform:scale(.7)}to{opacity:.5;transform:none}}
@keyframes s-light-drop{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
@keyframes s-light-word{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
@keyframes s-light-lift{from{transform:none}to{transform:scale(1.16)}}
@keyframes s-light-lift2{from{transform:none}to{transform:scale(1.05)}}
@keyframes s-light-once-g{0%,4%{opacity:0}14%,88%{opacity:.5}100%{opacity:0}}
@keyframes s-light-once{0%,6%{opacity:0;transform:translateY(4px)}15%,88%{opacity:1;transform:none}100%{opacity:0;transform:none}}
@keyframes s-light-once-r{0%,4%{opacity:0}14%,88%{opacity:.28}100%{opacity:0}}
@keyframes s-light-once-l{0%,16%{opacity:0;transform:translateY(-3px)}25%,88%{opacity:1;transform:none}100%{opacity:0;transform:none}}`,
  cases: {
    aimed: { over: `<div class="sx">${VINDICATE}</div>` },
    could: { over: `<div class="sx">${DAMNATION}</div>` },
    recap: { chips: { you: delta(-5), ana: delta(-4), beto: delta(-4), caro: delta(12) } },
  },
  mount(ph, kase, h) {
    const hr = h.box('.hr'), lg = h.box('.lg'), sp = h.box('.sp'), sd = h.box('.sd');
    const wash = h.layer(), glows = h.layer(), top = h.layer();
    glows.style.zIndex = 25; top.style.zIndex = 27;
    wash.innerHTML = `<i class="ws" style="height:${hr.y}px"></i>`;
    // The empty band between the large board and the middle line: where the words go.
    const band = { x: 10, y: lg.y + lg.h + 4, w: sd.x - 20, h: sp.y - (lg.y + lg.h) - 12 };
    const glow = (b, px, py, cls) => `<i class="gl ${cls}" style="left:${b.x - px}px;top:${b.y - py}px;width:${b.w + 2 * px}px;height:${b.h + 2 * py}px"></i>`;
    const union = (keys) => { const bs = keys.map((k) => h.box(h.card(k))).filter(Boolean); const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y)); return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y }; };
    const light = (keys, lift) => keys.forEach((k) => { const c = h.card(k); if (c) c.classList.add('lit', ...(lift ? ['lift'] : [])); });
    /** The spell's card comes with the case (`over`); it is put where it belongs, above the wash. */
    const place = (b) => { const e = ph.querySelector('.sx'); e.style.left = b.x + 'px'; e.style.top = b.y + 'px'; e.style.zIndex = 27; };
    const words = (b, html, cls = '') => `<div class="wd ${cls}" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px">${html}</div>`;

    const groups = [['shinobi', 'goldspanA', 'celebrant', 'strix'], ['shaman', 'hoarder', 'atarka', 'tyrant', 'lathliss'], ['b1', 'b2', 'b3', 'cutthroat'], ['c1', 'c2', 'artist']];
    /** A small board's pool of light never leaves that board. */
    const inside = (keys, who) => { const u = union(keys), m = h.box('.sm[data-s="' + who + '"]'); const x = Math.max(u.x - 10, m.x + 1), y = Math.max(u.y - 8, m.y + 1), r = Math.min(u.x + u.w + 10, m.x + m.w - 1), b = Math.min(u.y + u.h + 8, m.y + m.h - 1); return glow({ x, y, w: r - x, h: b - y }, 0, 0, 'r'); };
    const pools = () => glow(union(groups[0]), 34, 20, 'r') + glow(union(groups[1]), 34, 20, 'r') + inside(groups[2], 'beto') + inside(groups[3], 'caro');
    if (kase === 'aimed') {
      // Vindicate lies in Beto's small board, beside his cards; your Atarka is lifted on a violet glow.
      const sm = h.box('.sm[data-s="beto"]'), ct = h.box(h.card('cutthroat')), a = h.box(h.card('atarka'));
      const v = { x: sm.x + sm.w - 44 - 16, y: ct.y + 1, w: 44, h: 62 };
      light(['atarka'], true);
      glows.innerHTML = glow(v, 14, 14, 'w') + glow(a, 30, 26, 'v');
      place(v); top.innerHTML = words(band, `<span class="s1">Beto’s <b>Vindicate</b> will <em>destroy</em><br>your <b>Atarka, World Render</b></span><span class="s2">Stopped for you: it targets your card</span>`, 'ct');
    } else if (kase === 'could') {
      // Damnation lies under Ana's board, by the words; every creature on the table stays in the light.
      const d = { x: band.x + 2, y: band.y + (band.h - 62) / 2, w: 44, h: 62 };
      light(groups[0], true); light(groups[1], true); light(groups[2]); light(groups[3]);
      glows.innerHTML = glow(d, 18, 14, 'w') + pools();
      place(d); top.innerHTML = words({ x: d.x + 44 + 12, y: band.y, w: band.w - 44 - 14, h: band.h }, `<span class="s1">Ana’s <b>Damnation</b> will <em>destroy</em><br>every creature</span><span class="s2">Stopped for you: you could answer</span>`);
    } else {
      // The same pools of light as before the wipe, fainter, under the ghosts of what died.
      glows.innerHTML = pools();
      top.innerHTML = words(band, `<span class="s1">Ana’s turn: <b>Damnation</b> <em>destroyed</em><br>every creature</span><span class="s2 q">then Caro’s Blood Artist drained the table</span>`, 'ct');
    }
  },
}];
