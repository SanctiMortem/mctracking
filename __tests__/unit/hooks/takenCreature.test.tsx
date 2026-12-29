/**
 * A creature you took (the owner, 2026-12-29: he turned a creature face up, took the opponent's commander for the turn, and
 * it stayed on the opponent's board, where it could not be dragged into the attack). 110.2: it lies on the battlefield of
 * whoever controls it, on every phone, and goes home when the effect ends. The real board, at a table and against the
 * computer; council records for Jeering Instigator and High Market.
 */
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null, Ionicons: () => null }));
const mockTaps: Record<string, (iid: string) => void> = {};
const mockDrags: Record<string, boolean> = {};
/** While attackers are chosen: the ones a drag sends to the attack. */
const mockAims: Record<string, boolean> = {};
const mockDrag: { onDrop?: (d: unknown) => void; carry?: { not: (i: string) => boolean } | null } = {};
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children, onDrop, carry }: { children: unknown; onDrop: (d: unknown) => void; carry?: null }) => { mockDrag.onDrop = onDrop; mockDrag.carry = carry; return children; },
  DraggableCard: ({ children, iid, onTap, draggable, aim }: { children: unknown; iid: string; onTap: (iid: string) => void; draggable?: boolean; aim?: boolean }) => { mockAims[iid] = !!aim; mockTaps[iid] = onTap; mockDrags[iid] = draggable !== false; return children; },
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
  useZoneRef: () => ({ ref: () => {}, onLayout: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => require('react').useMemo(() => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, follow: { value: true }, fit: () => {}, glide: () => {}, keepAbove: () => {}, look: () => {} }), []),
  TableViewport: ({ children }: { children: unknown }) => require('react').createElement(require('react-native').View, null, children),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));

import { act, fireEvent, screen } from '@testing-library/react-native';

import type { TableState } from '@/game/types';
import type { RulesAction, RulesSnapshot } from '@/rules/engine/live';
import type { Question } from '@/rules/stack/resolve';
import { soloPhone } from '../../helpers/soloPhone';
import { suspectPhone } from '../../helpers/suspectPhone';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

jest.setTimeout(180_000);
const TAKER = 'Jeering Instigator', MARKET = 'High Market';
const CARDS: Record<string, Spec> = {
  [TAKER]: ['Creature — Goblin Rogue', '{1}{R}', ['2', '1']], [MARKET]: ['Land', null],
  Boss: ['Legendary Creature — Giant', '{3}{G}', ['5', '5'], '{T}: You gain 3 life.'],
  Ogre: ['Creature — Ogre', '{3}{G}', ['5', '4'], ''],
};

/** Gabo (seat 0) has the Instigator face down, High Market and the mana; Ana has her commander out, and a face-down Ogre. */
function table() {
  const t = new JudgeTable(CARDS, [{ battlefield: [TAKER, MARKET, 'Mountain', 'Mountain', 'Mountain'], hand: ['Forest'] }, { battlefield: ['Ogre'], hand: ['Forest'], commander: 'Boss' }]);
  const boss = t.find(1, 'Boss', 'command')[0], ogre = t.field(1, 'Ogre'), taker = t.field(0, TAKER);
  t.manual(1, [{ type: 'move', seat: 1, iids: [boss], to: 'battlefield' }, { type: 'flip', seat: 1, iid: ogre, faceDown: true }]);
  t.manual(1, [{ type: 'tap', seat: 1, iids: [boss], tapped: true }]);
  t.manual(0, [{ type: 'flip', seat: 0, iid: taker, faceDown: true }]);
  return { t, boss, ogre, taker };
}
interface Game { state(): TableState; phone(): TableState; say(seat: number, a: RulesAction): void; settle(): Promise<void> }

async function atTable(t: JudgeTable): Promise<Game> {
  const p = suspectPhone(t);
  await p.settle();
  return { state: () => t.t, phone: () => t.view(0) as TableState, say: (s, a) => p.say(s, a), settle: () => p.settle() };
}
const solo = async (t: JudgeTable): Promise<Game> => soloPhone(t);

const snap = (g: Game) => g.state().rules as unknown as RulesSnapshot;
const question = (g: Game) => snap(g).private[String(snap(g).pending!.seat)]!.question as Question & { among: string[]; text: string };
/** Everybody passes, and answers what is asked with `say`, until `there`. */
function on(g: Game, there: () => boolean, say: (q: ReturnType<typeof question>) => unknown = () => []) {
  for (let i = 0; i < 60 && !there(); i++) {
    const p = snap(g).pending;
    if (p) g.say(p.seat, { kind: 'answer', seat: p.seat, answer: say(question(g)) } as RulesAction);
    else g.say(snap(g).stack.priority!, { kind: 'pass', seat: snap(g).stack.priority! } as RulesAction);
  }
  if (!there()) throw new Error(`Never got there: ${JSON.stringify(snap(g).pending)}`);
}
/** Turned face up: takes `what` until end of turn. */
function take(g: Game, taker: string, what: string) {
  g.say(0, { kind: 'turn_face_up', seat: 0, iid: taker, pay: { self: true } } as RulesAction);
  on(g, () => g.state().cards[what].controller === 0 && !snap(g).stack.items.length, () => [what]);
}
const lists = (s: TableState, iid: string) => s.players.filter((p) => p.zones.battlefield.includes(iid)).map((p) => p.seat);
const asked = (g: Game) => snap(g).pending?.kind === 'combat' && snap(g).pending?.seat === 0;

