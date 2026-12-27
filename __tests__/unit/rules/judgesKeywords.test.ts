/**
 * Judges' council 2026-12-24, area keywords (CR 701 / 702): the confirmed findings, as regression tests.
 * Made-up cards, or council records by name; no printed card text.
 */
import RECORDS from '@/rules/data/records.json';
import { behaviourFor } from '@/rules/engine/catalog';
import { keywordAbilities } from '@/rules/engine/keywordAbilities';
import { rulesPlug } from '@/rules/engine/server';
import { unknownNote } from '@/rules/engine/unknown';
import { aiStep } from '@/rules/ai/driver';
import type { CardDef } from '@/game/types';
import type { CardBehaviour } from '@/rules/behaviour/types';
import type { RulesAction } from '@/rules/engine/live';
import { type CardSpec, type LiveTable, board, cast, chars, names, picking, rec, setup, settle, spell, table } from './liveZonesKit';

const record = (name: string) => Object.values(RECORDS as unknown as Record<string, CardBehaviour>).find((r) => r?.name === name)!;

// ─── keywords-01: living weapon ──────────────────────────────────────────────

describe('keywords-01: living weapon creates a Germ and attaches the Equipment to it (702.92a)', () => {
  const CARDS: Record<string, CardSpec> = {
    Skull: ['Artifact — Equipment', 'Living weapon\nEquipped creature gets +2/+2.\nEquip {3}', undefined, 4],
    Blank: ['Artifact — Equipment', 'Living weapon\nEquip {3}', undefined, 4],
    Smash: ['Instant', 'Destroy target artifact.'],
    Kaldra: ['Legendary Artifact — Equipment', '', undefined, 7],
  };
  const germOf = (g: LiveTable, seat = 0) => g.t.players[seat].zones.battlefield.find((i) => g.t.cards[i].isToken);

  it('keywords-01: the token is a 0/0 black Phyrexian Germ creature, wearing the Equipment', () => {
    const g = table(CARDS, [['Skull'], []]);
    g.act({ kind: 'start' });
    cast(g, 'Skull');
    settle(g);
    const germ = germOf(g)!;
    expect(g.t.cards[g.field('Skull')[0]].attachedTo).toBe(germ);
    expect(g.t.defs[g.t.cards[germ].defId]).toMatchObject({ power: '0', toughness: '0', colors: ['B'] });
    expect(chars(g, germ)).toMatchObject({ power: 2, toughness: 2 });
    expect(chars(g, germ)!.typeLine).toMatch(/Creature.*Phyrexian Germ/);
    expect(g.replayed()).toEqual(g.t);
  });
  it('keywords-01: an Equipment that gives no toughness: the 0/0 Germ dies, the Equipment stays (704.5f)', () => {
    const g = table(CARDS, [['Blank'], []]);
    g.act({ kind: 'start' });
    cast(g, 'Blank');
    settle(g);
    expect(names(g, 'battlefield')).toEqual(['Blank']);
    expect(g.t.cards[g.field('Blank')[0]].attachedTo ?? null).toBeNull();
  });
  it('keywords-01: the Equipment destroyed in response: the Germ is still created (and dies as a 0/0), nothing is attached', () => {
    const g = table(CARDS, [['Skull', 'Smash'], []]);
    g.act({ kind: 'start' });
    cast(g, 'Skull');
    while (!(g.snap.stack.items[0]?.kind === 'triggered')) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    while (g.snap.stack.priority !== 0) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    cast(g, 'Smash', 0, [g.field('Skull')[0]]);
    settle(g);
    expect(board(g)[0].battlefield).toBeUndefined();
    expect(names(g, 'graveyard').sort()).toEqual(['Skull', 'Smash']);
    expect(g.log.some((e) => e.type === 'token_create')).toBe(true);
    expect(g.log.some((e) => e.type === 'attach')).toBe(false);
  });
  it('keywords-01: the council record of Kaldra Compleat: a 5/5 Germ', () => {
    const g = table(CARDS, [['Kaldra'], []], { Kaldra: record('Kaldra Compleat') });
    g.act({ kind: 'start' });
    cast(g, 'Kaldra');
    settle(g);
    const germ = germOf(g)!;
    expect(g.t.cards[g.field('Kaldra')[0]].attachedTo).toBe(germ);
    expect(chars(g, germ)).toMatchObject({ power: 5, toughness: 5 });
    expect(chars(g, germ)!.keywords).toEqual(expect.arrayContaining(['trample', 'haste', 'first strike', 'indestructible']));
  });
});

