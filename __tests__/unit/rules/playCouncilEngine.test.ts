/**
 * Play council (2026-12-24): engine bugs found by real-card scenes, one describe block per finding id.
 * Made-up cards with records written like the council's (no printed card text).
 */
import { blockRestriction } from '@/rules/engine/combat';
import { chars, names, nameOf, rec, settle, setup, table, type CardSpec, type LiveTable, type Q } from './liveZonesKit';

/** Pass every question with the eager answer until the block question (or main 2) comes up; returns it. */
function toBlockQuestion(g: LiveTable) {
  for (let i = 0; i < 40 && g.question; i++) {
    if (g.question.kind === 'choose_objects' && /block with which creatures/i.test(g.question.text)) return g.question;
    g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: (g.question.kind === 'choose_objects' ? [] : true) as never });
  }
  return null;
}

describe('PC-01: "creatures with power less than this one\'s can\'t block" (Champion of Lambholt, 509.1b)', () => {
  const CARDS: Record<string, CardSpec> = {
    Champ: ['Creature — Human Warrior', '', ['3', '3'], 3, '{1}{G}{G}'],
    Mouse: ['Creature — Mouse', '', ['1', '1'], 1, '{G}'],
    Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
    Ox: ['Creature — Ox', '', ['3', '3'], 3, '{2}{G}'],
  };
  // "Creatures with power less than this creature's power can't block creatures you control."
  const RECORDS = {
    Champ: rec('Champ', [{ kind: 'static', effect: { kind: 'cant', action: 'block',
      what: { quantifier: 'each', types: ['creature'], stat: { stat: 'power', op: '<', value: { stat: 'power', of: { quantifier: 'this' } } } },
      whom: { quantifier: 'each', types: ['creature'], controller: 'you' } } }] as never),
  };
  const attackWithChamp = () => {
    const g = table(CARDS, [['Champ'], ['Mouse', 'Bear', 'Ox']], RECORDS, false);
    g.put(0, 'Champ');
    g.put(1, 'Mouse', 'Bear', 'Ox');
    g.act({ kind: 'start' });
    const champ = g.field('Champ')[0];
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: champ, defender: 1 }] } as never);
    return { g, champ };
  };

  it('a smaller creature is refused with a reason; one of equal power may block; no "check whether" note', () => {
    const { g, champ } = attackWithChamp();
    const view = { table: g.t, overlay: g.snap.overlay };
    expect(blockRestriction(view, g.behaviourOf, g.field('Mouse', 1)[0], champ)).toMatch(/Mouse can't block Champ \(Champ\)/);
    expect(blockRestriction(view, g.behaviourOf, g.field('Bear', 1)[0], champ)).toMatch(/Bear can't block Champ/);
    expect(blockRestriction(view, g.behaviourOf, g.field('Ox', 1)[0], champ)).toBeNull();
    const q = toBlockQuestion(g);
    expect(q).not.toBeNull();
    expect(q!.kind === 'choose_objects' ? q!.among.map((i) => g.t.defs[g.t.cards[i].defId].name) : []).toEqual(['Ox']);
    expect(g.snap.notes.join('\n')).not.toMatch(/check whether/);
  });

  it('compares the current power: a Champ grown by a counter also shuts out the Ox', () => {
    const g = table(CARDS, [['Champ'], ['Mouse', 'Bear', 'Ox']], RECORDS, false);
    g.put(0, 'Champ');
    g.put(1, 'Mouse', 'Bear', 'Ox');
    const champ = g.field('Champ')[0];
    setup(g, { type: 'counter', seat: 0, iid: champ, kind: '+1/+1', delta: 1 });
    g.act({ kind: 'start' });
    expect(chars(g, champ)?.power).toBe(4);
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: champ, defender: 1 }] } as never);
    // Nobody may block a 4-power Champ: no block question at all, and the damage goes through.
    expect(toBlockQuestion(g)).toBeNull();
    expect(g.snap.notes.join('\n')).not.toMatch(/check whether/);
    expect(g.t.players[1].life).toBe(36);
  });
});

