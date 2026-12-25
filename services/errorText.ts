/**
 * errorText — any failure as one short sentence in the app's language.
 *
 * Server codes ("NOT_FOUND") and the platform's English ("Network request
 * failed") are for the code to read; people read this. The error object is
 * never changed, so `code`, `status` and isPermanentError keep working.
 */
import type { TFunction } from 'i18next';

type Words = {
  /** What failed, already translated ("Couldn't create the pod"): used when the cause is not a known one. */
  fallback?: string;
  /** The screen's own words for "it does not exist" ("Player not found."). */
  notFound?: string;
};

/** Codes that say more than their HTTP status. */
const BY_CODE: Record<string, string> = {
  CONFLICT: 'errors.nameTaken',
  DECK_IN_ACTIVE_MATCH: 'errors.deckBusy',
  MATCH_DECK_DUPLICATE: 'match.sameDeckError',
  MATCH_INVALID_PLAYER_COUNT: 'errors.playerCount',
  MATCH_NOT_IN_PROGRESS: 'errors.matchOver',
  MATCH_ALREADY_CLOSED: 'errors.matchOver',
  MATCH_IN_PROGRESS: 'errors.matchOpen',
  EDIT_WINDOW_EXPIRED: 'finish.error.editExpired',
  GROUP_INVITE_EXPIRED: 'groups.inviteExpired',
  ALREADY_A_MEMBER: 'groups.alreadyMember',
  SCRYFALL_UNAVAILABLE: 'errors.cards',
  UPSTREAM: 'errors.cards',
};

/** What the person can fix: the server says these only in its message. */
const BY_MESSAGE: [RegExp, string][] = [
  [/^Owners cannot leave/, 'errors.ownerCannotLeave'],
  [/^name must be 100 characters/, 'errors.nameTooLong'],
  [/^name (is required|must be a non-empty)/, 'errors.nameRequired'],
  [/^No cards found in that text/, 'errors.listEmpty'],
  [/^Decklist is too long/, 'errors.listTooLong'],
  [/^A decklist can have at most (\d+)/, 'errors.listTooManyCards'],
  [/moxfield\.com link/, 'decklist.moxfieldInvalid'],
  [/^Partner commander requires/, 'deck.partnerRequiredMessage'],
  [/^starting_life_total must be/, 'errors.startingLife'],
];

const NO_SIGNAL = /network request (failed|timed out)|failed to fetch|load failed|networkerror|internet connection|timed? ?out|aborted/i;

/** Never empty: the hooks also read their `error` as "it failed". */
export function errorText(e: unknown, t: TFunction, words?: Words): string {
  return sentence(e, t, words) || 'Something went wrong.';
}

function sentence(e: unknown, t: TFunction, { fallback, notFound }: Words = {}): string {
  const { status, code, message, name } = (e ?? {}) as { status?: unknown; code?: unknown; message?: unknown; name?: unknown };
  const said = typeof message === 'string' ? message : '';

  if (typeof status !== 'number') {
    return name === 'AbortError' || NO_SIGNAL.test(said) ? t('errors.offline') : (fallback ?? t('errors.general'));
  }
  for (const [pattern, key] of BY_MESSAGE) {
    const match = pattern.exec(said);
    if (match) return t(key, { max: match[1] });
  }
  if (typeof code === 'string' && Object.prototype.hasOwnProperty.call(BY_CODE, code)) return t(BY_CODE[code]);
  if (status === 401) return t('errors.signedOut');
  if (status === 403) return t('errors.notAllowed');
  if (status === 404) return notFound ?? t('errors.notFound');
  if (status === 429) return t('errors.busy');
  return fallback ?? t(status >= 500 ? 'errors.server' : 'errors.general');
}
