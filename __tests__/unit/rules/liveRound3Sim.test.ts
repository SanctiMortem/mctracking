/**
 * Round 3 of the judge simulation (17 four-player games with the pod's decks): each thing the
 * referee flagged, as a phone-path test with made-up cards.
 */
import { apply } from '@/game';
import { parseCost, sourcesCover, suggestSources, type ManaSource } from '@/rules/engine/mana';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import type { RulesSnapshot } from '@/rules/engine/live';
import type { Question } from '@/rules/stack/resolve';
import { JudgeTable, type Spec } from './judgeSimTable';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, abilities: Ability[]): CardBehaviour => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;

/** The same as `drive`, on a LiveTable (records given directly). */
function driveL(g: LiveTable, answer: (q: Question) => unknown, done: () => boolean, max = 80) {
  for (let i = 0; i < max && !done(); i++) {
    const q = g.question;
    if (q) {
      const a = answer(q);
      g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: (a !== undefined ? a : q.kind === 'may' ? true : q.kind === 'choose_objects' ? q.among.slice(0, q.min) : q.kind === 'choose_option' ? 0 : true) as never });
      continue;
    }
    const p = g.snap.stack.priority;
    if (p === null || p === undefined) g.act({ kind: 'advance', seat: g.t.activeSeat, until: 'next_turn' });
    else g.act({ kind: 'pass', seat: p });
  }
  if (!done()) throw new Error(`did not get there (turn ${g.t.turn} ${g.t.step})`);
}

/** Answer questions (`answer`; undefined: yes / the first legal pick / none) and pass priority until `done`. */
function drive(g: JudgeTable, answer: (q: Question) => unknown, done: () => boolean, max = 80) {
  for (let i = 0; i < max && !done(); i++) {
    const q = g.question;
    if (q) {
      const a = answer(q);
      g.answer(a !== undefined ? a : q.kind === 'may' ? true : q.kind === 'choose_objects' ? q.among.slice(0, q.min) : q.kind === 'choose_option' ? 0 : true);
      continue;
    }
    const p = g.snap.stack.priority;
    if (p === null || p === undefined) g.act(g.t.activeSeat, { kind: 'advance', seat: g.t.activeSeat, until: 'next_turn' });
    else g.act(p, { kind: 'pass', seat: p });
  }
  if (!done()) throw new Error(`did not get there (turn ${g.t.turn} ${g.t.step})`);
}

const notes = (g: LiveTable) => g.snap.recent ?? [];

describe('paying with several sources at once', () => {
  const cards: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', ''],
    'Twin Rock': ['Artifact', '{T}: Add {B} or {G}.'],
    'Grey Waste': ['Land', '{T}: Add {C}.'],
    'Moss Cub': ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  };
  it('a two-colour rock tapped before a colourless land still makes the colour the spell needs', () => {
    const g = new LiveTable(cards, [['Twin Rock', 'Grey Waste', 'Moss Cub'], []]);
    g.put(0, 'Twin Rock', 'Grey Waste').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Moss Cub'), pay: { sources: [{ iid: g.field('Twin Rock')[0], index: 0 }, { iid: g.field('Grey Waste')[0], index: 0 }] } });
    expect(notes(g).join('\n')).not.toMatch(/doesn't cover/);
    expect(g.snap.pool?.['0'] ?? {}).toEqual({});
  });
  it('the suggestion never counts a two-colour source for a colour it cannot make', () => {
    const dual = (iid: string, options: ('W' | 'U' | 'B' | 'R' | 'G')[]): ManaSource => ({ iid, index: 0, makes: { any: 1 }, options, rank: 0 });
    const cost = parseCost('{1}{R}');
    expect(suggestSources({}, cost, [dual('a', ['U', 'B']), dual('b', ['W', 'U'])])).toBeNull();
    expect(suggestSources({}, cost, [dual('a', ['U', 'B']), dual('b', ['W', 'U']), dual('c', ['B', 'R'])])?.map((s) => s.iid).sort()).toEqual(['a', 'c']);
    // {W}{B}{R} from W/B, B/R and W/R lands: each must make a different colour.
    expect(sourcesCover({}, parseCost('{W}{B}{R}'), [dual('a', ['W', 'B']), dual('b', ['B', 'R']), dual('c', ['W', 'R'])])).toBe(true);
    expect(sourcesCover({}, parseCost('{W}{W}{R}'), [dual('a', ['W', 'B']), dual('b', ['B', 'R']), dual('c', ['B', 'R'])])).toBe(false);
  });
});

