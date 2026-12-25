/** Fixing a recap on the match screen: tell it in words, why it says so, a stack fixed together, an older recap. */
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

import { stackFixes } from '@/components/labs/FixSheet';
import { NarrationRecap } from '@/components/labs/MatchNarration';
import { WhatHappened } from '@/components/labs/WhatHappened';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import { parseDerive, parseTell } from '@/services/labs/recapFixes';
import type { Narration } from '@/services/narration';
import { applyCorrections } from '@/services/recording/plays';

import { OWNER_WORDS, beornInput, beornLog, beornNarration, deriveAnswer, tellAnswer } from '../services/recording/beornMatch';

const PLAYERS = ['Gabo', 'Faisan', 'Salomon', 'Rulo'];
const derived = applyCorrections({ plays: parseDerive(JSON.stringify(deriveAnswer), beornInput)!, speakers: [], annotations: [] }, []).plays;
const mockReview = (over = {}): any => ({
  busy: false, error: null, notice: null, correct: jest.fn(), undoCorrection: jest.fn(), rewrite: jest.fn(), flag: jest.fn(), derive: jest.fn(), roast: jest.fn(),
  understand: jest.fn(async () => ({ proposal: parseTell(JSON.stringify(tellAnswer), beornNarration(), beornLog, beornInput, 'x') })),
  acceptTell: jest.fn(async () => ({ rewritten: 2 })), ...over,
});
const recap = (over: Partial<Narration> = {}, review = mockReview()) => {
  render(<NarrationRecap narration={beornNarration(over)} review={review} log={beornLog} players={PLAYERS} />);
  return review;
};

it('a published recap with no lines: write what happened, check it, change a player, save, get a new roast', async () => {
  const review = recap();
  fireEvent.press(screen.getByText('Tell it what really happened'));
  fireEvent.changeText(screen.getByLabelText('What really happened?'), OWNER_WORDS);
  fireEvent.press(screen.getByText('Continue'));
  expect(await screen.findByText('This is what I understood')).toBeTruthy();
  expect(review.understand).toHaveBeenCalledWith(OWNER_WORDS, beornLog);
  expect(screen.getByText(/→ Gabo gets it/)).toBeTruthy();
  expect(screen.getByText(/It stays published and shows that you edited it/)).toBeTruthy();
  expect(review.acceptTell).not.toHaveBeenCalled();

  fireEvent.press(screen.getByText(/hexproof spell$/));
  fireEvent.press(screen.getByText('Rulo'));
  fireEvent.press(screen.getByText("That's right"));
  expect(await screen.findByText(/2 parts of the recap now say it your way/)).toBeTruthy();
  expect(review.acceptTell.mock.calls[0][0].lines).toHaveLength(6);
  expect(review.acceptTell.mock.calls[0][0].lines.filter((l: any) => l.actor === 'Rulo')).toHaveLength(1);
  fireEvent.press(screen.getByText('Write a new roast'));
  expect(review.roast).toHaveBeenCalled();
});

it('an error or a text with no plays keeps what was written; a failed rewrite says the lines are safe', async () => {
  recap({}, mockReview({ understand: jest.fn(async () => ({ error: 'No connection' })) }));
  fireEvent.press(screen.getByText('Tell it what really happened'));
  fireEvent.changeText(screen.getByLabelText('What really happened?'), OWNER_WORDS);
  fireEvent.press(screen.getByText('Continue'));
  expect(await screen.findByText('No connection')).toBeTruthy();
  expect(screen.getByDisplayValue(OWNER_WORDS)).toBeTruthy();
  screen.unmount();

  recap({}, mockReview({ acceptTell: jest.fn(async () => ({ rewritten: null, reason: 'No key.' })) }));
  fireEvent.press(screen.getByText('Tell it what really happened'));
  fireEvent.changeText(screen.getByLabelText('What really happened?'), OWNER_WORDS);
  fireEvent.press(screen.getByText('Continue'));
  fireEvent.press(await screen.findByText("That's right"));
  expect(await screen.findByText(/The lines are saved, but the recap text could not be changed\. No key\./)).toBeTruthy();
});