// ─── keywords-02 (open-12): no silent keyword ────────────────────────────────

describe('keywords-02: a keyword the engine reads either runs or is named in the by-hand note', () => {
  const C = 'Creature — Bear';
  // [keyword, rule, type line, text]. (Mutate, 702.140: judgesLayers.test.ts, layers-08.)
  const CASES: [string, string, string, string][] = [
    ['extort', '702.101', C, 'Extort'], ['bloodthirst', '702.54', C, 'Bloodthirst 2'], ['vanishing', '702.63', C, 'Vanishing 3'],
    ['unleash', '702.98', C, 'Unleash'], ['cipher', '702.99', 'Sorcery', 'Draw a card.\nCipher'],
    ['reinforce', '702.77', C, 'Reinforce 1—{1}{W}'], ['recover', '702.59', 'Instant', 'Draw a card.\nRecover {2}{B}'],
    ['aura swap', '702.65', 'Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +1/+1.\nAura swap {2}{U}'],
    ['demonstrate', '702.144', 'Sorcery', 'Demonstrate\nDraw a card.'], ['encore', '702.141', C, 'Encore {5}{R}'],
    ['scavenge', '702.97', C, 'Scavenge {5}{G}'], ['transfigure', '702.71', C, 'Transfigure {1}{B}{B}'],
    ['awaken', '702.113', 'Sorcery', 'Draw a card.\nAwaken 3—{5}{U}'], ['prowl', '702.76', C, 'Prowl {U}'], ['tribute', '702.104', C, 'Tribute 2'],
    ['assist', '702.132', 'Instant', 'Assist\nDraw a card.'], ['ingest', '702.115', C, 'Ingest'], ['ripple', '702.60', 'Sorcery', 'Draw a card.\nRipple 4'],
    ['graft', '702.58', C, 'Graft 2'], ['absorb', '702.64', C, 'Absorb 1'], ['frenzy', '702.68', C, 'Frenzy 1'], ['poisonous', '702.70', C, 'Poisonous 1'],
    ['fortify', '702.67', 'Artifact — Fortification', 'Fortify {3}'], ['gravestorm', '702.69', 'Sorcery', 'Draw a card.\nGravestorm'],
    ['haunt', '702.55', C, 'Haunt'], ['soulbond', '702.95', C, 'Soulbond'], ['exploit', '702.110', C, 'Exploit'],
    ['compleated', '702.150', 'Legendary Planeswalker — Bear', 'Compleated'],
  ];
  const def = (typeLine: string, text: string): CardDef =>
    ({ id: 'Probe', name: 'Probe', typeLine, oracleText: text, imageNormal: null, imageSmall: null, faces: null, colors: [], power: /Creature/.test(typeLine) ? '2' : null, toughness: /Creature/.test(typeLine) ? '2' : null, manaValue: 3, manaCost: '{2}{B}' } as CardDef);
  it.each(CASES)('keywords-02: %s (%s) is said', (kw, rule, typeLine, text) => {
    const d = def(typeLine, text);
    const note = (unknownNote(d, behaviourFor(d, {} as never)!) ?? '').toLowerCase();
    expect(note).toContain(kw);
    expect(note).toContain(rule);
  });
  it.each([['living weapon', 'Artifact — Equipment', 'Living weapon\nEquip {2}'], ['undaunted', 'Instant', 'Undaunted\nDraw a card.'], ['dredge', 'Creature — Imp', 'Dredge 3']])('keywords-02: %s runs, so nothing is said about it', (kw, typeLine, text) => {
    const d = def(typeLine, text);
    const b = behaviourFor(d, {} as never)!;
    expect(b.faces[0].abilities.some((a) => a.kind === 'keyword' && a.name.toLowerCase() === kw)).toBe(true);
    expect(unknownNote(d, b)).toBeNull();
  });
  it('keywords-02: the note reaches the table when the card is cast', () => {
    const g = table({ Cleric: [C, 'Extort', ['2', '2'], 2] }, [['Cleric'], []]);
    g.act({ kind: 'start' });
    cast(g, 'Cleric');
    settle(g);
    expect(g.snap.notes.filter((n) => /extort \(702\.101\)/.test(n))).toHaveLength(1);
  });
  it('keywords-02: living weapon spells out one enters trigger', () => {
    expect(keywordAbilities({ kind: 'keyword', name: 'living weapon' }, { name: 'Probe', typeLine: 'Artifact — Equipment' })).toHaveLength(1);
  });
});