describe('an Aura on a player (303.4, a Curse)', () => {
  const cards: Record<string, Spec> = {
    'Hex of Coins': ['Enchantment — Aura Curse', '{R}', null, 'Enchant player\nWhenever enchanted player is attacked, you gain 1 life.\nAt the beginning of enchanted player\'s upkeep, that player loses 1 life.'],
    Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
  };
  const setup = () => {
    const g = new JudgeTable(cards, [{ hand: ['Hex of Coins'], battlefield: ['Mountain', 'Bear'] }, {}, {}]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Hex of Coins'), pay: { sources: [{ iid: g.field(0, 'Mountain'), index: 0 }] } });
    expect(g.question).toMatchObject({ kind: 'choose_objects' });
    g.answer(['p1']);
    g.passAll();
    return { g, hex: g.field(0, 'Hex of Coins') };
  };
  it('cast on a player, it stays (704.5m does not apply) and its triggers know the enchanted player', () => {
    const { g, hex } = setup();
    expect(hex).toBeDefined();
    expect(g.t.cards[hex].chosen?.player).toBe('1');
    // Attack the enchanted player: "whenever enchanted player is attacked".
    drive(g, (q) => (/attack with which/.test(q.text) ? [g.field(0, 'Bear')] : /attacks whom/.test(q.text) ? 0 : /block with/.test(q.text) ? [] : undefined), () => g.t.turn > 2 || g.t.step === 'main2');
    expect(g.t.players[0].life).toBe(41);
    expect(g.t.players[1].life).toBe(38);
    // The enchanted player's upkeep (the next turn): they lose 1.
    drive(g, (q) => (/attack with which|block with/.test(q.text) ? [] : undefined), () => g.t.turn === 3 && g.t.step === 'main1');
    expect(g.t.players[1].life).toBe(37);
    expect(g.field(0, 'Hex of Coins')).toBe(hex);
  });
  it('goes to its owner\'s graveyard when the enchanted player leaves the game (704.5m)', () => {
    const { g, hex } = setup();
    g.manual(1, [{ type: 'life', seat: 1, delta: -40 }]);
    expect(g.t.players[1].lost).toBeTruthy();
    expect(g.t.players[0].zones.graveyard).toContain(hex);
  });
});

describe('"that player" after the hit that made them lose (800.4a)', () => {
  const cards: Record<string, CardSpec> = { Forest: ['Basic Land — Forest', ''], 'Pilfer Monkey': ['Creature — Monkey', '', ['2', '1']] };
  // "Whenever this deals combat damage to a player, create a Treasure token and exile the top card of that player's library. Until end of turn, you may cast that card."
  const MONKEY = rec('Pilfer Monkey', [{ kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'this' } }, effects: [
    { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Treasure', types: ['artifact', 'Treasure'] } },
    { kind: 'impulse', who: 'you', from: 'that_player', amount: 1, mode: 'cast', until: 'end_of_turn' },
  ] }]);
  const attack = (g: LiveTable) => driveL(g, (q) => (/attack with which/.test(q.text) ? [g.field('Pilfer Monkey')[0]] : /attacks whom/.test(q.text) ? 0 : /block with/.test(q.text) ? [] : undefined), () => g.t.step === 'main2' || g.t.turn > 1);
  const treasures = (g: LiveTable) => g.t.players[0].zones.battlefield.filter((i) => g.t.defs[g.t.cards[i].defId]?.name === 'Treasure').length;
  it('the player is still there: their top card is exiled and may be cast', () => {
    const g = new LiveTable(cards, [['Pilfer Monkey'], [], []], { 'Pilfer Monkey': MONKEY });
    g.put(0, 'Pilfer Monkey').act({ kind: 'start' });
    attack(g);
    expect(g.t.players[1].zones.exile).toHaveLength(1);
    expect(treasures(g)).toBe(1);
    expect(g.snap.notes.join('\n')).not.toMatch(/by hand/);
  });
  it('the player left the game with that damage: the Treasure is made and nothing is left "by hand"', () => {
    const g = new LiveTable(cards, [['Pilfer Monkey'], [], []], { 'Pilfer Monkey': MONKEY });
    g.put(0, 'Pilfer Monkey').act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'life', seat: 1, delta: -38 }] });
    attack(g);
    expect(g.t.players[1].lost).toBeTruthy();
    expect(treasures(g)).toBe(1);
    expect(g.snap.notes.join('\n')).not.toMatch(/by hand/);
  });
});

