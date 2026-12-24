/**
 * LABS — the rules debates of a recap: what was asked, what the table agreed on, and what the
 * official rules say. Collapsed: the verdict and the rule number. Tap: what was argued, what should
 * have happened and why. Rulings come from services/labs/rulesCheck.ts.
 */
import { useState } from 'react';
import { Pressable, Text, TouchableOpacity, View } from 'react-native';

import { useTranslation } from 'react-i18next';

import type { NarrationReview } from '@/components/labs/MatchNarration';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { Narration } from '@/services/narration';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

const MARK = { table_right: '✓', table_wrong: '✗', unsettled: '→', unconfirmed: '?' } as const;

export function RulesDebates({
  narration,
  review,
  onHide,
}: {
  narration: Narration;
  review: Pick<NarrationReview, 'busy' | 'checkRules'>;
  /** Given when the viewer may hide a debate (press and hold). */
  onHide?: (id: string) => void;
}) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  const [open, setOpen] = useState<string | null>(null);
  if (!narration.debates.length) return null;
  const unchecked = narration.debates.filter((d) => !d.ruling || d.ruling.verdict === 'unconfirmed').length;

  return (
    <View style={styles.block}>
      <Text style={styles.title}>{t('rulesCheck.title')}</Text>
      {narration.debates.map((d) => {
        const r = d.ruling;
        const expanded = open === d.id;
        const settled = !!r && r.verdict !== 'unconfirmed';
        const canOpen = settled || !!d.argued;
        return (
          <Pressable
            key={d.id}
            style={styles.debate}
            onPress={canOpen ? () => setOpen(expanded ? null : d.id) : undefined}
            onLongPress={onHide ? () => onHide(d.id) : undefined}
            delayLongPress={450}
            accessibilityRole={canOpen ? 'button' : undefined}
            accessibilityState={canOpen ? { expanded } : undefined}
          >
            <Text style={styles.question}>{d.question}</Text>
            <Text style={styles.body}>
              <Text style={styles.label}>{t('rulesCheck.agreed')} </Text>
              {d.outcome}
            </Text>
            {r ? (
              <Text style={[styles.verdict, r.verdict === 'table_wrong' && styles.wrong, !settled && styles.muted]}>
                {MARK[r.verdict]} {t(`rulesCheck.verdict.${r.verdict}`)}
                {settled ? `  ·  ${r.rules.length ? t('rulesCheck.rule', { rule: r.rules[0] }) : r.cards[0]}` : ''}
              </Text>
            ) : null}
            {expanded ? (
              <View style={styles.detail}>
                {d.argued ? (
                  <Text style={styles.body}>
                    <Text style={styles.label}>{t('rulesCheck.argued')} </Text>
                    {d.argued}
                  </Text>
                ) : null}
                {settled ? (
                  <>
                    <Text style={styles.body}>
                      <Text style={styles.label}>{t('rulesCheck.should')} </Text>
                      {r.should}
                    </Text>
                    {r.explanation ? <Text style={styles.body}>{r.explanation}</Text> : null}
                    <Text style={styles.meta}>
                      {[
                        r.rules.length ? t('rulesCheck.sources', { rules: r.rules.join(', ') }) : null,
                        ...r.cards,
                        r.edition ? t('rulesCheck.edition', { date: r.edition }) : null,
                      ]
                        .filter(Boolean)
                        .join('  ·  ')}
                    </Text>
                  </>
                ) : null}
              </View>
            ) : null}
            {canOpen ? <Text style={styles.link}>{t(expanded ? 'rulesCheck.less' : 'rulesCheck.more')}</Text> : null}
          </Pressable>
        );
      })}
      {narration.can_review && unchecked > 0 ? (
        <TouchableOpacity onPress={review.checkRules} disabled={review.busy} hitSlop={8}>
          <Text style={styles.link}>{t(review.busy ? 'rulesCheck.checking' : 'rulesCheck.check')}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  block: { gap: spacing[2] },
  title: {
    color: t.colors.text.muted,
    fontSize: t.typography.size.caption,
    fontWeight: t.typography.weight.semibold,
    textTransform: 'uppercase' as const,
    letterSpacing: 0.5,
  },
  debate: {
    gap: spacing[1],
    borderWidth: 1,
    borderColor: t.colors.border.default,
    borderRadius: t.radius.sm,
    padding: spacing[3],
  },
  question: { color: t.colors.text.primary, fontSize: t.typography.size['body-md'], fontWeight: t.typography.weight.semibold },
  body: { color: t.colors.text.primary, fontSize: t.typography.size['body-sm'], lineHeight: 20 },
  label: { color: t.colors.text.muted, fontWeight: t.typography.weight.semibold },
  verdict: { color: t.colors.accent.primary, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
  wrong: { color: t.colors.lifeTotal.critical },
  muted: { color: t.colors.text.muted },
  detail: { gap: spacing[2], paddingTop: spacing[1] },
  meta: { color: t.colors.text.muted, fontSize: t.typography.size.caption },
  link: { color: t.colors.accent.primary, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
});
