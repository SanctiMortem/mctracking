/**
 * Virtual table — "By hand": the one place for what the rules engine missed (the owner, 2026-12-22: "when the
 * engine is wrong there must be a by-hand tool"). One entry on a card (its menu, its details, the zone browser)
 * and one on a player opens a tidy sheet:
 *
 *  CardByHandSheet    any public card, anyone's; a permanent's only place for repairs (since 2026-12-29: move, tap, face
 *                     down, transform, phase, attach and token copy came from its menu): counters (on the battlefield and in exile:
 *                     suspend's time counters), control, marks (a chosen colour, type, name, player or number,
 *                     Class level, goaded, suspected, monstrous, exerted, saddled, renowned), become a copy,
 *                     end a wrong effect on it, drop a delayed trigger, put a trigger on the stack, reveal it.
 *  PlayerByHandSheet  any player: life, poison, counters of any kind, the monarch, the initiative, the city's
 *                     blessing, a dungeon, extra turns, an extra combat, skips, effects on them, a remembered
 *                     replacement order, commander tax; your own hand revealed.
 *  StackByHandSheet   a stack item: new targets, a new controller; and an item with no card (free text).
 *
 * Everything goes through the rules engine's `by_hand` action (rules/engine/byHand.ts): the table server allows
 * another player's public things only (game/validate.ts validateByHand), the log says who did it, and undo takes
 * it back in one step. Nothing here shows a hidden card.
 */
import { Feather } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { locate, type SeatId, type TableEvent, type TableState } from '@/game';
import { shownDef, viewerName } from '@/game/faceDown';
import { handViewers } from '@/game/view';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { SKIP_KINDS, type HandEdit, type SkipWhat } from '@/rules/engine/byHand';
import { bearerOf, ringEmblem, ringOf } from '@/rules/engine/ring';
import type { Continuous, PlayerEffect } from '@/rules/state/overlay';
import type { Target } from '@/rules/stack/stack';

import { ManaText } from './ManaText';
import { counterIcons, isManaGlyph, MANA_FONT } from './cardIcons';
import { Pip } from './ManaPips';
import { Chip, ChipRow, SectionLabel, Sheet, SheetAction, tableStyles, useTableColors } from './Sheet';
import { choiceGroups } from './choiceGroups';
import { GroupTitle } from './reveals';
import { seenName } from './linked';
import { pendingAll } from './pending';
import { counterLabel, effectKind, fromWords, untilWords } from './stateWords';
import { faceOf } from './BoardCard';
import { moveTargets } from './TableSheets';
import { spanish, tw, twHas } from './words';

const SEAT = 0;
type Icon = keyof typeof Feather.glyphMap;

/** The rules engine's by-hand action from this phone (seat 0; the shared table swaps it to the real seat). */
function useByHand(rules: RulesControls) {
  return (events?: TableEvent[], edit?: HandEdit) => rules.act({ kind: 'by_hand', seat: SEAT, ...(events?.length ? { events } : {}), ...(edit ? { edit } : {}) });
}

/** A card's name as this phone may read it: a face-down one it may not look at is "Face-down creature 1" (solo holds the computer's real card). */
const nameOf = (state: TableState, iid: string) => (state.cards[iid]?.faceDown ? seenName(state, iid, SEAT) : viewerName(state, iid));
/** "a regeneration shield · from Swamp Mage": what an effect is and the card it came from, when that is known. */
const effectText = (state: TableState, e: Continuous) => {
  const from = (e.source && state.cards[e.source] ? nameOf(state, e.source) : undefined) ?? ('sourceName' in e ? e.sourceName : undefined);
  return [effectKind(e), from ? fromWords(from) : '', untilText(e.until)].filter(Boolean).join(' · ');
};
const zoneOf = (state: TableState, iid: string) => locate(state, iid)?.zone as string | undefined;
const playerName = (state: TableState, seat: SeatId) => (seat === SEAT ? tw('byHand.you') : state.players[seat]?.name ?? tw('byHand.aPlayer'));
const livePlayers = (state: TableState) => state.players.filter((p) => !p.lost);

/** A small button with an icon over its words. */
function IconChip({ icon, label, onPress, active, testID }: { icon: Icon; label: string; onPress: () => void; active?: boolean; testID?: string }) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!active }} testID={testID} style={({ pressed }) => [styles.iconChip, active && styles.iconChipActive, pressed && styles.pressed]}>
      <Feather name={icon} size={18} color={active ? T.onAccent : T.text} />
      <Text style={[styles.iconChipText, active && styles.onAccent]} numberOfLines={2}>{label}</Text>
    </Pressable>
  );
}

/** "−  3  +" for one number (a counter, life, a level). */
function Stepper({ label, glyph, value, onStep, big, testID }: { label: string; glyph?: string; value: number; onStep: (d: number) => void; big?: boolean; testID?: string }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.stepRow} testID={testID}>
      <Text style={styles.stepLabel} numberOfLines={1}>
        {glyph ? <Text style={isManaGlyph(glyph) ? { fontFamily: MANA_FONT } : undefined}>{`${glyph} `}</Text> : null}
        {label}
      </Text>
      {big ? <Pressable onPress={() => onStep(-5)} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`${label} −5`}><Text style={styles.stepText}>−5</Text></Pressable> : null}
      <Pressable onPress={() => onStep(-1)} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`${label} −1`}><Text style={styles.stepText}>−</Text></Pressable>
      <Text style={styles.stepValue}>{value}</Text>
      <Pressable onPress={() => onStep(1)} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`${label} +1`}><Text style={styles.stepText}>+</Text></Pressable>
      {big ? <Pressable onPress={() => onStep(5)} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`${label} +5`}><Text style={styles.stepText}>+5</Text></Pressable> : null}
    </View>
  );
}

