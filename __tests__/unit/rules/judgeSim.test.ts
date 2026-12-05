/**
 * Judge simulation findings (docs/JUDGE_SIM_FINDINGS.md), one test each. Every finding test is
 * `it.skip`: it states what a judge would require and FAILS on the engine as it is. Unskip a test
 * when its fix lands. The first block runs: the table helper itself works.
 *
 * Reproduce the game they came from: npx tsx rules/scripts/judge-sim.ts --seed 2
 */
import { charsFor } from '@/rules/engine/characteristics';
import { canAct } from '@/rules/engine/autopass';
import type { RulesSnapshot } from '@/rules/engine/live';
import { JudgeTable, type Spec } from './judgeSimTable';

const CARDS: Record<string, Spec> = {
  // Made-up cards read from their short text (no printed card text is committed).
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
  Elf: ['Creature — Elf', '{G}', ['1', '1'], ''],
  Greaves: ['Artifact — Equipment', '{2}', null, 'Equipped creature has haste.\nEquip {0}'],
  Growth: ['Instant', '{G}', null, 'Target creature you control gets +3/+3 until end of turn.'],
  Hymn: ['Sorcery', '{G}', null, 'Draw cards equal to the power of target creature you control.'],
  Shield: ['Instant', '{U}', null, 'Counter target instant or sorcery spell.'],
  Charm: ['Instant', '{G}', null, 'Choose one —\n• Target creature gets +1/+1 until end of turn.\n• Draw a card.'],
  Bolt: ['Instant', '{R}', null, 'Bolt deals 3 damage to any target.'],
  Hush: ['Instant', '{U}', null, 'Counter target spell.'],
  Ward: ['Creature — Bear', '{2}{G}', ['3', '3'], 'Hexproof'],
  Murder: ['Instant', '{1}{B}{B}', null, 'Destroy target creature.'],
  Thopterist: ['Sorcery', '{G}', null, 'Create a 1/1 colorless Thopter artifact creature token with flying.'],
  Fangs: ['Instant', '{B}', null, 'Put a deathtouch counter on target creature.'],
  Hero: ['Legendary Creature — Human Soldier', '{1}{W}', ['2', '2'], ''],
  // Council records (rules/data/records.json), by name.
  Rancor: ['Enchantment — Aura', '{G}', null],
  'Skullbriar, the Walking Grave': ['Legendary Creature — Zombie Elemental', '{B}{G}', ['1', '1']],
  'Kaalia of the Vast': ['Legendary Creature — Human Cleric', '{1}{R}{W}{B}', ['2', '2']],
  'Aurelia, the Warleader': ['Legendary Creature — Angel', '{2}{R}{R}{W}{W}', ['3', '4']],
  'Winding Constrictor': ['Creature — Snake', '{B}{G}', ['2', '3']],
  "Witch's Clinic": ['Land', null],
  'Gix, Yawgmoth Praetor': ['Legendary Creature — Phyrexian Praetor', '{1}{B}{B}', ['3', '3']],
};

const snapOf = (t: { rules?: unknown }) => t.rules as unknown as RulesSnapshot;

describe('judge sim table (helper)', () => {
  it('a creature cast through the server path resolves onto the battlefield', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Bear'], battlefield: ['Forest', 'Forest'] }, {}]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Bear'), pay: { sources: g.find(0, 'Forest').map((iid) => ({ iid, index: 0 })) } });
    g.passAll();
    expect(g.find(0, 'Bear')).toHaveLength(1);
  });

  // Works: Kaalia's trigger (Gabo's deck) — asked, filtered to Angels/Demons/Dragons, tapped and attacking (508.4).
  it('Kaalia: the Angel put onto the battlefield is tapped, attacking, and deals its damage', () => {
    const cards = { ...CARDS, Seraph: ['Creature — Angel', '{3}{W}{W}', ['4', '4'], 'Flying'] as Spec };
    const g = new JudgeTable(cards, [{ battlefield: ['Kaalia of the Vast'], hand: ['Seraph', 'Bear'] }, {}]);
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    g.answer([g.field(0, 'Kaalia of the Vast')]);
    for (let i = 0; i < 6 && !g.question; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    expect(g.question).toMatchObject({ kind: 'may', seat: 0 });
    g.answer(true);
    expect(g.question).toMatchObject({ kind: 'choose_objects', among: [g.hand(0, 'Seraph')] }); // the Bear doesn't fit
    g.answer([g.hand(0, 'Seraph')]);
    const seraph = g.field(0, 'Seraph');
    expect(seraph).toBeDefined();
    expect(g.t.cards[seraph].tapped).toBe(true);
    for (let i = 0; i < 8 && g.t.step !== 'main2'; i++) { if (g.question) g.answer(0); else g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! }); }
    // Kaalia 2 + the Angel 4, nobody blocks.
    expect(g.t.players[1].life).toBe(34);
  });
});

