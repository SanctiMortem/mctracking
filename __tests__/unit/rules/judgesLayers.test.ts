/**
 * Judges' council 2026-12-24, area layers (613 layers, 707 copies): regression tests for the confirmed findings
 * (judges/layers.md, layers.confirm.md). Made-up cards only. Each test name starts with its finding id.
 */
import { viewFor } from '@/game/view';
import { charsFor } from '@/rules/engine/characteristics';
import { spellCost } from '@/rules/engine/costs';
import { table, type CardSpec, cast, chars, life, notes, toTurn, type Q, rec, settle, setup, spell } from './liveZonesKit';

describe('layers-conforming', () => {
  const first = (q: Q): unknown => (q.kind === 'choose_objects' ? q.among.slice(0, Math.max(1, q.min)) : true);
  const copyOf = (iid: string) => (q: Q): unknown => (q.kind === 'choose_objects' && /copy of/.test(q.text ?? '') ? [iid] : first(q));
  const CARDS: Record<string, CardSpec> = {
    Shifter: ['Creature — Shapeshifter', 'You may have this creature enter as a copy of any creature on the battlefield.', ['0', '0'], 4, '{3}{U}'],
    Vault: ['Land', '', undefined, 0],
    Morpher: ['Creature — Shapeshifter', '', ['1', '1'], 2],
    Dragon: ['Creature — Dragon', 'Flying', ['5', '5'], 6],
    Pump: ['Instant', ''],
    Patron: ['Creature — Angel', '', ['4', '4'], 4],
    Flier: ['Creature — Bird', 'Flying', ['2', '2'], 2],
    Mirror: ['Artifact', '', undefined, 2],
  };
  const RECORDS = {
    Vault: rec('Vault', [{ kind: 'activated', costs: [], isManaAbility: false, effects: [{ kind: 'becomes', what: { quantifier: 'this' }, addTypes: ['creature'], power: 2, toughness: 2, duration: 'end_of_turn' }] } as never]),
    Morpher: rec('Morpher', [{ kind: 'activated', costs: [], isManaAbility: false, effects: [{ kind: 'becomes', what: { quantifier: 'this' }, copyOf: { quantifier: 'target', types: ['creature'] }, duration: 'end_of_turn' }] } as never]),
    Pump: spell('Pump', [{ kind: 'pump', what: { quantifier: 'target', types: ['creature'] }, power: 3, toughness: 3, duration: 'end_of_turn' } as never]),
    Patron: rec('Patron', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'another_each', types: ['creature'], controller: 'you', hasKeyword: 'flying' }, keywords: ['indestructible'], layer: '6' } } as never]),
    Mirror: rec('Mirror', [{ kind: 'replacement', effect: { kind: 'enters_as_copy', of: { quantifier: 'a', types: ['creature'], zone: 'battlefield' }, optional: true, exceptions: { keywords: ['haste'] } } } as never]),
  };

  it('707.2: a clone of a land animated until end of turn is a plain land (the animation is not copiable)', () => {
    const g = table(CARDS, [['Shifter', 'Vault']], RECORDS);
    g.put(0, 'Vault');
    const v = g.field('Vault')[0];
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: v, index: 0, pay: { self: true } } as never); settle(g, first);
    cast(g, 'Shifter'); settle(g, copyOf(v));
    expect(chars(g, g.field('Shifter')[0])).toMatchObject({ typeLine: 'Land', power: undefined });
  });
  it('707.4: a pumped creature that becomes a copy keeps the pump (5/5 + 3 = 8) and gets flying', () => {
    const g = table(CARDS, [['Pump', 'Morpher', 'Dragon']], RECORDS);
    g.put(0, 'Morpher', 'Dragon');
    const [m, d] = [g.field('Morpher')[0], g.field('Dragon')[0]];
    g.act({ kind: 'start' });
    cast(g, 'Pump', 0, [m]); settle(g, first);
    g.act({ kind: 'activate', seat: 0, iid: m, index: 0, pay: { self: true } } as never); settle(g, (q) => (q.kind === 'choose_objects' ? [d] : first(q)));
    expect(chars(g, m)).toMatchObject({ name: 'Dragon', power: 8, keywords: ['flying'] });
  });
  it('707.2: a clone of a permanent with a static ability has that ability', () => {
    const g = table(CARDS, [['Shifter', 'Patron', 'Flier']], RECORDS);
    g.put(0, 'Patron', 'Flier');
    const [p, fl] = [g.field('Patron')[0], g.field('Flier')[0]];
    g.act({ kind: 'start' });
    cast(g, 'Shifter'); settle(g, copyOf(p));
    expect(chars(g, fl)!.keywords).toEqual(expect.arrayContaining(['flying', 'indestructible']));
  });
  it('707.3: a clone of Mirror-as-Dragon (haste) is a Dragon with haste', () => {
    const g = table(CARDS, [['Shifter', 'Mirror', 'Dragon']], RECORDS);
    g.put(0, 'Dragon');
    g.act({ kind: 'start' });
    cast(g, 'Mirror'); settle(g, copyOf(g.field('Dragon')[0]));
    const mirror = g.field('Mirror')[0];
    cast(g, 'Shifter'); settle(g, copyOf(mirror));
    expect(chars(g, g.field('Shifter')[0])).toMatchObject({ name: 'Dragon', power: 5 });
    expect(chars(g, g.field('Shifter')[0])!.keywords).toEqual(expect.arrayContaining(['flying', 'haste']));
  });
});

