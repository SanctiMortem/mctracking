/**
 * Goro-Goro and Dragons playtests (2026-12-22): the open items the playtests left, each with the phone-facing words
 * or the engine path that was wrong. Made-up cards with records written like the council's (no printed card text).
 *  - questions that name their subject: "suspect one of them" (Frantic Scapegoat), an optional trigger's target
 *    (Mistblade Shinobi), "mana spent to cast it" (Satoru) known from the pay sheet and asked as a number only after
 *    "I paid it myself";
 *  - messages: impulse exile says who may cast what until when (Ragavan) and is in the "you may cast" bar; the one
 *    play of a limited permission was used (Nashi); "can't be blocked except by creatures with haste" (Gingerbrute);
 *  - no "Combat damage: none" question when nobody deals combat damage;
 *  - mana with a rider (Arena of Glory's exert) paid together with a land: the creature still gets haste (601.2h);
 *  - the computer never picks a spell or ability with no legal target (Vendetta, Vandalblast, Pendelhaven);
 *  - the reader reads "look at target player's hand" and "target player reveals their hand".
 */
import { viewFor } from '@/game/view';
import { layeredLines } from '@/components/table/layered';
import { playableElsewhere } from '@/components/table/mayPlay';
import { readEffect } from '@/rules/behaviour/read';
import { AiPlayer } from '@/rules/ai/player';
import { blockRestriction } from '@/rules/engine/combat';
import { conditionWords, effectWords } from '@/rules/stack/words';
import { chars, rec, setup, table, type CardSpec, type LiveTable, type Q } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Mountain: ['Basic Land — Mountain', '({T}: Add {R}.)'],
  Goat: ['Creature — Goat', '', ['1', '1'], 1, '{R}'],
  Infil: ['Legendary Creature — Human Ninja', '', ['2', '2'], 2, '{U}{R}'],
  Shin: ['Creature — Human Ninja', '', ['1', '1'], 2, '{1}{U}'],
  Monkey: ['Legendary Creature — Monkey Pirate', '', ['2', '1'], 1, '{R}'],
  Sage: ['Legendary Creature — Human Ninja', '', ['3', '2'], 2, '{1}{B}'],
  Rock: ['Instant', '', undefined, 1, '{R}'],
  Pebble: ['Sorcery', '', undefined, 1, '{R}'],
  Ginger: ['Artifact Creature — Food Golem', '', ['1', '1'], 1, '{1}'],
  Nobody: ['Creature — Wall', '', ['0', '3'], 1, '{G}'],
  Arena: ['Land', ''],
  Runner: ['Creature — Goblin', '', ['2', '2'], 3, '{1}{R}{R}'],
  Smash: ['Sorcery', '', undefined, 1, '{R}'],
  Haven: ['Land', ''],
  Peek: ['Sorcery', "Look at target opponent's hand. Draw a card.", undefined, 1, '{U}'],
  Show: ['Sorcery', 'Target player reveals their hand.', undefined, 1, '{B}'],
};
const ENTERS_ANOTHER = { on: 'enters', what: { quantifier: 'one_or_more', controller: 'you', types: ['creature'], notThis: true } };
const RECORDS = {
  // "Whenever one or more other creatures you control enter, if this is suspected, you may suspect one of them. If you do, this is no longer suspected."
  Goat: rec('Goat', [
    { kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [{ kind: 'keyword_action', name: 'suspect', what: { quantifier: 'this' }, rule: '701.60' }] },
    { kind: 'triggered', event: ENTERS_ANOTHER, condition: { kind: 'that_is', what: { quantifier: 'this', is: ['suspected'] } }, effects: [{ kind: 'may', who: 'you', effects: [{ kind: 'keyword_action', name: 'suspect', what: { quantifier: 'one_of_those', types: ['creature'], notThis: true }, rule: '701.60' }], ifDo: [{ kind: 'keyword_action', name: 'unsuspect', what: { quantifier: 'this' }, rule: '701.60' }] }] },
  ] as never),
  // "Whenever this and/or other nontoken creatures you control enter, if no mana was spent to cast them, draw a card."
  Infil: rec('Infil', [
    { kind: 'triggered', event: { on: 'enters', what: { quantifier: 'one_or_more', anyOf: [{ quantifier: 'this' }, { quantifier: 'another', types: ['creature'], is: ['nontoken'], controller: 'you' }] } }, condition: { kind: 'compare', left: { ref: 'mana_spent_to_cast', of: { quantifier: 'that' } }, op: '==', right: 0 }, effects: [{ kind: 'draw', who: 'you', amount: 1 }] },
  ] as never),
  // "Whenever this deals combat damage to a player, you may return target creature that player controls to its owner's hand."
  Shin: rec('Shin', [
    { kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'this' } }, optional: true, effects: [{ kind: 'bounce', what: { quantifier: 'target', types: ['creature'], controller: 'that_player' }, to: 'hand' }] },
  ] as never),
  // "Whenever this deals combat damage to a player, exile the top card of that player's library. You may cast it this turn."
  Monkey: rec('Monkey', [{ kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'this' } }, effects: [
    { kind: 'impulse', who: 'you', from: 'that_player', amount: 1, mode: 'cast', until: 'end_of_turn' }] }] as never),
  // "… exile the top card of each player's library. Until end of turn, you may play one of those cards, paying life instead of mana."
  Sage: rec('Sage', [{ kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'this' } }, effects: [
    { kind: 'impulse', who: 'you', from: 'each_player', amount: 1, mode: 'play', until: 'end_of_turn', limit: 1, altCosts: [{ kind: 'pay_life', amount: { stat: 'mana_value', of: { quantifier: 'that' } } }] }] }] as never),
  // "{1}: This can't be blocked this turn except by creatures with haste."
  Ginger: rec('Ginger', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{1}' }], isManaAbility: false, effects: [
    { kind: 'rule', rule: { kind: 'cant', what: { quantifier: 'this' }, action: 'be_blocked', by: { quantifier: 'each', types: ['creature'], lacksKeyword: 'haste' } }, duration: 'end_of_turn' }] }] as never),
  // "{T}: add {R}. {R}, {T}, exert this: add {R}{R}; when that mana is spent on a creature spell, it gains haste until end of turn."
  Arena: rec('Arena', [
    { kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{R}'] }], isManaAbility: true },
    { kind: 'activated', costs: [{ kind: 'mana', mana: '{R}' }, { kind: 'tap' }, { kind: 'keyword', name: 'exert' }], isManaAbility: true, effects: [
      { kind: 'add_mana', produces: ['{R}', '{R}'] },
      { kind: 'delayed', event: { on: 'mana_spent', what: { quantifier: 'a', noun: 'spell', types: ['creature'] } }, effects: [{ kind: 'grant', what: { quantifier: 'that' }, keywords: ['haste'], duration: 'end_of_turn' }], repeatsUntil: 'end_of_turn' }] },
  ] as never),
  // "Destroy target artifact."
  Smash: rec('Smash', [{ kind: 'spell', effects: [{ kind: 'destroy', what: { quantifier: 'target', types: ['artifact'] } }] }] as never),
  // "{T}: target 1/1 creature gets +1/+2 until end of turn."
  Haven: rec('Haven', [{ kind: 'activated', costs: [{ kind: 'tap' }], isManaAbility: false, effects: [
    { kind: 'pump', what: { quantifier: 'target', types: ['creature'], stat: { stat: 'power', op: '==', value: 1 }, stats: [{ stat: 'toughness', op: '==', value: 1 }] }, power: 1, toughness: 2, duration: 'end_of_turn' }] }] as never),
};

