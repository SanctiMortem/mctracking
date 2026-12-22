/**
 * H-03: foretold cards and cards on an adventure sit in their owner's exile and were castable only by
 * remembering to open Exile. Now they are in the "you may cast" group beside the hand and in the MayPlayBar,
 * with their own words ("Foretold · from next turn", "On an adventure"); the foretell cast comes first for a
 * foretold card (never "Cast · needs permission"); the other phones see that a foretold card is there, never
 * its face. Graveyard cards with flashback & co. are counted on the graveyard pile. Through the server's path
 * (TableEngine + rules plug): the owner's view and another seat's view. Made-up cards.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});

import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { useState } from 'react';

import type { BoardGame } from '@/components/table/GoldfishTable';
import { MayPlayBar } from '@/components/table/MayPlayBar';
import { graveyardCastables, permissionLabel, permissionsFor, playableElsewhere, untilText } from '@/components/table/mayPlay';
import { ZoneBrowser } from '@/components/table/TableSheets';
import { swapSeats } from '@/game/view';
import type { TableState } from '@/game';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { snapshotOf, swapSnapshotSeats } from '@/rules/engine/live';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

/** What seat `seat`'s phone holds (useSharedTable): its own seat shown as seat 0, the engine's snapshot swapped too. */
function phoneView(v: TableState, seat: number): TableState {
  const s = swapSeats(v, seat, 0);
  const snap = snapshotOf(v);
  return snap ? { ...s, rules: swapSnapshotSeats(snap, seat, 0) as unknown as TableState['rules'] } : s;
}


const CARDS: Record<string, Spec> = {
  'Omen Jolt': ['Instant', '{2}{R}', null, 'Foretell {R}\nOmen Jolt deals 3 damage to any target.'],
  'Sly Rogue // Quick Theft': ['Creature — Faerie Rogue // Sorcery — Adventure', '{1}{G}{G} // {G}', ['3', '1'], 'Flying\n//\nYou gain 3 life.'],
  'Grave Spark': ['Instant', '{R}', null, 'Grave Spark deals 1 damage to any target.\nFlashback {2}{R}'],
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
};
const lands = ['Mountain', 'Mountain', 'Mountain', 'Forest', 'Forest', 'Forest'];

function table() {
  const g = new JudgeTable(CARDS, [{ hand: ['Omen Jolt', 'Sly Rogue // Quick Theft'], battlefield: lands, graveyard: ['Grave Spark', 'Bear'] }, { hand: ['Bear'] }]);
  const jolt = g.hand(0, 'Omen Jolt');
  g.act(0, { kind: 'activate', seat: 0, iid: jolt, index: g.abilityIndex('Omen Jolt', (a) => a.kind === 'activated'), pay: { self: true } });
  // (Foretelling is a special action: nothing goes on the stack, still Gabo's main phase.)
  return { g, jolt };
}
const name = (v: ReturnType<JudgeTable['view']>, iid: string) => (v.cards[iid] ? v.defs[v.cards[iid].defId]?.name : undefined);

/** Seat `seat`'s phone: its view (its own seat as seat 0), the engine's controls. */
function usePhone(g: JudgeTable, seat: number) {
  const viewOf = () => phoneView(g.view(seat), seat);
  const [state, setState] = useState(viewOf);
  const game: BoardGame = { state, log: [], canUndo: false, undo: () => {}, dispatch: () => false, rules: (a) => { const ok = !g.refusal(seat, a); if (ok) g.act(seat, a); setState(viewOf()); return ok; } };
  return useRulesEngine(game, g.catalog);
}

