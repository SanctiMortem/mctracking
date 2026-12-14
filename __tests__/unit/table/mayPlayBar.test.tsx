/**
 * Gabo, 2026-12-13: "Ragavan: none of it works, and there is no way to do it by hand". The engine exiled the
 * card and allowed the cast, but the card sat in Ana's exile and nothing on his side said so. Now a bar by the
 * hand names it (a tap opens its Cast), the card in exile is labelled with who may play it and until when, and
 * another player's card offers "Let me play it…" instead of moves that the table refuses. Made-up cards.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});

import { fireEvent, render, screen } from '@testing-library/react-native';

import { MayPlayBar } from '@/components/table/MayPlayBar';
import { permissionLabel, permissionsFor, playableElsewhere } from '@/components/table/mayPlay';
import { CardMenu } from '@/components/table/TableSheets';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { BASE, LiveTable, rec, setup, until, THIS, type CardSpec } from '../rules/newDecksHelpers';

const CARDS: Record<string, CardSpec> = { ...BASE, Pilferer: ['Legendary Creature — Monkey Pirate', '', ['2', '1'], 1, '{R}'], Rock: ['Sorcery', '', undefined, 2, '{1}{R}'] };
const RECORDS: Record<string, CardBehaviour> = {
  Pilferer: rec('Pilferer', [{ kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: THIS }, effects: [{ kind: 'impulse', who: 'you', from: 'that_player', amount: 1, mode: 'cast', until: 'end_of_turn' } as never] }]),
};
function afterHit() {
  const g = new LiveTable(CARDS, [['Pilferer'], ['Rock']], RECORDS).put(0, 'Pilferer');
  setup(g, { type: 'move', seat: 1, iids: [g.hand('Rock', 1)], to: 'library', where: 'top' });
  g.act({ kind: 'start' });
  g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: g.field('Pilferer')[0], defender: 1 }] });
  until(g, (x) => x.t.step === 'main2', (q) => (q.kind === 'choose_option' ? 0 : []));
  return { g, rock: g.t.players[1].zones.exile[0] };
}

it('lists the card in Ana\'s exile that Gabo may cast, with where and until when; a tap opens it', () => {
  const { g, rock } = afterHit();
  const items = playableElsewhere(g.t, 0, g.behaviourOf);
  expect(items).toEqual([expect.objectContaining({ iid: rock, zone: 'exile', holder: 1, mode: 'cast', until: 'end_of_turn' })]);
  const onOpen = jest.fn();
  render(<MayPlayBar state={g.t} items={items} onOpen={onOpen} onList={() => {}} />);
  expect(screen.getByText('You may cast Rock')).toBeTruthy();
  expect(screen.getByText("Ana's exile · this turn")).toBeTruthy();
  fireEvent.press(screen.getByTestId('may-play-bar'));
  expect(onOpen).toHaveBeenCalledWith(rock);
  // Ana's phone: nothing for her to play.
  expect(playableElsewhere(g.t, 1, g.behaviourOf)).toEqual([]);
});

it('the card itself says who may play it and until when, for everyone', () => {
  const { g, rock } = afterHit();
  const [e] = permissionsFor(g.t, rock, g.behaviourOf);
  expect(permissionLabel(g.t, e, 0)).toBe('You may cast it · this turn');
  expect(permissionLabel(g.t, e, 1)).toBe('Gabo may cast it · this turn');
});

it('nothing shown once the turn is over', () => {
  const { g } = afterHit();
  until(g, (x) => x.t.turn === 2, (q) => (q.kind === 'choose_option' ? 0 : []));
  render(<MayPlayBar state={g.t} items={playableElsewhere(g.t, 0, g.behaviourOf)} onOpen={() => {}} onList={() => {}} />);
  expect(screen.queryByTestId('may-play-bar')).toBeNull();
});

it('another player\'s exiled card: the engine\'s Cast and the permission; no moves the table would refuse; "Let me play it…" when nothing allows it', () => {
  const { g, rock } = afterHit();
  const base = { state: g.t, iid: rock, commanderDefIds: new Set<string>(), dispatch: () => true, onClose: () => {}, onCounters: () => {}, onAttachPick: () => {} };
  const onLetPlay = jest.fn();
  const cast = { label: 'Cast', onPress: () => {} };
  const { unmount } = render(<CardMenu {...base} engineActions={() => [cast]} permissionLines={() => ['You may cast it · this turn']} onLetPlay={onLetPlay} allowedForMe={() => true} />);
  expect(screen.getByText('Cast')).toBeTruthy();
  expect(screen.getByTestId('card-permission')).toBeTruthy();
  expect(screen.queryByText('Move to')).toBeNull();
  expect(screen.queryByText('Let me play it…')).toBeNull();
  unmount();
  render(<CardMenu {...base} engineActions={() => []} permissionLines={() => []} onLetPlay={onLetPlay} allowedForMe={() => false} />);
  fireEvent.press(screen.getByText('Let me play it…'));
  expect(onLetPlay).toHaveBeenCalledWith(rock);
});
