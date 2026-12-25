/**
 * Facts the table now records instead of asking every time, at the live table: exert (701.43: the
 * cost, the action, the skipped untap step, "if it hasn't been exerted this turn"), saddle
 * (702.171), bargain (702.166), gift (702.174), Auras attached to players ("enchanted player":
 * 303.4), a trigger the engine couldn't judge said once, and quoted triggered abilities given by
 * an Equipment or a static ability (603.10a for the look-back ones).
 * Made-up cards; records are given directly in the engine's vocabulary.
 */
import { apply } from '@/game';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { validateFaces } from '@/rules/behaviour/validate';
import { withKeywordAbilities } from '@/rules/engine/catalog';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, abilities: Ability[]): CardBehaviour => {
  const b = { oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] } as CardBehaviour;
  const problems = validateFaces(b.faces);
  if (problems.length) throw new Error(`${name}: ${problems.join('; ')}`);
  return b;
};
const gain = (n: number): Effect => ({ kind: 'gain_life', who: 'you', amount: n });

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4, '{3}{R}'],
  Arena: ['Land', ''],
  Celebrant: ['Creature — Human Warrior', '', ['4', '1']],
  Mount: ['Creature — Horse Mount', 'Saddle 2', ['3', '3']],
  Relic: ['Artifact', ''],
  Rite: ['Sorcery', 'Bargain'],
  Present: ['Instant', 'Gift a card'],
  Wrapped: ['Creature — Rabbit', 'Gift a tapped Fish', ['2', '2']],
  Curse: ['Enchantment — Aura Curse', 'Enchant player'],
  Hex: ['Enchantment — Aura Curse', 'Enchant opponent'],
  Blade: ['Artifact — Equipment', 'Equip {1}'],
  Banner: ['Enchantment', ''],
  Oddity: ['Enchantment', ''],
};
function settle(g: LiveTable, answer: (q: NonNullable<LiveTable['question']>) => unknown = () => true) {
  for (let i = 0; i < 60; i++) {
    const s = g.snap;
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: answer(g.question!) as never }); continue; }
    if (!s.stack.items.length) return g;
    g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  throw new Error('did not settle');
}
const byHand = (g: LiveTable, ...events: Parameters<typeof apply>[1][]) => g.act({ kind: 'manual', seat: 0, events });
const life = (g: LiveTable, seat = 0) => g.t.players[seat].life;
const names = (g: LiveTable, zone: 'battlefield' | 'graveyard' | 'hand' | 'exile', seat = 0) => g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].defId].name);
const nextTurn = (g: LiveTable) => { const t = g.t.turn; for (let i = 0; i < 6 && g.t.turn === t; i++) { if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] as never }); else g.act({ kind: 'advance', seat: g.t.activeSeat }); } };

