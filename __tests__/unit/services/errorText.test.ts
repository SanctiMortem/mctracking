import i18n from '@/services/i18n';
import { errorText } from '@/services/errorText';
import en from '@/locales/en.json';
import es from '@/locales/es.json';

/** An error as services/api.ts throws it. */
const api = (status: number, code?: string, message = code ?? `HTTP ${status}`) =>
  Object.assign(new Error(message), { status, code });
const inEn = i18n.getFixedT('en');
const inEs = i18n.getFixedT('es');

it.each([
  ['a server code', api(404, 'NOT_FOUND'), 'notFound'],
  ['a server sentence', api(403, 'FORBIDDEN', 'Not a member of this pod'), 'notAllowed'],
  ['an ended session', api(401, 'Unauthorized'), 'signedOut'],
  ['a crash on the server', api(500, 'INTERNAL', 'relation "x" does not exist'), 'server'],
  ['too many requests', api(429), 'busy'],
  ['a developer message', api(400, 'VALIDATION_ERROR', 'archived must be a boolean'), 'general'],
  ['no signal on a phone', new TypeError('Network request failed'), 'offline'],
  ['no signal on the web', new TypeError('Failed to fetch'), 'offline'],
  ['a stopped request', Object.assign(new Error('x'), { name: 'AbortError' }), 'offline'],
  ['a bug', new TypeError("undefined is not an object (evaluating 'a.b')"), 'general'],
  ['nothing at all', undefined, 'general'],
  ['a busy deck', api(409, 'DECK_IN_ACTIVE_MATCH', 'Deck 123 is already in an active match'), 'deckBusy'],
  ['a repeated name', api(409, 'CONFLICT', 'A player with this name already exists'), 'nameTaken'],
  ['a text without cards', api(400, 'VALIDATION_ERROR', 'No cards found in that text'), 'listEmpty'],
  ['an owner leaving', api(403, 'FORBIDDEN', 'Owners cannot leave. Archive the pod instead.'), 'ownerCannotLeave'],
] as const)('%s', (_, error, key) => {
  expect(errorText(error, inEn)).toBe(en.errors[key]);
  expect(errorText(error, inEs)).toBe(es.errors[key]);
});

it('keeps the number that tells the person what to fix', () => {
  const e = api(400, 'VALIDATION_ERROR', 'A decklist can have at most 300 different cards');
  expect(errorText(e, inEs)).toContain('300');
});

it("uses the screen's words when the cause is unknown, or for what is missing", () => {
  const words = { fallback: 'No se pudo crear el pod', notFound: 'Jugador no encontrado.' };
  expect(errorText(api(500), inEs, words)).toBe(words.fallback);
  expect(errorText(new Error('boom'), inEs, words)).toBe(words.fallback);
  expect(errorText(api(404, 'NOT_FOUND'), inEs, words)).toBe(words.notFound);
  expect(errorText(new Error('Network request failed'), inEs, words)).toBe(es.errors.offline);
});

it('leaves the error object as it was', () => {
  const e = api(404, 'NOT_FOUND');
  errorText(e, inEn);
  expect(e).toMatchObject({ status: 404, code: 'NOT_FOUND', message: 'NOT_FOUND' });
});
