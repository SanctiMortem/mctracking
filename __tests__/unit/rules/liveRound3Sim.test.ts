/**
 * Round 3 of the judge simulation (17 four-player games with the pod's decks): each thing the
 * referee flagged, as a phone-path test with made-up cards.
 */
import { parseCost, sourcesCover, suggestSources, type ManaSource } from '@/rules/engine/mana';
import type { Question } from '@/rules/stack/resolve';
import { JudgeTable, type Spec } from './judgeSimTable';
import { LiveTable, type CardSpec } from './liveTable';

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