describe('exert (701.43)', () => {
  // "{T}, Exert this: you gain 1 life."
  const ARENA = rec('Arena', [{ kind: 'activated', isManaAbility: false, costs: [{ kind: 'tap' }, { kind: 'keyword', name: 'exert' }], effects: [gain(1)] }]);

  it('exerted as a cost: it stays tapped through its controller\'s next untap step, and untaps the one after', () => {
    const g = new LiveTable(CARDS, [['Arena', 'Forest']], { Arena: ARENA }).put(0, 'Arena', 'Forest').act({ kind: 'start' });
    const [arena] = g.field('Arena'), [forest] = g.field('Forest');
    g.act({ kind: 'activate', seat: 0, iid: arena, index: 0 });
    settle(g);
    expect(life(g)).toBe(41);
    byHand(g, { type: 'tap', seat: 0, iids: [forest], tapped: true });
    nextTurn(g);
    expect(g.t.turn).toBe(2);
    expect(g.t.cards[arena].tapped).toBe(true);
    expect(g.t.cards[forest].tapped).toBe(false);
    expect(g.snap.notes.join(' ')).toMatch(/Arena doesn't untap \(it was exerted/);
    nextTurn(g);
    expect(g.t.cards[arena].tapped).toBe(false);
    expect(g.replayed()).toEqual(g.t);
  });

  it('"if it hasn\'t been exerted this turn, you may exert it as it attacks. When you do, …": known, asked once', () => {
    const CELEBRANT = rec('Celebrant', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, condition: { kind: 'not_exerted_this_turn' }, effects: [
      { kind: 'may', who: 'you', effects: [{ kind: 'keyword_action', name: 'exert', what: { quantifier: 'this' }, rule: '701.43' }], ifDo: [{ kind: 'reflexive', effects: [gain(2)] }] },
    ] }]);
    const g = new LiveTable(CARDS, [['Celebrant']], { Celebrant: CELEBRANT }).put(0, 'Celebrant').act({ kind: 'start' });
    const [c] = g.field('Celebrant');
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: c, defender: -1 }] });
    expect(g.stackNames()).toEqual(['Celebrant']);
    g.act({ kind: 'pass', seat: 0 });
    // Not asked whether it was exerted (the engine knows): only the "you may".
    expect(g.question).toMatchObject({ kind: 'may' });
    expect(g.question!.text).not.toMatch(/is it true/);
    g.act({ kind: 'answer', seat: 0, answer: true });
    settle(g);
    expect(life(g)).toBe(42);
    expect(g.t.cards[c].chosen?.exerted).toBe(String(g.t.turn));
    // Put on the stack again by hand this turn: the "if" is false now, so nothing happens and nothing is asked.
    g.act({ kind: 'put_ability', seat: 0, iid: c, index: 0 });
    settle(g);
    expect(life(g)).toBe(42);
  });
});

describe('saddle (702.171)', () => {
  it('"Saddle 2": tap other creatures with total power 2 or more; it is saddled until end of turn', () => {
    const MOUNT = rec('Mount', [
      { kind: 'keyword', name: 'saddle', param: '2' },
      { kind: 'activated', isManaAbility: false, costs: [], effects: [{ kind: 'if', condition: { kind: 'saddled' }, then: [gain(3)], else: [gain(1)] }] },
    ]);
    // (The catalog expands the keyword into its ability, as it does for every record.)
    const g = new LiveTable(CARDS, [['Mount', 'Bear']], { Mount: withKeywordAbilities(MOUNT) }).put(0, 'Mount', 'Bear').act({ kind: 'start' });
    const [mount] = g.field('Mount'), [bear] = g.field('Bear');
    const b = g.behaviourOf('Mount')!;
    const saddle = b.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.keyword === 'saddle');
    expect(saddle).toBeGreaterThanOrEqual(0);
    g.act({ kind: 'activate', seat: 0, iid: mount, index: 1 });
    settle(g);
    expect(life(g)).toBe(41);
    g.act({ kind: 'activate', seat: 0, iid: mount, index: saddle });
    settle(g, (q) => (q.kind === 'choose_objects' ? [bear] : true));
    expect(g.t.cards[bear].tapped).toBe(true);
    g.act({ kind: 'activate', seat: 0, iid: mount, index: 1 });
    settle(g);
    expect(life(g)).toBe(44);
    // Next turn it isn't saddled any more.
    nextTurn(g);
    g.act({ kind: 'activate', seat: 0, iid: mount, index: 1 });
    settle(g);
    expect(life(g)).toBe(45);
  });
});