describe('foretold: in the group beside the hand, the foretell cast first, a marker for the others', () => {
  it("the owner's view lists it with its words; the other seat sees a foretold card without its face", () => {
    const { g, jolt } = table();
    expect(g.t.players[0].zones.exile).toContain(jolt);
    const v0 = g.view(0);
    const mine = playableElsewhere(v0, 0, g.catalog.behaviourOf);
    expect(mine).toEqual([expect.objectContaining({ iid: jolt, zone: 'exile', holder: 0, mode: 'cast', kind: 'foretold', fromTurn: g.t.turn + 1 })]);
    expect(untilText(v0, mine[0], 0)).toBe('Foretold · from next turn');
    expect(name(v0, jolt)).toBe('Omen Jolt');
    // Ana: nothing to cast, a marker on the card, never its name.
    const v1 = g.view(1);
    expect(playableElsewhere(v1, 1, g.catalog.behaviourOf)).toEqual([]);
    const [e] = permissionsFor(v1, jolt, g.catalog.behaviourOf);
    expect(permissionLabel(v1, e, 1)).toBe('Gabo may cast it · Foretold · from next turn');
    expect(JSON.stringify(v1)).not.toContain('Omen Jolt');
    // From the next turn on: "Foretold".
    g.act(0, { kind: 'advance', seat: 0, until: 'next_turn' });
    const later = playableElsewhere(g.view(0), 0, g.catalog.behaviourOf)[0];
    expect(untilText(g.view(0), later, 0)).toBe('Foretold');
  });

  it('on the phone: the MayPlayBar names it; the first action is the foretell cast, greyed out on the turn it was foretold', () => {
    const { g, jolt } = table();
    const { result } = renderHook(() => usePhone(g, 0));
    const acts = result.current.rules!.cardActions(jolt);
    expect(acts[0].label).toBe('Cast · Foretell');
    expect(acts[0].disabled).toMatch(/next turn/);
    expect(acts.some((a) => a.label === 'Cast')).toBe(false);
    const items = playableElsewhere(result.current.game.state, 0, g.catalog.behaviourOf);
    const onOpen = jest.fn();
    render(<MayPlayBar state={result.current.game.state} items={items} onOpen={onOpen} onList={() => {}} />);
    expect(screen.getByText('You may cast Omen Jolt')).toBeTruthy();
    expect(screen.getByText('your exile · Foretold · from next turn')).toBeTruthy();
    fireEvent.press(screen.getByTestId('may-play-bar'));
    expect(onOpen).toHaveBeenCalledWith(jolt);
  });

  it("Ana's phone: Gabo's exile shows the foretold marker on a face-down card", () => {
    const { g, jolt } = table();
    const { result } = renderHook(() => usePhone(g, 1));
    const v = result.current.game.state; // Ana is seat 0 here, Gabo seat 1
    const lines = (iid: string) => permissionsFor(v, iid, g.catalog.behaviourOf).map((e) => permissionLabel(v, e, 0));
    render(<ZoneBrowser state={v} zone="exile" seat={1} dispatch={() => true} onClose={() => {}} commanderDefIds={new Set()} permissionLines={lines} allowedForMe={() => false} />);
    expect(screen.getByTestId('zone-permission').props.children).toBe('Gabo may cast it · Foretold · from next turn');
    expect(screen.getByLabelText('face-down card')).toBeTruthy();
    expect(screen.queryByText(/Omen Jolt/)).toBeNull();
    expect(v.cards[jolt].defId).toBe('hidden');
  });

  it('a turn later the foretell cast is first and works from the group', () => {
    const { g, jolt } = table();
    g.act(0, { kind: 'advance', seat: 0, until: 'next_turn' });
    // Ana's turn: Gabo casts it at instant speed when he has priority.
    for (let i = 0; i < 12 && g.snap.stack.priority !== 0; i++) { const p = g.snap.stack.priority; if (p === null) break; g.act(p, { kind: 'pass', seat: p }); }
    const { result } = renderHook(() => usePhone(g, 0));
    const acts = result.current.rules!.cardActions(jolt);
    expect(acts[0].label).toMatch(/^Cast · Foretell \{R\}/);
  });
});

describe('on an adventure, and the graveyard count', () => {
  it('an adventurer card on an adventure is in the group with "On an adventure"; everyone reads the marker', () => {
    const { g } = table();
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Sly Rogue // Quick Theft'), info: { half: 1 }, pay: { self: true } });
    g.passAll();
    const rogue = g.find(0, 'Sly Rogue // Quick Theft', 'exile')[0];
    const v0 = g.view(0);
    const e = playableElsewhere(v0, 0, g.catalog.behaviourOf).find((x) => x.iid === rogue)!;
    expect(e).toMatchObject({ kind: 'adventure', mode: 'cast' });
    expect(untilText(v0, e, 0)).toBe('On an adventure');
    const v1 = g.view(1);
    expect(playableElsewhere(v1, 1, g.catalog.behaviourOf).some((x) => x.iid === rogue)).toBe(false);
    expect(permissionLabel(v1, permissionsFor(v1, rogue, g.catalog.behaviourOf)[0], 1)).toBe('Gabo may cast it · On an adventure');
    const { result } = renderHook(() => usePhone(g, 0));
    expect(result.current.rules!.cardActions(rogue)[0].label).toBe('Cast');
  });

  it('flashback in the graveyard: counted for its owner only', () => {
    const { g } = table();
    const spark = g.find(0, 'Grave Spark', 'graveyard')[0];
    expect(graveyardCastables(g.view(0), 0, g.catalog.behaviourOf)).toEqual([spark]);
    const ana = phoneView(g.view(1), 1);
    expect(graveyardCastables(ana, 0, g.catalog.behaviourOf)).toEqual([]);
    void act;
  });
});
