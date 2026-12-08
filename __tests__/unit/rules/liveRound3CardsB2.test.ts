/**
 * Round 3, cards M–Z, second file: combat memory ("players who attacked you during their last
 * turn"), escape (702.138), cards exiled instead of reaching a graveyard and played for life,
 * and preparation cards (723).
 * Made-up cards; records are given directly where the reader can't word it.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { cast as castSelf, chars, names, notes, rec, settle, setup, spell, table, toTurn, type CardSpec, type LiveTable } from './liveZonesKit';

const live = (cards: Record<string, CardSpec>, seats: string[][], records: Record<string, CardBehaviour> = {}) => table(cards, seats, records, false);
/** Pass priority until the table reaches `step` or something is asked. */
function passUntil(g: LiveTable, step: string) {
  for (let i = 0; i < 30 && g.t.step !== step && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
}
void castSelf; void chars; void names; void notes; void rec; void setup; void spell; void settle;

describe('"can attack players who attacked you during their last turn as though it didn\'t have defender"', () => {
  const CARDS: Record<string, CardSpec> = { Sentinel: ['Artifact Creature — Wall', 'Defender\nThis creature can attack players who attacked you during their last turn as though it didn\'t have defender.', ['2', '5']] };

  it('only the player who attacked you last turn is offered as someone it can attack', () => {
    const g = live(CARDS, [['Sentinel'], ['Ogre'], ['Bear']]);
    g.put(0, 'Sentinel').put(1, 'Ogre').put(2, 'Bear').act({ kind: 'start' });
    // Turn 1 (yours): nobody attacked you yet: the wall can't attack at all.
    passUntil(g, 'declare_attackers');
    expect(g.question?.kind === 'choose_objects' ? g.question.among : []).not.toContain(g.field('Sentinel')[0]);
    // Ana (seat 1) attacks you with her Ogre; Cara (seat 2) attacks nobody.
    toTurn(g, 1);
    passUntil(g, 'declare_attackers');
    const ogre = g.field('Ogre', 1)[0];
    for (let i = 0; i < 12 && g.t.activeSeat === 1; i++) {
      const q = g.question;
      if (g.snap.pending && q?.kind === 'choose_objects') g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: q.among.includes(ogre) ? [ogre] : q.among.includes('p0') ? ['p0'] : [] });
      else if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: (q?.kind === 'choose_option' ? (q.options as unknown[]).findIndex((o) => /Gabo/.test(String(o))) : true) as never });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 1 });
    }
    expect(g.t.players[0].life).toBe(36);
    toTurn(g, 0);
    expect(g.snap.overlay.memory?.attackedLast ?? g.snap.overlay.memory).toBeDefined();
    passUntil(g, 'declare_attackers');
    const wall = g.field('Sentinel')[0];
    expect(g.question?.kind === 'choose_objects' ? g.question.among : []).toContain(wall);
    // It may attack Ana, not Cara.
    g.act({ kind: 'answer', seat: 0, answer: [wall] });
    // (With one legal player to attack there is nothing more to ask.) No blocks: Ana takes 2, Cara nothing.
    settle(g, (q) => (q.kind === 'choose_objects' ? [] : true));
    passUntil(g, 'end');
    expect(g.t.players.map((p) => p.life)).toEqual([36, 38, 40]);
  });
});