describe('layers-01', () => {
  const first = (q: Q): unknown => (q.kind === 'choose_objects' ? q.among.slice(0, Math.max(1, q.min)) : q.kind === 'choose_modes' ? ['0'] : true);
  const CARDS: Record<string, CardSpec> = {
    Patron: ['Creature — Angel', '', ['4', '4'], 4],
    Flier: ['Creature — Bird', 'Flying', ['2', '2'], 2],
    Updraft: ['Instant', ''],
    Grounding: ['Instant', ''],
  };
  const RECORDS = {
    Patron: rec('Patron', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'another_each', types: ['creature'], controller: 'you', hasKeyword: 'flying' }, keywords: ['indestructible'], layer: '6' } } as never]),
    Updraft: spell('Updraft', [{ kind: 'grant', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, keywords: ['flying'], duration: 'end_of_turn' } as never]),
    Grounding: spell('Grounding', [{ kind: 'grant', what: { quantifier: 'target', types: ['creature'] }, keywords: [], remove: ['flying'], duration: 'end_of_turn' } as never]),
  };

  describe('layers-01: a keyword-filtered grant waits for the effect that gives or takes the keyword (613.8a)', () => {
    it('a newer "gain flying" grant: the Bear has flying AND indestructible', () => {
      const g = table(CARDS, [['Patron', 'Bear', 'Updraft']], RECORDS);
      g.put(0, 'Patron', 'Bear');
      const bear = g.field('Bear')[0];
      g.act({ kind: 'start' });
      cast(g, 'Updraft');
      settle(g, first);
      expect(chars(g, bear)!.keywords).toContain('flying');
      expect(chars(g, bear)!.keywords).toContain('indestructible');
    });

    it('a newer "loses flying": the Flier has neither flying nor indestructible', () => {
      const g = table(CARDS, [['Patron', 'Flier', 'Grounding']], RECORDS);
      g.put(0, 'Patron', 'Flier');
      const flier = g.field('Flier')[0];
      g.act({ kind: 'start' });
      expect(chars(g, flier)!.keywords).toContain('indestructible');
      cast(g, 'Grounding', 0, [flier]);
      settle(g, first);
      expect(chars(g, flier)!.keywords).not.toContain('flying');
      expect(chars(g, flier)!.keywords).not.toContain('indestructible');
    });
  });
});

