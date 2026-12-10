/**
 * Play council (docs/PLAY_COUNCIL.md): what the judges of simulated games found, each as a
 * phone-path test with made-up cards.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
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