describe('PC-02: "sacrifice any number of …" / "up to N …" lets the player choose how many (Scapeshift, 701.21a)', () => {
  const CARDS: Record<string, CardSpec> = {
    Shift: ['Sorcery', '', undefined, 4, '{2}{G}{G}'],
    Cull: ['Sorcery', '', undefined, 2, '{1}{B}'],
    Wing: ['Creature — Human Soldier', '', ['3', '3'], 3, '{2}{B}'],
  };
  const RECORDS = {
    // "Sacrifice any number of lands. Search your library for up to that many land cards, put them onto the battlefield tapped, then shuffle."
    Shift: rec('Shift', [{ kind: 'spell', effects: [
      { kind: 'sacrifice', who: 'you', what: { quantifier: 'any_number', types: ['land'] } },
      { kind: 'search_library', countAmount: { ref: 'sacrificed_this_way' }, who: 'you', what: { quantifier: 'a', noun: 'card', zone: 'library', controller: 'you', types: ['land'] }, to: 'battlefield', tapped: true, upTo: true, shuffle: true }] }] as never),
    // "Sacrifice up to two creatures. Draw a card for each creature sacrificed this way."
    Cull: rec('Cull', [{ kind: 'spell', effects: [
      { kind: 'sacrifice', who: 'you', what: { quantifier: 'up_to', count: 2, types: ['creature'] } },
      { kind: 'draw', who: 'you', amount: { ref: 'sacrificed_this_way' } }] }] as never),
    // "When this enters, you may sacrifice any number of other creatures. If you do, draw that many cards." (Sephiroth's shape)
    Wing: rec('Wing', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [
      { kind: 'may', who: 'you', effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'any_number', types: ['creature'], notThis: true } }], ifDo: [{ kind: 'draw', who: 'you', amount: { ref: 'sacrificed_this_way' } }] }] }] as never),
  };
  /** A table with `field` on seat 0's battlefield, `hand` in its hand and five more Forests in its library. */
  const scene = (hand: string[], field: string[]) => {
    const g = table(CARDS, [[...hand, ...field, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest'], []], RECORDS, false);
    g.put(0, ...field);
    setup(g, { type: 'move', seat: 0, iids: [...g.t.players[0].zones.hand].filter((i) => nameOf(g, i) === 'Forest'), to: 'library' });
    g.act({ kind: 'start' });
    return g;
  };
  const asked: Q[] = [];
  /** Answer the sacrifice question with the first `n` offered, a search with as many as it allows; "may": yes. */
  const sacrificing = (g: LiveTable, n: number) => (q: Q): unknown => {
    asked.push(q);
    if (q.kind === 'choose_objects') return q.among.slice(0, n);
    if (q.kind === 'search') return q.among.slice(0, q.max);
    return true;
  };
  beforeEach(() => { asked.length = 0; });

  it('any number of lands: asked 0..all; two sacrificed, then up to two found', () => {
    const g = scene(['Shift'], ['Forest', 'Forest', 'Forest', 'Forest']);
    const library = names(g, 'library').length;
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Shift'), pay: { self: true } });
    settle(g, sacrificing(g, 2));
    const sac = asked.find((q) => q.kind === 'choose_objects');
    expect(sac && sac.kind === 'choose_objects' ? [sac.min, sac.max, sac.text] : null).toEqual([0, 4, 'Gabo: Shift — sacrifice any number of lands. Then: search your library for up to X land cards and put them onto the battlefield tapped, where X is the number of permanents sacrificed this way.']);
    const search = asked.find((q) => q.kind === 'search');
    expect(search && search.kind === 'search' ? search.max : null).toBe(2);
    expect(names(g, 'graveyard').filter((n) => n === 'Forest')).toHaveLength(2);
    expect(names(g, 'battlefield').filter((n) => n === 'Forest')).toHaveLength(4);
    expect(names(g, 'library')).toHaveLength(library - 2);
  });

  it('any number of lands: none sacrificed, nothing searched for', () => {
    const g = scene(['Shift'], ['Forest', 'Forest', 'Forest', 'Forest']);
    const library = names(g, 'library').length;
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Shift'), pay: { self: true } });
    settle(g, sacrificing(g, 0));
    expect(names(g, 'battlefield').filter((n) => n === 'Forest')).toHaveLength(4);
    expect(names(g, 'graveyard')).toEqual(['Shift']);
    expect(names(g, 'library')).toHaveLength(library);
    // Still a search for up to zero cards (and its shuffle), with no question to answer.
    expect(asked.some((q) => q.kind === 'search')).toBe(false);
    expect(g.log.some((e) => e.type === 'search_library' && e.seat === 0)).toBe(true);
  });

  it('up to two creatures: asked 0..2, one sacrificed draws one', () => {
    const g = scene(['Cull'], ['Bear', 'Elf', 'Ogre']);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Cull'), pay: { self: true } });
    settle(g, sacrificing(g, 1));
    const sac = asked.find((q) => q.kind === 'choose_objects');
    expect(sac && sac.kind === 'choose_objects' ? [sac.min, sac.max] : null).toEqual([0, 2]);
    expect(names(g, 'graveyard').sort()).toEqual(['Bear', 'Cull']);
    expect(names(g, 'hand')).toEqual(['Forest']);
  });

  it('may sacrifice any number of other creatures, draw that many (Sephiroth\'s shape): two of two, not itself', () => {
    const g = scene(['Wing'], ['Bear', 'Elf']);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Wing'), pay: { self: true } });
    settle(g, sacrificing(g, 9));
    const sac = asked.find((q) => q.kind === 'choose_objects');
    expect(sac && sac.kind === 'choose_objects' ? [sac.min, sac.max, sac.among.map((i) => nameOf(g, i)).sort()] : null).toEqual([0, 2, ['Bear', 'Elf']]);
    expect(names(g, 'battlefield')).toEqual(['Wing']);
    expect(names(g, 'hand')).toEqual(['Forest', 'Forest']);
  });
});

describe('PC-11: an ability about an object that left reads what it last was, also once its card is back (400.7, 608.2h)', () => {
  const CARDS: Record<string, CardSpec> = {
    Vault: ['Legendary Artifact', '', undefined, 1],
    Phoenix: ['Creature — Phoenix', '', ['2', '2'], 3],
    Zap: ['Instant', '', undefined, 1],
    Blink: ['Instant', '', undefined, 1],
    Mourner: ['Creature — Human', '', ['1', '3'], 2],
  };
  const LEFT = { on: 'leaves', what: { quantifier: 'a', types: ['creature'], controller: 'you' } };
  const RECORDS = {
    // The Ozolith's shape: "whenever a creature you control leaves, if it had counters on it, put those counters on this."
    Vault: rec('Vault', [{ kind: 'triggered', event: LEFT, condition: { kind: 'that_is', what: { quantifier: 'that', hasCounter: 'any' } }, effects: [
      { kind: 'move_counters', from: { quantifier: 'that' }, to: { quantifier: 'this' }, counter: 'any', amount: 'all' }] }] as never),
    Phoenix: rec('Phoenix', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'this' } }, zone: 'graveyard', effects: [{ kind: 'return_from_graveyard', what: { quantifier: 'this' }, to: 'battlefield' }] }] as never),
    Zap: rec('Zap', [{ kind: 'spell', effects: [{ kind: 'destroy', what: { quantifier: 'target', types: ['creature'] } }] }] as never),
    // "Whenever another creature you control dies, you gain life equal to its power."
    Mourner: rec('Mourner', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'another', types: ['creature'], controller: 'you' } }, effects: [{ kind: 'gain_life', who: 'you', amount: { stat: 'power', of: { quantifier: 'that' } } }] }] as never),
  };
  /** The Phoenix with three +1/+1 counters dies next to `other`; the trigger named `first` resolves first. */
  const dies = (other: string, first: string) => {
    const g = table(CARDS, [['Zap', 'Phoenix', other], []], RECORDS, false);
    g.put(0, 'Phoenix', other);
    const bird = g.field('Phoenix')[0];
    setup(g, { type: 'counter', seat: 0, iid: bird, kind: '+1/+1', delta: 3 });
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), targets: { t0: [{ iid: bird }] }, pay: { self: true } } as never);
    let ordered = false;
    settle(g, (q) => {
      if (q.kind !== 'order_items') return true;
      ordered = true;
      // The first listed goes on the stack first, so it resolves last.
      return [...q.items].sort((a, b) => Number(a.label.startsWith(first)) - Number(b.label.startsWith(first))).map((x) => x.id);
    });
    expect(ordered).toBe(true);
    // Back as a new object, with no counters.
    expect(g.t.cards[g.field('Phoenix')[0]].counters).toEqual({});
    return g;
  };

  it.each(['Phoenix', 'Vault'])('the counters it had go to the Vault, with the %s trigger resolving first', (first) => {
    const g = dies('Vault', first);
    expect(g.t.cards[g.field('Vault')[0]].counters).toEqual({ '+1/+1': 3 });
  });

  it.each(['Phoenix', 'Mourner'])('"its power" is the power it had (5, not the returned 2), with the %s trigger resolving first', (first) => {
    expect(dies('Mourner', first).t.players[0].life).toBe(45);
  });
});