/** Answer every question (and record its words) with `pick`, pass otherwise, until main 2 of this turn. */
function throughCombat(g: LiveTable, attacker: string, pick: (q: Q, seat: number) => unknown = (q) => (q.kind === 'choose_objects' ? [] : true)) {
  const asked: string[] = [];
  g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: g.field(attacker)[0], defender: 1 }] } as never);
  for (let i = 0; i < 40 && g.t.step !== 'main2'; i++) {
    const s = g.snap;
    if (s.pending) { asked.push(s.pending.text); g.act({ kind: 'answer', seat: s.pending.seat, answer: pick(g.question!, s.pending.seat) as never }); continue; }
    g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  return asked;
}
function settleAsk(g: LiveTable, answer: (q: Q) => unknown = () => true) {
  const asked: string[] = [];
  for (let i = 0; i < 30 && (g.snap.pending || g.snap.stack.items.length); i++) {
    const s = g.snap;
    if (s.pending) { asked.push(s.pending.text); g.act({ kind: 'answer', seat: s.pending.seat, answer: answer(g.question!) as never }); continue; }
    g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  return asked;
}

describe('questions name their subject', () => {
  it('"suspect one of them?" names the creature that entered (Frantic Scapegoat)', () => {
    const g = table(CARDS, [['Goat', 'Bear'], ['Ogre']], RECORDS, false);
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Goat'), pay: { self: true } } as never);
    settleAsk(g);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: { self: true } } as never);
    const asked = settleAsk(g);
    expect(asked.join('\n')).toMatch(/Goat — suspect Bear\?/);
    expect(asked.join('\n')).not.toMatch(/one of them/);
  });

  it('an optional trigger\'s question names the target chosen for it (Mistblade Shinobi)', () => {
    const g = table(CARDS, [['Shin'], ['Ogre']], RECORDS, false);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Shin')], to: 'battlefield' }, { type: 'move', seat: 1, iids: [g.hand('Ogre', 1)], to: 'battlefield' });
    g.act({ kind: 'start' });
    const asked = throughCombat(g, 'Shin', (q, seat) => (q.kind === 'choose_objects' ? (seat === 1 ? [] : q.among.slice(0, 1)) : true));
    expect(asked.join('\n')).toMatch(/Shin — return target creature that player controls to its owner's hand \(target: Ogre\)\?/);
    expect(g.t.players[1].zones.hand.map((i) => g.t.defs[g.t.cards[i].defId].name)).toContain('Ogre');
  });

  it('"no mana spent to cast it": known from the pay sheet, never asked (Satoru)', () => {
    const g = table(CARDS, [['Infil', 'Mountain', 'Mountain', 'Rock'], []], RECORDS, false);
    g.put(0, 'Mountain', 'Mountain');
    g.act({ kind: 'start' });
    const hand = g.t.players[0].zones.hand.length;
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Infil'), pay: { sources: g.field('Mountain').map((iid) => ({ iid, index: 0 })) } } as never);
    const asked = settleAsk(g);
    expect(asked.join('\n')).not.toMatch(/mana spent|how much mana|is it true/);
    // Two mana were spent: no card.
    expect(g.t.players[0].zones.hand.length).toBe(hand - 1);
  });

  it('a creature put onto the battlefield (ninjutsu, a reanimation) had no mana spent: draws, nothing asked', () => {
    const g = table(CARDS, [['Infil', 'Shin'], []], RECORDS, false);
    g.put(0, 'Infil');
    g.act({ kind: 'start' });
    const hand = g.t.players[0].zones.hand.length;
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Shin')], to: 'battlefield' }] } as never);
    const asked = settleAsk(g);
    expect(asked.join('\n')).not.toMatch(/mana spent|how much mana|is it true/);
    expect(g.t.players[0].zones.hand.length).toBe(hand); // Shin left the hand, a card was drawn
  });

  it('after "I paid it myself" the question names the creature and asks the number (remembered)', () => {
    const g = table(CARDS, [['Infil'], []], RECORDS, false);
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Infil'), pay: { self: true } } as never);
    const asked = settleAsk(g, (q) => (q.kind === 'number' ? 2 : true));
    expect(asked.join('\n')).toMatch(/Infil — how much mana was spent to cast Infil\?/);
    expect(asked.join('\n')).not.toMatch(/is it true/);
    expect(g.snap.overlay.castOf?.[g.field('Infil')[0]]?.manaSpent).toBe(2);
    expect(conditionWords({ kind: 'compare', left: { ref: 'mana_spent_to_cast', of: { quantifier: 'that' } }, op: '==', right: 0 } as never)).toMatch(/the mana spent to cast it/);
  });
});