describe('"any number of targets with total mana value X or less, where X is the roll"', () => {
  const cards: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', ''],
    'Brass Roller': ['Creature — Dragon', '', ['7', '6']],
    Cub: ['Creature — Bear', '', ['2', '2'], 2], Ogre: ['Creature — Ogre', '', ['4', '4'], 4], Imp: ['Creature — Imp', '', ['1', '1'], 1],
  };
  const ROLLER = rec('Brass Roller', [{ kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'this' } }, effects: [
    { kind: 'roll_die', who: 'you', sides: 20 },
    { kind: 'reflexive', effects: [{ kind: 'return_from_graveyard', what: { quantifier: 'any_number_target', types: ['creature'], noun: 'card', zone: 'graveyard', totalManaValue: { op: '<=', value: { ref: 'die_result' } } }, to: 'battlefield', underControlOf: 'you' }] },
  ] }]);
  it('the question names the limit, a selection over it is refused, one within it comes back', () => {
    const g = new LiveTable(cards, [['Brass Roller'], ['Cub', 'Ogre', 'Imp']], { 'Brass Roller': ROLLER });
    g.put(0, 'Brass Roller');
    for (const n of ['Cub', 'Ogre', 'Imp']) { const e = { type: 'move' as const, seat: 1, iids: [g.hand(n, 1)], to: 'graveyard' as const }; g.t = apply(g.t, e); g.log.push(e); }
    g.act({ kind: 'start' });
    const id = (n: string) => g.find(1, n, 'graveyard');
    driveL(g, (q) => (/attack .*which creatures/.test(q.text) ? [g.field('Brass Roller')[0]] : /attacks whom/.test(q.text) ? 0 : /block with/.test(q.text) ? [] : q.kind === 'roll' ? 3 : undefined), () => (g.question?.kind === 'choose_objects' && /target/.test(g.question.text)) || g.t.turn > 1);
    expect(g.question!.text).toMatch(/mana values must add up to at most 3/);
    expect(g.refusal({ kind: 'answer', seat: 0, answer: [id('Ogre')] })).toMatch(/add up to 4; it must be <= 3/);
    expect(g.refusal({ kind: 'answer', seat: 0, answer: [id('Cub'), id('Imp'), id('Ogre')] })).toMatch(/add up to 7/);
    const cub = id('Cub'), imp = id('Imp');
    g.act({ kind: 'answer', seat: 0, answer: [cub, imp] });
    driveL(g, () => undefined, () => !g.snap.stack.items.length && !g.snap.pending);
    for (const x of [cub, imp]) { expect(g.t.players.some((p) => p.zones.battlefield.includes(x))).toBe(true); expect(g.t.cards[x].controller).toBe(0); }
    expect(g.t.players[1].zones.graveyard).toContain(id('Ogre'));
    expect(g.snap.notes.join('\n')).not.toMatch(/check it by hand/);
  });
});