describe('PC-12: "creatures you control have base power and toughness X/X until end of turn" (Mirror Entity, 608.2h)', () => {
  const CARDS: Record<string, CardSpec> = { Mirror: ['Creature — Shapeshifter', '', ['1', '1'], 3] };
  const RECORDS = {
    Mirror: rec('Mirror', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{X}' }], isManaAbility: false, effects: [
      { kind: 'rule', rule: { kind: 'set_pt', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, power: 'X', toughness: 'X', layer: '7b' }, duration: 'end_of_turn' }] }] as never),
  };
  const withX = (x: number) => {
    const g = table(CARDS, [['Mirror', 'Bear', 'Elf'], ['Ogre']], RECORDS, false);
    g.put(0, 'Mirror', 'Bear').put(1, 'Ogre');
    setup(g, { type: 'counter', seat: 0, iid: g.field('Bear')[0], kind: '+1/+1', delta: 1 });
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Mirror')[0], index: 0, x, pay: { self: true } } as never);
    return settle(g);
  };
  const size = (g: LiveTable, name: string, seat = 0) => { const c = chars(g, g.field(name, seat)[0]); return [c?.power, c?.toughness]; };

  it('X = 3: 3/3 with counters on top, only yours, only the ones there as it resolved (611.2c)', () => {
    const g = withX(3);
    expect(size(g, 'Mirror')).toEqual([3, 3]);
    expect(size(g, 'Bear')).toEqual([4, 4]);
    expect(size(g, 'Ogre', 1)).toEqual([4, 4]);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Elf'), pay: { self: true } } as never);
    settle(g);
    expect(size(g, 'Elf')).toEqual([1, 1]);
  });

  it('X = 0: toughness 0 dies; a creature with a +1/+1 counter lives as a 1/1', () => {
    const g = withX(0);
    expect(names(g, 'graveyard')).toEqual(['Mirror']);
    expect(size(g, 'Bear')).toEqual([1, 1]);
  });
});

