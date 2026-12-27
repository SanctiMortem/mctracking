/**
 * Starting idea: LIGHT. Two "your turn" signals made of light only: no outline, no box, no pill.
 * Everything drawn is a gradient that is moved (transform) or faded (opacity) once, and then holds still.
 */
/* the light: the theme's gold mixed toward the text colour, so that it stays a clean pale light on navy and on charcoal */
const L = 'color-mix(in srgb,var(--g) 45%,var(--tx))';
const G = (n) => `color-mix(in srgb,${L} ${n}%,transparent)`;
const V = (n) => `color-mix(in srgb,var(--v) ${n}%,transparent)`;

export default [{
  id: 't-sweep', piece: 'turn', name: 'A passing light',
  idea: 'A soft band of pale light crosses your side of the table once, like a lamp swinging past. What stays is tiny: the handle and a short stretch of the middle line beside it shine a touch brighter. When the game waits for you in someone else\'s turn, a small violet glint crosses your life total once instead.',
  loop: 6000,
  css: `
.o-t-sweep .bm,.o-t-sweep .ls,.o-t-sweep .hs{position:absolute;pointer-events:none;opacity:0}
/* the band that passes: long soft falloff, never as low as the hand */
.o-t-sweep .bm{left:0;top:336px;width:230px;height:270px;background:radial-gradient(closest-side,${G(15)},${G(9)} 30%,${G(4)} 58%,${G(1)} 82%,transparent)}
/* what stays: a short stretch of the middle line and the top of its handle catch the light */
.o-t-sweep .ls{left:50%;top:354px;width:210px;margin-left:-105px;height:2px;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--tx) 80%,transparent) 38%,color-mix(in srgb,var(--tx) 80%,transparent) 62%,transparent)}
.o-t-sweep .hs{left:50%;top:346px;width:44px;margin-left:-22px;height:18px;border-radius:9px;background:linear-gradient(to bottom,color-mix(in srgb,var(--tx) 62%,transparent),transparent 62%)}
.o-t-sweep.c-begin.play .bm{animation:t-sweep-pass 1.5s cubic-bezier(.45,.05,.3,1) both}
.o-t-sweep.c-begin.play .ls,.o-t-sweep.c-rest .ls{animation:t-sweep-line .9s .5s ease-out both}
.o-t-sweep.c-begin.play .hs,.o-t-sweep.c-rest .hs{animation:t-sweep-hs .7s .6s ease-out both}
@keyframes t-sweep-pass{0%{opacity:0;transform:translateX(-230px) skewX(-20deg)}20%{opacity:1}78%{opacity:1}100%{opacity:0;transform:translateX(390px) skewX(-20deg)}}
@keyframes t-sweep-line{0%{opacity:0;transform:scaleX(.3)}100%{opacity:1;transform:none}}
@keyframes t-sweep-hs{0%{opacity:0}100%{opacity:1}}
/* waiting: a violet glint crosses the life total once and is gone */
.o-t-sweep .lf{position:absolute;inset:0;border-radius:22px;overflow:hidden;pointer-events:none}
.o-t-sweep .lf i{position:absolute;left:0;top:-4px;bottom:-4px;width:40px;opacity:0;background:linear-gradient(90deg,transparent,${V(60)},transparent)}
.o-t-sweep.c-waiting.play .lf i{animation:t-sweep-glint .95s .15s cubic-bezier(.45,.05,.3,1) both}
@keyframes t-sweep-glint{0%{opacity:0;transform:translateX(-50px) skewX(-18deg)}25%{opacity:1}75%{opacity:1}100%{opacity:0;transform:translateX(84px) skewX(-18deg)}}`,
  cases: {
    begin: { over: '<i class="ls"></i><i class="hs"></i><i class="bm"></i>' },
    waiting: { chips: { you: '<i class="lf"><i></i></i>' } },
  },
}, {
  id: 't-lighting', piece: 'turn', name: 'The lamp turns',
  idea: 'Pale light falls from the middle line onto your side of the table and fades out before your cards end, as if a lamp turned to you; it stays like that all turn. When the game waits for you in someone else\'s turn, only your life total takes one small violet breath.',
  loop: 6000,
  css: `
.o-t-lighting .tb{isolation:isolate}
.o-t-lighting .wm{position:absolute;left:0;right:0;top:356px;height:156px;z-index:-1;pointer-events:none;opacity:0;transform-origin:50% 0;background:linear-gradient(to bottom,${G(15)},${G(9)} 22%,${G(4.5)} 50%,${G(1.5)} 78%,transparent)}
.o-t-lighting.c-begin.play .wm,.o-t-lighting.c-rest .wm{animation:t-lighting-warm .8s ease-out both}
@keyframes t-lighting-warm{0%{opacity:0;transform:scaleY(.4)}100%{opacity:1;transform:none}}
/* waiting: one small violet breath behind the life total */
.o-t-lighting .lh{position:absolute;inset:-13px -15px;z-index:-1;pointer-events:none;opacity:0;background:radial-gradient(closest-side,${V(46)},${V(16)} 55%,transparent)}
.o-t-lighting.c-waiting.play .lh{animation:t-lighting-breath 1.6s ease-in-out both}
@keyframes t-lighting-breath{0%{opacity:0;transform:scale(.75)}40%{opacity:1;transform:none}100%{opacity:.3;transform:none}}`,
  cases: {
    begin: { over: '<i class="wm"></i>' },
    waiting: { chips: { you: '<i class="lh"></i>' } },
  },
}];
