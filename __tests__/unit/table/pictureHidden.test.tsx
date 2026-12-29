/**
 * A card a player may not see says nothing when pictures fail: not its name, not its cost, and its picture's address is
 * never asked for, by neither way (an address names the card as surely as its name does). Made-up cards, all with pictures.
 */
import '../../helpers/renders';
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children,
  DraggableCard: ({ children, iid }: { children: unknown; iid: string }) => require('react').createElement(require('react-native').View, { testID: `card-${iid}` }, children),
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => require('react').useMemo(() => ({ scale: { value: 1 }, tx: { value: 0 }, ty: { value: 0 }, fit: () => {}, keepAbove: () => {}, look: () => {} }), []),
  TableViewport: ({ children }: { children: unknown }) => require('react').createElement(require('react-native').View, null, children),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Image } from 'react-native';

import { BoardCard } from '@/components/table/BoardCard';
import { LightCard } from '@/components/table/CombatStage';
import { fileName, setOtherWay } from '@/components/table/pictureRoads';
import { forgetPictures } from '@/components/table/pictures';
import type { CardDef, CardInstance } from '@/game';
import { HIDDEN_DEF } from '@/game/view';
import { busyPhone } from '../../helpers/busyPhone';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

const slug = (name: string) => name.toLowerCase().replace(/\W+/g, '-');
const pictures = (name: string) => ({ imageSmall: `https://cards.scryfall.io/small/front/${slug(name)}.jpg`, imageNormal: `https://cards.scryfall.io/normal/front/${slug(name)}.jpg` });

/** Every address asked for, by any way: drawn, asked for ahead, downloaded. */
let asked: { system: Set<string>; other: Set<string> };
beforeEach(() => {
  jest.useFakeTimers();
  forgetPictures();
  asked = { system: new Set(), other: new Set() };
  jest.spyOn(Image, 'prefetch').mockImplementation(async (uri) => { asked.system.add(uri); return true; });
  setOtherWay(async (uri) => { asked.other.add(uri); return `file:///cache/${fileName(uri)}`; });
});
afterEach(() => { cleanup(); forgetPictures(); jest.restoreAllMocks(); jest.useRealTimers(); });

type Drawn = Pick<ReturnType<typeof render>, 'UNSAFE_queryAllByType' | 'toJSON'>;
/** The system's connection is dead for this long: what isn't there says its words, then is asked for the other way. */
async function dead(s: Drawn, secs = 30): Promise<string> {
  let said = '';
  const shown = new Set<unknown>();
  for (let k = 0; k < secs; k++) {
    for (const i of s.UNSAFE_queryAllByType(Image)) {
      const uri = (i.props.source as { uri?: string }).uri;
      if (uri?.startsWith('file:')) { if (!shown.has(i.props.source)) { shown.add(i.props.source); fireEvent(i, 'load'); } } else if (uri) asked.system.add(uri);
    }
    said += JSON.stringify(s.toJSON());
    await act(async () => { await jest.advanceTimersByTimeAsync(1000); });
  }
  return said;
}
const all = () => [...asked.system, ...asked.other].join(' ');

describe('a card drawn by itself', () => {
  const def: CardDef = { id: 'd1', name: 'Shrouded Thing', typeLine: 'Creature', oracleText: 'Secret words.', ...pictures('Shrouded Thing'), faces: null, colors: [], manaCost: '{3}{U}', power: '4', toughness: '7' };
  const card = { iid: 'c1', defId: 'd1', owner: 1, controller: 1, tapped: false, faceDown: true, faceIndex: 0, counters: {}, attachedTo: null, isToken: false } as unknown as CardInstance;
  const ways: [string, (d: CardDef, c: CardInstance) => ReactElement][] = [
    ['on the board', (d, c) => <BoardCard def={d} card={c} width={150} />],
    ['opened large', (d, c) => <BoardCard def={d} card={c} width={300} large full />],
    ['in the combat lane', (d, c) => <LightCard def={d} card={c} pt={null} width={44} count={1} />],
  ];
  // (Its controller's phone knows the card; the others have only that there is one.)
  it.each(ways.flatMap(([where, draw]) => ([['known', def], ['unknown', HIDDEN_DEF]] as const).map(([k, d]) => [where, k, draw, d] as const)))('face down %s, %s to this phone: no name, no cost, no picture', async (_, _k, draw, d) => {
    const said = await dead(render(draw(d, card)));
    expect(said).toContain('◆');
    expect(said).not.toMatch(/Shrouded|Secret|\{3\}|4\/7/);
    expect(all()).toBe('');
  });
  it.each(ways)('(the same card face up %s says its name and is asked for both ways)', async (_, draw) => {
    expect(await dead(render(draw(def, { ...card, faceDown: false })))).toMatch(/Shrouded Thing/);
    expect(asked.system.size).toBeGreaterThan(0);
    expect(asked.other.size).toBeGreaterThan(0);
  });
});

it('a whole table from one seat: nothing of the other hand, the libraries or a face-down permanent', async () => {
  const kind = (cost: string): Spec => ['Creature — Elemental', cost, ['2', '2'], ''];
  const HIDDEN = ['Shrouded Thing', 'Handheld Thing', 'Buried Thing', 'Mine Buried'];
  const cards: Record<string, Spec> = Object.fromEntries([...HIDDEN, 'Open Thing', 'Mine Handheld'].map((n) => [n, kind('{3}{U}')]));
  const t = new JudgeTable(cards, [
    { battlefield: ['Forest', 'Shrouded Thing', 'Open Thing'], hand: ['Handheld Thing'], library: ['Buried Thing'] },
    { battlefield: ['Forest'], hand: ['Mine Handheld'], library: ['Mine Buried'] },
  ]);
  const down = t.field(0, 'Shrouded Thing');
  t.manual(0, [{ type: 'flip', seat: 0, iid: down, faceDown: true }]);
  expect(t.t.cards[down].faceDown).toBe(true);
  for (const d of Object.values(t.t.defs)) Object.assign(d, pictures(d.name));
  const p = busyPhone(t, 1);
  await p.settle();
  const said = await dead(p.screen as unknown as Drawn);
  // What this seat may see is asked for, both ways …
  for (const n of ['Open Thing', 'Mine Handheld']) {
    expect([...asked.system].join(' ')).toContain(slug(n));
    expect([...asked.other].join(' ')).toContain(slug(n));
    expect(said).toContain(n);
  }
  // … and nothing else: the phone was never even told (the board draws no other hand, so a leak there would not show).
  const told = JSON.stringify(p.state());
  expect(told).toContain(slug('Open Thing'));
  for (const n of HIDDEN) {
    expect(told).not.toContain(n);
    expect(told).not.toContain(slug(n));
    expect(all()).not.toContain(slug(n));
    expect(said).not.toContain(n);
  }
});
