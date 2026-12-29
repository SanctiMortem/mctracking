/**
 * What the pay sheet's first screen offers and what its button says (the owner, 2026-12-28). A Phyrexian symbol is paid with mana
 * or with 2 life on that screen, with the life it comes to, and nothing more is asked (107.4f, 601.2b). "Cast anyway" is only for
 * paying less than the rules ask: a spell that is free, costs nothing, or has convoke says so. The phone's own path.
 */
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { PaySheet } from '@/components/table/RulesPanel';
import i18n from '@/services/i18n';
import { def, game, SWAMP } from './countedManaTable';

jest.setTimeout(60_000);
afterEach(async () => { await i18n.changeLanguage('en'); });

const LANCER = def('Test Lancer', 'Creature — Soldier', '', ['3', '1'], '{1}{B/P}');
const TWICE = def('Test Twice', 'Creature — Horror', '', ['5', '5'], '{B/P}{B/P}{G/P}');
const DRAGON = def('Test Dragon', 'Creature — Dragon', '', ['6', '6'], '{4}{R}{R}');
const DRACO = def('Dracogenesis', 'Enchantment', 'You may cast Dragon spells without paying their mana costs.', null, '{6}{R}{R}');
const HOST = def('Test Host', 'Creature — Elf', 'Convoke', ['4', '4'], '{3}');
const SNUFF = def('Snuff Out', 'Instant', "If you control a Swamp, you may pay 4 life rather than pay this spell's mana cost.\nDestroy target nonblack creature. It can't be regenerated.", null, '{3}{B}');
const POD = def('Birthing Pod', 'Artifact', '', null, '{3}{G/P}');

type Game = Awaited<ReturnType<typeof game>>;
async function table(cards: Parameters<typeof game>[0], field: string[], inHand: string) {
  const t = await game(cards);
  t.onto(...field);
  t.nextTurn();
  const iid = t.take(inHand);
  act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [iid], to: 'hand' }); });
  for (let i = 0; i < 6 && t.g().state.step !== 'main1'; i++) act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  return { ...t, iid };
}
const show = (t: Game) => { screen.unmount?.(); render(<PaySheet state={t.g().state} rules={t.r()} />); };
const open = (t: Game, iid: string) => { act(() => { t.r().cardActions(iid).find((a) => a.label.startsWith('Cast'))!.onPress(); }); expect(t.r().payAsk).not.toBeNull(); render(<PaySheet state={t.g().state} rules={t.r()} />); };
const press = (t: Game, words: string | RegExp) => { fireEvent.press(screen.getByText(words)); if (t.r().payAsk) show(t); };
const life = (t: Game) => t.g().state.players[0].life;
const tapped = (t: Game) => Object.values(t.g().state.cards).filter((c) => c.tapped).length;
const resolve = (t: Game) => { for (let i = 0; i < 6 && t.r().snap.stack.items.length && !t.r().snap.pending; i++) act(() => { t.r().act({ kind: 'pass', seat: 0 }); }); };

it('a Phyrexian symbol: mana or 2 life on the first screen, the life said before paying, and no question after', async () => {
  const t = await table([LANCER, SWAMP], ['Swamp', 'Swamp'], 'Test Lancer');
  const was = life(t);
  open(t, t.iid);
  // (With the mana there, mana is what is proposed.)
  expect(screen.getByText('Tap 2 and cast')).toBeTruthy();
  expect(screen.queryByTestId('pay-life')).toBeNull();
  expect(screen.getByLabelText(/Pay 2 life for \{B\/P\}/)).toBeTruthy();
  fireEvent.press(screen.getByLabelText(/Pay 2 life for \{B\/P\}/));
  show(t);
  expect(screen.getByTestId('pay-life')).toHaveTextContent(`You will pay 2 life · life ${was} → ${was - 2}`);
  press(t, 'Tap 1 and cast');
  expect(t.r().snap.pending).toBeUndefined();
  expect([life(t), tapped(t)]).toEqual([was - 2, 1]);
  resolve(t);
  expect(t.g().state.players[0].zones.battlefield).toContain(t.iid);
});

