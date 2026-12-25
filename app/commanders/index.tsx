/**
 * SCR-016 — Commanders Archive
 * List + CRUD inline for Commander entity. The title is the native header's;
 * commanders are created by picking cards in the Deck form.
 * DATA-005 (EPIC-01)
 */
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { errorText } from '@/services/errorText';

import type { Commander } from '@/db/index';
import { CommanderForm } from '@/components/commanders/CommanderForm';
import { CommanderList } from '@/components/commanders/CommanderList';
import { useCommanders } from '@/hooks/useCommanders';
import { LoadError } from '@/components/ui/LoadError';
import { spacing } from '@/styles/tokens';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';
import { useTheme } from '@/contexts/ThemeContext';

export default function CommandersScreen() {
  const { theme } = useTheme();

  const styles = useThemedStyles(createStyles);

  const { t } = useTranslation();
  const { commanders, loading, error, refresh, update, remove } = useCommanders();
  const [formVisible, setFormVisible] = useState(false);
  const [editing, setEditing] = useState<Commander | null>(null);

  function openEdit(commander: Commander) {
    setEditing(commander);
    setFormVisible(true);
  }

  function closeForm() {
    setFormVisible(false);
    setEditing(null);
  }

  async function handleSave(data: { name: string; is_partner: boolean }) {
    if (!editing) return;
    await update(editing.id, data);
  }

  async function handleDelete(commander: Commander) {
    try {
      await remove(commander.id);
    } catch (e) {
      Alert.alert(t('common.error'), errorText(e, t, { fallback: t('commanders.deleteError') }));
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['left', 'right', 'bottom']}>
      {/* Body */}
      {error && commanders.length > 0 && <LoadError banner onRetry={refresh} />}
      {loading && commanders.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.colors.accent.primary} size="large" />
        </View>
      ) : error && commanders.length === 0 ? (
        <LoadError onRetry={refresh} />
      ) : (
        <CommanderList
          commanders={commanders}
          onEdit={openEdit}
          onDelete={handleDelete}
        />
      )}

      {/* Create / Edit form */}
      <CommanderForm
        visible={formVisible}
        commander={editing}
        onSave={handleSave}
        onClose={closeForm}
      />
    </SafeAreaView>
  );
}

const createStyles = (t: AppTheme) => ({
  safe: {
    flex: 1,
    backgroundColor: t.colors.background.primary,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[4],
  },
})
