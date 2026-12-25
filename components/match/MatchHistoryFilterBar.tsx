/**
 * MatchHistoryFilterBar — the filters of History (SCR-005).
 *
 * One row of chips: All, I won, This month and one per pod. "More" opens the rest: result, how it
 * was won, typed dates, and searchable player / deck / commander pickers fed by the current scope.
 *
 * HIST-002 (EPIC-04)
 */
import { useGoldHalo } from '@/components/ui/GoldFinish';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { useTranslation } from 'react-i18next';

import { EntitySelector, type EntityOption } from '@/components/stats/EntitySelector';
import type { HistoryFilters } from '@/hooks/useMatchHistory';
import type { MatchupOptions } from '@/hooks/useMatchupOptions';
import { spacing } from '@/styles/tokens';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';
import { useTheme } from '@/contexts/ThemeContext';
import { localDayBound, monthStart } from '@/services/matchHistory';

/** Chips are 38 high; the row leaves room for the rest of a 44-point target. */
const CHIP_SLOP = { top: 4, bottom: 4 };

// ─── Chip ─────────────────────────────────────────────────────────────────────

function Chip({
  label, active, onPress, role = 'radio',
}: { label: string; active: boolean; onPress: () => void; role?: 'radio' | 'togglebutton' }) {
  const styles = useThemedStyles(createStyles);
  const halo = useGoldHalo('faint', true); // Labs Gold shine, Feathered: a faint glow when chosen

  return (
    <Pressable
      onPress={onPress}
      hitSlop={CHIP_SLOP}
      style={[styles.chip, active && styles.chipActive, active && halo]}
      accessibilityRole={role}
      accessibilityState={role === 'radio' ? { checked: active } : { selected: active }}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

// ─── Section label ────────────────────────────────────────────────────────────

function SectionLabel({ label }: { label: string }) {
  const styles = useThemedStyles(createStyles);

  return <Text style={styles.sectionLabel}>{label}</Text>;
}

// ─── Entity filter (player / deck / commander) ────────────────────────────────

/**
 * One row showing the current pick (or "Any"); tapping it opens a searchable
 * list in place. Picking closes the list; the ✕ clears the filter.
 */
function EntityFilter({
  label, anyLabel, searchPlaceholder, options, value, onChange,
}: {
  label: string;
  anyLabel: string;
  searchPlaceholder: string;
  options: EntityOption[];
  value: string | undefined;
  onChange: (id: string | undefined) => void;
}) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.id === value);

  return (
    <View>
      <SectionLabel label={label} />
      <View style={styles.entityRow}>
        <Pressable
          onPress={() => setOpen((v) => !v)}
          style={[styles.chip, styles.entityChip, !!selected && styles.chipActive]}
          hitSlop={CHIP_SLOP}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${selected?.label ?? anyLabel}`}
          accessibilityState={{ expanded: open }}
        >
          <Text style={[styles.chipText, !!selected && styles.chipTextActive]} numberOfLines={1}>
            {selected?.label ?? anyLabel} {open ? '▴' : '▾'}
          </Text>
        </Pressable>
        {selected && (
          <Pressable
            onPress={() => onChange(undefined)}
            style={styles.clearBtn}
            accessibilityRole="button"
            accessibilityLabel={t('nights.clearOne', { filter: label })}
          >
            <Text style={styles.clearText}>✕</Text>
          </Pressable>
        )}
      </View>
      {open && (
        <EntitySelector
          entities={options}
          selected={value ?? null}
          onSelect={(id) => {
            onChange(id);
            setOpen(false);
          }}
          placeholder={anyLabel}
          searchPlaceholder={searchPlaceholder}
        />
      )}
    </View>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

interface MatchHistoryFilterBarProps {
  filters: HistoryFilters;
  onChange: (f: HistoryFilters) => void;
  /** Players, decks and commanders selectable in the current scope. */
  options?: MatchupOptions;
  /** The user's own player, for "I won". Without one that chip is not offered. */
  myPlayerId?: string;
  pods: { id: string; name: string }[];
  /** null = my matches; a pod's id = every match of that pod. */
  podId: string | null;
  onPod: (id: string | null) => void;
}

export function MatchHistoryFilterBar({ filters, onChange, options, myPlayerId, pods, podId, onPod }: MatchHistoryFilterBarProps) {
  const { theme } = useTheme();

  const styles = useThemedStyles(createStyles);

  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  const RESULT_OPTIONS: Array<{ label: string; value: HistoryFilters['result'] }> = [
    { label: t('history.all'),       value: undefined },
    { label: t('history.win'),       value: 'win' },
    { label: t('history.lose'),      value: 'lose' },
    { label: t('history.draw'),      value: 'draw' },
    { label: t('history.abandoned'), value: 'abandoned' },
  ];

  const WIN_CONDITION_OPTIONS: Array<{ label: string; value: string }> = [
    { label: t('history.any'),                             value: '' },
    { label: t('match.winCondition.combat_short'),         value: 'combat_damage' },
    { label: t('match.winCondition.commander_damage_short'), value: 'commander_damage' },
    { label: t('match.winCondition.infect_short'),         value: 'infect' },
    { label: t('match.winCondition.combo_short'),          value: 'combo' },
    { label: t('match.winCondition.mill_short'),           value: 'mill' },
    { label: t('match.winCondition.concede_short'),        value: 'scoop' },
    { label: t('match.winCondition.other_short'),          value: 'other' },
  ];

  const activeCount = Object.values(filters).filter(Boolean).length;
  const iWon = !!myPlayerId && filters.result === 'win' && filters.player_id === myPlayerId;
  const month = monthStart();
  const thisMonth = filters.date_from === month && !filters.date_to;
  // What "More" holds beyond the chips.
  const moreCount = activeCount - (iWon ? 2 : 0) - (thisMonth ? 1 : 0);
  // "Win" and "Lose" are somebody's: yours, unless another player is picked.
  const pickResult = (result: HistoryFilters['result']) =>
    onChange({
      ...filters,
      result,
      player_id: (result === 'win' || result === 'lose') && !filters.player_id ? myPlayerId : filters.player_id,
    });
  const badDate = (value: string | undefined) => value?.length === 10 && !localDayBound(value, 'start');

  const byLabel = (a: EntityOption, b: EntityOption) => a.label.localeCompare(b.label);
  const playerOptions = useMemo(
    () => (options?.players ?? []).map((p) => ({ id: p.id, label: p.name })).sort(byLabel),
    [options],
  );
  const commanderOptions = useMemo(
    () => (options?.commanders ?? []).map((c) => ({ id: c.id, label: c.name })).sort(byLabel),
    [options],
  );
  // Commander first, deck name after — how decks are listed in match setup.
  const deckOptions = useMemo(() => {
    const commanderName = new Map((options?.commanders ?? []).map((c) => [c.id, c.name]));
    return (options?.decks ?? [])
      .map((d) => {
        const cmd = commanderName.get(d.commanderId);
        return { id: d.id, label: cmd && cmd !== d.name ? `${cmd} — ${d.name}` : d.name };
      })
      .sort(byLabel);
  }, [options]);

  return (
    <View style={styles.root}>
      <View style={styles.bar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.barScroll}
          contentContainerStyle={styles.barContent}
          keyboardShouldPersistTaps="handled"
        >
          <Chip
            role="togglebutton"
            label={t('history.all')}
            active={activeCount === 0 && podId === null}
            onPress={() => {
              onChange({});
              onPod(null);
            }}
          />
          {myPlayerId && (
            <Chip
              role="togglebutton"
              label={t('nights.iWon')}
              active={iWon}
              onPress={() => onChange({ ...filters, result: iWon ? undefined : 'win', player_id: iWon ? undefined : myPlayerId })}
            />
          )}
          <Chip
            role="togglebutton"
            label={t('nights.thisMonth')}
            active={thisMonth}
            onPress={() => onChange({ ...filters, date_from: thisMonth ? undefined : month, date_to: undefined })}
          />
          {pods.map((pod) => (
            <Chip
              key={pod.id}
              role="togglebutton"
              label={pod.name}
              active={podId === pod.id}
              onPress={() => onPod(podId === pod.id ? null : pod.id)}
            />
          ))}
        </ScrollView>
        <Pressable
          onPress={() => setExpanded((v) => !v)}
          style={styles.more}
          accessibilityRole="button"
          accessibilityLabel={moreCount > 0 ? t('nights.moreFiltersOn', { count: moreCount }) : t('nights.moreFilters')}
          accessibilityState={{ expanded }}
        >
          <Text style={[styles.moreText, (expanded || moreCount > 0) && styles.chipTextActive]}>
            {t('nights.more')}
            {moreCount > 0 ? ` (${moreCount})` : ''} {expanded ? '▴' : '▾'}
          </Text>
        </Pressable>
      </View>

      {/* Expanded panel */}
      {expanded && (
        // Scrollable so the pickers stay reachable on a short screen.
        <ScrollView
          style={styles.panelScroll}
          contentContainerStyle={styles.panel}
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled
        >
          {activeCount > 0 && (
            <Pressable onPress={() => onChange({})} style={styles.clearAll} accessibilityRole="button">
              <Text style={styles.clearText}>{t('history.clearFilters')}</Text>
            </Pressable>
          )}

          {/* Result filter */}
          <SectionLabel label={t('history.result')} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow} contentContainerStyle={styles.chipRowContent}>
            {RESULT_OPTIONS.map((opt) => (
              <Chip
                key={String(opt.value ?? 'all')}
                label={opt.label}
                active={filters.result === opt.value}
                onPress={() => pickResult(opt.value)}
              />
            ))}
          </ScrollView>

          {/* Win condition filter — only relevant when result is not abandoned */}
          {filters.result !== 'abandoned' && filters.result !== 'lose' && (
            <>
              <SectionLabel label={t('history.winCondition')} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow} contentContainerStyle={styles.chipRowContent}>
                {WIN_CONDITION_OPTIONS.map((opt) => (
                  <Chip
                    key={opt.value || 'any'}
                    label={opt.label}
                    active={(filters.win_condition ?? '') === opt.value}
                    onPress={() => onChange({ ...filters, win_condition: opt.value || undefined })}
                  />
                ))}
              </ScrollView>
            </>
          )}

          {/* Date range */}
          <SectionLabel label={t('history.dateRange')} />
          <View style={styles.dateRow}>
            <TextInput
              style={[styles.dateInput, badDate(filters.date_from) && styles.dateBad]}
              accessibilityLabel={t('history.dateFrom')}
              placeholder={t('history.dateFrom')}
              placeholderTextColor={theme.colors.text.muted}
              value={filters.date_from ?? ''}
              onChangeText={(v) => onChange({ ...filters, date_from: v || undefined })}
              keyboardType="numbers-and-punctuation"
              maxLength={10}
            />
            <Text style={styles.dateSep}>→</Text>
            <TextInput
              style={[styles.dateInput, badDate(filters.date_to) && styles.dateBad]}
              accessibilityLabel={t('history.dateTo')}
              placeholder={t('history.dateTo')}
              placeholderTextColor={theme.colors.text.muted}
              value={filters.date_to ?? ''}
              onChangeText={(v) => onChange({ ...filters, date_to: v || undefined })}
              keyboardType="numbers-and-punctuation"
              maxLength={10}
            />
          </View>

          {/* Player / Deck / Commander */}
          <EntityFilter
            label={t('history.filterPlayer')}
            anyLabel={t('history.any')}
            searchPlaceholder={t('history.search')}
            options={playerOptions}
            value={filters.player_id}
            onChange={(id) => onChange({ ...filters, player_id: id })}
          />
          <EntityFilter
            label={t('history.filterDeck')}
            anyLabel={t('history.any')}
            searchPlaceholder={t('history.search')}
            options={deckOptions}
            value={filters.deck_id}
            onChange={(id) => onChange({ ...filters, deck_id: id })}
          />
          <EntityFilter
            label={t('history.filterCommander')}
            anyLabel={t('history.any')}
            searchPlaceholder={t('history.search')}
            options={commanderOptions}
            value={filters.commander_id}
            onChange={(id) => onChange({ ...filters, commander_id: id })}
          />
        </ScrollView>
      )}
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const createStyles = (t: AppTheme) => ({
  root: {
    borderBottomWidth: 1,
    borderBottomColor: t.colors.border.subtle,
  },

  bar: { flexDirection: 'row' as const, alignItems: 'center' as const },
  barScroll: { flex: 1 },
  barContent: { paddingLeft: spacing[4], paddingVertical: spacing[2] },
  more: {
    minHeight: 44,
    justifyContent: 'center' as const,
    paddingHorizontal: spacing[3],
    borderLeftWidth: 1,
    borderLeftColor: t.colors.border.subtle,
  },
  moreText: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.medium,
  },
  clearBtn: { width: 44, height: 44, alignItems: 'center' as const, justifyContent: 'center' as const },
  clearAll: { minHeight: 44, justifyContent: 'center' as const, alignSelf: 'flex-end' as const },
  clearText: {
    color: t.colors.status.error,
    fontSize: t.typography.size['body-sm'],
  },

  panelScroll: { maxHeight: 420 },
  panel: {
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[4],
    gap: spacing[2],
  },

  sectionLabel: {
    color: t.colors.text.muted,
    fontSize: t.typography.size.caption,
    fontWeight: t.typography.weight.semibold,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginTop: spacing[2],
  },

  chipRow: {
    flexDirection: 'row',
  },
  chipRowContent: { paddingVertical: 4 },
  chip: {
    minHeight: 38,
    maxWidth: 200,
    justifyContent: 'center' as const,
    paddingHorizontal: spacing[3],
    borderRadius: t.radius.round,
    borderWidth: 1,
    borderColor: t.colors.border.default,
    marginRight: spacing[2],
  },
  chipActive: {
    backgroundColor: t.colors.accent.primary + '33',
    borderColor: t.colors.accent.primary,
  },
  chipText: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
  },
  chipTextActive: {
    color: t.colors.accent.primary,
    fontWeight: t.typography.weight.semibold,
  },

  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
  },
  dateBad: { borderColor: t.colors.status.error },
  dateInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    backgroundColor: t.colors.background.elevated,
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.border.default,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-sm'],
  },
  dateSep: {
    color: t.colors.text.muted,
    fontSize: t.typography.size['body-sm'],
  },

  entityRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[3],
    marginBottom: spacing[2],
  },
  entityChip: { flexShrink: 1, maxWidth: '85%' as const },
})
