/**
 * "This was wrong", direction "the words are the handle": the report hangs on the line of text that says what happened.
 * A long press on the bottom line (or on any line of the log) lights that line, puts a small wavy mark before its words
 * (the mark a proofreader makes) and a slip rises out of it with one row, "This was wrong". A tap opens the slip: the
 * reasons as plain words with the commonest one already chosen, one line for a note, Save. The line he pressed stays lit
 * under his thumb the whole time, so he never picks the thing again. No veil, no sheet: the table stays in view and goes on.
 */
import { action, sheet, WORDS } from './kit.mjs';

const T = {
  en: {
    title: 'This was wrong', own: 'Only you see this. The game goes on.',
    reasons: ['Shouldn’t have happened', 'I wasn’t asked', 'Wrong player chose', 'The text is wrong', 'Something else'],
    note: 'Add a note (optional)', save: 'Save', saveHint: 'stays on this phone',
    ok: 'Noted. It stays on this phone.', okGo: 'Your reports',
  },
  es: {
    title: 'Esto estuvo mal', own: 'Solo tú lo ves. La partida sigue.',
    reasons: ['No debió pasar', 'No me preguntó', 'Eligió el jugador equivocado', 'El texto está mal', 'Otra cosa'],
    note: 'Agrega una nota (opcional)', save: 'Guardar', saveHint: 'se queda en este teléfono',
    ok: 'Anotado. Se queda en este teléfono.', okGo: 'Tus reportes',
  },
};

/** The proofreader's wavy line, as a small mark of its own (the same stroke that runs under the flagged words). */
const wave = '<svg class="rl-wv" viewBox="0 0 18 6"><path d="M1 3.600c1.300-2.400 2.700-2.400 4 0s2.700 2.400 4 0 2.700-2.400 4 0 2.700 2.400 4 0"/></svg>';
/** The pressed line: its own words, with the small wavy mark before them (clear of all text). */
const pressed = (lang) => ({ title: `${wave}${WORDS[lang].title}`, detail: WORDS[lang].detail, card: 'atarka' });
/** After the hold: the slip has risen out of the line with one row to tap. */
const peek = (t) => `<div class="rl-slip rl-peek"><div class="rl-h"><b>${t.title}</b><span>›</span></div></div><i class="rl-th"></i>`;
/** The slip open: the reasons as plain words (the first already chosen), a line for a note, Save; ✕ closes it. */
const open = (t) => `<div class="rl-slip"><div class="rl-h rl-st"><div><b>${t.title}</b><span>${t.own}</span></div><i class="rl-x">✕</i></div>
<div class="rl-rs">${t.reasons.map((r, i) => `<div class="rl-r ${i === 0 ? 'on' : ''}"><i></i>${r}</div>`).join('')}</div>
<div class="rl-n">${t.note}</div>
${action(t.save, t.saveHint, 'pri')}</div>`;
/** Right after: one sentence resting on the gold middle line, text only; a tap on it opens the list. It leaves by itself. */
const noted = (t) => `<div class="rl-ok"><b>${wave}${t.ok}</b><span>${t.okGo} ›</span></div>`;

/** One report in the list: the line's own words, his note if he left one, the reason and the time, its state; Share as a plain link. */
const item = (words, note, meta, state, shared) => `<div class="rl-it"><div class="rl-w"><div class="rl-p">${words}</div>${note ? `<div class="rl-q">“${note}”</div>` : ''}<span>${meta}</span><span class="rl-s">${state}</span></div><em class="${shared ? 'sh' : ''}">${shared ? 'Share again' : 'Share'} ›</em></div>`;
const list = () => sheet('Your reports', 'Nothing leaves this phone until you share.', `
<div class="rl-g">This game · 2 of your 3 reports</div>
${item('Atarka, World Render is destroyed (Smother) and goes to your graveyard', '', 'T6 · Shouldn’t have happened · today 21:14', 'On this phone')}
${item('Caro chooses the creature you sacrifice (Fleshbag Marauder)', 'I should choose my own.', 'T3 · Wrong player chose · today 20:52', 'On this phone')}
<div class="rl-g">Sunday 21 December</div>
${item('Caro gains 2 life (Blood Artist)', '', 'T9 · The text is wrong · 22:40', 'Shared ✓', true)}
<div class="rl-sp"></div>
${action('Share the 2 new ones', 'as one small file', 'pri')}`, 'rl-list');

