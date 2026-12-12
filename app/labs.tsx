/**
 * LABS — hidden screen for experimental features: the virtual table (solo and table games), its
 * rules engine and game notifications.
 *
 * Reached by long-pressing the version line on the About screen. English only. Since build 1.1.0
 * the other former Labs switches (new player frames, new stats, Killed by, AI features and the API
 * keys) live in Settings → Features, with the same device flags (services/featureSwitches.ts).
 */
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';

import { TableGamesLink } from '@/components/labs/TableGamesLink';
import { useTheme } from '@/contexts/ThemeContext';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import {
  isRulesEngineEnabled,
  isVirtualTableEnabled,
  setRulesEngineEnabled,
  setVirtualTableEnabled,
} from '@/services/labs/aiKeys';
import { isGameNotificationsEnabled, pushAvailable, setGameNotificationsEnabled } from '@/services/push';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

export default function LabsScreen() {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);

  const [virtualTable, setVirtualTable] = useState(false);
  useEffect(() => {
    isVirtualTableEnabled().then(setVirtualTable);
  }, []);
  const onToggleVirtualTable = useCallback((value: boolean) => {
    setVirtualTable(value);
    setVirtualTableEnabled(value).catch(() => setVirtualTable(!value));
  }, []);

  // Game notifications (build 1.1.0+): default on; hidden where the app has no notifications module.
  const [gameNotifications, setGameNotifications] = useState(true);
  useEffect(() => {
    isGameNotificationsEnabled().then(setGameNotifications);
  }, []);
  const onToggleGameNotifications = useCallback((value: boolean) => {
    setGameNotifications(value);
    setGameNotificationsEnabled(value).catch(() => setGameNotifications(!value));
  }, []);

  const [rulesEngine, setRulesEngine] = useState(false);
  useEffect(() => {
    isRulesEngineEnabled().then(setRulesEngine);
  }, []);
  const onToggleRulesEngine = useCallback((value: boolean) => {
    setRulesEngine(value);
    setRulesEngineEnabled(value).catch(() => setRulesEngine(!value));
  }, []);

  return (
    <SafeAreaView style={styles.safe} edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: 'Labs' }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.intro}>
          Experimental features that may change or disappear. New player frames, new stats, Killed by and AI
          features are now in Settings.
        </Text>

        <View style={styles.card}>
          <View style={styles.toggleRow}>
            <View style={styles.toggleText}>
              <Text style={styles.cardTitle}>Virtual table</Text>
              <Text style={styles.muted}>
                On this device only. Adds "Play this deck solo" to the screen of any deck with a list: a virtual
                board where you shuffle, draw, play, tap and move your cards by hand, with no rules engine. Nothing is
                saved or shared yet; it is the first step toward playing remotely with your pod.
              </Text>
            </View>
            <Switch
              value={virtualTable}
              onValueChange={onToggleVirtualTable}
              trackColor={{ false: theme.colors.border.strong, true: theme.colors.accent.primary + '88' }}
              thumbColor={virtualTable ? theme.colors.accent.primary : theme.colors.text.muted}
            />
          </View>
          {virtualTable ? <TableGamesLink /> : null}
          {virtualTable ? (
            <View style={[styles.toggleRow, { marginTop: spacing[3] }]}>
              <View style={styles.toggleText}>
                <Text style={styles.cardTitle}>Rules engine</Text>
                <Text style={styles.muted}>
                  Solo games on this device. The table runs a stack: cast and activate from a card's menu, pass to
                  resolve, and the engine works out triggers, state-based actions and the turn's steps, asking you
                  when a card gives you a choice. It only proposes: you can still move anything by hand, and undo
                  works as before. Off, the table is exactly as it was. Takes effect the next time you open a table.
                </Text>
              </View>
              <Switch
                value={rulesEngine}
                onValueChange={onToggleRulesEngine}
                trackColor={{ false: theme.colors.border.strong, true: theme.colors.accent.primary + '88' }}
                thumbColor={rulesEngine ? theme.colors.accent.primary : theme.colors.text.muted}
              />
            </View>
          ) : null}
          {virtualTable && pushAvailable() ? (
            <View style={[styles.toggleRow, { marginTop: spacing[3] }]}>
              <View style={styles.toggleText}>
                <Text style={styles.cardTitle}>Game notifications</Text>
                <Text style={styles.muted}>
                  Table games with your pod: a notification when it is your turn, when the table is waiting for you,
                  or when you are attacked, only while this phone is away from the table. It never says which cards.
                  Takes effect the next time you open a table.
                </Text>
              </View>
              <Switch
                value={gameNotifications}
                onValueChange={onToggleGameNotifications}
                trackColor={{ false: theme.colors.border.strong, true: theme.colors.accent.primary + '88' }}
                thumbColor={gameNotifications ? theme.colors.accent.primary : theme.colors.text.muted}
              />
            </View>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (t: AppTheme) => ({
  safe: { flex: 1, backgroundColor: t.colors.background.primary },
  content: { padding: spacing[4], gap: spacing[4] },
  intro: { color: t.colors.text.primary, fontSize: t.typography.size['body-md'], lineHeight: 22 },
  card: {
    gap: spacing[3],
    backgroundColor: t.colors.background.surface,
    borderRadius: t.radius.lg,
    padding: spacing[4],
    borderWidth: 1,
    borderColor: t.colors.border.default,
  },
  cardTitle: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-lg'],
    fontWeight: t.typography.weight.semibold,
  },
  muted: { color: t.colors.text.muted, fontSize: t.typography.size['body-sm'] },
  toggleRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing[3] },
  toggleText: { flex: 1, gap: 2 },
});
