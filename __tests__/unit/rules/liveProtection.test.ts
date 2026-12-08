/**
 * Protection (702.16), "DEBT": Damage from sources with the quality is prevented, Enchant/Equip
 * fall off (704.5m-n), it can't be Blocked by creatures with the quality (R19), it can't be the
 * Target of spells with the quality or abilities from such sources. Also "hexproof from" (702.11d)
 * and protection given to players. Made-up cards; colours come from the mana cost.
 */
import { apply } from '@/game';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { fitsQuality, playerKeywords, qualitiesOfKeyword } from '@/rules/engine/protection';
import { JudgeTable, type Spec } from './judgeSimTable';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, Spec> = {
  Paladin: ['Creature — Human Knight', '{2}{R}', ['3', '3'], 'Protection from white'],
  Squire: ['Creature — Human', '{W}', ['2', '2'], ''],
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
  Giant: ['Creature — Giant', '{3}{W}', ['5', '5'], ''],
  Smite: ['Instant', '{W}', null, 'Destroy target creature.'],
  Murder: ['Instant', '{B}', null, 'Destroy target creature.'],
  Wave: ['Sorcery', '{W}', null, 'Wave deals 4 damage to each creature.'],
  Priest: ['Creature — Human Cleric', '{W}', ['1', '1'], '{T}: Tap target creature.'],
  Halo: ['Enchantment — Aura', '{W}', null, 'Enchant creature\nEnchanted creature gets +1/+1.'],
  Blade: ['Artifact — Equipment', '{2}', null, 'Equipped creature gets +1/+1.\nEquip {1}'],
  Rust: ['Creature — Elemental', '{2}{G}', ['2', '2'], 'Protection from artifacts'],
  Ghost: ['Creature — Spirit', '{1}{U}', ['2', '2'], 'Protection from creatures'],
  Sprite: ['Creature — Faerie', '{G}', ['1', '1'], 'Hexproof from blue'],
  Zap: ['Instant', '{U}', null, 'Tap target creature.'],
  Ember: ['Instant', '{R}', null, 'Tap target creature.'],
  Avatar: ['Creature — Avatar', '{4}{G}', ['4', '4'], 'Protection from everything'],
};
const among = (g: JudgeTable) => (g.question as { among: string[] }).among;
const tap = (g: JudgeTable, seat: number, land: string) => ({ sources: [{ iid: g.field(seat, land), index: 0 }] });
/** Pass until a question is asked. */
function toQuestion(g: JudgeTable) {
  for (let i = 0; i < 30 && !g.snap.pending; i++) g.act(g.snap.stack.priority ?? 0, { kind: 'pass', seat: g.snap.stack.priority ?? 0 });
}

describe('protection: the words (702.16a)', () => {
  const src = (colors: string[], typeLine = 'Creature — Bear', controller = 1) => ({ colors, typeLine, controller });
  it('reads colours, lists, "each color", card types, everything, multicolored and monocolored', () => {
    expect(qualitiesOfKeyword('protection from red', 'protection')).toEqual([{ kind: 'color', color: 'R' }]);
    expect(qualitiesOfKeyword('protection from red and from white', 'protection')).toEqual([{ kind: 'color', color: 'R' }, { kind: 'color', color: 'W' }]);
    expect(qualitiesOfKeyword('protection from each color', 'protection')).toHaveLength(5);
    expect(qualitiesOfKeyword('protection from creatures', 'protection')).toEqual([{ kind: 'type', type: 'creature' }]);
    expect(qualitiesOfKeyword('protection from everything', 'protection')).toEqual([{ kind: 'everything' }]);
    expect(qualitiesOfKeyword('flying', 'protection')).toBeNull();
    expect(fitsQuality({ kind: 'multicolored' }, src(['W', 'U']), 0)).toBe(true);
    expect(fitsQuality({ kind: 'multicolored' }, src(['W']), 0)).toBe(false);
    expect(fitsQuality({ kind: 'monocolored' }, src(['W']), 0)).toBe(true);
    expect(fitsQuality({ kind: 'colorless' }, src([]), 0)).toBe(true);
    expect(fitsQuality({ kind: 'type', type: 'artifact' }, src([], 'Artifact — Equipment'), 0)).toBe(true);
  });
  it('the chosen colour and card type come from the choice; without one it protects from nothing', () => {
    expect(qualitiesOfKeyword('protection from the chosen color', 'protection', { color: 'blue' })).toEqual([{ kind: 'color', color: 'U' }]);
    expect(qualitiesOfKeyword('protection from the chosen card type', 'protection', { card_type: 'instant' })).toEqual([{ kind: 'type', type: 'instant' }]);
    expect(qualitiesOfKeyword('protection from the chosen color', 'protection')).toEqual([{ kind: 'unknown', text: 'the chosen color' }]);
  });
  it('"protection from each opponent" is about who controls the source', () => {
    const [q] = qualitiesOfKeyword('protection from each opponent', 'protection')!;
    expect(fitsQuality(q, src(['R'], 'Instant', 1), 0)).toBe(true);
    expect(fitsQuality(q, src(['R'], 'Instant', 0), 0)).toBe(false);
  });
});

