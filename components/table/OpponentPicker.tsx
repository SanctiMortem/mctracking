/**
 * LABS — "Play against the computer": which deck the computer plays, picked the way a
 * match setup assigns decks (the same slot row, deck trigger and DeckPickerModal).
 * "Mirror my deck" is the list's first row; the last choice is remembered per deck.
 * Archived decks stay hidden, as in setup (/api/decks and pod decks leave them out), and so do decks with no card list.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { useAuth } from '@clerk/clerk-expo';

import { DeckPickerModal, type LeadingOption, type PickerDeck } from '@/components/match/DeckPickerModal';
import { ManaIdentityRow } from '@/components/ui/ManaSymbol';
import { GoldFill, useGoldGlow } from '@/components/ui/GoldFinish';
import { useDecks } from '@/hooks/useDecks';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { useTheme } from '@/contexts/ThemeContext';
import { apiFetch } from '@/services/api';
import { playableDecks } from '@/services/playableDeck';
import type { PodDeck } from '@/services/pods';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';
import { smartAiGate, type SmartAiGate } from '@/services/labs/smartAi';
import { loadOpponentChoice, MIRROR, saveOpponentChoice } from './opponentChoice';
import { tw } from './words';

/** Why Smart AI can't be switched on here, in one line (keys of the locale files). */
const SMART_HINT: Record<Exclude<SmartAiGate, 'ok'>, string> = {
  ai_off: 'versus.aiOff',
  consent: 'versus.consent',
  key: 'versus.key',
};

/** What the computer plays: your own deck again, or another deck by id. */
export type OpponentPick = { mirror: true } | { mirror: false; id: string; name: string };

const commanderLabel = (d: PickerDeck) => (d.commander2 ? `${d.commander.name} / ${d.commander2.name}` : d.commander.name);

