/**
 * Keywords and counters as icons on the card (rules engine): printed and granted keywords, with
 * where each came from and for how long when the card is tapped ("Lifelink · from Clinic · until
 * end of turn"); +1/+1 counters as one "+2/+2" chip, never "+1×2"; other counters with a count.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('react-native-gesture-handler', () => {
  const chain: Record<string, unknown> = new Proxy({}, { get: () => () => chain });
  return { Gesture: { Pan: () => chain }, GestureDetector: ({ children }: { children: unknown }) => children };
});

import { render, screen } from '@testing-library/react-native';

import { BoardCard } from '@/components/table/BoardCard';
import { FocusPanel } from '@/components/table/FocusPanel';
import { counterIcons, iconLines, keywordGlyph, keywordIcons } from '@/components/table/cardIcons';
import { MANA_GLYPHS as M } from '@/components/table/manaGlyphs';
import { Pip } from '@/components/table/ManaPips';
import type { TableState } from '@/game';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Clinic: ['Instant', 'Target commander gains lifelink until end of turn.', undefined, 0, '{0}'],
  Boss: ['Legendary Creature — Elf', 'Flying', ['3', '3'], 3, '{2}{G}'],
  Bear: ['Creature — Bear', '', ['2', '2']],
};

/** Gabo's commander Boss (flying) on the battlefield; he casts Clinic on it. */
function granted() {
  const g = new LiveTable(CARDS, [['Boss', 'Bear', 'Clinic'], []]).put(0, 'Boss', 'Bear');
  const boss = g.field('Boss')[0];
  g.t = { ...g.t, cards: { ...g.t.cards, [boss]: { ...g.t.cards[boss], commander: true } } };
  g.act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Clinic') });
  // Only the commander can be targeted ("target commander").
  if (g.question) {
    expect(g.question.kind === 'choose_objects' && g.question.among).toEqual([boss]);
    g.act({ kind: 'answer', seat: 0, answer: [boss] });
  }
  while (g.snap.stack.items.length) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  return { g, boss, engine: { overlay: g.snap.overlay, behaviourOf: g.behaviourOf } };
}

describe('keyword icons', () => {
  it('a granted keyword shows with its source and duration; printed ones say printed', () => {
    const { g, boss, engine } = granted();
    const icons = keywordIcons(g.t, boss, engine);
    expect(icons.map((k) => [k.name, k.source, k.until])).toEqual([['Flying', 'printed', undefined], ['Lifelink', 'Clinic', 'until end of turn']]);
    expect(iconLines(g.t, boss, engine)).toEqual([`${M['ability-flying']} Flying · printed`, `${M['ability-lifelink']} Lifelink · from Clinic · until end of turn`]);
    render(<BoardCard def={g.t.defs[g.t.cards[boss].defId]} card={g.t.cards[boss]} width={90} keywords={icons} />);
    expect(screen.getByLabelText('Boss: Flying, Lifelink')).toBeTruthy();
    expect(screen.getByText(M['ability-lifelink']).props.style).toEqual(expect.arrayContaining([{ fontFamily: 'Mana' }]));
  });

  it('tapping the card lists them (FocusPanel)', () => {
    const { g, boss, engine } = granted();
    render(<FocusPanel state={g.t} iid={boss} mySeat={0} locked={false} maxHeight={600} dispatch={() => true} onFocus={() => {}} onMore={() => {}} onCounters={() => {}} iconLines={(iid) => iconLines(g.t, iid, engine)} />);
    expect(screen.getByText(`${M['ability-lifelink']} Lifelink · from Clinic · until end of turn`)).toBeTruthy();
    expect(screen.getByText(M['ability-lifelink']).props.style).toEqual({ fontFamily: 'Mana' });
  });

  it('the grant ends at cleanup', () => {
    const { g, boss } = granted();
    while (g.t.turn === 1) g.act(g.snap.pending ? { kind: 'answer', seat: g.snap.pending.seat, answer: g.question?.kind === 'choose_objects' ? [] : 0 } : { kind: 'pass', seat: g.snap.stack.priority! });
    expect(keywordIcons(g.t, boss, { overlay: g.snap.overlay, behaviourOf: g.behaviourOf }).map((k) => k.name)).toEqual(['Flying']);
  });

  it('no engine, no keyword icons', () => {
    const { g, boss } = granted();
    expect(keywordIcons(g.t, boss)).toEqual([]);
  });
});

