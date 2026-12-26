/**
 * Play council (docs/PLAY_COUNCIL.md): what the judges of simulated games found, each as a
 * phone-path test with made-up cards.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { choiceOptions } from '@/rules/stack/resolve';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)', undefined, 0],
  Swamp: ['Basic Land — Swamp', '({T}: Add {B}.)', undefined, 0],
  Coin: ['Artifact', '{T}, Sacrifice this artifact: Add one mana of any color.', undefined, 0],
  'Brass Idol': ['Artifact', '', undefined, 2, '{2}'],
  'Tin Idol': ['Artifact', '', undefined, 1, '{1}'],
  Ogre: ['Creature — Ogre', '', ['3', '3']],
  Wolf: ['Creature — Wolf', '', ['2', '2']],
  'Forge Drake': ['Creature — Drake', 'Flying', ['2', '2']],
  'Grim Bargain': ['Instant', 'As an additional cost to cast this spell, sacrifice an artifact or creature.\nDraw two cards.', undefined, 2, '{1}{B}'],
};

const names = (g: LiveTable, ids: string[]) => ids.map((i) => g.t.defs[g.t.cards[i].defId].name).sort();

describe('PC-01: a mana source sacrificed for its mana is not also the sacrifice of an additional cost (601.2g-h)', () => {
  const sources = (g: LiveTable) => [{ iid: g.field('Swamp')[0], index: 0 }, { iid: g.field('Coin')[0], index: 0 }];

  it('with one other artifact: that one is sacrificed, the spell is cast, nothing is refused', () => {
    const g = new LiveTable(CARDS, [['Swamp', 'Coin', 'Brass Idol', 'Grim Bargain']]).put(0, 'Swamp', 'Coin', 'Brass Idol').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Grim Bargain'), pay: { sources: sources(g) } });
    expect(g.question).toBeUndefined();
    expect(g.stackNames()).toEqual(['Grim Bargain']);
    expect(names(g, g.t.players[0].zones.graveyard)).toEqual(['Brass Idol', 'Coin']);
  });

  it('with two other artifacts: the question offers those two, not the Coin being spent', () => {
    const g = new LiveTable(CARDS, [['Swamp', 'Coin', 'Brass Idol', 'Tin Idol', 'Grim Bargain']]).put(0, 'Swamp', 'Coin', 'Brass Idol', 'Tin Idol').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Grim Bargain'), pay: { sources: sources(g) } });
    const q = g.question;
    expect(q?.kind).toBe('choose_objects');
    if (q?.kind !== 'choose_objects') return;
    expect(names(g, q.among)).toEqual(['Brass Idol', 'Tin Idol']);
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Tin Idol')[0]] });
    expect(g.stackNames()).toEqual(['Grim Bargain']);
    expect(names(g, g.t.players[0].zones.graveyard)).toEqual(['Coin', 'Tin Idol']);
  });

  it('a Coin that is not being spent can still be the sacrifice', () => {
    const g = new LiveTable(CARDS, [['Swamp', 'Forest', 'Coin', 'Grim Bargain']]).put(0, 'Swamp', 'Forest', 'Coin').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Grim Bargain'), pay: { sources: [{ iid: g.field('Swamp')[0], index: 0 }, { iid: g.field('Forest')[0], index: 0 }] } });
    expect(g.stackNames()).toEqual(['Grim Bargain']);
    expect(names(g, g.t.players[0].zones.graveyard)).toEqual(['Coin']);
  });
});

const record = (name: string, abilities: unknown[]) => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
/** Pass until something is asked. */
function toQuestion(g: LiveTable) {
  for (let i = 0; i < 30 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
}
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
/** Answer everything by default until main 2 (damage dealt). */
function finish(g: LiveTable) {
  for (let i = 0; i < 40 && g.t.step !== 'main2'; i++) {
    const q = g.question;
    if (q) answer(g, q.kind === 'choose_objects' ? [] : q.kind === 'divide' ? q.preset : q.kind === 'pay' ? true : 0);
    else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  }
}

describe('PC-03: "creatures attacking your opponents have double strike" reaches every such attacker (613.1f, 702.4)', () => {
  /** A Drake whose static gives double strike to each creature attacking an opponent of its controller. */
  const RECORDS = { 'Forge Drake': record('Forge Drake', [{ kind: 'keyword', name: 'flying' }, { kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', types: ['creature'], attackingWhom: 'opponent' }, keywords: ['double strike'], layer: '6' } }]) };

  it("my attackers strike twice at an opponent; the Drake at home doesn't need to attack", () => {
    const g = new LiveTable(CARDS, [['Forge Drake', 'Ogre', 'Wolf'], []], RECORDS).put(0, 'Forge Drake', 'Ogre', 'Wolf').act({ kind: 'start' });
    toQuestion(g);
    answer(g, [...g.field('Ogre'), ...g.field('Wolf')]);
    finish(g);
    expect(g.t.players[1].life).toBe(40 - 2 * 3 - 2 * 2);
  });

  it("an opponent's creature attacking ME gets nothing from my Drake", () => {
    const g = new LiveTable(CARDS, [['Ogre'], ['Forge Drake']], RECORDS).put(0, 'Ogre').put(1, 'Forge Drake').act({ kind: 'start' });
    toQuestion(g);
    answer(g, g.field('Ogre'));
    finish(g);
    expect(g.t.players[1].life).toBe(40 - 3);
  });

  it("at a table of three, another player's creature attacking my other opponent has it too", () => {
    const g = new LiveTable(CARDS, [['Ogre'], ['Forge Drake'], []], RECORDS).put(0, 'Ogre').put(1, 'Forge Drake').act({ kind: 'start' });
    toQuestion(g);
    answer(g, g.field('Ogre'));
    // Whom: the third player (seat 2), an opponent of the Drake's controller.
    const q = g.question;
    if (q?.kind === 'choose_option') answer(g, q.options.findIndex((o) => /Cara/.test(o)));
    finish(g);
    expect(g.t.players[2].life).toBe(40 - 2 * 3);
    expect(g.t.players[1].life).toBe(40);
  });
});

describe('PC-04: "choose a creature type" offers creature types, all of them (205.3m)', () => {
  const TYPED: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', '({T}: Add {G}.)', undefined, 0],
    'Tin Golem': ['Artifact Creature — Equipment Golem', '', ['1', '1']],
    'Old Saint': ['Legendary Enchantment Creature — Human Cleric', '', ['1', '1']],
    'Grove Path': ['Creature — Elf Druid // Land', '', ['1', '1']],
    'War Chant': ['Kindred Instant — Goblin', ''],
    'Snack Cart': ['Artifact — Food Vehicle', ''],
  };
  const g = new LiveTable(TYPED, [['Tin Golem', 'Old Saint', 'Grove Path', 'War Chant', 'Snack Cart']]);
  const options = choiceOptions(g.t, 'creature_type', 0);

  it('no card types, supertypes, artifact types or "//"', () => {
    for (const no of ['//', 'Land', 'Legendary', 'Creature', 'Enchantment', 'Equipment', 'Food', 'Vehicle', 'Artifact', 'Kindred', 'Instant']) expect(options).not.toContain(no);
  });
  it("the table's own types come first, in alphabetical order", () => {
    expect(options.slice(0, 6)).toEqual(['Cleric', 'Druid', 'Elf', 'Goblin', 'Golem', 'Human']);
  });
  it('types on no card here can still be named, once each', () => {
    for (const yes of ['Zombie', 'Merfolk', 'Sliver', 'Time Lord']) expect(options).toContain(yes);
    expect(new Set(options).size).toBe(options.length);
  });
});

describe("PC-05: \"enters with counters equal to this creature's toughness\" doesn't count the entering lord's own bonus (614.12)", () => {
  const ELVES: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', '({T}: Add {G}.)', undefined, 0],
    Weaver: ['Creature — Elf Noble', '', ['2', '3'], 3, '{2}{G}'],
    'Elf Lord': ['Creature — Elf Druid', 'Other Elf creatures you control get +1/+1.', ['2', '2'], 3, '{1}{G}{G}'],
    Ogre: ['Creature — Ogre', '', ['3', '3'], 3, '{2}{G}'],
  };
  const RECORDS = { Weaver: record('Weaver', [{ kind: 'replacement', effect: { kind: 'enters_with_counters', what: { quantifier: 'another_each', controller: 'you', types: ['creature'] }, counter: '+1/+1', amount: { stat: 'toughness', of: { quantifier: 'this' } } } }]) };
  const drain = (g: LiveTable) => { for (let i = 0; i < 20 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); };

  it('the lord enters with 3 counters (the Weaver is 2/3 until the lord is there), and then the Weaver is 3/4', () => {
    const g = new LiveTable(ELVES, [['Weaver', 'Elf Lord', 'Ogre']], RECORDS).put(0, 'Weaver').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Elf Lord'), pay: { self: true } });
    drain(g);
    const lord = g.field('Elf Lord')[0];
    expect(g.t.cards[lord].counters['+1/+1']).toBe(3);
    // The next creature sees the Weaver's toughness with the lord's bonus: 4.
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Ogre'), pay: { self: true } });
    drain(g);
    expect(g.t.cards[g.field('Ogre')[0]].counters['+1/+1']).toBe(4);
  });
});

describe('PC-06: a goaded creature is never offered its goader while it could attack somebody else (701.15b, 508.1d)', () => {
  /** A made-up creature: for as long as it is there, its controller's opponents' creatures are goaded. */
  const CARDS6 = { ...CARDS, Taunter: ['Creature — Human', '', ['1', '4']] as CardSpec };
  const RECORDS = { Taunter: record('Taunter', [{ kind: 'static', effect: { kind: 'goaded', what: { quantifier: 'each', types: ['creature'], controller: 'opponent' } } }]) };

  it('at a table of three: "attack whom?" leaves the goader out, and the first question says why', () => {
    const g = new LiveTable(CARDS6, [['Ogre', 'Wolf'], ['Taunter'], []], RECORDS).put(0, 'Ogre', 'Wolf').put(1, 'Taunter').act({ kind: 'start' });
    toQuestion(g);
    const goader = g.t.players[1].name;
    expect(g.question?.text).toContain(`must attack a player other than ${goader} if able`);
    answer(g, [...g.field('Ogre'), ...g.field('Wolf')]);
    // One player left to attack together: no question offers Beto, nothing is refused.
    const q = g.question;
    if (q?.kind === 'choose_option') { expect(q.options.join('|')).not.toContain(goader); expect(q.text).not.toMatch(/Not allowed/); answer(g, 0); }
    finish(g);
    expect(g.t.players[2].life).toBe(40 - 3 - 2);
    expect(g.t.players[1].life).toBe(40);
    expect(g.snap.notes.join('\n')).not.toMatch(/set the way the rules require/);
  });

  it('one goaded creature alone goes at the other player without asking', () => {
    const g = new LiveTable(CARDS6, [['Ogre'], ['Taunter'], []], RECORDS).put(0, 'Ogre').put(1, 'Taunter').act({ kind: 'start' });
    toQuestion(g);
    answer(g, g.field('Ogre'));
    expect(g.question?.kind === 'choose_option' && /attacks whom/.test(g.question.text)).toBe(false);
    finish(g);
    expect(g.t.players[2].life).toBe(37);
  });

  it('with the goader as the only opponent, it may attack the goader (701.15b)', () => {
    const g = new LiveTable(CARDS6, [['Ogre'], ['Taunter']], RECORDS).put(0, 'Ogre').put(1, 'Taunter').act({ kind: 'start' });
    toQuestion(g);
    answer(g, g.field('Ogre'));
    finish(g);
    expect(g.t.players[1].life).toBe(37);
  });
});

describe('PC-07: "you may play that card until your next end step" is over when that end step begins (611.2b, 513.1)', () => {
  const CARDS7 = { ...CARDS, Seer: ['Creature — Human', '', ['1', '1']] as CardSpec };
  /** A made-up creature: {T}: exile the top card of your library; you may play it until your next end step. */
  const RECORDS = { Seer: record('Seer', [{ kind: 'activated', isManaAbility: false, costs: [{ kind: 'tap' }], effects: [{ kind: 'impulse', who: 'you', from: 'you', amount: 1, mode: 'play', until: 'until_your_next_end_step' }] }]) };
  const grants = (g: LiveTable) => (g.snap.overlay.mayPlay ?? []).flatMap((m) => m.iids);

  it('playable in the main phase it was exiled in; gone once the end step begins, and still gone next turn', () => {
    const g = new LiveTable(CARDS7, [['Seer'], []], RECORDS).put(0, 'Seer').act({ kind: 'start' });
    for (let i = 0; i < 20 && g.t.step !== 'main1'; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Seer')[0], index: 0 } as never);
    for (let i = 0; i < 6 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(grants(g)).toHaveLength(1);
    for (let i = 0; i < 40 && g.t.step !== 'end'; i++) {
      const q = g.question;
      if (q) answer(g, q.kind === 'choose_objects' ? [] : 0); else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(g.t.step).toBe('end');
    expect(grants(g)).toHaveLength(0);
  });

  it('exiled during the end step itself: it lasts until the NEXT end step of that player', () => {
    const g = new LiveTable(CARDS7, [['Seer'], []], RECORDS).put(0, 'Seer').act({ kind: 'start' });
    for (let i = 0; i < 40 && g.t.step !== 'end'; i++) {
      const q = g.question;
      if (q) answer(g, q.kind === 'choose_objects' ? [] : 0); else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    g.act({ kind: 'activate', seat: 0, iid: g.field('Seer')[0], index: 0 } as never);
    for (let i = 0; i < 6 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(grants(g)).toHaveLength(1);
    // Through the other player's whole turn (their end step is not "your" end step) into my next main phase.
    for (let i = 0; i < 80 && !(g.t.activeSeat === 0 && g.t.turn > 1 && g.t.step === 'main1'); i++) {
      const q = g.question;
      if (q) answer(g, q.kind === 'choose_objects' ? [] : 0); else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect([g.t.activeSeat, g.t.turn > 1]).toEqual([0, true]);
    expect(grants(g)).toHaveLength(1);
  });
});

describe('PC-11: a transforming card whose back is a land is not a land card in hand (712.8a, 305.1)', () => {
  it('playing it as a land is refused for that reason; a modal card with a land back is played', () => {
    const g = new LiveTable({ ...CARDS, Drill: ['Artifact', '', undefined, 2, '{2}'], Gate: ['Sorcery', 'Draw a card.', undefined, 2, '{1}{G}'] }, [['Drill', 'Gate']]);
    // Give the two cards their back faces: the Drill transforms into a land; the Gate is modal with a land back.
    const withFaces = (name: string, back: { name: string; typeLine: string; oracleText: string }, frontText: string) => {
      const id = g.t.cards[g.hand(name)].defId, d = g.t.defs[id];
      g.t = { ...g.t, defs: { ...g.t.defs, [id]: { ...d, faces: [{ name, typeLine: d.typeLine, oracleText: frontText, imageNormal: null, imageSmall: null }, { ...back, imageNormal: null, imageSmall: null }] } } } as never;
    };
    withFaces('Drill', { name: 'Deep Rift', typeLine: 'Land', oracleText: '(Transforms from Drill.)\n{T}: Add {R}.' }, '{T}: Transform this artifact.');
    withFaces('Gate', { name: 'Gate Field', typeLine: 'Land', oracleText: '{T}: Add {G}.' }, 'Draw a card.');
    g.act({ kind: 'start' });
    for (let i = 0; i < 20 && g.t.step !== 'main1'; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.refusal({ kind: 'play_land', seat: 0, iid: g.hand('Drill') })).toMatch(/712\.8a/);
    expect(g.refusal({ kind: 'play_land', seat: 0, iid: g.hand('Gate') })).toBeNull();
  });
});

describe('PC-17: two commanders die at once: the active player is asked about the command zone first (101.4, 903.9a)', () => {
  it("on Ana's turn her Wolf and Gabo's blocking Wolf trade: Ana is asked, then Gabo", () => {
    const g = new LiveTable(CARDS, [['Wolf'], ['Wolf']]).put(0, 'Wolf').put(1, 'Wolf');
    const [mine] = g.field('Wolf', 0), [hers] = g.field('Wolf', 1);
    g.t = { ...g.t, cards: { ...g.t.cards, [mine]: { ...g.t.cards[mine], commander: true }, [hers]: { ...g.t.cards[hers], commander: true } } };
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' } as never);
    const asked: number[] = [];
    for (let i = 0; i < 60 && asked.length < 2 && g.t.turn < 3; i++) {
      const q = g.question;
      if (!q) { g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); continue; }
      if (q.kind === 'may' && /command zone/.test(q.text)) { asked.push(q.seat); answer(g, true); }
      else if (q.kind === 'choose_objects') answer(g, g.t.activeSeat === 1 && q.seat === 1 ? [hers] : q.seat === 0 && q.among.includes(mine) ? [mine] : []);
      else answer(g, q.kind === 'divide' ? q.preset : q.kind === 'pay' ? true : 0);
    }
    expect(asked).toEqual([1, 0]);
  });
});

describe('PC-20: no combat damage is assigned to a player who has left the game (800.4e)', () => {
  it('a double striker kills in the first-strike step; the regular step deals that player nothing more', () => {
    const cards = { ...CARDS, Duelist: ['Creature — Human', 'Double strike', ['3', '3']] as CardSpec };
    const g = new LiveTable(cards, [['Duelist'], [], []]).put(0, 'Duelist');
    g.t = { ...g.t, players: g.t.players.map((p) => (p.seat === 1 ? { ...p, life: 2 } : p)) };
    g.act({ kind: 'start' });
    toQuestion(g);
    answer(g, g.field('Duelist'));
    const q = g.question;
    if (q?.kind === 'choose_option') answer(g, q.options.findIndex((o) => o.includes(g.t.players[1].name)));
    finish(g);
    expect(g.t.players[1].lost).toBeTruthy();
    expect(g.t.players[1].life).toBe(2 - 3);
  });
});