it('paid with mana: nothing is asked either, and no life is lost', async () => {
  const t = await table([LANCER, SWAMP], ['Swamp', 'Swamp'], 'Test Lancer');
  const was = life(t);
  open(t, t.iid);
  press(t, 'Tap 2 and cast');
  expect([t.r().snap.pending, life(t), tapped(t)]).toEqual([undefined, was, 2]);
});

it('the mana there can\'t pay it: life is proposed, and said; several symbols are counted by kind', async () => {
  const t = await table([TWICE, SWAMP], ['Swamp'], 'Test Twice');
  const was = life(t);
  open(t, t.iid);
  expect(t.r().payAsk!.byLife!.reduce((n, r) => n + r.count, 0)).toBe(2);
  expect(screen.getByTestId('pay-life')).toHaveTextContent(`You will pay 4 life · life ${was} → ${was - 4}`);
  act(() => { t.r().setPayLife('B', 2); });
  act(() => { t.r().setPayLife('G', 1); });
  show(t);
  expect(screen.getByLabelText('{B/P} with 2 life: 2 of 2')).toBeTruthy();
  press(t, 'Pay 6 life and cast');
  expect([t.r().snap.pending, life(t), tapped(t)]).toEqual([undefined, was - 6, 0]);
});

it('a phone that says nothing of life is asked, as before', async () => {
  const t = await table([LANCER, SWAMP], ['Swamp', 'Swamp'], 'Test Lancer');
  const [a] = t.g().state.players[0].zones.battlefield;
  act(() => { t.r().act({ kind: 'cast', seat: 0, iid: t.iid, pay: { sources: [{ iid: a, index: 0 }] } }); });
  expect(t.r().snap.private['0']?.question?.text).toMatch(/pay 2 life for \{B\/P\} instead of \{B\}/);
});

it('an ability with one: the same screen', async () => {
  const t = await table([POD, SWAMP], ['Swamp', 'Birthing Pod', 'Grizzly Bears'], 'Grizzly Bears');
  const pod = t.g().state.players[0].zones.battlefield.find((x) => t.g().state.defs[t.g().state.cards[x].defId].name === 'Birthing Pod')!;
  const was = life(t);
  act(() => { t.r().castOrActivate({ kind: 'activate', iid: pod, index: 0, face: 0 }); });
  render(<PaySheet state={t.g().state} rules={t.r()} />);
  expect(screen.getByTestId('pay-life')).toHaveTextContent(`You will pay 2 life · life ${was} → ${was - 2}`);
  press(t, 'Tap 1 and activate');
  if (t.r().snap.pending) act(() => { const q = t.r().snap.private['0']!.question as { among?: string[] }; t.r().act({ kind: 'answer', seat: 0, answer: q.among!.slice(0, 1) }); });
  expect(life(t)).toBe(was - 2);
});

it('cast free because a card says so: the button says that, never "anyway"; in Spanish too', async () => {
  const t = await table([DRAGON, DRACO, SWAMP], ['Dracogenesis', 'Swamp'], 'Test Dragon');
  act(() => { t.r().castVia(t.r().cardActions(t.iid).find((a) => /Without paying its mana cost/.test(a.label))!); });
  render(<PaySheet state={t.g().state} rules={t.r()} />);
  expect(screen.getByText('Cast without paying')).toBeTruthy();
  expect(screen.queryByText(/anyway/)).toBeNull();
  await act(async () => { await i18n.changeLanguage('es'); });
  show(t);
  expect(screen.getByText('Lanzar sin pagar')).toBeTruthy();
  await act(async () => { await i18n.changeLanguage('en'); });
  show(t);
  press(t, 'Cast without paying');
  resolve(t);
  expect([t.g().state.players[0].zones.battlefield.includes(t.iid), tapped(t)]).toEqual([true, 0]);
});