export function OpponentPicker({
  deckId,
  deckName,
  message,
  onPlay,
  onAlone,
}: {
  deckId: string;
  deckName: string;
  message?: string;
  /** `smart`: LABS "Smart AI": Claude studies the computer's deck first. */
  onPlay: (pick: OpponentPick, smart: boolean) => void;
  onAlone: () => void;
}) {
  // Smart AI: off by default; offered only when AI features, consent and a Claude key are all there.
  /** Section name for the player's own decks in the picker. */
  const YOURS = tw('versus.yours');
  const [gate, setGate] = useState<SmartAiGate | null>(null);
  const [smart, setSmart] = useState(false);
  useEffect(() => {
    let cancelled = false;
    smartAiGate().then((g) => { if (!cancelled) setGate(g); }, () => { if (!cancelled) setGate('ai_off'); });
    return () => { cancelled = true; };
  }, []);
  const styles = useThemedStyles(createStyles);
  const { theme } = useTheme();
  const goldGlow = useGoldGlow();
  const { getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  // Your decks, as setup lists them (archived hidden).
  const { decks: own, loading: loadingOwn, error: ownError } = useDecks();
  // Your pods' decks, every pod (setup shows one pod at a time; here any pod deck may play).
  const [pod, setPod] = useState<PodDeck[] | null>(null);
  const [podFailed, setPodFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = (await getTokenRef.current()) ?? undefined;
      const out: PodDeck[] = [];
      try {
        const groups = await apiFetch<{ data: { group: { id: string } }[] }>('/api/groups', 'GET', undefined, token);
        for (const g of groups.data ?? []) {
          try {
            const res = await apiFetch<{ data: PodDeck[] }>(`/api/groups/${g.group.id}/decks`, 'GET', undefined, token);
            out.push(...(res.data ?? []));
          } catch (e) {
            console.warn('[table] pod decks', e);
            if (!cancelled) setPodFailed(true);
          }
        }
      } catch (e) {
        console.warn('[table] pods', e);
        if (!cancelled) setPodFailed(true);
      }
      if (!cancelled) setPod(out);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const thisDeck = own.find((d) => d.id === deckId) ?? pod?.find((d) => d.id === deckId) ?? null;

  // Every deck the computer may play, each once: yours first (under "Your decks"), then pod decks by owner.
  const decks: PickerDeck[] = useMemo(() => {
    const seen = new Set<string>([deckId]);
    const out: PickerDeck[] = [];
    for (const d of playableDecks(own)) if (!seen.has(d.id)) { seen.add(d.id); out.push({ ...d, ownerName: YOURS }); }
    for (const d of playableDecks(pod ?? [])) if (!seen.has(d.id)) { seen.add(d.id); out.push(d); }
    return out;
  }, [own, pod, deckId, YOURS]);
  const grouped = decks.some((d) => d.ownerName !== YOURS);

  // The last choice for this deck; the mirror match until there is one (or when that deck is gone).
  const [choice, setChoice] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadOpponentChoice(deckId).then((c) => {
      if (!cancelled) setChoice((now) => now ?? c ?? MIRROR);
    });
    return () => {
      cancelled = true;
    };
  }, [deckId]);
  const loading = loadingOwn || pod === null || choice === null;
  const picked = choice && choice !== MIRROR ? decks.find((d) => d.id === choice) ?? null : null;
  const isMirror = !loading && !picked;
  /** Only the mirror match is left to choose (not said when a list of decks failed to load). */
  const noOther = !loading && !ownError && !podFailed && decks.length === 0;

  const [open, setOpen] = useState(false);
  const mirror: LeadingOption = {
    id: MIRROR,
    title: tw('versus.mirror'),
    subtitle: tw('versus.mirrorSub', { name: deckName }),
    colors: thisDeck?.commander.colorIdentity,
  };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{tw('versus.title')}</Text>
        {message ? <Text style={styles.message}>{message}</Text> : null}

        <Text style={styles.sectionLabel}>{tw('versus.decks')}</Text>
        <Slot name={tw('mayPlay.you')}>
          <View style={[styles.deckTrigger, styles.deckFixed]}>
            <View style={styles.deckTriggerFilled}>
              <Text style={styles.deckTriggerName} numberOfLines={1}>
                {thisDeck ? commanderLabel(thisDeck) : deckName}
              </Text>
              {thisDeck ? <ManaIdentityRow colors={thisDeck.commander.colorIdentity} size="xs" /> : null}
            </View>
          </View>
        </Slot>
        <Slot name={tw('versus.computer')}>
          <Pressable
            onPress={() => setOpen(true)}
            disabled={loading}
            style={styles.deckTrigger}
            accessibilityRole="button"
            accessibilityLabel={tw('versus.select')}
          >
            {loading ? (
              <ActivityIndicator color={theme.colors.accent.primary} size="small" />
            ) : picked ? (
              <View style={styles.deckTriggerFilled}>
                <Text style={styles.deckTriggerName} numberOfLines={1}>
                  {commanderLabel(picked)}
                </Text>
                <ManaIdentityRow colors={picked.commander.colorIdentity} size="xs" />
              </View>
            ) : (
              <View style={styles.deckTriggerFilled}>
                <Text style={styles.deckTriggerName} numberOfLines={1}>
                  {tw('versus.mirror')}
                </Text>
                {thisDeck ? <ManaIdentityRow colors={thisDeck.commander.colorIdentity} size="xs" /> : null}
              </View>
            )}
            <Text style={styles.chevron}>›</Text>
          </Pressable>
        </Slot>
        {noOther ? <Text style={styles.hint} testID="no-other-decks">{tw('versus.noOther')}</Text> : null}
        <Text style={styles.hint}>{tw('versus.practice')}</Text>

        <View style={styles.smartRow}>
          <View style={styles.smartText}>
            <Text style={[styles.smartTitle, gate !== 'ok' && styles.smartOff]}>{tw('versus.smart')}</Text>
            <Text style={styles.hint} testID="smart-ai-hint">
              {gate === null ? ' ' : gate === 'ok' ? tw('versus.ready') : tw(SMART_HINT[gate])}
            </Text>
          </View>
          <Switch
            testID="smart-ai-switch"
            value={smart && gate === 'ok'}
            onValueChange={setSmart}
            disabled={gate !== 'ok'}
            trackColor={{ false: theme.colors.border.strong, true: theme.colors.accent.primary }}
            thumbColor={theme.colors.text.primary}
            accessibilityLabel={tw('versus.smart')}
          />
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          onPress={() => onPlay(picked ? { mirror: false, id: picked.id, name: picked.name } : { mirror: true }, smart && gate === 'ok')}
          disabled={loading}
          style={[styles.submitBtn, loading ? styles.submitBtnDisabled : goldGlow]}
          accessibilityRole="button"
          accessibilityState={{ disabled: loading }}
        >
          <Text style={[styles.submitBtnText, loading && styles.submitBtnTextDisabled]}>{tw('card.play')}</Text>
          {!loading && <GoldFill borderRadius={theme.radius.xl} />}
        </Pressable>
        <Pressable onPress={onAlone} style={styles.aloneBtn} accessibilityRole="button">
          <Text style={styles.aloneText}>{tw('versus.alone')}</Text>
        </Pressable>
      </View>

      <DeckPickerModal
        visible={open}
        title={tw('versus.theirDeck')}
        decks={decks}
        leading={[mirror]}
        selectedDeckId={isMirror ? MIRROR : picked?.id ?? null}
        forPlayerName={YOURS}
        grouped={grouped}
        onSelect={(id) => {
          setChoice(id);
          saveOpponentChoice(deckId, id);
          setOpen(false);
        }}
        onClose={() => setOpen(false)}
      />
    </View>
  );
}