describe('messages that were missing', () => {
  it('impulse exile: the table is told who may cast which card this turn, and it is in the "you may cast" bar (Ragavan)', () => {
    const g = table(CARDS, [['Monkey'], ['Rock']], RECORDS, false);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Monkey')], to: 'battlefield' }, { type: 'move', seat: 1, iids: [g.hand('Rock', 1)], to: 'library', where: 'top' } as never);
    g.act({ kind: 'start' });
    throughCombat(g, 'Monkey');
    expect(g.snap.notes.join('\n')).toMatch(/Monkey: Gabo may cast Rock this turn \(Ana's card\)/);
    const rock = g.t.players[1].zones.exile[0];
    expect(playableElsewhere(g.t, 0, g.behaviourOf)).toEqual([expect.objectContaining({ iid: rock, mode: 'cast', until: 'end_of_turn', holder: 1 })]);
  });

  it('"you may play one of those cards": the second is refused because the one play was used (Nashi)', () => {
    const g = table(CARDS, [['Sage', 'Pebble'], ['Rock']], RECORDS, false);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Sage')], to: 'battlefield' }, { type: 'move', seat: 1, iids: [g.hand('Rock', 1)], to: 'library', where: 'top' } as never, { type: 'move', seat: 0, iids: [g.hand('Pebble')], to: 'library', where: 'top' } as never);
    g.act({ kind: 'start' });
    throughCombat(g, 'Sage');
    expect(g.snap.notes.join('\n')).toMatch(/Sage: Gabo may play one of .* this turn .*, paying life equal to its mana value/);
    const theirs = g.t.players[1].zones.exile[0];
    const mine = g.t.players[0].zones.exile[0];
    g.act({ kind: 'cast', seat: 0, iid: theirs, pay: { self: true } } as never);
    settleAsk(g);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: mine, pay: { self: true } } as never)).toMatch(/Pebble: Sage let you play only one of those cards, and that one play was already used/);
  });

  it('"can\'t be blocked except by creatures with haste": said in the effect, the block refusal and on the card (Gingerbrute)', () => {
    const g = table(CARDS, [['Ginger'], ['Ogre']], RECORDS, false);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Ginger')], to: 'battlefield' }, { type: 'move', seat: 1, iids: [g.hand('Ogre', 1)], to: 'battlefield' });
    g.act({ kind: 'start' });
    const ginger = g.field('Ginger')[0];
    g.act({ kind: 'activate', seat: 0, iid: ginger, index: 0, pay: { self: true } } as never);
    const rule = RECORDS.Ginger.faces[0].abilities[0];
    expect(rule.kind === 'activated' ? effectWords(rule.effects[0]) : '').toBe("this can't be blocked except by creatures with haste this turn");
    settleAsk(g);
    expect(layeredLines(g.t, ginger, { overlay: g.snap.overlay, behaviourOf: g.behaviourOf }, 0).map((l) => l.text)).toContain("Can't be blocked except by creatures with haste");
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: ginger, defender: 1 }] } as never);
    // Why the Ogre can't block it (the block question's greyed reason, a block dragged by hand).
    const why = blockRestriction({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, g.field('Ogre', 1)[0], ginger);
    expect(why).toMatch(/Ginger can't be blocked except by creatures with haste, and Ogre has no haste/);
  });
});