describe('PC-13: "put a +1/+1 counter on it, then double the +1/+1 counters on it" with counter doublers (701.10e, 614.1a)', () => {
  const CARDS: Record<string, CardSpec> = {
    Scales: ['Enchantment', '', undefined, 1],
    Season: ['Enchantment', '', undefined, 3],
    Snake: ['Creature — Snake', '', ['2', '3'], 3],
    Surge: ['Instant', '', undefined, 3],
  };
  const creature = { quantifier: 'a', types: ['creature'], controller: 'you' };
  const RECORDS = {
    // "+1/+1 counters put on a creature you control: that many plus one" / "twice that many" / "that many plus one".
    Scales: rec('Scales', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'counters', counter: '+1/+1', plus: 1, filter: creature } }] as never),
    Season: rec('Season', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'counters', counter: '+1/+1', factor: 2, filter: creature } }] as never),
    Snake: rec('Snake', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'counters', plus: 1, filter: creature } }] as never),
    Surge: rec('Surge', [{ kind: 'spell', effects: [
      { kind: 'add_counters', what: { quantifier: 'target', types: ['creature'], controller: 'you' }, counter: '+1/+1', amount: 1 },
      { kind: 'double', what: 'counters', of: { quantifier: 'that' }, counter: '+1/+1' }] }] as never),
  };
  // Answering 0 takes the order the engine lists first: the one that gives the most counters.
  it.each([
    [[], 0, 2], // 1, then 1 more
    [['Scales'], 2, 9], // 2 + (1+1) = 4, then 4+1 more
    [['Scales', 'Season', 'Snake'], 0, 22], // (1+1+1)×2 = 6, then (6+1+1)×2 = 16 more
  ] as [string[], number, number][])('with %j and %i there already: %i', (doublers, there, total) => {
    const g = table(CARDS, [['Surge', 'Bear', ...doublers], []], RECORDS, false);
    g.put(0, 'Bear', ...doublers);
    const bear = g.field('Bear')[0];
    if (there) setup(g, { type: 'counter', seat: 0, iid: bear, kind: '+1/+1', delta: there });
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Surge'), targets: { t0: [{ iid: bear }] }, pay: { self: true } } as never);
    settle(g, (q) => (q.kind === 'choose_option' ? 0 : true));
    expect(g.t.cards[bear].counters).toEqual({ '+1/+1': total });
    // What is recorded says plain numbers.
    expect(g.log.some((e) => 'double' in e)).toBe(false);
  });
});

