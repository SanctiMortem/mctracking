/**
 * LABS — the rules debates of a recap: what was asked, what the table agreed on, and what the
 * official rules say. Collapsed: the verdict and the rule number. Tap: what was argued, what should
 * have happened and why. When it could not be confirmed it says what is missing, and a player of the
 * match can answer ("Which card was it?") and check that debate again. Rulings come from
 * services/labs/rulesCheck.ts.
 */
import { useState } from 'react';
import { Pressable, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { useTranslation } from 'react-i18next';

import type { NarrationReview } from '@/components/labs/MatchNarration';
import { Removed } from '@/components/labs/Removed';
import type { RulesRuling } from '@/db/schema';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { Narration } from '@/services/narration';
import { MAX_TOLD_CHARS } from '@/services/rulesCheck/types';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

const MARK = { table_right: '✓', table_wrong: '✗', unsettled: '→', unconfirmed: '?' } as const;

export function RulesDebates({
  narration,
  review,
  onHide,
  onFix,
}: {
  narration: Narration;
  review: Pick<NarrationReview, 'busy' | 'checkRules' | 'undoCorrection'>;
  /** Given when the viewer may hide a debate (press and hold). */
  onHide?: (id: string) => void;
  /** Given when the viewer may say what a debate really was (null = one that is missing). */
  onFix?: (id: string | null) => void;
}) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  const [open, setOpen] = useState<string | null>(null);
  const removed = narration.removed?.some((r) => r.kind === 'debate');
  if (!narration.debates.length && !removed && !onFix) return null;
  const unchecked = narration.debates.filter((d) => !d.ruling || d.ruling.verdict === 'unconfirmed').length;

  return (
    <View style={styles.block}>
      <Text style={styles.title}>{t('rulesCheck.title')}</Text>
      {narration.debates.map((d) => {
        const r = d.ruling;
        const expanded = open === d.id;
        const settled = !!r && r.verdict !== 'unconfirmed';
        const canOpen = settled || !!d.argued || !!d.original;
        return (
          <View key={d.id} style={styles.debate}>
            <Pressable
              style={styles.debateText}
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
              {d.edited_by !== undefined ? (
                <Text style={styles.meta}>
                  ✎{' '}
                  {t(d.follows ? 'debateFix.followed' : d.added ? 'debateFix.addedBy' : 'fixes.changedBy', { player: d.edited_by || t('fixes.someone') })}
                  {d.basis === 'insisted' || d.basis === 'memory' ? `, ${t(`ground.tag.${d.basis}`)}` : ''}
                </Text>
              ) : null}
              {d.stale ? <Text style={styles.meta}>{t('debateFix.stale')}</Text> : null}
              {r && !settled && r.missing ? <Text style={styles.body}>{r.missing}</Text> : null}
              {expanded ? (
                <View style={styles.detail}>
                  {d.argued ? (
                    <Text style={styles.body}>
                      <Text style={styles.label}>{t('rulesCheck.argued')} </Text>
                      {d.argued}
                    </Text>
                  ) : null}
                  {d.original ? <Text style={styles.meta}>{t('debateFix.was', { question: d.original.question, outcome: d.original.outcome })}</Text> : null}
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
              {canOpen ? <Text style={styles.link}>{t(expanded ? 'rulesCheck.less' : settled ? 'rulesCheck.more' : 'rulesCheck.moreArgued')}</Text> : null}
            </Pressable>
            {r && !settled && r.ask && narration.can_review ? (
              <AskPlayer ruling={r} busy={review.busy} onAnswer={(told) => review.checkRules({ id: d.id, told })} />
            ) : null}
            {onFix ? (
              <View style={styles.links}>
                <TouchableOpacity onPress={() => onFix(d.id)} hitSlop={8}>
                  <Text style={styles.link}>{t('debateFix.open')}</Text>
                </TouchableOpacity>
                {d.can_undo && !review.busy ? (
                  <TouchableOpacity onPress={() => review.undoCorrection(d.id)} hitSlop={8}>
                    <Text style={styles.link}>{t('debateFix.undo')}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}
      <Removed narration={narration} kind="debate" review={review} />
      {onFix ? (
        <TouchableOpacity onPress={() => onFix(null)} hitSlop={8}>
          <Text style={styles.link}>+ {t('debateFix.add')}</Text>
        </TouchableOpacity>
      ) : null}
      {narration.can_review && unchecked > 0 ? (
        <TouchableOpacity onPress={() => review.checkRules()} disabled={review.busy} hitSlop={8}>
          <Text style={styles.link}>{t(review.busy ? 'rulesCheck.checking' : 'rulesCheck.check')}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/** The one thing the check is missing: tap a card of these decks, or write it. */
function AskPlayer({ ruling, busy, onAnswer }: { ruling: RulesRuling; busy: boolean; onAnswer: (told: string) => void }) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const isCard = ruling.ask === 'card';
  const label = t(isCard ? 'rulesCheck.whichCard' : 'rulesCheck.whatHappened');
  const answer = text.trim();
  return (
    <View style={styles.detail}>
      {ruling.told ? (
        <Text style={styles.meta}>
          {t('rulesCheck.youSaid')} {ruling.told}
        </Text>
      ) : null}
      <Text style={styles.label}>{label}</Text>
      {isCard && ruling.options?.length ? (
        <View style={styles.chips}>
          {ruling.options.map((card) => (
            <TouchableOpacity key={card} style={styles.chip} onPress={() => onAnswer(card)} disabled={busy} accessibilityRole="button">
              <Text style={styles.chipText}>{card}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
      <TextInput
        style={styles.input}
        value={text}
        onChangeText={setText}
        placeholder={t(isCard ? 'rulesCheck.cardPlaceholder' : 'rulesCheck.factPlaceholder')}
        placeholderTextColor={styles.meta.color}
        accessibilityLabel={label}
        autoCapitalize={isCard ? 'words' : 'sentences'}
        autoCorrect={!isCard}
        maxLength={MAX_TOLD_CHARS}
        returnKeyType="done"
      />
      {answer ? (
        <TouchableOpacity onPress={() => onAnswer(answer)} disabled={busy} hitSlop={8} accessibilityRole="button">
          <Text style={styles.link}>{t(busy ? 'rulesCheck.checking' : 'rulesCheck.again')}</Text>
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
  links: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: spacing[4], marginTop: spacing[1] },
  debateText: { gap: spacing[1] },
  question: { color: t.colors.text.primary, fontSize: t.typography.size['body-md'], fontWeight: t.typography.weight.semibold },
  body: { color: t.colors.text.primary, fontSize: t.typography.size['body-sm'], lineHeight: 20 },
  label: { color: t.colors.text.muted, fontWeight: t.typography.weight.semibold },
  verdict: { color: t.colors.accent.primary, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
  wrong: { color: t.colors.lifeTotal.critical },
  muted: { color: t.colors.text.muted },
  detail: { gap: spacing[2], paddingTop: spacing[1] },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: spacing[2] },
  chip: {
    borderWidth: 1,
    borderColor: t.colors.accent.primary,
    borderRadius: t.radius.sm,
    minHeight: 44,
    justifyContent: 'center' as const,
    paddingHorizontal: spacing[3],
  },
  chipText: { color: t.colors.text.primary, fontSize: t.typography.size['body-sm'] },
  input: {
    borderWidth: 1,
    borderColor: t.colors.border.default,
    borderRadius: t.radius.sm,
    minHeight: 44,
    paddingHorizontal: spacing[3],
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-md'],
  },
  meta: { color: t.colors.text.muted, fontSize: t.typography.size.caption },
  link: { color: t.colors.accent.primary, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
});
