/** LABS (M2) — what a fix rests on, in words: where it was heard, or what says otherwise (grounding.ts). */
import { Text } from 'react-native';

import { useTranslation } from 'react-i18next';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { FixCheck } from '@/services/recording/grounding';
import type { AppTheme } from '@/styles/themes/types';

type TFn = (key: string, opts?: Record<string, unknown>) => string;

const heard = (c: FixCheck, t: TFn) => (c.quote ? t(c.time ? 'ground.heardAt' : 'ground.heard', { quote: c.quote, time: c.time ?? '' }) : '');

/** Why a fix does not fit: the reason, and the words that say so. */
export function whyNot(c: FixCheck, t: TFn): string {
  const reason = c.reason ? t(`ground.reason.${c.reason.key}`, c.reason.params) : c.why;
  return [reason, heard(c, t)].filter(Boolean).join(' ');
}

export function FixCheckNote({ check }: { check: FixCheck | null | undefined }) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  if (!check) return null;
  const bad = check.status === 'contradicted' || check.status === 'refused';
  const text =
    check.status === 'supported' ? heard(check, t) : [t(`ground.status.${check.status}`), bad ? whyNot(check, t) : heard(check, t)].filter(Boolean).join(' ');
  const mark = check.status === 'supported' ? '✓ ' : bad ? '✗ ' : '';
  return <Text style={[styles.note, bad && styles.bad, check.status === 'supported' && styles.good]}>{mark + text}</Text>;
}

const createStyles = (t: AppTheme) => ({
  note: { color: t.colors.text.muted, fontSize: t.typography.size.caption },
  good: { color: t.colors.status.success },
  bad: { color: t.colors.status.warning, fontWeight: t.typography.weight.semibold },
});
