/**
 * LABS — hidden screen for experimental AI match narration (KEY-001).
 *
 * Reached by long-pressing the version line on the About screen. English
 * only and deliberately self-contained: delete this file and services/labs
 * to remove the whole experiment.
 */
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';

import { TableGamesLink } from '@/components/labs/TableGamesLink';
import { useTheme } from '@/contexts/ThemeContext';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import {
  type AiProvider,
  KEY_CONSOLE_URLS,
  getAiKey,
  isFrameExperimentEnabled,
  isKilledByEnabled,
  isLabsEnabled,
  isNewStatsEnabled,
  isRulesEngineEnabled,
  isAiOpponentEnabled,
  isVirtualTableEnabled,
  maskKey,
  removeAiKey,
  saveAiKey,
  setFrameExperimentEnabled,
  setKilledByEnabled,
  setLabsEnabled,
  setNewStatsEnabled,
  setRulesEngineEnabled,
  setAiOpponentEnabled,
  setVirtualTableEnabled,
  testAiKey,
} from '@/services/labs/aiKeys';
import { spacing } from '@/styles/tokens';
import type { AppTheme, GoldShineMode } from '@/styles/themes/types';

type Status =
  | { kind: 'none' }
  | { kind: 'saved'; masked: string }
  | { kind: 'connected'; masked: string }
  | { kind: 'error'; masked: string | null; message: string };

const PROVIDERS: { id: AiProvider; name: string; blurb: string; placeholder: string }[] = [
  {
    id: 'anthropic',
    name: 'Claude (Anthropic)',
    blurb: 'Explains the match log and writes the recap.',
    placeholder: 'sk-ant-…',
  },
  {
    id: 'deepgram',
    name: 'Deepgram',
    blurb: 'Turns the table recording into text.',
    placeholder: 'Deepgram API key',
  },
];

