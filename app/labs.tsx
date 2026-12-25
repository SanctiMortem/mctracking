/**
 * LABS — hidden screen for experimental features: the virtual table (solo and table games), its
 * rules engine, game notifications, the new match setup and the theme's Gold shine choice.
 *
 * Reached by long-pressing the version line on the About screen. English only. Since build 1.1.0
 * the other former Labs switches (new player frames, new stats, Killed by, AI features and the API
 * keys) live in Settings → Features, with the same device flags (services/featureSwitches.ts).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';

import { TableGamesLink } from '@/components/labs/TableGamesLink';
import { useTheme } from '@/contexts/ThemeContext';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import {
  isRulesEngineEnabled,
  isAiOpponentEnabled,
  isNewSetupEnabled,
  isSeatClaimsEnabled,
  isVirtualTableEnabled,
  setRulesEngineEnabled,
  setAiOpponentEnabled,
  setNewSetupEnabled,
  setSeatClaimsEnabled,
  setVirtualTableEnabled,
} from '@/services/labs/aiKeys';
import { getCombatDamageDisplay, setCombatDamageDisplay } from '@/services/labs/combatDisplay';
import { isGameNotificationsEnabled, pushAvailable, pushPermission, requestPushPermission, setGameNotificationsEnabled } from '@/services/push';
import { isTableInvitesEnabled, setTableInvitesEnabled, syncPushDevice } from '@/services/pushDevice';
import { spacing } from '@/styles/tokens';
import type { AppTheme, GoldShineMode } from '@/styles/themes/types';

// ─── Gold shine (self-contained Labs block) ──────────────────────────────────
// How the theme's gold catches light: off, a static feathered metal look, or
// the moving band. Stored by ThemeContext; drawn by components/ui/GoldFinish.
const GOLD_SHINE_CHOICES: { value: GoldShineMode; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'feathered', label: 'Feathered' },
  { value: 'band', label: 'Moving band' },
];

function GoldShineCard() {
  const { theme, goldShine, setGoldShine } = useTheme();
  const styles = useThemedStyles(createStyles);
  const c = theme.colors;
  if (!theme.effects?.shine) return null;
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Gold shine</Text>
      <Text style={styles.muted}>
        A test of how the gold highlights catch light. Feathered is still: the gold reads as metal with a soft glow.
        Moving band sweeps a band of light across the main buttons and the active player now and then.
      </Text>
      <View style={{ flexDirection: 'row', gap: spacing[2] }} accessibilityRole="radiogroup">
        {GOLD_SHINE_CHOICES.map((choice) => {
          const on = goldShine === choice.value;
          return (
            <Pressable
              key={choice.value}
              onPress={() => setGoldShine(choice.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              style={{
                flex: 1,
                alignItems: 'center',
                paddingVertical: spacing[2],
                borderRadius: theme.radius.md,
                borderWidth: 1,
                borderColor: on ? c.accent.primary : c.border.default,
                backgroundColor: on ? c.accent.primary : c.background.elevated,
              }}
            >
              <Text
                style={{
                  color: on ? c.accent.onPrimary : c.text.primary,
                  fontFamily: theme.typography.fontFamily.bodyMedium,
                  fontSize: theme.typography.size['body-sm'],
                }}
              >
                {choice.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function LabsScreen() {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);

  // "Table invites" registration follows these switches (services/pushDevice.ts).
  const { getToken } = useAuth();
  // Clerk's getToken identity is unstable — hold it in a ref, never in deps.
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const resyncPush = useCallback(() => {
    void syncPushDevice(() => getTokenRef.current());
  }, []);

  const [virtualTable, setVirtualTable] = useState(false);
  useEffect(() => {
    isVirtualTableEnabled().then(setVirtualTable);
  }, []);
  const onToggleVirtualTable = useCallback((value: boolean) => {
    setVirtualTable(value);
    setVirtualTableEnabled(value).then(resyncPush, () => setVirtualTable(!value));
  }, [resyncPush]);

  // Game notifications (build 1.1.0+): default on; hidden where the app has no notifications module.
  const [gameNotifications, setGameNotifications] = useState(true);
  useEffect(() => {
    isGameNotificationsEnabled().then(setGameNotifications);
  }, []);
  const onToggleGameNotifications = useCallback((value: boolean) => {
    setGameNotifications(value);
    setGameNotificationsEnabled(value).then(resyncPush, () => setGameNotifications(!value));
  }, [resyncPush]);

  // Table invites: on by default only if notifications are already allowed. Turning it on is the
  // one place outside a table that may show the system prompt, because you asked for it.
  const [tableInvites, setTableInvites] = useState(false);
  const [invitesBlocked, setInvitesBlocked] = useState(false);
  useEffect(() => {
    isTableInvitesEnabled().then(setTableInvites);
  }, []);
  const onToggleTableInvites = useCallback(async (value: boolean) => {
    setTableInvites(value);
    setInvitesBlocked(false);
    if (value) {
      const permission = await pushPermission();
      const granted = permission === 'granted' || (permission === 'undetermined' && (await requestPushPermission()));
      if (!granted) {
        setTableInvites(false);
        setInvitesBlocked(true);
        return;
      }
    }
    await setTableInvitesEnabled(value).catch(() => setTableInvites(!value));
    resyncPush();
  }, [resyncPush]);

  const [rulesEngine, setRulesEngine] = useState(false);
  useEffect(() => {
    isRulesEngineEnabled().then(setRulesEngine);
  }, []);
  const onToggleRulesEngine = useCallback((value: boolean) => {
    setRulesEngine(value);
    setRulesEngineEnabled(value).catch(() => setRulesEngine(!value));
  }, []);

  const [aiOpponent, setAiOpponent] = useState(false);
  useEffect(() => {
    isAiOpponentEnabled().then(setAiOpponent);
  }, []);
  const onToggleAiOpponent = useCallback((value: boolean) => {
    setAiOpponent(value);
    setAiOpponentEnabled(value).catch(() => setAiOpponent(!value));
  }, []);

  const [newSetup, setNewSetup] = useState(false);
  useEffect(() => {
    isNewSetupEnabled().then(setNewSetup);
  }, []);
  const onToggleNewSetup = useCallback((value: boolean) => {
    setNewSetup(value);
    setNewSetupEnabled(value).catch(() => setNewSetup(!value));
  }, []);

  const [seatClaims, setSeatClaims] = useState(false);
  useEffect(() => {
    isSeatClaimsEnabled().then(setSeatClaims);
  }, []);
  const onToggleSeatClaims = useCallback((value: boolean) => {
    setSeatClaims(value);
    setSeatClaimsEnabled(value).catch(() => setSeatClaims(!value));
  }, []);

  const [classicDamage, setClassicDamage] = useState(false);
  useEffect(() => {
    getCombatDamageDisplay().then((d) => setClassicDamage(d === 'classic'));
  }, []);
  const onToggleClassicDamage = useCallback((value: boolean) => {
    setClassicDamage(value);
    setCombatDamageDisplay(value ? 'classic' : 'calm').catch(() => setClassicDamage(!value));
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
          {virtualTable && rulesEngine ? (
            <View style={[styles.toggleRow, { marginTop: spacing[3] }]}>
              <View style={styles.toggleText}>
                <Text style={styles.cardTitle}>Play against the computer</Text>
                <Text style={styles.muted}>
                  "Play this deck solo" asks who you play against: nobody (as before), or the computer with one of
                  your decks or your pods' decks, or a mirror match. The computer plays on this phone through the rules
                  engine, one move at a time, with no internet and no cost. These games are practice: they never count
                  in stats or history.
                </Text>
              </View>
              <Switch
                value={aiOpponent}
                onValueChange={onToggleAiOpponent}
                trackColor={{ false: theme.colors.border.strong, true: theme.colors.accent.primary + '88' }}
                thumbColor={aiOpponent ? theme.colors.accent.primary : theme.colors.text.muted}
              />
            </View>
          ) : null}
          {virtualTable && rulesEngine ? (
            <View style={[styles.toggleRow, { marginTop: spacing[3] }]}>
              <View style={styles.toggleText}>
                <Text style={styles.cardTitle}>Combat damage display: classic</Text>
                <Text style={styles.muted}>
                  Off (the new look): attackers get a thin gold frame, and the damage each card or player takes floats up
                  over it as a number and fades. On: the red frames and badges from before. Either way the combat table
                  keeps the full record. Takes effect the next time you open a table.
                </Text>
              </View>
              <Switch
                value={classicDamage}
                onValueChange={onToggleClassicDamage}
                trackColor={{ false: theme.colors.border.strong, true: theme.colors.accent.primary + '88' }}
                thumbColor={classicDamage ? theme.colors.accent.primary : theme.colors.text.muted}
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
          {virtualTable && pushAvailable() && gameNotifications ? (
            <View style={[styles.toggleRow, { marginTop: spacing[3] }]}>
              <View style={styles.toggleText}>
                <Text style={styles.cardTitle}>Table invites</Text>
                <Text style={styles.muted}>
                  A notification when someone starts a table game with you; tap it to take your seat. It only says who
                  started it. This phone's notification address is kept on our server for it while you are signed in.
                </Text>
                {invitesBlocked ? (
                  <Text style={styles.muted}>Notifications are off for this app in the phone's settings.</Text>
                ) : null}
              </View>
              <Switch
                value={tableInvites}
                onValueChange={onToggleTableInvites}
                trackColor={{ false: theme.colors.border.strong, true: theme.colors.accent.primary + '88' }}
                thumbColor={tableInvites ? theme.colors.accent.primary : theme.colors.text.muted}
              />
            </View>
          ) : null}
        </View>

        <View style={styles.card}>
          <View style={styles.toggleRow}>
            <View style={styles.toggleText}>
              <Text style={styles.cardTitle}>New match setup</Text>
              <Text style={styles.muted}>
                One row per seat: type a player and a commander, and anything new is created when you press Start.
                Off, setup is as before.
              </Text>
            </View>
            <Switch
              value={newSetup}
              onValueChange={onToggleNewSetup}
              accessibilityLabel="New match setup"
              trackColor={{ false: theme.colors.border.strong, true: theme.colors.accent.primary + '88' }}
              thumbColor={newSetup ? theme.colors.accent.primary : theme.colors.text.muted}
            />
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.toggleRow}>
            <View style={styles.toggleText}>
              <Text style={styles.cardTitle}>Claim your seat</Text>
              <Text style={styles.muted}>
                Send a code from a guest's page; the person pastes it in Settings and that guest's games become theirs.
                Both of you need this switch on. Taking a seat cannot be undone.
              </Text>
            </View>
            <Switch
              value={seatClaims}
              onValueChange={onToggleSeatClaims}
              accessibilityLabel="Claim your seat"
              trackColor={{ false: theme.colors.border.strong, true: theme.colors.accent.primary + '88' }}
              thumbColor={seatClaims ? theme.colors.accent.primary : theme.colors.text.muted}
            />
          </View>
        </View>

        <GoldShineCard />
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
