/**
 * See-and-use council (docs/SEE_AND_USE_COUNCIL.md): what a card or a player has on it is said in the
 * player's language, with the card that did it and how long it lasts. These chips and lines were written in
 * English in the code, so a phone in Spanish read "Goaded · by Ana · until their next turn".
 */
import i18n from '@/constants/i18n';
import { iconLines } from '@/components/table/cardIcons';
import { chosenSubtitle, permanentStatus, playerBadges } from '@/components/table/playerStatus';
import { cardPt } from '@/components/table/pt';
import { choiceValue, untilWords } from '@/components/table/stateWords';
import { apply, createTable, type CardDef, type TableEvent, type TableState } from '@/game';

const d = (name: string): CardDef => ({ id: name, name, typeLine: 'Creature — Spirit', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: '1', toughness: '1' });

function table(): { s: TableState; iid: string } {
  const deck = { deckId: 'a', name: 'a', commanders: [], library: [{ def: d('Wisp'), quantity: 3 }] };
  let s = createTable([{ name: 'Gabo', deck }, { name: 'Ana', deck }]);
  s = { ...s, turn: 6 };
  const iid = s.players[0].zones.library[0];
  const put = (e: TableEvent) => { s = apply(s, e); };
  put({ type: 'move', seat: 0, iids: [iid], to: 'battlefield' });
  put({ type: 'counter', seat: 0, iid, kind: '+1/+1', delta: 2 } as TableEvent);
  put({ type: 'counter', seat: 0, iid, kind: 'charge', delta: 1 } as TableEvent);
  for (const [key, value] of Object.entries({ level: '2', suspected: '1', color: 'G', player: '1' })) put({ type: 'choose', seat: 0, iid, key, value } as TableEvent);
  const card = { ...s.cards[iid], goadedBy: [1] };
  const players = s.players.map((p, i) => (i === 0 ? { ...p, counters: { energy: 1, rad: 3 } } : p));
  const rule = (action: string) => ({ kind: 'cant', action });
  const overlay = {
    skips: [{ seat: 0, what: 'draw' }], extraTurns: [0], extraCombats: 2, cityBlessing: { 0: true },
    playerEffects: [{ seq: 1, seat: 0, rule: rule('gain_life'), source: 'Leyline', until: 'end_of_turn' }, { seq: 2, seat: 0, extraLands: 1, until: 'end_of_turn' }],
    effects: [{ seq: 3, iid, kind: 'regen', until: 'end_of_turn' }, { seq: 4, iid, kind: 'rule', rule: rule('block'), until: 'end_of_turn' }],
    mayPlay: [{ seat: 0, iids: [iid], mode: 'cast', free: true, until: 'until_your_next_turn' }], delayed: [], exiledWith: {}, hidden: {},
  };
  s = { ...s, activeSeat: 0, monarch: 0, cards: { ...s.cards, [iid]: card }, players, rules: { overlay } as never } as TableState;
  return { s, iid };
}
const said = (s: TableState, iid: string) => [
  ...permanentStatus(s, iid, 0).map((c) => [c.name, c.source, c.until].filter(Boolean).join(' · ')),
  ...playerBadges(s, 0).map((b) => b.line), ...iconLines(s, iid), chosenSubtitle(s, s.cards[iid]), ...(cardPt(s.defs[s.cards[iid].defId], s.cards[iid])?.lines ?? []),
];

afterEach(async () => { await i18n.changeLanguage('en'); });

it('English: each state with its cause and how long', async () => {
  await i18n.changeLanguage('en');
  const { s, iid } = table();
  expect(said(s, iid)).toEqual(expect.arrayContaining([
    'Level 2 · its Class level', "Suspected · menace, can't block", 'Green · chosen colour', 'Ana · chosen player', 'Goaded · by Ana · until their next turn',
    'Regenerates · a regeneration shield · until end of turn', "Can't block · an effect · until end of turn", 'You may cast it · without paying its mana cost · until your next turn',
    '1 energy counter', '3 rad counters', "Can't gain life · from Leyline · until end of turn", 'May play 1 more land · until end of turn', 'Skips their next draw step',
    '1 extra turn to come (500.7)', '2 more combat phases this turn (500.8)', '2 +1/+1 counters', 'printed 1/1', '+2/+2 from counters', '= 3/3',
  ]));
});

it('Spanish: the same states, no English left but card names, keywords and counter names', async () => {
  await i18n.changeLanguage('es');
  const { s, iid } = table();
  const lines = said(s, iid);
  expect(lines).toEqual(expect.arrayContaining([
    'Nivel 2 · su nivel de Clase', 'Verde · color elegido', 'Provocada · por Ana · hasta su próximo turno', 'No puede bloquear · un efecto · hasta el final del turno',
    'Puedes lanzarla · sin pagar su costo de maná · hasta tu próximo turno', '1 contador energy', 'No puede ganar vidas · de Leyline · hasta el final del turno',
    'Se salta su próximo paso de robar', '2 combates más este turno (500.8)', 'impresa 1/1', '+2/+2 por contadores',
  ]));
  expect(lines.join('\n')).not.toMatch(/\b(until|from|by|chosen|counters?|turn|the|can't|may|printed)\b/i);
});

it("durations: the engine's codes and its own English say the same; one it has no words for is kept", async () => {
  await i18n.changeLanguage('es');
  expect(untilWords('end_of_turn')).toBe('hasta el final del turno');
  expect(untilWords('until end of turn')).toBe('hasta el final del turno');
  expect(untilWords('permanent')).toBe('');
  expect(untilWords('while_it_rains')).toBe('while it rains');
  expect(choiceValue('creature_type', 'Elf')).toBe('Elf');
});
