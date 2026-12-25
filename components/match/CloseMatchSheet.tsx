/**
 * CloseMatchSheet — SCR-009 bottom sheet content.
 *
 * Modes:
 *  - win:     "Ana won?", winner tiles + optional reason
 *  - draw:    confirmation
 *  - abandon: confirmation ("Don't save this game")
 *
 * Stateless — all state managed by useCloseMatch in the parent screen.
 *
 * MATCH-006 (EPIC-02)
 */
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';

import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GoldFill, useGoldHalo } from '@/components/ui/GoldFinish';
import type { CloseMatchError, CloseMode } from '@/hooks/useCloseMatch';
import type { ParticipationDetail } from '@/services/matches';
import { tableTime } from '@/services/playNight';
import { spacing } from '@/styles/tokens';

import { WinConditionPicker } from './WinConditionPicker';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';
import { useTheme } from '@/contexts/ThemeContext';

interface CloseMatchSheetProps {
  participations: ParticipationDetail[];
  loading: boolean;
  loadFailed: boolean;
  onRetry: () => void;
  mode: CloseMode;
  onModeChange: (mode: CloseMode) => void;
  selectedWinnerId: string | null;
  onSelectWinner: (id: string | null) => void;
  /** The only player alive, when there is exactly one. */
  lastStandingId: string | null;
  elapsedSeconds: number | null;
  selectedWinCondition: string | null;
  onSelectWinCondition: (cond: string | null) => void;
  isValid: boolean;
  isSubmitting: boolean;
  error: CloseMatchError | null;
  onConfirm: () => void;
  onCancel: () => void;
  /** Editing a saved result: no "Don't save this game". */
  hideAbandon?: boolean;
}

function initialsOf(name: string): string {
  return name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
}

export function CloseMatchSheet({
  participations,
  loading,
  loadFailed,
  onRetry,
  mode,
  onModeChange,
  selectedWinnerId,
  onSelectWinner,
  lastStandingId,
  elapsedSeconds,
  selectedWinCondition,
  onSelectWinCondition,
  isValid,
  isSubmitting,
  error,
  onConfirm,
  onCancel,
  hideAbandon = false,
}: CloseMatchSheetProps) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const halo = useGoldHalo('soft', true);
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();

  const winner = participations.find((p) => p.id === selectedWinnerId) ?? null;
  const ready = !loading && !loadFailed;
  const canSave = isValid && !isSubmitting && !loading && (mode !== 'win' || !!winner);

  const title =
    mode === 'draw' ? t('finish.drawQuestion')
    : mode === 'abandon' ? t('finish.dontSaveQuestion')
    : winner ? t('finish.wonQuestion', { name: winner.player.name })
    : t('match.whoWon');

  const subtitle =
    mode === 'draw' ? t('match.drawDescription')
    : mode === 'abandon' ? t('match.abandonDescription')
    : !ready || hideAbandon ? null
    : winner && winner.id === lastStandingId && elapsedSeconds !== null
      ? t('finish.lastStanding', { time: tableTime(elapsedSeconds) })
    : winner ? null
    : t('finish.pickWinner');

  const saveLabel =
    mode === 'draw' ? t('finish.saveDraw')
    : mode === 'abandon' ? t('finish.dontSave')
    : winner ? t('finish.saveWon', { name: winner.player.name })
    : t('common.save');

  // Up to four in one row; five and six in rows of three.
  const tileWidth = participations.length > 4 ? '31%' : undefined;

  return (
    <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing[2] }]}>
      <View style={styles.topRow}>
        <View style={styles.handle} />
        <Pressable
          onPress={onCancel}
          disabled={isSubmitting}
          style={styles.cancelBtn}
          accessibilityRole="button"
          accessibilityLabel={t('common.cancel')}
        >
          <Text style={styles.linkText}>{t('common.cancel')}</Text>
        </Pressable>
      </View>

      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title} numberOfLines={2} accessibilityRole="header">{title}</Text>
        {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}

        {loading && <ActivityIndicator color={theme.colors.accent.primary} style={styles.loader} />}

        {loadFailed && !loading && mode === 'win' && (
          <View style={styles.failed}>
            <Text style={styles.subtitle}>{t('finish.loadFailed')}</Text>
            <Pressable
              onPress={onRetry}
              style={styles.retryBtn}
              accessibilityRole="button"
              accessibilityLabel={t('common.retry')}
            >
              <Text style={styles.retryText}>{t('common.retry')}</Text>
            </Pressable>
          </View>
        )}

        {ready && mode === 'win' && (
          <>
            <View style={styles.tiles} accessibilityRole="radiogroup">
              {participations.map((p) => {
                const isSelected = selectedWinnerId === p.id;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => onSelectWinner(p.id)}
                    style={[
                      styles.tile,
                      tileWidth ? { flexBasis: tileWidth } : styles.tileInOneRow,
                      isSelected && styles.tileSelected,
                      isSelected && halo,
                    ]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isSelected, checked: isSelected }}
                    accessibilityLabel={`${p.player.name}, ${p.deck.name}`}
                  >
                    <View style={styles.avatar}>
                      <Text style={styles.avatarText}>{initialsOf(p.player.name)}</Text>
                    </View>
                    <Text
                      style={styles.tileName}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {p.player.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.howRow}>
              <Text style={styles.howLabel}>{t('finish.how')}</Text>
              <Text style={styles.optional}>{t('finish.optional')}</Text>
            </View>
            <WinConditionPicker selected={selectedWinCondition} onSelect={onSelectWinCondition} />
          </>
        )}
      </ScrollView>

      <View style={styles.footer}>
        {error && (
          <Text style={styles.errorText} accessibilityRole="alert">{t(`finish.error.${error}`)}</Text>
        )}
        <Pressable
          onPress={onConfirm}
          disabled={!canSave}
          style={[styles.confirmBtn, !canSave && styles.confirmBtnDisabled]}
          accessibilityRole="button"
          accessibilityLabel={saveLabel}
          accessibilityState={{ disabled: !canSave, busy: isSubmitting }}
        >
          {isSubmitting ? (
            <ActivityIndicator color={theme.colors.accent.primary} size="small" />
          ) : (
            <Text
              style={[styles.confirmBtnText, !canSave && styles.confirmBtnTextDisabled]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
            >
              {saveLabel}
            </Text>
          )}
          {canSave && <GoldFill borderRadius={theme.radius.lg} />}
        </Pressable>

        <View style={styles.links}>
          {mode !== 'win' ? (
            <SheetLink label={t('common.back')} onPress={() => onModeChange('win')} disabled={isSubmitting} />
          ) : (
            <>
              <SheetLink label={t('finish.draw')} onPress={() => onModeChange('draw')} disabled={isSubmitting} />
              {!hideAbandon && (
                <SheetLink label={t('finish.dontSave')} onPress={() => onModeChange('abandon')} disabled={isSubmitting} />
              )}
            </>
          )}
        </View>
      </View>
    </View>
  );
}

