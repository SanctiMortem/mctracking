/**
 * QuickSetupForm — the new match setup (Labs "New match setup").
 *
 * A row per seat with two plain text fields. Both suggest what was used
 * before; anything new is created only when Start is pressed
 * (services/quickSetup.ts). Suggestions open inside the scroll, under their
 * row, and the row scrolls to the top so the list stays above the keyboard.
 */
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  type TextInput,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GoldFill, useGoldGlow } from '@/components/ui/GoldFinish';
import { ManaIdentityRow } from '@/components/ui/ManaSymbol';
import { useTheme } from '@/contexts/ThemeContext';
import { useScryfallAutocomplete } from '@/hooks/useScryfallAutocomplete';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import {
  deckCommanders,
  MAX_SEATS,
  MIN_SEATS,
  resolvePlayer,
  type SeatRow,
  seatOrder,
  type SetupMatch,
  suggestCards,
  suggestDecks,
  suggestPlayers,
} from '@/services/quickSetup';
import { findCommander } from '@/services/scryfall';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

import { PodPicker } from './PodPicker';
import { SeatField } from './SeatField';
import { SetupOptions } from './SetupOptions';
import { type Suggestion, SuggestionList } from './SuggestionList';
import { type StartedMatch, useQuickSetup } from './useQuickSetup';

type Field = 'player' | 'commander' | 'partner';
type Active = { key: string; field: Field };

const MAX_PLAYERS_SHOWN = 6;
const MAX_DECKS_SHOWN = 6;
const MAX_CARDS_SHOWN = 6;

interface QuickSetupFormProps {
  again: SetupMatch | null;
  onStarted: (match: StartedMatch, recordConsentedAt: number | null) => void;
  onCancel: () => void;
}

