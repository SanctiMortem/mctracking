/** The game log, the words under a mana row and the shield and stun counters on a phone in Spanish; in English all of it is as it was. */
import i18n from '@/constants/i18n';
import { logWords, manaWords } from '@/components/table/logWords';
import { counterLabel, counterWords } from '@/components/table/stateWords';
import { createTable, type CardDef, type TableEvent, type TableState } from '@/game';
import { castWords, describe as lineOf, withActor } from '@/game/describe';

const d = (name: string): CardDef => ({ id: name, name, typeLine: 'Creature — Bear', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: '2', toughness: '2' });
const deck = { deckId: 'a', name: 'a', commanders: [], library: [{ def: d('Bear, the Bold'), quantity: 9 }] };

/** A table with a card in play, one in the hand, one in the graveyard. */
function table(): { s: TableState; field: string; hand: string; gy: string } {
  const s = structuredClone(createTable([{ name: 'Gabo', deck }, { name: 'Ana', deck }]));
  const z = s.players[0].zones, [field, gy, hand] = [z.library.pop()!, z.library.pop()!, z.hand[0] ?? z.library.pop()!];
  z.battlefield.push(field); z.graveyard.push(gy);
  if (!z.hand.includes(hand)) z.hand.push(hand);
  return { s, field, hand, gy };
}

/** What the log writes of each kind of event, in English. */
function lines(): string[] {
  const { s, field, hand, gy } = table(), seat = 0;
  const e = (x: Record<string, unknown>) => ({ seat, ...x }) as unknown as TableEvent;
  const events = [
    e({ type: 'shuffle' }), e({ type: 'draw', count: 1 }), e({ type: 'draw', count: 2 }), e({ type: 'draw', count: 1, by: field }), e({ type: 'draw', count: 999 }), e({ type: 'mill', count: 3 }),
    e({ type: 'move', iids: [hand], to: 'battlefield' }), e({ type: 'move', iids: [hand], to: 'battlefield', entersTapped: true }), e({ type: 'move', iids: [gy], to: 'battlefield', put: true, entersTapped: true }),
    e({ type: 'move', iids: [hand], to: 'battlefield', resolved: true }), e({ type: 'move', iids: [hand], to: 'battlefield', cast: { kicked: 1, from: 'graveyard', commanderTax: 2 } }),
    e({ type: 'move', iids: [field], to: 'graveyard' }), e({ type: 'move', iids: [field], to: 'graveyard', sacrifice: true }), e({ type: 'move', iids: [hand], to: 'graveyard' }), e({ type: 'move', iids: [field], to: 'exile' }),
    e({ type: 'move', iids: [gy], to: 'library', where: 'top' }), e({ type: 'move', iids: [gy], to: 'library', where: 'bottom' }), e({ type: 'move', iids: [gy], to: 'library', where: 'bottom', random: true }), e({ type: 'move', iids: [gy], to: 'library', shuffled: true }),
    e({ type: 'move', iids: [gy], to: 'library', where: 'top', under: 2 }), e({ type: 'move', iids: ['?', '?'], to: 'library', kept: { by: 'scry', of: 2 } }), e({ type: 'move', iids: ['?', '?'], to: 'library', kept: { by: 'surveil', of: 3 } }),
    e({ type: 'tap', iids: [field], tapped: true }), e({ type: 'tap', iids: [field], tapped: false }), e({ type: 'untap_all' }), e({ type: 'flip', iid: field, faceDown: true }), e({ type: 'transform', iid: field }),
    e({ type: 'counter', iid: field, kind: 'stun', delta: 1 }), e({ type: 'counter', iid: field, kind: '+1/+1', delta: -2 }), e({ type: 'attach', iid: field, to: gy }), e({ type: 'attach', iid: field, to: null }),
    e({ type: 'token_create', def: d('Egg'), count: 1 }), e({ type: 'token_create', def: d('Egg'), count: 3, tapped: true }), e({ type: 'copy', iid: field }), e({ type: 'top_revealed', on: true }), e({ type: 'top_revealed', on: false }),
    e({ type: 'hand_shown', to: [1] }), e({ type: 'hand_shown', to: [] }), e({ type: 'begin_turn' }), e({ type: 'next_turn' }), e({ type: 'reveal', iids: [hand] }), e({ type: 'become_copy', iid: field, of: null }), e({ type: 'become_copy', iid: field, of: s.cards[gy].defId }),
    e({ type: 'search_library', found: [] }), e({ type: 'search_library', found: [{ iid: gy, to: 'battlefield', tapped: true }] }), e({ type: 'search_library', found: [{ iid: gy, to: 'hand' }] }), e({ type: 'control', iid: field, controller: 1 }),
    e({ type: 'choose', iid: field, key: 'level', value: '2' }), e({ type: 'choose', iid: field, key: 'suspected', value: '1' }), e({ type: 'choose', iid: field, key: 'color', value: 'red' }), e({ type: 'phase', iids: [field], out: true }), e({ type: 'phase', iids: [field], out: false }),
    e({ type: 'goad', iids: [field] }), e({ type: 'goad', iids: [field], end: true }), e({ type: 'monstrous', iid: field }), e({ type: 'designation', which: 'monarch' }), e({ type: 'designation', which: 'initiative' }),
    e({ type: 'player_lost', reason: 'life' }), e({ type: 'player_lost', reason: 'commander_damage' }), e({ type: 'player_lost', reason: 'conceded' }), e({ type: 'life', delta: -3 }), e({ type: 'poison', delta: 1 }), e({ type: 'player_counter', kind: 'energy', delta: 2 }),
    e({ type: 'mulligan' }), e({ type: 'keep' }), e({ type: 'dice', sides: 2, result: 1 }), e({ type: 'dice', sides: 20, result: 7 }), e({ type: 'dice', sides: 3, result: 2, pick: true }), e({ type: 'look_top', count: 3 }), e({ type: 'search' }),
    e({ type: 'starting_player', rounds: [[[0, 17], [1, 17]], [[0, 4], [1, 12]]] }),
    ...(['untap', 'upkeep', 'draw', 'main1', 'beginning_of_combat', 'declare_attackers', 'declare_blockers', 'combat_damage', 'end_of_combat', 'main2', 'end', 'cleanup'].map((step) => e({ type: 'step', step }))),
  ];
  return [...events.map((x) => lineOf(s, x)), 'Shuffled and drew 7', 'Resumed the saved game', castWords('Bear', { x: 3, free: true })];
}