it('tap a paragraph: what it came from, that the recording is gone, and one more tap to fix a line', () => {
  recap({ plays: derived });
  fireEvent.press(screen.getByText(/Salomon answered with Path/));
  expect(screen.getByText('Why does it say this?')).toBeTruthy();
  expect(screen.getByText(/text of the recording was deleted/)).toBeTruthy();
  fireEvent.press(screen.getByText(/made a token with Swan Song/));
  expect(screen.getByText(/Taken from the recap text, not from the recording/)).toBeTruthy();
  expect(screen.getByText(/Only Faisan's deck has Swan Song|deck list decided it: only Faisan/)).toBeTruthy();
  expect(screen.getByText('Save')).toBeTruthy();
});

it('with no lines the paragraph says there is only the text; an edited recap says who edited it', () => {
  recap({ edited: { by: 'Gabo', at: '2026-12-24T12:00:00.000Z' } });
  expect(screen.getByText(/Edited by Gabo/)).toBeTruthy();
  fireEvent.press(screen.getByText(/Rulo closed the game/));
  expect(screen.getByText(/there is only the text/)).toBeTruthy();
  expect(screen.getByText('Break the recap into lines')).toBeTruthy();
});

it('someone who may not fix sees why, and no way to change it', () => {
  recap({ can_review: false, plays: derived });
  expect(screen.queryByText('Tell it what really happened')).toBeNull();
  fireEvent.press(screen.getByText(/Salomon answered with Path/));
  fireEvent.press(screen.getByText(/made a token with Swan Song/));
  expect(screen.getByText(/Taken from the recap text/)).toBeTruthy();
  expect(screen.queryByText('Save')).toBeNull();
});

it('an older recap offers to break it into lines; a stack is fixed together and sends only what changed', () => {
  const review = mockReview();
  render(<WhatHappened narration={beornNarration()} review={review} players={PLAYERS} log={beornLog} />);
  fireEvent.press(screen.getByText('Break the recap into lines'));
  expect(review.derive).toHaveBeenCalledWith(beornLog);
  screen.unmount();

  const told = applyCorrections({ plays: parseTell(JSON.stringify(tellAnswer), beornNarration(), beornLog, beornInput, 'x')!.lines, speakers: [], annotations: [] }, []).plays;
  render(<WhatHappened narration={beornNarration({ plays: told })} review={review} players={PLAYERS} log={beornLog} />);
  fireEvent.press(screen.getByText('Fix these 6 plays together'));
  expect(screen.getByText('Who did each part?')).toBeTruthy();
  fireEvent.press(screen.getAllByText('Rulo')[0]);
  fireEvent.press(screen.getByText('Save'));
  expect(review.correct).toHaveBeenCalledWith([{ kind: 'play', target: 'tx0', patch: { actor: 'Rulo' } }]);
  expect(stackFixes(told, { tx1: 'Gabo' }, { tx3: 'Rulo' })).toEqual([{ kind: 'play', target: 'tx3', patch: { result_owner: 'Rulo' } }]);
});

it('both languages have every string, with the same blanks', () => {
  const flat = (o: object, at = ''): [string, string][] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, `${at}${k}.`) : [[at + k, v] as [string, string]]));
  const blanks = (s: string) => (s.match(/\{\{\w+\}\}/g) ?? []).sort();
  for (const k of ['fixes', 'tell', 'why'] as const) {
    const [a, b] = [flat(en[k]), new Map(flat(es[k]))];
    expect([...b.keys()]).toEqual(a.map(([key]) => key));
    for (const [key, v] of a) expect([key, blanks(b.get(key)!)]).toEqual([key, blanks(v)]);
  }
});
