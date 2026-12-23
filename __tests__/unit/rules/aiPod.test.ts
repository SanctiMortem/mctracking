/**
 * The computer and Birthing Pod-style abilities ("{1}{G}, {T}, sacrifice a creature: search your library for a
 * creature card with mana value equal to 1 plus the sacrificed creature's, put it onto the battlefield"): it used
 * to never activate them (the cost gives up a real creature). Now it does, safely: it gives up its cheapest
 * non-commander creature, only for something that costs strictly more, once a turn; never its commander, never
 * with nothing else to give up. Made-up cards with a council-style record.
 */
import type { CardDef } from '@/game';
import { apply } from '@/game';
import { viewFor } from '@/game/view';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { AiPlayer } from '@/rules/ai/player';
import { aiStep } from '@/rules/ai/driver';
import { rngOf } from '@/rules/ai/types';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, typeLine: string, abilities: Ability[]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
const POD: Ability = {
  kind: 'activated', isManaAbility: false, timing: 'sorcery',
  costs: [{ kind: 'mana', mana: '{1}' }, { kind: 'tap' }, { kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'] } }],
  effects: [{ kind: 'search_library', who: 'you', what: { quantifier: 'a', noun: 'card', types: ['creature'], zone: 'library', controller: 'you', stat: { stat: 'mana_value', op: '==', value: { sum: [1, { stat: 'mana_value', of: { quantifier: 'that' } }] } } }, to: 'battlefield', shuffle: true }],
} as Ability;
const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Pod: ['Artifact', ''],
  Elf: ['Creature — Elf', '', ['1', '1'], 1, '{G}'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Wolf: ['Creature — Wolf', '', ['3', '3'], 3, '{2}{G}'],
  Boss: ['Legendary Creature — Elf', '', ['1', '1'], 1, '{G}'],
};
const toLibrary = (g: LiveTable, seat: number, ...cards: string[]) => { for (const n of [...cards].reverse()) { const e = { type: 'move' as const, seat, iids: [g.hand(n, seat)], to: 'library' as const, where: 'top' as const }; g.t = apply(g.t, e); g.log.push(e); } return g; };

/** The computer (seat 0) plays its main phase (seat 1 only passes) until it passes with nothing left to do; returns what it activated. */
function play(g: LiveTable) {
  const p = new AiPlayer(0, g.behaviourOf, { rng: rngOf(1) });
  const acts: string[] = [];
  for (let i = 0; i < 60; i++) {
    const s = g.snap;
    if (s.pending ? s.pending.seat === 1 : s.stack.priority === 1) { g.act({ kind: 'pass', seat: 1 }); continue; }
    const st = aiStep(g.t, 0, p, g.behaviourOf);
    if (!st) break;
    if (st.action?.kind === 'activate') acts.push(st.action.iid);
    for (const e of st.events) g.t = apply(g.t, e);
    if (st.action?.kind === 'pass' && !g.snap.stack.items.length && !g.snap.pending) break;
  }
  return acts;
}
const names = (g: LiveTable, zone: 'battlefield' | 'graveyard') => g.t.players[0].zones[zone].map((x) => g.t.defs[g.t.cards[x].defId].name).sort();

describe('Birthing Pod class: the computer', () => {
  it('gives up its cheapest creature (Elf, not the Bear) for one that costs 1 more, once a turn', () => {
    const g = toLibrary(new LiveTable(CARDS, [['Pod', 'Elf', 'Bear', 'Wolf', 'Forest', 'Forest'], []], { Pod: rec('Pod', 'Artifact', [POD]) }).put(0, 'Pod', 'Elf', 'Bear', 'Forest', 'Forest'), 0, 'Wolf');
    g.act({ kind: 'start' });
    const pod = g.field('Pod')[0];
    const acts = play(g);
    expect(acts.filter((x) => x === pod)).toHaveLength(1);
    // The cheapest one went: the Elf; the Bear stays (and no second activation this turn: the Pod is tapped anyway).
    expect(names(g, 'graveyard')).toContain('Elf');
    expect(names(g, 'battlefield')).toContain('Bear');
  });

  it('finds the better creature when the library has one (Bear → Wolf)', () => {
    const g = toLibrary(new LiveTable(CARDS, [['Pod', 'Bear', 'Wolf', 'Forest', 'Forest'], []], { Pod: rec('Pod', 'Artifact', [POD]) }).put(0, 'Pod', 'Bear', 'Forest', 'Forest'), 0, 'Wolf');
    g.act({ kind: 'start' });
    play(g);
    expect(names(g, 'battlefield')).toEqual(expect.arrayContaining(['Pod', 'Wolf']));
    expect(names(g, 'graveyard')).toEqual(['Bear']);
  });

  it('never its commander, and leaves the Pod alone with no other creature', () => {
    const g = new LiveTable(CARDS, [['Pod', 'Boss', 'Forest', 'Forest'], []], { Pod: rec('Pod', 'Artifact', [POD]) }).put(0, 'Pod', 'Boss', 'Forest', 'Forest');
    const boss = g.field('Boss')[0];
    g.t = { ...g.t, cards: { ...g.t.cards, [boss]: { ...g.t.cards[boss], commander: true } } };
    g.act({ kind: 'start' });
    const a = new AiPlayer(0, g.behaviourOf, { rng: rngOf(1) }).decide(viewFor(g.t, 0));
    expect(a).not.toMatchObject({ kind: 'activate', iid: g.field('Pod')[0] });
    expect(play(g)).not.toContain(g.field('Pod')[0]);
    expect(g.field('Boss')).toHaveLength(1);
  });
});
