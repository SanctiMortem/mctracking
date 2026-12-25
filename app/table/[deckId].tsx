/**
 * LABS — play one deck solo on the virtual table (goldfish), Phase 1 of
 * docs/VIRTUAL_TABLE_PLAN.md. Opened from the deck screen when the
 * "Virtual table" Labs switch is on.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { withPrintedValues } from '@/game/printedValues';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GoldfishTable } from '@/components/table/GoldfishTable';
import { TableErrorBoundary } from '@/components/table/TableErrorBoundary';
import { twn } from '@/components/table/stateWords';
import { tw } from '@/components/table/words';
import { clearSoloGame, loadSoloGame, type SavedSolo } from '@/components/table/soloSave';
import { tableStyles, useTableColors } from '@/components/table/Sheet';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { TokenResult } from '@/components/table/TableSheets';
import type { TableDeck } from '@/game';
import { buildCatalog, namesWithoutOracleId, oracleIdsOf, type CouncilRecords, type TableCatalog } from '@/rules/engine/catalog';
import { apiFetch } from '@/services/api';
import { isAiOpponentEnabled, isRulesEngineEnabled } from '@/services/labs/aiKeys';
import type { SoloOpponent } from '@/hooks/useGoldfish';
import { OpponentPicker, type OpponentPick } from '@/components/table/OpponentPicker';
import type { CardDef } from '@/game';
import { planWords, type GamePlan } from '@/rules/ai/plan';
import { loadGamePlan, planFor, saveGamePlan, type StudyResult } from '@/services/labs/smartAi';
import { tokenArtParams, type TokenArtQuery, type TokenArtResult } from '@/services/tokenArt';

type Loaded = TableDeck & { unresolved: string[] };

type Status =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'no-list' }
  | { kind: 'check'; deck: Loaded }
  /** A solo game of this deck was saved on this phone: resume it or start a new one. */
  | { kind: 'resume'; deck: Loaded; saved: SavedSolo }
  /** Labs "Play against the computer": who you play against (one step), before a new game. */
  | { kind: 'opponent'; deck: Loaded; loading?: string; message?: string }
  | { kind: 'ready'; deck: Loaded; saved?: SavedSolo; opponent?: SoloOpponent | null; plan?: GamePlan | null }
  /** LABS "Smart AI": Claude is studying the computer's deck (cancel starts with the normal computer). */
  | { kind: 'studying'; deck: Loaded; opponent: SoloOpponent; abort: AbortController }
  /** LABS "Smart AI": the plan in words (or why there is none), before the game. */
  | { kind: 'plan'; deck: Loaded; opponent: SoloOpponent; failed?: string; cached?: boolean };

/** Why a study gave no plan, for the player (keys of the locale files). */
const STUDY_FAILED: Record<Exclude<StudyResult, { ok: true }>['kind'], string> = {
  key: 'solo.fail.key',
  consent: 'solo.fail.consent',
  timeout: 'solo.fail.timeout',
  cancelled: 'solo.fail.cancelled',
  retry: 'solo.fail.retry',
  declined: 'solo.fail.declined',
  invalid: 'solo.fail.invalid',
};

