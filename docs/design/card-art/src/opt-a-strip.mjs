/**
 * Choosing art, direction "the card and a strip": there is no picker screen. The card's big view (a tap on its row in the
 * deck's page, a long press at the table) shows the card large; under it one strip of its other printings slides sideways.
 * A tap on one puts it on the big card at once: that is the choice. One quiet line under the big card says set, year, kind.
 * A token made at the table brings the same strip once, slim, resting on the bottom line; it leaves by itself.
 */
import { card, DECK, deckRow, PRINTS, screen, TOKENS } from './kit.mjs';

const TICK = '<svg viewBox="0 0 12 12"><path d="M2.6 6.4l2.3 2.3 4.5-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const W = {
  en: {
    deck: 'Dragons of Tarkir', cards: '100 cards', count: (n) => `${n} printings`,
    kind: { Borderless: 'Borderless', Showcase: 'Showcase', 'Retro frame': 'Retro frame' },
    done: 'This is your Sol Ring in Dragons of Tarkir now.', all: 'Use in all my decks', back: 'Default art',
    tkTitle: 'Dragon token', tkDetail: '5/5 flying · made by Lathliss', tkTurn: 'Your turn 7 · Main 1',
    tkArt: 'Dragon art', tkKept: 'kept for this deck', plain: 'Plain',
  },
  es: {
    deck: 'Dragons of Tarkir', cards: '100 cartas', count: (n) => `${n} impresiones`,
    kind: { Borderless: 'Sin borde', Showcase: 'Showcase', 'Retro frame': 'Marco retro' },
    done: 'Este es ahora tu Sol Ring en Dragons of Tarkir.', all: 'Usar en todos mis mazos', back: 'Arte original',
    tkTitle: 'Ficha de Dragon', tkDetail: '5/5 vuela · creada por Lathliss', tkTurn: 'Tu turno 7 · Principal 1',
    tkArt: 'Arte del Dragon', tkKept: 'se guarda en este mazo', plain: 'Lisa',
  },
};

const rows = (on) => DECK.map(([n, name, cost]) => deckRow(n, name, cost, on && name === 'Sol Ring' ? 'on' : '')).join('');

/** The card's big view with its strip. `use`: index of the printing in use; `fresh`: he has just chosen it; `wait`: pictures still arriving from this index on. */
const view = (lang, use, fresh, wait = 99) => {
  const t = W[lang], p = PRINTS[use];
  const strip = PRINTS.map((q, i) => `<div class="ca-p ${i === use ? 'ca-on' : ''}">${i >= wait ? '<i class="ca-ph"></i>' : card(q.pic, 64)}<b>${q.set}</b><span>${q.year}</span>${q.kind ? `<em>${t.kind[q.kind]}</em>` : ''}</div>`).join('');
  return `${screen(t.deck, t.cards, rows(true))}<div class="ca-v">
<div class="ca-h"><div><b>Sol Ring</b><span>${t.deck}</span></div><i>✕</i></div>
<div class="ca-big">${card(p.pic, 236)}</div>
<p class="ca-set">${p.name} <s>·</s> ${p.year}${p.kind ? ` <s>·</s> ${t.kind[p.kind]}` : ''}</p>
<div class="ca-n">${t.count(PRINTS.length)}</div>
<div class="ca-st">${strip}</div>
${fresh ? `<p class="ca-ok">${TICK}${t.done}</p><div class="ca-go"><b>${t.all}</b><span>${t.back}</span></div>` : ''}
</div>`;
};

/** The slim strip for a token, resting on the bottom line. */
const tokenRow = (lang) => {
  const t = W[lang];
  return `<div class="ca-tk" style="visibility:hidden"><u></u><div class="ca-tw"><b>${t.tkArt}</b><span>${t.tkKept}</span></div>
${TOKENS.map((k, i) => `<div class="ca-t ${i === 0 ? 'ca-on' : ''}">${card(k.pic, 32)}<b>${k.set}</b></div>`).join('')}
<div class="ca-t"><i class="ca-pl"><s>Dragon</s><s>5/5</s></i><b>${t.plain}</b></div></div>`;
};