function KeyCard({ provider }: { provider: (typeof PROVIDERS)[number] }) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [status, setStatus] = useState<Status>({ kind: 'none' });
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getAiKey(provider.id).then((key) => {
      if (!cancelled && key) setStatus({ kind: 'saved', masked: maskKey(key) });
    });
    return () => {
      cancelled = true;
    };
  }, [provider.id]);

  const runTest = useCallback(
    async (key: string, masked: string) => {
      setBusy(true);
      const result = await testAiKey(provider.id, key);
      setStatus(result.ok ? { kind: 'connected', masked } : { kind: 'error', masked, message: result.message });
      setBusy(false);
    },
    [provider.id],
  );

  const onSave = useCallback(async () => {
    const key = draft.trim();
    if (!key) return;
    setBusy(true);
    try {
      await saveAiKey(provider.id, key);
      setDraft('');
      await runTest(key, maskKey(key));
    } catch {
      setStatus({ kind: 'error', masked: null, message: 'Could not save the key on this device.' });
      setBusy(false);
    }
  }, [draft, provider.id, runTest]);

  const onTest = useCallback(async () => {
    const key = await getAiKey(provider.id);
    if (key) await runTest(key, maskKey(key));
  }, [provider.id, runTest]);

  const onRemove = useCallback(() => {
    Alert.alert(`Remove ${provider.name} key?`, 'The key is deleted from this device.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          await removeAiKey(provider.id);
          setStatus({ kind: 'none' });
        },
      },
    ]);
  }, [provider.id, provider.name]);

  const hasKey = status.kind !== 'none' && !(status.kind === 'error' && status.masked === null);

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{provider.name}</Text>
      <Text style={styles.muted}>{provider.blurb}</Text>

      <View style={styles.statusRow}>
        {status.kind === 'none' && <Text style={styles.muted}>Not connected</Text>}
        {status.kind === 'saved' && <Text style={styles.muted}>Saved {status.masked} — not tested yet</Text>}
        {status.kind === 'connected' && <Text style={styles.ok}>Connected {status.masked}</Text>}
        {status.kind === 'error' && <Text style={styles.error}>{status.message}</Text>}
        {busy && <ActivityIndicator size="small" color={theme.colors.accent.primary} />}
      </View>

      <TextInput
        style={styles.input}
        value={draft}
        onChangeText={setDraft}
        placeholder={hasKey ? 'Paste a new key to replace it' : provider.placeholder}
        placeholderTextColor={theme.colors.text.muted}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
        editable={!busy}
      />

      <View style={styles.actions}>
        <Pressable
          style={[styles.btn, (busy || draft.trim() === '') && styles.btnDisabled]}
          onPress={onSave}
          disabled={busy || draft.trim() === ''}
        >
          <Text style={styles.btnText}>Save and test</Text>
        </Pressable>
        {hasKey && (
          <>
            <Pressable style={styles.btnGhost} onPress={onTest} disabled={busy}>
              <Text style={styles.btnGhostText}>Test</Text>
            </Pressable>
            <Pressable style={styles.btnGhost} onPress={onRemove} disabled={busy}>
              <Text style={styles.btnGhostText}>Remove</Text>
            </Pressable>
          </>
        )}
      </View>

      <Pressable onPress={() => Linking.openURL(KEY_CONSOLE_URLS[provider.id])} hitSlop={8}>
        <Text style={styles.link}>Get a key ↗</Text>
      </Pressable>
    </View>
  );
}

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
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    isLabsEnabled().then(setEnabled);
  }, []);

  const onToggle = useCallback((value: boolean) => {
    setEnabled(value);
    setLabsEnabled(value).catch(() => setEnabled(!value));
  }, []);

  const [frames, setFrames] = useState(false);
  useEffect(() => {
    isFrameExperimentEnabled().then(setFrames);
  }, []);
  const onToggleFrames = useCallback((value: boolean) => {
    setFrames(value);
    setFrameExperimentEnabled(value).catch(() => setFrames(!value));
  }, []);

  const [newStats, setNewStats] = useState(false);
  useEffect(() => {
    isNewStatsEnabled().then(setNewStats);
  }, []);
  const onToggleNewStats = useCallback((value: boolean) => {
    setNewStats(value);
    setNewStatsEnabled(value).catch(() => setNewStats(!value));
  }, []);

  const [killedBy, setKilledBy] = useState(false);
  useEffect(() => {
    isKilledByEnabled().then(setKilledBy);
  }, []);
  const [virtualTable, setVirtualTable] = useState(false);
  useEffect(() => {
    isVirtualTableEnabled().then(setVirtualTable);
  }, []);
  const onToggleVirtualTable = useCallback((value: boolean) => {
    setVirtualTable(value);
    setVirtualTableEnabled(value).catch(() => setVirtualTable(!value));
  }, []);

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

  const onToggleKilledBy = useCallback((value: boolean) => {
    setKilledBy(value);
    setKilledByEnabled(value).catch(() => setKilledBy(!value));
  }, []);

  return (
    <SafeAreaView style={styles.safe} edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: 'Labs' }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.intro}>
          Experimental features that may change or disappear. AI match narration listens to the table, then explains
          what caused each life change and writes a recap.
        </Text>

        <View style={styles.card}>
          <View style={styles.toggleRow}>
            <View style={styles.toggleText}>
              <Text style={styles.cardTitle}>AI features</Text>
              <Text style={styles.muted}>
                Shows match narration and the stats report ("Analyze") on this device.
              </Text>
            </View>
            <Switch
              value={enabled}
              onValueChange={onToggle}
              trackColor={{ false: theme.colors.border.strong, true: theme.colors.accent.primary + '88' }}
              thumbColor={enabled ? theme.colors.accent.primary : theme.colors.text.muted}
            />
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.toggleRow}>
            <View style={styles.toggleText}>
              <Text style={styles.cardTitle}>New player frames</Text>
              <Text style={styles.muted}>
                Casual and account matches, on this device only. Same number size and sidebar width for every player,
                brighter commander art, and a glow on the active frame. In an account match you can switch back to
                the current frames from Layout.
              </Text>
            </View>
            <Switch
              value={frames}
              onValueChange={onToggleFrames}
              trackColor={{ false: theme.colors.border.strong, true: theme.colors.accent.primary + '88' }}
              thumbColor={frames ? theme.colors.accent.primary : theme.colors.text.muted}
            />
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.toggleRow}>
            <View style={styles.toggleText}>
              <Text style={styles.cardTitle}>New stats</Text>
              <Text style={styles.muted}>
                On this device only. Rankings need a minimum number of matches and show wins vs expected, deck pages
                show one colour section with numbers, head-to-head explains the matches a third player won, and player
                pages add placement. Switch off to go back to the current stats; open the screen again to see the
                change.
              </Text>
            </View>
            <Switch
              value={newStats}
              onValueChange={onToggleNewStats}
              trackColor={{ false: theme.colors.border.strong, true: theme.colors.accent.primary + '88' }}
              thumbColor={newStats ? theme.colors.accent.primary : theme.colors.text.muted}
            />
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.toggleRow}>
            <View style={styles.toggleText}>
              <Text style={styles.cardTitle}>Killed by</Text>
              <Text style={styles.muted}>
                Account matches, on this device only. When a player is marked dead, their frame shows the opposing
                commanders and "Self-inflicted": tap one to record who killed them, tap it again to clear. It is
                optional and never blocks the match. Other devices in the match see the choice only if they have this
                switch on too. Takes effect the next time you open a match.
              </Text>
            </View>
            <Switch
              value={killedBy}
              onValueChange={onToggleKilledBy}
              trackColor={{ false: theme.colors.border.strong, true: theme.colors.accent.primary + '88' }}
              thumbColor={killedBy ? theme.colors.accent.primary : theme.colors.text.muted}
            />
          </View>
        </View>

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
        </View>

        <GoldShineCard />

        <Text style={styles.sectionTitle}>Your API keys</Text>
        <Text style={styles.muted}>
          Narration runs on your own accounts. Keys are stored only in this phone's keychain and are sent only to the
          service they belong to.
        </Text>

        {PROVIDERS.map((p) => (
          <KeyCard key={p.id} provider={p} />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (t: AppTheme) => ({
  safe: { flex: 1, backgroundColor: t.colors.background.primary },
  content: { padding: spacing[4], gap: spacing[4] },
  intro: { color: t.colors.text.primary, fontSize: t.typography.size['body-md'], lineHeight: 22 },
  sectionTitle: {
    color: t.colors.text.muted,
    fontSize: t.typography.size.label,
    fontWeight: t.typography.weight.semibold,
    letterSpacing: 1,
    textTransform: 'uppercase' as const,
    marginTop: spacing[2],
  },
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
  ok: { color: t.colors.accent.primary, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
  error: { flexShrink: 1, color: t.colors.status.error, fontSize: t.typography.size['body-sm'] },
  statusRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing[2] },
  toggleRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing[3] },
  toggleText: { flex: 1, gap: 2 },
  input: {
    minHeight: 44,
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-md'],
    borderWidth: 1,
    borderColor: t.colors.border.default,
    borderRadius: t.radius.md,
    paddingHorizontal: spacing[3],
  },
  actions: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing[3] },
  btn: {
    minHeight: 44,
    paddingHorizontal: spacing[4],
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.accent.primary,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  btnDisabled: { opacity: 0.4 },
  btnText: {
    color: t.colors.accent.primary,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
  },
  btnGhost: { minHeight: 44, paddingHorizontal: spacing[2], justifyContent: 'center' as const },
  btnGhostText: {
    color: t.colors.text.muted,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
  },
  link: {
    color: t.colors.accent.primary,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
  },
});