describe('PC-14: a permanent\'s activated ability works only on the battlefield (113.6)', () => {
  const CARDS: Record<string, CardSpec> = { Altar: ['Artifact', '', undefined, 3], Idol: ['Artifact', '', undefined, 2], Ember: ['Creature — Elemental', '', ['1', '1'], 2] };
  const RECORDS = {
    Altar: rec('Altar', [{ kind: 'activated', costs: [{ kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'] } }], effects: [{ kind: 'add_mana', produces: ['{C}', '{C}'] }], isManaAbility: true }] as never),
    Idol: rec('Idol', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{1}' }], effects: [{ kind: 'gain_life', who: 'you', amount: 1 }], isManaAbility: false }] as never),
    // "{1}: Return this card from your graveyard to your hand", with no zone written down (113.6m).
    Ember: rec('Ember', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{1}' }], effects: [{ kind: 'return_from_graveyard', what: { quantifier: 'this' }, to: 'hand' }], isManaAbility: false }] as never),
  };
  const scene = (zone: 'graveyard' | 'hand' | 'battlefield') => {
    const g = table(CARDS, [['Altar', 'Idol', 'Ember', 'Bear'], []], RECORDS, false);
    const ids = { Altar: g.hand('Altar'), Idol: g.hand('Idol'), Ember: g.hand('Ember') };
    g.put(0, 'Bear');
    if (zone !== 'hand') setup(g, { type: 'move', seat: 0, iids: Object.values(ids), to: zone });
    g.act({ kind: 'start' });
    const use = (name: keyof typeof ids) => ({ kind: 'activate', seat: 0, iid: ids[name], index: 0, pay: { self: true } }) as never;
    return { g, use };
  };

  it.each(['graveyard', 'hand'] as const)('in the %s: refused, mana ability or not, and nothing is sacrificed', (zone) => {
    const { g, use } = scene(zone);
    expect(g.refusal(use('Altar'))).toMatch(/Altar: that ability works only while it is on the battlefield \(113\.6\)/);
    expect(g.refusal(use('Idol'))).toMatch(/113\.6/);
    expect(names(g, 'battlefield')).toEqual(['Bear']);
  });

  it('on the battlefield it works', () => {
    const { g, use } = scene('battlefield');
    g.act(use('Altar'));
    settle(g, (q) => (q.kind === 'choose_objects' ? q.among.slice(0, 1) : true));
    expect(names(g, 'graveyard')).toContain('Bear');
  });

  it('an ability that returns its own card from the graveyard still works there', () => {
    const { g, use } = scene('graveyard');
    g.act(use('Ember'));
    settle(g);
    expect(names(g, 'hand')).toContain('Ember');
  });
});
