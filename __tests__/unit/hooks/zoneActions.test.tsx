jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

/**
 * Every engine action is reachable from a phone, where the card is: abilities used from the hand
 * (cycling, foretell), from the graveyard (flashback, unearth), a foretold card cast from exile,
 * lands played from the graveyard, a Class's next level and crew on the battlefield. The graveyard and exile
 * browsers show the engine's actions for the picked card (they only offered "move to" before).
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { permanentStatus } from '@/components/table/playerStatus';
import { ZoneBrowser } from '@/components/table/TableSheets';
import { def, game } from './countedManaTable';

const LOOP = def('Loop Bolt', 'Instant', 'Loop Bolt deals 2 damage to any target.\nFlashback {2}{R}', null, '{R}');
const HOUND = def('Grave Hound', 'Creature — Dog', 'Unearth {B}', ['2', '2'], '{1}{B}');
const READER = def('Tide Reader', 'Creature — Merfolk', 'Cycling {2}', ['1', '1'], '{2}{U}');
const JOLT = def('Omen Jolt', 'Instant', 'Foretell {R}\nOmen Jolt deals 3 damage to any target.', null, '{2}{R}');
const FURNACE = def('Old Furnace', 'Artifact', 'You may play lands from your graveyard.', null, '{3}');
const CART = def('Scrap Cart', 'Artifact — Vehicle', 'Crew 1', ['3', '3'], '{2}');
const CLASS = def('Scout Class', 'Enchantment — Class', '(Gain the next level as a sorcery to add its ability.)\nWhen this Class enters, you gain 1 life.\n{1}{G}: Level 2\nWhenever you attack, you gain 1 life.', null, '{G}');

type T = Awaited<ReturnType<typeof game>>;
const labels = (t: T, iid: string) => t.r().cardActions(iid).map((a) => a.label);
const put = (t: T, name: string, to: 'graveyard' | 'hand' | 'exile') => { const iid = t.take(name); act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [iid], to }); }); return iid; };

it('hand: cycling and foretell are offered beside Cast', async () => {
  const t = await game([READER, JOLT]);
  const reader = put(t, 'Tide Reader', 'hand');
  const jolt = put(t, 'Omen Jolt', 'hand');
  expect(labels(t, reader)).toEqual(expect.arrayContaining(['Cast', 'Cycling {2}, discard this']));
  expect(labels(t, jolt)).toEqual(expect.arrayContaining(['Cast', 'Foretell {R}']));
  expect(t.r().cardActions(jolt).find((a) => a.label === 'Foretell {R}')!.hint).toMatch(/pay \{2\}.*face down/);
});

it('graveyard: flashback and unearth show in the graveyard browser for the picked card, and work from there', async () => {
  const t = await game([LOOP, HOUND]);
  const loop = put(t, 'Loop Bolt', 'graveyard');
  const hound = put(t, 'Grave Hound', 'graveyard');
  expect(labels(t, loop).some((l) => /^Cast · Flashback/.test(l))).toBe(true);
  expect(labels(t, hound)).toContain('Unearth {B}');
  const onClose = jest.fn();
  render(<ZoneBrowser state={t.g().state} zone="graveyard" dispatch={(e) => t.g().dispatch(e)} onClose={onClose} commanderDefIds={new Set()} engineActions={t.r().cardActions} />);
  fireEvent.press(screen.getByLabelText('Grave Hound'));
  expect(screen.getByLabelText('Unearth {B}')).toBeTruthy();
  act(() => { fireEvent.press(screen.getByLabelText('Unearth {B}')); });
  expect(onClose).toHaveBeenCalled();
  // It needs {B}: the pay sheet opens for it (or it's already on the stack when the pool covers it).
  expect(t.r().payAsk?.iid === hound || t.r().snap.stack.items.some((i) => i.source.iid === hound)).toBe(true);
});

it('exile: a foretold card is cast from the exile browser on a later turn', async () => {
  const t = await game([JOLT]);
  const jolt = put(t, 'Omen Jolt', 'hand');
  const foretell = t.r().cardActions(jolt).find((a) => a.label === 'Foretell {R}')!;
  expect(foretell.disabled).toBeUndefined();
  act(() => { foretell.onPress(); });
  if (t.r().payAsk) act(() => { t.r().pay(t.r().payAsk!, { self: true }); });
  expect(t.g().state.players[0].zones.exile).toContain(jolt);
  expect(t.g().state.cards[jolt].faceDown).toBe(true);
  // Not this turn (702.143a); from the next one it's offered for its foretell cost.
  t.nextTurn();
  const q = t.r().snap.private['0']?.question as { kind: string; among: string[]; min: number } | undefined;
  if (q?.kind === 'choose_objects') act(() => { t.r().act({ kind: 'answer', seat: 0, answer: q.among.slice(0, q.min) }); });
  render(<ZoneBrowser state={t.g().state} zone="exile" dispatch={(e) => t.g().dispatch(e)} onClose={() => {}} commanderDefIds={new Set()} engineActions={t.r().cardActions} />);
  fireEvent.press(screen.getByLabelText('Omen Jolt'));
  expect(screen.getByText(/^Cast · Foretell/)).toBeTruthy();
});

it('a land in the graveyard is playable when a card says so, and only then', async () => {
  const t = await game([FURNACE]);
  const forest = put(t, 'Forest', 'graveyard');
  expect(labels(t, forest)).not.toContain('Play land');
  t.onto('Old Furnace');
  const play = t.r().cardActions(forest).find((a) => a.label === 'Play land')!;
  expect(play.hint).toMatch(/from your graveyard \(Old Furnace\)/);
  act(() => { play.onPress(); });
  expect(t.g().state.players[0].zones.battlefield).toContain(forest);
});

it('battlefield: crew and a Class level are actions on the card; the level gained shows on it', async () => {
  const t = await game([CART, CLASS]);
  const [cart, cls] = t.onto('Scrap Cart', 'Scout Class');
  t.nextTurn();
  const q = t.r().snap.private['0']?.question as { kind: string; among: string[]; min: number } | undefined;
  if (q?.kind === 'choose_objects') act(() => { t.r().act({ kind: 'answer', seat: 0, answer: q.among.slice(0, q.min) }); });
  expect(t.r().cardActions(cart).some((a) => a.label === 'Activate' && /Crew 1/.test(a.hint ?? ''))).toBe(true);
  const level = t.r().cardActions(cls).find((a) => a.label === 'Activate' && /Level 2/.test(a.hint ?? ''))!;
  expect(level).toBeDefined();
  act(() => { level.onPress(); });
  if (t.r().payAsk) act(() => { t.r().pay(t.r().payAsk!, { self: true }); });
  for (let i = 0; i < 3 && t.r().snap.stack.items.length; i++) act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  expect(t.g().state.cards[cls].chosen?.level).toBe('2');
  // The level shows on the card (a chip) once gained.
  expect(permanentStatus(t.g().state, cls).map((x) => x.name)).toContain('Level 2');
});

it('"you may play it this turn": the exiled card says so in the exile browser and is cast from there', async () => {
  const VISION = def('Rash Vision', 'Sorcery', 'Exile the top card of your library. You may play it this turn.', null, '{R}');
  const t = await game([VISION]);
  const vision = put(t, 'Rash Vision', 'hand');
  // A Bear on top of the library.
  const bear = t.take('Grizzly Bears');
  act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [bear], to: 'library', where: 'top' }); });
  act(() => { t.r().act({ kind: 'cast', seat: 0, iid: vision, pay: { self: true } }); });
  for (let i = 0; i < 3 && t.r().snap.stack.items.length; i++) act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  expect(t.g().state.players[0].zones.exile).toContain(bear);
  expect(t.r().snap.overlay.mayPlay?.some((m) => m.iids.includes(bear))).toBe(true);
  expect(permanentStatus(t.g().state, bear).map((x) => x.name)).toEqual(['You may play it']);
  render(<ZoneBrowser state={t.g().state} zone="exile" dispatch={(e) => t.g().dispatch(e)} onClose={() => {}} commanderDefIds={new Set()} engineActions={t.r().cardActions} />);
  fireEvent.press(screen.getByLabelText('Grizzly Bears'));
  expect(screen.getByText(/You may play it · .*until end of turn/)).toBeTruthy();
  act(() => { fireEvent.press(screen.getByText('Cast')); });
  if (t.r().payAsk) act(() => { t.r().pay(t.r().payAsk!, { self: true }); });
  expect(t.r().snap.stack.items.some((i) => i.source.iid === bear)).toBe(true);
});