/** A player's slot, as in match setup: initials badge, name, then the deck. */
function Slot({ name, children }: { name: string; children: React.ReactNode }) {
  const styles = useThemedStyles(createStyles);
  const initials = name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return (
    <View style={styles.slotRow}>
      <View style={styles.slotAvatar}>
        <Text style={styles.slotAvatarText}>{initials}</Text>
      </View>
      <Text style={styles.slotPlayerName} numberOfLines={1}>
        {name}
      </Text>
      {children}
    </View>
  );
}

// Same values as MatchSetupForm's slot, trigger and submit styles.
const AVATAR_SIZE = 36;
const createStyles = (t: AppTheme) => ({
  screen: { flex: 1, backgroundColor: t.colors.background.primary },
  content: { padding: spacing[4], paddingTop: spacing[6], width: '100%' as const, maxWidth: 560, alignSelf: 'center' as const },
  title: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.displayItalic,
    fontStyle: 'italic' as const,
    fontSize: t.typography.size['heading-md'],
    fontWeight: t.typography.weight.semibold,
    marginBottom: spacing[4],
  },
  message: { color: t.colors.status.error, fontFamily: t.typography.fontFamily.body, fontSize: t.typography.size['body-sm'], marginBottom: spacing[3] },
  sectionLabel: {
    color: t.colors.text.tertiary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
    letterSpacing: 0.5,
    textTransform: 'uppercase' as const,
    marginBottom: spacing[3],
  },
  smartRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing[3], marginTop: spacing[6], paddingTop: spacing[4], borderTopWidth: 1, borderTopColor: t.colors.border.subtle },
  smartText: { flex: 1 },
  smartTitle: { color: t.colors.text.primary, fontFamily: t.typography.fontFamily.headline, fontSize: t.typography.size['body-md'], fontWeight: t.typography.weight.semibold },
  smartOff: { color: t.colors.text.muted },
  hint: { color: t.colors.text.muted, fontFamily: t.typography.fontFamily.body, fontSize: t.typography.size.caption, marginTop: spacing[2] },
  slotRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing[3], marginBottom: spacing[3] },
  slotAvatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: t.radius.round,
    backgroundColor: t.colors.accent.primary + '33',
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    flexShrink: 0,
  },
  slotAvatarText: { color: t.colors.accent.primary, fontFamily: t.typography.fontFamily.headline, fontSize: t.typography.size.caption, fontWeight: t.typography.weight.bold },
  slotPlayerName: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.medium,
    width: 64,
    flexShrink: 0,
  },
  deckTrigger: {
    flex: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    backgroundColor: t.colors.background.surface,
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.border?.default ?? t.colors.border.subtle,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    minHeight: 44,
  },
  deckFixed: { opacity: 0.75 },
  deckTriggerFilled: { flex: 1, gap: spacing[1] },
  deckTriggerName: { color: t.colors.text.primary, fontFamily: t.typography.fontFamily.body, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.medium },
  chevron: { color: t.colors.text.muted, fontSize: 20, marginLeft: spacing[2] },
  footer: { padding: spacing[4], gap: spacing[2], width: '100%' as const, maxWidth: 560, alignSelf: 'center' as const },
  submitBtn: { backgroundColor: t.colors.accent.primary, borderRadius: t.radius.xl, height: 52, alignItems: 'center' as const, justifyContent: 'center' as const },
  submitBtnDisabled: { backgroundColor: t.colors.background.surface },
  submitBtnText: {
    color: t.colors.accent.onPrimary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
    fontWeight: t.typography.weight.semibold,
    letterSpacing: 0.5,
  },
  submitBtnTextDisabled: { color: t.colors.text.muted },
  aloneBtn: { height: 44, alignItems: 'center' as const, justifyContent: 'center' as const },
  aloneText: { color: t.colors.text.secondary, fontFamily: t.typography.fontFamily.body, fontSize: t.typography.size['body-sm'] },
});
