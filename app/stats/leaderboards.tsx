/**
 * /stats/leaderboards — one ranking at a time, picked from a dropdown:
 * fastest win, earliest kill, most kills, biggest hit, commander damage, …
 *
 * Reached from the "Leaderboards" button on the Stats tab. Honours the
 * `group_id` query param (the dashboard's scope) like the other ALL screens.
 * Data: GET /api/stats/leaderboards (services/stats2/leaderboards.ts says how
 * each number is credited).
 */
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';

import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { StatsAllScreenHeader } from '@/components/stats/StatsAllScreenHeader';
import { StatsScopePicker } from '@/components/stats/StatsScopePicker';
import { imageSource } from '@/components/ui/imageSource';
import { ManaIdentityRow } from '@/components/ui/ManaSymbol';
import { useTheme } from '@/contexts/ThemeContext';
import { useGroups } from '@/hooks/useGroups';
import { useStatsV2 } from '@/hooks/useStatsV2';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { BoardDef, BoardId } from '@/services/stats2/leaderboards';
import type { LeaderboardsPayload } from '@/services/stats2/leaderboardsApi';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

type Kind = 'decks' | 'players';

/** Dropdown sections, in order. Every BoardId appears once. */
const GROUPS: { key: string; boards: BoardId[] }[] = [
  { key: 'winning', boards: ['most_wins', 'win_rate', 'fastest_win', 'most_played'] },
  { key: 'killing', boards: ['most_kills', 'estimated_kills', 'kills_per_game', 'earliest_kill', 'first_to_die'] },
  {
    key: 'damage',
    boards: ['biggest_hit', 'damage_per_game', 'biggest_commander_hit', 'commander_damage', 'poison_given', 'life_gained'],
  },
  { key: 'turns', boards: ['longest_turns', 'quickest_turns'] },
];

/** What a row's `sample` counts, per board. */
const SAMPLE: Partial<Record<BoardId, 'wins' | 'killGames' | 'turns'>> = {
  fastest_win: 'wins',
  earliest_kill: 'killGames',
  longest_turns: 'turns',
  quickest_turns: 'turns',
};