export default function GoldfishScreen() {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  useKeepAwake();
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { getToken } = useAuth();
  // Clerk's getToken identity is unstable — hold it in a ref, never in deps.
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  // Labs "Rules engine": the cards' records, built once the deck is here. Off = null, as before.
  const [catalog, setCatalog] = useState<TableCatalog | null>(null);
  // Bumped by the error boundary's "Back to the table": the table is drawn afresh, from the latest save.
  const [mount, setMount] = useState(0);
  const latest = useRef<SavedSolo | null>(null);
  const redraw = useCallback(async () => {
    latest.current = await loadSoloGame(String(deckId));
    setMount((n) => n + 1);
  }, [deckId]);

  const exit = useCallback(() => {
    if (router.canDismiss()) router.dismiss();
    else if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  }, [router]);

  // Labs "Play against the computer" (needs the rules engine): a new game first asks who you play against.
  const versusRef = useRef(false);
  const rulesOn = useRef(false);
  /** The cards' records for these decks (seat by seat), as the rules engine's catalog. */
  const loadCatalog = useCallback(async (seats: { seat: number; defs: CardDef[] }[]) => {
    const token = await getTokenRef.current();
    const defs = seats.flatMap((x) => x.defs);
    let records: CouncilRecords = {};
    try {
      // Cards without an oracle id (older rows) are looked up by name, so they still get their record.
      const r = await apiFetch<{ data: CouncilRecords }>('/api/table/records', 'POST', { oracle_ids: oracleIdsOf(defs), names: namesWithoutOracleId(defs) }, token ?? undefined);
      records = r.data;
    } catch (e) {
      // No records: the engine reads every card from its text instead.
      console.warn('[table] rules records', e);
    }
    return buildCatalog(seats, records);
  }, []);
  /** A new game: who you play against first, when that's on; else straight to the table. */
  const fresh = useCallback((deck: Loaded): Status => (versusRef.current ? { kind: 'opponent', deck } : { kind: 'ready', deck }), []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const token = await getTokenRef.current();
        const res = await apiFetch<{ data: Loaded }>(`/api/decks/${deckId}/table-deck`, 'GET', undefined, token ?? undefined);
        if (cancelled) return;
        // A game of this deck saved on this phone (closed mid-game): offered before anything else.
        const saved = await loadSoloGame(String(deckId));
        if (cancelled) return;
        // A game saved before the card data carried printed power, toughness, loyalty and mana costs:
        // take them from the deck as it loads now, so the rules engine knows them on resume.
        if (saved) saved.state = withPrintedValues(saved.state, [...res.data.library.map((c) => c.def), ...res.data.commanders]);
        if (await isRulesEngineEnabled()) {
          rulesOn.current = true;
          // The flag unreadable: off (the table as before).
          versusRef.current = await Promise.resolve().then(isAiOpponentEnabled).catch(() => false);
          // The saved game's cards too (tokens, cards since taken out of the list, a computer's deck), so it resumes with their records.
          const listed = [...res.data.library.map((c) => c.def), ...res.data.commanders];
          const ids = new Set(listed.map((d) => d.id));
          const defs = [...listed, ...Object.values(saved?.state.defs ?? {}).filter((d) => !ids.has(d.id) && !d.id.startsWith('token:'))];
          const built = await loadCatalog([{ seat: 0, defs }]);
          if (cancelled) return;
          setCatalog(built);
        }
        if (saved) setStatus({ kind: 'resume', deck: res.data, saved });
        else setStatus(res.data.unresolved.length > 0 ? { kind: 'check', deck: res.data } : fresh(res.data));
      } catch (e) {
        if (cancelled) return;
        const err = e as Error & { code?: string };
        if (err.code === 'NO_LIST') setStatus({ kind: 'no-list' });
        else setStatus({ kind: 'error', message: err.message || tw('solo.loadError') });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [deckId, loadCatalog, fresh]);

  /** Smart AI: the plan for the computer's deck, saved on this phone or studied now; then the plan screen. */
  const study = useCallback(async (deck: Loaded, opponent: SoloOpponent, fresh: boolean) => {
    const abort = new AbortController();
    setStatus({ kind: 'studying', deck, opponent: { ...opponent, plan: null }, abort });
    const r = await planFor(opponent.deck, { fresh, signal: abort.signal });
    setStatus((now) => {
      // Cancelled: the game already started with the normal computer.
      if (now.kind !== 'studying' || now.abort !== abort) return now;
      return r.ok
        ? { kind: 'plan', deck, opponent: { ...opponent, plan: r.plan }, cached: !!(r as { cached?: boolean }).cached }
        : { kind: 'plan', deck, opponent: { ...opponent, plan: null }, failed: tw(STUDY_FAILED[r.kind]) };
    });
  }, []);

  /** The game starts: a Smart AI plan is kept with it on this phone (for Resume game). */
  const begin = useCallback((deck: Loaded, opponent: SoloOpponent | null) => {
    saveGamePlan(String(deckId), opponent?.plan ?? null);
    setStatus({ kind: 'ready', deck, opponent });
  }, [deckId]);

  /** Start against the computer with this deck (or a mirror match). */
  const playAgainst = useCallback(async (deck: Loaded, pick: OpponentPick, smart = false) => {
    setStatus({ kind: 'opponent', deck, loading: pick.mirror ? deck.name : pick.name });
    try {
      let theirs: TableDeck = deck;
      if (!pick.mirror) {
        const token = await getTokenRef.current();
        const res = await apiFetch<{ data: Loaded }>(`/api/decks/${pick.id}/table-deck`, 'GET', undefined, token ?? undefined);
        theirs = res.data;
      }
      const defsOf = (d: TableDeck) => [...d.library.map((c) => c.def), ...d.commanders];
      if (rulesOn.current) setCatalog(await loadCatalog([{ seat: 0, defs: defsOf(deck) }, { seat: 1, defs: defsOf(theirs) }]));
      if (smart) await study(deck, { deck: theirs, name: tw('solo.computer') }, false);
      else begin(deck, { deck: theirs, name: tw('solo.computer') });
    } catch (e) {
      const err = e as Error & { code?: string };
      setStatus({ kind: 'opponent', deck, message: err.code === 'NO_LIST' ? tw('solo.noListYet', { name: pick.mirror ? tw('solo.thatDeck') : pick.name }) : err.message || tw('solo.loadErrorThat') });
    }
  }, [loadCatalog, study, begin]);

  // A token made without a picture: the printed token to show (and the others, for "Change art…").
  const findTokenArt = useCallback(async (q: TokenArtQuery) => {
    const token = await getTokenRef.current();
    const res = await apiFetch<{ data: TokenArtResult }>(`/api/table/token-art?${tokenArtParams(q)}`, 'GET', undefined, token ?? undefined);
    return res.data;
  }, []);

  const searchTokens = useCallback(async (q: string) => {
    const token = await getTokenRef.current();
    const res = await apiFetch<{ data: TokenResult[] }>(
      `/api/table/tokens?q=${encodeURIComponent(q)}`,
      'GET',
      undefined,
      token ?? undefined,
    );
    return res.data;
  }, []);

  if (status.kind === 'ready') {
    return (
      <TableErrorBoundary onExit={exit} onReset={redraw} saved>
        <GoldfishTable
          key={mount}
          deck={status.deck}
          playerName={tw('solo.you')}
          onExit={exit}
          searchTokens={searchTokens}
          findTokenArt={findTokenArt}
          catalog={catalog}
          opponent={status.opponent}
          plan={status.plan}
          // Saved as it goes; after a crash ("Back to the table") it comes back from the latest save.
          persist={{ deckId: String(deckId), saved: mount > 0 ? latest.current : status.saved }}
        />
      </TableErrorBoundary>
    );
  }

  if (status.kind === 'opponent' && !status.loading) {
    const deck = status.deck;
    return (
      <View style={[styles.full, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <OpponentPicker
          deckId={String(deckId)}
          deckName={deck.name}
          message={status.message}
          onPlay={(pick, smart) => playAgainst(deck, pick, smart)}
          onAlone={() => begin(deck, null)}
        />
        <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
          <Button label={tw('solo.backToDeck')} onPress={exit} />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.center, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
      {status.kind === 'loading' ? (
        <>
          <ActivityIndicator color={T.accent} />
          <Text style={styles.muted}>{tw('solo.shuffling')}</Text>
        </>
      ) : status.kind === 'no-list' ? (
        <>
          <Text style={styles.title}>{tw('solo.noList')}</Text>
          <Text style={styles.muted}>{tw('solo.noListSub')}</Text>
          <Button label={tw('solo.backToDeck')} onPress={exit} primary />
        </>
      ) : status.kind === 'resume' ? (
        <>
          <Text style={styles.title}>{tw('solo.resumeAsk')}</Text>
          <Text style={styles.muted}>{savedWords(status.saved)}</Text>
          <Button
            label={tw('solo.resume')}
            onPress={async () => {
              const plan = await loadGamePlan(String(deckId));
              setStatus({ kind: 'ready', deck: status.deck, saved: status.saved, plan });
            }}
            primary
          />
          <Button
            label={tw('end.newGame')}
            onPress={() => {
              clearSoloGame(String(deckId));
              saveGamePlan(String(deckId), null);
              setStatus(status.deck.unresolved.length > 0 ? { kind: 'check', deck: status.deck } : fresh(status.deck));
            }}
          />
          <Button label={tw('solo.backToDeck')} onPress={exit} />
        </>
      ) : status.kind === 'check' ? (
        <>
          <Text style={styles.title}>
            {twn('solo.missing', status.deck.unresolved.length)}
          </Text>
          <Text style={styles.muted}>{tw('solo.missingSub')}</Text>
          <Text style={styles.list} numberOfLines={6}>
            {status.deck.unresolved.join(' · ')}
          </Text>
          <Button label={tw('solo.playWithout')} onPress={() => setStatus(fresh(status.deck))} primary />
          <Button label={tw('solo.backToDeck')} onPress={exit} />
        </>
      ) : status.kind === 'studying' ? (
        <>
          <ActivityIndicator color={T.accent} />
          <Text style={styles.title}>{tw('solo.studying')}</Text>
          <Text style={styles.muted}>{tw('solo.studyingSub', { name: status.opponent.deck.name })}</Text>
          <Button
            label={tw('solo.cancelStudy')}
            onPress={() => {
              status.abort.abort();
              begin(status.deck, { ...status.opponent, plan: null });
            }}
          />
        </>
      ) : status.kind === 'plan' ? (
        <PlanScreen
          status={status}
          onPlay={() => begin(status.deck, status.opponent)}
          onStudyAgain={() => study(status.deck, status.opponent, true)}
        />
      ) : status.kind === 'opponent' ? (
        <>
          <ActivityIndicator color={T.accent} />
          <Text style={styles.muted}>{tw('solo.shufflingFor', { name: status.loading ?? '' })}</Text>
        </>
      ) : (
        <>
          <Text style={styles.title}>{tw('solo.openError')}</Text>
          <Text style={styles.muted}>{status.message}</Text>
          <Button label={tw('players.back')} onPress={exit} primary />
        </>
      )}
    </View>
  );
}

/** LABS "Smart AI": "How the computer will play this deck", or why it plays as usual. */
function PlanScreen({ status, onPlay, onStudyAgain }: { status: Extract<Status, { kind: 'plan' }>; onPlay: () => void; onStudyAgain: () => void }) {
  const styles = useThemedStyles(createStyles);
  const plan = status.opponent.plan;
  if (!plan) {
    return (
      <>
        <Text style={styles.title}>{tw('solo.usual')}</Text>
        <Text style={styles.muted}>{tw('solo.usualSub', { why: status.failed ?? tw('solo.noPlan') })}</Text>
        <Button label={tw('card.play')} onPress={onPlay} primary />
        <Button label={tw('solo.studyAgain')} onPress={onStudyAgain} />
      </>
    );
  }
  const w = planWords(plan);
  return (
    <ScrollView contentContainerStyle={styles.planBody}>
      <Text style={styles.title}>{tw('solo.planTitle')}</Text>
      <Text style={styles.list} testID="plan-strategy">{w.strategy}</Text>
      {w.keys.length ? <Text style={styles.muted}>{tw('solo.keyCards', { names: w.keys.join(' · ') })}</Text> : null}
      {w.gaps.length ? (
        <Text style={styles.muted} testID="plan-gaps">
          {tw('solo.gaps', { what: w.gaps.join('; ') })}
        </Text>
      ) : null}
      {status.cached ? <Text style={styles.muted}>{tw('solo.cached')}</Text> : null}
      <Button label={tw('card.play')} onPress={onPlay} primary />
      <Button label={tw('solo.studyAgain')} onPress={onStudyAgain} />
    </ScrollView>
  );
}

/** "Turn 6 · 31 life · 5 cards in hand · saved 3 min ago". */
function savedWords(saved: SavedSolo): string {
  const me = saved.state.players[0];
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(saved.savedAt)) / 60000));
  const ago = mins < 1 ? tw('solo.justNow') : mins < 60 ? tw('solo.minAgo', { n: mins }) : mins < 60 * 24 ? tw('solo.hAgo', { n: Math.round(mins / 60) }) : twn('solo.daysAgo', Math.round(mins / 1440));
  return tw('solo.saved', { turn: saved.state.turn, life: me?.life ?? '?', hand: me?.zones.hand.length ?? 0, ago });
}