export function QuickSetupForm({ again, onStarted, onCancel }: QuickSetupFormProps) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const goldGlow = useGoldGlow();
  const insets = useSafeAreaInsets();
  const form = useQuickSetup(again);
  const { rows, players, decks, patchRow } = form;
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  // ── Focus, keyboard and scrolling ──
  const [active, setActive] = useState<Active | null>(null);
  const inputs = useRef<Record<string, TextInput | null>>({});
  const scroll = useRef<ScrollView>(null);
  const seatsTop = useRef(0);
  const rowTop = useRef<Record<string, number>>({});
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // Bring the active row to the top once the keyboard has taken its space.
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => {
      const y = seatsTop.current + (rowTop.current[active.key] ?? 0) - spacing[2];
      scroll.current?.scrollTo({ y: Math.max(0, y), animated: true });
    }, 250);
    return () => clearTimeout(timer);
  }, [active?.key, active?.field, keyboardOpen]);

  const focus = (key: string, field: Field) => inputs.current[`${key}:${field}`]?.focus();
  const isActive = (key: string, field: Field) => active?.key === key && active.field === field;
  const done = () => {
    setActive(null);
    Keyboard.dismiss();
  };
  /** After a commander: the next seat that still needs somebody, or close the keyboard. */
  const goOn = (fromKey: string) => {
    const i = rowsRef.current.findIndex((r) => r.key === fromKey);
    const next = rowsRef.current[i + 1];
    if (next && !next.playerText.trim()) focus(next.key, 'player');
    else done();
  };

  // ── Picking ──
  const [cardError, setCardError] = useState<string | null>(null);
  const [resolving, setResolving] = useState<string | null>(null);

  const pickDeck = (row: SeatRow, deckId: string) => {
    const deck = decks.find((d) => d.id === deckId);
    if (!deck) return;
    setCardError(null);
    patchRow(row.key, { pick: { kind: 'deck', deckId }, commanderText: deckCommanders(deck), partnerText: '' });
    goOn(row.key);
  };

  /** `typed`: the name came from leaving the field, not from tapping it; stay quiet if it is no card. */
  const pickCard = async (key: string, field: 'commander' | 'partner', name: string, typed = false) => {
    const textOf = (r: SeatRow) => (field === 'commander' ? r.commanderText : r.partnerText);
    if (!typed) {
      patchRow(key, field === 'commander' ? { commanderText: name, pick: null, partnerText: '' } : { partnerText: name });
      setResolving(key);
    }
    setCardError(null);
    const card = await findCommander(name.trim());
    if (!typed) setResolving(null);
    const row = rowsRef.current.find((r) => r.key === key);
    // The seat or its text changed while the card was loading.
    if (!row || (typed && textOf(row) !== name)) return;
    if (!card) {
      if (!typed) setCardError(key);
      return;
    }
    if (field === 'commander') {
      if (typed && row.pick) return;
      patchRow(key, { pick: { kind: 'card', card, partner: null }, commanderText: card.name, partnerText: '' });
      if (!typed && !card.hasPartner) goOn(key);
    } else if (row.pick?.kind === 'card') {
      patchRow(key, { pick: { ...row.pick, partner: card }, partnerText: card.name });
      if (!typed) goOn(key);
    }
  };

  const handleBlur = (key: string, field: Field) => {
    // Late enough for a tap on a suggestion to land first.
    setTimeout(() => {
      setActive((a) => (a?.key === key && a.field === field ? null : a));
      const row = rowsRef.current.find((r) => r.key === key);
      if (!row || field === 'player') return;
      // A full name typed without tapping the suggestion counts too.
      const text = field === 'commander' ? row.commanderText : row.partnerText;
      const open = field === 'commander' ? !row.pick : row.pick?.kind === 'card' && !row.pick.partner;
      if (open && text.trim().length >= 3) void pickCard(key, field, text, true);
    }, 200);
  };

  // ── Suggestions of the active field ──
  const activeRow = active ? rows.find((r) => r.key === active.key) : undefined;
  const commanderQuery =
    active?.field === 'commander' && !activeRow?.pick
      ? (activeRow?.commanderText ?? '')
      : active?.field === 'partner' && !(activeRow?.pick?.kind === 'card' && activeRow.pick.partner)
        ? (activeRow?.partnerText ?? '')
        : '';
  const { suggestions: cardNames, loading: cardsLoading } = useScryfallAutocomplete(commanderQuery);

  function playerSuggestions(row: SeatRow): Suggestion[] {
    const taken = new Set(
      rows.filter((r) => r.key !== row.key).flatMap((r) => resolvePlayer(r, players).player?.id ?? []),
    );
    // A known player already sits here: offer everybody, to change them with one tap.
    const { player, newName } = resolvePlayer(row, players);
    const items: Suggestion[] = suggestPlayers(player ? '' : row.playerText, players, taken, form.recent.playerIds)
      .filter((p) => p.id !== player?.id)
      .slice(0, MAX_PLAYERS_SHOWN)
      .map((p) => ({
        id: p.id,
        title: p.name,
        tag: form.groupId ? t(form.podPlayerIds.has(p.id) ? 'quickSetup.tagPod' : 'quickSetup.tagGuest') : undefined,
        onPick: () => {
          patchRow(row.key, { playerId: p.id, playerText: p.name });
          if (row.pick) done();
          else focus(row.key, 'commander');
        },
      }));
    if (newName) {
      items.push({
        id: 'new',
        title: t('quickSetup.addGuest', { name: newName }),
        tag: t('quickSetup.tagNew'),
        onPick: () => focus(row.key, 'commander'),
      });
    }
    return items;
  }

  function commanderSuggestions(row: SeatRow): Suggestion[] {
    const { player, newName } = resolvePlayer(row, players);
    const query = row.pick ? '' : row.commanderText;
    const current = row.pick?.kind === 'deck' ? row.pick.deckId : null;
    const taken = new Set(rows.flatMap((r) => (r.pick?.kind === 'deck' ? r.pick.deckId : [])));
    const found = suggestDecks({
      query,
      playerName: player?.name ?? newName ?? '',
      accountUserId: player?.accountUserId ?? null,
      decks,
      takenDeckIds: taken,
      recentDeckIds: player ? (form.recent.decksByPlayer[player.id] ?? []) : [],
      playerNames: players.map((p) => p.name),
    }).filter((s) => s.deck.id !== current);
    const deckItems = found.slice(0, MAX_DECKS_SHOWN).map(({ deck, source }): Suggestion => {
      const mine = deck.createdBy === form.userId;
      return {
        id: deck.id,
        title: deckCommanders(deck),
        subtitle: deck.name,
        tag:
          source === 'played'
            ? t('quickSetup.tagPlayed')
            : source === 'own' && player?.accountUserId !== form.userId
              ? t('quickSetup.tagTheirs')
              : mine
                ? t('quickSetup.tagYours')
                : deck.ownerName,
        colors: [...new Set([...deck.commander.colorIdentity, ...(deck.commander2?.colorIdentity ?? [])])],
        onPick: () => pickDeck(row, deck.id),
      };
    });
    // This player already has a deck with that commander: no second, "new" one.
    const ownNames = found.filter((s) => s.source === 'own' && !s.deck.commander2).map((s) => s.deck.commander.name);
    return [...deckItems, ...cardItems(row, 'commander', query, ownNames)];
  }

  function cardItems(row: SeatRow, field: 'commander' | 'partner', query: string, hide: string[]): Suggestion[] {
    if (query.trim().length < 2) return [];
    return suggestCards(query, cardNames, hide)
      .slice(0, MAX_CARDS_SHOWN)
      .map((name) => ({
        id: `card:${name}`,
        title: name,
        tag: t('quickSetup.tagNew'),
        onPick: () => void pickCard(row.key, field, name),
      }));
  }

  function renderSuggestions(row: SeatRow) {
    if (!active || active.key !== row.key || form.submitting) return null;
    if (active.field === 'player') return <SuggestionList items={playerSuggestions(row)} />;
    const items =
      active.field === 'commander'
        ? commanderSuggestions(row)
        : cardItems(row, 'partner', commanderQuery, [row.commanderText]);
    const typing = commanderQuery.trim().length >= 2;
    return (
      <SuggestionList
        items={items}
        loading={cardsLoading || resolving === row.key}
        note={items.length === 0 ? t(typing ? 'quickSetup.noCards' : 'quickSetup.typeCommander') : undefined}
      />
    );
  }

  // ── Start ──
  const { missing } = form;
  const startLabel = !missing
    ? t('quickSetup.start')
    : missing.kind === 'emptySeat' && rows.length > MIN_SEATS
      ? t('quickSetup.missing.emptySeat', { seat: missing.seat })
      : missing.kind === 'emptySeat' || missing.kind === 'player'
        ? t('quickSetup.missing.player', { seat: missing.seat })
        : t(`quickSetup.missing.${missing.kind}`, { name: missing.name });

  async function handleStart() {
    if (missing) {
      const field = missing.kind === 'commander' || missing.kind === 'sameDeck' ? 'commander' : missing.kind === 'partner' ? 'partner' : 'player';
      focus(missing.key, field);
      return;
    }
    done();
    const started = await form.start();
    if (started) onStarted(started, form.recordConsentedAt);
  }

  const problemText =
    form.problem?.kind === 'partner'
      ? t('quickSetup.partnerNeeded', { card: form.problem.card })
      : form.problem?.kind === 'deckBusy'
        ? t('quickSetup.deckBusy', { commander: form.problem.commander })
        : form.problem
          ? t('quickSetup.failed')
          : null;

  const retryLine = (text: string, onPress: () => void) => (
    <Pressable onPress={onPress} style={styles.retryLine} accessibilityRole="button" accessibilityLabel={text}>
      <Text style={styles.errorText}>{text}</Text>
    </Pressable>
  );

  // ── Render ──
  const seatName = (row: SeatRow, i: number) => row.playerText.trim() || t('quickSetup.seat', { seat: i + 1 });

  function renderRow(row: SeatRow, i: number) {
    const { newName } = resolvePlayer(row, players);
    const pick = row.pick;
    const deck = pick?.kind === 'deck' ? decks.find((d) => d.id === pick.deckId) : undefined;
    const colors = deck
      ? [...new Set([...deck.commander.colorIdentity, ...(deck.commander2?.colorIdentity ?? [])])]
      : pick?.kind === 'card'
        ? [...new Set([...pick.card.colorIdentity, ...(pick.partner?.colorIdentity ?? [])])]
        : null;
    const partnerOpen = pick?.kind === 'card' && (pick.card.hasPartner || form.needsPartner.includes(pick.card.name));
    const field = (name: Field) => ({
      ref: (el: TextInput | null) => {
        inputs.current[`${row.key}:${name}`] = el;
      },
      focused: isActive(row.key, name),
      editable: !form.submitting,
      onFocus: () => setActive({ key: row.key, field: name }),
      onBlur: () => handleBlur(row.key, name),
    });
    return (
      <View key={row.key} onLayout={(e) => (rowTop.current[row.key] = e.nativeEvent.layout.y)}>
        <View style={styles.row}>
          <Text style={styles.seatNumber}>{i + 1}</Text>
          <SeatField
            {...field('player')}
            flex={3}
            label={t(newName ? 'quickSetup.playerNew' : 'quickSetup.player')}
            accessibilityLabel={t('quickSetup.playerA11y', { seat: i + 1 })}
            placeholder={t('quickSetup.namePlaceholder')}
            value={row.playerText}
            onChangeText={(playerText) => patchRow(row.key, { playerText, playerId: null })}
            onSubmitEditing={() => focus(row.key, 'commander')}
          />
          <SeatField
            {...field('commander')}
            flex={5}
            label={t('quickSetup.commander')}
            accessibilityLabel={t('quickSetup.commanderA11y', { name: seatName(row, i) })}
            placeholder={t('quickSetup.commanderPlaceholder')}
            value={row.commanderText}
            onChangeText={(commanderText) => {
              setCardError(null);
              patchRow(row.key, { commanderText, pick: null, partnerText: '' });
            }}
            onSubmitEditing={() => goOn(row.key)}
            right={colors ? <ManaIdentityRow colors={colors} size="xs" gap={2} /> : null}
          />
        </View>
        {partnerOpen ? (
          <View style={[styles.row, styles.partnerRow]}>
            <SeatField
              {...field('partner')}
              flex={1}
              label={t('quickSetup.partner')}
              accessibilityLabel={t('quickSetup.partnerA11y', { name: seatName(row, i) })}
              placeholder={t('quickSetup.partnerPlaceholder')}
              value={row.partnerText}
              onChangeText={(partnerText) => {
                setCardError(null);
                patchRow(row.key, { partnerText, pick: pick?.kind === 'card' ? { ...pick, partner: null } : pick });
              }}
              onSubmitEditing={() => goOn(row.key)}
            />
          </View>
        ) : null}
        {cardError === row.key ? <Text style={styles.rowError}>{t('quickSetup.cardError')}</Text> : null}
        {renderSuggestions(row)}
      </View>
    );
  }

  let body;
  if (form.loading) {
    body = (
      <View style={styles.centered}>
        <ActivityIndicator color={theme.colors.accent.primary} accessibilityLabel={t('common.loading')} />
      </View>
    );
  } else if (form.loadError) {
    body = (
      <View style={styles.centered}>
        <Text style={styles.centeredText}>{t('quickSetup.loadError')}</Text>
        <Pressable onPress={form.reload} style={styles.seatBtn} accessibilityRole="button" accessibilityLabel={t('common.retry')}>
          <Text style={styles.seatBtnText}>{t('common.retry')}</Text>
        </Pressable>
      </View>
    );
  } else {
    body = (
      <>
        <ScrollView
          ref={scroll}
          style={styles.flex}
          contentContainerStyle={[styles.content, keyboardOpen && styles.contentKeyboard]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {form.lastMatch ? (
            <View style={styles.same}>
              <Feather name="rotate-cw" size={18} color={theme.colors.accent.primary} />
              <View style={styles.sameText}>
                <Text style={styles.sameTitle}>{t('quickSetup.sameTable')}</Text>
                <Text style={form.sameTable === 'error' ? styles.errorText : styles.sameSub} numberOfLines={2}>
                  {form.sameTable === 'error'
                    ? t('quickSetup.loadError')
                    : seatOrder(form.lastMatch).map((p) => p.player.name).join(', ')}
                </Text>
              </View>
              <Pressable
                onPress={() => void form.applySameTable()}
                disabled={form.sameTable === 'loading' || form.submitting}
                style={styles.useBtn}
                accessibilityRole="button"
                accessibilityLabel={`${t('quickSetup.sameTable')}: ${t('quickSetup.use')}`}
              >
                {form.sameTable === 'loading' ? (
                  <ActivityIndicator size="small" color={theme.colors.accent.onPrimary} />
                ) : (
                  <Text style={styles.useBtnText}>{t('quickSetup.use')}</Text>
                )}
                <GoldFill borderRadius={theme.radius.lg} />
              </Pressable>
            </View>
          ) : form.historyError ? (
            retryLine(t('quickSetup.lastTableError'), form.retryHistory)
          ) : null}

          {form.incomplete ? <Text style={styles.note}>{t('quickSetup.incomplete')}</Text> : null}

          <View onLayout={(e) => (seatsTop.current = e.nativeEvent.layout.y)} style={styles.seats}>
            <Text style={styles.section}>{t('quickSetup.whoPlays')}</Text>
            {rows.map(renderRow)}
          </View>

          <View style={styles.seatBtns}>
            {rows.length < MAX_SEATS ? (
              <Pressable
                onPress={form.addSeat}
                disabled={form.submitting}
                style={styles.seatBtn}
                accessibilityRole="button"
                accessibilityLabel={t('quickSetup.addSeat')}
              >
                <Text style={styles.seatBtnText}>{t('quickSetup.addSeat')}</Text>
              </Pressable>
            ) : null}
            {rows.length > MIN_SEATS ? (
              <Pressable
                onPress={form.removeSeat}
                disabled={form.submitting}
                style={styles.seatBtn}
                accessibilityRole="button"
                accessibilityLabel={t('quickSetup.removeSeat', {
                  name: seatName(form.removable, rows.indexOf(form.removable)),
                })}
              >
                <Text style={styles.seatBtnText} numberOfLines={1}>
                  {t('quickSetup.removeSeat', { name: seatName(form.removable, rows.indexOf(form.removable)) })}
                </Text>
              </Pressable>
            ) : null}
          </View>

          <SetupOptions form={form} />
        </ScrollView>

        {/* Hidden while typing: on a small phone the suggestions need the room. */}
        {keyboardOpen ? null : (
          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing[3]) + spacing[1] }]}>
            {problemText ? (
              <Text style={styles.errorText} accessibilityLiveRegion="polite">
                {problemText}
              </Text>
            ) : null}
            <Pressable
              onPress={() => void handleStart()}
              disabled={form.submitting}
              style={[styles.startBtn, missing || form.submitting ? styles.startBtnOff : goldGlow]}
              accessibilityRole="button"
              accessibilityLabel={startLabel}
              accessibilityState={{ disabled: form.submitting, busy: form.submitting }}
            >
              {form.submitting ? (
                <ActivityIndicator color={theme.colors.accent.primary} size="small" />
              ) : (
                <Text style={[styles.startText, missing && styles.startTextOff]} numberOfLines={2}>
                  {startLabel}
                </Text>
              )}
              {!missing && !form.submitting ? <GoldFill borderRadius={theme.radius.lg} /> : null}
            </Pressable>
          </View>
        )}
      </>
    );
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + spacing[2] }]}>
        <Pressable
          onPress={onCancel}
          style={styles.closeBtn}
          accessibilityRole="button"
          accessibilityLabel={t('quickSetup.closeA11y')}
        >
          <Feather name="x" size={24} color={theme.colors.text.primary} />
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>
          {t('quickSetup.title')}
        </Text>
        <PodPicker disabled={form.submitting} />
      </View>
      {body}
    </KeyboardAvoidingView>
  );
}