describe('counter icons', () => {
  const card = (counters: Record<string, number>) => ({ counters });
  it('+1/+1 counters are one "+2/+2" chip; -1/-1 net them', () => {
    expect(counterIcons(card({ '+1/+1': 2 })).map((c) => c.text)).toEqual(['+2/+2']);
    expect(counterIcons(card({ '-1/-1': 1 })).map((c) => c.text)).toEqual(['−1/−1']);
    expect(counterIcons(card({ '+1/+1': 3, loyalty: 4, charge: 1 })).map((c) => `${c.glyph}${c.text}`)).toEqual(['+3/+3', `${M['counter-loyalty']}4`, `${M['counter-charge']}1`]);
  });
  it('on the card: the total only, never a "+2/+2" or "+1×2" pill beside it', () => {
    const { g } = granted();
    const bear = g.field('Bear')[0];
    const t: TableState = { ...g.t, cards: { ...g.t.cards, [bear]: { ...g.t.cards[bear], counters: { '+1/+1': 2, loyalty: 3 } } } };
    render(<BoardCard def={t.defs[t.cards[bear].defId]} card={t.cards[bear]} width={90} />);
    // The total is the one number on the card: no "+2/+2" pill beside it (it would read as extra).
    expect(screen.queryByText('+2/+2')).toBeNull();
    expect(screen.getByText(`${M['counter-loyalty']}3`)).toBeTruthy();
    expect(screen.getByText(M['counter-loyalty']).props.style).toEqual({ fontFamily: 'Mana' });
    expect(screen.queryByText(/×/)).toBeNull();
  });
});

describe('Mana font symbols', () => {
  it('keywords map to the font\'s ability symbols, with the old icon only where it has none', () => {
    expect(keywordGlyph('flying')).toBe(M['ability-flying']);
    expect(keywordGlyph('first strike')).toBe(M['ability-first-strike']);
    expect(keywordGlyph('ward {2}')).toBe(M['ability-ward']);
    expect(keywordGlyph('annihilator 2')).toBe(M['ability-annihilator']);
    expect(keywordGlyph('protection from red')).toBe(M['ability-protection-red']);
    expect(keywordGlyph('protection from artifacts')).toBe(M['ability-protection']);
    expect(keywordGlyph('hexproof from blue')).toBe(M['ability-hexproof-blue']);
    expect(keywordGlyph('split second')).toBe('⏱');
    expect(keywordGlyph('banding')).toBe('Ba');
  });
  it('counters too: loyalty, shield, a flying counter; poison keeps its icon', () => {
    const glyphs = counterIcons({ counters: { loyalty: 1, shield: 1, flying: 1, poison: 1 } }).map((c) => c.glyph);
    expect(glyphs).toEqual([M['counter-loyalty'], M['counter-shield'], M['ability-flying'], '☣']);
  });
  it('pay-sheet pips draw the mana symbol in the font and keep their labels', () => {
    render(<><Pip k="G" /><Pip k="2" /><Pip k="any" /></>);
    expect(screen.getByLabelText('green')).toBeTruthy();
    expect(screen.getByText(M.g).props.style).toEqual(expect.objectContaining({ fontFamily: 'Mana' }));
    expect(screen.getByLabelText('2 generic')).toBeTruthy();
    expect(screen.getByText(M['2'])).toBeTruthy();
    expect(screen.getByText('✶')).toBeTruthy();
  });
});
