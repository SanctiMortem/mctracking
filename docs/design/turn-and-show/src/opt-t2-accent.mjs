/**
 * "Your turn" as a thin accent on something that is already on the table. Two options:
 *  t-handle  — the middle line and its handle say it: one glint on the handle, a light runs out along the line, small serif words stay.
 *  t-whisper — almost nothing: one light passes through the gold turn label, then through the gold button. Nothing is added.
 */
const LIGHT_G = 'color-mix(in srgb,var(--g) 30%,var(--tx))';
const LIGHT_V = 'color-mix(in srgb,var(--v) 45%,var(--tx))';

export default [{
  id: 't-handle', piece: 'turn', name: 'The line says it',
  idea: 'The gold handle on the middle line glints once and a thread of light runs out along the line to both edges. What stays: two small serif words under the line and a faint glow on your side of it.',
  loop: 6500,
  css: `
.o-t-handle .hx{position:absolute;left:0;right:0;height:0}
.o-t-handle .hx>*{position:absolute}
/* the glint on the handle: a band of light, clipped to the handle's own shape */
.o-t-handle .hg{width:44px;height:18px;top:-8px;margin-left:-22px;border-radius:9px;overflow:hidden}
.o-t-handle .hg b{position:absolute;inset:0;background:linear-gradient(105deg,transparent 30%,${LIGHT_G} 50%,transparent 70%);opacity:0;transform:translateX(-100%)}
/* the thread of light along the line: one per side, each clipped to its half */
.o-t-handle .hl{top:0;height:2px;overflow:hidden}
.o-t-handle .hl.sl{transform:scaleX(-1)}
.o-t-handle .hl b{position:absolute;inset:0;background:linear-gradient(90deg,transparent,${LIGHT_G} 82%,var(--tx) 96%,transparent);opacity:0;transform:translateX(-100%)}
/* its halo: the same light, soft, a few points above and below the line */
.o-t-handle .hh{top:-5px;height:12px;overflow:hidden}
.o-t-handle .hh.sl{transform:scaleX(-1)}
.o-t-handle .hh b{position:absolute;inset:0;background:radial-gradient(60px 6px at 86% 50%,color-mix(in srgb,var(--g) 55%,transparent),transparent);opacity:0;transform:translateX(-100%)}
/* what stays: a faint glow under the line, on your side */
.o-t-handle .hs{left:0;right:0;top:2px;height:7px;background:radial-gradient(62% 100% at 50% 0,color-mix(in srgb,var(--g) 20%,transparent),transparent);opacity:0}
/* … and two small serif words */
.o-t-handle .hw{top:8px;font:400 10px/10px NS,serif;letter-spacing:.26em;text-transform:uppercase;color:var(--g);white-space:nowrap;opacity:0}
.o-t-handle.c-begin.play .hg b{animation:t-handle-glint .6s cubic-bezier(.3,0,.3,1) both}
.o-t-handle.c-begin.play .hl b{animation:t-handle-run 1s .18s cubic-bezier(.2,.6,.2,1) both}
.o-t-handle.c-begin.play .hh b{animation:t-handle-run 1s .18s cubic-bezier(.2,.6,.2,1) both}
.o-t-handle.c-begin.play .hs,.o-t-handle.c-rest .hs{animation:t-handle-glow 1.1s .5s ease-out both}
.o-t-handle.c-begin.play .hw,.o-t-handle.c-rest .hw{animation:t-handle-word .9s .75s cubic-bezier(.2,.7,.2,1) both}
@keyframes t-handle-glint{0%{opacity:0;transform:translateX(-100%)}25%{opacity:.9}75%{opacity:.9}100%{opacity:0;transform:translateX(100%)}}
@keyframes t-handle-run{0%{opacity:0;transform:translateX(-100%)}15%{opacity:1}70%{opacity:.8}100%{opacity:0;transform:translateX(8%)}}
@keyframes t-handle-glow{from{opacity:0}to{opacity:1}}
@keyframes t-handle-word{from{opacity:0;transform:translateX(-5px)}to{opacity:1;transform:none}}
/* waiting: nothing on the gold line. One violet thread of light along the bottom line's top edge. */
.o-t-handle.c-waiting .ln::before,.o-t-handle.c-waiting .ln::after{content:"";position:absolute;left:0;width:56%;opacity:0;transform:translateX(-100%);pointer-events:none}
.o-t-handle.c-waiting .ln::before{top:-2px;height:2px;background:linear-gradient(90deg,transparent,${LIGHT_V} 70%,var(--tx) 94%,transparent)}
.o-t-handle.c-waiting .ln::after{top:-6px;height:10px;background:radial-gradient(54px 5px at 88% 50%,color-mix(in srgb,var(--v) 60%,transparent),transparent)}
.o-t-handle.c-waiting.play .ln::before,.o-t-handle.c-waiting.play .ln::after{animation:t-handle-vio 1.5s .15s cubic-bezier(.45,.1,.35,1) both}
@keyframes t-handle-vio{0%{opacity:0;transform:translateX(-100%)}15%{opacity:1}80%{opacity:.9}100%{opacity:0;transform:translateX(180%)}}`,
  cases: { begin: {}, waiting: {} },
  mount(ph, kase, h) {
    if (kase === 'waiting') return;
    const sp = h.box('.sp'), k = h.box('.sp i');
    const l = h.layer();
    const half = k.x, rightW = sp.w - (k.x + k.w);
    l.innerHTML = `<div class="hx" style="top:${sp.y}px">
<i class="hs"></i>
<i class="hh sl" style="left:0;width:${half}px"><b></b></i><i class="hh sr" style="left:${k.x + k.w}px;width:${rightW}px"><b></b></i>
<i class="hl sl" style="left:0;width:${half}px"><b></b></i><i class="hl sr" style="left:${k.x + k.w}px;width:${rightW}px"><b></b></i>
<i class="hg" style="left:${k.cx}px"><b></b></i>
<i class="hw" style="left:${k.x + k.w + 10}px">Your turn</i></div>`;
  },
}, {
  id: 't-whisper', piece: 'turn', name: 'A passing light',
  idea: 'Nothing is added to the screen. The gold turn label settles in and one soft light passes through it, then through the gold button below: your eye is led from "Your turn" to what to press. What stays is exactly what the app shows today.',
  loop: 6000,
  css: `
.o-t-whisper .tl,.o-t-whisper .bt.gold,.o-t-whisper .me{overflow:hidden}
.o-t-whisper .bt.gold{position:relative}
/* the light passes over the gold, under the words: they stay readable throughout */
.o-t-whisper .tl,.o-t-whisper .bt.gold{isolation:isolate}
.o-t-whisper.c-begin .tl::after,.o-t-whisper.c-begin .bt.gold::after{z-index:-1}
.o-t-whisper .tl .w{display:inline-block}
.o-t-whisper.c-begin .tl::after,.o-t-whisper.c-begin .bt.gold::after{content:"";position:absolute;inset:0;background:linear-gradient(105deg,transparent 41%,color-mix(in srgb,var(--tx) 55%,transparent) 50%,transparent 59%);opacity:0;transform:translateX(-100%);pointer-events:none}
.o-t-whisper.c-begin.play .tl{animation:t-whisper-in .5s ease-out both}
.o-t-whisper.c-begin.play .tl .w{animation:t-whisper-word .6s .05s cubic-bezier(.2,.7,.2,1) both}
.o-t-whisper.c-begin.play .tl::after{animation:t-whisper-pass .9s .3s cubic-bezier(.4,0,.3,1) both}
.o-t-whisper.c-begin.play .bt.gold::after{animation:t-whisper-pass 1s .95s cubic-bezier(.4,0,.3,1) both}
@keyframes t-whisper-in{from{opacity:.35}to{opacity:1}}
@keyframes t-whisper-word{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
@keyframes t-whisper-pass{0%{opacity:0;transform:translateX(-100%)}20%{opacity:1}80%{opacity:1}100%{opacity:0;transform:translateX(100%)}}
/* waiting: smaller, and violet. One light through your life box, nothing else. */
.o-t-whisper.c-waiting .me::after{content:"";position:absolute;inset:0;background:linear-gradient(105deg,transparent 30%,color-mix(in srgb,${LIGHT_V} 60%,transparent) 50%,transparent 70%);opacity:0;transform:translateX(-100%);pointer-events:none}
.o-t-whisper.c-waiting.play .me::after{animation:t-whisper-pass .9s .15s cubic-bezier(.4,0,.3,1) both}`,
  cases: { begin: { label: '<span class="w">Your turn 7 · Main 1</span>' }, waiting: {} },
}];