const createStyles = (t: AppTheme) => ({
  screen: { flex: 1, backgroundColor: t.colors.background.primary },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[1],
    paddingLeft: spacing[1],
    paddingRight: spacing[4],
    paddingBottom: spacing[2],
  },
  closeBtn: { width: 44, height: 44, alignItems: 'center' as const, justifyContent: 'center' as const },
  title: {
    flex: 1,
    textAlign: 'center' as const,
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.display,
    fontSize: 19,
  },
  content: {
    width: '100%' as const,
    maxWidth: 640,
    alignSelf: 'center' as const,
    paddingHorizontal: spacing[4],
    paddingTop: spacing[1],
    paddingBottom: spacing[6],
    gap: spacing[4],
  },
  // Room to scroll the last seat to the top.
  contentKeyboard: { paddingBottom: 320 },

  same: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[3],
    padding: spacing[3],
    borderWidth: 1,
    borderColor: t.colors.accent.primaryContainer,
    borderRadius: t.radius.xl,
    backgroundColor: t.colors.accent.primary + '0D',
  },
  sameText: { flex: 1, minWidth: 0 },
  sameTitle: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.bodyMedium,
    fontSize: t.typography.size['body-md'],
  },
  sameSub: {
    marginTop: 2,
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-sm'],
  },
  useBtn: {
    minWidth: 52,
    minHeight: 44,
    paddingHorizontal: spacing[3],
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderRadius: t.radius.lg,
    backgroundColor: t.colors.accent.primary,
  },
  useBtnText: {
    color: t.colors.accent.onPrimary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-sm'],
  },
  note: {
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-sm'],
  },

  seats: { gap: spacing[3] },
  section: { color: t.colors.text.secondary, fontFamily: t.typography.fontFamily.headline, fontSize: 14 },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing[2] },
  partnerRow: { marginTop: 6, marginLeft: 22 },
  seatNumber: {
    width: 14,
    color: t.colors.onSurfaceVariant,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-md'],
  },
  rowError: {
    marginTop: 6,
    marginLeft: 22,
    color: t.colors.status.error,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-sm'],
  },
  seatBtns: { flexDirection: 'row' as const, gap: spacing[2] },
  seatBtn: {
    flexShrink: 1,
    minHeight: 44,
    justifyContent: 'center' as const,
    paddingHorizontal: spacing[3],
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    borderRadius: t.radius.lg,
  },
  seatBtnText: {
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.bodyMedium,
    fontSize: t.typography.size['body-sm'],
  },

  retryLine: { minHeight: 44, justifyContent: 'center' as const },
  errorText: {
    color: t.colors.status.error,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-sm'],
  },
  footer: {
    gap: spacing[2],
    paddingHorizontal: spacing[4],
    paddingTop: spacing[3],
    borderTopWidth: 1,
    borderTopColor: t.colors.border.default,
    backgroundColor: t.colors.background.primary,
  },
  startBtn: {
    minHeight: 54,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderRadius: t.radius.lg,
    backgroundColor: t.colors.accent.primary,
  },
  startBtnOff: { backgroundColor: t.colors.background.elevated },
  startText: {
    textAlign: 'center' as const,
    color: t.colors.accent.onPrimary,
    fontFamily: t.typography.fontFamily.display,
    fontSize: t.typography.size['body-lg'],
  },
  startTextOff: { color: t.colors.text.secondary, fontSize: 16 },

  centered: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: spacing[4],
    padding: spacing[8],
  },
  centeredText: {
    textAlign: 'center' as const,
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-md'],
  },
});