describe('judge sim findings (skipped until fixed)', () => {
  // F01 · player blocked · the phone's own helpers on a live table.
  it.skip('F01: charsFor and canAct work on a seat view with hidden cards (useRulesEngine runs them on the redacted view)', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Bear'], battlefield: ['Forest'] }, { hand: ['Elf'] }]);
    const view = g.view(0); // Ana's hand is placeholders here
    const pv = { table: view, overlay: snapOf(view).overlay };
    expect(() => charsFor(pv, g.catalog.behaviourOf)(g.field(0, 'Forest'))).not.toThrow();
    expect(() => canAct(pv, g.catalog.behaviourOf, 0)).not.toThrow();
  });

  // F02 · player blocked · 702.6a: Equip is an activated ability.
  it.skip('F02: Equip can be activated (sorcery speed) and attaches to the chosen creature', () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Greaves', 'Bear', 'Forest'] }, {}]);
    const equip = g.abilityIndex('Greaves', (a) => a.kind === 'keyword' && a.name === 'equip');
    expect(g.refusal(0, { kind: 'activate', seat: 0, iid: g.field(0, 'Greaves'), index: equip })).toBeNull();
    expect(g.question).toMatchObject({ kind: 'choose_objects', among: [g.field(0, 'Bear')] });
    g.answer([g.field(0, 'Bear')]).passAll();
    expect(g.t.cards[g.field(0, 'Greaves')].attachedTo).toBe(g.field(0, 'Bear'));
  });

  // F03 · rules wrong · 303.4a / 601.2c: an Aura spell targets what it will enchant; 704.5m.
  it.skip('F03: casting an Aura asks for its target, and it enters attached to it', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Rancor'], battlefield: ['Bear', 'Forest'] }, {}]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Rancor') });
    expect(g.question).toMatchObject({ kind: 'choose_objects', among: expect.arrayContaining([g.field(0, 'Bear')]) });
    g.answer([g.field(0, 'Bear')]).passAll();
    expect(g.t.cards[g.field(0, 'Rancor')]?.attachedTo).toBe(g.field(0, 'Bear'));
  });

  it.skip('F03b: an Aura attached to nothing is put into its owner\'s graveyard (704.5m)', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Rancor'], battlefield: ['Forest'] }, {}]);
    g.manual(0, [{ type: 'move', seat: 0, iids: [g.hand(0, 'Rancor')], to: 'battlefield' }]);
    expect(g.find(0, 'Rancor', 'graveyard')).toHaveLength(1);
  });

  // F04 · illegal action allowed · 601.2c: a spell that requires a target can't be cast without a legal one.
  it.skip('F04: a spell whose only target is "creature you control" is refused when you control none', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Hymn'], battlefield: ['Forest'] }, { battlefield: ['Bear'] }]);
    expect(g.refusal(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Hymn') })).not.toBeNull();
  });

  it.skip('F04b: a counterspell for instants and sorceries can\'t be cast at a creature spell (no legal target)', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Bear'], battlefield: ['Forest', 'Forest'] }, { hand: ['Shield'], battlefield: ['Island'] }]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Bear'), pay: { sources: g.find(0, 'Forest').map((iid) => ({ iid, index: 0 })) } });
    g.act(0, { kind: 'pass', seat: 0 });
    expect(g.refusal(1, { kind: 'cast', seat: 1, iid: g.hand(1, 'Shield') })).not.toBeNull();
  });

  // F05 · missing prompt · 704.6d / 903.9a: the owner may put a commander from graveyard or exile into the command zone.
  it.skip('F05: a commander put into the graveyard: its owner is asked whether to move it to the command zone', () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Forest'] }, { commander: 'Skullbriar, the Walking Grave' }]);
    const sk = g.find(1, 'Skullbriar, the Walking Grave', 'command')[0];
    g.manual(1, [{ type: 'move', seat: 1, iids: [sk], to: 'battlefield' }]);
    g.manual(1, [{ type: 'move', seat: 1, iids: [sk], to: 'graveyard' }]); // destroyed (by hand here)
    expect(g.question).toMatchObject({ seat: 1 });
    expect(['may', 'choose_option', 'choose_objects']).toContain(g.question?.kind);
  });

  // F06 · rules wrong · 103.8c: in a multiplayer game no player skips the draw of their first turn.
  it.skip('F06: switching the engine on at turn 1 still gives the first player their draw step', () => {
    const g = new JudgeTable(CARDS, [{}, {}, {}], { turn: 1 });
    expect(g.t.players[0].zones.hand).toHaveLength(1);
  });

  // F07 · missing prompt · 603.5 / 117.3: an optional cost in a trigger's effect is asked of the player who pays it.
  it.skip('F07: Gix, Yawgmoth Praetor: "its controller may pay 1 life; if they do, draw" is asked, not left as a note', () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Gix, Yawgmoth Praetor'] }, {}]);
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    g.answer([g.field(0, 'Gix, Yawgmoth Praetor')]); // attack Ana: 3 combat damage, Gix triggers
    for (let i = 0; i < 6 && !g.question; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    expect(g.question).toMatchObject({ seat: 0 });
    expect(['may', 'pay']).toContain(g.question?.kind);
  });

  // F08 · rules wrong · 704.5j: the legend rule is a state-based action; its controller chooses which stays.
  it.skip('F08: two legendary permanents with the same name: the controller chooses one, the other goes to the graveyard', () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Hero', 'Forest'], library: ['Hero'] }, {}]);
    g.manual(0, [{ type: 'move', seat: 0, iids: [g.find(0, 'Hero', 'library')[0]], to: 'battlefield' }]);
    if (g.question) g.answer(g.question.kind === 'choose_objects' ? [g.question.among[0]] : 0);
    expect(g.find(0, 'Hero')).toHaveLength(1);
    expect(g.find(0, 'Hero', 'graveyard')).toHaveLength(1);
  });

  // F10 · hidden information · 601.2a: what a player is asked before a spell is cast stays private (the action may be cancelled).
  it.skip("F10: the question asked while casting from hand doesn't name the card to the other phones", () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Charm'], battlefield: ['Bear', 'Forest'] }, {}]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Charm') });
    expect(g.question).toMatchObject({ kind: 'choose_modes', seat: 0 }); // nothing is cast yet: the modes come first
    const other = snapOf(g.view(1));
    expect(JSON.stringify(other.pending ?? {})).not.toContain('Charm');
  });

  // F11 · player blocked · 115.4: "any target" means a creature, player, planeswalker or battle.
  it.skip('F11: "any target" offers the players as well as creatures', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Bolt'], battlefield: ['Mountain'] }, { battlefield: ['Bear'] }]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Bolt'), pay: { sources: [{ iid: g.field(0, 'Mountain'), index: 0 }] } });
    expect(g.question).toMatchObject({ kind: 'choose_objects' });
    expect((g.question as { among: string[] }).among).toEqual(expect.arrayContaining(['p1', g.field(1, 'Bear')]));
  });

  // F12 · player blocked · 115.1, 701.6a: a counterspell targets a spell on the stack.
  it.skip('F12: "counter target spell" offers the spell on the stack and counters it', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Bear'], battlefield: ['Forest', 'Forest'] }, { hand: ['Hush'], battlefield: ['Island'] }]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Bear'), pay: { sources: g.find(0, 'Forest').map((iid) => ({ iid, index: 0 })) } });
    g.act(0, { kind: 'pass', seat: 0 });
    g.act(1, { kind: 'cast', seat: 1, iid: g.hand(1, 'Hush'), pay: { sources: [{ iid: g.field(1, 'Island'), index: 0 }] } });
    const bear = g.snap.stack.items.find((i) => i.source.name === 'Bear')!;
    if (g.question) g.answer([bear.id]);
    expect(g.snap.stack.items.find((i) => i.source.name === 'Hush')?.targets.t0).toEqual([{ stackId: bear.id }]);
    g.passAll();
    expect(g.find(0, 'Bear')).toHaveLength(0);
    expect(g.find(0, 'Bear', 'graveyard')).toHaveLength(1);
  });

  // F13 · rules wrong · 702.11b: hexproof — not a legal target for spells or abilities an opponent controls.
  it.skip("F13: an opponent's removal can't target a creature with hexproof", () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Murder'], battlefield: ['Swamp', 'Swamp', 'Swamp'] }, { battlefield: ['Ward', 'Bear'] }]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Murder'), pay: { sources: g.find(0, 'Swamp').map((iid) => ({ iid, index: 0 })) } });
    expect(g.question).toMatchObject({ kind: 'choose_objects' });
    expect((g.question as { among: string[] }).among).not.toContain(g.field(1, 'Ward'));
  });

  // F14 · rules wrong · 111.4: a token created "with flying" has flying.
  it.skip('F14: a token created with flying has flying', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Thopterist'], battlefield: ['Forest'] }, {}]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Thopterist'), pay: { sources: [{ iid: g.field(0, 'Forest'), index: 0 }] } }).passAll();
    const token = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].isToken)!;
    expect(token).toBeDefined();
    expect(charsFor({ table: g.t, overlay: g.snap.overlay }, g.catalog.behaviourOf)(token)?.keywords).toContain('flying');
  });

  // F15 · rules wrong · 122.1b: a keyword counter gives its permanent that keyword.
  it.skip('F15: a deathtouch counter gives the creature deathtouch', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Fangs'], battlefield: ['Bear', 'Swamp'] }, {}]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Fangs'), pay: { sources: [{ iid: g.field(0, 'Swamp'), index: 0 }] } });
    if (g.question) g.answer([g.field(0, 'Bear')]);
    g.passAll();
    expect(g.t.cards[g.field(0, 'Bear')].counters.deathtouch).toBe(1);
    expect(charsFor({ table: g.t, overlay: g.snap.overlay }, g.catalog.behaviourOf)(g.field(0, 'Bear'))?.keywords).toContain('deathtouch');
  });

  // F16 · rules wrong · Winding Constrictor: one more counter, on artifacts and creatures you control only.
  it.skip("F16: Winding Constrictor adds exactly one extra counter to Skullbriar's combat-damage counter", () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Skullbriar, the Walking Grave', 'Winding Constrictor'] }, {}]);
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    g.answer([g.field(0, 'Skullbriar, the Walking Grave')]);
    for (let i = 0; i < 10 && g.t.step !== 'main2'; i++) { if (g.question) g.answer(g.question.kind === 'may' ? true : 0); else g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! }); }
    expect(g.t.cards[g.field(0, 'Skullbriar, the Walking Grave')].counters['+1/+1']).toBe(2);
  });

  // F17 · rules wrong · 800.4a: when a player leaves the game, all objects they own leave too.
  it.skip('F17: a player who lost: their permanents leave the game', () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Forest'] }, { battlefield: ['Bear', 'Forest'] }, {}]);
    g.manual(1, [{ type: 'life', seat: 1, delta: -40 }]);
    expect(g.t.players[1].lost).toBeTruthy();
    expect(g.t.players.flatMap((p) => p.zones.battlefield).filter((i) => g.t.cards[i].owner === 1)).toHaveLength(0);
  });

  // F18 · rules wrong · "target commander" (Witch's Clinic): only a commander is a legal target.
  it.skip("F18: Witch's Clinic's target offers only commanders", () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ["Witch's Clinic", 'Forest', 'Forest', 'Bear'], commander: 'Skullbriar, the Walking Grave' }, {}]);
    const sk = g.find(0, 'Skullbriar, the Walking Grave', 'command')[0];
    g.manual(0, [{ type: 'move', seat: 0, iids: [sk], to: 'battlefield' }]);
    const idx = g.abilityIndex("Witch's Clinic", (a) => a.kind === 'activated' && !(a as { isManaAbility?: boolean }).isManaAbility);
    g.act(0, { kind: 'activate', seat: 0, iid: g.field(0, "Witch's Clinic"), index: idx, pay: { sources: g.find(0, 'Forest').map((iid) => ({ iid, index: 0 })) } });
    expect((g.question as { among?: string[] } | undefined)?.among).toEqual([sk]);
  });
});