describe('bargain (702.166) and gift (702.174)', () => {
  const RITE = rec('Rite', [{ kind: 'keyword', name: 'bargain' }, { kind: 'spell', effects: [{ kind: 'if', condition: { kind: 'bargained' }, then: [gain(5)], else: [gain(1)] }] }]);

  it('bargain is offered as the spell is cast: sacrificing an artifact makes it bargained; declining doesn\'t', () => {
    const g = new LiveTable(CARDS, [['Rite', 'Rite', 'Relic', 'Bear']], { Rite: RITE }).put(0, 'Relic', 'Bear').act({ kind: 'start' });
    const [relic] = g.field('Relic');
    const [r1, r2] = g.t.players[0].zones.hand.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Rite');
    g.act({ kind: 'cast', seat: 0, iid: r1, pay: { self: true } });
    expect(g.question).toMatchObject({ kind: 'choose_objects', among: [relic], min: 0, max: 1 });
    g.act({ kind: 'answer', seat: 0, answer: [relic] });
    expect(names(g, 'graveyard')).toContain('Relic');
    settle(g);
    expect(life(g)).toBe(45);
    // Nothing left to sacrifice: not bargained, and not asked.
    g.act({ kind: 'cast', seat: 0, iid: r2, pay: { self: true } });
    settle(g);
    expect(life(g)).toBe(46);
  });

  it('gift a card: the chosen opponent draws first; the spell knows the gift was promised', () => {
    const PRESENT = rec('Present', [{ kind: 'keyword', name: 'gift', param: 'a card' }, { kind: 'spell', effects: [{ kind: 'if', condition: { kind: 'gift_promised' }, then: [gain(3)], else: [gain(1)] }] }]);
    const g = new LiveTable(CARDS, [['Present', 'Present'], []], { Present: PRESENT }).act({ kind: 'start' });
    const [p1, p2] = g.t.players[0].zones.hand;
    g.act({ kind: 'cast', seat: 0, iid: p1, pay: { self: true } });
    expect(g.question).toMatchObject({ kind: 'choose_objects', among: ['p1'], min: 0 });
    g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    settle(g);
    expect(g.t.players[1].zones.hand).toHaveLength(1);
    expect(life(g)).toBe(43);
    g.act({ kind: 'cast', seat: 0, iid: p2, pay: { self: true } });
    g.act({ kind: 'answer', seat: 0, answer: [] });
    settle(g);
    expect(g.t.players[1].zones.hand).toHaveLength(1);
    expect(life(g)).toBe(44);
  });

  it('a permanent with gift: "when this enters, if its gift cost was paid" gives the tapped Fish', () => {
    const WRAPPED = rec('Wrapped', [{ kind: 'keyword', name: 'gift', param: 'a tapped Fish' }]);
    const g = new LiveTable(CARDS, [['Wrapped'], []], { Wrapped: WRAPPED }).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Wrapped'), pay: { self: true } });
    g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    settle(g);
    const fish = g.t.players[1].zones.battlefield;
    expect(fish).toHaveLength(1);
    expect(g.t.cards[fish[0]].tapped).toBe(true);
    expect(g.t.defs[g.t.cards[fish[0]].defId].typeLine).toMatch(/Fish/);
  });
});