/** A line with an × that ends it. */
function EndLine({ text, onEnd, label }: { text: string; onEnd: () => void; label?: string }) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.endLine}>
      <ManaText style={styles.lineText}>{text}</ManaText>
      <Pressable onPress={onEnd} hitSlop={8} style={styles.endBtn} accessibilityRole="button" accessibilityLabel={label ?? tw('byHand.end', { what: text })}>
        <Feather name="x" size={18} color={T.danger} />
      </Pressable>
    </View>
  );
}

const glyphOf = (kind: string) => counterIcons({ counters: { [kind]: 1 } })[0]?.glyph ?? '';
const untilText = (u: string | undefined) => (u === 'end_of_turn' ? tw('byHand.untilEot') : u === 'permanent' || !u ? '' : spanish() ? untilWords(u) : u.replace(/_/g, ' '));
/** A chosen colour in the app's language; anything else as it is kept. */
const markWords = (key: string, v: string) => (key === 'color' && twHas(`layeredColour.${v}`) ? tw(`layeredColour.${v}`) : v);

// ─── A card ───────────────────────────────────────────────────────────────────

const CHOICE_KEYS: { key: string; label: string }[] = [
  { key: 'color', label: 'byHand.mark.color' },
  { key: 'creature_type', label: 'byHand.mark.creatureType' },
  { key: 'card_name', label: 'byHand.mark.cardName' },
  { key: 'player', label: 'byHand.mark.player' },
  { key: 'number', label: 'byHand.mark.number' },
  { key: 'card_type', label: 'byHand.mark.cardType' },
  { key: 'basic_land_type', label: 'byHand.mark.landType' },
];
/** What the engine keeps on a card for itself (links, doors, preparation): not a mark to set or clear here. */
const ENGINE_KEYS = /^(door\d|exiledWith|createdWith|makerLeft|castBy|prepared|preparedBy|exertedBy|level|suspected|saddled|exerted|renowned|solved|harnessed|ringBearer)$/;
const COLOURS: [string, string][] = [['W', 'white'], ['U', 'blue'], ['B', 'black'], ['R', 'red'], ['G', 'green']];
const FIELD_COUNTERS = ['+1/+1', '-1/-1', 'shield', 'stun'];
const EXILE_COUNTERS = ['time'];

