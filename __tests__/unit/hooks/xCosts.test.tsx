/**
 * X costs on the pay sheet, the way the phone runs them (records by name, useGoldfish + useRulesEngine,
 * the pay sheet's X stepper and sources): X is part of the total before paying; floating mana and the
 * tapped sources cover {X} plus the rest, colours checked; auto-pay covers it. Spells (Tyvar's Stand,
 * a Hydra from Treasures, Walking Ballista's {X}{X}), abilities (Kessig Wolf Run), "X can't be 0"
 * (Lair of the Hydra), a cost reducer on the generic part X included (Foundry Inspector + Stonecoil
 * Serpent), leftover floating mana, and a partial payment that warns but goes through.
 */
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => {
  const { Pressable } = require('react-native');
  return {
    DragProvider: ({ children }: { children: unknown }) => children,
    DraggableCard: ({ children, iid, onTap }: { children: unknown; iid: string; onTap: (i: string) => void }) =>
      require('react').createElement(Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid) }, children),
    useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
  };
});
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 } }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

import { act, render, renderHook, screen } from '@testing-library/react-native';

import { POST } from '@/app/api/table/records+api';
import { PaySheet } from '@/components/table/RulesPanel';
import type { CardDef, TableDeck } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { buildCatalog, namesWithoutOracleId, oracleIdsOf, type CouncilRecords } from '@/rules/engine/catalog';
import { predefinedTokenDef } from '@/rules/engine/tokens';

const def = (name: string, typeLine: string, oracleText: string, manaCost: string, pt?: [string, string]): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: ['G'], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost });
const STAND = def("Tyvar's Stand", 'Instant', 'Target creature you control gets +X/+X and gains hexproof and indestructible until end of turn. (It can\'t be the target of spells or abilities your opponents control. Damage and effects that say "destroy" don\'t destroy it.)', '{X}{G}');
const HYDRA = def('Mistcutter Hydra', 'Creature — Hydra', "This spell can't be countered.\nHaste, protection from blue\nThis creature enters with X +1/+1 counters on it.", '{X}{G}', ['0', '0']);
const BALLISTA = def('Walking Ballista', 'Artifact Creature — Construct', 'This creature enters with X +1/+1 counters on it.\n{4}: Put a +1/+1 counter on this creature.\nRemove a +1/+1 counter from this creature: It deals 1 damage to any target.', '{X}{X}', ['0', '0']);
const SERPENT = def('Stonecoil Serpent', 'Artifact Creature — Snake', 'Reach, trample, protection from multicolored\nThis creature enters with X +1/+1 counters on it.', '{X}', ['0', '0']);
const INSPECTOR = def('Foundry Inspector', 'Artifact Creature — Construct', 'Artifact spells you cast cost {1} less to cast.', '{3}', ['3', '2']);
const WOLF_RUN = def('Kessig Wolf Run', 'Land', '{T}: Add {C}.\n{X}{R}{G}, {T}: Target creature gets +X/+0 and gains trample until end of turn.', '');
const LAIR = def('Lair of the Hydra', 'Land', "If you control two or more other lands, this land enters tapped.\n{T}: Add {G}.\n{X}{G}: Until end of turn, this land becomes an X/X green Hydra creature. It's still a land. X can't be 0.", '');
const BEAR = def('Grizzly Bears', 'Creature — Bear', '', '{1}{G}', ['2', '2']);
const FOREST = def('Forest', 'Basic Land — Forest', '({T}: Add {G}.)', '');
const MOUNTAIN = def('Mountain', 'Basic Land — Mountain', '({T}: Add {R}.)', '');
const ALL = [STAND, HYDRA, BALLISTA, SERPENT, INSPECTOR, WOLF_RUN, LAIR, BEAR, FOREST, MOUNTAIN];