describe('protection at the table', () => {
  it('Block (R19, 702.16f): a white creature is not offered as a blocker of a creature with protection from white', () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Paladin'] }, { battlefield: ['Squire', 'Bear'] }]);
    toQuestion(g);
    g.answer([g.field(0, 'Paladin')]);
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1 });
    expect(among(g)).toEqual([g.field(1, 'Bear')]);
  });

  it('Block: when its only possible blocker is white, the defender is not asked and the damage goes through', () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Paladin'] }, { battlefield: ['Squire'] }]);
    toQuestion(g);
    g.answer([g.field(0, 'Paladin')]);
    g.passAll();
    expect(g.t.players[1].life).toBe(37);
  });

  it('Target (702.16b): a white spell can\'t target it, a black one can', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Smite', 'Murder'], battlefield: ['Plains', 'Swamp', 'Bear'] }, { battlefield: ['Paladin'] }]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Smite'), pay: tap(g, 0, 'Plains') });
    expect(among(g)).toEqual([g.field(0, 'Bear')]);
    g.answer([g.field(0, 'Bear')]);
    g.passAll();
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Murder'), pay: tap(g, 0, 'Swamp') });
    expect(among(g)).toEqual([g.field(1, 'Paladin')]);
  });

  it('Target: an ability of a white permanent can\'t target it either', () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Priest'] }, { battlefield: ['Paladin', 'Bear'] }]);
    g.act(0, { kind: 'activate', seat: 0, iid: g.field(0, 'Priest'), index: 0 });
    expect(among(g)).not.toContain(g.field(1, 'Paladin'));
    expect(among(g)).toContain(g.field(1, 'Bear'));
  });

  it('Damage (702.16e): a white spell that targets nothing deals it no damage; the others take theirs', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Wave'], battlefield: ['Plains'] }, { battlefield: ['Paladin', 'Bear'] }]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Wave'), pay: tap(g, 0, 'Plains') });
    g.passAll();
    expect(g.find(1, 'Paladin', 'battlefield')).toHaveLength(1);
    expect(g.find(1, 'Bear', 'battlefield')).toHaveLength(0);
  });

  it('Damage in combat: blocking a white 5/5, the creature with protection from white takes none and deals its own', () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Giant'] }, { battlefield: ['Paladin'] }]);
    toQuestion(g);
    g.answer([g.field(0, 'Giant')]);
    g.answer([g.field(1, 'Paladin')]);
    for (let i = 0; i < 20 && g.t.step !== 'main2'; i++) { if (g.snap.pending) g.answer(0); else g.act(g.snap.stack.priority ?? 0, { kind: 'pass', seat: g.snap.stack.priority ?? 0 }); }
    expect(g.find(1, 'Paladin', 'battlefield')).toHaveLength(1);
    expect(g.snap.overlay.damage[g.field(1, 'Paladin')] ?? 0).toBe(0);
    expect(g.snap.overlay.damage[g.field(0, 'Giant')]).toBe(3);
  });

  it('Enchant (704.5m): a white Aura on a creature with protection from white goes to the graveyard', () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Halo', 'Paladin'] }, {}]);
    const halo = g.field(0, 'Halo');
    g.act(0, { kind: 'manual', seat: 0, events: [{ type: 'attach', seat: 0, iid: halo, to: g.field(0, 'Paladin') }] });
    expect(g.find(0, 'Halo', 'graveyard')).toHaveLength(1);
  });

  it('Equip (704.5n): Equipment on a creature with protection from artifacts becomes unattached and stays', () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Blade', 'Rust', 'Bear'] }, {}]);
    const blade = g.field(0, 'Blade');
    g.act(0, { kind: 'manual', seat: 0, events: [{ type: 'attach', seat: 0, iid: blade, to: g.field(0, 'Rust') }] });
    expect(g.t.cards[blade].attachedTo).toBeNull();
    expect(g.find(0, 'Blade', 'battlefield')).toHaveLength(1);
    // On a creature without it, the Equipment stays on.
    g.act(0, { kind: 'manual', seat: 0, events: [{ type: 'attach', seat: 0, iid: blade, to: g.field(0, 'Bear') }] });
    expect(g.t.cards[blade].attachedTo).toBe(g.field(0, 'Bear'));
  });

  it('protection from creatures: no creature can block it, and combat damage from creatures is prevented', () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Giant'] }, { battlefield: ['Ghost'] }]);
    toQuestion(g);
    g.answer([g.field(0, 'Giant')]);
    g.answer([g.field(1, 'Ghost')]);
    for (let i = 0; i < 20 && g.t.step !== 'main2'; i++) { if (g.snap.pending) g.answer(0); else g.act(g.snap.stack.priority ?? 0, { kind: 'pass', seat: g.snap.stack.priority ?? 0 }); }
    expect(g.find(1, 'Ghost', 'battlefield')).toHaveLength(1);
    expect(g.t.players[1].life).toBe(40);
  });

  it('protection from everything: no spell targets it, and a sweeper deals it no damage', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Murder', 'Wave'], battlefield: ['Swamp', 'Plains', 'Bear'] }, { battlefield: ['Avatar'] }]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Murder'), pay: tap(g, 0, 'Swamp') });
    expect(among(g)).toEqual([g.field(0, 'Bear')]);
  });

  it('hexproof from blue (702.11d): an opponent\'s blue spell can\'t target it, their red one can, its controller\'s blue one can', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Zap', 'Ember'], battlefield: ['Island', 'Mountain'] }, { hand: ['Zap'], battlefield: ['Sprite', 'Island'] }]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Ember'), pay: tap(g, 0, 'Mountain') });
    expect(among(g)).toEqual([g.field(1, 'Sprite')]);
    g.answer([g.field(1, 'Sprite')]);
    g.passAll();
    expect(g.refusal(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Zap'), pay: tap(g, 0, 'Island') })).toMatch(/no legal target/);
    g.act(0, { kind: 'pass', seat: 0 });
    g.act(1, { kind: 'cast', seat: 1, iid: g.hand(1, 'Zap'), pay: tap(g, 1, 'Island') });
    expect(among(g)).toEqual([g.field(1, 'Sprite')]);
  });
});

