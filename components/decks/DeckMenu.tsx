/**
 * DeckMenu — what the "⋯" of a deck row opens: Archive (or Unarchive) and
 * Remove, each with its question. One Modal for all of it, so it behaves the
 * same on iOS, Android and web.
 */
import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ConfirmPanel } from '@/components/ui/ConfirmPanel';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { DeckWithCommanders } from '@/services/decks';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

interface DeckMenuProps {
  deck: DeckWithCommanders;
  onClose: () => void;
  onDelete: () => void;
  onArchiveToggle?: () => void;
}

export function DeckMenu({ deck, onClose, onDelete, onArchiveToggle }: DeckMenuProps) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const [asking, setAsking] = useState<'archive' | 'remove' | null>(null);
  const archived = !!deck.archivedAt;
  const archiveLabel = archived ? t('deck.unarchive') : t('deck.archive');

  const confirm = (action?: () => void) => {
    onClose();
    action?.();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      {asking === 'remove' ? (
        <ConfirmPanel
          title={t('deck.removeDeckTitle')}
          message={t('deck.removeDeckMessage', { name: deck.name })}
          cancelLabel={t('common.cancel')}
          confirmLabel={t('common.remove')}
          destructive
          onCancel={onClose}
          onConfirm={() => confirm(onDelete)}
        />
      ) : asking === 'archive' ? (
        <ConfirmPanel
          title={archived ? t('deck.unarchiveDeckTitle') : t('deck.archiveDeckTitle')}
          message={t(archived ? 'deck.unarchiveDeckMessage' : 'deck.archiveDeckMessage', { name: deck.name })}
          cancelLabel={t('common.cancel')}
          confirmLabel={archiveLabel}
          onCancel={onClose}
          onConfirm={() => confirm(onArchiveToggle)}
        />
      ) : (
        <View style={styles.center} accessibilityViewIsModal>
          <Pressable
            style={styles.backdrop}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
          />
          <View style={styles.card}>
            <Text style={styles.title} numberOfLines={2}>{deck.name}</Text>
            {onArchiveToggle && (
              <Pressable
                style={styles.option}
                onPress={() => setAsking('archive')}
                accessibilityRole="button"
                accessibilityLabel={`${archiveLabel} ${deck.name}`}
              >
                <Text style={styles.optionText}>{archiveLabel}</Text>
              </Pressable>
            )}
            <Pressable
              style={styles.option}
              onPress={() => setAsking('remove')}
              accessibilityRole="button"
              accessibilityLabel={`${t('common.remove')} ${deck.name}`}
            >
              <Text style={[styles.optionText, styles.removeText]}>{t('common.remove')}</Text>
            </Pressable>
          </View>
        </View>
      )}
    </Modal>
  );
}

const createStyles = (t: AppTheme) => ({
  center: { flex: 1, alignItems: 'center' as const, justifyContent: 'center' as const, padding: spacing[6] },
  backdrop: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: t.colors.background.overlay,
  },
  card: {
    width: '100%' as const,
    maxWidth: 380,
    padding: spacing[4],
    borderRadius: t.radius.xxl,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    backgroundColor: t.colors.background.elevated,
  },
  title: {
    marginBottom: spacing[2],
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
  },
  option: { minHeight: 48, justifyContent: 'center' as const },
  optionText: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-md'],
  },
  removeText: { color: t.colors.status.error },
});