describe('Auras attached to players (303.4)', () => {
  // "At the beginning of enchanted player's upkeep, that player loses 1 life." / "Whenever enchanted player is attacked, you gain 1 life."
  const CURSE = rec('Curse', [
    { kind: 'keyword', name: 'enchant', param: 'player' },
    { kind: 'triggered', event: { on: 'step', step: 'upkeep', whose: 'enchanted_player' }, effects: [{ kind: 'lose_life', who: 'enchanted_player', amount: 1 }] },
    { kind: 'triggered', event: { on: 'player_attacked', who: 'enchanted_player' }, effects: [gain(1)] },
  ]);

  it('the Aura spell targets a player, stays on the battlefield attached to them, and its "enchanted player" triggers know who', () => {
    const g = new LiveTable(CARDS, [['Curse', 'Bear'], [], []], { Curse: CURSE }).put(0, 'Bear').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Curse'), pay: { self: true } });
    expect(g.question).toMatchObject({ kind: 'choose_objects', among: ['p0', 'p1', 'p2'] });
    g.act({ kind: 'answer', seat: 0, answer: ['p2'] });
    settle(g);
    const [curse] = g.field('Curse');
    expect(curse).toBeDefined(); // not put into the graveyard as an unattached Aura (704.5m)
    expect(g.t.cards[curse].chosen?.player).toBe('2');
    // Attacking the enchanted player triggers it; attacking another player doesn't.
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: g.field('Bear')[0], defender: 2 }] });
    expect(g.stackNames()).toEqual(['Curse']);
    settle(g, (q) => (q.kind === 'choose_objects' ? [] : 0));
    expect(life(g)).toBe(41);
    // Their upkeep: they lose 1 (nobody else's upkeep does it).
    nextTurn(g);
    expect(g.t.activeSeat).toBe(1);
    settle(g);
    expect(life(g, 1)).toBe(40);
    nextTurn(g);
    expect(g.t.activeSeat).toBe(2);
    settle(g);
    expect(life(g, 2)).toBe(37); // 2 from the Bear, 1 from the Curse
    expect(g.replayed()).toEqual(g.t);
  });

  it('"enchant opponent" can\'t be put on yourself; put onto the battlefield without being cast, its controller chooses (303.4f)', () => {
    const HEX = rec('Hex', [{ kind: 'keyword', name: 'enchant', param: 'opponent' }]);
    const g = new LiveTable(CARDS, [['Hex', 'Hex'], [], []], { Hex: HEX }).act({ kind: 'start' });
    const [h1, h2] = g.t.players[0].zones.hand;
    g.act({ kind: 'cast', seat: 0, iid: h1, pay: { self: true } });
    expect(g.question).toMatchObject({ kind: 'choose_objects', among: ['p1', 'p2'] });
    g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    settle(g);
    byHand(g, { type: 'move', seat: 0, iids: [h2], to: 'battlefield' });
    expect(g.question).toMatchObject({ kind: 'choose_objects', among: ['p1', 'p2'] });
    g.act({ kind: 'answer', seat: 0, answer: ['p2'] });
    expect(g.field('Hex').map((i) => g.t.cards[i].chosen?.player).sort()).toEqual(['1', '2']);
  });
});

describe('a trigger the engine can\'t judge is said once, not dropped', () => {
  it('an event filter in words: one note that turn, however many times it comes up', () => {
    const ODD = rec('Oddity', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'a', types: ['creature'] }, how: 'in a way nobody understands' }, effects: [gain(1)] }]);
    const g = new LiveTable(CARDS, [['Oddity', 'Bear', 'Ogre']], { Oddity: ODD }).put(0, 'Oddity', 'Bear', 'Ogre').act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: g.field('Bear')[0], defender: -1 }, { iid: g.field('Ogre')[0], defender: -1 }] });
    expect(g.stackNames()).toEqual([]);
    const said = g.snap.notes.filter((n) => /Oddity: can't tell whether "attacks" happened/.test(n));
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/by hand/);
  });
});

