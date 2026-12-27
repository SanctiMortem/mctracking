/**
 * "This was wrong", direction "point at the thing itself": the report hangs on the object that misbehaved. The card's big
 * view (and a spell's, and the sheet of a question the game asks) ends with one quiet row, "This was wrong". The sheet it
 * opens shows the card back with the last things the game did to it, the newest already ticked, so he only confirms.
 * A destroyed card is reached through the bottom line, which shows its small picture: a tap there opens its big view.
 */
import { action, card, sheet } from './kit.mjs';

/** The one mark of this option: a small pennant. Drawn in the colour of the words round it, never in red or gold. */
const mark = (cls = '') => `<svg class="tg-mk ${cls}" viewBox="0 0 16 16"><path d="M4 14.500V2" /><path d="M4 2.800h8.200l-2.300 2.900 2.300 2.900H4" /></svg>`;

const W = {
  en: {
    row: 'This was wrong',
    zone: 'In your graveyard', type: 'Legendary Creature — Dragon', mv: 'Mana value 7 · 6/4', kw: 'Flying, trample',
    yard: 'Your graveyard', yardHint: '12 cards',
    title: 'This was wrong', sub: 'Only you see this. The game goes on.',
    thing: 'In your graveyard', other: 'Something else that happened to it ›',
    did: 'Destroyed by Beto’s Smother; went to your graveyard',
    reasons: ['This shouldn’t have happened', 'I wasn’t asked', 'The wrong player chose', 'The text is wrong', 'Something else'],
    note: 'Add a note (optional)', save: 'Save report', saveHint: 'Stays on this phone',
  },
  es: {
    row: 'Esto estuvo mal',
    zone: 'En tu cementerio', type: 'Legendary Creature — Dragon', mv: 'Valor de maná 7 · 6/4', kw: 'Flying, trample',
    yard: 'Tu cementerio', yardHint: '12 cartas',
    title: 'Esto estuvo mal', sub: 'Solo tú lo ves. La partida sigue.',
    thing: 'En tu cementerio', other: 'Otra cosa que le pasó ›',
    did: 'Destruida por Smother de Beto; fue a tu cementerio',
    reasons: ['Esto no debió pasar', 'No me preguntó', 'Eligió el jugador equivocado', 'El texto está mal', 'Otra cosa'],
    note: 'Añade una nota (opcional)', save: 'Guardar reporte', saveHint: 'Se queda en este teléfono',
  },
};

/** The card's big view as it stands today (picture, name, where it is, its type), with the new last row pressed. */
const bigView = (w) => `<div class="tg-veil"></div><div class="tg-bv">
<div class="tg-bh">${card('atarka', 84)}<div class="tg-bw"><b>Atarka, World Render</b><span class="tg-z">${w.zone}</span><span>${w.type}</span><span>${w.mv}</span><span>${w.kw}</span></div><i>✕</i></div>
${action(w.yard, w.yardHint)}
<div class="tg-row tg-on">${mark()}<b>${w.row}</b><span>›</span><i class="tg-tip"></i></div>
</div>`;

const tick = (on) => `<i class="tg-o ${on ? 'tg-s' : ''}"></i>`;
const tell = (lang) => {
  const w = W[lang];
  return sheet(w.title, w.sub, `
<div class="tg-th">${card('atarka', 30)}<div><b>Atarka, World Render</b><span>${w.thing}</span></div></div>
<p class="tg-did">${w.did}</p>
<div class="tg-ot">${w.other}</div>
<div class="tg-gr">${w.reasons.map((r, i) => `<div class="tg-rs ${i ? '' : 'tg-s'}">${tick(!i)}<p>${r}</p></div>`).join('')}</div>
<div class="tg-nt">${w.note}</div>
${action(w.save, w.saveHint, 'pri')}`, 'tg-sheet');
};

const report = (pic, what, how, reason, when, shared) => `<div class="tg-rp">${pic}<div class="tg-rw"><p><b>${what}</b> ${how}</p><span>${reason}</span><s>${when} · ${shared ? 'Shared' : 'On this phone'}</s></div><u class="${shared ? 'tg-ag' : ''}">${shared ? 'Share again ›' : 'Share ›'}</u></div>`;

