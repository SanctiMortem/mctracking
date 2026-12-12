/**
 * R-K9 (PRIVACY_REQUIREMENTS §3.6, R2): Terms acceptance by tap, shared by the phone and the server.
 *
 * Bump TERMS_VERSION when the Terms change materially: every signed-in user then sees the
 * "Agree and continue" sheet again (no "continued use means acceptance").
 * Contexts: 'sheet' (the one-time sheet: new and existing accounts; this app has no separate
 * "Create account" button), 'key:anthropic' / 'key:deepgram' (the Agree and connect sheet).
 */
export const TERMS_VERSION = '1.1.0-r2';

export const ACCEPTANCE_CONTEXTS = ['sheet', 'key:anthropic', 'key:deepgram'] as const;
export type AcceptanceContext = (typeof ACCEPTANCE_CONTEXTS)[number];

export interface Acceptance {
  version: string;
  context: AcceptanceContext;
  at: string; // ISO time, set by the server
}

/** What the server keeps in the Clerk user's public metadata (`terms`). Only the server writes it. */
export interface TermsRecord {
  /** Latest version accepted on the sheet. */
  version: string | null;
  acceptedAt: string | null;
  /** Every acceptance, newest last, at most MAX_HISTORY. */
  history: Acceptance[];
}

export const MAX_HISTORY = 50;

export const TERMS_URL = 'https://mctracker-about-agency.vercel.app/terms';
export const PRIVACY_URL = 'https://mctracker-about-agency.vercel.app/privacy';
export const PROVIDER_TERMS_URLS = {
  anthropic: 'https://www.anthropic.com/legal/commercial-terms',
  deepgram: 'https://deepgram.com/terms',
} as const;

/** Pure: the record after one more acceptance. */
export function recordAcceptance(prev: TermsRecord | null | undefined, a: Acceptance): TermsRecord {
  const history = [...(prev?.history ?? []), a].slice(-MAX_HISTORY);
  if (a.context === 'sheet') return { version: a.version, acceptedAt: a.at, history };
  return { version: prev?.version ?? null, acceptedAt: prev?.acceptedAt ?? null, history };
}

/** Pure: must the sheet be shown? */
export function needsSheet(record: Pick<TermsRecord, 'version'> | null | undefined, current = TERMS_VERSION): boolean {
  return record?.version !== current;
}