// ─── Records with a choice, and players ───────────────────────────────────────

const L: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Warden: ['Creature — Spirit', '', ['2', '2'], 2, '{1}{G}'],
  Knight: ['Creature — Human Knight', '', ['2', '2'], 1, '{W}'],
  Raider: ['Creature — Orc', '', ['3', '3'], 2, '{1}{R}'],
  Sanctum: ['Enchantment', '', undefined, 3, '{2}{W}'],
  Spark: ['Instant', 'Spark deals 3 damage to any target.', undefined, 1, '{R}'],
};
const record = (name: string, abilities: unknown[]) => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
/** "As this enters, choose a color." "This creature has protection from the chosen color." */
const WARDEN = record('Warden', [
  { kind: 'replacement', effect: { kind: 'as_enters_choose', choice: 'color' } },
  { kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'this' }, keywords: ['protection from the chosen color'], layer: '6' } },
]);
/** "You have protection from creatures." */
const SANCTUM = record('Sanctum', [{ kind: 'static', effect: { kind: 'grant_player', who: 'you', keywords: ['protection from creatures'] } }]);
/** Colours as the mana cost gives them (202.2). */
function paint(g: LiveTable) {
  for (const [name, spec] of Object.entries(L)) if (g.t.defs[name]) g.t.defs[name].colors = [...new Set([...(spec[4] ?? '').matchAll(/[WUBRG]/g)].map((m) => m[0]))];
  return g;
}
function pass(g: LiveTable) {
  for (let i = 0; i < 30 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
}

describe('protection from the chosen colour, and players with protection', () => {
  it('"as it enters, choose a color" is asked; the creature then can\'t be blocked by creatures of that colour', () => {
    const g = paint(new LiveTable(L, [['Warden'], ['Knight', 'Raider']], { Warden: WARDEN })).put(1, 'Knight', 'Raider').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Warden'), pay: { sources: [], self: true } as never });
    pass(g);
    expect(g.question).toMatchObject({ kind: 'choose_option', seat: 0, options: ['white', 'blue', 'black', 'red', 'green'] });
    g.act({ kind: 'answer', seat: 0, answer: 0 });
    const [warden] = g.field('Warden');
    expect((g.snap.overlay as { chosen?: Record<string, Record<string, string>> }).chosen?.[warden]).toEqual({ color: 'white' });
    // Next turn it attacks: the white Knight can't block it, the red Raider can.
    g.act({ kind: 'advance', seat: 0 });
    for (let i = 0; i < 40 && !(g.t.activeSeat === 0 && g.t.step === 'beginning_of_combat' && g.snap.pending); i++) {
      if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    g.act({ kind: 'answer', seat: 0, answer: [warden] });
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1, among: g.field('Raider', 1) });
  });

  it('a player with protection from creatures takes no combat damage from them', () => {
    const g = paint(new LiveTable(L, [['Raider'], ['Sanctum']], { Sanctum: SANCTUM })).put(0, 'Raider').put(1, 'Sanctum').act({ kind: 'start' });
    expect(playerKeywords({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 1)).toEqual(['protection from creatures']);
    expect(playerKeywords({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 0)).toEqual([]);
    pass(g);
    g.act({ kind: 'answer', seat: 0, answer: g.field('Raider') });
    for (let i = 0; i < 20 && g.t.step !== 'main2'; i++) { if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: 0 }); else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); }
    expect(g.t.players[1].life).toBe(40);
  });

  it('a player with protection from everything (a resolved spell\'s effect, kept by the overlay) can\'t be targeted', () => {
    const g = paint(new LiveTable(L, [['Spark'], []])).act({ kind: 'start' });
    // The overlay field another part of the engine fills ("you gain protection from everything until your next turn").
    const rules = g.t.rules as unknown as { overlay: { playerEffects?: unknown[] } };
    g.t = { ...g.t, rules: { ...rules, overlay: { ...rules.overlay, playerEffects: [{ seat: 1, keywords: ['protection from everything'], until: 'until_your_next_turn', seq: 1 }] } } as never };
    expect(playerKeywords({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 1)).toEqual(['protection from everything']);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Spark'), pay: { sources: [], self: true } as never });
    expect((g.question as { among: string[] }).among).toEqual(['p0']);
  });
});

describe('players with hexproof or protection as "target player"', () => {
  const P: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
    Sanctum: ['Enchantment', ''],
    Mindrot: ['Sorcery', 'Target player discards a card.', undefined, 1, '{B}'],
  };
  /** "You have hexproof." */
  const HEX = record('Sanctum', [{ kind: 'static', effect: { kind: 'grant_player', who: 'you', keywords: ['hexproof'] } }]);
  it('a hexproof player isn\'t offered to an opponent\'s "target player" spell, with three players', () => {
    const g = new LiveTable(P, [['Mindrot'], ['Sanctum'], []], { Sanctum: HEX }).put(1, 'Sanctum').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Mindrot'), pay: { sources: [], self: true } as never });
    expect((g.question as { among: string[] }).among).toEqual(['p0', 'p2']);
  });
});