export default [{
  id: 'r-thing',
  name: 'On the thing itself',
  idea: 'The card that was treated wrongly carries it: its big view (and a spell’s, and a question’s sheet) ends with one quiet row, “This was wrong”. He taps it, the app shows the card back with the last thing it did to it and the usual reason already chosen, and he saves.',
  taps: '3 taps in the moment (bottom line, the row, Save); 3 from the log (Log ›, long press the line, Save)',
  css: `
.o-r-thing .tg-mk{width:14px;height:14px;flex:none;fill:none;stroke:currentColor;stroke-width:1.500;stroke-linecap:round;stroke-linejoin:round}
/* 1 · the card's big view, opened by a tap on the bottom line (its small picture is lit: that is what he tapped) */
.o-r-thing .tg-veil{position:absolute;inset:0 0 58px;background:rgba(0,0,0,.5);z-index:24}
.o-r-thing .tg-bv{position:absolute;left:0;right:0;bottom:58px;z-index:25;background:var(--sf);border-top:1px solid var(--bd);border-radius:16px 16px 0 0;padding:16px 16px 14px;display:flex;flex-direction:column;gap:8px;font-family:WS,sans-serif}
.o-r-thing .tg-bh{display:flex;gap:14px;align-items:flex-start;margin-bottom:8px}
.o-r-thing .tg-bh .cd{border-radius:5px;box-shadow:0 2px 10px rgba(0,0,0,.45)}
.o-r-thing .tg-bw{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px;padding-top:2px}
.o-r-thing .tg-bw b{font:600 17px/22px NS,serif;color:var(--tx)}
.o-r-thing .tg-bw span{font-size:13px;line-height:17px;color:var(--t2)}
.o-r-thing .tg-bw .tg-z{color:var(--mu);margin-bottom:5px}
.o-r-thing .tg-bh>i{font-style:normal;font-size:18px;line-height:22px;color:var(--mu);width:20px;text-align:right}
.o-r-thing .tg-row{position:relative;min-height:48px;box-sizing:border-box;padding:6px 14px;border-radius:8px;display:flex;align-items:center;gap:9px;color:var(--t2)}
.o-r-thing .tg-row b{font:500 15px/20px WS,sans-serif;color:var(--t2);white-space:nowrap}
.o-r-thing .tg-row span{margin-left:auto;font-size:17px;line-height:20px;color:var(--mu)}
.o-r-thing .tg-row.tg-on{background:var(--el);color:var(--tx)}.o-r-thing .tg-row.tg-on b{color:var(--tx)}
.o-r-thing .tg-tip{position:absolute;left:58%;top:50%;width:36px;height:36px;margin:-18px 0 0;border-radius:50%;background:var(--tx);opacity:.12}
.o-r-thing.c-where .ln{background:var(--el)}
.o-r-thing.c-where .ln .cd{box-shadow:0 0 0 1.500px var(--bg),0 0 0 3px var(--t2)}
/* 2 · the sheet: the card, one serif sentence of what the game did to it, the reasons in two columns, a note */
.o-r-thing .tg-sheet .sh-b{gap:0;padding:14px 16px 16px}
.o-r-thing .tg-th{display:flex;align-items:center;gap:12px}
.o-r-thing .tg-th .cd{border-radius:3px}
.o-r-thing .tg-th b{display:block;font:600 15px/20px NS,serif;color:var(--tx)}
.o-r-thing .tg-th span{display:block;font-size:12.500px;line-height:16px;color:var(--mu)}
.o-r-thing .tg-did{margin:12px 0 0;height:auto;font:400 14.500px/20px NS,serif;color:var(--tx)}
.o-r-thing .tg-ot{height:44px;display:flex;align-items:center;font:400 13px/17px WS,sans-serif;color:var(--mu);border-bottom:1px solid var(--bd)}
.o-r-thing .tg-gr{display:grid;grid-template-columns:1fr 1fr;column-gap:12px;padding-top:6px}
.o-r-thing .tg-rs{min-height:44px;box-sizing:border-box;display:flex;align-items:center;gap:10px;padding:4px 0}
.o-r-thing .tg-rs:first-child{grid-column:1/3}
.o-r-thing .tg-rs p{margin:0;height:auto;flex:1;font:400 14px/17px WS,sans-serif;color:var(--t2)}
.o-r-thing .tg-rs.tg-s p{color:var(--tx);font-weight:500}
.o-r-thing .tg-o{flex:none;width:18px;height:18px;box-sizing:border-box;border:1.500px solid var(--bd2);border-radius:50%}
.o-r-thing .tg-o.tg-s{border-color:var(--tx);background:radial-gradient(circle,var(--tx) 0 4.500px,transparent 5px)}
.o-r-thing .tg-nt{min-height:44px;box-sizing:border-box;display:flex;align-items:center;font:400 14px/19px WS,sans-serif;color:var(--mu);border-bottom:1px solid var(--mu);margin:4px 0 16px}
/* 3 · one sentence resting on the gold middle line, words only; it leaves by itself */
.o-r-thing .tg-ok{position:absolute;left:10px;top:310px;height:44px;z-index:26;display:flex;align-items:flex-end;gap:10px}
.o-r-thing .tg-ok p{margin:0 0 4px;height:auto;font:400 13px/18px NS,serif;color:var(--t2);white-space:nowrap}.o-r-thing .tg-ok p b{font-weight:600;color:var(--tx)}
.o-r-thing .tg-ok em{height:44px;box-sizing:border-box;padding-top:22px;font:500 12px/18px WS,sans-serif;font-style:normal;color:var(--mu);white-space:nowrap}
/* 4 · the list */
.o-r-thing .tg-list .sh-b{gap:0;padding:4px 16px 16px}
.o-r-thing .tg-rp{display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid var(--bd)}
.o-r-thing .tg-rp>.cd{flex:none;align-self:flex-start;margin-top:2px;border-radius:3px}
.o-r-thing .tg-rw{flex:1;min-width:0}
.o-r-thing .tg-rw p{margin:0;height:auto;font:400 13.500px/18px NS,serif;color:var(--t2)}.o-r-thing .tg-rw p b{font-weight:600;color:var(--tx)}
.o-r-thing .tg-rw span{display:block;font-size:13px;line-height:18px;color:var(--tx);margin-top:2px}
.o-r-thing .tg-rw s{display:block;text-decoration:none;font-size:12px;line-height:16px;color:var(--mu);margin-top:2px}.o-r-thing .tg-rw em{font-style:normal}
.o-r-thing .tg-rp u{flex:none;text-decoration:none;height:44px;padding-left:8px;font:500 13px/44px WS,sans-serif;color:var(--tx);white-space:nowrap}.o-r-thing .tg-rp u.tg-ag{color:var(--mu)}
.o-r-thing .tg-fn{height:16px}`,
  cases: {
    where: (lang) => ({ over: bigView(W[lang]) }),
    tell: (lang) => ({ modal: tell(lang) }),
    es: (lang) => ({ modal: tell(lang) }),
    after: {
      label: "Ana's turn 6 · Combat",
      life: { you: 34, ana: 31, beto: 40, caro: 23 },
      line: { title: 'Goldspan Dragon', detail: 'Ana attacks Caro · 4 damage', card: 'goldspanA' },
      over: `<div class="tg-ok"><p><b>Noted.</b> Kept on this phone.</p><em>Your reports ›</em></div>`,
    },
    later: {
      modal: sheet('Your reports', 'Nothing leaves this phone until you share.', `
${report(card('atarka', 30), 'Atarka, World Render', 'destroyed by Beto’s Smother', 'This shouldn’t have happened', 'Today 21:14', false)}
${report('', '“Sacrifice a creature”', 'a question, answered by Caro', 'The wrong player chose', 'Today 20:52', false)}
${report(card('vindicate', 30), 'Vindicate', 'a spell on the stack', 'The text is wrong', '20 Dec', true)}
<div class="tg-fn"></div>
${action('Share both', '2 not shared yet', 'pri')}`, 'tg-list'),
    },
  },
}];