describe('"as it enters, choose …" for a card coming from a hand (614.12)', () => {
  const cards: Record<string, Spec> = {
    'Prism Herald': ['Creature — Angel', '{4}{W}', ['4', '4'], 'As this creature enters, choose a color.'],
    'Sneak In': ['Sorcery', '{G}', null, 'You may put a creature card from your hand onto the battlefield.'],
  };
  it('the other phones are not told the card\'s name while it is still in the hand; the chooser is', () => {
    const g = new JudgeTable(cards, [{ hand: ['Sneak In', 'Prism Herald'], battlefield: ['Forest'] }, {}, {}]);
    const herald = g.hand(0, 'Prism Herald');
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Sneak In'), pay: { sources: [{ iid: g.field(0, 'Forest'), index: 0 }] } });
    drive(g, (q) => (q.kind === 'choose_objects' ? [herald] : undefined), () => g.question?.kind === 'choose_option');
    expect(g.t.players[0].zones.hand).toContain(herald);
    expect(g.question!.text).toMatch(/Prism Herald enters — choose a color/);
    for (const seat of [1, 2]) {
      const v = g.view(seat).rules as unknown as RulesSnapshot;
      expect(v.pending!.text).not.toMatch(/Prism Herald/);
      expect(v.pending!.text).toMatch(/a card enters — choose a color/);
      expect(v.private[String(0)]).toBeUndefined();
    }
    g.answer(0);
    expect(g.field(0, 'Prism Herald')).toBe(herald);
    expect(g.t.cards[herald].chosen?.color).toBeDefined();
  });
});

describe('"if mana from a Treasure was spent to cast it" with sources that make one of two colours', () => {
  const cards: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', ''],
    'Twin Mire': ['Land', '{T}: Add {B} or {G}.'],
    'Twin Coin': ['Artifact — Treasure', '{T}: Add {B} or {G}.'],
    'Hoard Wyrm': ['Creature — Dragon', 'Whenever you cast a spell, if mana from a Treasure was spent to cast it, you draw a card and lose 1 life.', ['5', '5']],
    'Moss Cub': ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  };
  const play = (sources: string[]) => {
    const g = new LiveTable(cards, [['Hoard Wyrm', 'Twin Mire', 'Twin Mire', 'Twin Coin', 'Moss Cub'], []]);
    g.put(0, 'Hoard Wyrm', 'Twin Mire', 'Twin Mire', 'Twin Coin').act({ kind: 'start' });
    const left = { 'Twin Mire': [...g.field('Twin Mire')], 'Twin Coin': [...g.field('Twin Coin')] } as Record<string, string[]>;
    const ids = sources.map((n) => left[n].shift()!);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Moss Cub'), pay: { sources: ids.map((iid) => ({ iid, index: 0 })) } });
    return g;
  };
  it('paid with two lands: the engine knows no Treasure paid (no "can\'t tell", no trigger)', () => {
    const g = play(['Twin Mire', 'Twin Mire']);
    expect(g.snap.notes.join('\n')).not.toMatch(/can't tell|doesn't cover/);
    expect(g.stackNames()).toEqual(['Moss Cub']);
  });
  it('paid with a land and a Treasure: the trigger goes on the stack', () => {
    const g = play(['Twin Coin', 'Twin Mire']);
    expect(g.snap.notes.join('\n')).not.toMatch(/can't tell|doesn't cover/);
    expect(g.stackNames()).toEqual(['Moss Cub', 'Hoard Wyrm']);
  });
});

