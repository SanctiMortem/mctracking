/**
 * "This was wrong", direction "one quiet place": no new gesture and nothing new on the table. The report is one row of the
 * ••• menu. Because he pointed at nothing to get there, the sheet points for him: the last three things that happened, in the
 * log's own words, the newest already ticked; the reasons as small choices, the commonest already chosen; a note if he wants;
 * one button. His earlier reports are one quiet line under the button, in the same sheet.
 */
import { action, logRows, menuRows, sheet } from './kit.mjs';

const TICK = '<svg viewBox="0 0 12 12"><path d="M2.6 6.4l2.3 2.3 4.5-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const W = {
  en: {
    menu: 'More', row: 'This was wrong',
    title: 'This was wrong', sub: 'Only you see this. The game goes on.',
    earlier: 'Something earlier', note: 'Add a note (optional)',
    why: ['This shouldn’t have happened', 'I wasn’t asked', 'The wrong player chose', 'The text is wrong', 'Something else'],
    save: 'Save report', saveHint: 'stays on this phone', old: 'Your reports · 2',
    ok: 'Saved on this phone.',
    moved: { label: 'Ana’s turn 6 · End step', title: 'Ana goes to her end step', detail: 'Beto’s turn is next' },
    old0: 'Your reports', list: 'Your reports', listSub: 'Nothing leaves this phone until you share.',
    here: 'On this phone', shared: 'Shared', share: 'Share', again: 'Share again',
    all: 'Share the 2 new ones', allHint: 'one small file',
    reps: [
      ['Atarka, World Render is destroyed (Smother) and goes to your graveyard', 0, 'This shouldn’t have happened', 'today 21:14', ''],
      ['Ana draws a card (Rhystic Study)', 0, 'I wasn’t asked', 'today 20:52', '“I had two lands open to pay.”'],
      ['Beto chooses the piles for Fact or Fiction', 1, 'The wrong player chose', '21 Dec', ''],
    ],
  },
  es: {
    menu: 'Más', row: 'Esto estuvo mal',
    title: 'Esto estuvo mal', sub: 'Solo tú lo ves. La partida sigue.',
    earlier: 'Algo de antes', note: 'Añade una nota (opcional)',
    why: ['Esto no debió pasar', 'No me preguntó', 'Eligió el jugador equivocado', 'El texto está mal', 'Otra cosa'],
    save: 'Guardar reporte', saveHint: 'se queda en este teléfono', old: 'Tus reportes · 2',
  },
};

/** Step 2: the whole report on one sheet. */
const tell = (lang) => {
  const t = W[lang];
  const pick = logRows(lang, (i) => (i < 3 ? `<u class="rw-tk">${i === 0 ? TICK : ''}</u>` : ''), (i) => (i === 0 ? 'rw-on' : i > 2 ? 'rw-no' : ''));
  return sheet(t.title, t.sub, `
<div class="rw-pk">${pick}<div class="rw-er">${t.earlier} <em>›</em></div></div>
<div class="rw-why">${t.why.map((w, i) => `<div class="${i === 0 ? 'rw-on' : ''}"><u class="rw-tk">${i === 0 ? TICK : ''}</u><span>${w}</span></div>`).join('')}</div>
<div class="rw-nt">${t.note}</div>
${action(t.save, t.saveHint, 'pri')}
<div class="rw-old">${t.old} <em>›</em></div>`, 'rw-sh');
};