describe('layers-02', () => {
  const first = (q: Q): unknown => (q.kind === 'choose_objects' ? q.among.slice(0, Math.max(1, q.min)) : true);
  const copyOf = (iid: string) => (q: Q): unknown => (q.kind === 'choose_objects' && /copy of/.test(q.text ?? '') ? [iid] : first(q));
  const CARDS: Record<string, CardSpec> = {
    Student: ['Creature — Human', '', ['0', '0'], 3],
    Mimic: ['Creature — Bird', '', ['1', '1'], 1],
    Mirror: ['Artifact', '', undefined, 2],
    Reflect: ['Sorcery', ''],
  };
  const asCopy = (exceptions: object) => [{ kind: 'replacement', effect: { kind: 'enters_as_copy', of: { quantifier: 'a', types: ['creature'], zone: 'battlefield' }, optional: true, exceptions } } as never];
  const RECORDS = {
    Student: rec('Student', asCopy({ addSubtypes: ['Ninja'] })),
    Mimic: rec('Mimic', asCopy({ addSubtypes: ['Bird'], keywords: ['flying'] })),
    Mirror: rec('Mirror', asCopy({ keywords: ['haste'] })),
    Reflect: spell('Reflect', [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: { quantifier: 'target', types: ['creature'] }, exceptions: { keywords: ['haste'] } } } as never]),
  };

  describe('layers-02: a copy of a copy keeps the first copy\'s exceptions as well as its own (707.3, 707.9b)', () => {
    it('Mimic (Bird, flying) copying Student-as-Bear (Ninja) is a Bear Ninja Bird', () => {
      const g = table(CARDS, [['Student', 'Mimic', 'Bear']], RECORDS);
      g.put(0, 'Bear');
      g.act({ kind: 'start' });
      cast(g, 'Student'); settle(g, copyOf(g.field('Bear')[0]));
      const student = g.field('Student')[0];
      expect(chars(g, student)!.typeLine).toMatch(/Ninja/);
      cast(g, 'Mimic'); settle(g, copyOf(student));
      const mimic = chars(g, g.field('Mimic')[0])!;
      expect(mimic.typeLine).toMatch(/Bird/);
      expect(mimic.typeLine).toMatch(/Ninja/);
    });

    it('Mimic (flying) copying Mirror-as-Bear (haste) has flying and haste', () => {
      const g = table(CARDS, [['Mirror', 'Mimic', 'Bear']], RECORDS);
      g.put(0, 'Bear');
      g.act({ kind: 'start' });
      cast(g, 'Mirror'); settle(g, copyOf(g.field('Bear')[0]));
      const mirror = g.field('Mirror')[0];
      expect(chars(g, mirror)!.keywords).toContain('haste');
      cast(g, 'Mimic'); settle(g, copyOf(mirror));
      const kws = chars(g, g.field('Mimic')[0])!.keywords;
      expect(kws).toContain('flying');
      expect(kws).toContain('haste');
    });

    it('a token copy "except it has haste" (Kiki-Jiki, Reflection of Kiki-Jiki) of Mimic-as-Bear (flying) has flying and haste', () => {
      const g = table(CARDS, [['Mimic', 'Reflect', 'Bear']], RECORDS);
      g.put(0, 'Bear');
      g.act({ kind: 'start' });
      cast(g, 'Mimic'); settle(g, copyOf(g.field('Bear')[0]));
      const mimic = g.field('Mimic')[0];
      expect(chars(g, mimic)!.keywords).toContain('flying');
      cast(g, 'Reflect', 0, [mimic]); settle(g, first);
      const token = g.t.players[0].zones.battlefield.find((x) => g.t.cards[x].isToken)!;
      const kws = chars(g, token)!.keywords;
      expect(kws).toContain('haste');
      expect(kws).toContain('flying');
    });
  });
});

