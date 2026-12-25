/** The story's sentences, in the app's language. */
import type { TFunction } from 'i18next';

import type { LogEntry, StoryMoment } from '@/services/matchStory';

/** "+4", "−5" (a real minus sign). */
export const signed = (n: number) => (n > 0 ? `+${n}` : lifeText(n));
/** "17", "−4". */
export const lifeText = (n: number) => String(n).replace('-', '−');

export function minuteText(seconds: number): string {
  return `${Math.floor(seconds / 60)} min`;
}

/** "Ana −5 (32 → 27)", and who dealt it when it was a commander. */
function change(e: Pick<LogEntry, 'name' | 'delta' | 'before' | 'after' | 'source'>, t: TFunction): string {
  const values = { name: e.name, delta: signed(e.delta) };
  const line =
    e.before === null || e.after === null
      ? `${values.name} ${values.delta}`
      : `${values.name} ${values.delta} (${lifeText(e.before)} → ${lifeText(e.after)})`;
  return e.source ? t('story.fromCommander', { line, commander: e.source }) : line;
}

export function logLine(e: LogEntry, t: TFunction): string {
  switch (e.kind) {
    case 'life':
    case 'commander':
      return change(e, t);
    case 'poison':
      return t('story.poisonLine', { name: e.name, delta: signed(e.delta) });
    case 'died':
      return t('story.diedLine', { name: e.name });
    case 'back':
      return t('story.backLine', { name: e.name });
    case 'turn':
      return t('story.turnLine', { name: e.name });
    case 'other':
      return e.name;
  }
}

export function momentLine(m: StoryMoment, t: TFunction): string {
  if (m.kind === 'life') return change(m, t);
  if (m.kind === 'back') return t('story.back', { name: m.name, life: lifeText(m.after) });
  return t(m.first ? 'story.firstOut' : 'story.out', { name: m.name, life: lifeText(m.after) });
}