describe('"spend this mana only to turn permanents face up" (106.6)', () => {
  const cards: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', ''],
    'Veil Druid': ['Creature — Elf Druid', '{T}: Add two mana of any one color. Spend this mana only to turn permanents face up.', ['0', '4']],
    'Hidden Ogre': ['Creature — Ogre', 'Morph {1}{G}', ['4', '4'], 4, '{3}{G}'],
    'Moss Cub': ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  };
  const setup = () => {
    const g = new LiveTable(cards, [['Veil Druid', 'Hidden Ogre', 'Moss Cub'], []]);
    g.put(0, 'Veil Druid', 'Hidden Ogre');
    const ogre = g.field('Hidden Ogre')[0];
    const e = { type: 'flip' as const, seat: 0, iid: ogre, faceDown: true }; g.t = apply(g.t, e); g.log.push(e);
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Veil Druid')[0], index: 0, color: 'G' });
    return { g, ogre };
  };
  it('it pays for turning a permanent face up, without asking', () => {
    const { g, ogre } = setup();
    g.act({ kind: 'turn_face_up', seat: 0, iid: ogre });
    expect(g.question).toBeUndefined();
    expect(g.t.cards[ogre].faceDown).toBeFalsy();
    expect(g.snap.tied?.['0'] ?? []).toEqual([]);
    expect(g.snap.notes.join('\n')).not.toMatch(/doesn't cover|by hand/);
  });
  it('it does not pay for a spell, and nobody is asked whether it might', () => {
    const { g } = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Moss Cub') });
    expect(g.question).toBeUndefined();
    expect(g.snap.tied?.['0']?.[0]?.mana).toEqual({ G: 2 });
    expect(g.snap.notes.join('\n')).toMatch(/Moss Cub: the floating mana \(none that may be spent on this\) doesn't cover/);
  });
});

describe('cards the simulation flagged as half known, now with records', () => {
  const cards: Record<string, Spec> = {
    'Frantic Scapegoat': ['Creature — Goat', '{R}', ['1', '1']],
    'Siren Stormtamer': ['Creature — Siren Pirate Wizard', '{U}', ['1', '1']],
    Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
    Zap: ['Instant', '{R}', null, 'Zap deals 1 damage to any target.'],
  };
  it('passing "suspected" on: the creature that entered is suspected, the first one no longer is (701.60)', () => {
    const g = new JudgeTable(cards, [{ hand: ['Frantic Scapegoat', 'Bear'], battlefield: ['Mountain', 'Forest', 'Forest'] }, {}]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Frantic Scapegoat'), pay: { sources: [{ iid: g.field(0, 'Mountain'), index: 0 }] } });
    drive(g, () => undefined, () => !!g.field(0, 'Frantic Scapegoat') && !g.snap.stack.items.length && !g.question);
    const goat = g.field(0, 'Frantic Scapegoat');
    expect(g.t.cards[goat].chosen?.suspected).toBeTruthy();
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Bear'), pay: { sources: g.find(0, 'Forest').map((iid) => ({ iid, index: 0 })) } });
    drive(g, () => undefined, () => !!g.field(0, 'Bear') && !g.snap.stack.items.length && !g.question);
    expect(g.t.cards[g.field(0, 'Bear')].chosen?.suspected).toBeTruthy();
    expect(g.t.cards[goat].chosen?.suspected).toBeFalsy();
    expect(g.snap.notes.join('\n')).not.toMatch(/by hand|doesn't know/);
  });
  it('"counter target spell or ability that targets you or a creature you control": only such a spell is a legal target', () => {
    const g = new JudgeTable(cards, [{ hand: ['Zap', 'Zap'], battlefield: ['Mountain', 'Mountain', 'Bear'] }, { battlefield: ['Siren Stormtamer', 'Island', 'Bear'] }]);
    const siren = g.field(1, 'Siren Stormtamer');
    const counter = g.abilityIndex('Siren Stormtamer', (a) => a.kind === 'activated');
    const zap = (target: string) => {
      g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Zap'), pay: { sources: [{ iid: g.find(0, 'Mountain').find((i) => !g.t.cards[i].tapped)!, index: 0 }] } });
      g.answer([target]);
      g.act(0, { kind: 'pass', seat: 0 });
    };
    // Aimed at its caster's own Bear: nothing for the Siren to counter.
    zap(g.field(0, 'Bear'));
    expect(g.refusal(1, { kind: 'activate', seat: 1, iid: siren, index: counter, pay: { sources: [{ iid: g.field(1, 'Island'), index: 0 }] } })).toMatch(/no legal target/);
    g.passAll();
    // Aimed at the Siren's controller: it can be countered.
    zap('p1');
    g.act(1, { kind: 'activate', seat: 1, iid: siren, index: counter, pay: { sources: [{ iid: g.field(1, 'Island'), index: 0 }] } });
    if (g.question) g.answer([(g.question as { among: string[] }).among[0]]);
    g.passAll();
    drive(g, () => undefined, () => !g.snap.stack.items.length && !g.question);
    expect(g.t.players[1].life).toBe(40);
    expect(g.t.players[1].zones.graveyard).toContain(siren);
  });
});

describe('exert as it attacks: "when you do, untap all other creatures you control and there is an additional combat phase" (701.43)', () => {
  const cards: Record<string, CardSpec> = { Forest: ['Basic Land — Forest', ''], Reveler: ['Creature — Human Warrior', '', ['4', '1']], Cub: ['Creature — Bear', '', ['2', '2']] };
  const REVELER = rec('Reveler', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, condition: { kind: 'not_exerted_this_turn' }, effects: [
    { kind: 'may', who: 'you', effects: [{ kind: 'keyword_action', name: 'exert', what: { quantifier: 'this' }, rule: '701.43' }], ifDo: [{ kind: 'reflexive', effects: [{ kind: 'untap', what: { quantifier: 'another_each', types: ['creature'], controller: 'you' } }, { kind: 'extra_combat' }] }] },
  ] }]);
  it('one extra combat, the other creature attacks twice, and the exerted one stays tapped through its controller\'s next untap step only', () => {
    const g = new LiveTable(cards, [['Reveler', 'Cub'], []], { Reveler: REVELER });
    g.put(0, 'Reveler', 'Cub').act({ kind: 'start' });
    const reveler = g.field('Reveler')[0], cub = g.field('Cub')[0];
    let declared = 0, exertAsked = 0;
    const play = (q: Question) => {
      if (/attack .*which creatures/.test(q.text) && q.kind === 'choose_objects') { if (q.seat !== 0) return []; declared++; return q.among; }
      if (/exert/.test(q.text)) { exertAsked++; return true; }
      return /block with/.test(q.text) ? [] : /attacks whom/.test(q.text) ? 0 : undefined;
    };
    driveL(g, play, () => g.t.turn === 2);
    // Turn 1: 4 + 2 in the first combat, 2 more from the Cub in the extra one (the Reveler stays tapped).
    expect(declared).toBe(2);
    expect(exertAsked).toBe(1);
    expect(g.t.players[1].life).toBe(32);
    // Its controller's next untap step: the Reveler stays tapped, the Cub untaps.
    driveL(g, (q) => (/attack .*which creatures/.test(q.text) ? [] : play(q)), () => g.t.turn === 3 && g.t.step === 'main1');
    expect(g.t.cards[reveler].tapped).toBe(true);
    expect(g.t.cards[cub].tapped).toBe(false);
    expect(g.t.cards[reveler].chosen?.exerted).toBeUndefined();
    // The untap step after that: it untaps.
    driveL(g, (q) => (/attack .*which creatures/.test(q.text) ? [] : play(q)), () => g.t.turn === 5 && g.t.step === 'main1');
    expect(g.t.cards[reveler].tapped).toBe(false);
    expect(g.snap.notes.join('\n')).not.toMatch(/by hand/);
  });
});