describe('layers-03', () => {
  const first = (q: Q): unknown => (q.kind === 'choose_objects' ? q.among.slice(0, Math.max(1, q.min)) : true);
  const CARDS: Record<string, CardSpec> = { Gaunt: ['Creature — Shapeshifter', '', ['0', '0'], 4], Shroud: ['Instant', ''] };
  const RECORDS = {
    Gaunt: rec('Gaunt', [{ kind: 'replacement', effect: { kind: 'enters_as_copy', of: { quantifier: 'a', types: ['creature'], zone: 'battlefield' }, optional: true, exceptions: { power: 7, toughness: 7, keywords: ['haste'] } } } as never]),
    Shroud: spell('Shroud', [{ kind: 'turn_face_down', what: { quantifier: 'target', types: ['creature'] } } as never]),
  };

  it('layers-03: a copy "except it is 7/7 with haste" turned face down is a 2/2 with no abilities', () => {
    const g = table(CARDS, [['Gaunt', 'Shroud', 'Bear']], RECORDS);
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Gaunt'); settle(g, (q) => (q.kind === 'choose_objects' && /copy of/.test(q.text ?? '') ? [g.field('Bear')[0]] : first(q)));
    const gaunt = g.field('Gaunt')[0];
    expect(chars(g, gaunt)).toMatchObject({ power: 7, toughness: 7 });
    cast(g, 'Shroud', 0, [gaunt]); settle(g, first);
    expect(g.t.cards[gaunt].faceDown).toBe(true);
    expect(chars(g, gaunt)).toMatchObject({ name: '', power: 2, toughness: 2, keywords: [] });
  });
});

describe('layers-03-b', () => {
  const first = (q: Q): unknown => (q.kind === 'choose_objects' ? q.among.slice(0, Math.max(1, q.min)) : true);
  const CARDS: Record<string, CardSpec> = { Gaunt: ['Creature — Shapeshifter', '', ['0', '0'], 4], Shroud: ['Instant', ''] };
  const RECORDS = {
    Gaunt: rec('Gaunt', [{ kind: 'replacement', effect: { kind: 'enters_as_copy', of: { quantifier: 'a', types: ['creature'], zone: 'battlefield' }, optional: true, exceptions: { power: 7, toughness: 7, keywords: ['haste'] } } } as never]),
    Shroud: spell('Shroud', [{ kind: 'turn_face_down', what: { quantifier: 'target', types: ['creature'] } } as never]),
  };

  it('layers-03-b: the opponent phone sees a face-down copy as a nameless 2/2 with no keywords', () => {
    const g = table(CARDS, [['Gaunt', 'Shroud', 'Bear'], []], RECORDS);
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Gaunt'); settle(g, (q) => (q.kind === 'choose_objects' && /copy of/.test(q.text ?? '') ? [g.field('Bear')[0]] : first(q)));
    const gaunt = g.field('Gaunt')[0];
    cast(g, 'Shroud', 0, [gaunt]); settle(g, first);
    expect(g.t.cards[gaunt].faceDown).toBe(true);
    const theirs = viewFor(g.t, 1);
    expect(theirs.defs[theirs.cards[gaunt].defId]?.name ?? '').not.toBe('Gaunt'); // the card itself stays hidden
    const o = charsFor({ table: theirs, overlay: g.snap.overlay }, g.behaviourOf)(gaunt)!;
    expect(o.name ?? '').toBe('');
    expect([o.power, o.toughness]).toEqual([2, 2]);
    expect(o.keywords).toEqual([]);
  });
});

