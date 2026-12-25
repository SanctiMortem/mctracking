/**
 * SCR-009 — Cierre de Match
 * Transparent modal rendered over SCR-008 → bottom sheet appearance.
 *
 * MATCH-006 (EPIC-02)
 */
import { Pressable, StyleSheet, View } from 'react-native';

import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { CloseMatchSheet } from '@/components/match/CloseMatchSheet';
import { useTheme } from '@/contexts/ThemeContext';
import { useCloseMatch } from '@/hooks/useCloseMatch';
import { clearMatchLayout } from '@/services/matchLayout';

export default function MatchCloseScreen() {
  const { id, edit } = useLocalSearchParams<{ id: string; edit?: string }>();
  const isEditMode = edit === 'true';
  const { theme } = useTheme();
  const { t } = useTranslation();

  const {
    participations,
    loadingMatch,
    loadFailed,
    reload,
    lastStandingId,
    elapsedSeconds,
    mode,
    setMode,
    selectedWinnerId,
    setSelectedWinnerId,
    selectedWinCondition,
    setSelectedWinCondition,
    isValid,
    isSubmitting,
    error,
    submit,
    submitEdit,
  } = useCloseMatch(id);

  function handleCancel() {
    if (isSubmitting) return;
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)' as never);
  }

  async function handleConfirm() {
    if (isEditMode) {
      const ok = await submitEdit();
      if (ok) {
        if (router.canGoBack()) router.back();
        else router.replace(`/match/${id}/results` as never);
      }
      return;
    }
    const ok = await submit();
    if (ok) {
      // Match is done — drop the persisted layout so it doesn't leak into
      // future matches and takes no space in SecureStore.
      void clearMatchLayout(id);
      // Dismiss all modals (tracker + close sheet) before navigating
      router.dismissAll();
      if (mode === 'abandon') {
        router.replace('/(tabs)/' as never);
      } else {
        router.replace(`/match/${id}/results` as never);
      }
    }
  }

  return (
    <View style={styles.overlay}>
      <Pressable
        style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.background.primary, opacity: 0.6 }]}
        onPress={handleCancel}
        accessibilityRole="button"
        accessibilityLabel={t('common.cancel')}
      />
      <CloseMatchSheet
        participations={participations}
        loading={loadingMatch}
        loadFailed={loadFailed}
        onRetry={reload}
        mode={mode}
        onModeChange={setMode}
        selectedWinnerId={selectedWinnerId}
        onSelectWinner={setSelectedWinnerId}
        lastStandingId={lastStandingId}
        elapsedSeconds={elapsedSeconds}
        selectedWinCondition={selectedWinCondition}
        onSelectWinCondition={setSelectedWinCondition}
        isValid={isValid}
        isSubmitting={isSubmitting}
        error={error}
        onConfirm={handleConfirm}
        onCancel={handleCancel}
        hideAbandon={isEditMode}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
});