describe.each([['at a table', atTable], ['against the computer', solo]])('%s', (_n, start) => {
  it('taken for the turn: it lies on your board on both phones, untapped, and goes home as the turn ends', async () => {
    const { t, boss, taker } = table();
    const g = await start(t);
    expect(mockDrags[boss]).toBe(false);
    take(g, taker, boss);
    expect(g.state().cards[boss]).toMatchObject({ controller: 0, owner: 1, tapped: false });
    expect(lists(g.state(), boss)).toEqual([0]);
    expect(lists(g.phone(), boss)).toEqual([0]);
    expect(mockDrags[boss]).toBe(true);
    // In a place of its own there, not on top of another card.
    const at = (i: string) => JSON.stringify(g.state().cards[i].pos);
    expect(g.state().players[0].zones.battlefield.filter((i) => at(i) === at(boss))).toEqual([boss]);
    on(g, () => g.state().activeSeat === 1);
    expect(g.state().cards[boss].controller).toBe(1);
    expect(lists(g.phone(), boss)).toEqual([1]);
    expect(mockDrags[boss]).toBe(false);
  });

  it.each(['tap', 'drag'])('it attacks, by %s: her own commander\'s damage is counted on her', async (how) => {
    const { t, boss, taker } = table();
    const g = await start(t);
    take(g, taker, boss);
    g.say(0, { kind: 'advance', seat: 0, until: 'declare_attackers' } as RulesAction);
    on(g, () => asked(g));
    expect(question(g).among).toContain(boss);
    await g.settle();
    expect([mockAims[boss], mockDrag.carry?.not(boss)]).toEqual([true, false]);
    if (how === 'tap') { act(() => mockTaps[boss](boss)); fireEvent.press(screen.getByTestId('lane-place-p1')); }
    else act(() => mockDrag.onDrop!({ iid: boss, zone: 'battlefield', x: 200, y: 170, rect: { x: 0, y: 50, width: 390, height: 640 }, aim: true, carried: { x: 200, y: 170, width: 57, height: 80 } }));
    expect(screen.getByTestId('pick-buttons')).toHaveTextContent(/Attack with 1/);
    fireEvent.press(screen.getByText(/Attack with 1/));
    expect((snap(g).overlay.combat?.attackers ?? []).map((a) => a.iid)).toEqual([boss]);
    on(g, () => g.state().step === 'main2');
    expect(g.state().players[1].life).toBe(35);
    expect(Object.entries(g.state().players[1].commanderDamage ?? {})).toEqual([[expect.stringMatching(/^1[^0-9]/), 5]]);
  });

  it('its {T} ability is yours to use, and it can be sacrificed to your High Market: it goes to its owner', async () => {
    const { t, boss, taker } = table();
    const g = await start(t);
    take(g, taker, boss);
    g.say(0, { kind: 'activate', seat: 0, iid: boss, index: 0, pay: { self: true } } as RulesAction);
    on(g, () => !snap(g).stack.items.length);
    expect(g.state().players[0].life).toBe(43);
    const market = g.state().players[0].zones.battlefield.find((i) => g.state().defs[g.state().cards[i].defId].name === MARKET)!;
    g.say(0, { kind: 'activate', seat: 0, iid: market, index: 1 } as RulesAction);
    expect(question(g).among).toContain(boss);
    const who: number[] = [];
    on(g, () => !snap(g).stack.items.length && !snap(g).pending && !lists(g.state(), boss).length, (q) => { who.push(snap(g).pending!.seat); return q.kind === 'may' ? true : [boss]; });
    // 903.9a: its owner is asked, and it goes to her command zone.
    expect(who).toEqual([0, 1]);
    expect(g.state().players[1].zones.command).toEqual([boss]);
    expect(g.state().cards[boss].controller).toBe(1);
  });

  it('for good: still yours turns later, on your board', async () => {
    const { t, boss } = table();
    const g = await start(t);
    g.say(0, { kind: 'by_hand', seat: 0, edit: { what: 'control', iid: boss, to: 0, until: 'permanent' } } as RulesAction);
    on(g, () => g.state().activeSeat === 1);
    on(g, () => g.state().activeSeat === 0 && g.state().step === 'main1');
    expect([g.state().cards[boss].controller, lists(g.phone(), boss), g.state().cards[boss].tapped]).toEqual([0, [0], false]);
    expect(mockDrags[boss]).toBe(true);
  });

  it('a face-down one: only who controls it now may look at it (708.5)', async () => {
    const { t, ogre, taker } = table();
    const g = await start(t);
    expect(g.phone().cards[ogre].defId).toBe('hidden');
    take(g, taker, ogre);
    expect(lists(g.phone(), ogre)).toEqual([0]);
    expect(g.phone().defs[g.phone().cards[ogre].defId].name).toBe('Ogre');
    if (start === atTable) expect((t.view(1) as TableState).cards[ogre].defId).toBe('hidden');
    on(g, () => g.state().activeSeat === 1);
    expect(g.phone().cards[ogre].defId).toBe('hidden');
    if (start === atTable) expect((t.view(1) as TableState).defs[(t.view(1) as TableState).cards[ogre].defId].name).toBe('Ogre');
  });
});