describe('escape (702.138): printed, and granted to the cards in your graveyard (Breach-style)', () => {
  const CARDS: Record<string, CardSpec> = {
    Breach: ['Enchantment', ''],
    Zap: ['Instant', 'Zap deals 3 damage to any target.', undefined, 1, '{R}'],
    Titan: ['Creature — Giant', 'Escape—{2}{G}, Exile two other cards from your graveyard.', ['6', '6'], 4, '{2}{G}{G}'],
    Hut: ['Land', ''],
    Mountain: ['Basic Land — Mountain', '({T}: Add {R}.)'],
  };
  const records = { Breach: rec('Breach', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', noun: 'card', notTypes: ['land'], zone: 'graveyard', controller: 'you' }, keywords: ['escape'], keywordCost: 'its_mana_cost', layer: '6',
    keywordExtraCosts: [{ kind: 'exile', what: { quantifier: 'another', noun: 'card', zone: 'graveyard', controller: 'you', count: 3 } }] } }]) };
  const toYard = (g: LiveTable, ...ns: string[]) => setup(g, { type: 'move', seat: 0, iids: ns.map((n) => g.hand(n)), to: 'graveyard' });
  const yard = (g: LiveTable, n: string) => g.find(0, n, 'graveyard');
  const escape = (g: LiveTable, iid: string, lands: string[]) => ({ kind: 'cast' as const, seat: 0, iid, info: { alt: 'escape' as const }, pay: { sources: lands.map((l) => ({ iid: l, index: 0 })) } });

  it('granted: cast from the graveyard for its mana cost plus exiling three other cards; it goes back to the graveyard', () => {
    const g = live(CARDS, [['Breach', 'Zap', 'Bear', 'Elf', 'Ogre', 'Hut', 'Mountain'], []], { ...records });
    g.put(0, 'Breach');
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Mountain')], to: 'battlefield' });
    toYard(g, 'Zap', 'Bear', 'Elf', 'Ogre', 'Hut');
    g.act({ kind: 'start' });
    // A land card has no escape.
    expect(g.refusal(escape(g, yard(g, 'Hut'), []))).toBeTruthy();
    g.act(escape(g, yard(g, 'Zap'), g.field('Mountain')));
    settle(g, (q) => (q.kind === 'choose_objects' && q.among.includes('p1') ? ['p1'] : q.kind === 'choose_objects' ? q.among.filter((i) => ['Bear', 'Elf', 'Ogre'].includes(g.t.defs[g.t.cards[i].defId].name)) : true));
    expect(g.t.players[1].life).toBe(37);
    expect(names(g, 'exile').sort()).toEqual(['Bear', 'Elf', 'Ogre']);
    expect(names(g, 'graveyard').sort()).toEqual(['Hut', 'Zap']);
    // Not enough other cards left to exile.
    setup(g, { type: 'tap', seat: 0, iids: g.field('Mountain'), tapped: false });
    expect(g.refusal(escape(g, yard(g, 'Zap'), g.field('Mountain')))).toMatch(/not enough cards to exile/);
  });

  it('printed escape: its own cost, from the graveyard only', () => {
    const g = live(CARDS, [['Titan', 'Bear', 'Elf', 'Forest', 'Forest', 'Forest'], []]);
    g.put(0, 'Forest', 'Forest', 'Forest');
    toYard(g, 'Titan', 'Bear', 'Elf');
    g.act({ kind: 'start' });
    g.act(escape(g, yard(g, 'Titan'), g.field('Forest')));
    expect(g.snap.stack.items[0].cast).toMatchObject({ alt: 'escape', from: 'graveyard', manaSpent: 3 });
    settle(g);
    expect(names(g, 'battlefield')).toContain('Titan');
    expect(names(g, 'exile').sort()).toEqual(['Bear', 'Elf']);
  });
});

describe("opponents' cards are exiled instead of reaching their graveyards; you may play them for life (Valgavoth-style)", () => {
  const CARDS: Record<string, CardSpec> = { Eater: ['Legendary Creature — Elder Demon', '', ['9', '9']], Zap: ['Instant', 'Zap deals 3 damage to any target.', undefined, 1, '{R}'], Hut: ['Land', ''] };
  const records = { Eater: rec('Eater', [
    { kind: 'replacement', effect: { kind: 'instead', event: { on: 'put_into_graveyard', what: { quantifier: 'a', noun: 'card', owner: 'opponent', notController: 'you' }, from: 'anywhere' }, effects: [{ kind: 'exile', what: { quantifier: 'that' } }] } },
    { kind: 'static', effect: { kind: 'play_from', who: 'you', what: { quantifier: 'a', noun: 'card', exiledWith: 'this' }, zone: 'exile', mode: 'play', ownTurnOnly: true, lifeForCost: true } },
  ]) };
  const start = () => { const g = live(CARDS, [['Eater', 'Murder', 'Murder'], ['Bear', 'Zap', 'Hut']], records); g.put(0, 'Eater').put(1, 'Bear').act({ kind: 'start' }); return g; };

  it("an opponent's creature that dies is exiled (and linked to it); your own cards still go to your graveyard", () => {
    const g = start();
    castSelf(g, 'Murder', 0, [g.field('Bear', 1)[0]]);
    settle(g);
    expect(names(g, 'exile', 1)).toEqual(['Bear']);
    expect(names(g, 'graveyard')).toEqual(['Murder']);
    expect(g.t.cards[g.t.players[1].zones.exile[0]].chosen?.exiledWith).toBe(g.field('Eater')[0]);
  });

  it('on your turn you cast it by paying life equal to its mana value; once it resolves it goes to its owner\'s graveyard, not back to exile', () => {
    const g = start();
    // The opponent discards Zap (through the engine): exiled with the Eater.
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [g.hand('Zap', 1)], to: 'graveyard' }] });
    settle(g);
    expect(names(g, 'exile', 1)).toEqual(['Zap']);
    const zap = g.t.players[1].zones.exile[0];
    g.act({ kind: 'cast', seat: 0, iid: zap });
    settle(g, (q) => (q.kind === 'choose_objects' ? ['p1'] : true));
    expect(g.t.players.map((p) => p.life)).toEqual([39, 37]);
    expect(names(g, 'graveyard', 1)).toEqual(['Zap']);
    expect(names(g, 'exile', 1)).toEqual([]);
    expect(notes(g)).toMatch(/paid 1 life rather than its mana cost/);
  });

  it("not on an opponent's turn", () => {
    const g = start();
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [g.hand('Zap', 1)], to: 'graveyard' }] });
    settle(g);
    const zap = g.t.players[1].zones.exile[0];
    toTurn(g, 1);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: zap })).toBeTruthy();
  });
});

