jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

/**
 * A permanent that became a copy (Scion of the Ur-Dragon, 707.2) on the phone: the card is drawn
 * as the copied card with a "Copy" mark, and its ability menu offers the copied card's abilities
 * with the copied card's words (it used to read Scion's own text for the labels). Scion's council
 * record by name; the Dragon is made up.
 */
import { act, render, screen } from '@testing-library/react-native';

import { BoardCard } from '@/components/table/BoardCard';
import { shownDef } from '@/game/faceDown';
import { def, game } from './countedManaTable';

const SCION = def('Scion of the Ur-Dragon', 'Legendary Creature — Dragon Avatar', '', ['4', '4'], '{W}{U}{B}{R}{G}');
const EMBER = def('Ember Wyrm', 'Creature — Dragon', 'Flying\n{R}: Ember Wyrm gets +1/+0 until end of turn.', ['5', '5'], '{4}{R}{R}');

it('after the copy resolves: the menu has the copied Dragon\'s ability, in its words, and the card shows it with a Copy mark', async () => {
  const t = await game([SCION, EMBER]);
  const [scion] = t.onto('Scion of the Ur-Dragon');
  const own = t.r().abilitiesOf(scion).find((a) => a.kind === 'activated')!;
  act(() => { t.r().act({ kind: 'activate', seat: 0, iid: scion, index: own.index, face: own.face, pay: { self: true } }); });
  act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  const q = t.r().snap.private['0']?.question as { kind: string; among: string[] };
  expect(q.kind).toBe('search');
  const s = t.g().state;
  act(() => { t.r().act({ kind: 'answer', seat: 0, answer: [q.among.find((i) => s.defs[s.cards[i].defId].name === 'Ember Wyrm')!] }); });

  const state = t.g().state;
  expect(state.defs[state.cards[scion].copyOf!].name).toBe('Ember Wyrm');
  const abilities = t.r().abilitiesOf(scion).filter((a) => a.kind === 'activated');
  expect(abilities).toHaveLength(1);
  expect(abilities[0].label).toMatch(/^\{R\}: Ember Wyrm gets \+1\/\+0/);

  render(<BoardCard def={shownDef(state, state.cards[scion])} card={state.cards[scion]} width={140} large peek />);
  expect(screen.getByTestId('copy-badge')).toBeTruthy();
  expect(screen.getByText('Ember Wyrm')).toBeTruthy();
});

it('a card that is not a copy has no Copy mark', async () => {
  const t = await game([SCION]);
  const [scion] = t.onto('Scion of the Ur-Dragon');
  const state = t.g().state;
  render(<BoardCard def={shownDef(state, state.cards[scion])} card={state.cards[scion]} width={140} large peek />);
  expect(screen.queryByTestId('copy-badge')).toBeNull();
});