// ─── keywords-03: undaunted ──────────────────────────────────────────────────

describe('keywords-03: undaunted costs {1} less for each opponent (702.125a-c)', () => {
  const CARDS: Record<string, CardSpec> = {
    Curtain: ['Instant', 'Undaunted\nDestroy target creature.', undefined, 6, '{5}{B}'],
    Double: ['Instant', 'Undaunted, undaunted\nDestroy target creature.', undefined, 6, '{5}{B}'],
    Cheap: ['Instant', 'Undaunted\nDestroy target creature.', undefined, 3, '{1}{B}{B}'],
  };
  /** The total asked for: the engine's own note when a spell is cast with no payment. */
  const total = (name: string, seats: number, gone: number[] = []) => {
    const g = table(CARDS, Array.from({ length: seats }, (_, i) => (i === 0 ? [name] : ['Bear'])));
    g.put(1, 'Bear');
    if (gone.length) setup(g, ...gone.map((seat) => ({ type: 'player_lost' as const, seat, reason: 'conceded' as const })));
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand(name) });
    return g.snap.notes.map((n) => n.match(/no mana was paid for (\S+);/)?.[1]).filter(Boolean).pop();
  };
  it('keywords-03: three opponents: {5}{B} is {2}{B}', () => expect(total('Curtain', 4)).toBe('{2}{B}'));
  it('keywords-03: one opponent: {4}{B}', () => expect(total('Curtain', 2)).toBe('{4}{B}'));
  it('keywords-03: a player who left is not counted (702.125b)', () => expect(total('Curtain', 4, [3])).toBe('{3}{B}'));
  it('keywords-03: two instances add up (702.125c)', () => expect(total('Double', 3)).toBe('{1}{B}'));
  it('keywords-03: only generic mana comes off (118.7)', () => expect(total('Cheap', 4)).toBe('{B}{B}'));
});

// ─── keywords-05: every answer keeps to its question ─────────────────────────

