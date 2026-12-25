/** "What happened" on the match screen: a line is fixed in one or two taps, and what each tap sends. */
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(async () => null), setItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ getToken: jest.fn() }) }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useRouter: () => ({}) }));
jest.mock('react-i18next', () => {
  const en = require('@/locales/en.json');
  const t = (k: string, o: Record<string, unknown> = {}) => {
    const at = (key: string) => key.split('.').reduce<any>((v, p) => v?.[p], en);
    const s = at(k) ?? at(`${k}_${o.count === 1 ? 'one' : 'other'}`);
    return typeof s === 'string' ? s.replace(/\{\{(\w+)\}\}/g, (_m, n) => String(o[n])) : k;
  };
  return { useTranslation: () => ({ t, i18n: { language: 'en' } }) };
});

import { fireEvent, render, screen } from '@testing-library/react-native';

import { WhatHappened } from '@/components/labs/WhatHappened';
import type { Narration } from '@/services/narration';
import { type Play, applyCorrections } from '@/services/recording/plays';

const line = (over: Partial<Play> & Pick<Play, 'id' | 'action'>): Play => ({
  at: null, actor: null, card: null, target_card: null, target_players: [], result_owner: null, responds_to: null,
  confidence: 0.9, quote: null, speaker: null, actor_is_speaker: false, ...over,
});
const plays = applyCorrections(
  {
    plays: [
      line({ id: 'p1', action: 'cast', actor: 'Salomon', card: 'Mystery Card', speaker: 'r:2', actor_is_speaker: true }),
      line({ id: 'p2', action: 'cast', actor: 'Salomon', card: 'Other Card', speaker: 'r:2', actor_is_speaker: true }),
      line({ id: 'p3', action: 'token', actor: 'Faisan', card: 'Swan Song', result_owner: 'Salomon', confidence: 0.4 }),
    ],
    speakers: [],
    annotations: [],
  },
  [],
).plays;

const show = (over: Partial<Narration> = {}) => {
  const review: any = { busy: false, error: null, notice: null, correct: jest.fn(), undoCorrection: jest.fn(), rewrite: jest.fn(), flag: jest.fn() };
  const narration = { status: 'draft', can_review: true, corrections_available: true, corrections_count: 0, plays, ...over } as unknown as Narration;
  render(<WhatHappened narration={narration} review={review} players={['Gabo', 'Faisan', 'Salomon', 'Rulo']} log={[]} />);
  return review;
};
/** Chips repeat in the two rows of the token sheet; the last one is under "Who got the result?". */
const tapLast = (label: string) => fireEvent.press(screen.getAllByText(label).at(-1)!);

it('the unsure line asks "Who did this?"; giving the Bird to Gabo sends only that field', () => {
  const review = show();
  expect(screen.getAllByText('Who did this?')).toHaveLength(1);
  fireEvent.press(screen.getByText(/Swan Song/));
  tapLast('Gabo');
  fireEvent.press(screen.getByText('Save'));
  expect(review.correct).toHaveBeenCalledWith([{ kind: 'play', target: 'p3', patch: { result_owner: 'Gabo' } }], undefined);
});

it('changing who played a first-person line also teaches the voice, and says how many lines follow', () => {
  const review = show();
  fireEvent.press(screen.getByText(/Mystery Card/));
  tapLast('Faisan');
  fireEvent.press(screen.getByText('Save'));
  expect(review.correct).toHaveBeenCalledWith(
    [
      { kind: 'play', target: 'p1', patch: { actor: 'Faisan' } },
      { kind: 'speaker', target: 'r:2', patch: { player: 'Faisan' } },
    ],
    'Also fixed 1 other line from the same voice.',
  );
});

it('a typed card and a missing line are looked up in the recording first; a line is deleted at once', async () => {
  const review: any = show();
  review.understand = jest.fn(async () => ({ error: 'No key.' }));
  fireEvent.press(screen.getByText(/Mystery Card/));
  fireEvent.changeText(screen.getByDisplayValue('Mystery Card'), 'Rhystic Study');
  fireEvent.press(screen.getByText('Save'));
  // It could not be looked up: saving it as typed is a second, plain choice.
  expect(await screen.findByText('No key.')).toBeTruthy();
  expect(review.understand.mock.calls[0][0]).toMatch(/The line \[p1\] is wrong\. It should say: .*Rhystic Study/);
  expect(review.correct).not.toHaveBeenCalled();
  fireEvent.press(screen.getByText('Save it without checking'));
  expect(review.correct).toHaveBeenLastCalledWith([{ kind: 'play', target: 'p1', patch: { card: 'Rhystic Study' } }]);

  fireEvent.press(screen.getByText(/Other Card/));
  fireEvent.press(screen.getByText('Delete this line'));
  expect(review.correct).toHaveBeenLastCalledWith([{ kind: 'delete', target: 'p2', patch: {} }]);

  fireEvent.press(screen.getByText('+ Add a missing line'));
  tapLast('Rulo');
  fireEvent.changeText(screen.getByPlaceholderText('Card name, in English'), 'Cyclonic Rift');
  fireEvent.press(screen.getByText('Save'));
  fireEvent.press(await screen.findByText('Save it without checking'));
  expect(review.understand.mock.calls[1][0]).toBe('This play is missing: Rulo casts Cyclonic Rift.');
  expect(review.correct).toHaveBeenLastCalledWith([{ kind: 'add', target: '', patch: { action: 'cast', actor: 'Rulo', card: 'Cyclonic Rift' } }]);
});

it('someone who may not review, or a server without the table, sees lines but cannot fix them', () => {
  show({ can_review: false });
  fireEvent.press(screen.getByText(/Mystery Card/));
  expect(screen.queryByText('Save')).toBeNull();
  screen.unmount();
  show({ corrections_available: false });
  expect(screen.queryByText('+ Add a missing line')).toBeNull();
});
