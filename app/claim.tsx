/**
 * /claim — take the seat somebody kept for you as a guest: type or paste the code, see whose games
 * they are, and make them yours. Opened from Settings or from the link in the message
 * (mtgslivertracker://claim?code=…). See services/seatClaims.ts.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/contexts/ThemeContext';
import { useSeatClaims } from '@/hooks/useSeatClaims';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { apiFetch } from '@/services/api';
import type { AppTheme } from '@/styles/themes/types';
import { spacing } from '@/styles/tokens';

type Preview = { player_id: string; name: string; host_name: string | null; matches: number; wins: number };
type Taken = { player_id: string; matches: number };

const KNOWN = [
  'CLAIM_INVALID', 'CLAIM_EXPIRED', 'CLAIM_GONE', 'CLAIM_OWN_GUEST', 'CLAIM_SHARED_MATCH', 'ACTIVE_MATCH', 'UNAVAILABLE',
];

/** The code itself, also when the whole message was pasted. */
const codeIn = (text: string) => text.match(/[A-Za-z0-9_-]{43}/)?.[0] ?? text.trim();

/** The link in the message leads here too, so the Labs switch is asked here as well. */
export default function ClaimScreen() {
  const enabled = useSeatClaims();
  if (enabled === null) return null;
  return enabled ? <Claim /> : <Redirect href="/(tabs)" />;
}

function Claim() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string }>();
  const { getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const [text, setText] = useState(params.code ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [taken, setTaken] = useState<Taken | null>(null);

  const ask = useCallback(async <T,>(body: { code: string; confirm?: true }): Promise<T | null> => {
    setBusy(true);
    setError(null);
    try {
      const token = await getTokenRef.current();
      return (await apiFetch<{ success: true; data: T }>('/api/players/claim', 'POST', body, token ?? undefined)).data;
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      setError(KNOWN.includes(code) ? `seat.errors.${code}` : 'seat.errors.other');
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  const look = useCallback(async (code: string) => setPreview(await ask<Preview>({ code: codeIn(code) })), [ask]);
  useEffect(() => {
    if (params.code) void look(params.code);
  }, [params.code, look]);

  if (taken) {
    return (
      <View style={styles.screen}>
        <View style={styles.content}>
          <Text style={styles.title}>{t('seat.doneTitle')}</Text>
          <Text style={styles.body}>{t('seat.doneBody', { count: taken.matches })}</Text>
          <Button label={t('seat.seeGames')} primary onPress={() => router.replace(`/players/${taken.player_id}`)} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {preview ? (
          <>
            <View style={styles.card}>
              <Text style={styles.title}>{preview.name}</Text>
              <Text style={styles.body}>
                {t('seat.record', { count: preview.matches, wins: preview.wins })}
              </Text>
              {preview.host_name && <Text style={styles.body}>{t('seat.addedBy', { name: preview.host_name })}</Text>}
            </View>
            <Text style={styles.body}>{t('seat.confirmBody', { name: preview.name })}</Text>
            {error && <Text style={styles.error} accessibilityLiveRegion="polite">{t(error)}</Text>}
            <Button
              label={t('seat.take')}
              primary
              busy={busy}
              onPress={async () => setTaken(await ask<Taken>({ code: codeIn(text), confirm: true }))}
            />
            <Button label={t('seat.notMe')} onPress={() => { setPreview(null); setText(''); setError(null); }} />
          </>
        ) : (
          <>
            <Text style={styles.body}>{t('seat.intro')}</Text>
            <TextInput
              value={text}
              onChangeText={(v) => { setText(v); setError(null); }}
              placeholder={t('seat.codePlaceholder')}
              placeholderTextColor={theme.colors.text.tertiary}
              autoCapitalize="none"
              autoCorrect={false}
              multiline
              style={styles.input}
              accessibilityLabel={t('seat.codePlaceholder')}
            />
            {error && <Text style={styles.error} accessibilityLiveRegion="polite">{t(error)}</Text>}
            <Button label={t('seat.look')} primary busy={busy} disabled={!text.trim()} onPress={() => look(text)} />
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Button({ label, onPress, primary, busy, disabled }: {
  label: string; onPress: () => void; primary?: boolean; busy?: boolean; disabled?: boolean;
}) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={busy || disabled}
      style={[styles.button, primary && styles.primary, disabled && styles.off]}
      accessibilityRole="button"
    >
      {busy ? (
        <ActivityIndicator color={theme.colors.accent.onPrimary} />
      ) : (
        <Text style={primary ? styles.primaryText : styles.buttonText}>{label}</Text>
      )}
    </Pressable>
  );
}

const createStyles = (t: AppTheme) => ({
  screen: { flex: 1, backgroundColor: t.colors.background.primary },
  content: { width: '100%' as const, maxWidth: 560, alignSelf: 'center' as const, padding: spacing[4], gap: spacing[4] },
  card: {
    padding: spacing[4],
    gap: spacing[1],
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.accent.primary,
    backgroundColor: t.colors.background.surface,
  },
  title: { color: t.colors.text.primary, fontFamily: t.typography.fontFamily.headline, fontSize: t.typography.size['heading-md'] },
  body: { color: t.colors.text.secondary, fontFamily: t.typography.fontFamily.body, fontSize: t.typography.size['body-md'] },
  error: { color: t.colors.status.error, fontFamily: t.typography.fontFamily.body, fontSize: t.typography.size['body-md'] },
  input: {
    minHeight: 72,
    padding: spacing[3],
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    backgroundColor: t.colors.background.surface,
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-md'],
    textAlignVertical: 'top' as const,
  },
  button: {
    minHeight: 48,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
  },
  primary: { backgroundColor: t.colors.accent.primary, borderColor: t.colors.accent.primary },
  off: { opacity: 0.45 },
  buttonText: { color: t.colors.text.secondary, fontFamily: t.typography.fontFamily.bodyMedium, fontSize: t.typography.size['body-md'] },
  primaryText: { color: t.colors.accent.onPrimary, fontFamily: t.typography.fontFamily.headline, fontSize: t.typography.size['body-md'] },
});
