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
import { predefinedTokenDef } from '@/rules/engine/tokens';
import { altCosts } from '@/rules/engine/altCosts';
import { withGrantedAbilities } from '@/rules/engine/statics';
import { declareBlockers } from '@/rules/engine/combat';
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

describe('judge sim findings', () => {
  // F01 · player blocked · the phone's own helpers on a live table.
  it('F01: charsFor and canAct work on a seat view with hidden cards (useRulesEngine runs them on the redacted view)', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Bear'], battlefield: ['Forest'] }, { hand: ['Elf'] }]);
    const view = g.view(0); // Ana's hand is placeholders here
    const pv = { table: view, overlay: snapOf(view).overlay };
    expect(() => charsFor(pv, g.catalog.behaviourOf)(g.field(0, 'Forest'))).not.toThrow();
    expect(() => canAct(pv, g.catalog.behaviourOf, 0)).not.toThrow();
  });

  // F02 · player blocked · 702.6a: Equip is an activated ability.
  it('F02: Equip can be activated (sorcery speed) and attaches to the chosen creature', () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Greaves', 'Bear', 'Forest'] }, {}]);
    // The catalog spells Equip out as an activated ability at the keyword's own index.
    const equip = g.abilityIndex('Greaves', (a) => (a.kind === 'keyword' && a.name === 'equip') || (a as { keyword?: string }).keyword === 'equip');
    expect(g.refusal(0, { kind: 'activate', seat: 0, iid: g.field(0, 'Greaves'), index: equip })).toBeNull();
    expect(g.question).toMatchObject({ kind: 'choose_objects', among: [g.field(0, 'Bear')] });
    g.answer([g.field(0, 'Bear')]).passAll();
    expect(g.t.cards[g.field(0, 'Greaves')].attachedTo).toBe(g.field(0, 'Bear'));
  });

  // F03 · rules wrong · 303.4a / 601.2c: an Aura spell targets what it will enchant; 704.5m.
  it('F03: casting an Aura asks for its target, and it enters attached to it', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Rancor'], battlefield: ['Bear', 'Forest'] }, {}]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Rancor') });
    expect(g.question).toMatchObject({ kind: 'choose_objects', among: expect.arrayContaining([g.field(0, 'Bear')]) });
    g.answer([g.field(0, 'Bear')]).passAll();
    expect(g.t.cards[g.field(0, 'Rancor')]?.attachedTo).toBe(g.field(0, 'Bear'));
  });

  it('F03b: an Aura attached to nothing is put into its owner\'s graveyard (704.5m)', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Rancor'], battlefield: ['Forest'] }, {}]);
    g.manual(0, [{ type: 'move', seat: 0, iids: [g.hand(0, 'Rancor')], to: 'battlefield' }]);
    expect(g.find(0, 'Rancor', 'graveyard')).toHaveLength(1);
  });

  // F04 · illegal action allowed · 601.2c: a spell that requires a target can't be cast without a legal one.
  it('F04: a spell whose only target is "creature you control" is refused when you control none', () => {
    // (Hymn's "draw cards equal to the power of target creature you control" isn't read yet: a target
    // inside an amount. Growth has the same "target creature you control" and is read.)
    const g = new JudgeTable(CARDS, [{ hand: ['Growth'], battlefield: ['Forest'] }, { battlefield: ['Bear'] }]);
    expect(g.refusal(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Growth') })).toMatch(/no legal target/);
  });

  it('F04b: a counterspell for instants and sorceries can\'t be cast at a creature spell (no legal target)', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Bear'], battlefield: ['Forest', 'Forest'] }, { hand: ['Shield'], battlefield: ['Island'] }]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Bear'), pay: { sources: g.find(0, 'Forest').map((iid) => ({ iid, index: 0 })) } });
    g.act(0, { kind: 'pass', seat: 0 });
    expect(g.refusal(1, { kind: 'cast', seat: 1, iid: g.hand(1, 'Shield') })).not.toBeNull();
  });

  // F05 · missing prompt · 704.6d / 903.9a: the owner may put a commander from graveyard or exile into the command zone.
  it('F05: a commander put into the graveyard: its owner is asked whether to move it to the command zone', () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Forest'] }, { commander: 'Skullbriar, the Walking Grave' }]);
    const sk = g.find(1, 'Skullbriar, the Walking Grave', 'command')[0];
    g.manual(1, [{ type: 'move', seat: 1, iids: [sk], to: 'battlefield' }]);
    g.manual(1, [{ type: 'move', seat: 1, iids: [sk], to: 'graveyard' }]); // destroyed (by hand here)
    expect(g.question).toMatchObject({ seat: 1 });
    expect(['may', 'choose_option', 'choose_objects']).toContain(g.question?.kind);
  });

  // F06 · rules wrong · 103.8c: in a multiplayer game no player skips the draw of their first turn.
  it('F06: switching the engine on at turn 1 still gives the first player their draw step', () => {
    const g = new JudgeTable(CARDS, [{}, {}, {}], { turn: 1 });
    expect(g.t.players[0].zones.hand).toHaveLength(1);
  });

  // F07 · missing prompt · 603.5 / 117.3: an optional cost in a trigger's effect is asked of the player who pays it.
  it('F07: Gix, Yawgmoth Praetor: "its controller may pay 1 life; if they do, draw" is asked, not left as a note', () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Gix, Yawgmoth Praetor'] }, {}]);
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    g.answer([g.field(0, 'Gix, Yawgmoth Praetor')]); // attack Ana: 3 combat damage, Gix triggers
    for (let i = 0; i < 6 && !g.question; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    expect(g.question).toMatchObject({ seat: 0 });
    expect(['may', 'pay']).toContain(g.question?.kind);
    const [life, hand] = [g.t.players[0].life, g.t.players[0].zones.hand.length];
    g.answer(true);
    expect([g.t.players[0].life, g.t.players[0].zones.hand.length]).toEqual([life - 1, hand + 1]);
  });

  // F08 · rules wrong · 704.5j: the legend rule is a state-based action; its controller chooses which stays.
  it('F08: two legendary permanents with the same name: the controller chooses one, the other goes to the graveyard', () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Hero', 'Forest'], library: ['Hero'] }, {}]);
    g.manual(0, [{ type: 'move', seat: 0, iids: [g.find(0, 'Hero', 'library')[0]], to: 'battlefield' }]);
    if (g.question) g.answer(g.question.kind === 'choose_objects' ? [g.question.among[0]] : 0);
    expect(g.find(0, 'Hero')).toHaveLength(1);
    expect(g.find(0, 'Hero', 'graveyard')).toHaveLength(1);
  });

  // F10 · ruled (601.2a): the card being cast is public as casting begins, so a cast-time question may
  // name it. What must stay hidden: the rest of the hand — the question's choices are on the asker's phone only.
  it('F10: a cast-time question names the card being cast, never another hidden card; its choices reach only the asker', () => {
    const cards = { ...CARDS, Grove: ['Land', null, null, "As this land enters, you may reveal a Forest or Swamp card from your hand. If you don't, this land enters tapped."] as Spec };
    const g = new JudgeTable(cards, [{ hand: ['Charm', 'Grove', 'Swamp', 'Murder'], battlefield: ['Bear', 'Forest'] }, {}]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Charm') });
    expect(g.question).toMatchObject({ kind: 'choose_modes', seat: 0 });
    const other = snapOf(g.view(1));
    expect(other.pending?.text).toMatch(/Charm/); // public as casting begins (601.2a)
    expect(other.private).toEqual({});
    expect(JSON.stringify(other)).not.toMatch(/Swamp|Murder|Grove/);
    g.act(0, { kind: 'cancel', seat: 0 });
    // A reveal land's prompt: before the reveal, nothing names the hand's cards to the others.
    g.act(0, { kind: 'play_land', seat: 0, iid: g.hand(0, 'Grove') });
    const ana = snapOf(g.view(1));
    // (The question's data says what Grove itself asks for, as its sentence does: "a Forest or Swamp card", its public words.)
    expect(JSON.stringify(ana, (k, v) => (k === 'subtypes' ? undefined : v))).not.toMatch(/"Swamp"|Murder/);
    expect(JSON.stringify(ana.pending ?? {})).not.toMatch(new RegExp(g.hand(0, 'Swamp')));
  });

  // F11 · player blocked · 115.4: "any target" means a creature, player, planeswalker or battle.
  it('F11: "any target" offers the players as well as creatures', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Bolt'], battlefield: ['Mountain'] }, { battlefield: ['Bear'] }]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Bolt'), pay: { sources: [{ iid: g.field(0, 'Mountain'), index: 0 }] } });
    expect(g.question).toMatchObject({ kind: 'choose_objects' });
    expect((g.question as { among: string[] }).among).toEqual(expect.arrayContaining(['p1', g.field(1, 'Bear')]));
  });

  // F12 · player blocked · 115.1, 701.6a: a counterspell targets a spell on the stack.
  it('F12: "counter target spell" offers the spell on the stack and counters it', () => {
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
  it("F13: an opponent's removal can't target a creature with hexproof", () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Murder'], battlefield: ['Swamp', 'Swamp', 'Swamp'] }, { battlefield: ['Ward', 'Bear'] }]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Murder'), pay: { sources: g.find(0, 'Swamp').map((iid) => ({ iid, index: 0 })) } });
    expect(g.question).toMatchObject({ kind: 'choose_objects' });
    expect((g.question as { among: string[] }).among).not.toContain(g.field(1, 'Ward'));
  });

  // F14 · rules wrong · 111.4: a token created "with flying" has flying.
  it('F14: a token created with flying has flying', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Thopterist'], battlefield: ['Forest'] }, {}]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Thopterist'), pay: { sources: [{ iid: g.field(0, 'Forest'), index: 0 }] } }).passAll();
    const token = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].isToken)!;
    expect(token).toBeDefined();
    expect(charsFor({ table: g.t, overlay: g.snap.overlay }, g.catalog.behaviourOf)(token)?.keywords).toContain('flying');
  });

  it("J16 (rest): Urabrask's Forge (council record): the Horror is X/1 (X = oil counters), with trample and haste, and is sacrificed at the end step", () => {
    const cards = { ...CARDS, "Urabrask's Forge": ['Artifact', '{2}{R}', null] as Spec };
    const g = new JudgeTable(cards, [{ battlefield: ["Urabrask's Forge"] }, {}]);
    g.manual(0, [{ type: 'counter', seat: 0, iid: g.field(0, "Urabrask's Forge"), kind: 'oil', delta: 2 }]);
    for (let i = 0; i < 10 && !g.t.players[0].zones.battlefield.some((x) => g.t.cards[x].isToken); i++) { if (g.question) g.answer(g.question.kind === 'choose_objects' ? [] : 0); else g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! }); }
    const horror = g.t.players[0].zones.battlefield.find((x) => g.t.cards[x].isToken)!;
    const ch = charsFor({ table: g.t, overlay: g.snap.overlay }, g.catalog.behaviourOf)(horror);
    expect([ch?.power, ch?.toughness]).toEqual([3, 1]);
    expect(ch?.keywords).toEqual(expect.arrayContaining(['trample', 'haste']));
    for (let i = 0; i < 40 && g.t.turn === 2; i++) { if (g.question) g.answer(g.question.kind === 'choose_objects' ? [] : 0); else g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! }); }
    expect(g.t.players[0].zones.battlefield).not.toContain(horror);
  });

  it('J48: a resolution that only pumps says so on every phone; a shock land asks "pay 2 life"; a put-in reads "Put … onto the battlefield"', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Growth'], battlefield: ['Bear', 'Forest'] }, {}]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Growth'), pay: { sources: [{ iid: g.field(0, 'Forest'), index: 0 }] } });
    if (g.question) g.answer([g.field(0, 'Bear')]);
    g.passAll();
    expect((g.view(1).rules as unknown as RulesSnapshot).notes.join(' | ')).toMatch(/Growth: Bear gets \+3\/\+3 until end of turn/);
    const cards = { ...CARDS, Foundry: ['Land — Mountain Plains', null, null, "({T}: Add {R} or {W}.)\nAs this land enters, you may pay 2 life. If you don't, it enters tapped."] as Spec };
    const s = new JudgeTable(cards, [{ hand: ['Foundry'] }, {}]);
    s.act(0, { kind: 'play_land', seat: 0, iid: s.hand(0, 'Foundry') });
    expect(s.question?.text).toMatch(/pay 2 life/);
  });
  it('J49: Kaalia (council record) asks in words what it does, then which card to put in', () => {
    const cards = { ...CARDS, Seraph: ['Creature — Angel', '{3}{W}{W}', ['4', '4'], 'Flying'] as Spec };
    const g = new JudgeTable(cards, [{ battlefield: ['Kaalia of the Vast'], hand: ['Seraph'] }, {}]);
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    g.answer([g.field(0, 'Kaalia of the Vast')]);
    for (let i = 0; i < 6 && !g.question; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    expect(g.question?.text).toMatch(/put an Angel, Demon or Dragon creature card from your hand onto the battlefield tapped and attacking\?/);
    g.answer(true);
    expect(g.question?.text).toMatch(/Angel, Demon or Dragon/);
    const from = g.engine.log.length;
    g.answer([g.hand(0, 'Seraph')]);
    expect(g.engine.log.slice(from).map((e) => e.text['1']).join(' | ')).toMatch(/Put Seraph onto the battlefield/);
  });
  it('J50: a dropped menace block is said on the blocking player\'s phone', () => {
    const cards = { ...CARDS, Brute: ['Creature — Ogre', '{2}{R}', ['3', '3'], 'Menace'] as Spec };
    const g = new JudgeTable(cards, [{ battlefield: ['Brute'] }, { battlefield: ['Bear'] }]);
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    g.answer([g.field(0, 'Brute')]);
    for (let k = 0; k < 4 && g.question?.seat === 1; k++) g.answer(g.question.kind === 'choose_objects' ? [g.field(1, 'Bear')] : 0);
    const ana = g.view(1).rules as unknown as RulesSnapshot;
    expect([...(ana.recent ?? []), ...ana.notes].join(' | ')).toMatch(/that block was dropped/);
    expect([...(ana.recent ?? []), ...ana.notes].join(' | ')).toMatch(/Changed by the engine: Bear doesn't block Brute/);
  });

  // F15 · rules wrong · 122.1b: a keyword counter gives its permanent that keyword.
  it('F15: a deathtouch counter gives the creature deathtouch', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Fangs'], battlefield: ['Bear', 'Swamp'] }, {}]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Fangs'), pay: { sources: [{ iid: g.field(0, 'Swamp'), index: 0 }] } });
    if (g.question) g.answer([g.field(0, 'Bear')]);
    g.passAll();
    expect(g.t.cards[g.field(0, 'Bear')].counters.deathtouch).toBe(1);
    expect(charsFor({ table: g.t, overlay: g.snap.overlay }, g.catalog.behaviourOf)(g.field(0, 'Bear'))?.keywords).toContain('deathtouch');
  });

  // F16 · rules wrong · Winding Constrictor: one more counter, on artifacts and creatures you control only.
  it("F16: Winding Constrictor adds exactly one extra counter to Skullbriar's combat-damage counter", () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Skullbriar, the Walking Grave', 'Winding Constrictor'] }, {}]);
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    g.answer([g.field(0, 'Skullbriar, the Walking Grave')]);
    for (let i = 0; i < 10 && g.t.step !== 'main2'; i++) { if (g.question) g.answer(g.question.kind === 'may' ? true : 0); else g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! }); }
    expect(g.t.cards[g.field(0, 'Skullbriar, the Walking Grave')].counters['+1/+1']).toBe(2);
  });

  // F17 · rules wrong · 800.4a: when a player leaves the game, all objects they own leave too.
  it('F17: a player who lost: their permanents leave the game', () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ['Forest'] }, { battlefield: ['Bear', 'Forest'] }, {}]);
    g.manual(1, [{ type: 'life', seat: 1, delta: -40 }]);
    expect(g.t.players[1].lost).toBeTruthy();
    expect(g.t.players.flatMap((p) => p.zones.battlefield).filter((i) => g.t.cards[i].owner === 1)).toHaveLength(0);
  });

  // F18 · rules wrong · "target commander" (Witch's Clinic): only a commander is a legal target.
  it("F18: Witch's Clinic's target offers only commanders", () => {
    const g = new JudgeTable(CARDS, [{ battlefield: ["Witch's Clinic", 'Forest', 'Forest', 'Bear'], commander: 'Skullbriar, the Walking Grave' }, {}]);
    const sk = g.find(0, 'Skullbriar, the Walking Grave', 'command')[0];
    g.manual(0, [{ type: 'move', seat: 0, iids: [sk], to: 'battlefield' }]);
    const idx = g.abilityIndex("Witch's Clinic", (a) => a.kind === 'activated' && !(a as { isManaAbility?: boolean }).isManaAbility);
    g.act(0, { kind: 'activate', seat: 0, iid: g.field(0, "Witch's Clinic"), index: idx, pay: { sources: g.find(0, 'Forest').map((iid) => ({ iid, index: 0 })) } });
    expect((g.question as { among?: string[] } | undefined)?.among).toEqual([sk]);
  });

  // Confirmed by both judges, reproduced by a probe (rules/scripts/judge-sim/probes/, needs the local Scryfall file): tests to write with the fix.
  it("S0-1: Deflecting Swat (council record) targets Ana's Murder and changes its target to her own Elf (115.7)", () => {
    const cards = { ...CARDS, 'Deflecting Swat': ['Instant', '{2}{R}', null] as Spec };
    const g = new JudgeTable(cards, [{ hand: ['Deflecting Swat'], battlefield: ['Bear', 'Mountain', 'Mountain', 'Mountain'] }, { hand: ['Murder'], battlefield: ['Elf', 'Swamp', 'Swamp', 'Swamp'] }]);
    for (let i = 0; i < 3 && g.snap.stack.priority !== 1; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    g.act(1, { kind: 'cast', seat: 1, iid: g.hand(1, 'Murder'), pay: { sources: g.find(1, 'Swamp').map((iid) => ({ iid, index: 0 })) } });
    g.answer([g.field(0, 'Bear')]);
    const murder = g.snap.stack.items.find((x) => x.source.name === 'Murder')!;
    g.act(1, { kind: 'pass', seat: 1 });
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Deflecting Swat'), pay: { sources: g.find(0, 'Mountain').map((iid) => ({ iid, index: 0 })) } });
    g.answer([murder.id]);
    for (let i = 0; i < 4 && !g.question; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    if (g.question?.kind === 'may') g.answer(true);
    expect((g.question as { among: string[] }).among).toContain(g.field(1, 'Elf'));
    g.answer([g.field(1, 'Elf')]);
    g.passAll();
    expect([g.field(0, 'Bear') !== undefined, g.field(1, 'Elf')]).toEqual([true, undefined]);
  });
  it("S0-2: an alternative cost (Deflecting Swat, council record): free while you control a commander, not otherwise (118.9)", () => {
    const cards = { ...CARDS, 'Deflecting Swat': ['Instant', '{2}{R}', null] as Spec };
    const without = new JudgeTable(cards, [{ hand: ['Deflecting Swat'] }, {}]);
    expect(altCosts({ table: without.t, overlay: without.snap.overlay }, without.catalog.behaviourOf, 0, without.hand(0, 'Deflecting Swat'))).toEqual([]);
    const g = new JudgeTable(cards, [{ hand: ['Deflecting Swat', 'Bolt'], battlefield: ['Mountain'], commander: 'Skullbriar, the Walking Grave' }, {}]);
    g.manual(0, [{ type: 'move', seat: 0, iids: [g.find(0, 'Skullbriar, the Walking Grave', 'command')[0]], to: 'battlefield' }]);
    const alts = altCosts({ table: g.t, overlay: g.snap.overlay }, g.catalog.behaviourOf, 0, g.hand(0, 'Deflecting Swat'));
    expect(alts.map((a) => [a.alt, a.mana])).toEqual([['other', '{0}']]);
  });
  it('S0-3: overload (Damn, council record): no target, it destroys each creature, and costs the overload cost (702.96)', () => {
    const cards = { ...CARDS, Damn: ['Sorcery', '{B}{B}', null] as Spec };
    const g = new JudgeTable(cards, [{ hand: ['Damn'], battlefield: ['Bear', 'Plains', 'Plains', 'Swamp', 'Swamp'] }, { battlefield: ['Elf', 'Bear'] }]);
    const lands = [...g.find(0, 'Plains'), ...g.find(0, 'Swamp')];
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Damn'), info: { alt: 'overload' }, pay: { sources: lands.map((iid) => ({ iid, index: 0 })) } });
    expect(g.question).toBeUndefined(); // no target asked
    g.passAll();
    expect([g.find(0, 'Bear'), g.find(1, 'Elf'), g.find(1, 'Bear')].map((x) => x.length)).toEqual([0, 0, 0]);
    expect(g.snap.notes.join(' ')).not.toMatch(/doesn't cover/);
  });
  it('S2-6: dash (Ragavan, council record): it has haste, and returns to its owner\'s hand at the next end step (702.109)', () => {
    const cards = { ...CARDS, 'Ragavan, Nimble Pilferer': ['Legendary Creature — Monkey Pirate', '{R}', ['2', '1']] as Spec };
    const g = new JudgeTable(cards, [{ hand: ['Ragavan, Nimble Pilferer'], battlefield: ['Mountain', 'Mountain'] }, {}]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Ragavan, Nimble Pilferer'), info: { alt: 'dash' }, pay: { sources: g.find(0, 'Mountain').map((iid) => ({ iid, index: 0 })) } }).passAll();
    const rag = g.field(0, 'Ragavan, Nimble Pilferer');
    expect(charsFor({ table: g.t, overlay: g.snap.overlay }, g.catalog.behaviourOf)(rag)?.keywords).toContain('haste');
    for (let i = 0; i < 40 && g.t.turn === 2; i++) { if (g.question) g.answer(g.question.kind === 'choose_objects' ? [] : 0); else g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! }); }
    expect(g.find(0, 'Ragavan, Nimble Pilferer', 'hand')).toHaveLength(1);
  });
  it("S0-4 / S1-11: a modal spell's answer with fewer than the minimum valid modes is refused (700.2a)", () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Charm'], battlefield: ['Bear', 'Forest'] }, {}]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Charm'), pay: { sources: [{ iid: g.field(0, 'Forest'), index: 0 }] } });
    expect(g.question).toMatchObject({ kind: 'choose_modes' });
    expect(g.refusal(0, { kind: 'answer', seat: 0, answer: ['7'] })).toMatch(/700\.2a/);
    expect(g.refusal(0, { kind: 'answer', seat: 0, answer: [] })).toMatch(/700\.2a/);
    expect(g.refusal(0, { kind: 'answer', seat: 0, answer: ['1'] })).toBeNull();
  });
  it('S1-3: Kodama of the West Tree (council record): a modified creature (a counter on it) has trample; an unmodified one doesn\'t (700.9)', () => {
    const cards = { ...CARDS, 'Kodama of the West Tree': ['Legendary Creature — Spirit', '{2}{G}', ['3', '3']] as Spec };
    const g = new JudgeTable(cards, [{ battlefield: ['Kodama of the West Tree', 'Bear', 'Elf'] }, {}]);
    g.manual(0, [{ type: 'counter', seat: 0, iid: g.field(0, 'Bear'), kind: '+1/+1', delta: 1 }]);
    const chars = charsFor({ table: g.t, overlay: g.snap.overlay }, g.catalog.behaviourOf);
    expect([chars(g.field(0, 'Bear'))?.keywords.includes('trample'), chars(g.field(0, 'Elf'))?.keywords.includes('trample')]).toEqual([true, false]);
  });
  it('S1-4: a "Veil" (counter on target creature you control; it gains hexproof): the hexproof goes on the creature, so Murder fizzles', () => {
    const cards = { ...CARDS, Veil: ['Instant', '{G}', null, 'Put a +1/+1 counter on target creature you control. It gains hexproof until end of turn.'] as Spec };
    const g = new JudgeTable(cards, [{ hand: ['Murder'], battlefield: ['Swamp', 'Swamp', 'Swamp'] }, { hand: ['Veil'], battlefield: ['Bear', 'Forest'] }]);
    const bear = g.field(1, 'Bear');
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Murder'), pay: { sources: g.find(0, 'Swamp').map((iid) => ({ iid, index: 0 })) } });
    g.answer([bear]);
    g.act(0, { kind: 'pass', seat: 0 });
    g.act(1, { kind: 'cast', seat: 1, iid: g.hand(1, 'Veil'), pay: { sources: [{ iid: g.field(1, 'Forest'), index: 0 }] } });
    if (g.question) g.answer([bear]);
    g.passAll();
    expect(g.field(1, 'Bear')).toBe(bear);
    expect(g.t.cards[bear].counters['+1/+1']).toBe(1);
  });
  it("S1-5: a Bog (exile target player's graveyard): it targets a player and exiles that graveyard, not itself", () => {
    const cards = { ...CARDS, Bog: ['Land', null, null, "This land enters tapped.\nWhen this land enters, exile target player's graveyard.\n{T}: Add {B}."] as Spec };
    const g = new JudgeTable(cards, [{ hand: ['Bog'] }, { graveyard: ['Bear', 'Elf'] }]);
    g.act(0, { kind: 'play_land', seat: 0, iid: g.hand(0, 'Bog') });
    if (g.question) g.answer(['p1']);
    g.passAll();
    expect(g.t.players[1].zones.graveyard).toEqual([]);
    expect(g.t.players[1].zones.exile).toHaveLength(2);
    expect(g.field(0, 'Bog')).toBeDefined();
  });
  it('S1-6 / S2-10: a reveal land: only fitting cards are offered, the land enters untapped, everyone sees the card (701.20, 614.12)', () => {
    const cards = { ...CARDS, Grove: ['Land', null, null, "As this land enters, you may reveal a Forest or Swamp card from your hand. If you don't, this land enters tapped.\n{T}: Add {B} or {G}."] as Spec };
    const g = new JudgeTable(cards, [{ hand: ['Grove', 'Swamp', 'Island'] }, {}]);
    g.act(0, { kind: 'play_land', seat: 0, iid: g.hand(0, 'Grove') });
    expect((g.question as { among: string[] }).among).toEqual([g.hand(0, 'Swamp')]);
    g.answer([g.hand(0, 'Swamp')]);
    expect(g.t.cards[g.field(0, 'Grove')].tapped).toBe(false);
    expect(g.view(1).cards[g.hand(0, 'Swamp')]).toBeDefined();
  });
  it("S1-7: Life's Legacy (council record): the sacrifice is asked as it's cast, it draws that creature's power; without a creature it can't be cast (601.2b)", () => {
    const cards = { ...CARDS, "Life's Legacy": ['Sorcery', '{1}{G}', null] as Spec, Wurm: ['Creature — Wurm', '{4}{G}{G}', ['6', '4'], ''] as Spec };
    const none = new JudgeTable(cards, [{ hand: ["Life's Legacy"], battlefield: ['Forest', 'Forest'] }, {}]);
    expect(none.refusal(0, { kind: 'cast', seat: 0, iid: none.hand(0, "Life's Legacy"), pay: { sources: none.find(0, 'Forest').map((iid) => ({ iid, index: 0 })) } })).toMatch(/sacrifice/);
    const g = new JudgeTable(cards, [{ hand: ["Life's Legacy"], battlefield: ['Forest', 'Forest', 'Wurm', 'Bear'] }, {}]);
    const before = g.t.players[0].zones.hand.length;
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, "Life's Legacy"), pay: { sources: g.find(0, 'Forest').map((iid) => ({ iid, index: 0 })) } });
    expect((g.question as { among: string[] }).among.sort()).toEqual([g.field(0, 'Bear'), g.field(0, 'Wurm')].sort());
    g.answer([g.field(0, 'Wurm')]).passAll();
    expect(g.t.players[0].zones.hand.length - before).toBe(-1 + 6);
  });
  it('S1-9 / S3-7: "another" excludes the source: a target ("another target creature") and a sacrifice ("sacrifice another creature")', () => {
    const cards = { ...CARDS,
      Pumper: ['Creature — Beast', '{G}', ['4', '4'], '{2}{G}: Another target creature gets +2/+0 until end of turn.'] as Spec,
      Eater: ['Creature — Elf', '{G}', ['1', '1'], 'When this creature enters, you may sacrifice another creature. If you do, you gain 3 life.'] as Spec };
    const g = new JudgeTable(cards, [{ hand: ['Eater'], battlefield: ['Pumper', 'Bear', 'Forest', 'Forest', 'Forest', 'Forest'] }, {}]);
    const forests = g.find(0, 'Forest');
    g.act(0, { kind: 'activate', seat: 0, iid: g.field(0, 'Pumper'), index: 0, pay: { sources: forests.slice(0, 3).map((iid) => ({ iid, index: 0 })) } });
    expect((g.question as { among: string[] }).among).toEqual([g.field(0, 'Bear')]);
    g.answer([g.field(0, 'Bear')]).passAll();
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Eater'), pay: { sources: [{ iid: forests[3], index: 0 }] } });
    for (let i = 0; i < 6 && !g.question; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    if (g.question?.kind === 'may') g.answer(true);
    if (g.question?.kind === 'choose_objects') expect((g.question as { among: string[] }).among).not.toContain(g.field(0, 'Eater'));
  });
  it('S1-10: Duskfang Mentor (council record): only creatures with lifelink get the +1/+1 counter (a lifelink counter counts)', () => {
    const cards = { ...CARDS, 'Duskfang Mentor': ['Creature — Vampire Warrior', '{1}{B}', ['2', '1']] as Spec, Gift: ['Instant', '{B}', null, 'Put a lifelink counter on target creature.'] as Spec };
    const g = new JudgeTable(cards, [{ hand: ['Gift'], battlefield: ['Duskfang Mentor', 'Bear', 'Elf', 'Swamp', 'Swamp', 'Swamp'] }, {}]);
    const [s1, s2, s3] = g.find(0, 'Swamp');
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Gift'), pay: { sources: [{ iid: s1, index: 0 }] } });
    g.answer([g.field(0, 'Bear')]).passAll();
    const idx = g.abilityIndex('Duskfang Mentor', (a) => a.kind === 'activated');
    g.act(0, { kind: 'activate', seat: 0, iid: g.field(0, 'Duskfang Mentor'), index: idx, pay: { sources: [{ iid: s2, index: 0 }, { iid: s3, index: 0 }] } }).passAll();
    expect([g.t.cards[g.field(0, 'Bear')].counters['+1/+1'], g.t.cards[g.field(0, 'Elf')].counters['+1/+1'] ?? 0]).toEqual([1, 0]);
  });
  it('S1-12: strive (a Solidarity-style spell): any number of targets, {1}{G} more for each beyond the first, +1/+1 counters doubled on each', () => {
    const cards = { ...CARDS, Unity: ['Instant', '{1}{G}', null, 'Strive — This spell costs {1}{G} more to cast for each target beyond the first.\nChoose any number of target creatures. Double the number of +1/+1 counters on each of them.'] as Spec };
    const g = new JudgeTable(cards, [{ hand: ['Unity'], battlefield: ['Bear', 'Elf', 'Forest', 'Forest', 'Forest', 'Forest'] }, {}]);
    g.manual(0, [{ type: 'counter', seat: 0, iid: g.field(0, 'Bear'), kind: '+1/+1', delta: 2 }, { type: 'counter', seat: 0, iid: g.field(0, 'Elf'), kind: '+1/+1', delta: 1 }]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Unity'), pay: { sources: g.find(0, 'Forest').map((iid) => ({ iid, index: 0 })) } });
    g.answer([g.field(0, 'Bear'), g.field(0, 'Elf')]);
    expect(g.snap.notes.join(' ')).toMatch(/strive/);
    expect(g.snap.notes.join(' ')).not.toMatch(/doesn't cover/); // 4 Forests: {1}{G} + {1}{G}
    g.passAll();
    expect([g.t.cards[g.field(0, 'Bear')].counters['+1/+1'], g.t.cards[g.field(0, 'Elf')].counters['+1/+1']]).toEqual([4, 2]);
  });
  it("S2-3: Satoru, the Infiltrator (council record): a creature cast with mana doesn't draw; one put onto the battlefield does (603.4)", () => {
    const cards = { ...CARDS, 'Satoru, the Infiltrator': ['Legendary Creature — Human Ninja', '{U}{B}', ['2', '3']] as Spec };
    const g = new JudgeTable(cards, [{ hand: ['Bear', 'Elf'], battlefield: ['Satoru, the Infiltrator', 'Forest', 'Forest'] }, {}]);
    const before = g.t.players[0].zones.hand.length;
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Bear'), pay: { sources: g.find(0, 'Forest').map((iid) => ({ iid, index: 0 })) } }).passAll();
    expect(g.t.players[0].zones.hand.length).toBe(before - 1);
    g.manual(0, [{ type: 'move', seat: 0, iids: [g.hand(0, 'Elf')], to: 'battlefield' }]);
    g.passAll();
    expect(g.t.players[0].zones.hand.length).toBe(before - 1); // the Elf left the hand, one card drawn
  });
  it('S2-4: Changeling Outcast is a Ninja for Ingenious Infiltrator (council records): two Ninjas connect, two cards (702.73a)', () => {
    const cards = { ...CARDS, 'Ingenious Infiltrator': ['Creature — Vampire Ninja', '{2}{U}{B}', ['2', '3']] as Spec, 'Changeling Outcast': ['Creature — Shapeshifter', '{B}', ['1', '1']] as Spec };
    const g = new JudgeTable(cards, [{ battlefield: ['Ingenious Infiltrator', 'Changeling Outcast'] }, {}]);
    const before = g.t.players[0].zones.hand.length;
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    g.answer([g.field(0, 'Ingenious Infiltrator'), g.field(0, 'Changeling Outcast')]);
    for (let i = 0; i < 14 && g.t.step !== 'main2'; i++) { if (g.question) g.answer(g.question.kind === 'choose_objects' ? [] : 0); else g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! }); }
    expect(g.t.players[0].zones.hand.length - before).toBe(2);
  });
  it('S2-5: ninjutsu (Ingenious Infiltrator, council record) after no blocks: the attacker goes back to hand, the Ninja attacks and connects (702.49a)', () => {
    const cards = { ...CARDS, 'Ingenious Infiltrator': ['Creature — Vampire Ninja', '{2}{U}{B}', ['2', '3']] as Spec, 'Changeling Outcast': ['Creature — Shapeshifter', '{B}', ['1', '1']] as Spec };
    const g = new JudgeTable(cards, [{ battlefield: ['Changeling Outcast', 'Island', 'Swamp'], hand: ['Ingenious Infiltrator'] }, { battlefield: ['Bear'] }]);
    const outcast = g.field(0, 'Changeling Outcast');
    const ninja = g.hand(0, 'Ingenious Infiltrator');
    const idx = g.abilityIndex('Ingenious Infiltrator', (a) => (a as { keyword?: string }).keyword === 'ninjutsu');
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    g.answer([outcast]);
    expect(g.refusal(0, { kind: 'activate', seat: 0, iid: ninja, index: idx })).toMatch(/after blockers/);
    for (let i = 0; i < 6 && g.t.step !== 'declare_blockers'; i++) { if (g.question) g.answer([]); else g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! }); }
    expect(g.snap.stack.priority).toBe(0); // Gabo can act (ninjutsu in hand): a stop
    g.act(0, { kind: 'activate', seat: 0, iid: ninja, index: idx, pay: { sources: [{ iid: g.field(0, 'Island'), index: 0 }, { iid: g.field(0, 'Swamp'), index: 0 }] } });
    expect(g.find(0, 'Changeling Outcast', 'hand')).toHaveLength(1); // a new object in hand (400.7), returned as a cost
    // The ability uses the stack: both players pass, then the Ninja enters.
    g.act(0, { kind: 'pass', seat: 0 }).act(1, { kind: 'pass', seat: 1 });
    expect(g.t.cards[g.field(0, 'Ingenious Infiltrator')].tapped).toBe(true);
    for (let i = 0; i < 10 && g.t.step !== 'main2'; i++) { if (g.question) g.answer(g.question.kind === 'choose_objects' ? [] : 0); else g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! }); }
    expect(g.t.players[1].life).toBe(38);
  });
  it('S2-5 / S3-5: a player holding a Fog gets priority after attackers are declared (508.2)', () => {
    const cards = { ...CARDS, Fog: ['Instant', '{G}', null, 'Prevent all combat damage that would be dealt this turn.'] as Spec };
    const g = new JudgeTable(cards, [{ battlefield: ['Bear'] }, { hand: ['Fog'], battlefield: ['Forest'] }]);
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    g.answer([g.field(0, 'Bear')]);
    expect(g.t.step).toBe('declare_attackers');
    expect(g.snap.stack.priority).toBe(1);
  });
  it('S2-8 / H-F14: Aurelia (council record) attacking for the first time: an additional combat phase follows; the second attack has no extra one (500.8)', () => {
    const cards = { ...CARDS, 'Aurelia, the Warleader': ['Legendary Creature — Angel', '{2}{R}{R}{W}{W}', ['3', '4']] as Spec };
    const g = new JudgeTable(cards, [{ battlefield: ['Aurelia, the Warleader'] }, {}]);
    let attacks = 0;
    for (let i = 0; i < 60 && g.t.step !== 'main2'; i++) {
      if (g.question?.kind === 'choose_objects' && g.question.seat === 0 && /attack/.test(g.question.text)) { attacks++; g.answer([g.field(0, 'Aurelia, the Warleader')]); continue; }
      if (g.question) { g.answer(g.question.kind === 'choose_objects' ? [] : 0); continue; }
      g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    }
    expect(attacks).toBe(2);
    expect(g.t.players[1].life).toBe(34);
  });
  it('an extra turn: the same player takes the next turn (500.7)', () => {
    const cards = { ...CARDS, Again: ['Sorcery', '{U}', null, 'Take an extra turn after this one.'] as Spec };
    const g = new JudgeTable(cards, [{ hand: ['Again'], battlefield: ['Island'] }, {}]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Again'), pay: { sources: [{ iid: g.field(0, 'Island'), index: 0 }] } }).passAll();
    for (let i = 0; i < 40 && g.t.turn === 2; i++) { if (g.question) g.answer(g.question.kind === 'choose_objects' ? [] : 0); else g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! }); }
    expect([g.t.turn, g.t.activeSeat]).toEqual([3, 0]);
    for (let i = 0; i < 60 && g.t.turn === 3; i++) { if (g.question) g.answer(g.question.kind === 'choose_objects' ? [] : 0); else g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! }); }
    expect([g.t.turn, g.t.activeSeat]).toEqual([4, 1]);
  });
  it("S2-9: Untimely Malfunction (council record), mode 3: up to two target creatures can't block this turn", () => {
    const cards = { ...CARDS, 'Untimely Malfunction': ['Instant', '{1}{R}', null] as Spec };
    const g = new JudgeTable(cards, [{ hand: ['Untimely Malfunction'], battlefield: ['Bear', 'Mountain', 'Mountain'] }, { battlefield: ['Elf', 'Bear'] }]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Untimely Malfunction'), pay: { sources: g.find(0, 'Mountain').map((iid) => ({ iid, index: 0 })) } });
    g.answer(['2']);
    g.answer([g.field(1, 'Elf'), g.field(1, 'Bear')]);
    g.passAll();
    const combat = { attackingSeat: 0, attackers: [{ iid: g.field(0, 'Bear'), defender: 1, blocked: false, blockedBy: [] }], blockers: {}, damageSteps: 0, struckFirst: [] };
    const view = { table: g.t, overlay: { ...g.snap.overlay, combat } };
    for (const b of [g.field(1, 'Elf'), g.field(1, 'Bear')]) expect(declareBlockers(view, g.catalog.behaviourOf, [{ blocker: b, attacker: g.field(0, 'Bear') }]).problems.join(' ')).toMatch(/can't block/);
  });
  it("S2-11: with Goldspan Dragon (council record), a Treasure has the granted '{T}, sacrifice: two mana' ability, and it makes two (613.1f)", () => {
    const cards = { ...CARDS, 'Goldspan Dragon': ['Creature — Dragon', '{3}{R}{R}', ['4', '4']] as Spec };
    const g = new JudgeTable(cards, [{ battlefield: ['Goldspan Dragon'] }, {}]);
    g.manual(0, [{ type: 'token_create', seat: 0, def: predefinedTokenDef('Treasure')!, count: 1 }]);
    const t = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].isToken)!;
    const b = withGrantedAbilities({ table: g.t, overlay: g.snap.overlay }, g.catalog.behaviourOf, t, g.catalog.behaviourOf(g.t.cards[t].defId))!;
    const idx = b.faces[0].abilities.length - 1;
    g.act(0, { kind: 'activate', seat: 0, iid: t, index: idx });
    if (g.question) g.answer(0);
    expect(Object.values(g.snap.pool?.['0'] ?? {}).reduce((n, v) => n + (v ?? 0), 0)).toBe(2);
  });
  // (The probe's Serra Angel has mana value 5, past Fatal Push's 4 even with revolt; with a 4-drop it works.)
  it('S2-12: revolt counts a Treasure token sacrificed for mana: Fatal Push (council record) destroys a mana value 4 creature', () => {
    const cards = { ...CARDS, 'Fatal Push': ['Instant', '{B}', null] as Spec, Angel: ['Creature — Angel', '{2}{W}{W}', ['4', '4'], 'Flying'] as Spec };
    const g = new JudgeTable(cards, [{ hand: ['Fatal Push'], battlefield: ['Swamp'] }, { battlefield: ['Angel'] }]);
    g.manual(0, [{ type: 'token_create', seat: 0, def: predefinedTokenDef('Treasure')!, count: 1 }]);
    const treasure = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].isToken)!;
    g.act(0, { kind: 'activate', seat: 0, iid: treasure, index: 0, color: 'G' });
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Fatal Push'), pay: { sources: [{ iid: g.field(0, 'Swamp'), index: 0 }] } });
    g.answer([g.field(1, 'Angel')]).passAll();
    expect(g.field(1, 'Angel')).toBeUndefined();
  });
  it("S2-14: Dauthi Voidwalker (council record): an opponent's dying creature is exiled with a void counter (614.1a)", () => {
    const cards = { ...CARDS, 'Dauthi Voidwalker': ['Creature — Dauthi Minion', '{B}{B}', ['3', '2']] as Spec };
    const g = new JudgeTable(cards, [{ hand: ['Murder'], battlefield: ['Dauthi Voidwalker', 'Swamp', 'Swamp', 'Swamp'] }, { battlefield: ['Bear'] }]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Murder'), pay: { sources: g.find(0, 'Swamp').map((iid) => ({ iid, index: 0 })) } });
    g.answer([g.field(1, 'Bear')]).passAll();
    const exiled = g.find(1, 'Bear', 'exile');
    expect(exiled).toHaveLength(1);
    expect(g.t.cards[exiled[0]].counters.void).toBe(1);
  });
  it('S3-1: Ohran Frostfang (council record): attacking creatures you control have deathtouch, the others don\'t', () => {
    const cards = { ...CARDS, 'Ohran Frostfang': ['Legendary Creature — Snake', '{3}{G}{G}', ['2', '6']] as Spec };
    const g = new JudgeTable(cards, [{ battlefield: ['Ohran Frostfang', 'Bear', 'Elf'] }, {}]);
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    g.answer([g.field(0, 'Bear')]);
    const chars = charsFor({ table: g.t, overlay: g.snap.overlay }, g.catalog.behaviourOf);
    expect([chars(g.field(0, 'Bear'))?.keywords.includes('deathtouch'), chars(g.field(0, 'Elf'))?.keywords.includes('deathtouch')]).toEqual([true, false]);
  });
  it("S3-3 (part): \"can't be blocked by creatures with power 2 or less\" — a 2/2 can't block it, a 3/3 can (509.1b)", () => {
    const cards = { ...CARDS, Quester: ['Creature — Beast', '{2}{G}{G}', ['4', '4'], "This creature can't be blocked by creatures with power 2 or less."] as Spec, Ogre: ['Creature — Ogre', '{2}{R}', ['3', '3'], ''] as Spec };
    const g = new JudgeTable(cards, [{ battlefield: ['Quester'] }, { battlefield: ['Bear', 'Ogre'] }]);
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    g.answer([g.field(0, 'Quester')]);
    for (let i = 0; i < 4 && g.question?.seat !== 1; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    expect((g.question as { among: string[] }).among).toEqual([g.field(1, 'Ogre')]);
  });
  it("S3-3 (rest): Questing Beast's lines: its combat damage can't be prevented, and it deals that much to a planeswalker that player controls", () => {
    const cards = { ...CARDS, Quester: ['Creature — Beast', '{2}{G}{G}', ['4', '4'], "Combat damage that would be dealt by creatures you control can't be prevented.\nWhenever this creature deals combat damage to an opponent, it deals that much damage to target planeswalker that player controls."] as Spec,
      Fog: ['Instant', '{G}', null, 'Prevent all combat damage that would be dealt this turn.'] as Spec, Walker: ['Legendary Planeswalker — Test', '{3}', null, ''] as Spec };
    const g = new JudgeTable(cards, [{ battlefield: ['Quester'] }, { hand: ['Fog'], battlefield: ['Forest', 'Walker'] }]);
    g.manual(1, [{ type: 'counter', seat: 1, iid: g.field(1, 'Walker'), kind: 'loyalty', delta: 6 }]);
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    g.answer([g.field(0, 'Quester')]);
    // Ana has a planeswalker, so the attacker is aimed (508.1b): at Ana herself.
    if (g.question?.kind === 'choose_option') g.answer(0);
    // Ana casts her Fog after attackers are declared.
    g.act(1, { kind: 'cast', seat: 1, iid: g.hand(1, 'Fog'), pay: { sources: [{ iid: g.field(1, 'Forest'), index: 0 }] } });
    for (let i = 0; i < 20 && g.t.step !== 'main2'; i++) {
      const q = g.question;
      if (q) g.answer(q.kind === 'choose_objects' ? (q.seat === 0 && q.among.includes(g.field(1, 'Walker')) ? [g.field(1, 'Walker')] : []) : 0);
      else g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    }
    expect(g.t.players[1].life).toBe(36);
    expect(g.t.cards[g.field(1, 'Walker')]?.counters.loyalty ?? 0).toBe(2);
    // Control: Fog does stop a plain Bear's damage.
    const c = new JudgeTable(cards, [{ battlefield: ['Bear'] }, { hand: ['Fog'], battlefield: ['Forest'] }]);
    for (let i = 0; i < 8 && !c.snap.pending; i++) c.act(c.snap.stack.priority!, { kind: 'pass', seat: c.snap.stack.priority! });
    c.answer([c.field(0, 'Bear')]);
    c.act(1, { kind: 'cast', seat: 1, iid: c.hand(1, 'Fog'), pay: { sources: [{ iid: c.field(1, 'Forest'), index: 0 }] } });
    for (let i = 0; i < 20 && c.t.step !== 'main2'; i++) { if (c.question) c.answer(c.question.kind === 'choose_objects' ? [] : 0); else c.act(c.snap.stack.priority!, { kind: 'pass', seat: c.snap.stack.priority! }); }
    expect(c.t.players[1].life).toBe(40);
  });
  it("S3-4: Rhonas the Indomitable (council record) can't attack without another creature with power 4 or greater", () => {
    const cards = { ...CARDS, 'Rhonas the Indomitable': ['Legendary Creature — God', '{2}{G}', ['5', '5']] as Spec, Wurm: ['Creature — Wurm', '{4}{G}{G}', ['6', '4'], ''] as Spec };
    const alone = new JudgeTable(cards, [{ battlefield: ['Rhonas the Indomitable', 'Bear'] }, {}]);
    for (let i = 0; i < 8 && !alone.snap.pending; i++) alone.act(alone.snap.stack.priority!, { kind: 'pass', seat: alone.snap.stack.priority! });
    expect((alone.question as { among: string[] }).among).toEqual([alone.field(0, 'Bear')]);
    const big = new JudgeTable(cards, [{ battlefield: ['Rhonas the Indomitable', 'Wurm'] }, {}]);
    for (let i = 0; i < 8 && !big.snap.pending; i++) big.act(big.snap.stack.priority!, { kind: 'pass', seat: big.snap.stack.priority! });
    expect((big.question as { among: string[] }).among).toContain(big.field(0, 'Rhonas the Indomitable'));
  });
  it("S3-6: a modal double-faced card (Disciple of Freyalise // Garden of Freyalise, council record) played as a land: back face up, its 'pay 3 life or tapped' applies, it's no creature (712.12)", () => {
    const name = 'Disciple of Freyalise // Garden of Freyalise';
    const cards = { ...CARDS, [name]: ['Creature — Elf Druid // Land', '{3}{G}{G}{G}', ['3', '3']] as Spec };
    const g = new JudgeTable(cards, [{ hand: [name] }, {}]);
    const iid = g.hand(0, name);
    const def = g.t.defs[g.t.cards[iid].defId];
    def.faces = [{ name: 'Disciple of Freyalise', typeLine: 'Creature — Elf Druid', oracleText: null, imageNormal: null, imageSmall: null }, { name: 'Garden of Freyalise', typeLine: 'Land', oracleText: null, imageNormal: null, imageSmall: null }];
    g.act(0, { kind: 'play_land', seat: 0, iid });
    expect(g.question).toMatchObject({ kind: 'pay', seat: 0 });
    g.answer(true);
    const land = g.field(0, name);
    expect(g.t.cards[land].faceIndex).toBe(1);
    expect(g.t.cards[land].tapped).toBe(false);
    expect(g.t.players[0].life).toBe(37);
    expect(charsFor({ table: g.t, overlay: g.snap.overlay }, g.catalog.behaviourOf)(land)?.typeLine).toMatch(/^Land/);
    // It taps for mana as the land it is (its back face's ability, found without naming the face).
    const mana = g.catalog.behaviourOf(g.t.cards[land].defId)!.faces[1].abilities.findIndex((a) => a.kind === 'activated');
    g.act(0, { kind: 'activate', seat: 0, iid: land, index: mana });
    expect(g.snap.pool?.['0']).toMatchObject({ G: 1 });
  });
  it('S3-8: an additional "sacrifice a green creature" cost: not castable with only a red creature (601.2b)', () => {
    const cards = { ...CARDS, Order: ['Sorcery', '{G}', null, 'As an additional cost to cast this spell, sacrifice a green creature.\nDraw a card.'] as Spec, Goblin: ['Creature — Goblin', '{R}', ['1', '1'], ''] as Spec };
    const g = new JudgeTable(cards, [{ hand: ['Order'], battlefield: ['Forest', 'Goblin'] }, {}]);
    expect(g.refusal(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Order'), pay: { sources: [{ iid: g.field(0, 'Forest'), index: 0 }] } })).toMatch(/sacrifice/);
  });
  it("S3-9: Green Sun's Zenith (council record): only green creatures with mana value <= X; then it's shuffled into its owner's library", () => {
    const green = (spec: Spec): Spec => spec;
    const cards = { ...CARDS, "Green Sun's Zenith": ['Sorcery', '{X}{G}', null] as Spec, Wurm: green(['Creature — Wurm', '{4}{G}{G}', ['6', '4'], '']) };
    const g = new JudgeTable(cards, [{ hand: ["Green Sun's Zenith"], battlefield: ['Forest', 'Forest', 'Forest'], library: ['Bear', 'Wurm'] }, {}]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, "Green Sun's Zenith"), info: { x: 2 }, pay: { sources: g.find(0, 'Forest').map((iid) => ({ iid, index: 0 })) } });
    for (let i = 0; i < 4 && g.question?.kind !== 'search'; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    const q = g.question as { kind: string; among: string[]; unsure: string[] };
    expect(q.kind).toBe('search');
    expect(q.among.map((i) => g.t.defs[g.t.cards[i].defId].name).filter((n) => n !== 'Forest').sort()).toEqual(['Bear']); // green, mana value 2; the Wurm is 6
    g.answer(q.among.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Bear').slice(0, 1));
    g.passAll();
    expect(g.find(0, "Green Sun's Zenith", 'library')).toHaveLength(1);
  });
  it('S3-10: Beorn the Fierce (council record): the target becomes a Bear (and gets +2/+2 from Beorn), and the three-Bears draw counts it', () => {
    const cards = { ...CARDS, 'Beorn the Fierce': ['Legendary Creature — Human Bear Warrior', '{3}{G}{G}', ['4', '4']] as Spec, Ogre: ['Creature — Ogre', '{2}{R}', ['3', '3'], ''] as Spec };
    // Beorn and one Bear are Bears; the Ogre becomes the third.
    const g = new JudgeTable(cards, [{ battlefield: ['Beorn the Fierce', 'Bear', 'Ogre'] }, {}]);
    const hand = g.t.players[0].zones.hand.length;
    for (let i = 0; i < 6 && !g.question; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    g.answer([g.field(0, 'Ogre')]);
    g.passAll();
    const chars = charsFor({ table: g.t, overlay: g.snap.overlay }, g.catalog.behaviourOf)(g.field(0, 'Ogre'));
    expect(chars?.typeLine).toMatch(/Bear/);
    expect([chars?.power, chars?.toughness]).toEqual([5, 5]);
    expect(g.t.players[0].zones.hand.length - hand).toBe(2);
  });
  it('S3-11: a modal trigger (Ayula, council record) shows what each mode does, not "Mode 1 / Mode 2"', () => {
    const cards = { ...CARDS, 'Ayula, Queen Among Bears': ['Legendary Creature — Bear', '{1}{G}', ['2', '2']] as Spec };
    const g = new JudgeTable(cards, [{ hand: ['Bear'], battlefield: ['Ayula, Queen Among Bears', 'Forest', 'Forest'] }, { battlefield: ['Elf'] }]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Bear'), pay: { sources: g.find(0, 'Forest').map((iid) => ({ iid, index: 0 })) } });
    for (let i = 0; i < 6 && g.question?.kind !== 'choose_modes'; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    const q = g.question as { kind: string; options: string[] };
    expect(q.kind).toBe('choose_modes');
    expect(q.options.some((o) => /^Mode \d/.test(o))).toBe(false);
  });
  it('H-F16: a split card: cast one half (its own target and cost), or both fused from the hand (709.3, 702.102)', () => {
    const cards = { ...CARDS, 'Rip // Mend': ['Instant // Instant', '{1}{R} // {W}', null, 'Destroy target artifact.\nFuse\n//\nDestroy target enchantment.\nFuse'] as Spec,
      Relic: ['Artifact', '{2}', null, ''] as Spec, Totem: ['Enchantment', '{1}', null, ''] as Spec };
    // Only an artifact out: the Rip half can be cast (the Mend half has no target, and isn't needed).
    const one = new JudgeTable(cards, [{ hand: ['Rip // Mend'], battlefield: ['Mountain', 'Mountain'] }, { battlefield: ['Relic'] }]);
    one.act(0, { kind: 'cast', seat: 0, iid: one.hand(0, 'Rip // Mend'), pay: { sources: one.find(0, 'Mountain').map((iid) => ({ iid, index: 0 })) } });
    expect(one.question).toMatchObject({ kind: 'choose_option' });
    expect((one.question as { options: string[] }).options).toEqual(['Rip {1}{R}', 'Mend {W}', 'Both (fused) {1}{R}{W}']);
    one.answer(0);
    one.answer([one.field(1, 'Relic')]);
    one.passAll();
    expect(one.field(1, 'Relic')).toBeUndefined();
    expect(one.snap.notes.join(' ')).not.toMatch(/doesn't cover/);
    // Fused: both targets, both destroyed.
    const both = new JudgeTable(cards, [{ hand: ['Rip // Mend'], battlefield: ['Mountain', 'Mountain', 'Plains'] }, { battlefield: ['Relic', 'Totem'] }]);
    both.act(0, { kind: 'cast', seat: 0, iid: both.hand(0, 'Rip // Mend'), info: { half: 'fuse' }, pay: { sources: [...both.find(0, 'Mountain'), ...both.find(0, 'Plains')].map((iid) => ({ iid, index: 0 })) } });
    both.answer([both.field(1, 'Relic')]);
    both.answer([both.field(1, 'Totem')]);
    both.passAll();
    expect([both.field(1, 'Relic'), both.field(1, 'Totem')]).toEqual([undefined, undefined]);
  });
  it("H-F12: the log names public plays on every phone (a land played, a spell cast) and says whose life changed", () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Forest', 'Bolt'], battlefield: ['Mountain'] }, {}]);
    const from = g.engine.log.length;
    g.act(0, { kind: 'play_land', seat: 0, iid: g.hand(0, 'Forest') });
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Bolt'), pay: { sources: [{ iid: g.field(0, 'Mountain'), index: 0 }] } });
    g.answer(['p1']).passAll();
    const ana = g.engine.log.slice(from).map((e) => e.text['1']).join(' | ');
    expect(ana).toMatch(/Forest/);
    expect(ana).toMatch(/Bolt/);
    expect(ana).toMatch(/Life −3 \(Ana\)/);
    expect(ana).not.toMatch(/a card → battlefield/);
  });
});
