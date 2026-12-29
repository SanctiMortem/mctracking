jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));
/**
 * Casting pays at once when there is nothing to choose (hooks/payAtOnce.ts; the menus contract, step 8): the plain case and
 * its Undo, then one case per condition, each of which must open the pay sheet as before.
 */
import { act } from '@testing-library/react-native';

import type { CardDef } from '@/game';
import { BEAR, def, FOREST, game, MYSTIC, SWAMP } from './countedManaTable';

const RITE = def('Green Rite', 'Sorcery', 'You gain 1 life.', null, '{G}');
type T = Awaited<ReturnType<typeof game>>;
const toHand = (t: T, name: string) => { const iid = t.take(name); act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [iid], to: 'hand' }); }); return iid; };
const tapped = (t: T) => t.g().state.players[0].zones.battlefield.filter((i) => t.g().state.cards[i].tapped).map((i) => t.g().state.defs[t.g().state.cards[i].defId].name).sort();
const stack = (t: T) => t.r().snap.stack.items.map((i) => i.source.name);
const press = (t: T, iid: string, label = 'Cast') => act(() => t.r().cardActions(iid).find((a) => a.label === label)!.onPress());
/** A table with these permanents of yours, next turn, and this card in hand; its Cast pressed. */
async function cast(card: CardDef, field: string[], extra: CardDef[] = [], before?: (t: T, iids: string[]) => void, label?: string) {
  const known = new Set([BEAR.name, FOREST.name, MYSTIC.name]);
  const t = await game([...(known.has(card.name) ? [] : [card]), ...extra]);
  const iids = t.onto(...field);
  t.nextTurn();
  const iid = toHand(t, card.name);
  before?.(t, iids);
  press(t, iid, label);
  return { t, iid, iids };
}
const atOnce = (t: T, name: string, pays: string[]) => { expect(t.r().payAsk).toBeNull(); expect(t.r().error).toBeNull(); expect([stack(t), tapped(t), t.pool()]).toEqual([[name], pays, {}]); };
const asks = (t: T, more: object = {}) => { expect(t.r().payAsk).toMatchObject({ kind: 'cast', ...more }); expect([stack(t), tapped(t)]).toEqual([[], []]); };

test('five Forests, a spell for two: cast at once with two of them, and one Undo takes back the spell and untaps both', async () => {
  const { t, iid } = await cast(BEAR, ['Forest', 'Forest', 'Forest', 'Forest', 'Forest']);
  atOnce(t, BEAR.name, ['Forest', 'Forest']);
  act(() => t.g().undo());
  expect([stack(t), tapped(t), t.g().state.players[0].zones.hand.includes(iid)]).toEqual([[], [], true]);
  expect(t.r().payAsk).toBeNull();
});

test('everything that could pay is needed: at once, a creature that only taps too', async () => {
  const { t } = await cast(BEAR, ['Forest', 'Elvish Mystic']);
  atOnce(t, BEAR.name, ['Elvish Mystic', 'Forest']);
});

test('a source that could not pay any part of it is no choice', async () => {
  const { t } = await cast(RITE, ['Forest', 'Swamp'], [SWAMP]);
  atOnce(t, RITE.name, ['Forest']);
});

describe('the sheet opens as before', () => {
  test('1. the suggestion falls short', async () => { const { t } = await cast(BEAR, ['Forest']); asks(t, { suggested: null }); });
  test('2. an X', async () => { const { t } = await cast(def('Hydra Kin', 'Creature — Hydra', '', ['1', '1'], '{X}{G}'), ['Forest']); asks(t, { x: 0 }); });
  test('3. an extra cost to offer', async () => { const { t } = await cast(def('Kicked Bear', 'Creature — Bear', 'Kicker {2} (You may pay an additional {2} as you cast this spell.)\nWhen this creature enters, if it was kicked, draw a card.', ['1', '1'], '{G}'), ['Forest']); expect(t.r().payAsk?.extras).toHaveLength(1); asks(t); });
  test('4. two ways to cast it that can be used', async () => {
    const flash = def('Echoing Rite', 'Sorcery', 'You gain 1 life.\nOverload {G}{G} (You may cast this spell for its overload cost. If you do, change "target" in its text to "each.")', null, '{G}');
    const { t, iid } = await cast(flash, ['Forest', 'Forest']);
    if (t.r().cardActions(iid).filter((a) => /^Cast( |$)/.test(a.label) && !a.disabled).length < 2) throw new Error('the card must have two ways');
    asks(t);
    act(() => t.r().closePay());
    // Also when one of them is picked by its own name (a row of its menu).
    press(t, iid, t.r().cardActions(iid).filter((a) => /^Cast /.test(a.label))[0].label);
    asks(t);
  });
  test('5. mana is floating', async () => { const { t } = await cast(BEAR, ['Forest', 'Forest', 'Forest'], [], (x, iids) => { x.tapFor(iids[0]); }); expect(t.r().payAsk).toMatchObject({ kind: 'cast', total: 2 }); expect(stack(t)).toEqual([]); });
  test('6. a source is sacrificed, or costs life', async () => {
    const gem = def('Gem', 'Artifact — Treasure', '{T}, Sacrifice this artifact: Add one mana of any color.', null, '');
    asks((await cast(BEAR, ['Forest', 'Gem'], [gem])).t);
    const pain = def('Sore Grove', 'Land', '{T}: Add {G}. This land deals 1 damage to you.', null, '');
    asks((await cast(BEAR, ['Forest', 'Sore Grove'], [pain])).t);
  });
  test('6. the colours spent matter to the spell', async () => {
    const { t } = await cast(def('Sunny Bear', 'Creature — Bear', 'Converge — This creature enters with a +1/+1 counter on it for each color of mana spent to cast it.', ['0', '0'], '{1}{G}'), ['Forest', 'Forest']);
    asks(t);
  });
  test('7. another payment would do: other lands, a creature, a land with something on it', async () => {
    asks((await cast(BEAR, ['Forest', 'Forest', 'Swamp'], [SWAMP])).t);
    asks((await cast(BEAR, ['Forest', 'Forest', 'Elvish Mystic'])).t);
    asks((await cast(BEAR, ['Forest', 'Forest', 'Forest'], [], (t, iids) => { act(() => { t.g().dispatch({ type: 'counter', seat: 0, iid: iids[0], kind: 'charge', delta: 1 } as never); }); })).t);
  });
  test('7. mana the sheet cannot tap by itself (a Signet)', async () => {
    asks((await cast(BEAR, ['Forest', 'Forest', 'Forest', 'Moss Signet'], [def('Moss Signet', 'Artifact', '{1}, {T}: Add {B}{G}.', null, '{2}')])).t);
  });
});

test('an ability still opens the sheet, whatever pays it', async () => {
  const totem = def('Moss Totem', 'Artifact', '{2}: You gain 1 life.', null, '{1}');
  const t = await game([totem]);
  const [iid] = t.onto('Moss Totem', 'Forest', 'Forest');
  t.nextTurn();
  press(t, iid, 'Activate');
  expect(t.r().payAsk).toMatchObject({ kind: 'activate', total: 2 });
});