describe('layers-04', () => {
  const first = (q: Q): unknown => (q.kind === 'choose_objects' ? q.among.slice(0, Math.max(1, q.min)) : true);
  const CARDS: Record<string, CardSpec> = {
    Student: ['Creature — Human', '', ['0', '0'], 3],
    Morpher: ['Creature — Shapeshifter', '', ['1', '1'], 2],
    Dragon: ['Creature — Dragon', 'Flying', ['5', '5'], 6],
  };
  const RECORDS = {
    Student: rec('Student', [{ kind: 'replacement', effect: { kind: 'enters_as_copy', of: { quantifier: 'a', types: ['creature'], zone: 'battlefield' }, optional: true, exceptions: { addSubtypes: ['Ninja'], keywords: ['flying'] } } } as never]),
    Morpher: rec('Morpher', [{ kind: 'activated', costs: [], isManaAbility: false, effects: [{ kind: 'becomes', what: { quantifier: 'this' }, copyOf: { quantifier: 'target', types: ['creature'] }, duration: 'end_of_turn' }] } as never]),
  };

  it('layers-04: after "becomes a copy until end of turn" ends, the earlier copy\'s exceptions are back', () => {
    const g = table(CARDS, [['Student', 'Morpher', 'Dragon']], RECORDS);
    g.put(0, 'Morpher', 'Dragon');
    const [morpher, dragon] = [g.field('Morpher')[0], g.field('Dragon')[0]];
    g.act({ kind: 'start' });
    cast(g, 'Student'); settle(g, (q) => (q.kind === 'choose_objects' && /copy of/.test(q.text ?? '') ? [morpher] : first(q)));
    const st = g.field('Student')[0];
    expect(chars(g, st)).toMatchObject({ name: 'Morpher' });
    expect(chars(g, st)!.typeLine).toMatch(/Ninja/);
    g.act({ kind: 'activate', seat: 0, iid: st, index: 0, pay: { self: true } } as never);
    settle(g, (q) => (q.kind === 'choose_objects' ? [dragon] : first(q)));
    expect(chars(g, st)).toMatchObject({ name: 'Dragon' });
    toTurn(g, 0);
    const back = chars(g, st)!;
    expect(back.name).toBe('Morpher');
    expect(back.typeLine).toMatch(/Ninja/);
    expect(back.keywords).toContain('flying');
  });
});

describe('layers-05', () => {
  const CARDS: Record<string, CardSpec> = { Older: ['Creature — Horror', 'Flying', ['3', '3'], 3], Newer: ['Creature — Horror', 'Flying', ['3', '3'], 3] };
  const strip = [{ kind: 'keyword', name: 'flying' }, { kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'another_each', types: ['creature'] }, keywords: [], removeAll: true, layer: '6' } }] as never;
  const RECORDS = { Older: rec('Older', strip), Newer: rec('Newer', strip) };

  it('layers-05: the older "other creatures lose all abilities" creature keeps flying; the newer one has none', () => {
    const g = table(CARDS, [['Older', 'Newer']], RECORDS);
    g.put(0, 'Older');
    g.put(0, 'Newer');
    g.act({ kind: 'start' });
    const [older, newer] = [g.field('Older')[0], g.field('Newer')[0]];
    expect(chars(g, newer)!.keywords).not.toContain('flying');
    expect(chars(g, older)!.noAbilities).toBeFalsy();
    expect(chars(g, older)!.keywords).toContain('flying');
  });
});

describe('layers-06', () => {
  const first = (q: Q): unknown => (q.kind === 'choose_objects' ? q.among.slice(0, Math.max(1, q.min)) : true);
  const CARDS: Record<string, CardSpec> = {
    Idol: ['Legendary Enchantment Creature — God', '', ['5', '6'], 4],
    Petrify: ['Instant', ''],
  };
  const RECORDS = {
    Idol: rec('Idol', [{ kind: 'static', effect: { kind: 'animate', what: { quantifier: 'this' }, removeTypes: ['creature'], layer: '4' } } as never]),
    Petrify: spell('Petrify', [{ kind: 'becomes', what: { quantifier: 'target', types: ['creature'] }, setTypes: ['enchantment'], duration: 'permanent' } as never]),
  };

  describe('layers-06: no longer a creature: no creature types (205.1a; power/toughness stay, B03-06)', () => {
    it('a static "it isn\'t a creature"', () => {
      const g = table(CARDS, [['Idol']], RECORDS);
      g.put(0, 'Idol');
      g.act({ kind: 'start' });
      const c = chars(g, g.field('Idol')[0])!;
      expect(c.typeLine).toBe('Legendary Enchantment');
    });
    it('a resolved "it becomes an enchantment", with +1/+1 counters on it', () => {
      const g = table(CARDS, [['Petrify', 'Bear']], RECORDS);
      g.put(0, 'Bear');
      const bear = g.field('Bear')[0];
      setup(g, { type: 'counter', seat: 0, iid: bear, kind: '+1/+1', delta: 2 } as never);
      g.act({ kind: 'start' });
      cast(g, 'Petrify', 0, [bear]); settle(g, first);
      const c = chars(g, bear)!;
      expect(c.typeLine).toBe('Enchantment');
    });
  });
});