function SheetLink({ label, onPress, disabled }: { label: string; onPress: () => void; disabled: boolean }) {
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={styles.link}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={styles.linkText}>{label}</Text>
    </Pressable>
  );
}

const createStyles = (t: AppTheme) => ({
  sheet: {
    backgroundColor: t.colors.background.surface,
    borderTopLeftRadius: t.radius.xxl,
    borderTopRightRadius: t.radius.xxl,
    borderTopWidth: 1,
    borderTopColor: t.colors.border.strong,
    maxHeight: '92%',
  },

  topRow: {
    minHeight: 44,
    justifyContent: 'center',
  },
  handle: {
    position: 'absolute',
    top: 10,
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: t.radius.round,
    backgroundColor: t.colors.border.strong,
  },
  cancelBtn: {
    alignSelf: 'flex-end',
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing[4],
  },

  body: { flexShrink: 1 },
  bodyContent: {
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[3],
    gap: spacing[3],
  },
  title: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.display,
    fontSize: 29,
    lineHeight: 38,
    textAlign: 'center',
  },
  subtitle: {
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-md'],
    lineHeight: t.typography.size['body-md'] * 1.4,
    textAlign: 'center',
    marginTop: -spacing[1],
  },
  loader: { marginVertical: spacing[8] },
  failed: { alignItems: 'center', gap: spacing[3], paddingVertical: spacing[4] },
  retryBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing[6],
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
  },
  retryText: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.bodyMedium,
    fontSize: t.typography.size['body-md'],
  },

  // Winner tiles
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  tile: {
    alignItems: 'center',
    gap: spacing[2],
    paddingVertical: spacing[3],
    paddingHorizontal: spacing[1],
    borderRadius: t.radius.xl,
    borderWidth: 2,
    borderColor: t.colors.border.default,
    backgroundColor: t.colors.background.surface,
    flexGrow: 1,
  },
  tileInOneRow: { flexBasis: 0, minWidth: 0 },
  tileSelected: {
    borderColor: t.colors.accent.primary,
    backgroundColor: t.colors.accent.primary + '1A',
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: t.radius.round,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: t.colors.accent.primary + '26',
  },
  avatarText: {
    color: t.colors.accent.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
  },
  tileName: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-md'],
    maxWidth: '100%',
  },

  howRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginTop: spacing[1],
  },
  howLabel: {
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-md'],
  },
  optional: {
    color: t.colors.text.muted,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-sm'],
  },

  // Footer
  footer: {
    paddingHorizontal: spacing[4],
    paddingTop: spacing[1],
    gap: spacing[2],
  },
  errorText: {
    color: t.colors.status.error,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-sm'],
    textAlign: 'center',
  },
  confirmBtn: {
    backgroundColor: t.colors.accent.primary,
    borderRadius: t.radius.lg,
    height: 54,
    paddingHorizontal: spacing[3],
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnDisabled: { backgroundColor: t.colors.background.elevated },
  confirmBtnText: {
    color: t.colors.accent.onPrimary,
    fontFamily: t.typography.fontFamily.display,
    fontSize: 18,
  },
  confirmBtnTextDisabled: { color: t.colors.text.muted },

  links: { flexDirection: 'row', justifyContent: 'space-around', flexWrap: 'wrap' },
  link: { minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing[2] },
  linkText: {
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.bodyMedium,
    fontSize: t.typography.size['body-md'],
  },
})
