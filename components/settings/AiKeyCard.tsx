/**
 * One AI provider's key (Claude or Deepgram): save and test, test, remove, "Get a key".
 * Moved from the Labs screen (KEY-001) so Settings can show it; behaviour unchanged:
 * the key lives only on this phone, in its secure storage (services/labs/aiKeys.ts, ADR-009) and is sent
 * only to its own service.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@clerk/clerk-expo';

import { ConnectKeySheet } from '@/components/legal/ConnectKeySheet';
import { apiFetch } from '@/services/api';
import { stopRecording } from '@/services/recording/recorder';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import {
  type AiProvider,
  KEY_CONSOLE_URLS,
  type KeyTestResult,
  getAiKey,
  maskKey,
  removeAiKey,
  saveAiKey,
  testAiKey,
} from '@/services/labs/aiKeys';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

export const AI_PROVIDERS: AiProvider[] = ['anthropic', 'deepgram'];

type Status =
  | { kind: 'none' }
  | { kind: 'saved'; masked: string }
  | { kind: 'connected'; masked: string }
  | { kind: 'error'; masked: string | null; message: string };

const ERROR_KEYS = {
  empty: 'aiKeys.errEmpty',
  rejected: 'aiKeys.errRejected',
  rate_limited: 'aiKeys.errRateLimited',
  http: 'aiKeys.errHttp',
  timeout: 'aiKeys.errTimeout',
  network: 'aiKeys.errNetwork',
} as const;

export function AiKeyCard({ provider }: { provider: AiProvider }) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  const name = provider === 'anthropic' ? t('aiKeys.anthropicName') : t('aiKeys.deepgramName');
  const blurb = provider === 'anthropic' ? t('aiKeys.anthropicBlurb') : t('aiKeys.deepgramBlurb');
  const placeholder = provider === 'anthropic' ? 'sk-ant-…' : t('aiKeys.deepgramPlaceholder');

  const [status, setStatus] = useState<Status>({ kind: 'none' });
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  // R-K9 (3): the key is saved only after "Agree and connect" (recorded on the server).
  const [sheet, setSheet] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const { getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  useEffect(() => {
    let cancelled = false;
    getAiKey(provider).then((key) => {
      if (!cancelled && key) setStatus({ kind: 'saved', masked: maskKey(key) });
    });
    return () => {
      cancelled = true;
    };
  }, [provider]);

  const words = useCallback(
    (r: Extract<KeyTestResult, { ok: false }>) => {
      const base = t(ERROR_KEYS[r.code], { status: r.status ?? '' });
      // The provider's own reason (never the key), so a 400 can be told apart: credit, bad header…
      return r.reason ? `${base}\n${r.reason}` : base;
    },
    [t],
  );

  const runTest = useCallback(
    async (key: string, masked: string) => {
      setBusy(true);
      const result = await testAiKey(provider, key);
      setStatus(result.ok ? { kind: 'connected', masked } : { kind: 'error', masked, message: words(result) });
      setBusy(false);
    },
    [provider, words],
  );

  const onSave = useCallback(() => {
    if (!draft.trim()) return;
    setSheetError(null);
    setSheet(true);
  }, [draft]);

  const onAgree = useCallback(async () => {
    const key = draft.trim();
    if (!key) return;
    setBusy(true);
    try {
      const token = await getTokenRef.current();
      await apiFetch('/api/legal/terms', 'POST', { context: `key:${provider}` }, token ?? undefined);
    } catch {
      setSheetError(t('legal.saveFailed'));
      setBusy(false);
      return;
    }
    setSheet(false);
    try {
      await saveAiKey(provider, key);
      setDraft('');
      await runTest(key, maskKey(key));
    } catch {
      setStatus({ kind: 'error', masked: null, message: t('aiKeys.saveFailed') });
      setBusy(false);
    }
  }, [draft, provider, runTest, t]);

  const onTest = useCallback(async () => {
    const key = await getAiKey(provider);
    if (key) await runTest(key, maskKey(key));
  }, [provider, runTest]);

  const onRemove = useCallback(() => {
    // R-K4: a recording running now stops (its audio stays on this phone for 72 h at most, so a
    // key added back in time can still transcribe it); recaps already made stay.
    const body = provider === 'deepgram' ? t('aiKeys.removeBodyDeepgram') : t('aiKeys.removeBodyAnthropic');
    Alert.alert(provider === 'deepgram' ? t('aiKeys.removeTitleDeepgram') : t('aiKeys.removeTitle', { name }), body, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('aiKeys.remove'),
        style: 'destructive',
        onPress: async () => {
          await removeAiKey(provider);
          await stopRecording().catch(() => {});
          setStatus({ kind: 'none' });
        },
      },
    ]);
  }, [provider, name, t]);

  const hasKey = status.kind !== 'none' && !(status.kind === 'error' && status.masked === null);

  return (
    <View style={styles.card}>
      <ConnectKeySheet
        provider={provider}
        visible={sheet}
        busy={busy}
        error={sheetError}
        onAgree={() => void onAgree()}
        onCancel={() => setSheet(false)}
      />
      <Text style={styles.cardTitle}>{name}</Text>
      <Text style={styles.muted}>{blurb}</Text>

      <View style={styles.statusRow}>
        {status.kind === 'none' && <Text style={styles.muted}>{t('aiKeys.notConnected')}</Text>}
        {status.kind === 'saved' && <Text style={styles.muted}>{t('aiKeys.savedUntested', { masked: status.masked })}</Text>}
        {status.kind === 'connected' && <Text style={styles.ok}>{t('aiKeys.connected', { masked: status.masked })}</Text>}
        {status.kind === 'error' && <Text style={styles.error}>{status.message}</Text>}
        {busy && <ActivityIndicator size="small" color={theme.colors.accent.primary} />}
      </View>

      <TextInput
        style={styles.input}
        value={draft}
        onChangeText={setDraft}
        placeholder={hasKey ? t('aiKeys.replacePlaceholder') : placeholder}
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
          accessibilityRole="button"
        >
          <Text style={styles.btnText}>{t('aiKeys.saveAndTest')}</Text>
        </Pressable>
        {hasKey && (
          <>
            <Pressable style={styles.btnGhost} onPress={onTest} disabled={busy} accessibilityRole="button">
              <Text style={styles.btnGhostText}>{t('aiKeys.test')}</Text>
            </Pressable>
            <Pressable style={styles.btnGhost} onPress={onRemove} disabled={busy} accessibilityRole="button">
              <Text style={styles.btnGhostText}>{t('aiKeys.remove')}</Text>
            </Pressable>
          </>
        )}
      </View>

      <Pressable onPress={() => Linking.openURL(KEY_CONSOLE_URLS[provider])} hitSlop={8} accessibilityRole="link">
        <Text style={styles.link}>{t('aiKeys.getKey')}</Text>
      </Pressable>
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  card: {
    gap: spacing[3],
    backgroundColor: t.colors.background.elevated,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[4],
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
  input: {
    minHeight: 44,
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-md'],
    backgroundColor: t.colors.background.surface,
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
  btnText: { color: t.colors.accent.primary, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
  btnGhost: { minHeight: 44, paddingHorizontal: spacing[2], justifyContent: 'center' as const },
  btnGhostText: { color: t.colors.text.muted, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
  link: { color: t.colors.accent.primary, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
});