describe('layers-07', () => {
  const first = (q: Q): unknown => (q.kind === 'choose_objects' ? q.among.slice(0, Math.max(1, q.min)) : true);
  const CARDS: Record<string, CardSpec> = {
    Shaman: ['Creature — Human Shaman', '', ['2', '2'], 2],
    Furnace: ['Creature — Giant', '', ['2', '4'], 4],
    Hush: ['Instant', ''],
    Wyrm: ['Creature — Dragon', '', ['5', '5'], 6, '{4}{R}{R}'],
    Spark: ['Instant', '', undefined, 1, '{R}'],
  };
  const RECORDS = {
    Shaman: rec('Shaman', [{ kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell', subtypes: ['Dragon'] }, delta: '-{2}', who: 'you' } } as never]),
    Furnace: rec('Furnace', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'damage', plus: 2, who: 'you', filter: { quantifier: 'a', noun: 'object', controller: 'you' }, to: { quantifier: 'a', noun: 'permanent', controller: 'opponent', orPlayer: 'opponent' } } } as never]),
    Hush: spell('Hush', [{ kind: 'grant', what: { quantifier: 'target', types: ['creature'] }, keywords: [], removeAll: true, duration: 'end_of_turn' } as never]),
    Spark: spell('Spark', [{ kind: 'damage', to: 'any_target', amount: 1 } as never]),
  };

  describe('layers-07: what lost all its abilities stops changing costs and replacing events (613.1f)', () => {
    it('a cost reducer that lost its abilities reduces nothing', () => {
      const g = table(CARDS, [['Shaman', 'Hush', 'Wyrm']], RECORDS);
      g.put(0, 'Shaman');
      const shaman = g.field('Shaman')[0];
      g.act({ kind: 'start' });
      expect(spellCost({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 0, g.hand('Wyrm'))!.total).toBe(4);
      cast(g, 'Hush', 0, [shaman]); settle(g, first);
      expect(chars(g, shaman)!.noAbilities).toBe(true);
      expect(spellCost({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 0, g.hand('Wyrm'))!.total).toBe(6);
    });

    it('a damage replacement that lost its abilities adds nothing', () => {
      const g = table(CARDS, [['Furnace', 'Hush', 'Spark'], []], RECORDS);
      g.put(0, 'Furnace');
      const furnace = g.field('Furnace')[0];
      g.act({ kind: 'start' });
      cast(g, 'Hush', 0, [furnace]); settle(g, first);
      expect(chars(g, furnace)!.noAbilities).toBe(true);
      const before = life(g)[1];
      cast(g, 'Spark', 0, [{ seat: 1 }]); settle(g, first);
      expect(life(g)[1]).toBe(before - 1);
    });
  });
});

describe('layers-08', () => {
  const CARDS: Record<string, CardSpec> = { Beastie: ['Creature — Beast', 'Mutate {1}{G}\nTrample', ['3', '3'], 3, '{2}{G}'] };

  it('layers-08: casting a mutate card says that mutate is done by hand', () => {
    const g = table(CARDS, [['Beastie', 'Bear']], {});
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Beastie'); settle(g, () => true);
    expect(notes(g)).toMatch(/mutate/i);
  });
});

describe('layers-09', () => {
  const first = (q: Q): unknown => (q.kind === 'choose_objects' ? q.among.slice(0, Math.max(1, q.min)) : true);
  const CARDS: Record<string, CardSpec> = {
    Maker: ['Sorcery', ''],
    Shifter: ['Creature — Shapeshifter', 'You may have this creature enter as a copy of any creature on the battlefield.', ['0', '0'], 4, '{3}{U}'],
  };
  const RECORDS = { Maker: spell('Maker', [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Soldier', types: ['creature', 'Soldier'], power: '1', toughness: '1', colors: ['white'] } } as never]) };

  it('layers-09: a Clone of a Soldier token is a nontoken "Creature — Soldier"', () => {
    const g = table(CARDS, [['Maker', 'Shifter']], RECORDS);
    g.act({ kind: 'start' });
    cast(g, 'Maker'); settle(g, first);
    const token = g.t.players[0].zones.battlefield.find((x) => g.t.cards[x].isToken)!;
    cast(g, 'Shifter'); settle(g, (q) => (q.kind === 'choose_objects' && /copy of/.test(q.text ?? '') ? [token] : first(q)));
    const clone = chars(g, g.field('Shifter')[0])!;
    expect(clone).toMatchObject({ name: 'Soldier', power: 1, toughness: 1, isToken: false });
    expect(clone.typeLine).toBe('Creature — Soldier');
  });
});

describe('D1-02', () => {
  // Read from its text: one sentence, two statics (layer 6 and 7b) marked as one ability.
  const CARDS: Record<string, CardSpec> = { Giant: ['Creature — Giant', 'All creatures lose all abilities and have base power and toughness 1/1.', ['5', '5'], 5] };
  it('D1-02: a creature with "all creatures lose all abilities and have base P/T 1/1" makes every creature 1/1, itself too (613.6)', () => {
    const g = table(CARDS, [['Giant', 'Ogre'], ['Bear']], {});
    g.put(0, 'Giant', 'Ogre');
    g.put(1, 'Bear');
    g.act({ kind: 'start' });
    for (const iid of [g.field('Giant')[0], g.field('Ogre')[0], g.field('Bear', 1)[0]]) expect([chars(g, iid)!.power, chars(g, iid)!.toughness]).toEqual([1, 1]);
    expect(chars(g, g.field('Giant')[0])!.noAbilities).toBe(true);
  });
});

describe('B08-15', () => {
  const CARDS: Record<string, CardSpec> = {
    Shrinker: ['Creature — Golem', '', ['2', '2'], 3],
    Grower: ['Creature — Golem', '', ['2', '2'], 3],
    Rise: ['Sorcery', '', undefined, 5],
  };
  const base = (n: number) => [{ kind: 'static', effect: { kind: 'set_pt', what: { quantifier: 'each', types: ['creature'] }, power: n, toughness: n, layer: '7b' } }] as never;
  const RECORDS = {
    Shrinker: rec('Shrinker', base(1)),
    Grower: rec('Grower', base(4)),
    Rise: spell('Rise', [
      { kind: 'exile', what: { quantifier: 'each', types: ['creature'], noun: 'card', zone: 'graveyard' } },
      { kind: 'move', what: { quantifier: 'each', noun: 'card', zone: 'exile', exiledWith: 'this' }, from: 'exile', to: 'battlefield', underControlOf: 'its_owner' },
    ] as never),
  };
  it.each([[0, 4], [1, 1]])('B08-15: permanents entering together are stamped in APNAP order (613.7m): active seat %i, every creature has base power %i', (active, size) => {
    const g = table(CARDS, [['Shrinker', 'Rise'], ['Grower', 'Rise']], RECORDS);
    g.act({ kind: 'start' });
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Shrinker')], to: 'graveyard' } as never, { type: 'move', seat: 1, iids: [g.hand('Grower', 1)], to: 'graveyard' } as never);
    if (active === 1) toTurn(g, 1);
    cast(g, 'Rise', active); settle(g, () => true);
    const sh = g.field('Shrinker')[0], gr = g.field('Grower', 1)[0];
    expect(sh && gr).toBeTruthy();
    // The non-active player's permanent is later, so its "base P/T" wins.
    expect([chars(g, sh)!.power, chars(g, gr)!.power]).toEqual([size, size]);
  });
});