describe('the game log in Spanish', () => {
  beforeAll(async () => { await i18n.changeLanguage('es'); });
  afterAll(async () => { await i18n.changeLanguage('en'); });

  it('says every line it writes, and keeps the names', () => {
    const all = lines();
    const left = all.filter((l) => logWords(l) === l);
    expect(left).toEqual([]);
    const said = all.map(logWords);
    expect(said.map((l) => l.split('Bear, the Bold').join('')).filter((l) => /\b(the|with|from|library|card|cards|token|turn|life|drew|cast)\b/i.test(l))).toEqual([]);
    expect(said.filter((l) => /logSays|\{\{/.test(l))).toEqual([]);
    for (const [k, l] of all.entries()) if (l.includes('Bear, the Bold')) expect(said[k]).toContain('Bear, the Bold');
  });

  it('says who did it in front, and whose it was behind', () => {
    expect(logWords(withActor('Cast Bear (kicked, from the graveyard)', 'Ana', ['Gabo', 'Ana']))).toBe('Ana: Lanza Bear (con kicker, desde el cementerio)');
    expect(logWords('Ana cast Bear')).toBe('Ana: Lanza Bear');
    expect(logWords('Drew 2 cards (Ana)')).toBe('Roba 2 cartas (Ana)');
    expect(logWords('Drew a card (Ana) with Baleful Strix')).toBe('Roba una carta (Ana) con Baleful Strix');
    expect(logWords('3 Egg tokens, Face-down creature 2 and 4 more died')).toBe('Muere 3 fichas de Egg, Criatura boca abajo 2 y 4 más');
  });

  it('says a move by hand piece by piece, and leaves what it does not know', () => {
    expect(logWords("By hand: tapped Bear; Ana's life −2; something new")).toBe('A mano: gira Bear; vidas de Ana −2; something new');
    expect(logWords('A line of tomorrow')).toBe('A line of tomorrow');
  });

  it('says what a mana ability makes, and leaves a text that says more', () => {
    expect(manaWords('{1}, {T}: Add {B}{R}.')).toBe('{1}, {T}: agrega {B}{R}.');
    expect(manaWords('{T}: Add {W}, {U}, or {B}.')).toBe('{T}: agrega {W}, {U} o {B}.');
    expect(manaWords('{T}, Sacrifice this artifact: Add one mana of any color.')).toBe('{T}, sacrificarlo: agrega un maná de cualquier color.');
    expect(manaWords('{T}, Pay 1 life: Add {B}.')).toBe('{T}, pagar 1 vida: agrega {B}.');
    expect(manaWords('{T}: Add {G}. Then do another thing.')).toBe('{T}: Add {G}. Then do another thing.');
  });

  it('names the shield and stun counters', () => {
    expect([counterLabel('shield'), counterLabel('stun'), counterLabel('loyalty')]).toEqual(['escudo', 'aturdimiento', 'loyalty']);
    expect([counterWords(1, 'stun'), counterWords(2, 'shield')]).toEqual(['1 contador de aturdimiento', '2 contadores de escudo']);
  });
});

it('English: as it was written', () => {
  for (const l of lines()) expect(logWords(l)).toBe(l);
  expect(manaWords('{T}: Add {G}.')).toBe('{T}: Add {G}.');
  expect([counterLabel('stun'), counterWords(2, 'shield')]).toEqual(['stun', '2 shield counters']);
});