describe('quoted triggered abilities given to permanents (613.1f)', () => {
  it('an Equipment granting "Whenever equipped creature deals combat damage to a player, …"', () => {
    const BLADE = rec('Blade', [
      { kind: 'static', effect: { kind: 'grant_all', layer: '6', what: { quantifier: 'equipped', types: ['creature'] }, keywords: [], abilities: [
        { kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'this' } }, effects: [gain(2)] },
      ] } },
    ]);
    const g = new LiveTable(CARDS, [['Blade', 'Bear', 'Ogre']], { Blade: BLADE }).put(0, 'Blade', 'Bear', 'Ogre');
    const e = { type: 'attach' as const, seat: 0, iid: g.field('Blade')[0], to: g.field('Bear')[0] };
    g.t = apply(g.t, e); g.log.push(e);
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'main2', attackers: [{ iid: g.field('Bear')[0], defender: -1 }, { iid: g.field('Ogre')[0], defender: -1 }] });
    // Only the equipped Bear's damage triggers it (once), not the Ogre's.
    expect(g.stackNames()).toEqual(['Bear']);
    settle(g);
    expect(life(g)).toBe(42);
  });

  it('"creatures you control have \'When this creature dies, …\'": the dying creature\'s own trigger, and the granter dying with them (603.10a)', () => {
    const BANNER = rec('Ogre', [{ kind: 'static', effect: { kind: 'grant_all', layer: '6', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, keywords: [], abilities: [
      { kind: 'triggered', event: { on: 'dies', what: { quantifier: 'this' } }, effects: [gain(1)] },
    ] } }]);
    const g = new LiveTable(CARDS, [['Ogre', 'Bear', 'Bear']], { Ogre: BANNER }).put(0, 'Ogre', 'Bear', 'Bear').act({ kind: 'start' });
    const [b1, b2] = g.field('Bear');
    byHand(g, { type: 'move', seat: 0, iids: [b1], to: 'graveyard' });
    expect(g.stackNames()).toEqual(['Bear']);
    settle(g);
    expect(life(g)).toBe(41);
    // The Ogre (which gives the ability) and the other Bear die together: both had it as they last were.
    byHand(g, { type: 'move', seat: 0, iids: [b2, g.field('Ogre')[0]], to: 'graveyard' });
    // Two triggers of the same player at once: they order them (603.3b).
    expect(g.question).toMatchObject({ kind: 'order_items' });
    // (Each says what it does too: "Bear (trigger) — you gain 1 life".)
    expect((g.question!.kind === 'order_items' ? g.question!.items : []).map((x) => x.label.replace(/ — .*$/, '')).sort()).toEqual(['Bear (trigger)', 'Ogre (trigger)']);
    settle(g, (q) => (q.kind === 'order_items' ? q.items.map((x) => x.id) : true));
    expect(life(g)).toBe(43);
  });
});

describe('a delayed trigger about one player', () => {
  it('"whenever a creature deals combat damage to target opponent this turn": only damage to that player', () => {
    const MARK = rec('Rite', [{ kind: 'spell', effects: [
      { kind: 'lose_life', who: 'target_opponent', amount: 0 },
      { kind: 'delayed', repeatsUntil: 'end_of_turn', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'a', types: ['creature'] }, player: 'target_player' }, effects: [gain(1)] },
    ] }]);
    const g = new LiveTable(CARDS, [['Rite', 'Bear', 'Ogre'], [], []], { Rite: MARK }).put(0, 'Bear', 'Ogre').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Rite'), pay: { self: true } });
    g.act({ kind: 'answer', seat: 0, answer: ['p2'] });
    settle(g);
    g.act({ kind: 'advance', seat: 0, until: 'main2', attackers: [{ iid: g.field('Bear')[0], defender: 1 }, { iid: g.field('Ogre')[0], defender: 2 }] });
    settle(g, (q) => (q.kind === 'choose_objects' ? [] : 0));
    // Only the Ogre's damage to Cara (the marked player) triggered it.
    expect(life(g)).toBe(41);
    expect(life(g, 1)).toBe(38);
    expect(life(g, 2)).toBe(36);
  });
});

describe('a static ability whose condition the engine can\'t judge', () => {
  it('is not applied, and the players are told once', () => {
    const ODD = rec('Banner', [{ kind: 'static', condition: 'the moon is full', effect: { kind: 'pump_all', layer: '7c', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, power: 2, toughness: 2 } }]);
    const g = new LiveTable(CARDS, [['Banner', 'Bear', 'Relic']], { Banner: ODD }).put(0, 'Banner', 'Bear').act({ kind: 'start' });
    byHand(g, { type: 'move', seat: 0, iids: [g.hand('Relic')], to: 'battlefield' });
    const said = g.snap.notes.filter((n) => /Banner: the engine can't tell whether the condition/.test(n));
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/isn't applied — if it does hold, apply it by hand/);
    // The Bear is still a 2/2: it attacks the goldfish for 2, not 4.
    g.act({ kind: 'advance', seat: 0, until: 'main2', attackers: [{ iid: g.field('Bear')[0], defender: -1 }] });
    expect(g.snap.overlay.goldfish?.life).toBe(38);
  });
});