export function CardByHandSheet({ state, rules, iid, onClose, dispatch, commanderDefIds, onAttachPick }: {
  state: TableState; rules: RulesControls; iid: string | null; onClose: () => void;
  /** The table's own moves, for a card of yours (the card's menu had them); without it they go through `by_hand` too. */
  dispatch?: (e: TableEvent | TableEvent[] | null) => boolean;
  commanderDefIds?: ReadonlySet<string>;
  /** Pick on the board what to attach it to. */
  onAttachPick?: (iid: string) => void;
}) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  const go = useByHand(rules);
  const [custom, setCustom] = useState('');
  const [mark, setMark] = useState<string | null>(null);
  const [markText, setMarkText] = useState('');
  const [copying, setCopying] = useState(false);
  useEffect(() => { setCustom(''); setMark(null); setMarkText(''); setCopying(false); }, [iid]);
  const card = iid ? state.cards[iid] : undefined;
  const zone = iid ? zoneOf(state, iid) : undefined;
  if (!iid || !card || !zone) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const def = shownDef(state, card);
  const mine = card.controller === SEAT || card.owner === SEAT;
  const holder = locate(state, iid)?.seat ?? card.owner;
  // Never another player's hidden card: their hand, their library, a card face down in exile.
  const hidden = !mine && (zone === 'hand' || zone === 'library' || (card.faceDown && zone !== 'battlefield'));
  const name = hidden ? tw('byHand.hiddenCard') : nameOf(state, iid);
  const field = zone === 'battlefield';
  // Another player's face-down permanent: no control or copy changes by hand (the table refuses them: they would show it).
  const blind = card.faceDown && card.controller !== SEAT;
  const ov = rules.snap.overlay;
  const run = (events?: TableEvent[], edit?: HandEdit, close = true) => { if (go(events, edit) && close) onClose(); };
  const move = (to: 'graveyard' | 'exile' | 'hand' | 'battlefield' | 'library', extra: Partial<Extract<TableEvent, { type: 'move' }>> = {}) => run([{ type: 'move', seat: SEAT, iids: [iid], to, ...extra }]);
  const choose = (key: string, value: string | null, close = false) => run([{ type: 'choose', seat: SEAT, iid, key, value }], undefined, close);
  const counterKinds = [...new Set([...(field ? FIELD_COUNTERS : zone === 'exile' ? EXILE_COUNTERS : []), ...Object.keys(card.counters)])];
  const effects = ((ov.effects ?? []) as Continuous[]).filter((e) => e.iid === iid || (e.kind === 'prevent' && e.toIid === iid));
  const delayed = (ov.delayed ?? []).filter((d) => d.objects.includes(iid) || d.tracked?.includes(iid) || d.source === iid);
  const coming = delayed.length ? pendingAll(state, SEAT) : [];
  const chosen = Object.entries(card.chosen ?? {}).filter(([k]) => !ENGINE_KEYS.test(k));
  // 720.3b, 701.64b: a Case may be solved, an Infinity Stone harnessed.
  const typeWords = card.faceDown ? '' : def?.typeLine ?? '';
  const isCase = /\bCase\b/.test(typeWords) || !!card.chosen?.solved, isStone = /\bInfinity Stone\b/.test(typeWords) || !!card.chosen?.harnessed;
  const isClass = (!card.faceDown && /\bClass\b/.test(def?.typeLine ?? '')) || card.chosen?.level !== undefined;
  const others = livePlayers(state).filter((p) => p.seat !== card.controller);
  const copyables = field ? [...new Map(state.players.flatMap((p) => p.zones.battlefield).filter((x) => x !== iid && !state.cards[x]?.faceDown).map((x) => [state.cards[x].copyOf ?? state.cards[x].defId, x] as const)).entries()].slice(0, 30) : [];
  // A permanent (phased out too): the one place for its repairs, in groups; elsewhere the sheet is what it was.
  const permanent = field || zone === 'phased', own = card.owner === SEAT;
  // What its player's own menu did goes as it went; on another player's card, by hand and logged. The sheet stays, to go on.
  const set = (e: TableEvent) => { if (mine && dispatch) dispatch(e); else run([e], undefined, false); };
  const flip = def?.faces && def.faces.length > 1 && !blind ? faceOf(def, (card.faceIndex + 1) % def.faces.length).name : null;
  const whose = !blind && (card.controller !== SEAT || others.some((p) => p.seat !== SEAT));
  const flag = (key: string, on: boolean, value: string) => (on ? choose(key, null) : choose(key, value));
  return (
    <Sheet visible title={tw('byHand.cardTitle', { name })} subtitle={`${mine ? '' : `${state.players[holder]?.name ?? ''} · `}${tw(`byHand.zone.${zone}`)} · ${tw('byHand.logged')}`} onClose={onClose}>
      {hidden ? <Text style={styles.lineText}>{tw('byHand.hiddenWhy')}</Text> : null}

      {permanent && own ? (
        <>
          <SectionLabel>{tw('card.moveTo')}</SectionLabel>
          <ChipRow>
            {moveTargets(!!commanderDefIds?.has(card.defId)).filter((t) => t.to !== 'battlefield').map((t) => (
              <Chip key={t.label} label={t.label} onPress={() => { set({ type: 'move', seat: SEAT, iids: [iid], to: t.to, where: t.where }); onClose(); }} />
            ))}
          </ChipRow>
        </>
      ) : !hidden && (permanent || !mine) && zone !== 'hand' && zone !== 'library' ? (
        <>
          <SectionLabel>{tw(permanent ? 'card.moveTo' : 'byHand.move')}</SectionLabel>
          <View style={styles.iconRow}>
            {field ? <IconChip icon="trash-2" label={tw('byHand.destroy')} onPress={() => move('graveyard', { destroy: true })} testID="hand-destroy" /> : null}
            {zone !== 'graveyard' ? <IconChip icon="archive" label={tw('byHand.toGraveyard')} onPress={() => move('graveyard')} /> : null}
            {zone !== 'exile' ? <IconChip icon="slash" label={tw('byHand.exile')} onPress={() => move('exile')} testID="hand-exile" /> : null}
            <IconChip icon="corner-up-left" label={tw('byHand.toHand')} onPress={() => move('hand')} />
            <IconChip icon="arrow-up" label={tw('byHand.libraryTop')} onPress={() => move('library', { where: 'top' })} />
            <IconChip icon="arrow-down" label={tw('byHand.libraryBottom')} onPress={() => move('library', { where: 'bottom' })} />
            {!field ? <IconChip icon="log-in" label={tw('byHand.ontoMine')} onPress={() => move('battlefield', { put: true })} /> : null}
          </View>
        </>
      ) : null}

      {permanent ? (
        <>
          <SectionLabel>{tw('byHand.state')}</SectionLabel>
          <ChipRow>
            {field ? <Chip label={tw(card.tapped ? 'card.untap' : 'card.tap')} onPress={() => set({ type: 'tap', seat: SEAT, iids: [iid], tapped: !card.tapped })} testID="hand-tap" /> : null}
            {/* The engine's own "Turn face up" (with its cost) is on the card; this one is the free way, and says so. */}
            {field && mine && !blind ? <Chip label={tw(card.faceDown ? 'card.faceUpFree' : 'card.faceDown')} hint={card.faceDown ? tw('card.faceUpFreeHint') : undefined} onPress={() => set({ type: 'flip', seat: SEAT, iid, faceDown: !card.faceDown })} /> : null}
            {field && flip ? <Chip label={tw('sheets.transform')} hint={flip} onPress={() => set({ type: 'transform', seat: SEAT, iid })} /> : null}
            <Chip label={tw(field ? 'card.phaseOut' : 'card.phaseIn')} hint={tw(field ? 'sheets.phaseOutHint' : 'sheets.phaseInHint')} onPress={() => set({ type: 'phase', seat: SEAT, iids: [iid], out: field })} />
            {field && card.attachedTo ? <Chip label={tw('card.unattach')} onPress={() => set({ type: 'attach', seat: SEAT, iid, to: null })} />
              : field && mine && onAttachPick ? <Chip label={tw('card.attach')} onPress={() => { onClose(); onAttachPick(iid); }} /> : null}
          </ChipRow>
        </>
      ) : null}

      {!hidden && (field || zone === 'exile') ? (
        <>
          <SectionLabel>{tw('byHand.counters')}</SectionLabel>
          {zone === 'exile' ? <Text style={styles.hint}>{tw('byHand.suspendHint')}</Text> : null}
          {counterKinds.map((kind) => (
            <Stepper key={kind} label={counterLabel(kind)} glyph={glyphOf(kind)} value={card.counters[kind] ?? 0} testID={`hand-counter-${kind}`}
              onStep={(d) => { if (d < 0 && !(card.counters[kind] ?? 0)) return; run([{ type: 'counter', seat: SEAT, iid, kind, delta: d < 0 ? -Math.min(-d, card.counters[kind] ?? 0) : d }], undefined, false); }} />
          ))}
          <View style={styles.inputRow}>
            <TextInput value={custom} onChangeText={setCustom} placeholder={tw('byHand.otherCounter')} placeholderTextColor={T.muted} style={[styles.input, { flex: 1 }]} autoCapitalize="none" accessibilityLabel={tw('byHand.otherCounter')} />
            <Chip label={tw('byHand.add')} onPress={() => { const k = custom.trim().toLowerCase().slice(0, 24); if (k) { run([{ type: 'counter', seat: SEAT, iid, kind: k, delta: 1 }], undefined, false); setCustom(''); } }} />
          </View>
        </>
      ) : null}

      {!hidden && field ? (
        <>
          {whose ? <SectionLabel>{tw('byHand.whose')}</SectionLabel> : null}
          {whose ? <View style={styles.iconRow}>
            {card.controller !== SEAT ? (
              <>
                <IconChip icon="user-plus" label={tw('byHand.gainControlEot')} onPress={() => run(undefined, { what: 'control', iid, to: SEAT, until: 'end_of_turn' }, false)} testID="hand-steal" />
                <IconChip icon="user-check" label={tw('byHand.gainControl')} onPress={() => run(undefined, { what: 'control', iid, to: SEAT, until: 'permanent' }, false)} />
              </>
            ) : null}
            {others.filter((p) => p.seat !== SEAT).map((p) => (
              <IconChip key={p.seat} icon="user" label={tw('byHand.giveTo', { name: p.name })} onPress={() => run(undefined, { what: 'control', iid, to: p.seat, until: 'permanent' }, false)} />
            ))}
          </View> : null}

          <SectionLabel>{tw('byHand.what')}</SectionLabel>
          {!blind ? <ChipRow><Chip label={tw('card.copy')} onPress={() => { if (dispatch) dispatch({ type: 'copy', seat: SEAT, iid }); onClose(); }} /></ChipRow> : null}
          {chosen.map(([k, v]) => (
            <EndLine key={k} text={`${tw(CHOICE_KEYS.find((c) => c.key === k)?.label ?? 'byHand.mark.other')}: ${k === 'player' || k === 'opponent' ? playerName(state, Number(v)) : markWords(k, v)}`} onEnd={() => choose(k, null)} />
          ))}
          <ChipRow>
            {CHOICE_KEYS.map((c) => <Chip key={c.key} label={tw(c.label)} active={mark === c.key} onPress={() => { setMark(mark === c.key ? null : c.key); setMarkText(''); }} />)}
          </ChipRow>
          {mark === 'color' ? (
            <View style={styles.pipRow}>
              {COLOURS.map(([k, word]) => (
                <Pressable key={k} onPress={() => { choose('color', word); setMark(null); }} accessibilityRole="button" accessibilityLabel={tw('byHand.chooseColour', { colour: markWords('color', word) })} hitSlop={6}><Pip k={k} size={34} /></Pressable>
              ))}
            </View>
          ) : mark === 'player' ? (
            <ChipRow>
              {livePlayers(state).map((p) => <Chip key={p.seat} label={playerName(state, p.seat)} onPress={() => { choose('player', String(p.seat)); setMark(null); }} />)}
            </ChipRow>
          ) : mark ? (
            <View style={styles.inputRow}>
              <TextInput value={markText} onChangeText={setMarkText} placeholder={tw(CHOICE_KEYS.find((c) => c.key === mark)!.label)} placeholderTextColor={T.muted} style={[styles.input, { flex: 1 }]} keyboardType={mark === 'number' ? 'number-pad' : 'default'} accessibilityLabel={tw(CHOICE_KEYS.find((c) => c.key === mark)!.label)} testID="hand-mark-text" />
              <Chip label={tw('byHand.set')} onPress={() => { const v = markText.trim().slice(0, 80); if (v) { choose(mark, v); setMark(null); setMarkText(''); } }} />
            </View>
          ) : null}
          {isClass ? <Stepper label={tw('byHand.classLevel')} value={Number(card.chosen?.level ?? 1)} onStep={(d) => choose('level', String(Math.max(1, Number(card.chosen?.level ?? 1) + d)))} /> : null}
          <View style={styles.iconRow}>
            <IconChip icon="crosshair" label={tw('byHand.goaded')} active={!!card.goadedBy?.includes(SEAT)} onPress={() => run([{ type: 'goad', seat: SEAT, iids: [iid], ...(card.goadedBy?.includes(SEAT) ? { end: true } : {}) }], undefined, false)} testID="hand-goad" />
            <IconChip icon="search" label={tw('byHand.suspected')} active={!!card.chosen?.suspected} onPress={() => flag('suspected', !!card.chosen?.suspected, 'yes')} />
            <IconChip icon="trending-up" label={tw('byHand.monstrous')} active={!!card.monstrous} onPress={() => run([{ type: 'monstrous', seat: SEAT, iid, ...(card.monstrous ? { off: true as const } : {}) }], undefined, false)} testID="hand-monstrous" />
            <IconChip icon="zap" label={tw('byHand.exerted')} active={card.chosen?.exerted !== undefined} onPress={() => (card.chosen?.exerted !== undefined ? run([{ type: 'choose', seat: SEAT, iid, key: 'exerted', value: null }, { type: 'choose', seat: SEAT, iid, key: 'exertedBy', value: null }], undefined, false) : run([{ type: 'choose', seat: SEAT, iid, key: 'exerted', value: String(state.turn) }, { type: 'choose', seat: SEAT, iid, key: 'exertedBy', value: String(card.controller) }], undefined, false))} />
            <IconChip icon="anchor" label={tw('byHand.saddled')} active={card.chosen?.saddled === String(state.turn)} onPress={() => flag('saddled', card.chosen?.saddled === String(state.turn), String(state.turn))} />
            <IconChip icon="star" label={tw('byHand.renowned')} active={!!card.chosen?.renowned} onPress={() => flag('renowned', !!card.chosen?.renowned, 'renowned')} />
            {state.players.some((_, s) => ringOf(state, s)) ? <IconChip icon="disc" label={tw('byHand.ringBearer')} active={!!card.chosen?.ringBearer} onPress={() => { const was = card.chosen?.ringBearer ? null : bearerOf(state, card.controller); run([...(was ? [{ type: 'choose' as const, seat: SEAT, iid: was, key: 'ringBearer', value: null }] : []), { type: 'choose', seat: SEAT, iid, key: 'ringBearer', value: card.chosen?.ringBearer ? null : 'yes' }], undefined, false); }} /> : null}
            {isCase ? <IconChip icon="check-circle" label={tw('byHand.solved')} active={!!card.chosen?.solved} onPress={() => flag('solved', !!card.chosen?.solved, '1')} /> : null}
            {isStone ? <IconChip icon="link" label={tw('byHand.harnessed')} active={!!card.chosen?.harnessed} onPress={() => flag('harnessed', !!card.chosen?.harnessed, '1')} /> : null}
          </View>

          {!blind && card.copyOf ? <SheetAction label={tw('byHand.stopCopy')} onPress={() => run([{ type: 'become_copy', seat: SEAT, iid, of: null }])} /> : null}
          {!blind ? <SheetAction label={tw('byHand.becomeCopy')} hint={copying ? undefined : tw('byHand.becomeCopyHint')} onPress={() => setCopying((v) => !v)} /> : null}
          {copying && !blind ? (
            <ChipRow>
              {copyables.map(([defId, x]) => <Chip key={defId} label={viewerName(state, x)} onPress={() => run([{ type: 'become_copy', seat: SEAT, iid, of: defId }])} />)}
            </ChipRow>
          ) : null}
        </>
      ) : null}

      {!hidden && (effects.length || delayed.length) ? (
        <>
          <SectionLabel>{tw('byHand.effects')}</SectionLabel>
          {effects.map((e) => (
            <EndLine key={`e${e.seq}`} text={effectText(state, e)} onEnd={() => run(undefined, { what: 'end_effect', seq: e.seq }, false)} />
          ))}
          {delayed.map((d) => (
            <EndLine key={`d${d.id}`} text={[tw('byHand.delayed', { name: d.sourceName }), coming.find((p) => p.id === d.id)?.line].filter(Boolean).join(' · ')} onEnd={() => run(undefined, { what: 'delayed_remove', id: d.id }, false)} />
          ))}
        </>
      ) : null}

      {!hidden ? (
        <>
          {permanent ? null : <SectionLabel>{tw('byHand.stack')}</SectionLabel>}
          {zone !== 'hand' && zone !== 'library' ? (
            <SheetAction label={tw('byHand.putTrigger')} hint={tw('byHand.putTriggerHint')} onPress={() => { rules.pickAbility(iid); onClose(); }} />
          ) : null}
          {mine && (zone === 'hand' || zone === 'library') ? (
            <SheetAction label={tw('byHand.reveal')} hint={tw('byHand.revealHint')} onPress={() => run([{ type: 'reveal', seat: SEAT, iids: [iid] }])} />
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}

// ─── A player ─────────────────────────────────────────────────────────────────

const PLAYER_COUNTERS = ['energy', 'experience', 'rad', 'ticket'];
const DUNGEONS = ['Lost Mine of Phandelver', 'Dungeon of the Mad Mage', 'Tomb of Annihilation', 'Undercity'];

export function PlayerByHandSheet({ state, rules, seat, onClose }: { state: TableState; rules: RulesControls; seat: SeatId | null; onClose: () => void }) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  const go = useByHand(rules);
  const [custom, setCustom] = useState('');
  const [dungeon, setDungeon] = useState<string | null>(null);
  const [room, setRoom] = useState('');
  useEffect(() => { setCustom(''); setDungeon(null); setRoom(''); }, [seat]);
  const p = seat === null ? undefined : state.players[seat];
  if (seat === null || !p) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const ov = rules.snap.overlay;
  const run = (events?: TableEvent[], edit?: HandEdit) => go(events, edit);
  const kinds = [...new Set([...PLAYER_COUNTERS, ...Object.keys(p.counters ?? {})])];
  const extra = (ov.extraTurns ?? []).map((s, k) => [s, k] as const).filter(([s]) => s === seat);
  const skips = (ov.skips ?? []).filter((s) => s.seat === seat);
  const pEffects = ((ov.playerEffects ?? []) as PlayerEffect[]).filter((e) => e.seat === seat);
  const orders = Object.entries(ov.orderChoice ?? {}).filter(([k]) => k.endsWith(`|${seat}`));
  const commanders = [...new Set(Object.values(state.cards).filter((c) => c.commander && c.owner === seat).map((c) => c.defId))];
  const blessed = !!ov.cityBlessing?.[String(seat)];
  const who = playerName(state, seat);
  const effectWords = (e: PlayerEffect) => [e.keywords?.join(', '), e.extraLands ? tw('byHand.extraLands', { n: e.extraLands }) : '', e.damageFactor ? tw('byHand.damageFactor', { n: e.damageFactor }) : '', e.nextSpell?.length ? tw('byHand.nextSpell', { what: e.nextSpell.join(', ') }) : '', e.rule ? tw('byHand.aRule') : '', e.entersTapped ? tw('byHand.entersTapped') : '', e.exiledInstead ? tw('byHand.exiledInstead') : ''].filter(Boolean).join(' · ') || tw('byHand.anEffect');
  return (
    <Sheet visible title={tw('byHand.playerTitle', { name: p.name })} subtitle={tw('byHand.logged')} onClose={onClose}>
      <SectionLabel>{tw('byHand.lifePoison')}</SectionLabel>
      <Stepper label={tw('byHand.life')} value={p.life} big onStep={(d) => run([{ type: 'life', seat, delta: d }])} testID="hand-life" />
      <Stepper label={tw('byHand.poison')} glyph={glyphOf('poison')} value={p.poison} onStep={(d) => { if (d < 0 && !p.poison) return; run([{ type: 'poison', seat, delta: d }]); }} testID="hand-poison" />

      <SectionLabel>{tw('byHand.playerCounters')}</SectionLabel>
      {kinds.map((k) => (
        <Stepper key={k} label={counterLabel(k)} glyph={glyphOf(k)} value={p.counters?.[k] ?? 0} onStep={(d) => { if (d < 0 && !(p.counters?.[k] ?? 0)) return; run([{ type: 'player_counter', seat, kind: k, delta: d }]); }} testID={`hand-pc-${k}`} />
      ))}
      <View style={styles.inputRow}>
        <TextInput value={custom} onChangeText={setCustom} placeholder={tw('byHand.otherCounter')} placeholderTextColor={T.muted} style={[styles.input, { flex: 1 }]} autoCapitalize="none" accessibilityLabel={tw('byHand.otherCounter')} testID="hand-pc-custom" />
        <Chip label={tw('byHand.add')} onPress={() => { const k = custom.trim().toLowerCase().slice(0, 24); if (k) { run([{ type: 'player_counter', seat, kind: k, delta: 1 }]); setCustom(''); } }} />
      </View>

      <SectionLabel>{tw('byHand.designations')}</SectionLabel>
      <View style={styles.iconRow}>
        <IconChip icon="award" label={state.monarch === seat ? tw('byHand.isMonarch', { name: who }) : tw('byHand.makeMonarch')} active={state.monarch === seat} onPress={() => { if (state.monarch !== seat) run([{ type: 'designation', seat, which: 'monarch' }]); }} testID="hand-monarch" />
        <IconChip icon="flag" label={state.initiative === seat ? tw('byHand.hasInitiative', { name: who }) : tw('byHand.giveInitiative')} active={state.initiative === seat} onPress={() => { if (state.initiative !== seat) run([{ type: 'designation', seat, which: 'initiative' }]); }} />
        <IconChip icon="home" label={tw('byHand.cityBlessing')} active={blessed} onPress={() => run(undefined, { what: 'city_blessing', who: seat, on: !blessed })} />
      </View>
      <Stepper label={tw('byHand.ringTempted')} value={ov.ringTempted?.[String(seat)] ?? 0} onStep={(d) => { if (d < 0 && !(ov.ringTempted?.[String(seat)] ?? 0)) return; run(d > 0 && !ringOf(state, seat) ? [{ type: 'token_create', seat, def: ringEmblem(), count: 1, emblem: true }] : undefined, { what: 'ring_tempted', who: seat, delta: d > 0 ? 1 : -1 }); }} testID="hand-ring" />
      {p.dungeon ? <EndLine text={tw('byHand.inDungeon', { dungeon: p.dungeon.name, room: p.dungeon.room })} label={tw('byHand.completeDungeon')} onEnd={() => run([{ type: 'dungeon_completed', seat }])} /> : null}
      <ChipRow>
        {DUNGEONS.map((d) => <Chip key={d} label={d} active={dungeon === d} onPress={() => setDungeon(dungeon === d ? null : d)} />)}
      </ChipRow>
      {dungeon ? (
        <View style={styles.inputRow}>
          <TextInput value={room} onChangeText={setRoom} placeholder={tw('byHand.room')} placeholderTextColor={T.muted} style={[styles.input, { flex: 1 }]} accessibilityLabel={tw('byHand.room')} />
          <Chip label={tw('byHand.venture')} onPress={() => { const r = room.trim().slice(0, 60); if (r) { run([{ type: 'venture', seat, dungeon, room: r }]); setDungeon(null); setRoom(''); } }} />
        </View>
      ) : null}

      <SectionLabel>{tw('byHand.turns')}</SectionLabel>
      <View style={styles.iconRow}>
        <IconChip icon="repeat" label={tw('byHand.extraTurn')} onPress={() => run(undefined, { what: 'extra_turn', who: seat })} testID="hand-extra-turn" />
        <IconChip icon="plus-square" label={tw('byHand.extraCombat')} onPress={() => run(undefined, { what: 'extra_combat' })} />
        {ov.extraCombats ? <IconChip icon="minus-square" label={tw('byHand.lessCombat', { n: ov.extraCombats })} onPress={() => run(undefined, { what: 'extra_combat', remove: true })} /> : null}
      </View>
      {extra.map(([, k]) => <EndLine key={`t${k}`} text={tw('byHand.extraTurnQueued', { name: who })} onEnd={() => run(undefined, { what: 'extra_turn', who: seat, remove: true, index: k })} />)}
      <Text style={styles.hint}>{tw('byHand.skipNext')}</Text>
      <ChipRow>
        {SKIP_KINDS.map((s) => <Chip key={s} label={tw(`byHand.skip.${s}`)} onPress={() => run(undefined, { what: 'skip', who: seat, step: s })} />)}
      </ChipRow>
      {skips.map((s, k) => <EndLine key={`s${k}`} text={tw('byHand.skips', { what: tw(`byHand.skip.${s.what}`) })} onEnd={() => run(undefined, { what: 'skip', who: seat, step: s.what as SkipWhat, remove: true })} />)}

      {pEffects.length || orders.length ? <SectionLabel>{tw('byHand.effects')}</SectionLabel> : null}
      {pEffects.map((e) => <EndLine key={`p${e.seq}`} text={[effectWords(e), e.source ? tw('byHand.from', { name: e.source }) : '', untilText(e.until)].filter(Boolean).join(' · ')} onEnd={() => run(undefined, { what: 'end_player_effect', seq: e.seq })} />)}
      {orders.map(([key, o]) => (
        <View key={key} style={styles.endLine}>
          <Text style={styles.lineText}>{tw('byHand.order', { what: key.split('|')[0].replace(/_/g, ' '), order: o.order.map((x) => (state.cards[x] ? nameOf(state, x) : x)).join(' → ') })}</Text>
          <Chip label={tw('byHand.askAgain')} onPress={() => run(undefined, { what: 'forget_order', key })} />
        </View>
      ))}

      {commanders.length ? <SectionLabel>{tw('byHand.commanderTax')}</SectionLabel> : null}
      {commanders.map((defId) => (
        <Stepper key={defId} label={`${state.defs[defId]?.name ?? ''} · ${tw('byHand.tax', { n: 2 * (p.commanderCasts[defId] ?? 0) })}`} value={p.commanderCasts[defId] ?? 0}
          onStep={(d) => { if (d < 0 && !(p.commanderCasts[defId] ?? 0)) return; run([{ type: 'commander_casts', seat, defId, delta: d }]); }} testID={`hand-tax-${defId}`} />
      ))}

      {seat === SEAT && (p.zones.hand.length || p.handShownTo?.length) ? (
        <>
          <SectionLabel>{tw('byHand.hand')}</SectionLabel>
          {/* ("Reveal my hand" is on your own life sheet, one tap nearer.) */}
          {/* "Show my hand to Ana": only to the players picked, until stopped; only the hand's owner can (game/validate.ts). */}
          <Text style={styles.hint}>{tw('byHand.showHandTo')}</Text>
          <ChipRow>
            {livePlayers(state).filter((x) => x.seat !== SEAT).map((x) => {
              const on = (p.handShownTo ?? []).includes(x.seat);
              const to = on ? (p.handShownTo ?? []).filter((s) => s !== x.seat) : [...(p.handShownTo ?? []), x.seat];
              return <Chip key={x.seat} label={on ? tw('byHand.handShownTo', { name: x.name }) : x.name} active={on} onPress={() => run([{ type: 'hand_shown', seat: SEAT, to }])} />;
            })}
          </ChipRow>
          {p.handShownTo?.length ? <SheetAction label={tw('byHand.stopShowingHand')} onPress={() => run([{ type: 'hand_shown', seat: SEAT, to: [] }])} /> : null}
        </>
      ) : seat !== SEAT ? <Text style={styles.hint}>{handViewers(state, seat).includes(SEAT) ? tw('byHand.theirHandShown', { name: p.name }) : tw('byHand.theirHand', { name: p.name })}</Text> : null}
    </Sheet>
  );
}

// ─── A stack item ─────────────────────────────────────────────────────────────

/** `id`: an item on the stack to fix; 'new': put something with no card on the stack. */
export function StackByHandSheet({ state, rules, id, onClose }: { state: TableState; rules: RulesControls; id: string | null; onClose: () => void }) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<Target[] | null>(null);
  useEffect(() => { setText(''); setPicked(null); }, [id]);
  if (!id) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const fix = (event: Parameters<RulesControls['act']>[0]) => { if (rules.act(event)) onClose(); };
  if (id === 'new') {
    return (
      <Sheet visible title={tw('byHand.newItem')} subtitle={tw('byHand.newItemHint')} onClose={onClose}>
        <TextInput value={text} onChangeText={setText} placeholder={tw('byHand.newItemPlaceholder')} placeholderTextColor={T.muted} style={styles.input} accessibilityLabel={tw('byHand.newItem')} testID="hand-new-item" multiline submitBehavior="blurAndSubmit" returnKeyType="done" />
        <SheetAction primary label={tw('byHand.putIt')} disabled={!text.trim()} onPress={() => fix({ kind: 'put_ability', seat: SEAT, text: text.trim() })} />
      </Sheet>
    );
  }
  const it = rules.snap.stack.items.find((x) => x.id === id);
  if (!it) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const slots = Object.keys(it.targets);
  const current = Object.values(it.targets).flat();
  const chosen = picked ?? current;
  const same = (a: Target, b: Target) => JSON.stringify(a) === JSON.stringify(b);
  const toggle = (t: Target) => setPicked(chosen.some((x) => same(x, t)) ? chosen.filter((x) => !same(x, t)) : [...chosen, t]);
  const permanents = state.players.flatMap((p) => p.zones.battlefield);
  const otherItems = rules.snap.stack.items.filter((x) => x.id !== id);
  const ids = [...livePlayers(state).map((p) => `p${p.seat}`), ...permanents, ...otherItems.map((x) => x.id)];
  const groups = choiceGroups(state, ids);
  const chip = (x: string) => {
    const item = otherItems.find((o) => o.id === x), seat = item || state.cards[x] ? null : Number(x.slice(1));
    const t: Target = item ? { stackId: x } : seat === null ? { iid: x } : { seat };
    return <Chip key={x} label={item ? tw('byHand.spellTarget', { name: item.text }) : seat === null ? nameOf(state, x) : playerName(state, seat)} active={chosen.some((c) => same(c, t))} onPress={() => toggle(t)} />;
  };
  // New targets go into the item's first slot (one slot is the usual case; with several, the first keeps them all).
  const save = () => fix({ kind: 'fix', seat: SEAT, event: { type: 'fix_targets', seat: SEAT, id, targets: { ...Object.fromEntries(slots.map((s) => [s, [] as Target[]])), [slots[0] ?? 't0']: chosen }, reason: 'targets changed by hand' } });
  return (
    <Sheet visible title={tw('byHand.stackTitle', { name: it.text })} subtitle={tw('byHand.logged')} onClose={onClose}>
      <SectionLabel>{tw('byHand.targets')}</SectionLabel>
      {/* Whose battlefield each is on, under its heading, as where the engine asks for a target. */}
      {groups ? groups.map((g) => <View key={g.key} testID={`target-group-${g.key}`}><GroupTitle title={g.title} n={g.ids.length} /><ChipRow>{g.ids.map(chip)}</ChipRow></View>) : <ChipRow>{ids.map(chip)}</ChipRow>}
      <SheetAction primary label={tw('byHand.saveTargets')} disabled={picked === null} onPress={save} />
      <SectionLabel>{tw('byHand.controller')}</SectionLabel>
      <ChipRow>
        {livePlayers(state).filter((p) => p.seat !== it.controller).map((p) => (
          <Chip key={p.seat} label={tw('byHand.giveTo', { name: playerName(state, p.seat) })} onPress={() => fix({ kind: 'fix', seat: SEAT, event: { type: 'fix_controller', seat: SEAT, id, controller: p.seat, reason: 'given by hand' } })} />
        ))}
      </ChipRow>
    </Sheet>
  );
}

const createStyles = tableStyles((T) => ({
  iconRow: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 6 },
  iconChip: { width: 84, minHeight: 62, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 4, padding: 6, borderRadius: 10, backgroundColor: T.raised, borderWidth: 1, borderColor: T.line },
  iconChipActive: { backgroundColor: T.accent, borderColor: T.accent },
  iconChipText: { fontFamily: T.fontMedium, color: T.text, fontSize: 11, textAlign: 'center' as const },
  onAccent: { color: T.onAccent },
  pressed: { opacity: 0.6 },
  stepRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, minHeight: 44 },
  stepLabel: { flex: 1, fontFamily: T.fontMedium, color: T.text, fontSize: 14 },
  stepBtn: { minWidth: 40, height: 38, borderRadius: 8, backgroundColor: T.raised, alignItems: 'center' as const, justifyContent: 'center' as const, borderWidth: 1, borderColor: T.line, paddingHorizontal: 6 },
  stepText: { fontFamily: T.fontMedium, color: T.text, fontSize: 17 },
  stepValue: { minWidth: 34, textAlign: 'center' as const, fontFamily: T.fontNumber, color: T.text, fontSize: 18 },
  endLine: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: T.line },
  endBtn: { width: 36, height: 36, borderRadius: 8, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: T.raised },
  lineText: { flex: 1, fontFamily: T.font, color: T.text, fontSize: 14 },
  hint: { fontFamily: T.font, color: T.muted, fontSize: 13 },
  inputRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8 },
  input: { minHeight: 42, borderRadius: 8, paddingHorizontal: 10, backgroundColor: T.bg, color: T.text, fontFamily: T.font, fontSize: 15, borderWidth: 1, borderColor: T.line },
  pipRow: { flexDirection: 'row' as const, gap: 12, paddingVertical: 4 },
}));
