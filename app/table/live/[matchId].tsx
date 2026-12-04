/**
 * LABS — your seat at a table game (virtual table Phase 2,
 * docs/VIRTUAL_TABLE_PLAN.md). The Phase 1 board for your own seat, with
 * the other seats as counts above it. English only, like the rest of Labs.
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
import { OpponentStrip } from '@/components/table/OpponentStrip';
import { T } from '@/components/table/Sheet';
import type { TokenResult } from '@/components/table/TableSheets';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { useSharedTable } from '@/hooks/useSharedTable';
import { buildCatalog, oracleIdsOf, type CouncilRecords, type TableCatalog } from '@/rules/engine/catalog';
import { apiFetch } from '@/services/api';
import { isRulesEngineEnabled } from '@/services/labs/aiKeys';
import type { OpenTable } from '@/services/tables';

export default function LiveTableScreen() {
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
        else setLookupError('This table is not open any more.');
      } catch (e) {
        if (!cancelled) setLookupError((e as Error).message || 'Could not find the table.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [url, params.matchId]);

  const table = useSharedTable(url);

  const exit = useCallback(() => {
    if (router.canDismiss()) router.dismiss();
    else if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  }, [router]);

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
    if (!missing.length) return;
    for (const id of missing) asked.current.add(id);
    (async () => {
      try {
        const token = await getTokenRef.current();
        const r = await apiFetch<{ data: CouncilRecords }>('/api/table/records', 'POST', { oracle_ids: missing }, token ?? undefined);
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
  const { game, rules } = useRulesEngine(table, table.ready ? catalog : null);

  const me = table.seats.find((s) => s.seat === table.mySeat);
  const deck = useMemo(
    () => ({ name: me?.deckName ?? 'Table', commanders: (me?.commanderDefIds ?? []).map((id) => ({ id })) }),
    [me],
  );

  const stopped = table.status === 'replaced' || table.status === 'ended' || table.status === 'error';
  if (table.ready && !stopped) {
    return (
      <View style={styles.fill}>
        <TableBoard
          game={game}
          rules={rules}
          deck={deck}
          onExit={exit}
          searchTokens={searchTokens}
          header={
            <>
              <OpponentStrip state={table.state} mySeat={table.mySeat} connected={table.connected} />
              {table.status === 'reconnecting' ? <Notice text="Reconnecting… your moves will be sent when the line is back." /> : null}
              {table.message ? <Notice text={table.message} /> : null}
            </>
          }
        />
      </View>
    );
  }

  const text =
    lookupError ??
    (stopped ? table.message ?? 'You left this table.' : table.status === 'reconnecting' ? 'Reconnecting…' : 'Sitting down…');
  return (
    <View style={[styles.center, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
      {!lookupError && !stopped ? <ActivityIndicator color={T.accent} /> : null}
      <Text style={styles.muted}>{text}</Text>
      {lookupError || stopped ? (
        <Pressable onPress={exit} accessibilityRole="button" style={({ pressed }) => [styles.button, pressed && { opacity: 0.7 }]}>
          <Text style={styles.buttonText}>Back</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Notice({ text }: { text: string }) {
  return (
    <View style={styles.notice}>
      <Text style={styles.noticeText} numberOfLines={2}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: T.bg },
  center: { flex: 1, backgroundColor: T.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, gap: 12 },
  muted: { color: T.muted, fontSize: 15, textAlign: 'center', maxWidth: 420 },
  button: { minHeight: 46, paddingHorizontal: 20, borderRadius: 8, justifyContent: 'center', backgroundColor: T.accent, minWidth: 220, alignItems: 'center' },
  buttonText: { color: T.onAccent, fontSize: 15, fontWeight: '700' },
  notice: { backgroundColor: T.raised, paddingHorizontal: 12, paddingVertical: 6 },
  noticeText: { color: T.text, fontSize: 13 },
});