async function table(field: string[], hand: string[]) {
  const res = await POST(new Request('http://x/api/table/records', { method: 'POST', body: JSON.stringify({ oracle_ids: oracleIdsOf(ALL), names: namesWithoutOracleId(ALL) }) }));
  const catalog = buildCatalog([{ seat: 0, defs: ALL }], ((await res.json()) as { data: CouncilRecords }).data);
  const deck: TableDeck = { deckId: 'd', name: 'X', commanders: [], library: ALL.map((d) => ({ def: d, quantity: 8 })) };
  const h = renderHook(() => useRulesEngine(useGoldfish(deck, 'You'), catalog));
  const g = () => h.result.current.game;
  const r = () => h.result.current.rules!;
  act(() => { g().dispatch({ type: 'keep', seat: 0 }); });
  // Turn 1 draws a card (504.1); these tests count from a hand of seven, so it goes back on top.
  act(() => { const hand = g().state.players[0].zones.hand; g().dispatch({ type: 'move', seat: 0, iids: [hand[hand.length - 1]], to: 'library' }); });
  const taken = new Set<string>();
  const take = (name: string) => {
    const s = g().state;
    const i = [...s.players[0].zones.library, ...s.players[0].zones.hand].find((x) => s.defs[s.cards[x].defId].name === name && !taken.has(x))!;
    taken.add(i);
    return i;
  };
  const onField = field.map(take);
  act(() => { g().dispatch({ type: 'move', seat: 0, iids: onField, to: 'battlefield' }); });
  // A new turn: everything untaps and nothing is summoning sick; the hand is set after the draw.
  act(() => { g().dispatch({ type: 'next_turn', seat: 0 }); });
  const inHand = hand.map(take);
  act(() => { g().dispatch({ type: 'move', seat: 0, iids: inHand, to: 'hand' }); });
  const tapFor = (iid: string) => { const a = r().tapAbilities(iid).find((x) => x.mana)!; act(() => { r().act({ kind: 'activate', seat: 0, iid, index: a.index, face: a.face }); }); };
  const resolve = () => { for (let i = 0; i < 6 && (r().snap.stack.items.length || r().snap.pending); i++) { const q = r().snap.private['0']?.question as { kind: string; among?: string[] } | undefined; act(() => { r().act(q ? { kind: 'answer', seat: 0, answer: q.kind === 'choose_objects' ? [q.among![0]] : 0 } : { kind: 'pass', seat: 0 }); }); } };
  return { g, r, onField, inHand, tapFor, resolve };
}

it("Tyvar's Stand at X=3: the sheet's total counts X; one floating {G} plus three Forests pay {3}{G}; +3/+3", async () => {
  const t = await table(['Forest', 'Forest', 'Forest', 'Forest', 'Grizzly Bears'], ["Tyvar's Stand"]);
  const [f1, f2, f3, f4, bear] = t.onField;
  t.tapFor(f1); // {G} floating
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: t.inHand[0] }); });
  expect(t.r().payAsk?.x).toBe(0);
  act(() => { t.r().setPayX(3); });
  const ask = t.r().payAsk!;
  expect([ask.total, ask.parts.generic, ask.parts.colored]).toEqual([4, 3, { G: 1 }]);
  expect(ask.suggested).toEqual(expect.arrayContaining([f2, f3, f4]));
  expect(ask.suggested).toHaveLength(3);
  render(<PaySheet state={t.g().state} rules={t.r()} />);
  expect(screen.getByLabelText('X is 3')).toBeTruthy();
  expect(screen.getByLabelText('Cost {3}{G}')).toBeTruthy();
  screen.unmount();
  act(() => { t.r().pay(ask, { sources: ask.suggested! }); });
  expect(t.r().snap.recent ?? []).not.toEqual(expect.arrayContaining([expect.stringMatching(/pay it by hand/)]));
  expect(t.r().snap.pool?.['0'] ?? {}).toEqual({});
  expect(t.r().snap.stack.items[0]?.cast?.x).toBe(3);
  t.resolve();
  expect(t.g().state.cards[bear]).toBeTruthy();
  expect(t.r().snap.overlay.pumps.find((p) => p.iid === bear)).toEqual(expect.objectContaining({ power: 3, toughness: 3 }));
});

it('a Hydra paid from Treasures: Mistcutter Hydra at X=2 ({2}{G}) from three Treasures; it enters with 2 counters', async () => {
  const t = await table([], ['Mistcutter Hydra']);
  act(() => { t.g().dispatch({ type: 'token_create', seat: 0, def: predefinedTokenDef('Treasure')!, count: 3 }); });
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: t.inHand[0] }); });
  act(() => { t.r().setPayX(2); });
  const ask = t.r().payAsk!;
  expect(ask.total).toBe(3);
  expect(ask.suggested).toHaveLength(3); // auto-pay: the three Treasures
  act(() => { t.r().pay(ask, { sources: ask.suggested!, colors: Object.fromEntries(ask.suggested!.map((i) => [i, 'G' as const])) }); });
  expect(t.r().snap.stack.items[0]?.source.name).toBe('Mistcutter Hydra');
  expect(t.g().state.players[0].zones.battlefield.filter((i) => t.g().state.cards[i].isToken)).toHaveLength(0);
  t.resolve();
  const hydra = t.inHand[0];
  expect(t.g().state.cards[hydra].counters['+1/+1']).toBe(2);
});