describe('combat damage', () => {
  it('nobody deals combat damage: no "Combat damage: none" question', () => {
    const g = table(CARDS, [['Nobody'], []], RECORDS, false);
    g.put(0, 'Nobody');
    g.act({ kind: 'start' });
    const asked = throughCombat(g, 'Nobody');
    expect(asked.join('\n')).not.toMatch(/Combat damage/);
    expect(g.t.step).toBe('main2');
  });
});

describe('Arena of Glory (601.2h)', () => {
  it('exerted mana from the pool plus a land on the pay sheet: the creature gains haste', () => {
    const g = table(CARDS, [['Arena', 'Runner', 'Mountain', 'Mountain'], []], RECORDS, false);
    g.put(0, 'Arena', 'Mountain', 'Mountain');
    g.act({ kind: 'start' });
    const [m1, m2] = g.field('Mountain');
    g.act({ kind: 'activate', seat: 0, iid: g.field('Arena')[0], index: 1, pay: { sources: [{ iid: m1, index: 0 }] } } as never);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Runner'), pay: { sources: [{ iid: m2, index: 0 }] } } as never);
    settleAsk(g);
    expect(chars(g, g.field('Runner')[0])?.keywords).toContain('haste');
    expect(g.snap.notes.join('\n')).not.toMatch(/by hand/);
  });
});