export default [{
  id: 'r-line',
  name: 'Press the words',
  idea: 'The sentence that says what happened is the handle. He presses and holds the bottom line (or any line in the log): it lights up and a slip rises out of it with one row, "This was wrong"; a tap opens the reasons, the first already chosen, and Save keeps it on his phone.',
  taps: '3 in the moment (hold the line, tap "This was wrong", Save); 3 from the log (hold a line, tap, Save). A different reason or a note is one more.',
  css: `
/* the pressed line: lit; a small wavy mark before its words */
.o-r-line.c-where .ln,.o-r-line.c-tell .ln,.o-r-line.c-es .ln{background:var(--el);border-top-color:var(--el)}
.o-r-line.c-where .ln em,.o-r-line.c-tell .ln em,.o-r-line.c-es .ln em{opacity:.45}
.o-r-line .rl-wv{display:inline-block;width:18px;height:6px;margin-right:7px;vertical-align:3px;overflow:visible}
.o-r-line .rl-wv path{fill:none;stroke:var(--r);stroke-width:1.400;stroke-linecap:round}
.o-r-line .rl-th{position:absolute;left:150px;bottom:6px;width:46px;height:46px;border-radius:50%;z-index:40;background:color-mix(in srgb,var(--tx) 13%,transparent);border:1px solid color-mix(in srgb,var(--tx) 34%,transparent)}
/* the slip: it grows out of the line, joined to it; no veil over the table */
.o-r-line .rl-slip{position:absolute;left:0;right:0;bottom:58px;z-index:30;background:var(--sf);border-top:1px solid var(--bd2);border-radius:14px 14px 0 0;box-shadow:0 -12px 26px rgba(0,0,0,.42);padding:6px 16px 14px;font-family:WS,sans-serif}
.o-r-line .rl-h{min-height:44px;display:flex;align-items:center;justify-content:space-between;column-gap:12px}
.o-r-line .rl-h b{font:600 16px/22px NS,serif;color:var(--tx)}
.o-r-line .rl-h span{font-size:12px;line-height:16px;color:var(--mu)}
.o-r-line .rl-peek{padding:2px 16px 2px}
.o-r-line .rl-peek .rl-h span{font-size:18px;color:var(--t2)}
.o-r-line .rl-st{padding:6px 0 4px}
.o-r-line .rl-st b,.o-r-line .rl-st span{display:block}
.o-r-line .rl-x{width:44px;height:44px;margin-right:-12px;flex:none;font-size:18px;line-height:44px;text-align:center;color:var(--mu)}
.o-r-line .rl-rs{display:grid;grid-template-columns:1.2fr .8fr;margin-top:2px}
.o-r-line.c-es .rl-rs{grid-template-columns:1fr 1fr}
.o-r-line .rl-r:nth-child(3){grid-column:1 / 3}
.o-r-line .rl-r{height:46px;display:flex;align-items:center;gap:9px;font:400 14px/18px WS,sans-serif;color:var(--t2);white-space:nowrap}
.o-r-line .rl-r i{position:relative;width:18px;height:18px;border-radius:50%;border:1.500px solid color-mix(in srgb,var(--mu) 75%,var(--sf));flex:none}
.o-r-line .rl-r.on{color:var(--tx)}
.o-r-line .rl-r.on i{border-color:var(--g)}
.o-r-line .rl-r.on i:after{content:"";position:absolute;inset:3.500px;border-radius:50%;background:var(--g)}
.o-r-line .rl-n{height:44px;border-bottom:1px solid var(--bd2);font:italic 400 14px/44px NS,serif;color:var(--mu);margin-bottom:14px}
/* right after: one sentence resting on the gold middle line, text only */
.o-r-line .rl-ok{position:absolute;left:12px;top:306px;width:250px;z-index:26}
.o-r-line .rl-ok b{display:block;font:400 13.500px/20px NS,serif;color:var(--tx);white-space:nowrap}
.o-r-line .rl-ok span{display:block;font:500 12px/22px WS,sans-serif;color:var(--mu)}
/* the list */
.o-r-line .rl-list .sh-b{gap:0;padding-top:10px}
.o-r-line .rl-it,.o-r-line .rl-g,.o-r-line .rl-sp{flex:none}
.o-r-line .rl-g{font:600 11px/16px WS,sans-serif;letter-spacing:.05em;text-transform:uppercase;color:var(--mu);margin-top:8px}
.o-r-line .rl-it{display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--bd)}
.o-r-line .rl-w{flex:1;min-width:0}
.o-r-line .rl-p{font:400 14px/19px WS,sans-serif;color:var(--tx)}
.o-r-line .rl-q{font:italic 400 13px/18px NS,serif;color:var(--t2);margin-top:2px}
.o-r-line .rl-w span{display:block;font-size:12px;line-height:16px;color:var(--mu);margin-top:4px}
.o-r-line .rl-w span.rl-s{margin-top:1px}
.o-r-line .rl-it em{flex:none;min-height:44px;font:600 13px/44px WS,sans-serif;color:var(--tx);white-space:nowrap;text-align:right}
.o-r-line .rl-it em.sh{color:var(--mu);font-weight:500}
.o-r-line .rl-sp{height:14px}`,
  cases: {
    where: { over: peek(T.en), line: pressed('en') },
    tell: { over: open(T.en), line: pressed('en') },
    after: {
      who: 'beto', label: 'Beto’s turn 7 · Draw',
      line: { title: 'Beto', detail: 'draws a card · turn 7 begins', card: null },
      over: noted(T.en),
    },
    later: { modal: list() },
    es: (lang) => ({ over: open(T[lang]), line: pressed(lang) }),
  },
}];