/** Boards whose numbers are credited by whose turn it was (shown under the list). */
const CREDIT_NOTE: Partial<Record<BoardId, 'kills' | 'damage'>> = {
  estimated_kills: 'kills',
  kills_per_game: 'kills',
  earliest_kill: 'kills',
  biggest_hit: 'damage',
  damage_per_game: 'damage',
  poison_given: 'damage',
};

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export default function LeaderboardsScreen() {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ group_id?: string }>();

  const initialGroupId = typeof params.group_id === 'string' && params.group_id.length > 0 ? params.group_id : null;
  const [scopeGroupId, setScopeGroupId] = useState<string | null>(initialGroupId);
  const [scopeBootstrapped, setScopeBootstrapped] = useState(initialGroupId !== null);
  const { groups } = useGroups();
  useEffect(() => {
    if (scopeBootstrapped) return;
    if (groups.length === 1) {
      setScopeGroupId(groups[0].group.id);
      setScopeBootstrapped(true);
    }
  }, [groups, scopeBootstrapped]);
  const scopeOptions = [
    { id: null as string | null, label: t('stats.scopePersonal') },
    ...groups.map((g) => ({ id: g.group.id, label: g.group.name })),
  ];

  const [kind, setKind] = useState<Kind>('decks');
  const [boardId, setBoardId] = useState<BoardId>('most_kills');
  const [picking, setPicking] = useState(false);

  const path = `/api/stats/leaderboards${scopeGroupId ? `?group_id=${encodeURIComponent(scopeGroupId)}` : ''}`;
  const { data, loading, failed } = useStatsV2<LeaderboardsPayload>(path);

  const def: BoardDef | undefined = data?.boards.find((b) => b.id === boardId);
  const rows = useMemo(() => (data ? data[kind][boardId] ?? [] : []), [data, kind, boardId]);

  const formatValue = (value: number) => {
    switch (def?.unit) {
      case 'pct':
        return `${value}%`;
      case 'turn':
        return t('leaderboards.unitTurn', { value });
      case 'seconds':
        return mmss(value);
      case 'per_game':
        return t('leaderboards.unitPerGame', { value });
      default:
        return String(value);
    }
  };
  const sampleText = (n: number) => t(`leaderboards.sample.${SAMPLE[boardId] ?? 'games'}`, { count: n });

  const note = CREDIT_NOTE[boardId];
  const footer =
    data && note ? (
      <Text style={styles.note}>
        {note === 'kills'
          ? t('leaderboards.noteKills', { marked: data.coverage.kills_marked, total: data.coverage.kills })
          : t('leaderboards.noteDamage')}
      </Text>
    ) : null;

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <StatsAllScreenHeader
        eyebrow={t('leaderboards.eyebrow')}
        title={t('leaderboards.title')}
        subtitle={t('leaderboards.subtitle')}
      />
      <StatsScopePicker options={scopeOptions} value={scopeGroupId} onChange={setScopeGroupId} />

      <View style={styles.controls}>
        <Pressable
          style={styles.dropdown}
          onPress={() => setPicking(true)}
          accessibilityRole="button"
          accessibilityLabel={t('leaderboards.pick')}
          testID="leaderboards-dropdown"
        >
          <View style={styles.dropdownBody}>
            <Text style={styles.dropdownTitle} numberOfLines={1}>
              {t(`leaderboards.boards.${boardId}.title`)}
            </Text>
            <Text style={styles.dropdownHint} numberOfLines={2}>
              {t(`leaderboards.boards.${boardId}.hint`)}
            </Text>
          </View>
          <Feather name="chevron-down" size={22} color={theme.colors.accent.primary} />
        </Pressable>

        <View style={styles.segment}>
          {(['decks', 'players'] as const).map((k) => (
            <Pressable
              key={k}
              onPress={() => setKind(k)}
              style={[styles.segmentItem, kind === k && styles.segmentItemOn]}
              accessibilityRole="radio"
              accessibilityState={{ selected: kind === k }}
            >
              <Text style={[styles.segmentText, kind === k && styles.segmentTextOn]}>{t(`leaderboards.${k}`)}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.colors.accent.primary} />
        </View>
      ) : failed || !data ? (
        <View style={styles.center}>
          <Text style={styles.error}>{t('leaderboards.failed')}</Text>
        </View>
      ) : rows.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.empty}>{boardId === 'most_kills'
              ? t('leaderboards.emptyMarked')
              : t('leaderboards.empty', { count: def?.minSample ?? 1 })}</Text>
          {footer}
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => r.id}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListFooterComponent={footer}
          renderItem={({ item, index }) => {
            const deck = kind === 'decks' ? data.entities.decks[item.id] : undefined;
            const name = deck?.name ?? data.entities.players[item.id]?.name ?? '—';
            const top = index < 3;
            return (
              <Pressable
                style={styles.row}
                onPress={() => router.push(kind === 'decks' ? `/decks/${item.id}` : `/players/${item.id}`)}
                accessibilityRole="button"
                accessibilityLabel={`${index + 1}. ${name}: ${formatValue(item.value)}`}
              >
                <View style={[styles.rank, top && styles.rankTop]}>
                  <Text style={[styles.rankText, top && styles.rankTextTop]}>{index + 1}</Text>
                </View>
                {kind === 'decks' ? (
                  deck?.art ? (
                    <Image source={imageSource(deck.art)} style={styles.art} />
                  ) : (
                    <View style={[styles.art, styles.artEmpty]} />
                  )
                ) : null}
                <View style={styles.rowBody}>
                  <Text style={styles.name} numberOfLines={1}>
                    {name}
                  </Text>
                  <View style={styles.subRow}>
                    {deck ? <ManaIdentityRow colors={deck.colors} size="sm" gap={2} /> : null}
                    <Text style={styles.sub} numberOfLines={1}>
                      {[
                        deck?.owner,
                        item.marked !== undefined ? t('leaderboards.markedCount', { count: item.marked }) : null,
                        sampleText(item.sample),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.value, top && styles.valueTop]}>{formatValue(item.value)}</Text>
              </Pressable>
            );
          }}
        />
      )}

      <Modal visible={picking} transparent animationType="slide" onRequestClose={() => setPicking(false)}>
        <Pressable style={styles.backdrop} onPress={() => setPicking(false)} accessibilityLabel={t('common.cancel')} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing[3] }]}>
          <Text style={styles.sheetTitle}>{t('leaderboards.pick')}</Text>
          <ScrollView>
            {GROUPS.map((g) => (
              <View key={g.key} style={styles.sheetGroup}>
                <Text style={styles.sheetGroupTitle}>{t(`leaderboards.groups.${g.key}`)}</Text>
                {g.boards.map((id) => {
                  const on = id === boardId;
                  return (
                    <Pressable
                      key={id}
                      style={[styles.option, on && styles.optionOn]}
                      onPress={() => {
                        setBoardId(id);
                        setPicking(false);
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      testID={`leaderboards-option-${id}`}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.optionTitle, on && styles.optionTitleOn]}>
                          {t(`leaderboards.boards.${id}.title`)}
                        </Text>
                        <Text style={styles.optionHint}>{t(`leaderboards.boards.${id}.hint`)}</Text>
                      </View>
                      {on ? <Feather name="check" size={18} color={theme.colors.accent.primary} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const createStyles = (t: AppTheme) => ({
  screen: { flex: 1, backgroundColor: t.colors.background.primary },
  controls: { paddingHorizontal: spacing[4], gap: spacing[3], paddingBottom: spacing[3] },
  dropdown: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[3],
    backgroundColor: t.colors.background.surface,
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.accent.primary + '77',
    paddingVertical: spacing[3],
    paddingHorizontal: spacing[3] + 2,
  },
  dropdownBody: { flex: 1, minWidth: 0, gap: 2 },
  dropdownTitle: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['heading-md'],
    fontFamily: t.typography.fontFamily.displayItalic,
    fontStyle: 'italic' as const,
    fontWeight: t.typography.weight.semibold,
  },
  dropdownHint: { color: t.colors.text.muted, fontSize: t.typography.size['body-sm'], fontFamily: t.typography.fontFamily.body },
  segment: {
    flexDirection: 'row' as const,
    borderRadius: t.radius.round,
    borderWidth: 1,
    borderColor: t.colors.border.default,
    backgroundColor: t.colors.background.surface,
    padding: 3,
  },
  segmentItem: { flex: 1, alignItems: 'center' as const, paddingVertical: 7, borderRadius: t.radius.round },
  segmentItemOn: { backgroundColor: t.colors.accent.primary + '22' },
  segmentText: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
    fontFamily: t.typography.fontFamily.bodyMedium,
    fontWeight: t.typography.weight.semibold,
  },
  segmentTextOn: { color: t.colors.accent.primary },
  center: { flex: 1, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: spacing[6] },
  empty: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
    fontFamily: t.typography.fontFamily.bodyItalic,
    fontStyle: 'italic' as const,
    textAlign: 'center' as const,
  },
  error: { color: t.colors.status.error, fontSize: t.typography.size['body-sm'], fontFamily: t.typography.fontFamily.body, textAlign: 'center' as const },
  list: { paddingHorizontal: spacing[4], paddingBottom: spacing[8] },
  separator: { height: 1, backgroundColor: t.colors.border.subtle, opacity: 0.6 },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing[3], paddingVertical: spacing[3] },
  rank: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderWidth: 1,
    borderColor: t.colors.border.default,
  },
  rankTop: { borderColor: t.colors.accent.primary, backgroundColor: t.colors.accent.primary + '22' },
  rankText: { color: t.colors.text.secondary, fontSize: t.typography.size['body-sm'], fontFamily: t.typography.fontFamily.bodyMedium, fontWeight: t.typography.weight.semibold },
  rankTextTop: { color: t.colors.accent.primary },
  art: { width: 44, height: 44, borderRadius: t.radius.sm, backgroundColor: t.colors.background.elevated },
  artEmpty: { borderWidth: 1, borderColor: t.colors.border.subtle },
  rowBody: { flex: 1, minWidth: 0, gap: 3 },
  name: { color: t.colors.text.primary, fontSize: t.typography.size['body-lg'], fontFamily: t.typography.fontFamily.bodyMedium, fontWeight: t.typography.weight.semibold },
  subRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing[2] },
  sub: { flexShrink: 1, color: t.colors.text.muted, fontSize: t.typography.size.caption, fontFamily: t.typography.fontFamily.body },
  value: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['heading-md'],
    fontFamily: t.typography.fontFamily.displayItalic,
    fontStyle: 'italic' as const,
    fontWeight: t.typography.weight.semibold,
  },
  valueTop: { color: t.colors.accent.primary },
  note: {
    color: t.colors.text.muted,
    fontSize: t.typography.size.caption,
    fontFamily: t.typography.fontFamily.bodyItalic,
    fontStyle: 'italic' as const,
    paddingTop: spacing[4],
    textAlign: 'center' as const,
  },
  backdrop: { flex: 1, backgroundColor: '#0009' },
  sheet: {
    maxHeight: '80%' as const,
    backgroundColor: t.colors.background.secondary,
    borderTopLeftRadius: t.radius.lg,
    borderTopRightRadius: t.radius.lg,
    paddingTop: spacing[4],
    paddingHorizontal: spacing[4],
  },
  sheetTitle: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['heading-md'],
    fontFamily: t.typography.fontFamily.displayItalic,
    fontStyle: 'italic' as const,
    marginBottom: spacing[2],
  },
  sheetGroup: { paddingTop: spacing[3], gap: 2 },
  sheetGroupTitle: {
    color: t.colors.accent.primary,
    fontSize: t.typography.size.label,
    fontFamily: t.typography.fontFamily.bodyMedium,
    letterSpacing: 1.5,
    textTransform: 'uppercase' as const,
    marginBottom: spacing[1],
  },
  option: { flexDirection: 'row' as const, alignItems: 'center' as const, paddingVertical: spacing[2] + 2, paddingHorizontal: spacing[2], borderRadius: t.radius.sm },
  optionOn: { backgroundColor: t.colors.accent.primary + '18' },
  optionTitle: { color: t.colors.text.primary, fontSize: t.typography.size['body-md'], fontFamily: t.typography.fontFamily.bodyMedium, fontWeight: t.typography.weight.semibold },
  optionTitleOn: { color: t.colors.accent.primary },
  optionHint: { color: t.colors.text.muted, fontSize: t.typography.size.caption, fontFamily: t.typography.fontFamily.body },
});
