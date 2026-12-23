/**
 * A "can't cast" rule on the card in hand, not only on the player badge (audit leftover, Reflector Mage):
 * after a Reflector-style bounce, the returned card is dimmed in its owner's hand and, lifted, says why;
 * a card of another name is not. Lands are never dimmed by a spell rule. Made-up cards.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-gesture-handler', () => {
  const chain: Record<string, unknown> = new Proxy({}, { get: () => () => chain });
  return { Gesture: { Pan: () => chain }, GestureDetector: ({ children }: { children: unknown }) => children };
});
jest.mock('@/components/table/HandTrack', () => ({
  useHandScroll: () => ({ scroll: {}, scrollTo: () => {} }),
  HandTrack: ({ children }: { children: unknown }) => children,
}));
jest.mock('@/components/table/DragLayer', () => {
  const { Pressable } = require('react-native');
  return {
    DraggableCard: ({ children, iid, onTap }: { children: unknown; iid: string; onTap: (i: string) => void }) =>
      require('react').createElement(Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid) }, children),
    useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
  };
});

import { render, screen } from '@testing-library/react-native';

import type { CardDef } from '@/game';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { castBarred } from '@/components/table/castBarred';
import { HandFan } from '@/components/table/HandFan';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Peak: ['Basic Land — Mountain', '({T}: Add {R}.)'],
  Mirror: ['Creature — Human Wizard', '', ['2', '3'], 3, '{3}'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Cub: ['Creature — Bear', '', ['1', '1'], 1, '{G}'],
};
const rec = (name: string, typeLine: string, abilities: Ability[], pt: [string, string]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt[0], toughness: pt[1] } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
const RECORDS = {
  // "When this enters, return target creature an opponent controls to its owner's hand. That creature's owner can't cast spells with the same name as that creature until your next turn."
  Mirror: rec('Mirror', 'Creature — Human Wizard', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [
    { kind: 'bounce', what: { quantifier: 'target', types: ['creature'], controller: 'opponent' }, to: 'hand' },
    { kind: 'rule', rule: { kind: 'cant', who: 'owner_of_target', what: { quantifier: 'each', noun: 'spell', sameNameAs: 'that' }, action: 'cast_spells' }, duration: 'until_your_next_turn' },
  ] }], ['2', '3']),
};

function bounced() {
  const g = new LiveTable(CARDS, [['Mirror', 'Peak', 'Peak', 'Peak'], ['Bear', 'Cub', 'Forest']], RECORDS);
  g.put(0, 'Peak', 'Peak', 'Peak').put(1, 'Bear');
  g.act({ kind: 'start' });
  const bear = g.field('Bear', 1)[0];
  for (const iid of g.field('Peak')) g.act({ kind: 'activate', seat: 0, iid, index: 0 });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Mirror') });
  for (let i = 0; i < 40 && (g.snap.stack.items.length || g.snap.pending); i++) {
    const q = g.question;
    if (q?.kind === 'choose_objects') g.act({ kind: 'answer', seat: q.seat, answer: [bear] });
    else if (q) g.act({ kind: 'answer', seat: q.seat, answer: q.kind === 'may' ? false : 0 } as never);
    else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  }
  return { g, bear, cub: g.hand('Cub', 1), forest: g.hand('Forest', 1) };
}

describe('"can\'t cast spells with the same name" on the card in hand', () => {
  it('only the returned card is barred, with the rule and its source; the other card and the land are not', () => {
    const { g, bear, cub, forest } = bounced();
    expect(g.t.players[1].zones.hand).toContain(bear);
    const barred = castBarred(g.t, 1, { overlay: g.snap.overlay, behaviourOf: g.behaviourOf });
    expect([...barred.keys()]).toEqual([bear]);
    expect(barred.get(bear)).toMatch(/can't cast spells named Bear \(Mirror\)/);
    expect(barred.has(cub)).toBe(false);
    expect(barred.has(forest)).toBe(false);
    // The caster's own hand is untouched, and without the engine nothing is barred.
    expect(castBarred(g.t, 0, { overlay: g.snap.overlay, behaviourOf: g.behaviourOf }).size).toBe(0);
    expect(castBarred(g.t, 1).size).toBe(0);
  });

  it('in the open hand: dimmed; lifted, it says why', () => {
    const { g, bear, cub } = bounced();
    const barred = castBarred(g.t, 1, { overlay: g.snap.overlay, behaviourOf: g.behaviourOf });
    const { rerender } = render(<HandFan state={g.t} seat={1} selected={null} picks={null} locked={false} onSelect={jest.fn()} onPick={jest.fn()} onMore={jest.fn()} barred={barred} />);
    expect(screen.queryByTestId(`hand-barred-${bear}`)).toBeNull();
    rerender(<HandFan state={g.t} seat={1} selected={bear} picks={null} locked={false} onSelect={jest.fn()} onPick={jest.fn()} onMore={jest.fn()} barred={barred} />);
    expect(screen.getByText(/can't cast spells named Bear \(Mirror\)/)).toBeTruthy();
    rerender(<HandFan state={g.t} seat={1} selected={cub} picks={null} locked={false} onSelect={jest.fn()} onPick={jest.fn()} onMore={jest.fn()} barred={barred} />);
    expect(screen.queryByTestId(`hand-barred-${cub}`)).toBeNull();
    expect(screen.queryByText(/can't cast spells named/)).toBeNull();
  });
});