it('convoke covers what the mana doesn\'t: no "anyway" and no "Paid 0 of 3", the creatures are asked for next', async () => {
  const t = await table([HOST], ['Grizzly Bears', 'Grizzly Bears', 'Grizzly Bears'], 'Test Host');
  open(t, t.iid);
  expect(screen.getByText('Cast with convoke')).toBeTruthy();
  expect(screen.getByText('3 left to pay with convoke, asked next')).toBeTruthy();
  press(t, 'Cast with convoke');
  expect(screen.queryByText(/Continue anyway/)).toBeNull();
  const q = t.r().snap.private['0']!.question as { among: string[]; text: string };
  expect(q.text).toMatch(/convoke/);
  act(() => { t.r().act({ kind: 'answer', seat: 0, answer: q.among.slice(0, 3) }); });
  resolve(t);
  expect([t.g().state.players[0].zones.battlefield.includes(t.iid), tapped(t)]).toEqual([true, 3]);
});

it('paying less than the rules ask is still "Cast anyway", and is confirmed', async () => {
  const t = await table([DRAGON, SWAMP], ['Swamp'], 'Test Dragon');
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: t.iid }); });
  render(<PaySheet state={t.g().state} rules={t.r()} />);
  fireEvent.press(screen.getByText('Cast anyway'));
  expect(screen.getByText('Paid 0 of 6. Continue anyway?')).toBeTruthy();
});

it('"pay 4 life rather than its mana cost": the life is said, and the button is the payment', async () => {
  const t = await table([SNUFF, SWAMP], ['Swamp', 'Grizzly Bears'], 'Snuff Out');
  const was = life(t);
  act(() => { t.r().castVia(t.r().cardActions(t.iid).find((a) => /4 life/.test(a.label))!); });
  render(<PaySheet state={t.g().state} rules={t.r()} />);
  expect(screen.getByTestId('pay-life')).toHaveTextContent(`You will pay 4 life · life ${was} → ${was - 4}`);
  expect(screen.getByText('Pay 4 life and cast')).toBeTruthy();
});

it('life that isn\'t there is not offered (119.4), and refused if sent', async () => {
  const t = await table([TWICE, SWAMP], ['Swamp'], 'Test Twice');
  act(() => { t.g().dispatch({ type: 'life', seat: 0, delta: 3 - life(t) }); });
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: t.iid }); });
  expect(t.r().payAsk!.byLife!.map((r) => r.max)).toEqual([1, 1]);
  act(() => { t.r().setPayLife('B', 1); });
  act(() => { t.r().setPayLife('G', 1); });
  expect(t.r().payAsk!.byLife!.reduce((n, r) => n + r.count, 0)).toBeLessThanOrEqual(1);
  let ok = true;
  act(() => { ok = !!t.r().act({ kind: 'cast', seat: 0, iid: t.iid, pay: { sources: [], byLife: { B: 2 } } }); });
  expect([ok, life(t), t.g().state.players[0].zones.hand.includes(t.iid)]).toEqual([false, 3, true]);
});

it('pay at once (payAtOnce.ts) keeps off a spell life can pay for: its sheet opens; a plain one with a single way to pay is paid without a sheet', async () => {
  const PLAIN = def('Test Plain', 'Creature — Soldier', '', ['2', '2'], '{1}{B}');
  const cast = (t: Game & { iid: string }) => act(() => { t.r().cardActions(t.iid).find((a) => a.label.startsWith('Cast'))!.onPress(); });
  const lancer = await table([LANCER, SWAMP], ['Swamp', 'Swamp'], 'Test Lancer');
  cast(lancer);
  expect(lancer.r().payAsk?.byLife).toEqual([expect.objectContaining({ max: 1, count: 0 })]);
  expect([tapped(lancer), lancer.r().snap.stack.items.length]).toEqual([0, 0]);
  const plain = await table([PLAIN, SWAMP], ['Swamp', 'Swamp'], 'Test Plain');
  const was = life(plain);
  cast(plain);
  expect(plain.r().payAsk).toBeNull();
  expect([tapped(plain), plain.r().snap.stack.items.length, life(plain)]).toEqual([2, 1, was]);
});