export default [{
  id: 'p-strip',
  name: 'The card and a strip',
  idea: 'There is no picker: when you open a card large, its other printings rest under it in one small strip that slides sideways, and a tap on one puts it on the big card at once. A new token brings the same strip, slim, above the bottom line for a few seconds; ignore it and it leaves.',
  taps: '2 taps from the deck page (the card, a printing); a long press and 1 tap at the table; 1 tap for a token',
  css: `
/* 1 · the pressed row */
.o-p-strip .dk.on{position:relative}
.o-p-strip.c-where .dk.on::after{content:'';position:absolute;left:46%;top:50%;width:40px;height:40px;margin-top:-20px;border-radius:50%;background:color-mix(in srgb,var(--tx) 13%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--tx) 22%,transparent)}
/* 2 · the card's big view: the card, one line, the strip */
.o-p-strip .ca-v{position:absolute;inset:0;background:var(--bg);display:flex;flex-direction:column;font-family:WS,sans-serif}
.o-p-strip .ca-h{display:flex;align-items:flex-start;justify-content:space-between;padding:54px 20px 0}
.o-p-strip .ca-h b{display:block;font:600 20px/26px NS,serif;color:var(--tx)}
.o-p-strip .ca-h span{display:block;font-size:13px;line-height:18px;color:var(--mu)}
.o-p-strip .ca-h i{font-style:normal;font-size:18px;line-height:26px;color:var(--mu);width:44px;text-align:right}
.o-p-strip .ca-big{display:flex;justify-content:center;margin-top:16px}
.o-p-strip .ca-big .cd{border-radius:11px;box-shadow:0 18px 44px rgba(0,0,0,.55)}
.o-p-strip .ca-set{margin:14px 20px 0;text-align:center;font:400 14.5px/20px NS,serif;color:var(--t2)}
.o-p-strip .ca-set s{text-decoration:none;color:var(--mu);margin:0 2px}
.o-p-strip .ca-n{margin:22px 20px 0;font-size:12px;line-height:16px;color:var(--mu)}
.o-p-strip .ca-st{display:flex;gap:12px;padding:10px 20px 0;overflow:hidden;-webkit-mask-image:linear-gradient(to right,#000 82%,transparent);mask-image:linear-gradient(to right,#000 82%,transparent)}
.o-p-strip .ca-p{flex:none;width:64px;display:flex;flex-direction:column}
.o-p-strip .ca-p .cd,.o-p-strip .ca-ph{display:block;border-radius:4px;margin-bottom:7px}
.o-p-strip .ca-ph{width:64px;height:92px;background:linear-gradient(110deg,var(--sf),var(--el) 50%,var(--sf))}
.o-p-strip .ca-p b{font:600 12.5px/16px WS,sans-serif;letter-spacing:.3px;color:var(--t2)}
.o-p-strip .ca-p span{position:relative;margin:-16px 0 0;text-align:right;font-size:12.5px;line-height:16px;color:var(--mu)}
.o-p-strip .ca-p em{font-style:normal;font-size:11px;line-height:15px;color:var(--mu);white-space:nowrap}
.o-p-strip .ca-p.ca-on .cd{box-shadow:0 0 0 1.5px var(--g),0 0 16px color-mix(in srgb,var(--g) 55%,transparent)}
.o-p-strip .ca-p.ca-on b{color:var(--g)}
/* 3 · after a tap: one sentence, the second step, the way back */
.o-p-strip .ca-ok{margin:18px 20px 0;display:flex;align-items:center;gap:7px;font:400 14px/20px NS,serif;color:var(--t2)}
.o-p-strip .ca-ok svg{flex:none;width:12px;height:12px;color:var(--g)}
.o-p-strip .ca-go{margin:2px 20px 0;height:44px;display:flex;align-items:center;justify-content:space-between}
.o-p-strip .ca-go b{font:500 14.5px/44px WS,sans-serif;color:var(--tx)}
.o-p-strip .ca-go span{font:400 14.5px/44px WS,sans-serif;color:var(--mu)}
/* 4 · a token: the same strip, slim, resting on the bottom line; the hairline runs out and it leaves */
.o-p-strip .cd.ca-new{box-shadow:0 0 0 1px var(--g),0 0 12px color-mix(in srgb,var(--g) 60%,transparent)}
.o-p-strip .ca-tk{position:absolute;left:0;right:0;box-sizing:border-box;height:78px;padding:9px 8px 0 14px;display:flex;align-items:flex-start;background:var(--bg2);font-family:WS,sans-serif}
.o-p-strip .ca-tk u{position:absolute;left:0;top:0;right:0;height:1px;background:var(--bd)}
.o-p-strip .ca-tk u::after{content:'';position:absolute;left:0;top:0;height:1px;width:64%;background:var(--g);opacity:.8}
.o-p-strip .ca-tw{flex:1;min-width:0;align-self:center;padding-bottom:9px}
.o-p-strip .ca-tw b{display:block;font:500 14px/19px NS,serif;color:var(--tx)}
.o-p-strip .ca-tw span{display:block;font-size:12px;line-height:16px;color:var(--mu)}
.o-p-strip .ca-t{flex:none;width:46px;display:flex;flex-direction:column;align-items:center}
.o-p-strip .ca-t .cd,.o-p-strip .ca-pl{display:block;border-radius:3px;margin-bottom:5px}
.o-p-strip .ca-t b{font:500 11px/14px WS,sans-serif;letter-spacing:.2px;color:var(--mu)}
.o-p-strip .ca-t.ca-on .cd{box-shadow:0 0 0 1.5px var(--g),0 0 10px color-mix(in srgb,var(--g) 55%,transparent)}
.o-p-strip .ca-t.ca-on b{color:var(--g)}
.o-p-strip .ca-pl{width:32px;height:45px;box-sizing:border-box;background:var(--el);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px}
.o-p-strip .ca-pl s{text-decoration:none;font:500 7px/9px WS,sans-serif;color:var(--t2)}
.o-p-strip .ca-pl s+s{font-size:9px;line-height:11px;color:var(--tx)}
`,
  cases: {
    where: (lang) => ({ modal: screen(W[lang].deck, W[lang].cards, rows(true)) }),
    pick: (lang) => ({ modal: view(lang, 0, false, 4) }),
    scope: (lang) => ({ modal: view(lang, 1, true) }),
    token: (lang) => {
      const t = W[lang];
      return {
        who: 'you', yours: true, bar: 'mine', label: t.tkTurn,
        mine: [['shaman', 'hoarder', 'atarka', 'tyrant', 'lathliss', ['tyrant', 'ca-new']], ['tempest', 'oath', 'myring', 'mysignet', 'mygreaves', 'amulet'], ['l0', 'l1', 'l2', 'l3', 'l4', 'l5', 'l6']],
        line: { title: t.tkTitle, detail: t.tkDetail, card: 'tyrant' },
        over: tokenRow(lang),
      };
    },
    es: (lang) => ({ modal: view(lang, 0, false, 4) }),
  },
  mount(ph, kase, h) {
    if (kase !== 'token') return;
    const tk = ph.querySelector('.ca-tk'), ln = h.box('.ln');
    if (!tk || !ln) return;
    tk.style.top = `${ln.y - 78}px`; tk.style.visibility = 'visible';
  },
}];
