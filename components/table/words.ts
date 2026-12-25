/**
 * Virtual table — words shown by the rules engine's part of the board, in the app's language.
 *
 * The strings live in locales/en.json and locales/es.json under `table`. Card names are never
 * translated: they are passed in as values. Before the app's i18n is set up (unit tests, a board
 * drawn very early) the English words are used.
 */
import i18n from 'i18next';

import en from '../../locales/en.json';

type Vars = Record<string, string | number>;

const lookup = (key: string): string | undefined => {
  let at: unknown = (en as { table?: unknown }).table;
  for (const part of key.split('.')) at = at && typeof at === 'object' ? (at as Record<string, unknown>)[part] : undefined;
  return typeof at === 'string' ? at : undefined;
};

const fill = (s: string, vars?: Vars) => s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(vars?.[k] ?? ''));

/** Whether `table.<key>` has words. */
export const twHas = (key: string): boolean => (i18n.isInitialized && i18n.exists(`table.${key}`)) || lookup(key) !== undefined;

/** The words for `table.<key>` in the app's language, with `{{name}}`-style values filled in. */
export function tw(key: string, vars?: Vars): string {
  const full = `table.${key}`;
  if (i18n.isInitialized && i18n.exists(full)) return i18n.t(full, vars as never) as unknown as string;
  return fill(lookup(key) ?? key, vars);
}

/** Whether the app is in Spanish: what the engine describes as data then has words of its own (askSpanish.ts). */
export const spanish = (): boolean => i18n.isInitialized && /^es\b/.test(i18n.language ?? '');