function Button({ label, onPress, primary }: { label: string; onPress: () => void; primary?: boolean }) {
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.button, primary && styles.primary, pressed && { opacity: 0.7 }]}>
      <Text style={[styles.buttonText, primary && styles.primaryText]}>{label}</Text>
    </Pressable>
  );
}

const createStyles = tableStyles((T) => ({
  full: { flex: 1, backgroundColor: T.bg },
  center: { flex: 1, backgroundColor: T.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, gap: 12 },
  title: { fontFamily: T.fontTitle, color: T.text, fontSize: 20, textAlign: 'center' },
  muted: { fontFamily: T.font, color: T.muted, fontSize: 15, textAlign: 'center', maxWidth: 420 },
  list: { fontFamily: T.font, color: T.text, fontSize: 14, textAlign: 'center', maxWidth: 420 },
  button: { minHeight: 46, paddingHorizontal: 20, borderRadius: 8, justifyContent: 'center', backgroundColor: T.raised, minWidth: 220, alignItems: 'center' },
  primary: { backgroundColor: T.accent },
  buttonText: { fontFamily: T.fontMedium, color: T.text, fontSize: 15 },
  primaryText: { color: T.onAccent },
  planBody: { alignItems: 'center', gap: 12, paddingVertical: 24, maxWidth: 520 },
}));
