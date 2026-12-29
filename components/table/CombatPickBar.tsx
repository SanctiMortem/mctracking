/**
 * Attackers and blockers picked on the table: the line above the buttons that says what to tap, whom to attack
 * (several opponents: tap a name, then the creatures that go there), why a creature must, why a declaration was refused,
 * and how many of a pile. The two buttons themselves are PickButtons, in the bar.
 */
import { memo, type ReactNode, useEffect } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import type { TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import { twinsAmong } from '@/game/tokenGroups';

import { useThemedStyles } from '@/hooks/useThemedStyles';

import { plainWords } from './askWords';
import { whyWords } from './refusalWords';
import { BoardCard } from './BoardCard';
import { cardName } from './combatMarks';
import { Z } from './layers';
import { ManaText } from './ManaText';
import type { PtView } from './pt';
import { TurnButton } from './RulesPanel';
import { tableStyles } from './Sheet';
import { useBlowNow } from './blowClock';
import type { Blow } from './combatBlow';
import { blowWords } from './laneWords';
import type { CombatPick } from './useCombatPick';
import { tw } from './words';

export const CombatPickBar = memo(function CombatPickBar({ pick, state, ptFor, onRead }: { pick: CombatPick; state: TableState; ptFor?: (iid: string) => PtView | null; /** Read an attacker large. */ onRead?: (iid: string) => void; }) {
  const styles = useThemedStyles(createStyles);
  const { ask, pairs, pile, spread, count } = pick;
  if (!ask || !pick.active) return null;
  const several = ask.kind === 'attack' && ask.targets.length > 1;
  const reasons = Object.entries(ask.forced).map(([, why]) => whyWords(plainWords(why)));
  const hint = ask.kind === 'block' ? spread ? (spread.of > 1 ? tw('pick.hintPile', { n: spread.of }) : tw('pick.hintMany', { n: ask.room[spread.iid] })) : tw(pick.blocker ? 'pick.hintAttacker' : Math.max(...ask.among.map((id) => ask.options[id].length)) > 1 ? 'pick.hintBlock' : 'pick.hintBlockOne') : several ? tw('pick.hintSeveral') : tw('pick.hintAttack');
  // Blocks: who attacks you, as small cards here by the thumb; your own creatures keep the whole table.
  const combat = (state.rules as { overlay?: { combat?: { attackers: { iid: string; defender: number }[] } | null } } | undefined)?.overlay?.combat;
  const attackers = ask.kind === 'block' ? [...twinsAmong(state, (combat?.attackers ?? []).filter((a) => a.defender === 0 && state.cards[a.iid]).map((a) => a.iid), true).values()] : [];
  return (
    <View style={styles.bar} testID="combat-pick" accessibilityLiveRegion="polite">
      <View style={styles.row}>
        <View style={styles.words}>
          <Text style={styles.title} numberOfLines={1}>{ask.kind === 'attack' ? tw('ask.attack') : tw('ask.block')}</Text>
          <ManaText style={styles.hint} numberOfLines={2}>{hint}</ManaText>
          {spread && spread.of > 1 ? <Text style={styles.free} numberOfLines={1} testID="pick-free">{spread.free ? tw('pick.freeOf', { k: spread.free, n: spread.of }) : tw('pick.allBusy', { n: spread.of })}</Text> : null}
        </View>
        <Pressable onPress={pick.openList} accessibilityRole="button" accessibilityLabel={tw('pick.listA11y')} testID="pick-list" style={({ pressed }) => [styles.list, pressed && styles.pressed]}>
          <Text style={styles.listText}>{tw('pick.list')}</Text>
        </Pressable>
      </View>
      {count ? (
        <Text style={styles.count2} numberOfLines={2} testID="pick-count">
          <Text style={styles.big}>{tw(count.through ? 'pick.count' : 'pick.countNone', { coming: count.coming, through: count.through })}</Text>
          {count.through ? ` · ${tw('pick.countLife', { life: count.life })}${count.lethal ? ` · ${tw('sp.lethal')}` : ''}` : ''}
        </Text>
      ) : null}
      {count?.needs.length ? <Text style={styles.need} numberOfLines={2} accessibilityRole="alert" testID="pick-needs">{count.needs.join(' · ')}</Text> : null}
      {ask.problem && !count?.needs.length ? <Text style={styles.problem} numberOfLines={4} accessibilityRole="alert">{tw('pick.refused', { why: ask.problem })}</Text> : null}
      {!ask.problem && reasons.length ? <Text style={styles.why} numberOfLines={3} testID="pick-forced">{[...reasons.slice(0, 2), ...(reasons.length > 2 ? [tw('pick.more', { n: reasons.length - 2 })] : [])].map((r) => `⚔ ${r}`).join('\n')}</Text> : null}
      {pick.why ? <Text style={styles.problem} numberOfLines={3} accessibilityRole="alert" testID="pick-why">{pick.why}</Text> : null}
      {!several && ask.targets[0]?.tax ? <ManaText style={styles.why} numberOfLines={2} testID="pick-tax">{ask.targets[0].tax}</ManaText> : null}
      {several ? (
        <View style={styles.chips}>
          {ask.targets.map((t) => {
            const n = [...pairs.values()].filter((k) => k.includes(t.key)).length;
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
          {attackers.flatMap((g) => (spread ? cellsOf(g, spread.at) : [{ key: g[0], ids: g, one: false }])).map(({ key, ids: g, one }) => {
            const id = g.find((x) => ask.targets.some((t) => t.key === x)) ?? g[0];
            const legal = (x: string) => (spread ? spread.at.has(x) || spread.more.has(x) : pick.blocker ? ask.options[pick.blocker].includes(x) : ask.targets.some((t) => t.key === x));
            const can = g.some(legal);
            const n = [...pairs.values()].filter((at) => at.some((x) => g.includes(x))).length;
            const name = cardName(state, id);
            const here = spread?.at.get(id) ?? 0;
            // A pile is chosen: how many of it block this one, by its card. (The same width for all, so nothing moves under the thumb.)
            const steps = spread && spread.of > 1 && ask.targets.some((t) => t.key === id);
            return (
              <View key={key} style={[styles.attacker, steps && styles.attackerWide]}>
                <Pressable onPress={() => { if (one) pick.drop(id); else if (!pick.tap(id)) onRead?.(id); }} onLongPress={() => onRead?.(id)} accessibilityRole="button" accessibilityState={{ selected: here > 0 }} accessibilityLabel={tw('pick.attackerA11y', { name, n })} testID={one ? `pick-one-${id}` : `pick-attacker-${key}`} style={({ pressed }) => [styles.attackerCard, pressed && styles.pressed, !can && styles.off]}>
                  <BoardCard def={shownDef(state, state.cards[id])} card={state.cards[id]} width={ATTACKER_W} pt={ptFor?.(id)} selected={!!pick.blocker && can} />
                  <Text style={[styles.under, n > 0 && styles.underOn]} numberOfLines={1}>{n ? tw('pick.blockedBy', { n }) : g.length > 1 ? `×${g.length}` : name}</Text>
                </Pressable>
                {steps ? (
                  <View style={styles.steps} testID={`pick-steps-${id}`}>
                    <Pressable onPress={() => pick.bump(id, -1)} disabled={!here} accessibilityRole="button" accessibilityLabel={tw('pick.fewer', { name })} testID={`pick-minus-${id}`} style={[styles.step, !here && styles.off]}><Text style={styles.stepText}>−</Text></Pressable>
                    <Text style={styles.here} testID={`pick-count-${id}`}>{here}</Text>
                    <Pressable onPress={() => pick.bump(id, 1)} disabled={!spread.more.has(id)} accessibilityRole="button" accessibilityLabel={tw('pick.moreOf', { name })} testID={`pick-plus-${id}`} style={[styles.step, !spread.more.has(id) && styles.off]}><Text style={styles.stepText}>+</Text></Pressable>
                  </View>
                ) : null}
              </View>
            );
          })}
        </ScrollView>
      ) : null}
      {pile ? (
        <View style={styles.pile} testID="pick-pile">
          <Pressable onPress={() => pick.setPileCount(pile.n - 1)} disabled={pile.n <= 0} accessibilityRole="button" accessibilityLabel={tw('number.minus')} style={[styles.step, pile.n <= 0 && styles.off]}><Text style={styles.stepText}>−</Text></Pressable>
          <Text style={styles.count}>{tw('pick.ofPile', { n: pile.n, of: pile.of })}</Text>
          <Pressable onPress={() => pick.setPileCount(pile.n + 1)} disabled={pile.n >= pile.of} accessibilityRole="button" accessibilityLabel={tw('number.plus')} style={[styles.step, pile.n >= pile.of && styles.off]}><Text style={styles.stepText}>+</Text></Pressable>
          <Pressable onPress={() => pick.setPileCount(pile.of)} disabled={pile.n >= pile.of} accessibilityRole="button" testID="pick-pile-all" style={[styles.list, pile.n >= pile.of && styles.off]}><Text style={styles.listText}>{tw('stackSheet.all')}</Text></Pressable>
        </View>
      ) : null}
    </View>
  );
});

/**
 * With the combat lane open the picking is said in two lines over the table's foot (LaneStrip: nothing changes size for
 * it): what is chosen so far, and what it adds up to or what to do. A rule in the way takes the second line, in red.
 */
export const LanePickLines = memo(function LanePickLines({ pick, sums, reader }: { pick: CombatPick; /** What is sent at each, in the lane's order. */ sums: readonly { name: string; total: number }[]; /** A screen reader is on: the list stays at hand. */ reader?: boolean }) {
  const styles = useThemedStyles(createStyles);
  const { ask, pairs, count, spread } = pick;
  if (!ask || !pick.active) return null;
  const attack = ask.kind === 'attack', n = pairs.size;
  const reasons = Object.values(ask.forced).map((why) => whyWords(plainWords(why)));
  const tax = ask.targets.find((t) => t.tax && [...pairs.values()].some((k) => k.includes(t.key)))?.tax;
  const title = attack ? (pick.lifted.length ? tw('stage.lifted', { n: pick.lifted.length }) : n ? tw('stage.attack', { n }) : tw('stage.whoAttacks'))
    : count ? tw(count.through ? 'pick.count' : 'pick.countNone', { coming: count.coming, through: count.through }) : tw('ask.block');
  const does = attack ? (pick.lifted.length ? tw('stage.tapPlayer') : n ? sums.filter((x) => x.total).map((x) => `${x.total} ${tw('stage.at', { name: x.name })}`).join(' · ') : tw('stage.dragTo'))
    : [count?.through ? `${tw('stage.wouldBe', { life: count.life })}${count.lethal ? ` · ${tw('sp.lethal')}` : ''}` : '', spread && spread.of > 1 && spread.free ? tw('pick.freeOf', { k: spread.free, n: spread.of }) : pick.blocker ? tw('pick.hintAttacker') : tw('stage.drawLine')].filter(Boolean).join(' · ');
  const wrong = pick.why ?? (count?.needs.length ? count.needs.join(' · ') : null) ?? (ask.problem ? tw('pick.refused', { why: ask.problem }) : null);
  const note = !wrong && (tax ?? (reasons.length && !n ? [reasons[0], ...(reasons.length > 1 ? [tw('pick.more', { n: reasons.length - 1 })] : [])].join(' ') : null));
  return (
    <View style={styles.strip} testID="combat-pick" accessibilityLiveRegion="polite">
      <View style={styles.words}>
        <Text style={styles.stripTitle} numberOfLines={1} testID={attack ? 'pick-title' : 'pick-count'} maxFontSizeMultiplier={1.3}>{title}</Text>
        {wrong ? <Text style={styles.problem} numberOfLines={2} accessibilityRole="alert" testID={pick.why ? 'pick-why' : count?.needs.length ? 'pick-needs' : 'pick-problem'}>{wrong}</Text>
          : note ? <ManaText style={styles.stripDoes} numberOfLines={2} testID={tax ? 'pick-tax' : 'pick-forced'}>{note}</ManaText>
          : <Text style={styles.stripDoes} numberOfLines={1} testID="pick-does" maxFontSizeMultiplier={1.3}>{does}</Text>}
      </View>
      {reader ? <Pressable onPress={pick.openList} accessibilityRole="button" accessibilityLabel={tw('pick.listA11y')} testID="pick-list" style={({ pressed }) => [styles.list, pressed && styles.pressed]}><Text style={styles.listText}>{tw('pick.list')}</Text></Pressable> : null}
    </View>
  );
});

/** The same two lines when there is nothing to pick (laneWords.ts). A tap opens the combat's rows, a long press reports it, as on the event line. */
export const LaneSays = memo(function LaneSays({ title, does, onPress, onFlag }: { title: string; does: string; onPress?: () => void; onFlag?: () => void }) {
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable onPress={onPress} onLongPress={onFlag} delayLongPress={450} disabled={!onPress && !onFlag} style={styles.strip} testID="lane-says" accessibilityLiveRegion="polite" accessibilityRole={onPress ? 'button' : 'text'} accessibilityLabel={`${title}. ${does}`} accessibilityHint={onPress ? tw('event.showCombat') : undefined}>
      <View style={styles.words}>
        <Text style={styles.stripTitle} numberOfLines={1} maxFontSizeMultiplier={1.3}>{title}</Text>
        <Text style={styles.stripDoes} numberOfLines={1} maxFontSizeMultiplier={1.3}>{does}</Text>
      </View>
    </Pressable>
  );
});

/** The damage moment's sentences: the beat under way, then what it came to, until the lane has closed. */
export function BlowSays({ said }: { said: Blow }) {
  const b = useBlowNow(), done = !b || b.landed >= b.blow.beats.length - 1;
  const { title, does } = blowWords(b?.blow ?? said, b?.beat ?? 0, done);
  return <LaneSays title={title} does={does} />;
}

/** What the lane says, over the table's foot like the event line: the hand rides up with it, the boards keep their size. */
export function LaneStrip({ onHeight, children }: { onHeight: (height: number) => void; children: ReactNode }) {
  const styles = useThemedStyles(createStyles);
  useEffect(() => () => onHeight(0), [onHeight]);
  return <View style={styles.over} onLayout={(e) => onHeight(Math.round(e.nativeEvent.layout.height))}>{children}</View>;
}

/**
 * How many of a pile go, in place of the whole bar while the pile is the last thing touched (the board's scene 2): full
 * size buttons, the count between them; a tap on the count puts the bar back.
 */
export const PileBar = memo(function PileBar({ pick, state, sends = true }: { pick: CombatPick; state: TableState; /** Its own "Attack with n"; not where the right column has that button beside it (sideways). */ sends?: boolean }) {
  const styles = useThemedStyles(createStyles);
  const { there, ask } = pick;
  if (!there || !ask) return null;
  const attack = ask.kind === 'attack', n = pick.pairs.size;
  const what = tw(attack ? 'stage.pileAt' : 'stage.pileBlocks', { name: cardName(state, there.iid), who: ask.targets.find((t) => t.key === there.at)?.name ?? '' });
  const count = tw('stage.pileOf', { n: there.n, of: there.of });
  const step = (label: string, a11y: string, to: number, off: boolean, testID: string) => (
    <Pressable onPress={() => pick.setThere(to)} disabled={off} accessibilityRole="button" accessibilityLabel={a11y} testID={testID} style={({ pressed }) => [styles.pileStep, off && styles.off, pressed && styles.pressed]}><Text style={styles.pileStepText} maxFontSizeMultiplier={1.2}>{label}</Text></Pressable>
  );
  return (
    <View style={styles.pileBar} testID="pile-bar">
      {step('−', tw('number.minus'), there.n - 1, false, 'pile-less')}
      <Pressable onPress={pick.closeThere} accessibilityRole="button" accessibilityLabel={`${count}, ${what}`} accessibilityHint={tw('stage.pileDone')} testID="pile-count" style={styles.pileCount}>
        <Text style={styles.pileN} numberOfLines={1} maxFontSizeMultiplier={1.2} adjustsFontSizeToFit minimumFontScale={0.85}>{count}</Text>
        <Text style={styles.pileWhat} numberOfLines={2} maxFontSizeMultiplier={1.2} adjustsFontSizeToFit minimumFontScale={0.85}>{what}</Text>
      </Pressable>
      {step('+', tw('number.plus'), there.n + 1, there.n >= there.most, 'pile-more')}
      {step(tw('stage.pileAll'), tw('stage.pileAll'), there.most, there.n >= there.most, 'pile-all')}
      {sends ? <Pressable onPress={pick.confirm} disabled={!n || pick.sent} accessibilityRole="button" testID="pile-go" style={({ pressed }) => [styles.pileGo, (!n || pick.sent) && styles.off, pressed && styles.pressed]}><Text style={styles.pileGoText} numberOfLines={2} maxFontSizeMultiplier={1.1}>{tw(attack ? 'ask.attackWith' : 'ask.blockWith', { n })}</Text></Pressable> : null}
    </View>
  );
});

/** In the bar while picking: "Don't attack" and the big button that counts. */
export function PickButtons({ pick, lane, off, compact, stacked }: { pick: CombatPick; /** The lane is folded away: nothing is answered that can't be seen. */ off?: boolean; /** The combat lane is open: attackers are dragged there. */ lane?: boolean; compact?: boolean; stacked?: boolean }) {
  const styles = useThemedStyles(createStyles);
  const n = pick.pairs.size;
  const attack = pick.ask?.kind === 'attack';
  return (
    <View style={[styles.buttons, compact && !stacked && styles.buttonsCompact, stacked && styles.buttonsStacked]} testID="pick-buttons">
      <TurnButton roomy compact={compact} label={tw(attack ? 'ask.noAttack' : 'ask.noBlock')} onPress={pick.none} disabled={off || pick.sent} />
      <TurnButton big compact={compact} primary={n > 0 && !off} label={n ? tw(attack ? 'ask.attackWith' : 'ask.blockWith', { n }) : attack && pick.lifted?.length ? tw('pick.tapWhom') : tw(attack ? (lane ? 'stage.dragYours' : 'pick.tapAttack') : lane ? 'stage.drawYours' : 'pick.tapBlock')} onPress={pick.confirm} disabled={off || !n || pick.sent} />
    </View>
  );
}

const ATTACKER_W = 54;

/**
 * Identical attackers are one small card with a count. While a pile of yours is chosen, the ones it blocks step out of
 * it, each with its own count; the rest stay first, so tapping there again goes on to the next.
 */
function cellsOf(g: string[], at: ReadonlyMap<string, number>): { key: string; ids: string[]; one: boolean }[] {
  const on = g.filter((x) => at.has(x));
  if (g.length < 2 || !on.length) return [{ key: g[0], ids: g, one: false }];
  const rest = g.filter((x) => !at.has(x));
  return [...(rest.length ? [{ key: g[0], ids: rest, one: false }] : []), ...on.map((x) => ({ key: `one-${x}`, ids: [x], one: true }))];
}

const createStyles = tableStyles((T) => ({
  attackers: { gap: 8 },
  attacker: { width: ATTACKER_W + 6, alignItems: 'center' as const },
  attackerWide: { width: 44 * 2 + 28 },
  attackerCard: { width: ATTACKER_W + 6, alignItems: 'center' as const },
  steps: { flexDirection: 'row' as const, alignItems: 'center' as const, marginTop: 4 },
  here: { width: 28, textAlign: 'center' as const, fontFamily: T.fontMedium, color: T.text, fontSize: 16 },
  free: { fontFamily: T.fontMedium, color: T.accent, fontSize: 12 },
  under: { fontFamily: T.font, color: T.muted, fontSize: 11, marginTop: 2 },
  underOn: { fontFamily: T.fontMedium, color: T.accent },
  bar: { paddingHorizontal: 10, paddingVertical: 8, gap: 6, backgroundColor: T.panel, borderTopWidth: 1, borderTopColor: T.accent },
  pileBar: { flex: 1, height: 52, flexDirection: 'row' as const, alignItems: 'stretch' as const, gap: 6 },
  // (On the narrowest phones the steps give way, down to a thumb's 44: the count and the main button keep theirs.)
  pileStep: { width: 52, minWidth: 44, flexShrink: 1, borderRadius: 10, backgroundColor: T.raised, borderWidth: 1, borderColor: T.line, alignItems: 'center' as const, justifyContent: 'center' as const },
  pileStepText: { fontFamily: T.fontMedium, color: T.accent, fontSize: 17, lineHeight: 21 },
  pileCount: { flex: 1, minWidth: 62, borderRadius: 10, backgroundColor: T.raised, borderWidth: 1, borderColor: T.line, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 2 },
  pileN: { fontFamily: T.fontMedium, color: T.text, fontSize: 14, lineHeight: 17 },
  pileWhat: { fontFamily: T.fontMedium, color: T.muted, fontSize: 10, lineHeight: 13, textAlign: 'center' as const },
  pileGo: { width: 84, flexShrink: 0, borderRadius: 10, backgroundColor: T.accent, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 4 },
  pileGoText: { fontFamily: T.fontMedium, color: T.onAccent, fontSize: 12.5, lineHeight: 15, textAlign: 'center' as const },
  over: { position: 'absolute' as const, left: 0, right: 0, bottom: 0, zIndex: Z.eventLine },
  strip: { minHeight: 44, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, paddingHorizontal: 12, paddingVertical: 5, backgroundColor: T.panel, borderTopWidth: 1, borderTopColor: T.line },
  stripTitle: { fontFamily: T.fontMedium, color: T.text, fontSize: 13.5, lineHeight: 17 },
  stripDoes: { fontFamily: T.font, color: T.muted, fontSize: 11.5, lineHeight: 15 },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8 },
  words: { flex: 1, minWidth: 0 },
  title: { fontFamily: T.fontMedium, color: T.accent, fontSize: 14 },
  hint: { fontFamily: T.font, color: T.text, fontSize: 12 },
  why: { fontFamily: T.font, color: T.muted, fontSize: 12 },
  problem: { fontFamily: T.fontMedium, color: T.danger, fontSize: 12 },
  count2: { fontFamily: T.font, color: T.muted, fontSize: 12 },
  big: { fontFamily: T.fontMedium, color: T.text, fontSize: 13 },
  need: { fontFamily: T.fontMedium, color: T.accent, fontSize: 12 },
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
  /** As RulesPanel's turnCompact. */
  buttonsCompact: { flexShrink: 0, flexGrow: 100, justifyContent: 'flex-end' as const, gap: 4 },
  buttonsStacked: { flexDirection: 'column' as const, alignItems: 'stretch' as const },
  pressed: { opacity: 0.6 },
  off: { opacity: 0.35 },
}));