export default [{
  id: 'r-menu',
  name: 'One quiet row',
  idea: 'It lives in the ••• menu he already knows, as one row: “This was wrong”. The sheet that opens has already ticked the last thing that happened and the commonest reason, so most times he only presses Save. A long press on any log line, or on the bottom line, opens the same sheet with that line already ticked.',
  taps: '3 taps from the menu; 2 with a long press on the line',
  css: `
/* 1 · the menu row, under his thumb */
.o-r-menu .sa.rw-row{position:relative;background:color-mix(in srgb,var(--el) 84%,var(--tx))}
.o-r-menu .sa.rw-row::after{content:'';position:absolute;left:52%;top:50%;width:40px;height:40px;margin-top:-20px;border-radius:50%;background:color-mix(in srgb,var(--tx) 13%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--tx) 22%,transparent)}
/* 2 · the sheet: what, why, a note, save */
.o-r-menu .rw-sh .sh-b{gap:10px;padding-top:6px}
.o-r-menu .rw-pk{display:flex;flex-direction:column}
.o-r-menu .rw-pk .lr{min-height:46px;box-sizing:border-box;align-items:center;padding:7px 0}
.o-r-menu .rw-pk .lr.rw-no{display:none}
.o-r-menu .rw-pk .lr p{height:auto;color:var(--mu)}
.o-r-menu .rw-pk .lr.rw-on p{font:500 15px/21px NS,serif;color:var(--tx)}
.o-r-menu .rw-tk{flex:none;order:-1;width:20px;height:20px;box-sizing:border-box;border:1.5px solid var(--bd2);border-radius:50%;text-decoration:none;display:flex;align-items:center;justify-content:center;color:var(--bg)}
.o-r-menu .rw-on .rw-tk{border-color:var(--g);background:var(--g)}
.o-r-menu .rw-tk svg{width:12px;height:12px}
.o-r-menu .rw-er{height:44px;display:flex;align-items:center;padding-left:30px;font-size:14px;color:var(--mu)}
.o-r-menu .rw-er em,.o-r-menu .rw-old em{font-style:normal;margin-left:5px}
.o-r-menu .rw-why{display:grid;grid-template-columns:1fr 1fr;column-gap:14px}
.o-r-menu .rw-why>div{min-height:44px;display:flex;align-items:center;gap:10px}
.o-r-menu .rw-why span{font:400 14px/18px WS,sans-serif;color:var(--mu)}
.o-r-menu .rw-why .rw-on span{font-weight:500;color:var(--tx)}
.o-r-menu .rw-nt{height:44px;box-sizing:border-box;display:flex;align-items:center;border-bottom:1px solid var(--bd2);font-size:14.5px;color:var(--mu)}
.o-r-menu .rw-old{height:44px;margin:-8px 0 -10px;display:flex;align-items:center;justify-content:center;font-size:13.5px;color:var(--mu)}
/* 3 · one sentence resting just above the middle line, gone in a few seconds */
.o-r-menu .rw-ok{position:absolute;left:12px;display:flex;align-items:baseline;gap:6px;white-space:nowrap;font:400 13.5px/20px NS,serif;color:var(--t2)}
.o-r-menu .rw-ok svg{width:12px;height:12px;color:var(--g);align-self:center}
.o-r-menu .rw-ok em{font:500 12.5px/20px WS,sans-serif;font-style:normal;color:var(--mu);margin-left:8px}
/* 4 · his reports */
.o-r-menu .rw-ls .sh-b{gap:0;padding-top:4px}
.o-r-menu .rw-rp{display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid var(--bd)}
.o-r-menu .rw-rp>div{flex:1;min-width:0}
.o-r-menu .rw-rp p{height:auto;margin:0;font:500 14.5px/20px NS,serif;color:var(--tx)}
.o-r-menu .rw-rp .rw-wy{display:block;margin-top:3px;font:400 13px/18px WS,sans-serif;color:var(--t2)}
.o-r-menu .rw-rp q{display:block;quotes:none;margin-top:2px;font:italic 400 13px/18px NS,serif;color:var(--t2)}
.o-r-menu .rw-rp small{display:block;margin-top:4px;font:400 12.5px/17px WS,sans-serif;color:var(--mu)}
.o-r-menu .rw-rp small b{font-weight:600;color:var(--t2)}
.o-r-menu .rw-rp small.rw-sd b{font-weight:500;color:var(--mu)}
.o-r-menu .rw-rp small svg{width:11px;height:11px;vertical-align:-1px;margin-right:3px}
.o-r-menu .rw-go{flex:none;height:44px;display:flex;align-items:center;padding-left:6px;font:500 14px/18px WS,sans-serif;color:var(--tx)}
.o-r-menu .rw-go.rw-sd{color:var(--mu)}
.o-r-menu .rw-ls .sa.pri{margin-top:16px}
`,
  cases: {
    where: (lang) => ({ modal: sheet(W[lang].menu, '', menuRows(lang) + action(W[lang].row, '', 'rw-row')) }),
    tell: (lang) => ({ modal: tell(lang) }),
    after: (lang) => ({ label: W[lang].moved.label, line: { title: W[lang].moved.title, detail: W[lang].moved.detail, card: null }, over: `<div class="rw-ok" style="visibility:hidden">${TICK}${W[lang].ok}<em>${W[lang].old0} ›</em></div>` }),
    later: (lang) => {
      const t = W[lang];
      return { modal: sheet(t.list, t.listSub, `${t.reps.map(([what, sd, why, when, note]) => `<div class="rw-rp"><div><p>${what}</p><span class="rw-wy">${why}</span>${note ? `<q>${note}</q>` : ''}<small class="${sd ? 'rw-sd' : ''}">${sd ? TICK : ''}<b>${sd ? t.shared : t.here}</b> · ${when}</small></div><span class="rw-go ${sd ? 'rw-sd' : ''}">${sd ? t.again : t.share} ›</span></div>`).join('')}${action(t.all, t.allHint, 'pri')}`, 'rw-ls') };
    },
    es: (lang) => ({ modal: tell(lang) }),
  },
  mount(ph, kase, h) {
    if (kase !== 'after') return;
    const ok = ph.querySelector('.rw-ok'), sp = h.box('.sp');
    if (!ok || !sp) return;
    ok.style.top = `${sp.cy - 27}px`; ok.style.visibility = 'visible';
  },
}];
