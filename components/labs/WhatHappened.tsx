/**
 * LABS (M2) — "What happened": the plays the AI heard, one line each, and the one- or two-tap
 * fixes (docs/ROAST_ACCURACY_DEC24.md §3, §9).
 *
 *  - Tap a line → why it says this, and the fix (./FixSheet.tsx).
 *  - Lines of one stack are drawn under each other and can be fixed together.
 *  - Lines the AI was not sure about are highlighted with "Who did this?".
 *  - A recap from before the app kept its lines: break its text into lines, or tell what happened.
 *  - Add a missing line, undo my last fix, rewrite the recap with the fixes (also once published).
 *  - Press and hold a line to hide it for everyone (like the rest of the recap).
 *
 * Fixes are an overlay on the server; the AI's original is never changed.
 */
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, TouchableOpacity, View } from 'react-native';

import { useTranslation } from 'react-i18next';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { RoastLogLine } from '@/services/labs/roastPrompt';
import type { Narration } from '@/services/narration';
import { groupStacks } from '@/services/recording/why';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

import { FixSheet, type FixTarget, canFixRecap, describe } from './FixSheet';
import { type NarrationReview, confirmHide } from './MatchNarration';
import { Removed } from './Removed';

export function WhatHappened({
  narration,
  review,
  players,
  log,
  onRoast,
}: {
  narration: Narration | null;
  review: NarrationReview;
  /** Everyone seated, guests included: the choices for "Who did this?". */
  players: string[];
  log: RoastLogLine[];
  onRoast?: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  const [fix, setFix] = useState<FixTarget | null>(null);
  const plays = narration?.plays;
  const stacks = useMemo(() => groupStacks(plays ?? []), [plays]);
  if (!narration || !plays || (!plays.length && !narration.can_review)) return null;

  const mayFix = canFixRecap(narration);
  const canFix = mayFix && !review.busy;
  const unsure = plays.filter((p) => p.needs_review).length;
  const fromRecap = plays.some((p) => p.source === 'recap');

  return (
    <View style={styles.section}>
      <Text style={styles.title}>{t('fixes.title')}</Text>
      <View style={styles.card}>
        {!plays.length ? (
          <Text style={styles.meta}>{t('fixes.noLines')}</Text>
        ) : (
          <Text style={styles.meta}>{t(!mayFix ? 'fixes.introRead' : fromRecap ? 'fixes.introRecap' : 'fixes.intro')}</Text>
        )}
        {unsure > 0 && <Text style={styles.warn}>{t('fixes.reviewHint', { count: unsure })}</Text>}

        {stacks.map((stack) => (
          <View key={stack[0].play.id} style={stack.length > 1 && styles.stack}>
            {stack.map(({ play: p, depth }) => (
              <Pressable
                key={p.id}
                style={[styles.line, p.needs_review && styles.lineUnsure, { marginLeft: Math.min(depth, 4) * spacing[3] }]}
                onPress={() => setFix({ type: 'play', play: p })}
                onLongPress={canFix ? () => confirmHide(() => review.flag('play', p.id)) : undefined}
                delayLongPress={450}
                accessibilityRole="button"
              >
                <Text style={styles.lineText}>
                  {depth > 0 ? '↳ ' : ''}
                  <Text style={styles.strong}>{p.actor ?? t('fixes.someone')}</Text> {describe(p, t)}
                </Text>
                <View style={styles.tags}>
                  {p.needs_review && canFix ? <Text style={styles.ask}>{t('fixes.whoDidThis')}</Text> : null}
                  {p.corrected ? (
                    <Text style={styles.tag}>
                      ✎ {p.fixed_by ? t('fixes.changedBy', { player: p.fixed_by }) : t('fixes.edited')}
                      {p.basis === 'insisted' || p.basis === 'memory' ? `, ${t(`ground.tag.${p.basis}`)}` : ''}
                    </Text>
                  ) : null}
                  {p.learned ? <Text style={styles.tag}>✓ {t('fixes.learnedVoice')}</Text> : null}
                  {p.deck_fixed && !p.corrected ? <Text style={styles.tag}>{t('fixes.fromDeck')}</Text> : null}
                </View>
              </Pressable>
            ))}
            {stack.length > 2 && canFix && (
              <TouchableOpacity onPress={() => setFix({ type: 'stack', id: stack[0].play.id })} hitSlop={8} style={styles.stackLink}>
                <Text style={styles.link}>{t('fixes.fixStack', { count: stack.length })}</Text>
              </TouchableOpacity>
            )}
          </View>
        ))}

        <Removed narration={narration} kind="play" review={review} />
        {review.notice ? <Text style={styles.notice}>{review.notice}</Text> : null}
        {review.error ? <Text style={styles.warn}>{review.error}</Text> : null}
        {review.busy && mayFix ? <ActivityIndicator style={styles.spinner} /> : null}
        {canFix && (
          <>
            <TouchableOpacity style={styles.button} onPress={() => setFix({ type: 'tell' })}>
              <Text style={styles.buttonText}>{t('tell.open')}</Text>
            </TouchableOpacity>
            <View style={styles.row}>
              {!plays.some((p) => !p.added) && (
                <TouchableOpacity style={[styles.button, styles.buttonQuiet]} onPress={() => review.derive(log)}>
                  <Text style={styles.buttonTextQuiet}>{t('fixes.breakUp')}</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={[styles.button, styles.buttonQuiet]} onPress={() => setFix({ type: 'add' })}>
                <Text style={styles.buttonTextQuiet}>+ {t('fixes.addLine')}</Text>
              </TouchableOpacity>
              {narration.can_undo_correction && (
                <TouchableOpacity onPress={() => review.undoCorrection()} hitSlop={8}>
                  <Text style={styles.link}>{t('fixes.undo')}</Text>
                </TouchableOpacity>
              )}
            </View>
          </>
        )}
        {canFix && ((narration.corrections_count ?? 0) > 0 || plays.some((p) => p.deck_fixed)) && (
          <TouchableOpacity
            onPress={() =>
              Alert.alert(t('fixes.rewrite'), t(narration.status === 'published' ? 'fixes.rewriteHintPublished' : 'fixes.rewriteHint'), [
                { text: t('fixes.cancel'), style: 'cancel' },
                { text: t('fixes.rewrite'), onPress: () => review.rewrite(log) },
              ])
            }
            hitSlop={8}
          >
            <Text style={styles.link}>{t('fixes.rewrite')}</Text>
          </TouchableOpacity>
        )}
      </View>

      <FixSheet target={fix} onTarget={setFix} narration={narration} players={players} review={review} log={log} onRoast={onRoast} />
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  section: { gap: spacing[3] },
  title: {
    color: t.colors.text.muted,
    fontSize: t.typography.size.label,
    fontWeight: t.typography.weight.semibold,
    letterSpacing: 1,
    textTransform: 'uppercase' as const,
  },
  card: {
    gap: spacing[2],
    backgroundColor: t.colors.background.surface,
    borderRadius: t.radius.lg,
    padding: spacing[4],
    borderWidth: 1,
    borderColor: t.colors.border.default,
  },
  meta: { color: t.colors.text.muted, fontSize: t.typography.size.caption },
  warn: { color: t.colors.status.warning, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
  notice: { color: t.colors.status.success, fontSize: t.typography.size['body-sm'] },
  line: {
    paddingVertical: spacing[2],
    paddingHorizontal: spacing[2],
    borderRadius: t.radius.sm,
    borderWidth: 1,
    borderColor: 'transparent',
    gap: 2,
  },
  lineUnsure: { borderColor: t.colors.status.warning, backgroundColor: t.colors.background.elevated },
  lineText: { color: t.colors.text.primary, fontSize: t.typography.size['body-md'], lineHeight: 22 },
  strong: { fontWeight: t.typography.weight.semibold },
  tags: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: spacing[2] },
  tag: { color: t.colors.text.muted, fontSize: t.typography.size.caption },
  ask: { color: t.colors.status.warning, fontSize: t.typography.size.caption, fontWeight: t.typography.weight.semibold },
  block: { gap: spacing[1] },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'center' as const, gap: spacing[2] },
  button: {
    alignSelf: 'flex-start' as const,
    backgroundColor: t.colors.accent.primary,
    borderRadius: t.radius.sm,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
  },
  buttonQuiet: { backgroundColor: 'transparent', borderWidth: 1, borderColor: t.colors.border.default },
  buttonText: { color: t.colors.background.primary, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
  buttonTextQuiet: { color: t.colors.text.primary, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
  link: { color: t.colors.accent.primary, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
  stack: { borderLeftWidth: 2, borderLeftColor: t.colors.border.default, paddingLeft: spacing[1] },
  stackLink: { paddingHorizontal: spacing[2], paddingBottom: spacing[1] },
  spinner: { alignSelf: 'flex-start' as const },
});
