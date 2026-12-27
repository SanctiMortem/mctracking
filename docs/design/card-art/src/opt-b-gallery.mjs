/**
 * Choosing a card's art, direction "the gallery": one quiet row "Art" in the card's big view (a long press on a card of the
 * deck's list goes straight there) opens one calm sheet that is a small gallery: the printings three across, big enough to
 * judge the art, set and year in small type under each, the kind as a quiet word. The one in use has a fine gold line under
 * it; the one he is looking at is lit, not framed. One gold button confirms; "Default art" is a plain link. A token made at
 * the table gets one slim sentence above the bottom line that opens the same gallery, and fades if ignored.
 */
import { action, card, DECK, deckRow, PRINTS, screen, sheet, TOKENS } from './kit.mjs';

const W = {
  en: {
    deck: '100 cards', type: 'Artifact · 1 in this deck', art: 'Art', artSub: (n) => `Art · ${n} printings`,
    inUse: 'In use', kinds: { Borderless: 'Borderless', Showcase: 'Showcase', 'Retro frame': 'Retro frame' },
    use: 'Use this art', def: 'Default art',
    now: 'Your Sol Ring in Dragons of Tarkir now looks like this.', seen: 'The table sees it too.',
    all: 'Use in all my decks', allHint: '3 more have Sol Ring', back: '‹ All 9 printings',
    tok: 'Dragon token', tokSub: '5/5 · this deck remembers your choice', ask: 'choose its art', before: 'A moment before, at the table',
    made: 'made by Lathliss, Dragon Queen · 5/5 flying', plain: 'Plain', plainSub: 'no picture',
  },
  es: {
    deck: '100 cartas', type: 'Artefacto · 1 en este mazo', art: 'Arte', artSub: (n) => `Arte · ${n} ediciones`,
    inUse: 'En uso', kinds: { Borderless: 'Sin borde', Showcase: 'Showcase', 'Retro frame': 'Marco retro' },
    use: 'Usar este arte', def: 'Arte por defecto',
    now: 'Tu Sol Ring en Dragons of Tarkir ahora se ve así.', seen: 'La mesa también lo ve.',
    all: 'Usar en todos mis mazos', allHint: '3 más tienen Sol Ring', back: '‹ Las 9 ediciones',
    tok: 'Ficha de Dragon', tokSub: '5/5 · este mazo recuerda tu elección', ask: 'elige su arte', before: 'Un momento antes, en la mesa',
    made: 'creada por Lathliss, Dragon Queen · 5/5 vuela', plain: 'Lisa', plainSub: 'sin imagen',
  },
};
const CW = 105;

/** One printing of the gallery: the picture, a fine line under it (gold when in use), set and year, then the quiet word. */
const tile = (t, p, { now = false, sel = false, wait = false, pic } = {}) => `<div class="ga-t ${now ? 'ga-now' : ''} ${sel ? 'ga-sel' : ''}">
<div class="ga-p">${pic ?? (wait ? '<i class="ga-wait"></i>' : card(p.pic, CW))}</div><u></u>
<p><b>${p.set}</b>${p.year ? ` · ${p.year}` : ''}</p><small>${[now ? `<em>${t.inUse}</em>` : '', p.kind ? (t.kinds[p.kind] ?? p.kind) : ''].filter(Boolean).join(' · ')}</small></div>`;

const foot = (t, hint) => `<div class="ga-f">${action(t.use, hint, 'pri')}<div class="ga-def">${t.def}</div></div>`;

/** Step 2: the gallery, just after he has touched the second printing to look at it. */
const gallery = (lang) => {
  const t = W[lang], sel = PRINTS[1];
  return sheet('Sol Ring', t.artSub(PRINTS.length), `<div class="ga-g">${PRINTS.map((p, i) => tile(t, p, { now: p.now, sel: i === 1, wait: i === PRINTS.length - 1 })).join('')}</div>${foot(t, `${sel.set} · ${sel.year}`)}`, 'ga-sh');
};