describe('preparation cards (723): "enters prepared", then cast a copy of the prepare spell', () => {
  const CARDS: Record<string, CardSpec> = { Chaser: ['Creature — Human Wizard', '', ['2', '3'], 3, '{2}{U}'], Island: ['Basic Land — Island', '({T}: Add {U}.)'] };
  const records = { Chaser: rec('Chaser', [
    { kind: 'replacement', effect: { kind: 'enters_prepared' } },
    // (prowess, spelled out)
    { kind: 'triggered', event: { on: 'cast', who: 'you', what: { quantifier: 'a', notTypes: ['creature'] } }, effects: [{ kind: 'pump', what: { quantifier: 'this' }, power: 1, toughness: 1, duration: 'end_of_turn' }] },
  ], [{ name: 'Spark', abilities: [{ kind: 'spell', effects: [{ kind: 'damage', to: 'any_target', amount: 2 }] }] }]) };
  const start = () => {
    const g = live(CARDS, [['Chaser', 'Island', 'Island', 'Island', 'Island'], []], records);
    const def = g.t.defs.Chaser;
    const faces = [{ name: 'Chaser', typeLine: def.typeLine, oracleText: 'This creature enters prepared.', power: '2', toughness: '3', manaCost: '{2}{U}' }, { name: 'Spark', typeLine: 'Sorcery', oracleText: '', manaCost: '{1}{U}' }];
    g.t = { ...g.t, defs: { ...g.t.defs, Chaser: { ...def, faces: faces as never } } };
    g.start = { ...g.start, defs: g.t.defs };
    g.put(0, 'Island', 'Island', 'Island', 'Island').act({ kind: 'start' });
    return g;
  };

  it('enters prepared; the copy is cast for its own cost, counts as a spell cast, and unprepares the permanent', () => {
    const g = start();
    const [i1, i2, i3, i4] = g.field('Island');
    // The inset spell can't be cast from the card itself (723.3).
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Chaser'), info: { face: 1 } })).toMatch(/only its front face/);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Chaser'), pay: { sources: [i1, i2].map((iid) => ({ iid, index: 0 })) } });
    settle(g);
    const chaser = g.field('Chaser')[0];
    expect(g.t.cards[chaser].chosen?.prepared).toBe('1');
    g.act({ kind: 'cast', seat: 0, iid: chaser, pay: { sources: [i3, i4].map((iid) => ({ iid, index: 0 })) } });
    expect(g.question).toMatchObject({ kind: 'choose_objects' });
    g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    expect(g.stackNames()).toEqual(['Spark', 'Chaser']); // the spell, and the "noncreature spell cast" trigger above it
    expect(g.snap.stack.items[0]).toMatchObject({ kind: 'spell', copy: true, cast: { manaSpent: 2 } });
    expect(g.t.cards[chaser].chosen?.prepared ?? '').toBe('');
    settle(g);
    expect(g.t.players[1].life).toBe(38);
    expect(chars(g, chaser)).toMatchObject({ power: 3, toughness: 4 });
    // Still on the battlefield, no token, nothing in the graveyard; not prepared any more.
    expect(names(g, 'battlefield').filter((n) => n !== 'Island')).toEqual(['Chaser']);
    expect(names(g, 'graveyard')).toEqual([]);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: chaser })).toBeTruthy();
  });
});

describe('"it" inside a "when you do" trigger is that trigger\'s own target (603.12)', () => {
  const CARDS: Record<string, CardSpec> = { Chiller: ['Creature — Wizard', 'When this creature enters, you may discard a card. When you do, tap target creature and put a stun counter on it.', ['2', '2']] };

  it('the stun counter goes on the tapped target, not on the creature whose ability it is', () => {
    const g = live(CARDS, [['Chiller', 'Shock'], ['Ogre']]);
    g.put(1, 'Ogre').act({ kind: 'start' });
    castSelf(g, 'Chiller');
    const ogre = g.field('Ogre', 1)[0];
    settle(g, (q) => (q.kind === 'choose_objects' ? (q.among.includes(ogre) ? [ogre] : q.among.slice(0, 1)) : true));
    expect([g.t.cards[ogre].tapped, g.t.cards[ogre].counters.stun]).toEqual([true, 1]);
    expect(g.t.cards[g.field('Chiller')[0]].counters.stun ?? 0).toBe(0);
  });
});
