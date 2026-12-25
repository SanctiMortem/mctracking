/**
 * Ninjutsu and Goro-Goro on the phone (playtest 2026-12-22): the player SEES that a Ninja can swap in at exactly the
 * right moment (a bar above the hand), the lifted card's main button is Ninjutsu (not a greyed-out Cast), the menu
 * row says the cost, and while a card cares about "creatures that entered this turn" those creatures carry a mark
 * even when haste took their zZ away. Made-up cards.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));

import { fireEvent, render, screen } from '@testing-library/react-native';

import { BoardCard } from '@/components/table/BoardCard';
import { creatureTurnMarks } from '@/components/table/combatMarks';
import { mainEngineAction } from '@/components/table/focusActions';
import { ninjutsuReady } from '@/components/table/ninjutsu';
import { NinjutsuBar } from '@/components/table/NinjutsuBar';
import type { CardAction } from '@/hooks/useRulesEngine';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { withKeywordAbilities } from '@/rules/engine/catalog';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Shade: ['Creature — Human Ninja', 'Ninjutsu {G}', ['3', '1'], 3, '{2}{G}'],
  Rusher: ['Creature — Goblin', 'Haste', ['1', '1'], 1, '{R}'],
  Elves: ['Creature — Elf', '', ['1', '1'], 1, '{G}'],
  Watcher: ['Legendary Creature — Test', '', ['3', '4'], 4, '{2}{U}{R}'],
};
const rec = (name: string, abilities: CardBehaviour['faces'][0]['abilities']): CardBehaviour => withKeywordAbilities({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] } as CardBehaviour);
const RECORDS: Record<string, CardBehaviour> = {
  Shade: rec('Shade', [{ kind: 'keyword', name: 'ninjutsu', param: '{G}', rule: '702.49' }]),
  Watcher: rec('Watcher', [{ kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'one_or_more', types: ['creature'], controller: 'you', enteredThisTurn: true } }, effects: [{ kind: 'draw', who: 'you', amount: 1 }] }]),
};

function atBlockers() {
  const g = new LiveTable(CARDS, [['Bear', 'Shade'], []], RECORDS).put(0, 'Bear');
  g.act({ kind: 'start' });
  const before = ninjutsuReady(g.t, g.snap, g.behaviourOf, 0);
  g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: g.field('Bear')[0], defender: 1 }] });
  for (let i = 0; i < 20 && !(g.t.step === 'declare_blockers' && g.snap.stack.priority === 0 && !g.snap.pending); i++) {
    if (g.snap.pending) { g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] }); continue; }
    g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  }
  return { g, before };
}

describe('ninjutsu: seen at the right moment', () => {
  it('ready only after blocks, with an unblocked attacker and priority; never in a main phase', () => {
    const { g, before } = atBlockers();
    expect(before).toEqual([]);
    const ready = ninjutsuReady(g.t, g.snap, g.behaviourOf, 0);
    expect(ready).toEqual([{ iid: g.hand('Shade'), index: 0, cost: '{G}', from: 'hand' }]);
    // Not on the other player's phone (it is Gabo's card, and Ana has no priority).
    expect(ninjutsuReady(g.t, g.snap, g.behaviourOf, 1)).toEqual([]);
  });

  it('the bar names the Ninja and its cost; a tap opens it', () => {
    const { g } = atBlockers();
    const ready = ninjutsuReady(g.t, g.snap, g.behaviourOf, 0);
    const onOpen = jest.fn();
    render(<NinjutsuBar state={g.t} items={ready} onOpen={onOpen} />);
    expect(screen.getByText('Ninjutsu: Shade can swap in')).toBeTruthy();
    expect(screen.getByLabelText('for one of your unblocked attackers · {G}')).toBeTruthy();
    fireEvent.press(screen.getByTestId('ninjutsu-bar'));
    expect(onOpen).toHaveBeenCalledWith(ready[0]);
  });

  it("the lifted card's main button is Ninjutsu when its Cast has to wait; a castable card keeps Cast", () => {
    const noop = () => {};
    const cast: CardAction = { label: 'Cast', hint: 'Only in a main phase (301.1)', disabled: 'Only in a main phase (301.1)', onPress: noop };
    const nj: CardAction = { label: 'Ninjutsu', hint: '{G} · return an unblocked attacker to your hand; this enters tapped and attacking', onPress: noop };
    expect(mainEngineAction([cast, nj])).toBe(nj);
    const castNow: CardAction = { label: 'Cast', hint: 'onto the stack', onPress: noop };
    expect(mainEngineAction([castNow, { ...nj, disabled: 'Only after blockers are declared (702.49a)' }])).toBe(castNow);
  });
});

describe('"entered this turn" is visible while a card cares (Goro-Goro)', () => {
  it('with the Watcher out: a hasty newcomer is marked New, a sick one zZ; without it, no New mark', () => {
    const g = new LiveTable(CARDS, [['Watcher', 'Rusher', 'Elves', 'Bear'], []], RECORDS).put(0, 'Watcher', 'Bear').act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Rusher'), g.hand('Elves')], to: 'battlefield' }] });
    const marks = creatureTurnMarks(g.t, g.behaviourOf);
    expect(marks.get(g.field('Rusher')[0])).toBe('fresh');
    expect(marks.get(g.field('Elves')[0])).toBe('sick');
    expect(marks.has(g.field('Bear')[0])).toBe(false);
    const plain = new LiveTable(CARDS, [['Rusher'], []], RECORDS).act({ kind: 'start' });
    plain.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [plain.hand('Rusher')], to: 'battlefield' }] });
    expect(creatureTurnMarks(plain.t, plain.behaviourOf).size).toBe(0);
    const rusher = g.field('Rusher')[0];
    render(<BoardCard def={g.t.defs[g.t.cards[rusher].defId]} card={g.t.cards[rusher]} width={80} sick="fresh" />);
    expect(screen.getByText('New')).toBeTruthy();
    expect(screen.getByLabelText('Rusher entered the battlefield this turn')).toBeTruthy();
  });
});