describe('keywords-05: an answer outside the question (too few, too many, not offered) is refused, whoever sends it', () => {
  const CARDS: Record<string, CardSpec> = {
    Eldrazi: ['Creature — Eldrazi', 'Annihilator 2', ['5', '5']],
    Trinket: ['Artifact', '', undefined, 1],
    Peek: ['Sorcery', 'Scry 2.'],
    Volley: ['Sorcery', ''],
    Pick: ['Sorcery', 'Choose one —\n• Draw a card.\n• You gain 3 life.'],
  };
  const upTo = (g: LiveTable, stop: RegExp) => {
    for (let i = 0; i < 20 && !(g.snap.pending && stop.test(g.snap.pending.text)); i++) {
      if (g.snap.pending) throw new Error(`asked: ${g.snap.pending.text}`);
      g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    }
    return g;
  };
  /** Seat 1 is asked to sacrifice two of its permanents. */
  const attacked = (...theirs: string[]) => {
    const g = table(CARDS, [['Eldrazi'], theirs]);
    g.put(0, 'Eldrazi'); g.put(1, ...theirs);
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: g.field('Eldrazi')[0], defender: 1 }] });
    return upTo(g, /sacrifice/);
  };
  const say = (seat: number, answer: unknown) => ({ kind: 'answer', seat, answer }) as unknown as RulesAction;

  it('keywords-05: annihilator 2 with three permanents: none, one, three, a repeat and another player\'s card are refused; two go', () => {
    const g = attacked('Bear', 'Trinket', 'Ogre');
    const [bear, trinket, ogre] = ['Bear', 'Trinket', 'Ogre'].map((n) => g.field(n, 1)[0]);
    for (const bad of [[], [bear], [bear, bear], [bear, trinket, ogre], [bear, g.field('Eldrazi')[0]], true, null]) expect(g.refusal(say(1, bad))).toEqual(expect.any(String));
    expect(g.refusal(say(1, []))).toMatch(/Choose 2/);
    expect(g.snap.pending?.text).toMatch(/sacrifice/); // the question stays open
    g.act(say(1, [bear, ogre]));
    expect(names(g, 'graveyard', 1).sort()).toEqual(['Bear', 'Ogre']);
  });
  it('keywords-05: the table server refuses it too', () => {
    const g = attacked('Bear', 'Trinket', 'Ogre');
    const plug = rulesPlug({ behaviourOf: g.behaviourOf } as never);
    expect(plug.step(g.t, say(1, []), 1, [])).toMatchObject({ events: [], error: expect.stringMatching(/Choose 2/) });
    expect(plug.step(g.t, say(1, g.field('Bear', 1).concat(g.field('Ogre', 1))), 1, []).error).toBeUndefined();
  });
  it('keywords-05: the computer\'s answer below the minimum is refused, and the plain answer (two of them) is taken', () => {
    const g = attacked('Bear', 'Trinket', 'Ogre');
    const refused: string[] = [];
    const step = aiStep(g.t, 1, { seat: 1, decide: () => say(1, []), noteRefusal: (k: string) => { refused.push(k); }, why: 'test' } as never, g.behaviourOf)!;
    expect(step.refused).toBe(1);
    expect(refused).toHaveLength(1);
    expect((step.action as { answer: string[] }).answer).toHaveLength(2);
  });
  it('keywords-05: the player being asked concedes: the question is still withdrawn (800.4)', () => {
    const g = table(CARDS, [['Eldrazi'], ['Bear', 'Trinket', 'Ogre'], []]);
    g.put(0, 'Eldrazi'); g.put(1, 'Bear', 'Trinket', 'Ogre');
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: g.field('Eldrazi')[0], defender: 1 }] });
    upTo(g, /sacrifice/);
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'player_lost', seat: 1, reason: 'conceded' }] });
    expect(g.t.players[1].lost).toBeTruthy();
    expect(g.snap.pending?.seat).not.toBe(1);
  });
  it('keywords-05: scry takes only the cards looked at; modes and options only the ones listed', () => {
    const g = table(CARDS, [['Peek', 'Pick'], []]);
    g.act({ kind: 'start' });
    cast(g, 'Pick');
    for (const bad of [[], ['0', '1'], ['7']]) expect(g.refusal(say(0, bad))).toEqual(expect.any(String));
    g.act(say(0, ['1']));
    settle(g);
    expect(g.t.players[0].life).toBe(43);
    cast(g, 'Peek');
    upTo(g, /scry/i);
    const q = g.question!;
    if (q.kind !== 'order_library') throw new Error(q.kind);
    expect(g.refusal(say(0, { top: [g.hand('Forest')], away: [] }))).toEqual(expect.any(String));
    expect(g.refusal(say(0, { top: [q.cards[0], q.cards[0]], away: [] }))).toEqual(expect.any(String));
    g.act(say(0, { top: [q.cards[1]], away: [q.cards[0]] }));
    expect(g.t.players[0].zones.library[0]).toBe(q.cards[1]);
  });
  it('keywords-05: a division must add up, with at least 1 for each target (601.2d)', () => {
    const g = table(CARDS, [['Volley'], ['Bear', 'Ogre']], { Volley: spell('Volley', [{ kind: 'damage', to: 'any_target', amount: 4, divided: true }]) });
    g.put(1, 'Bear', 'Ogre');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Volley'), pay: { self: true } });
    g.act(say(0, [g.field('Bear', 1)[0], g.field('Ogre', 1)[0]]));
    upTo(g, /divide/);
    for (const bad of [[4, 0], [1, 1], [5, -1], [4]]) expect(g.refusal(say(0, bad))).toMatch(/Divide exactly 4|doesn't answer/);
    g.act(say(0, [1, 3]));
    settle(g);
    expect(names(g, 'graveyard', 1)).toEqual([]);
  });
});