export default [{
  id: 'p-gallery',
  name: 'A small gallery',
  idea: 'A quiet row “Art” in the card’s big view opens one calm sheet: the printings three across, big enough to judge, with set and year under each and a fine gold line under the one in use. He touches one to look, compares as long as he likes, and one gold button makes it his; a new token gets a single slim sentence that opens the same gallery.',
  taps: '4 taps from the deck page (3 with a long press on the card); 4 at the table; 3 for a token',
  css: `
.o-p-gallery .ga-sh .sh-b{padding:14px 16px 6px;gap:0}
/* 1 · the card's big view with its quiet row */
.o-p-gallery .ga-big{display:flex;justify-content:center;padding:4px 0 16px}
.o-p-gallery .ga-big .cd{border-radius:7px;box-shadow:0 8px 26px rgba(0,0,0,.45)}
.o-p-gallery .ga-row{position:relative;min-height:48px;display:flex;align-items:center;justify-content:space-between;border-top:1px solid var(--bd);border-bottom:1px solid var(--bd);margin-bottom:10px}
.o-p-gallery .ga-row b{font:500 15px/20px WS,sans-serif;color:var(--tx)}
.o-p-gallery .ga-row span{font:400 13.5px/18px WS,sans-serif;color:var(--mu)}
.o-p-gallery .ga-row span em{font-style:normal;margin-left:8px;color:var(--t2)}
.o-p-gallery .ga-row::after{content:'';position:absolute;left:46%;top:50%;width:40px;height:40px;margin-top:-20px;border-radius:50%;background:color-mix(in srgb,var(--tx) 12%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--tx) 20%,transparent)}
/* 2 · the gallery */
.o-p-gallery .ga-g{display:grid;grid-template-columns:repeat(3,${CW}px);justify-content:space-between;row-gap:14px;height:496px;overflow:hidden;padding-top:6px;margin-top:-6px;-webkit-mask-image:linear-gradient(#000 0,#000 418px,transparent 492px);mask-image:linear-gradient(#000 0,#000 418px,transparent 492px)}
.o-p-gallery .ga-t{display:flex;flex-direction:column;min-height:190px}
.o-p-gallery .ga-p{width:${CW}px;height:${Math.round(CW * 1.4)}px;border-radius:5px;overflow:hidden;display:flex;align-items:flex-start;background:var(--bg2)}
.o-p-gallery .ga-p .cd{display:block;flex:none;border-radius:5px}
.o-p-gallery .ga-wait{display:block;width:100%;height:100%;background:linear-gradient(160deg,var(--el),var(--sf))}
.o-p-gallery .ga-t u{display:block;height:1.5px;margin-top:6px;background:transparent;text-decoration:none}
.o-p-gallery .ga-now u{background:var(--g)}
.o-p-gallery .ga-t p{height:16px;margin:6px 0 0;font:400 12.5px/16px WS,sans-serif;color:var(--t2);white-space:nowrap}
.o-p-gallery .ga-t p b{font-weight:600;letter-spacing:.3px;color:var(--tx)}
.o-p-gallery .ga-t small{display:block;height:15px;font:400 11.5px/15px WS,sans-serif;color:var(--mu);white-space:nowrap}
.o-p-gallery .ga-t small em{font-style:normal;color:var(--g)}
.o-p-gallery .ga-sel .ga-p{overflow:visible;box-shadow:0 0 0 1px color-mix(in srgb,var(--tx) 30%,transparent),0 0 22px 3px color-mix(in srgb,var(--tx) 34%,transparent)}
.o-p-gallery .ga-f{display:flex;flex-direction:column}
.o-p-gallery .ga-def{height:46px;display:flex;align-items:center;justify-content:center;font:400 14px/18px WS,sans-serif;color:var(--t2)}
/* 3 · after "Use this art" */
.o-p-gallery .ga-done{display:flex;gap:16px;align-items:flex-start;padding:2px 0 16px}
.o-p-gallery .ga-done .ga-t{flex:none;min-height:0}
.o-p-gallery .ga-done .ga-p{width:124px;height:${Math.round(124 * 1.4)}px}
.o-p-gallery .ga-say{flex:1;padding-top:10px}
.o-p-gallery .ga-say p{height:auto;margin:0;font:500 16px/23px NS,serif;color:var(--tx)}
.o-p-gallery .ga-say span{display:block;margin-top:10px;font:400 13px/18px WS,sans-serif;color:var(--t2)}
.o-p-gallery .ga-say span+span{margin-top:8px;color:var(--mu)}
.o-p-gallery .ga-lk{display:flex;justify-content:space-between;height:46px;align-items:center;font:400 14px/18px WS,sans-serif;color:var(--t2);padding:0 2px}
/* 4 · a token */
.o-p-gallery .ga-tk .ga-g{height:auto;-webkit-mask-image:none;mask-image:none;padding-bottom:8px}
.o-p-gallery .ga-plain{width:100%;height:100%;box-sizing:border-box;border:1px solid var(--bd2);border-radius:5px;background:var(--el);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px}
.o-p-gallery .ga-plain b{font:600 14px/18px NS,serif;color:var(--tx)}.o-p-gallery .ga-plain s{text-decoration:none;font:500 13px/16px WS,sans-serif;color:var(--t2)}
.o-p-gallery .ga-was{position:relative;margin:0 12px 14px;padding:8px 10px 10px;border-radius:12px;background:color-mix(in srgb,var(--bg) 86%,transparent)}
.o-p-gallery .ga-was>small{display:block;margin:0 0 6px 2px;font:400 11.5px/15px WS,sans-serif;color:var(--mu)}
.o-p-gallery .ga-ask{display:flex;align-items:center;height:30px;padding-left:2px;font:400 13.5px/20px NS,serif;color:var(--tx)}
.o-p-gallery .ga-ask em{font-style:normal;color:var(--mu);margin:0 7px}.o-p-gallery .ga-ask i{font-style:normal;color:var(--g);margin-left:6px}
.o-p-gallery .ga-ln{display:flex;align-items:center;gap:10px;height:52px;padding:0 10px;border-radius:8px;background:var(--sf);border:1px solid var(--bd)}
.o-p-gallery .ga-ln .cd{border-radius:3px;flex:none}
.o-p-gallery .ga-ln b{display:block;font:600 14px/18px WS,sans-serif;color:var(--tx)}.o-p-gallery .ga-ln span{display:block;font:400 12px/16px WS,sans-serif;color:var(--mu)}
`,
  cases: {
    where: (lang) => {
      const t = W[lang];
      return { modal: screen('Dragons of Tarkir', t.deck, DECK.map(([n, name, cost]) => deckRow(n, name, cost, name === 'Sol Ring' ? 'on' : '')).join(''))
        + sheet('Sol Ring', t.type, `<div class="ga-big">${card('ring', 150)}</div><div class="ga-row"><b>${t.art}</b><span>Commander 2021 · 2021<em>›</em></span></div>`, 'ga-sh') };
    },
    pick: (lang) => ({ modal: gallery(lang) }),
    scope: (lang) => {
      const t = W[lang], p = PRINTS[1];
      return { modal: sheet('Sol Ring', t.art, `<div class="ga-done"><div class="ga-t ga-now"><div class="ga-p">${card(p.pic, 124)}</div><u></u></div>
<div class="ga-say"><p>${t.now}</p><span>${p.name} · ${p.year}<br>${t.kinds[p.kind]}</span><span>${t.seen}</span></div></div>
${action(t.all, t.allHint)}<div class="ga-lk"><span>${t.back}</span><span>${t.def}</span></div>`, 'ga-sh') };
    },
    token: (lang) => {
      const t = W[lang], sel = TOKENS[1];
      const tiles = TOKENS.map((p, i) => tile(t, p, { now: i === 0, sel: i === 1 })).join('')
        + tile(t, { set: t.plain, kind: t.plainSub }, { pic: `<div class="ga-plain"><b>Dragon</b><s>5/5</s></div>` });
      return {
        line: { title: t.tok, detail: t.made, card: 'tyrant' },
        modal: `<div class="scrim"></div><div class="ga-was"><small>${t.before}</small><div class="ga-ask">${t.tok}<em>·</em>${t.ask}<i>›</i></div><div class="ga-ln">${card('tyrant', 28)}<div><b>${t.tok}</b><span>${t.made}</span></div></div></div>`
          + sheet(t.tok, t.tokSub, `<div class="ga-g">${tiles}</div>${foot(t, `${sel.set} · ${sel.year}`)}`, 'ga-sh ga-tk').replace('<div class="scrim"></div>', ''),
      };
    },
    es: (lang) => ({ modal: gallery(lang) }),
  },
}];
