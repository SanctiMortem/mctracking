/**
 * Virtual table — words shown by the rules engine's part of the board, in the app's language.
 *
 * The strings live in locales/en.json and locales/es.json under `table`. Card names are never
 * translated: they are passed in as values. Before the app's i18n is set up (unit tests, a board
 * drawn very early) the English words are used.
 */
import i18n from 'i18next';

import en from '../../locales/en.json';
import { NAMED_YOU, aTi, toYou } from '../../rules/stack/secondPerson';

type Vars = Record<string, string | number>;

const lookup = (key: string): string | undefined => {
  let at: unknown = (en as { table?: unknown }).table;
  for (const part of key.split('.')) at = at && typeof at === 'object' ? (at as Record<string, unknown>)[part] : undefined;
  return typeof at === 'string' ? at : undefined;
};

const fill = (s: string, vars?: Vars) => s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(vars?.[k] ?? ''));

/**
 * Words already looked up. The board asks for some 240 of them each time it is drawn, most of them the same as the time
 * before, and i18next's own look-up was nearly half of what an event cost the phone (docs/PERFORMANCE.md).
 */
const KEPT = 4000;
const said = new Map<string, string>(), known = new Map<string, boolean>();
let of: { language?: string; store?: unknown } = {};
/** Another language, or another set of words: nothing kept is right any more. */
function fresh(): void {
  const language = i18n.isInitialized ? i18n.language : undefined, store = i18n.isInitialized ? (i18n as { store?: unknown }).store : undefined;
  if (of.language === language && of.store === store && said.size < KEPT && known.size < KEPT) return;
  of = { language, store };
  said.clear();
  known.clear();
}

/** Whether `table.<key>` has words. */
export function twHas(key: string): boolean {
  fresh();
  let has = known.get(key);
  if (has === undefined) known.set(key, has = (i18n.isInitialized && i18n.exists(`table.${key}`)) || lookup(key) !== undefined);
  return has;
}

function look(key: string, vars?: Vars): string {
  const full = `table.${key}`;
  if (i18n.isInitialized && i18n.exists(full)) return i18n.t(full, vars as never) as unknown as string;
  return fill(lookup(key) ?? key, vars);
}

/** The words for `table.<key>` in the app's language, with `{{name}}`-style values filled in. */
export function tw(key: string, vars?: Vars): string {
  fresh();
  const asked = vars ? `${key}|${JSON.stringify(vars)}` : key;
  let words = said.get(asked);
  if (words === undefined) said.set(asked, words = vars && NAMED_YOU.test(asked) ? (spanish() ? aTi : toYou)(look(key, vars)) : look(key, vars));
  return words;
}

/** Whether the app is in Spanish: what the engine describes as data then has words of its own (askSpanish.ts). */
export const spanish = (): boolean => i18n.isInitialized && /^es\b/.test(i18n.language ?? '');
