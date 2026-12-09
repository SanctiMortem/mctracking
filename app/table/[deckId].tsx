/**
 * LABS — play one deck solo on the virtual table (goldfish), Phase 1 of
 * docs/VIRTUAL_TABLE_PLAN.md. Opened from the deck screen when the
 * "Virtual table" Labs switch is on. English only, like the rest of Labs.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { withPrintedValues } from '@/game/printedValues';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GoldfishTable } from '@/components/table/GoldfishTable';
import { TableErrorBoundary } from '@/components/table/TableErrorBoundary';
import { clearSoloGame, loadSoloGame, type SavedSolo } from '@/components/table/soloSave';
import { tableStyles, useTableColors } from '@/components/table/Sheet';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { TokenResult } from '@/components/table/TableSheets';
import type { TableDeck } from '@/game';
import { buildCatalog, namesWithoutOracleId, oracleIdsOf, type CouncilRecords, type TableCatalog } from '@/rules/engine/catalog';
import { apiFetch } from '@/services/api';
import { isRulesEngineEnabled } from '@/services/labs/aiKeys';
import { tokenArtParams, type TokenArtQuery, type TokenArtResult } from '@/services/tokenArt';

type Loaded = TableDeck & { unresolved: string[] };

type Status =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'no-list' }
  | { kind: 'check'; deck: Loaded }
  /** A solo game of this deck was saved on this phone: resume it or start a new one. */
  | { kind: 'resume'; deck: Loaded; saved: SavedSolo }
  | { kind: 'ready'; deck: Loaded; saved?: SavedSolo };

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
          // The saved game's cards too (tokens, and cards since taken out of the list), so it resumes with their records.
          const listed = [...res.data.library.map((c) => c.def), ...res.data.commanders];
          const ids = new Set(listed.map((d) => d.id));
          const defs = [...listed, ...Object.values(saved?.state.defs ?? {}).filter((d) => !ids.has(d.id) && !d.id.startsWith('token:'))];
          let records: CouncilRecords = {};
          try {
            // Cards without an oracle id (older rows) are looked up by name, so they still get their record.
            const r = await apiFetch<{ data: CouncilRecords }>('/api/table/records', 'POST', { oracle_ids: oracleIdsOf(defs), names: namesWithoutOracleId(defs) }, token ?? undefined);
            records = r.data;
          } catch (e) {
            // No records: the engine reads every card from its text instead.
            console.warn('[table] rules records', e);
          }
          if (cancelled) return;
          setCatalog(buildCatalog([{ seat: 0, defs }], records));
        }
        if (saved) setStatus({ kind: 'resume', deck: res.data, saved });
        else setStatus(res.data.unresolved.length > 0 ? { kind: 'check', deck: res.data } : { kind: 'ready', deck: res.data });
      } catch (e) {
        if (cancelled) return;
        const err = e as Error & { code?: string };
        if (err.code === 'NO_LIST') setStatus({ kind: 'no-list' });
        else setStatus({ kind: 'error', message: err.message || 'Could not load the deck.' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [deckId]);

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
          playerName="You"
          onExit={exit}
          searchTokens={searchTokens}
          findTokenArt={findTokenArt}
          catalog={catalog}
          // Saved as it goes; after a crash ("Back to the table") it comes back from the latest save.
          persist={{ deckId: String(deckId), saved: mount > 0 ? latest.current : status.saved }}
        />
      </TableErrorBoundary>
    );
  }

  return (
    <View style={[styles.center, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
      {status.kind === 'loading' ? (
        <>
          <ActivityIndicator color={T.accent} />
          <Text style={styles.muted}>Shuffling up…</Text>
        </>
      ) : status.kind === 'no-list' ? (
        <>
          <Text style={styles.title}>This deck has no list yet</Text>
          <Text style={styles.muted}>Add its decklist on the deck screen, then come back to play it.</Text>
          <Button label="Back to the deck" onPress={exit} primary />
        </>
      ) : status.kind === 'resume' ? (
        <>
          <Text style={styles.title}>Resume your game?</Text>
          <Text style={styles.muted}>{savedWords(status.saved)}</Text>
          <Button label="Resume game" onPress={() => setStatus({ kind: 'ready', deck: status.deck, saved: status.saved })} primary />
          <Button
            label="New game"
            onPress={() => {
              clearSoloGame(String(deckId));
              setStatus(status.deck.unresolved.length > 0 ? { kind: 'check', deck: status.deck } : { kind: 'ready', deck: status.deck });
            }}
          />
        </>
      ) : status.kind === 'check' ? (
        <>
          <Text style={styles.title}>
            {status.deck.unresolved.length} card{status.deck.unresolved.length === 1 ? '' : 's'} couldn’t be found
          </Text>
          <Text style={styles.muted}>They’ll be left out of this game. Fix them in the deck’s list to include them.</Text>
          <Text style={styles.list} numberOfLines={6}>
            {status.deck.unresolved.join(' · ')}
          </Text>
          <Button label="Play without them" onPress={() => setStatus({ kind: 'ready', deck: status.deck })} primary />
          <Button label="Back to the deck" onPress={exit} />
        </>
      ) : (
        <>
          <Text style={styles.title}>Couldn’t open the table</Text>
          <Text style={styles.muted}>{status.message}</Text>
          <Button label="Back" onPress={exit} primary />
        </>
      )}
    </View>
  );
}

/** "Turn 6 · 31 life · 5 cards in hand · saved 3 min ago". */
function savedWords(saved: SavedSolo): string {
  const me = saved.state.players[0];
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(saved.savedAt)) / 60000));
  const ago = mins < 1 ? 'just now' : mins < 60 ? `${mins} min ago` : mins < 60 * 24 ? `${Math.round(mins / 60)} h ago` : `${Math.round(mins / 1440)} days ago`;
  return `Turn ${saved.state.turn} · ${me?.life ?? '?'} life · ${me?.zones.hand.length ?? 0} cards in hand · saved ${ago}`;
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
  center: { flex: 1, backgroundColor: T.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, gap: 12 },
  title: { fontFamily: T.fontTitle, color: T.text, fontSize: 20, textAlign: 'center' },
  muted: { fontFamily: T.font, color: T.muted, fontSize: 15, textAlign: 'center', maxWidth: 420 },
  list: { fontFamily: T.font, color: T.text, fontSize: 14, textAlign: 'center', maxWidth: 420 },
  button: { minHeight: 46, paddingHorizontal: 20, borderRadius: 8, justifyContent: 'center', backgroundColor: T.raised, minWidth: 220, alignItems: 'center' },
  primary: { backgroundColor: T.accent },
  buttonText: { fontFamily: T.fontMedium, color: T.text, fontSize: 15 },
  primaryText: { color: T.onAccent },
}));
