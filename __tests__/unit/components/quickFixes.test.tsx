/** Small fixes: the deck form asks before closing, the "⋯" menu of deck rows, and the stats carousel that stops turning. */
jest.mock('react-i18next', () => {
  const en = jest.requireActual('../../../locales/en.json');
  const t = (k: string, v: Record<string, unknown> = {}) => {
    const s = k.split('.').reduce((o: any, p) => o?.[p], en);
    return typeof s === 'string' ? s.replace(/\{\{(\w+)\}\}/g, (_, n) => String(v[n])) : k;
  };
  return { useTranslation: () => ({ t }) };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/services/scryfall', () => ({ autocomplete: async () => [], findCommander: async () => null }));
jest.mock('@/components/stats/HighlightMedallion', () => ({ HighlightMedallion: () => null }));
let mockReduceMotion = false;
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => mockReduceMotion }));

import { FlatList, Modal } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { DeckForm } from '@/components/decks/DeckForm';
import { DeckList } from '@/components/decks/DeckList';
import { PodHighlightsCarousel } from '@/components/stats/PodHighlightsCarousel';

const deck = (over = {}): any => ({
  id: 'd1',
  name: 'Angel Choir',
  description: null,
  moxfieldUrl: null,
  archivedAt: null,
  commander: { id: 'c1', scryfallId: 's1', name: 'Giada', colorIdentity: ['W'], artCrop: null, isPartner: false },
  commander2: null,
  ...over,
});

describe('deck form: closing', () => {
  const onClose = jest.fn();
  const open = (d: any = null) => {
    onClose.mockClear();
    render(<DeckForm visible deck={d} onSave={jest.fn()} onClose={onClose} onCreateCommander={jest.fn()} />);
  };
  const tapOutside = () => fireEvent.press(screen.getByTestId('deck-form-backdrop'));
  const androidBack = () => act(() => screen.UNSAFE_getByType(Modal).props.onRequestClose());

  it.each([['new', null], ['edit', deck()], ['edit with partner', deck({ description: 'x', commander2: deck().commander })]])(
    '%s, nothing changed: closes at once',
    (_, d) => {
      open(d);
      tapOutside();
      expect(onClose).toHaveBeenCalledTimes(1);
    },
  );

  it('new with a pasted list: asks on outside tap, Cancel and Android back; keeps the text until Discard', () => {
    open();
    const list = screen.getByPlaceholderText(/1 Sol Ring/);
    fireEvent.changeText(list, '1 Forest');
    for (const close of [tapOutside, () => fireEvent.press(screen.getByText('Cancel')), androidBack]) {
      close();
      expect(screen.getByText('Discard this deck?')).toBeTruthy();
      fireEvent.press(screen.getByText('Keep editing'));
      expect(screen.queryByText('Discard this deck?')).toBeNull();
    }
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText(/1 Sol Ring/).props.value).toBe('1 Forest');
    tapOutside();
    fireEvent.press(screen.getByText('Discard'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a commander typed but not picked counts', () => {
    open();
    fireEvent.changeText(screen.getByPlaceholderText(/Atraxa/), 'Gia');
    tapOutside();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('edit: asks after a change, not after putting it back', () => {
    open(deck());
    const name = screen.getByDisplayValue('Angel Choir');
    fireEvent.changeText(name, 'Angels');
    tapOutside();
    expect(screen.getByText('Discard your changes?')).toBeTruthy();
    fireEvent.press(screen.getByText('Keep editing'));
    fireEvent.changeText(name, 'Angel Choir');
    tapOutside();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('deck row menu', () => {
  const on = { onTap: jest.fn(), onEdit: jest.fn(), onDelete: jest.fn(), onArchiveToggle: jest.fn() };
  beforeEach(() => Object.values(on).forEach((f) => f.mockClear()));

  it('Edit is on the row; Remove is behind "⋯" and asks, naming the deck', () => {
    render(<DeckList decks={[deck()]} {...on} />);
    fireEvent.press(screen.getByLabelText('Edit Angel Choir'));
    expect(on.onEdit).toHaveBeenCalled();
    expect(screen.queryByText('Remove')).toBeNull();

    fireEvent.press(screen.getByLabelText('More options for Angel Choir'));
    fireEvent.press(screen.getByLabelText('Remove Angel Choir'));
    expect(screen.getByText(/Remove "Angel Choir"\?/)).toBeTruthy();
    expect(on.onDelete).not.toHaveBeenCalled();
    fireEvent.press(screen.getByText('Cancel'));
    expect(on.onDelete).not.toHaveBeenCalled();

    fireEvent.press(screen.getByLabelText('More options for Angel Choir'));
    fireEvent.press(screen.getByLabelText('Remove Angel Choir'));
    fireEvent.press(screen.getByText('Remove'));
    expect(on.onDelete).toHaveBeenCalledWith(expect.objectContaining({ id: 'd1' }));
    expect(screen.queryByText(/Remove "Angel Choir"\?/)).toBeNull();
    expect(on.onTap).not.toHaveBeenCalled();
  });

  it('an archived deck offers Unarchive', () => {
    render(<DeckList decks={[deck({ archivedAt: '2026-12-01' })]} {...on} />);
    fireEvent.press(screen.getByLabelText('More options for Angel Choir'));
    fireEvent.press(screen.getByLabelText('Unarchive Angel Choir'));
    fireEvent.press(screen.getByText('Unarchive'));
    expect(on.onArchiveToggle).toHaveBeenCalledTimes(1);
  });
});

describe('stats carousel', () => {
  const data: any = { total_matches: 5, total_players: 4, total_play_time_seconds: 3600, total_life_lost_pod: 100, longest_match_seconds: 0 };
  let scroll: jest.SpyInstance;
  beforeEach(() => {
    mockReduceMotion = false;
    jest.useFakeTimers();
    scroll = jest.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  });
  afterEach(() => {
    scroll.mockRestore();
    jest.useRealTimers();
  });
  const open = () => {
    render(<PodHighlightsCarousel data={data} loading={false} />);
    const frame = screen.getByTestId('highlights-carousel').children[0] as any;
    fireEvent(frame, 'layout', { nativeEvent: { layout: { width: 304 } } });
  };
  const wait = () => act(() => void jest.advanceTimersByTime(20000));

  it('turns by itself until the first touch, then never again', () => {
    open();
    wait();
    expect(scroll).toHaveBeenCalledTimes(3);
    fireEvent(screen.getByTestId('highlights-carousel'), 'touchStart');
    wait();
    expect(scroll).toHaveBeenCalledTimes(3);
  });

  it('does not turn with Reduce Motion on', () => {
    mockReduceMotion = true;
    open();
    wait();
    expect(scroll).not.toHaveBeenCalled();
  });
});
