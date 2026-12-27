/**
 * LABS — table games (virtual table Phase 2, docs/VIRTUAL_TABLE_PLAN.md):
 * your open tables, and a simple form to start one with your pod. Every seat
 * is a pod member with an account, on their own phone. English only, like
 * the rest of Labs.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tableStyles, useTableColors } from '@/components/table/Sheet';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { useGroups } from '@/hooks/useGroups';
import { usePodDecks } from '@/hooks/usePodDecks';
import { usePodMembers } from '@/hooks/usePodMembers';
import { apiFetch } from '@/services/api';
import { openingWords, splitTables } from '@/services/homeLogic';
import { playableDecks } from '@/services/playableDeck';
import { tw } from '@/components/table/words';
import type { OpenTable } from '@/services/tables';

export default function TableGamesScreen() {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  // Opened from a pod's screen: that pod is chosen for the new table.
  const params = useLocalSearchParams<{ group_id?: string }>();
  const insets = useSafeAreaInsets();
  const { getToken, userId } = useAuth();
  // Clerk's getToken identity is unstable — hold it in a ref, never in deps.
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const [tables, setTables] = useState<OpenTable[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const loadTables = useCallback(async () => {
    try {
      const token = await getTokenRef.current();
      const res = await apiFetch<{ data: OpenTable[] }>('/api/tables', 'GET', undefined, token ?? undefined);
      setTables(res.data);
      setListError(null);
    } catch (e) {
      setListError((e as Error).message || 'Could not load your tables.');
    }
  }, []);
  // Each time the screen is seen: back from a table, whom it waits for has changed.
  useFocusEffect(
    useCallback(() => {
      void loadTables();
    }, [loadTables]),
  );

  const open = (matchId: string, url: string | null) =>
    router.push({ pathname: '/table/live/[matchId]', params: url ? { matchId, url } : { matchId } } as never);

  // ── New table ──────────────────────────────────────────────────────────────
  const { groups } = useGroups();
  const [groupId, setGroupId] = useState<string | null>(params.group_id ?? null);
  useEffect(() => {
    if (!groupId && groups.length > 0) setGroupId(groups[0].group.id);
  }, [groups, groupId]);
  const { members } = usePodMembers(groupId);
  const { podDecks, loading: loadingDecks, error: decksError } = usePodDecks(groupId);
  /** player id → chosen deck id; a player is seated when present. */
  const [seats, setSeats] = useState<Record<string, string | null>>({});
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => setSeats({}), [groupId]);
  // You always sit at your own table.
  const meMember = members.find((m) => m.player.accountUserId === userId);
  useEffect(() => {
    if (meMember && !(meMember.player.id in seats)) setSeats((s) => ({ ...s, [meMember.player.id]: null }));
  }, [meMember, seats]);

  const decksOf = useCallback(
    (accountUserId: string | null) => playableDecks(podDecks).filter((d) => d.ownerUserId === accountUserId && !d.archivedAt),
    [podDecks],
  );
  const seated = Object.keys(seats);
  const ready = seated.length >= 2 && seated.length <= 4 && seated.every((p) => !!seats[p]);

  const create = async () => {
    setCreating(true);
    setCreateError(null);
    try {
      const token = await getTokenRef.current();
      const res = await apiFetch<{ data: { matchId: string; url: string } }>(
        '/api/tables',
        'POST',
        { group_id: groupId, seats: seated.map((p) => ({ player_id: p, deck_id: seats[p] })) },
        token ?? undefined,
      );
      setSeats({});
      loadTables();
      open(res.data.matchId, res.data.url);
    } catch (e) {
      setCreateError((e as Error).message || 'Could not start the table.');
    } finally {
      setCreating(false);
    }
  };

  const { shuffling, playing } = splitTables(tables ?? []);
  /** One open table: who sits there, what it waits for, the decks. */
  const tableCard = (t: OpenTable, mine: boolean, line: string | null) => (
    <Pressable key={t.matchId} onPress={() => open(t.matchId, t.url)} style={({ pressed }) => [styles.card, mine && styles.cardOn, pressed && styles.pressed]} accessibilityRole="button">
      <Text style={styles.cardTitle}>{t.seats.map((s) => s.name).join(' · ')}</Text>
      {line ? <Text style={[styles.turn, mine && styles.turnMine]}>{line}</Text> : null}
      <Text style={styles.muted}>
        {t.seats.map((s) => s.deckName).join(' · ')} — started {new Date(t.createdAt).toLocaleString()}
      </Text>
    </Pressable>
  );

  const exit = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <Pressable onPress={exit} hitSlop={10} accessibilityRole="button">
          <Text style={styles.back}>‹ Back</Text>
        </Pressable>
        <Text style={styles.title}>Table games</Text>
      </View>
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}>
        {!tables?.length ? <Text style={styles.section}>Your open tables</Text> : null}
        {tables === null && !listError ? <ActivityIndicator color={T.accent} /> : null}
        {listError ? <Text style={styles.error}>{listError}</Text> : null}
        {tables?.length === 0 ? <Text style={styles.muted}>None yet.</Text> : null}
        {shuffling.length > 0 ? <Text style={styles.section}>{tw('openList.shuffling')}</Text> : null}
        {shuffling.map((o) => {
          const { line, count } = openingWords(o, (key, vars) => tw(`openList.${key}`, vars));
          return tableCard(o.table, o.mine, [line, count].filter(Boolean).join(' · '));
        })}
        {playing.length > 0 ? <Text style={styles.section}>{tw('openList.playing')}</Text> : null}
        {playing.map(({ table, mine, turn }) =>
          tableCard(
            table,
            mine,
            turn && [mine ? 'Your turn' : `${turn.name}'s turn`, `Turn ${turn.number}`, turn.step].filter(Boolean).join(' · '),
          ),
        )}

        <Text style={styles.section}>Start a table</Text>
        <Text style={styles.muted}>Pick 2 to 4 pod members with accounts. Each one joins from their own phone.</Text>
        <View style={styles.wrap}>
          {groups.map((g) => (
            <Chip key={g.group.id} label={g.group.name} on={g.group.id === groupId} onPress={() => setGroupId(g.group.id)} />
          ))}
        </View>
        {members
          .filter((m) => m.player.accountUserId)
          .map((m) => {
            const id = m.player.id;
            const isSeated = id in seats;
            const isMe = m.player.accountUserId === userId;
            const decks = decksOf(m.player.accountUserId);
            return (
              <View key={id} style={[styles.card, isSeated && styles.cardOn]}>
                <Pressable
                  onPress={() =>
                    !isMe &&
                    setSeats((s) => {
                      const next = { ...s };
                      if (id in next) delete next[id];
                      else next[id] = null;
                      return next;
                    })
                  }
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: isSeated }}
                >
                  <Text style={styles.cardTitle}>
                    {isSeated ? '● ' : '○ '}
                    {m.player.name}
                    {isMe ? ' (you)' : ''}
                  </Text>
                </Pressable>
                {isSeated ? (
                  <View style={styles.wrap}>
                    {decks.length > 0 ? null : loadingDecks ? (
                      <ActivityIndicator color={T.accent} />
                    ) : decksError ? (
                      <Text style={styles.error}>{decksError}</Text>
                    ) : (
                      <>
                        <Text style={styles.muted}>{isMe ? tw('pickDeck.noneYours') : tw('pickDeck.noneTheirs', { name: m.player.name })}</Text>
                        {isMe ? <Chip label={tw('pickDeck.goToDecks')} on={false} onPress={() => router.push('/(tabs)/decks' as never)} /> : null}
                      </>
                    )}
                    {decks.map((d) => (
                      <Chip key={d.id} label={d.name} on={seats[id] === d.id} onPress={() => setSeats((s) => ({ ...s, [id]: d.id }))} />
                    ))}
                  </View>
                ) : null}
              </View>
            );
          })}
        {createError ? <Text style={styles.error}>{createError}</Text> : null}
        <Pressable
          onPress={create}
          disabled={!ready || creating}
          accessibilityRole="button"
          style={({ pressed }) => [styles.primary, (!ready || creating) && styles.disabled, pressed && styles.pressed]}
        >
          <Text style={styles.primaryText}>{creating ? 'Shuffling up…' : `Start a ${seated.length}-player table`}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable onPress={onPress} style={[styles.chip, on && styles.chipOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
      <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const createStyles = tableStyles((T) => ({
  screen: { flex: 1, backgroundColor: T.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, paddingBottom: 8 },
  back: { fontFamily: T.font, color: T.accent, fontSize: 16 },
  title: { fontFamily: T.fontTitle, color: T.text, fontSize: 20 },
  body: { paddingHorizontal: 16, gap: 10 },
  section: { fontFamily: T.fontMedium, color: T.accent, fontSize: 13, textTransform: 'uppercase', marginTop: 12 },
  muted: { fontFamily: T.font, color: T.muted, fontSize: 13 },
  error: { fontFamily: T.font, color: T.danger, fontSize: 14 },
  card: { backgroundColor: T.panel, borderRadius: 8, padding: 12, gap: 8, borderWidth: 1, borderColor: T.line },
  cardOn: { borderColor: T.accent },
  cardTitle: { fontFamily: T.fontMedium, color: T.text, fontSize: 15 },
  turn: { fontFamily: T.fontMedium, color: T.text, fontSize: 14 },
  turnMine: { color: T.accent },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: T.raised, maxWidth: 260 },
  chipOn: { backgroundColor: T.accent },
  chipText: { fontFamily: T.font, color: T.text, fontSize: 13 },
  chipTextOn: { fontFamily: T.fontMedium, color: T.onAccent },
  primary: { minHeight: 48, borderRadius: 8, backgroundColor: T.accent, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  primaryText: { fontFamily: T.fontMedium, color: T.onAccent, fontSize: 16 },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.7 },
}));
