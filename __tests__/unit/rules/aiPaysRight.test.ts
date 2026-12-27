/**
 * Payments the stability games caught the computer getting wrong: mana that would kill it, and optional costs it
 * has no mana for. Made-up cards.
 */
import { viewFor } from '@/game/view';
import { AiPlayer } from '@/rules/ai/player';
import type { CardBehaviour } from '@/rules/behaviour/types';
import type { RulesAction } from '@/rules/engine/live';
import { BASE, LiveTable, rec, setup, type CardSpec } from './newDecksHelpers';

const CARDS: Record<string, CardSpec> = {
  ...BASE,
  'Biting Tomb': ['Land', '', undefined, 0],
  Troll: ['Creature — Troll', '', ['5', '5'], 2, '{2}'],
  Recruits: ['Creature — Soldier', '', ['3', '3'], 1, '{R}'],
  Litter: ['Creature — Rat', '', ['3', '3'], 1, '{R}'],
  Porch: ['Enchantment', ''],
  Coin: ['Artifact', '', undefined, 0, '{0}'],
  Bargain: ['Instant', '', undefined, 2, '{1}{R}'],
  Rally: ['Sorcery', '', undefined, 1, '{R}'],
  Wastes: ['Land', '', undefined, 0],
  Prism: ['Artifact', '', undefined, 0, '{0}'],
  Chimera: ['Creature — Chimera', '', ['4', '4'], 3, '{W}{U}{G}'],
  Ox: ['Creature — Ox', '', ['4', '4'], 3, '{2}{G}'],
  'Double Rally': ['Sorcery', '', undefined, 1, '{1}'],
};
const RECORDS: Record<string, CardBehaviour> = {
  'Biting Tomb': rec('Biting Tomb', [{ kind: 'activated', isManaAbility: true, costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{C}', '{C}'] }, { kind: 'damage', to: 'you', amount: 2 }] }] as never),
  Recruits: rec('Recruits', [{ kind: 'keyword', name: 'squad', param: '{1}' }] as never),
  Porch: rec('Porch', [{ kind: 'static', effect: { kind: 'play_from', who: 'you', what: { quantifier: 'a', types: ['creature'], noun: 'spell' }, zone: 'library_top', mode: 'cast', oncePerTurn: true } }, { kind: 'static', effect: { kind: 'top_revealed', who: 'you' } }] as never),
  Coin: rec('Coin', [{ kind: 'activated', isManaAbility: true, costs: [{ kind: 'tap' }, { kind: 'sacrifice', what: { quantifier: 'this' } }], effects: [{ kind: 'add_mana', produces: ['{R}'] }] }] as never),
  Bargain: rec('Bargain', [{ kind: 'spell', additionalCosts: [{ kind: 'sacrifice', what: { quantifier: 'a', types: ['artifact'], noun: 'permanent' } }], effects: [{ kind: 'draw', who: 'you', amount: 2 }] }] as never),
  Rally: rec('Rally', [{ kind: 'keyword', name: 'escalate', param: '{1}' }, { kind: 'spell', effects: [{ kind: 'choose_modes', min: 1, max: 2, modes: [[{ kind: 'lose_life', who: 'each_opponent', amount: 3 }], [{ kind: 'draw', who: 'you', amount: 1 }]] }] }] as never),
  'Double Rally': rec('Double Rally', [{ kind: 'keyword', name: 'escalate', param: '{R}{R}' }, { kind: 'spell', effects: [{ kind: 'choose_modes', min: 1, max: 2, modes: [[{ kind: 'lose_life', who: 'each_opponent', amount: 3 }], [{ kind: 'draw', who: 'you', amount: 1 }]] }] }] as never),
  Wastes: rec('Wastes', [{ kind: 'activated', isManaAbility: true, costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{C}'] }] }] as never),
  Prism: rec('Prism', [{ kind: 'activated', isManaAbility: true, costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: [], amount: 3, choice: 'any_one_color' }] }] as never),
  Litter: rec('Litter', [{ kind: 'keyword', name: 'offspring', param: '{1}' }] as never),
};
const table = (hand: string[], field: string[], life = 40) => {
  const g = new LiveTable(CARDS, [[...hand, ...field], ['Bear']], RECORDS).put(0, ...field);
  if (life !== 40) setup(g, { type: 'life', seat: 0, target: 0, delta: life - 40 } as never);
  g.act({ kind: 'start' });
  return g;
};
/** The computer plays until it passes; every action it takes has to be accepted (`act` throws on a refusal). */
function plays(g: LiveTable): RulesAction[] {
  const ai = new AiPlayer(0, g.behaviourOf), done: RulesAction[] = [];
  for (let i = 0; i < 15; i++) {
    const seat = g.snap.pending?.seat ?? g.snap.stack.priority;
    if (seat !== 0) { if (seat === null) break; g.act({ kind: 'pass', seat }); continue; }
    const a = ai.decide(viewFor(g.t, 0)) as RulesAction | null;
    if (!a || (a.kind === 'pass' && !g.snap.stack.items.length) || a.kind === 'advance') break;
    done.push(a);
    g.act(a);
  }
  return done;
}

describe('a land that deals 2 damage as it is tapped for mana', () => {
  it('is used with life to spare', () => {
    const g = table(['Troll'], ['Biting Tomb']);
    plays(g);
    expect(g.field('Troll')).toHaveLength(1);
    expect(g.t.players[0].life).toBe(38);
  });
  it.each([1, 2])('is left alone at %i life', (life) => {
    const g = table(['Troll'], ['Biting Tomb'], life);
    expect(plays(g)).toEqual([]);
    expect(g.t.players[0].life).toBe(life);
  });
  it('two of them at 3 life: one is as much as it can take', () => {
    const g = table(['Troll', 'Troll'], ['Biting Tomb', 'Biting Tomb'], 3);
    plays(g);
    expect(g.field('Troll')).toHaveLength(1);
    expect(g.t.players[0].life).toBe(1);
  });
});

describe('an optional cost is paid only with mana for both', () => {
  it.each([[1, 1], [2, 2], [3, 3]])('squad with %i lands: %i of them on the table', (lands, n) => {
    const g = table(['Recruits'], Array(lands).fill('Mountain'));
    plays(g);
    expect(g.field('Recruits')).toHaveLength(n);
  });
  it.each([[1, 1], [2, 2]])('offspring with %i lands: %i creatures', (lands, n) => {
    const g = table(['Litter'], Array(lands).fill('Mountain'));
    plays(g);
    expect(g.t.players[0].zones.battlefield.length - lands).toBe(n);
  });
  it.each([[1, 1], [2, 2]])('escalate with %i lands: %i modes', (lands, n) => {
    const g = table(['Rally'], Array(lands).fill('Mountain'));
    const answers = plays(g).flatMap((a) => (a.kind === 'answer' ? [a.answer] : []));
    expect(answers).toEqual([['0', '1'].slice(0, n)]);
  });
  it('escalate chooses its lands for both modes at once ({1}, and {R}{R} for the second)', () => {
    const g = table(['Double Rally'], ['Wastes', 'Mountain', 'Mountain']);
    const answers = plays(g).flatMap((a) => (a.kind === 'answer' ? [a.answer] : []));
    expect(answers).toEqual([['0', '1']]);
  });
});

describe('three mana of any one color are all of one color (106.1b)', () => {
  it('they do not pay {W}{U}{G}: it is not begun', () => {
    const g = table(['Chimera'], ['Prism']);
    expect(plays(g)).toEqual([]);
    expect(g.t.players[0].zones.hand).toHaveLength(1);
  });
  it('they pay {2}{G}', () => {
    const g = table(['Ox'], ['Prism']);
    plays(g);
    expect(g.field('Ox')).toHaveLength(1);
  });
});

describe('a spell that asks for a sacrifice is not paid for with it', () => {
  it('two coins and no land: it is not cast (nothing would be left to sacrifice)', () => {
    const g = table(['Bargain'], ['Coin', 'Coin']);
    expect(plays(g).filter((a) => a.kind === 'cast')).toEqual([]);
    expect(g.field('Coin')).toHaveLength(2);
  });
  it('two lands and a coin: the lands pay', () => {
    const g = table(['Bargain'], ['Mountain', 'Mountain', 'Coin']);
    // (Which plays are refused, `act` would throw.)
    const cast = plays(g).find((a) => a.kind === 'cast');
    expect(cast).toBeTruthy();
    expect(JSON.stringify(cast)).not.toContain(g.t.players[0].zones.battlefield.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Coin') ?? 'no coin');
  });
});

describe('"once each turn, you may cast a creature from the top of your library"', () => {
  it.each([[1, 1], [2, 2]])('%i of them on the table: it casts %i of the three on top, and asks no more', (porches, n) => {
    const g = table(['Bear', 'Bear', 'Bear'], [...Array(porches).fill('Porch'), ...Array(8).fill('Mountain'), ...Array(8).fill('Forest')]);
    setup(g, { type: 'move', seat: 0, iids: [...g.t.players[0].zones.hand], to: 'library' } as never);
    const top = g.t.players[0].zones.library[0];
    expect(g.t.defs[g.t.cards[top].defId].name).toBe('Bear');
    plays(g);
    expect(g.field('Bear')).toHaveLength(n);
  });
});

describe('"pay {W} and tap four untapped creatures with flying" instead of the mana cost (118.10, 601.2h)', () => {
  const HOST = { kind: 'static', zone: 'stack', effect: { kind: 'alt_cost', costs: [{ kind: 'mana', mana: '{W}' }, { kind: 'tap_other', what: { quantifier: 'a', count: 4, types: ['creature'], hasKeyword: 'flying', is: ['untapped'], controller: 'you' } }] } };
  const cards: Record<string, CardSpec> = { ...BASE, Seraph: ['Creature — Angel', 'Flying', ['7', '7'], 7, '{5}{W}{W}'], Dove: ['Creature — Bird', 'Flying', ['1', '1'], 1, '{W}'], Bright: ['Creature — Bird', 'Flying', ['1', '1'], 1, '{W}'] };
  const kw = { kind: 'keyword', name: 'flying' };
  const records = {
    Seraph: rec('Seraph', [kw, HOST] as never), Dove: rec('Dove', [kw] as never),
    Bright: rec('Bright', [kw, { kind: 'activated', isManaAbility: true, costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{W}'] }] }] as never),
  };
  const run = (doves: number) => {
    const field = ['Bright', ...Array(doves).fill('Dove')];
    const g = new LiveTable(cards, [['Seraph', ...field], ['Bear']], records).put(0, ...field);
    g.act({ kind: 'start' });
    plays(g);
    return g.field('Seraph').length;
  };
  it('the creature tapped for the {W} is not one of the four', () => {
    expect(run(3)).toBe(0);
    expect(run(4)).toBe(1);
  });
});