describe('the computer checks for a legal target first (601.2c, 602.2b)', () => {
  it('no artifact to destroy: it does not cast "destroy target artifact"', () => {
    const g = table(CARDS, [['Smash', 'Mountain'], ['Ogre']], RECORDS, false);
    g.put(0, 'Mountain');
    setup(g, { type: 'move', seat: 1, iids: [g.hand('Ogre', 1)], to: 'battlefield' });
    g.act({ kind: 'start', flow: 'auto' } as never);
    const p = new AiPlayer(0, g.behaviourOf);
    const a = p.decide(viewFor(g.t, 0));
    expect(a).not.toMatchObject({ kind: 'cast', iid: g.hand('Smash') });
  });

  it('no 1/1 creature: it does not activate "target 1/1 creature gets +1/+2" (Pendelhaven); with one, it does', () => {
    const g = table(CARDS, [['Haven', 'Bear'], []], RECORDS, false);
    g.put(0, 'Haven', 'Bear');
    g.act({ kind: 'start', flow: 'auto' } as never);
    const haven = g.field('Haven')[0];
    const tries = (t: LiveTable) => { const p = new AiPlayer(0, t.behaviourOf); const out: unknown[] = []; for (let i = 0; i < 3; i++) { const a = p.decide(viewFor(t.t, 0)); out.push(a); if (!a || a.kind !== 'activate') break; p.noteRefusal(`act:${a.iid}:${a.index}`, t.t.turn); } return out; };
    expect(tries(g)).not.toContainEqual(expect.objectContaining({ kind: 'activate', iid: haven }));
    // With one: not in a main phase, where the boost does nothing, but once the 1/1 is blocked and it wins the fight.
    const h = table(CARDS, [['Haven', 'Elf'], ['Bear']], RECORDS, false);
    h.put(0, 'Haven', 'Elf'); h.put(1, 'Bear');
    h.act({ kind: 'start', flow: 'auto' } as never);
    expect(tries(h)).not.toContainEqual(expect.objectContaining({ kind: 'activate' }));
    const [elf] = h.field('Elf'), [bear] = h.field('Bear', 1);
    for (let i = 0; i < 40 && !(h.t.step === 'declare_blockers' && h.snap.stack.priority === 0 && !h.snap.pending); i++) {
      const q = h.snap.pending;
      const seat = q?.seat ?? h.snap.stack.priority ?? 0;
      h.act(q ? { kind: 'answer', seat, answer: seat ? (/block/i.test(q.text ?? '') ? [bear] : true) : [elf] } as never : { kind: 'pass', seat } as never);
    }
    expect(h.t.step).toBe('declare_blockers');
    expect(tries(h)).toContainEqual(expect.objectContaining({ kind: 'activate', iid: h.field('Haven')[0] }));
  });
});

describe('the card reader: hands (COUNCIL 18k)', () => {
  it('reads "look at target opponent\'s hand" and "target player reveals their hand"', () => {
    expect(readEffect("Look at target opponent's hand")).toEqual({ kind: 'look_at', who: 'you', what: 'hand', of: 'target_opponent' });
    expect(readEffect("Look at target player's hand.")).toEqual({ kind: 'look_at', who: 'you', what: 'hand', of: 'target_player' });
    expect(readEffect('Target player reveals their hand')).toEqual({ kind: 'reveal', who: 'target_player', what: 'hand' });
    expect(readEffect('Each opponent reveals their hand.')).toEqual({ kind: 'reveal', who: 'each_opponent', what: 'hand' });
  });

  it('a card with no record plays from the reading: the look is asked of the caster only; the reveal shows the hand', () => {
    const g = table(CARDS, [['Peek', 'Show'], ['Rock', 'Ogre']], {}, false);
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Peek'), pay: { self: true } } as never);
    const looked: Q[] = [];
    settleAsk(g, (q) => { looked.push(q); return q.kind === 'choose_objects' ? q.among.slice(0, 1) : q.kind === 'dig' ? { top: [], away: [] } : true; });
    expect(looked.some((q) => q.kind === 'dig' && q.seat === 0 && /look at Ana's hand/.test(q.text))).toBe(true);
    expect(g.snap.notes.join('\n')).not.toMatch(/by hand/);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Show'), pay: { self: true } } as never);
    settleAsk(g, (q) => (q.kind === 'choose_objects' ? q.among.filter((x) => x === 'p1').slice(0, 1) : true));
    expect(g.log.some((e) => e.type === 'reveal' && e.seat === 1)).toBe(true);
  });
});
