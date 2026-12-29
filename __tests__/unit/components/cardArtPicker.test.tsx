const mockApi = jest.fn();
jest.mock('@/services/api', () => ({ apiFetch: (...a: unknown[]) => mockApi(...a) }));
jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ getToken: async () => 'tok' }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: { count?: number }) => (o?.count !== undefined ? `${k}:${o.count}` : k) }) }));

/**
 * The art picker on the deck page (components/decks/CardArtPicker.tsx): the printings are asked when it opens; a
 * tap on one saves it, once, and closes; the one in use is marked and just closes; "Default art" goes back.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { CardArtPicker } from '@/components/decks/CardArtPicker';
import en from '@/locales/en.json';
import es from '@/locales/es.json';

const P = (id: string, set: string, kind: string | null = null) => ({ scryfallId: id, set, setName: set, year: 2023, kind, imageNormal: `https://cards.scryfall.io/normal/front/a/b/${id}.jpg` });
beforeEach(() => { mockApi.mockReset(); });

it('asks for the printings when opened, marks the one in use, and a tap on another saves it and closes', async () => {
  mockApi.mockResolvedValueOnce({ success: true, data: { printings: [P('a', 'C21'), P('b', 'LTC', 'borderless'), P('c', 'CMM')], in_use: 'a' } });
  const onChosen = jest.fn(), onClose = jest.fn();
  render(<CardArtPicker deckId="d1" rawName="Sol Ring" name="Sol Ring" visible onClose={onClose} onChosen={onChosen} />);
  await waitFor(() => expect(screen.getAllByTestId('art-tile')).toHaveLength(3));
  expect(mockApi.mock.calls[0][0]).toBe('/api/decks/d1/card-art?name=Sol%20Ring');
  expect(screen.getAllByText('cardArt.inUse')).toHaveLength(1);
  expect(screen.getByText('cardArt.kind.borderless')).toBeTruthy();
  expect(screen.getAllByTestId('art-tile').map((x) => x.props.accessibilityState.checked)).toEqual([true, false, false]);
  mockApi.mockResolvedValueOnce({ success: true, data: { changed: 1 } });
  fireEvent.press(screen.getByTestId('art-everywhere'));
  // Two quick taps: one request.
  await act(async () => { fireEvent.press(screen.getAllByTestId('art-tile')[1]); fireEvent.press(screen.getAllByTestId('art-tile')[2]); });
  expect(mockApi).toHaveBeenCalledTimes(2);
  expect(mockApi.mock.calls[1]).toEqual(['/api/decks/d1/card-art', 'PUT', { raw_name: 'Sol Ring', scryfall_id: 'b', image_url: P('b', 'LTC').imageNormal, all_decks: true }, 'tok']);
  expect(onChosen).toHaveBeenCalledWith({ scryfallId: 'b', imageUrl: P('b', 'LTC').imageNormal });
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('the one in use just closes, with no request; with "my other decks" ticked it is saved for them', async () => {
  mockApi.mockResolvedValueOnce({ success: true, data: { printings: [P('a', 'C21'), P('b', 'LTC')], in_use: 'a' } });
  const onChosen = jest.fn(), onClose = jest.fn();
  render(<CardArtPicker deckId="d1" rawName="Sol Ring" name="Sol Ring" visible onClose={onClose} onChosen={onChosen} />);
  await waitFor(() => expect(screen.getAllByTestId('art-tile')).toHaveLength(2));
  await act(async () => { fireEvent.press(screen.getAllByTestId('art-tile')[0]); });
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onChosen).not.toHaveBeenCalled();
  expect(mockApi).toHaveBeenCalledTimes(1);
  fireEvent.press(screen.getByTestId('art-everywhere'));
  mockApi.mockResolvedValueOnce({ success: true, data: { changed: 2 } });
  await act(async () => { fireEvent.press(screen.getAllByTestId('art-tile')[0]); });
  expect(mockApi).toHaveBeenCalledTimes(2);
  expect(mockApi.mock.calls[1][2]).toMatchObject({ scryfall_id: 'a', all_decks: true });
});

it('"Default art" is there only when one was chosen, and clears it', async () => {
  mockApi.mockResolvedValueOnce({ success: true, data: { printings: [P('a', 'C21'), P('b', 'LTC')], in_use: null } });
  const first = render(<CardArtPicker deckId="d1" rawName="Sol Ring" name="Sol Ring" visible onClose={() => {}} onChosen={() => {}} />);
  await waitFor(() => expect(screen.getAllByTestId('art-tile')).toHaveLength(2));
  expect(screen.queryByTestId('art-default')).toBeNull();
  first.unmount();
  mockApi.mockResolvedValueOnce({ success: true, data: { printings: [P('a', 'C21'), P('b', 'LTC')], in_use: 'b' } });
  const onChosen = jest.fn();
  render(<CardArtPicker deckId="d1" rawName="Sol Ring" name="Sol Ring" visible onClose={() => {}} onChosen={onChosen} />);
  await waitFor(() => expect(screen.getByTestId('art-default')).toBeTruthy());
  mockApi.mockResolvedValueOnce({ success: true, data: { changed: 1 } });
  await act(async () => { fireEvent.press(screen.getByTestId('art-default')); });
  expect(mockApi.mock.calls[2][2]).toMatchObject({ scryfall_id: null, image_url: null });
  expect(onChosen).toHaveBeenCalledWith({ scryfallId: null, imageUrl: null });
});

it('says so when the printings cannot be loaded, and when saving fails it stays open', async () => {
  mockApi.mockRejectedValueOnce(new Error('offline'));
  const first = render(<CardArtPicker deckId="d1" rawName="Sol Ring" name="Sol Ring" visible onClose={() => {}} onChosen={() => {}} />);
  await waitFor(() => expect(screen.getByText('cardArt.error')).toBeTruthy());
  first.unmount();
  mockApi.mockResolvedValueOnce({ success: true, data: { printings: [P('a', 'C21'), P('b', 'LTC')], in_use: null } });
  const onClose = jest.fn();
  render(<CardArtPicker deckId="d1" rawName="Sol Ring" name="Sol Ring" visible onClose={onClose} onChosen={() => {}} />);
  await waitFor(() => expect(screen.getAllByTestId('art-tile')).toHaveLength(2));
  mockApi.mockRejectedValueOnce(new Error('500'));
  await act(async () => { fireEvent.press(screen.getAllByTestId('art-tile')[0]); });
  expect(screen.getByText('cardArt.failed')).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
  // Another tap tries again.
  mockApi.mockResolvedValueOnce({ success: true, data: { changed: 1 } });
  await act(async () => { fireEvent.press(screen.getAllByTestId('art-tile')[0]); });
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('has the same words in both languages', () => {
  const keys = (o: object, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v as object, `${p}${k}.`) : [`${p}${k}`]));
  expect(keys(es.cardArt).sort()).toEqual(keys(en.cardArt).sort());
});