it("Walking Ballista's {X}{X}: X=2 costs 4", async () => {
  const t = await table(['Forest', 'Forest', 'Forest', 'Forest'], ['Walking Ballista']);
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: t.inHand[0] }); });
  act(() => { t.r().setPayX(2); });
  expect(t.r().payAsk!.total).toBe(4);
  expect(t.r().payAsk!.suggested).toHaveLength(4);
});

it("an ability with X: Kessig Wolf Run {X}{R}{G} at X=2 pays from four lands; the Bear gets +2/+0", async () => {
  const t = await table(['Kessig Wolf Run', 'Mountain', 'Forest', 'Forest', 'Forest', 'Grizzly Bears'], []);
  const [run, , , , , bear] = t.onField;
  const ab = t.r().tapAbilities(run).find((x) => !x.mana)!;
  act(() => { t.r().castOrActivate({ kind: 'activate', iid: run, index: ab.index, face: ab.face }); });
  expect(t.r().payAsk?.x).toBe(0);
  act(() => { t.r().setPayX(2); });
  const ask = t.r().payAsk!;
  expect([ask.total, ask.parts.colored]).toEqual([4, { R: 1, G: 1 }]);
  expect(ask.suggested).toHaveLength(4);
  act(() => { t.r().pay(ask, { sources: ask.suggested! }); });
  expect(t.r().snap.recent ?? []).not.toEqual(expect.arrayContaining([expect.stringMatching(/pay it by hand/)]));
  t.resolve();
  expect(t.r().snap.overlay.pumps.find((p) => p.iid === bear)).toEqual(expect.objectContaining({ power: 2, toughness: 0 }));
});

it("X can't be 0 (Lair of the Hydra): the stepper starts at 1 and won't go lower; X=0 is refused", async () => {
  const t = await table(['Lair of the Hydra', 'Forest', 'Forest'], []);
  const lair = t.onField[0];
  const ab = t.r().cardActions(lair).find((a) => a.label === 'Activate')!;
  act(() => { ab.onPress(); });
  expect([t.r().payAsk?.x, t.r().payAsk?.xMin, t.r().payAsk?.total]).toEqual([1, 1, 2]);
  act(() => { t.r().setPayX(0); });
  expect(t.r().payAsk?.x).toBe(1);
  act(() => { t.r().closePay(); });
  const index = t.r().abilitiesOf(lair).find((a) => a.kind === 'activated')!.index;
  act(() => { t.r().act({ kind: 'activate', seat: 0, iid: lair, index, x: 0, pay: { self: true } }); });
  expect(t.r().error).toMatch(/X can't be 0/);
});

it('a cost reducer takes from the generic part, X included: Foundry Inspector makes Stonecoil Serpent at X=3 cost 2', async () => {
  const t = await table(['Foundry Inspector', 'Forest', 'Forest'], ['Stonecoil Serpent']);
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: t.inHand[0] }); });
  act(() => { t.r().setPayX(3); });
  const ask = t.r().payAsk!;
  expect(ask.total).toBe(2);
  expect(ask.lines.join(' ')).toMatch(/− 1 \(Foundry Inspector\)/);
  act(() => { t.r().pay(ask, { sources: ask.suggested! }); });
  t.resolve();
  expect(t.g().state.cards[t.inHand[0]].counters['+1/+1']).toBe(3);
});

it('X chosen with mana already floating: {G}{G} floating covers part of X=3; only two Forests more', async () => {
  const t = await table(['Forest', 'Forest', 'Forest', 'Forest', 'Grizzly Bears'], ["Tyvar's Stand"]);
  t.tapFor(t.onField[0]); t.tapFor(t.onField[1]);
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: t.inHand[0] }); });
  act(() => { t.r().setPayX(3); });
  expect(t.r().payAsk!.suggested).toHaveLength(2);
});

it('a partial payment warns but goes through: X=3 with only two Forests', async () => {
  const t = await table(['Forest', 'Forest', 'Grizzly Bears'], ["Tyvar's Stand"]);
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: t.inHand[0] }); });
  act(() => { t.r().setPayX(3); });
  const ask = t.r().payAsk!;
  expect(ask.suggested).toBeNull(); // the sheet: "can't cover it all"
  act(() => { t.r().pay(ask, { sources: [t.onField[0], t.onField[1]], short: { paid: 2, expected: 4 } }); });
  expect(t.r().error).toBeNull();
  expect(t.r().snap.stack.items[0]?.cast?.x).toBe(3);
  expect(t.r().snap.recent).toEqual(expect.arrayContaining([expect.stringMatching(/cast for 2 \(engine expected 4\)/)]));
});