// ─── keywords-X01, keywords-X02: what an effect just moved ───────────────────

describe('keywords-X01: Arid Archway surveils only when ANOTHER Desert was the land returned (608.2c, 608.2h)', () => {
  const CARDS: Record<string, CardSpec> = { Gate: ['Land — Desert', ''], Grove: ['Land — Forest', ''], Dune: ['Land — Desert', ''], Sands: ['Enchantment', ''] };
  const sands = rec('Sands', [{ kind: 'static', effect: { kind: 'animate', what: { quantifier: 'each', types: ['land'], controller: 'you' }, addSubtypes: ['Desert'], layer: '4' } } as never]);
  const surveils = (back: string, ...also: string[]) => {
    const g = table(CARDS, [['Gate', 'Grove', 'Dune', ...also], []], { Gate: record('Arid Archway'), Sands: sands });
    g.put(0, 'Grove', 'Dune', ...also);
    g.act({ kind: 'start' });
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Gate') });
    let n = 0;
    settle(g, (q) => { if (q.kind === 'order_library') n++; return picking(g, back)(q); });
    expect(names(g, 'hand')).toContain(back);
    return n;
  };
  it('keywords-X01: another Desert returned: surveil 1', () => expect(surveils('Dune')).toBe(1));
  it('keywords-X01: a Forest returned: no surveil', () => expect(surveils('Grove')).toBe(0));
  it('keywords-X01: the entering land itself returned: no surveil', () => expect(surveils('Gate')).toBe(0));
  it('keywords-X01: a Forest that was also a Desert on the battlefield counts (as it last was there)', () => expect(surveils('Grove', 'Sands')).toBe(1));
});

describe('keywords-X02: Spelunking gains 4 life only when the land put onto the battlefield is a Cave (608.2c)', () => {
  const CARDS: Record<string, CardSpec> = { Dig: ['Enchantment', '', undefined, 3], Cavern: ['Land — Cave', ''], Grove: ['Land — Forest', ''] };
  const gained = (land: string | null) => {
    const g = table(CARDS, [['Dig', 'Cavern', 'Grove'], []], { Dig: record('Spelunking') });
    g.act({ kind: 'start' });
    cast(g, 'Dig');
    settle(g, (q) => (q.kind === 'may' ? land !== null : land === null ? [] : picking(g, land)(q)));
    expect(g.field(land ?? 'Cavern')).toHaveLength(land ? 1 : 0);
    return g.t.players[0].life - 40;
  };
  it('keywords-X02: a Cave: 4 life', () => expect(gained('Cavern')).toBe(4));
  it('keywords-X02: a Forest: none', () => expect(gained('Grove')).toBe(0));
  it('keywords-X02: no land put: none', () => expect(gained(null)).toBe(0));
});
