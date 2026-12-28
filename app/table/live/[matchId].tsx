/**
 * LABS — your seat at a table game (virtual table Phase 2,
 * docs/VIRTUAL_TABLE_PLAN.md). The Phase 1 board for your own seat, with
 * the other seats as counts above it.
 *
 * Params: `matchId`, and `url` (the table server address) when opened from
 * the table list; without it the screen looks the table up.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TableBoard } from '@/components/table/GoldfishTable';
import { TableErrorBoundary } from '@/components/table/TableErrorBoundary';
import { deckPictures, smallOf } from '@/components/table/pictures';
import { clearBookmark } from '@/components/table/tableBookmark';
import { tw } from '@/components/table/words';
import { tableStyles, useTableColors } from '@/components/table/Sheet';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { TokenResult } from '@/components/table/TableSheets';
import { usePushToken } from '@/hooks/usePushToken';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { useSharedTable } from '@/hooks/useSharedTable';
import { buildCatalog, namesWithoutOracleId, oracleIdsOf, type CouncilRecords, type TableCatalog } from '@/rules/engine/catalog';
import { apiFetch } from '@/services/api';
import { isRulesEngineEnabled } from '@/services/labs/aiKeys';
import type { OpenTable } from '@/services/tables';
import { tokenArtParams, type TokenArtQuery, type TokenArtResult } from '@/services/tokenArt';

export default function LiveTableScreen() {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  useKeepAwake();
  const params = useLocalSearchParams<{ matchId: string; url?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { getToken } = useAuth();
  // Clerk's getToken identity is unstable — hold it in a ref, never in deps.
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const [url, setUrl] = useState<string | null>(params.url ?? null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  useEffect(() => {
    if (url) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await getTokenRef.current();
        const res = await apiFetch<{ data: OpenTable[] }>('/api/tables', 'GET', undefined, token ?? undefined);
        const t = res.data.find((x) => x.matchId === params.matchId);
        if (cancelled) return;
        if (t?.url) setUrl(t.url);
        else setLookupError(tw('live.notOpen'));
      } catch (e) {
        if (!cancelled) setLookupError((e as Error).message || tw('live.notFound'));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [url, params.matchId]);

  const table = useSharedTable(url);

  // "Your turn" notifications: decided once you are seated, never on app launch (build 1.1.0+).
  const push = usePushToken(table.status === 'live');
  const { setPush } = table;
  useEffect(() => {
    if (push.registration) setPush(push.registration);
  }, [push.registration, setPush]);

  const exit = useCallback(() => {
    if (router.canDismiss()) router.dismiss();
    else if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  }, [router]);

  // A token made without a picture: the printed token to show (and the others, for "Change art…").
  const findTokenArt = useCallback(async (q: TokenArtQuery) => {
    const token = await getTokenRef.current();
    const res = await apiFetch<{ data: TokenArtResult }>(`/api/table/token-art?${tokenArtParams(q)}`, 'GET', undefined, token ?? undefined);
    return res.data;
  }, []);

  const searchTokens = useCallback(async (q: string) => {
    const token = await getTokenRef.current();
    const res = await apiFetch<{ data: TokenResult[] }>(`/api/table/tokens?q=${encodeURIComponent(q)}`, 'GET', undefined, token ?? undefined);
    return res.data;
  }, []);

  // Labs "Rules engine": the server runs it; this phone needs the records of the cards it can see
  // (for the Cast / Activate menus). Off: no catalog, the board as before.
  const [rulesOn, setRulesOn] = useState(false);
  useEffect(() => { isRulesEngineEnabled().then(setRulesOn); }, []);
  const records = useRef<CouncilRecords>({});
  const asked = useRef(new Set<string>());
  const [recordsVersion, setRecordsVersion] = useState(0);
  const defs = table.ready ? table.state.defs : null;
  const defCount = defs ? Object.keys(defs).length : 0;
  useEffect(() => {
    if (!rulesOn || !defs) return;
    const missing = oracleIdsOf(Object.values(defs)).filter((id) => !asked.current.has(id));
    // Cards without an oracle id (older rows) are looked up by name.
    const byName = namesWithoutOracleId(Object.values(defs)).filter((n) => !asked.current.has(`name:${n}`));
    if (!missing.length && !byName.length) return;
    for (const id of missing) asked.current.add(id);
    for (const n of byName) asked.current.add(`name:${n}`);
    (async () => {
      try {
        const token = await getTokenRef.current();
        const r = await apiFetch<{ data: CouncilRecords }>('/api/table/records', 'POST', { oracle_ids: missing, names: byName }, token ?? undefined);
        records.current = { ...records.current, ...r.data };
        setRecordsVersion((v) => v + 1);
      } catch (e) {
        console.warn('[table] rules records', e);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rulesOn, defCount]);
  const catalog = useMemo<TableCatalog | null>(
    () => (rulesOn && defs ? buildCatalog([{ seat: 0, defs: Object.values(defs) }], records.current) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rulesOn, defCount, recordsVersion],
  );
  // Over: nothing to come back to. (After the board is gone: it writes down where it was as it goes.)
  useEffect(() => { if (table.status === 'ended') clearBookmark(params.matchId); }, [table.status, params.matchId]);
  const { game, rules } = useRulesEngine(table, table.ready ? catalog : null);

  const me = table.seats.find((s) => s.seat === table.mySeat);
  const deck = useMemo(
    () => ({ name: me?.deckName ?? tw('live.table'), commanders: (me?.commanderDefIds ?? []).map((id) => ({ id })) }),
    [me],
  );

  // Your own deck's pictures, asked for before the cards are drawn (by name: pictures.ts). Without them each comes as its card does.
  const [pictures, setPictures] = useState<string[]>();
  const participation = me?.participationId;
  useEffect(() => {
    if (!participation) return;
    let gone = false;
    (async () => {
      try {
        const token = await getTokenRef.current();
        const match = await apiFetch<{ data: { participations: { id: string; deckId: string }[] } }>(`/api/matches/${params.matchId}`, 'GET', undefined, token ?? undefined);
        const deckId = match.data.participations.find((p) => p.id === participation)?.deckId;
        if (!deckId || gone) return;
        const list = await apiFetch<{ data: { cards: { card: { name: string; image_url: string | null } | null }[] } }>(`/api/decks/${deckId}/decklist`, 'GET', undefined, token ?? undefined);
        if (!gone) setPictures(deckPictures(list.data.cards.flatMap((c) => (c.card ? [{ name: c.card.name, small: smallOf(c.card.image_url) }] : []))));
      } catch (e) {
        console.warn('[table] own pictures', (e as Error).message);
      }
    })();
    return () => { gone = true; };
  }, [participation, params.matchId]);

  const stopped = table.status === 'replaced' || table.status === 'ended' || table.status === 'error';
  if (table.ready && !stopped) {
    return (
      <View style={styles.fill}>
        {/* The game lives on the table server: after a crash the board is simply drawn again. */}
        <TableErrorBoundary onExit={exit} saved>
        <TableBoard
          game={game}
          rules={rules}
          deck={deck}
          onExit={exit}
          searchTokens={searchTokens}
          findTokenArt={findTokenArt}
          onEnd={() => router.push(`/match/${params.matchId}/close` as never)}
          // The other players sit in the board's own players row; under it, what the line to the server says.
          seats={{ mySeat: table.mySeat, connected: table.connected, away: table.away, awayAt: table.awayAt, awayWaitMs: table.awayWaitMs }}
          pictures={pictures}
          visit={{ id: params.matchId, here: table.here, leftAt: table.leftAt }}
          header={
            <>
              {table.status === 'reconnecting' ? <Notice text={tw('live.reconnectingLong')} /> : null}
              {table.message ? <Notice text={table.message} /> : null}
              {push.prompt ? <PushPrompt onYes={push.accept} onNo={push.decline} /> : null}
            </>
          }
        />
        </TableErrorBoundary>
      </View>
    );
  }

  const text =
    lookupError ??
    (stopped ? table.message ?? tw('live.left') : table.status === 'reconnecting' ? tw('live.reconnecting') : tw('live.sitting'));
  return (
    <View style={[styles.center, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
      {!lookupError && !stopped ? <ActivityIndicator color={T.accent} /> : null}
      <Text style={styles.muted}>{text}</Text>
      {table.status === 'ended' ? (
        <Pressable
          onPress={() => {
            if (router.canDismiss()) router.dismissAll();
            router.replace(`/match/${params.matchId}/results` as never);
          }}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, pressed && { opacity: 0.7 }]}
        >
          <Text style={styles.buttonText}>{tw('live.result')}</Text>
        </Pressable>
      ) : null}
      {lookupError || stopped ? (
        <Pressable onPress={exit} accessibilityRole="button" style={({ pressed }) => [table.status === 'ended' ? styles.buttonQuiet : styles.button, pressed && { opacity: 0.7 }]}>
          <Text style={table.status === 'ended' ? styles.buttonQuietText : styles.buttonText}>{tw('players.back')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Notice({ text }: { text: string }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.notice}>
      <Text style={styles.noticeText} numberOfLines={2}>{text}</Text>
    </View>
  );
}

/** Asked once, before the system prompt: what the notifications are for. */
function PushPrompt({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.notice}>
      <Text style={styles.noticeText}>
        {tw('live.push')}
      </Text>
      <View style={styles.promptRow}>
        <Pressable onPress={onNo} accessibilityRole="button" hitSlop={6} style={({ pressed }) => [styles.promptQuiet, pressed && { opacity: 0.7 }]}>
          <Text style={styles.buttonQuietText}>{tw('lib.notNow')}</Text>
        </Pressable>
        <Pressable onPress={onYes} accessibilityRole="button" hitSlop={6} style={({ pressed }) => [styles.promptButton, pressed && { opacity: 0.7 }]}>
          <Text style={styles.buttonText}>{tw('paused.on')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = tableStyles((T) => ({
  fill: { flex: 1, backgroundColor: T.bg },
  center: { flex: 1, backgroundColor: T.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, gap: 12 },
  muted: { fontFamily: T.font, color: T.muted, fontSize: 15, textAlign: 'center', maxWidth: 420 },
  button: { minHeight: 46, paddingHorizontal: 20, borderRadius: 8, justifyContent: 'center', backgroundColor: T.accent, minWidth: 220, alignItems: 'center' },
  buttonText: { fontFamily: T.fontMedium, color: T.onAccent, fontSize: 15 },
  buttonQuiet: { minHeight: 46, paddingHorizontal: 20, borderRadius: 8, justifyContent: 'center', borderWidth: 1, borderColor: T.line, minWidth: 220, alignItems: 'center' },
  buttonQuietText: { fontFamily: T.fontMedium, color: T.text, fontSize: 15 },
  notice: { backgroundColor: T.raised, paddingHorizontal: 12, paddingVertical: 6 },
  noticeText: { fontFamily: T.font, color: T.text, fontSize: 13 },
  promptRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 6 },
  promptButton: { minHeight: 36, paddingHorizontal: 14, borderRadius: 8, justifyContent: 'center', backgroundColor: T.accent },
  promptQuiet: { minHeight: 36, paddingHorizontal: 14, borderRadius: 8, justifyContent: 'center', borderWidth: 1, borderColor: T.line },
}));
