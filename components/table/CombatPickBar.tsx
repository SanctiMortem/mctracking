/**
 * Attackers and blockers picked on the table: the line above the buttons that says what to tap, whom to attack
 * (several opponents: tap a name, then the creatures that go there), why a creature must, why a declaration was refused,
 * and how many of a pile. The two buttons themselves are PickButtons, in the bar.
 */
import { memo } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import type { TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import { twinsAmong } from '@/game/tokenGroups';

import { useThemedStyles } from '@/hooks/useThemedStyles';

import { plainWords } from './askWords';
import { whyWords } from './refusalWords';
import { BoardCard } from './BoardCard';
import { cardName } from './combatMarks';
import { ManaText } from './ManaText';
import type { PtView } from './pt';
import { TurnButton } from './RulesPanel';
import { tableStyles } from './Sheet';
import type { CombatPick } from './useCombatPick';
import { tw } from './words';

export const CombatPickBar = memo(function CombatPickBar({ pick, state, ptFor, onRead }: { pick: CombatPick; state: TableState; ptFor?: (iid: string) => PtView | null; /** Read an attacker large. */ onRead?: (iid: string) => void }) {
  const styles = useThemedStyles(createStyles);
  const { ask, pairs, pile } = pick;
  if (!ask || !pick.active) return null;
  const several = ask.kind === 'attack' && ask.targets.length > 1;
  const reasons = Object.entries(ask.forced).map(([, why]) => whyWords(plainWords(why)));
  const hint = ask.kind === 'block' ? tw(pick.blocker ? 'pick.hintAttacker' : Math.max(...ask.among.map((id) => ask.options[id].length)) > 1 ? 'pick.hintBlock' : 'pick.hintBlockOne') : several ? tw('pick.hintSeveral') : tw('pick.hintAttack');
  // Blocks: who attacks you, as small cards here by the thumb; your own creatures keep the whole table.
  const combat = (state.rules as { overlay?: { combat?: { attackers: { iid: string; defender: number }[] } | null } } | undefined)?.overlay?.combat;
  const attackers = ask.kind === 'block' ? [...twinsAmong(state, (combat?.attackers ?? []).filter((a) => a.defender === 0 && state.cards[a.iid]).map((a) => a.iid)).values()] : [];
  return (
    <View style={styles.bar} testID="combat-pick" accessibilityLiveRegion="polite">
      <View style={styles.row}>
        <View style={styles.words}>
          <Text style={styles.title} numberOfLines={1}>{ask.kind === 'attack' ? tw('ask.attack') : tw('ask.block')}</Text>
          <ManaText style={styles.hint} numberOfLines={2}>{hint}</ManaText>
        </View>
        <Pressable onPress={pick.openList} accessibilityRole="button" accessibilityLabel={tw('pick.listA11y')} testID="pick-list" style={({ pressed }) => [styles.list, pressed && styles.pressed]}>
          <Text style={styles.listText}>{tw('pick.list')}</Text>
        </Pressable>
      </View>
      {ask.problem ? <Text style={styles.problem} numberOfLines={4} accessibilityRole="alert">{tw('pick.refused', { why: ask.problem })}</Text> : null}
      {!ask.problem && reasons.length ? <Text style={styles.why} numberOfLines={3} testID="pick-forced">{[...reasons.slice(0, 2), ...(reasons.length > 2 ? [tw('pick.more', { n: reasons.length - 2 })] : [])].map((r) => `⚔ ${r}`).join('\n')}</Text> : null}
      {pick.why ? <Text style={styles.problem} numberOfLines={3} accessibilityRole="alert" testID="pick-why">{pick.why}</Text> : null}
      {!several && ask.targets[0]?.tax ? <ManaText style={styles.why} numberOfLines={2} testID="pick-tax">{ask.targets[0].tax}</ManaText> : null}
      {several ? (
        <View style={styles.chips}>
          {ask.targets.map((t) => {
            const n = [...pairs.values()].filter((k) => k === t.key).length;
            const on = pick.to === t.key;
            return (
              <Pressable key={t.key} onPress={() => pick.target(t.key)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${tw('pick.targetA11y', { name: t.name, n })}${t.tax ? `. ${t.tax}` : ''}`} testID={`pick-target-${t.key}`} style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}>
                <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>{n ? `${t.name} · ${n}` : t.name}</Text>
                {t.tax ? <ManaText style={[styles.tax, on && styles.chipTextOn]} numberOfLines={2}>{t.tax}</ManaText> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {attackers.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.attackers}>
          {attackers.map((g) => {
            const id = g.find((x) => ask.targets.some((t) => t.key === x)) ?? g[0];
            const can = pick.blocker ? g.some((x) => ask.options[pick.blocker!].includes(x)) : g.some((x) => ask.targets.some((t) => t.key === x));
            const n = [...pairs.values()].filter((x) => g.includes(x)).length;
            const name = cardName(state, id);
            return (
              <Pressable key={g[0]} onPress={() => { if (!pick.tap(id)) onRead?.(id); }} onLongPress={() => onRead?.(id)} accessibilityRole="button" accessibilityLabel={tw('pick.attackerA11y', { name, n })} testID={`pick-attacker-${g[0]}`} style={({ pressed }) => [styles.attacker, pressed && styles.pressed, !can && styles.off]}>
                <BoardCard def={shownDef(state, state.cards[id])} card={state.cards[id]} width={ATTACKER_W} pt={ptFor?.(id)} selected={!!pick.blocker && can} />
                <Text style={[styles.under, n > 0 && styles.underOn]} numberOfLines={1}>{n ? tw('pick.blockedBy', { n }) : g.length > 1 ? `×${g.length}` : name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      {pile ? (
        <View style={styles.pile} testID="pick-pile">
          <Pressable onPress={() => pick.setPileCount(pile.n - 1)} disabled={pile.n <= 0} accessibilityRole="button" accessibilityLabel={tw('number.minus')} style={[styles.step, pile.n <= 0 && styles.off]}><Text style={styles.stepText}>−</Text></Pressable>
          <Text style={styles.count}>{tw('pick.ofPile', { n: pile.n, of: pile.of })}</Text>
          <Pressable onPress={() => pick.setPileCount(pile.n + 1)} disabled={pile.n >= pile.of} accessibilityRole="button" accessibilityLabel={tw('number.plus')} style={[styles.step, pile.n >= pile.of && styles.off]}><Text style={styles.stepText}>+</Text></Pressable>
        </View>
      ) : null}
    </View>
  );
});

/** In the bar while picking: "Don't attack" and the big button that counts. */
export function PickButtons({ pick, compact, stacked }: { pick: CombatPick; compact?: boolean; stacked?: boolean }) {
  const styles = useThemedStyles(createStyles);
  const n = pick.pairs.size;
  const attack = pick.ask?.kind === 'attack';
  return (
    <View style={[styles.buttons, stacked && styles.buttonsStacked]} testID="pick-buttons">
      <TurnButton compact={compact} label={tw(attack ? 'ask.noAttack' : 'ask.noBlock')} onPress={pick.none} disabled={pick.sent} />
      <TurnButton big compact={compact} primary={n > 0} label={n ? tw(attack ? 'ask.attackWith' : 'ask.blockWith', { n }) : tw(attack ? 'pick.tapAttack' : 'pick.tapBlock')} onPress={pick.confirm} disabled={!n || pick.sent} />
    </View>
  );
}

const ATTACKER_W = 54;

const createStyles = tableStyles((T) => ({
  attackers: { gap: 8 },
  attacker: { width: ATTACKER_W + 6, alignItems: 'center' as const },
  under: { fontFamily: T.font, color: T.muted, fontSize: 11, marginTop: 2 },
  underOn: { fontFamily: T.fontMedium, color: T.accent },
  bar: { paddingHorizontal: 10, paddingVertical: 8, gap: 6, backgroundColor: T.panel, borderTopWidth: 1, borderTopColor: T.accent },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8 },
  words: { flex: 1, minWidth: 0 },
  title: { fontFamily: T.fontMedium, color: T.accent, fontSize: 14 },
  hint: { fontFamily: T.font, color: T.text, fontSize: 12 },
  why: { fontFamily: T.font, color: T.muted, fontSize: 12 },
  problem: { fontFamily: T.fontMedium, color: T.danger, fontSize: 12 },
  list: { minWidth: 44, minHeight: 44, paddingHorizontal: 12, alignItems: 'center' as const, justifyContent: 'center' as const, borderRadius: 8, borderWidth: 1, borderColor: T.line },
  listText: { fontFamily: T.fontMedium, color: T.text, fontSize: 13 },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 6 },
  chip: { minHeight: 44, justifyContent: 'center' as const, paddingHorizontal: 14, borderRadius: 22, backgroundColor: T.raised, borderWidth: 1, borderColor: T.line, maxWidth: '100%' as const },
  chipOn: { backgroundColor: T.accent, borderColor: T.accent },
  chipText: { fontFamily: T.fontMedium, color: T.text, fontSize: 13 },
  chipTextOn: { color: T.onAccent },
  tax: { fontFamily: T.font, color: T.muted, fontSize: 11 },
  pile: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 12 },
  step: { width: 44, height: 44, borderRadius: 8, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: T.raised },
  stepText: { fontFamily: T.fontMedium, color: T.text, fontSize: 20 },
  count: { fontFamily: T.fontMedium, color: T.text, fontSize: 14, minWidth: 80, textAlign: 'center' as const },
  buttons: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, flexShrink: 1 },
  buttonsStacked: { flexDirection: 'column' as const, alignItems: 'stretch' as const },
  pressed: { opacity: 0.6 },
  off: { opacity: 0.35 },
}));
