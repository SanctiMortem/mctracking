/**
 * Virtual table — the focus panel: one card shown large at the bottom of the table, its buttons under it by the
 * thumb (Gabo, 2026-12-24), while the table above stays live (pan, zoom, drag). A tap outside closes it.
 *
 * Swipe the card left or right, or use the arrows, to step through the
 * cards next to it: your hand in order, a battlefield, a graveyard.
 * The buttons are the few things you do most with a card in that zone;
 * "More" opens the full card menu.
 */
import { Feather } from '@expo/vector-icons';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type GestureResponderEvent, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';

import { commanderTax, locate, type TableEvent, type TableState, type ZoneId } from '@/game';
import { shownDef } from '@/game/faceDown';
import { tw } from './words';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { castFromHand } from './castFromHand';
import { handIn } from './handOrder';
import { type HandOrder, useHandOrderChoice } from './handOrderChoice';
import { BoardCard, CARD_RATIO, faceOf, otherSide } from './BoardCard';
import { ManaText } from './ManaText';
import { MANA_FONT, splitGlyph } from './cardIcons';
import { tableStyles, useTableColors } from './Sheet';
import { zoneName } from './TableSheets';
import { actionWords, hintWords } from './actionWords';
import { LinkedCards, LinkHolderLine } from './LinkedCards';
import { faceDownTitle, lookUnder, seesFace, withoutName } from './linked';
import type { SourcedLine } from './layered';
import { NotKnownLine } from './NotKnownLine';
import { SourcedLines } from './SourcedLines';
import { Foot, type Lift, useFoot } from './foot';
import { Z } from './layers';
import { TAP_MOVE, useOutside } from './outside';
import { actionIcon, buttonLabel } from './focusActions';
import { layoutOf } from '@/rules/engine/halves';

type Dispatch = (e: TableEvent | TableEvent[] | null) => boolean;

interface Props {
  /** How far the event line lifts it (foot.ts). */
  lift?: Lift;
  state: TableState;
  iid: string;
  mySeat: number;
  /** Mulligan: nothing can be played yet. */
  locked: boolean;
  /** Height the panel may take; the card is sized to fit it. */
  maxHeight: number;
  dispatch: Dispatch;
  onFocus: (iid: string | null) => void;
  onMore: (iid: string) => void;
  onCounters: (iid: string) => void;
  /** Power / toughness breakdown of a permanent ("printed 1/1", "+2/+2 from 2 +1/+1 counters", "= 3/3"). */
  ptLines?: (iid: string) => string[] | null;
  /** Its keywords and counters, each on a line: "♥ Lifelink · from Witch's Clinic · until end of turn". */
  iconLines?: (iid: string) => string[];
  /** Rules engine on: "Cast" / "Play land" for a card in hand or the command zone, in place of moving it by hand (that's in More). */
  engineMain?: (iid: string) => { label: string; hint?: string; disabled?: string; onPress: () => void } | null;
  /** Rules engine on: "By hand…" for any card shown (anyone's, ByHandSheet.tsx), for what the engine missed. */
  onByHand?: (iid: string) => void;
  /** Rules engine on: its other actions as buttons (Turn face up, Unlock, Equip, Crew…; in a graveyard or exile all of them, before the by-hand moves). A-16, focusActions.ts. */
  engineMore?: (iid: string) => { label: string; hint?: string; disabled?: string; onPress: () => void }[];
  /** Rules engine on, a permanent: does its menu hold anything (More is not there when it doesn't)? Without it, it always does. */
  hasMore?: (iid: string) => boolean;
  /** Show a card large on top (CardPeek): a linked card (the hideaway card under it, the cards exiled with it). */
  onPeek?: (iid: string) => void;
  /** The picture was tapped: read this card large (CardPeek), the side shown here first. */
  onRead?: (iid: string, turned: boolean) => void;
  /** What it is now against the printed card, each difference with its cause (layers, statics, control, token maker). */
  sourced?: (iid: string) => SourcedLine[];
  /** Rules engine on: the engine can't run (all of) this card, so the players do it by hand. */
  notKnown?: (iid: string) => boolean;
  /** Landscape: the card, its details and its buttons side by side. */
  wide?: boolean;
  /** How much of the table it covers, for the camera to keep the card's own spot in sight. */
  onHeight?: (h: number) => void;
}

const KEEP_ON_CARD = { keepOnCard: true };
const ACTIVATE = [{ name: 'activate' }];
/** One row of buttons with its gap. */
const ROW_H = 50;
/** Below this the card can't be read. */
const MIN_CARD_H = 170;
/** Longer words than this don't fit half the width. */
const LONG_LABEL = 34;
/** Three of these fit side by side. */
const SHORT_LABEL = 12;

/** The cards you step through from this one, in the order you see them. */
function siblings(state: TableState, seat: number, zone: ZoneId, mySeat: number, order: HandOrder): string[] {
  const ids = state.players[seat]?.zones[zone] ?? [];
  if (zone === 'graveyard' || zone === 'exile') return [...ids].reverse();
  if (zone === 'hand' && seat === mySeat) return handIn(order, state, ids);
  return ids;
}

interface Action {
  label: string;
  icon: keyof typeof Feather.glyphMap;
  primary?: boolean;
  danger?: boolean;
  hint?: string;
  /** Greyed: the engine says it can't be done now (the hint says why). */
  disabled?: boolean;
  run: () => void;
}

/** The permanent is a copy only until end of turn (a copy effect with that duration, 707.2 / 611.2). */
export function copyEndsThisTurn(state: TableState, iid: string): boolean {
  const effects = (state.rules as { overlay?: { effects?: { kind: string; iid: string; until?: string }[] } } | undefined)?.overlay?.effects ?? [];
  return effects.some((e) => e.kind === 'copy' && e.iid === iid && e.until === 'end_of_turn');
}

export function FocusPanel({ lift, state, iid, mySeat, locked, maxHeight, dispatch, onFocus, onMore, onCounters, ptLines, iconLines, engineMain, onByHand, engineMore, hasMore, onPeek, onRead, sourced, notKnown, wide = false, onHeight }: Props) {
  const foot = useFoot(lift);
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  const { width: screenW } = useWindowDimensions();
  // A tap on another card shows that one here; any other tap outside closes it (outside.ts).
  const outside = useOutside('card', true, () => onFocus(null), KEEP_ON_CARD);

  const card = state.cards[iid];
  const loc = locate(state, iid);
  const order = useHandOrderChoice();
  const list = useMemo(() => (loc ? siblings(state, loc.seat, loc.zone, mySeat, order) : []), [state, loc?.seat, loc?.zone, mySeat, order]); // eslint-disable-line react-hooks/exhaustive-deps
  const index = list.indexOf(iid);

  const stepRef = useRef((_d: number) => {});
  stepRef.current = (d: number) => {
    if (list.length < 2) return;
    onFocus(list[(index + d + list.length) % list.length]);
  };
  const step = useCallback((d: number) => stepRef.current(d), []);

  // Swipe the big card left or right to step. Horizontal only.
  const swipe = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-14, 14])
        .failOffsetY([-20, 20])
        .onEnd((e) => {
          if (e.translationX < -40) runOnJS(step)(1);
          else if (e.translationX > 40) runOnJS(step)(-1);
        }),
    [step],
  );

  // Reading the other side of a double-faced card: only here, nothing changes in the game.
  const [turned, setTurned] = useState(false);
  useEffect(() => setTurned(false), [iid]);
  /** Where a finger came down on the picture. */
  const down = useRef({ x: 0, y: 0 });

  if (!card || !loc) return null;
  // A copy (707.2) is drawn as what it copies; what it really is stays readable below its name.
  const def = shownDef(state, card);
  const realName = card.copyOf && def?.id === card.copyOf ? state.defs[card.defId]?.name : undefined;
  // "Until end of turn" (Scion of the Ur-Dragon): the copy effect's own duration, from the engine's overlay.
  const copyUntilEot = !!realName && copyEndsThisTurn(state, iid);
  const mine = loc.seat === mySeat;
  const casting = loc.zone === 'hand' && castFromHand(state, loc.seat).has(iid);
  // Never show another player's hidden card.
  // (A face-down card: whoever the view lets look at it, its controller, or a hideaway card's permanent's controller, 702.75a.)
  const hidden = loc.zone === 'hand' || loc.zone === 'library' ? !mine : !!card.faceDown && !seesFace(state, iid, mySeat);
  const back = hidden ? null : otherSide(def, card.faceIndex);
  const side = turned && back !== null ? back : card.faceIndex;
  const face = faceOf(def, side);
  // 708.2: on the battlefield a face-down card is a 2/2 everyone sees: its size, counters and what is on it are public,
  // only the face is not. Its own name never gets into those lines.
  const onField = loc.zone === 'battlefield';
  const open = !hidden || onField;
  const safe = (l: string) => (hidden ? withoutName(state, iid, mySeat, l) : l);
  const safeLines = (ls: SourcedLine[]) => (hidden ? ls.map((l) => ({ ...l, text: safe(l.text), sources: l.sources.map((x) => ({ ...x, name: safe(x.name) })) })) : ls);
  const owner = state.players[loc.seat]?.name ?? '';
  const title = hidden ? (onField ? faceDownTitle(state, iid) : tw('card.hidden')) : face.name;
  // A tap on the picture reads the card large. A card hidden here opens only where the large view hides it too.
  const read = onRead && (!hidden || !seesFace(state, iid, mySeat)) ? () => onRead(iid, turned && back !== null) : null;
  // (A Room's locked doors are buttons of their own on the picture: one button around them would hide them from a screen reader.)
  const doorsShut = onField && !hidden && layoutOf(def) === 'room' && [0, 1].some((d) => card.chosen?.[`door${d}`] !== '1');
  // On the view that was there already, not a Pressable around it: opening a card draws nothing more. A swipe takes the touch over.
  const tapPicture = read ? {
    testID: 'focus-picture',
    accessible: !doorsShut,
    accessibilityRole: 'imagebutton' as const,
    accessibilityLabel: tw('card.read', { name: title }),
    accessibilityActions: ACTIVATE,
    onAccessibilityAction: read,
    onStartShouldSetResponder: () => true,
    onResponderGrant: (e: GestureResponderEvent) => { down.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }; },
    onResponderRelease: (e: GestureResponderEvent) => { if (Math.hypot(e.nativeEvent.pageX - down.current.x, e.nativeEvent.pageY - down.current.y) <= TAP_MOVE) read(); },
  } : null;

  const move = (to: ZoneId) => {
    if (dispatch({ type: 'move', seat: mySeat, iids: [iid], to })) onFocus(null);
  };

  const actions: Action[] = [];
  const last: Action[] = [];
  // The engine's other buttons (A-16): named by what they do, greyed with why when not now.
  const more = mine && !locked && engineMore ? engineMore(iid) : [];
  const pushMore = (primaryFirst = false) => more.forEach((m, k) => actions.push({ label: buttonLabel(m), icon: actionIcon(m.label), primary: primaryFirst && k === 0 && !m.disabled, hint: hintWords(m.disabled), disabled: !!m.disabled, run: () => { if (!m.disabled) { m.onPress(); onFocus(null); } } }));
  if (mine && !locked) {
    switch (loc.zone) {
      case 'hand': {
        // (Being cast: nothing to do with it here until it resolves; the title line says where it is.)
        if (casting) break;
        const main = engineMain ? engineMain(iid) : undefined;
        if (main) actions.push({ label: actionWords(main.label), icon: 'play', primary: true, disabled: !!main.disabled, hint: hintWords(main.disabled), run: () => { if (!main.disabled) { main.onPress(); onFocus(null); } } });
        else if (main === undefined) actions.push({ label: tw('card.play'), icon: 'play', primary: true, run: () => move('battlefield') });
        pushMore();
        // By hand and not undone by a second tap: last, away from Cast (UX-07).
        last.push({ label: tw('card.discard'), icon: 'trash-2', danger: true, run: () => move('graveyard') });
        break;
      }
      case 'battlefield': {
        // Rules engine on: the card's {T} ability first (Fabled Passage's search, a dork's mana), so tapping
        // it isn't a plain tap that leaves the ability to be done by hand.
        const main = engineMain ? engineMain(iid) : undefined;
        if (main) actions.push({ label: actionWords(main.label), icon: 'play', primary: true, disabled: !!main.disabled, hint: hintWords(main.disabled), run: () => { if (!main.disabled) { main.onPress(); onFocus(null); } } });
        pushMore();
        actions.push({
          label: tw(card.tapped ? 'card.untap' : main ? 'card.justTap' : 'card.tap'),
          icon: 'rotate-cw',
          // (Not gold when the card has an ability the rules can run: tapping it by hand gives nothing.)
          primary: !main && !more.some((m) => !m.disabled),
          run: () => dispatch({ type: 'tap', seat: mySeat, iids: [iid], tapped: !card.tapped }),
        });
        actions.push({ label: tw('card.counters'), icon: 'plus-circle', run: () => onCounters(iid) });
        break;
      }
      case 'command': {
        const tax = commanderTax(state, mySeat, card.defId);
        const main = engineMain ? engineMain(iid) : undefined;
        if (main) actions.push({ label: actionWords(main.label), icon: 'play', primary: true, disabled: !!main.disabled, hint: hintWords(main.disabled) ?? (tax > 0 ? tw('card.tax', { n: tax }) : undefined), run: () => { if (!main.disabled) { main.onPress(); onFocus(null); } } });
        else if (main === undefined) actions.push({ label: tw('card.cast'), icon: 'play', primary: true, hint: tax > 0 ? tw('card.tax', { n: tax }) : undefined, run: () => move('battlefield') });
        pushMore();
        break;
      }
      case 'graveyard':
      case 'exile':
        // The rules first (flashback, escape, unearth, a card you may play), then the moves by hand that skip them.
        pushMore(true);
        actions.push({ label: tw('card.toHand'), icon: 'corner-down-left', primary: !more.some((m) => !m.disabled), run: () => move('hand') });
        actions.push({ label: tw('card.toBattlefield'), icon: 'play', run: () => move('battlefield') });
        break;
      default:
        break;
    }
  }
  // Hideaway (702.75a): the card hidden under it, one tap away for whoever controls the permanent now
  // (a stolen one too).
  const under = loc.zone === 'battlefield' && onPeek ? lookUnder(state, iid, mySeat) : null;
  if (under) actions.splice(actions[0]?.primary && actions[0].icon === 'play' ? 1 : 0, 0, { label: tw('linked.look'), icon: 'eye', hint: tw('linked.onlyYou'), run: () => onPeek!(under) });

  // What can't be done now is never gold (it looked ready), and its reason gets two lines (UX-13).
  const row = (a: Action, width: object) => {
    const gold = !!a.primary && !a.disabled;
    const words = `${a.label}${a.hint ? ` · ${a.hint}` : ''}`;
    return (
      <Pressable key={a.label} onPress={a.run} accessibilityRole="button" accessibilityLabel={words} accessibilityState={{ disabled: !!a.disabled }}
        style={({ pressed }) => [styles.action, width, gold && styles.actionPrimary, pressed && styles.pressed]}>
        {three && screenW < 360 && a !== main ? null : <Feather name={a.icon} size={15} color={gold ? T.onAccent : a.disabled ? T.muted : a.danger ? T.danger : T.text} />}
        {a.disabled && a.hint ? (
          // Why not, on lines of its own: after a long ability it was the part that got cut.
          <View style={{ flexShrink: 1 }}>
            <ManaText style={[styles.actionText, { color: T.muted }]} numberOfLines={1}>{a.label}</ManaText>
            <ManaText style={[styles.actionText, { color: T.muted, fontSize: 12 }]} numberOfLines={3} testID="action-why">{a.hint}</ManaText>
          </View>
        ) : (<ManaText style={[styles.actionText, gold && styles.actionTextPrimary, a.disabled && { color: T.muted }, a.danger && { color: T.danger }]} numberOfLines={2}>{words}</ManaText>)}
      </Pressable>
    );
  };

  // The one gold action goes last, the whole width, right above the bar: where the thumb rests. The others in pairs above it.
  const main = actions.find((a) => a.primary);
  const others = [...actions.filter((a) => a !== main), ...(mine && !hidden && (!hasMore || hasMore(iid)) ? [{ label: tw('card.more'), icon: 'more-horizontal' as const, run: () => onMore(iid) }] : [])];
  const hand = onByHand && open && !locked;
  const count = others.length + last.length + (hand ? 1 : 0);
  // Three short ones (Counters, More, By hand…) share a row.
  const three = !wide && count === 3 && [...others, ...last].every((a) => a.label.length <= SHORT_LABEL && !a.hint);
  const rows = (main ? 1 : 0) + (three ? 1 : Math.ceil(count / 2));
  // Portrait: the card takes what the buttons leave (at most half the screen's width); the buttons scroll when there are many.
  const buttonsMax = Math.max(2.5 * ROW_H, maxHeight - MIN_CARD_H - 32);
  // On a short phone the card gives way, never the main button: with MIN_CARD_H and two rows the panel ran under the bottom bar.
  const cardH = wide ? Math.min(maxHeight - 20, 420) : Math.min(420, Math.max(120, maxHeight - Math.min(rows * ROW_H, buttonsMax) - 32));
  const cardW = Math.min(cardH / CARD_RATIO, wide ? screenW * 0.3 : Math.min(screenW * 0.48, 300));

  const cell = wide ? styles.cellFull : three ? styles.cellThird : styles.cell;
  const buttons = (
    // (Upside down on purpose: a screen reader meets the main action first. It never scrolls away.)
    <View style={[styles.actions, wide ? styles.buttonsWide : { maxHeight: buttonsMax }]} testID="focus-actions">
      {main ? row(main, styles.main) : null}
      <ScrollView style={styles.buttons} showsVerticalScrollIndicator={false}>
        <View style={styles.pairs}>
          {others.map((a) => row(a, a.label.length + (a.hint?.length ?? 0) > LONG_LABEL ? styles.cellFull : cell))}
          {hand ? (
            <Pressable onPress={() => onByHand!(iid)} accessibilityRole="button" testID="focus-by-hand" style={({ pressed }) => [styles.action, cell, pressed && styles.pressed]}>
              {three && screenW < 360 ? null : <Feather name="tool" size={15} color={T.text} />}
              <Text style={styles.actionText}>{tw('byHand.menu')}</Text>
            </Pressable>
          ) : null}
          {last.map((a) => row(a, cell))}
        </View>
      </ScrollView>
    </View>
  );

  return (
    // At the bottom of the table, above the bar: the card on top, its buttons by the thumb, the battlefield above it all.
    <Foot style={[styles.panel, wide && styles.panelWide, { maxHeight }, foot]} testID="focus-panel" onLayout={(e) => onHeight?.(e.nativeEvent.layout.height)} {...outside}>
      <View style={[styles.top, wide && styles.topWide, { height: cardW * CARD_RATIO }]} testID="focus-top">
        <GestureDetector gesture={swipe}>
          <View style={{ width: cardW, height: cardW * CARD_RATIO }} {...tapPicture}>
            {hidden ? (
              <BoardCard def={undefined} card={{ ...card, faceDown: true }} width={cardW} />
            ) : (
              <BoardCard def={def} card={side === card.faceIndex ? card : { ...card, faceIndex: side }} width={cardW} large peek doors={loc.zone === 'battlefield'} />
            )}
          </View>
        </GestureDetector>

        <ScrollView style={styles.side} contentContainerStyle={styles.sideContent} showsVerticalScrollIndicator={false} testID="focus-side">
          <View style={styles.header}>
            <View style={styles.titleBlock}>
              <Text style={styles.name} numberOfLines={2}>{title}</Text>
              <Text style={styles.where} numberOfLines={2}>
                {mine ? '' : `${owner} · `}
                {casting ? tw('sr.onStack') : zoneName(loc.zone)}
                {list.length > 1 && index >= 0 ? ` · ${tw('card.nOf', { n: index + 1, total: list.length })}` : ''}
                {card.tapped ? ` · ${tw('card.tapped')}` : ''}
              </Text>
              {/* 903.8: what it costs them more to cast it again (yours is on the Cast button). */}
              {!mine && loc.zone === 'command' && commanderTax(state, loc.seat, card.defId) > 0 ? <Text style={styles.where} testID="focus-tax">{tw('card.tax', { n: commanderTax(state, loc.seat, card.defId) })}</Text> : null}
              {realName && !hidden ? <Text style={styles.where} numberOfLines={2}>{tw(copyUntilEot ? 'copy.untilEot' : 'copy.really', { name: realName })}</Text> : null}
            </View>
            <Pressable onPress={() => onFocus(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel={tw('common.close')} style={styles.close}>
              <Feather name="x" size={20} color={T.text} />
            </Pressable>
          </View>

          {!hidden && face.typeLine ? <Text style={styles.type} numberOfLines={2}>{face.typeLine}</Text> : null}

          {back !== null ? (
            <Pressable onPress={() => setTurned((v) => !v)} hitSlop={6} accessibilityRole="button" testID="focus-other-side" style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
              <Feather name="repeat" size={15} color={T.text} />
              <Text style={styles.actionText}>{tw(turned ? 'sc.thisSide' : 'sc.otherSide')}</Text>
            </Pressable>
          ) : null}

          {!hidden && notKnown?.(iid) ? <NotKnownLine /> : null}
          {onField && sourced ? <SourcedLines lines={safeLines(sourced(iid))} onSource={(x) => onFocus(x)} /> : null}
          {loc.zone === 'battlefield' && onPeek ? <LinkedCards state={state} host={iid} viewer={mySeat} onOpen={onPeek} /> : null}
          {loc.zone === 'exile' ? <LinkHolderLine state={state} iid={iid} viewer={mySeat} onHost={(h) => onFocus(h)} /> : null}

          {onField && ptLines?.(iid)?.length ? (
            <View style={styles.pt} accessibilityLabel={tw('card.pt')}>
              <Text style={styles.ptTitle}>{tw('card.pt')}</Text>
              {ptLines(iid)!.map(safe).map((l, i) => <Text key={i} style={l.startsWith('=') ? styles.ptTotal : styles.ptLine}>{l}</Text>)}
            </View>
          ) : null}

          {open && iconLines?.(iid)?.length ? (
            <View style={styles.pt} accessibilityLabel={tw('card.keywords')}>
              <Text style={styles.ptTitle}>{tw('card.keywords')}</Text>
              {iconLines(iid).map(safe).map((l, i) => {
                const { glyph, rest } = splitGlyph(l);
                if (!glyph) return <ManaText key={i} style={styles.ptLine}>{rest}</ManaText>;
                return <Text key={i} style={styles.ptLine}><Text style={{ fontFamily: MANA_FONT }}>{glyph}</Text>{rest.includes('{') ? <ManaText style={styles.ptLine}>{rest}</ManaText> : rest}</Text>;
              })}
            </View>
          ) : null}

          {list.length > 1 ? (
            <View style={styles.stepper}>
              <Pressable onPress={() => step(-1)} hitSlop={6} accessibilityRole="button" accessibilityLabel={tw('card.previous')} style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}>
                <Feather name="chevron-left" size={22} color={T.text} />
              </Pressable>
              <Pressable onPress={() => step(1)} hitSlop={6} accessibilityRole="button" accessibilityLabel={tw('card.next')} style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}>
                <Feather name="chevron-right" size={22} color={T.text} />
              </Pressable>
            </View>
          ) : null}
        </ScrollView>
      </View>
      {buttons}
    </Foot>
  );
}

const createStyles = tableStyles((T) => ({
  panel: {
    position: 'absolute' as const,
    bottom: 0,
    left: 0,
    right: 0,
    gap: 10,
    padding: 10,
    backgroundColor: T.panel,
    borderTopWidth: 1,
    borderTopColor: T.line,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    zIndex: Z.details,
  },
  panelWide: { flexDirection: 'row' as const },
  top: { flexDirection: 'row' as const, gap: 12 },
  topWide: { flex: 1 },
  buttons: { flexGrow: 0, flexShrink: 1 },
  buttonsWide: { width: '38%' as const },
  main: { flexShrink: 0, justifyContent: 'center' as const },
  pairs: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 6 },
  cellThird: { flexBasis: '30%' as const, flexGrow: 1, paddingHorizontal: 8 },
  cell: { flexBasis: '48%' as const, flexGrow: 1 },
  cellFull: { flexBasis: '100%' as const, flexGrow: 1 },
  side: { flex: 1, minWidth: 0 },
  sideContent: { gap: 8, flexGrow: 1 },
  header: { flexDirection: 'row' as const, alignItems: 'flex-start' as const, gap: 6 },
  titleBlock: { flex: 1, minWidth: 0 },
  name: { fontFamily: T.fontTitle, color: T.text, fontSize: 16 },
  where: { fontFamily: T.fontMedium, color: T.accent, fontSize: 12, marginTop: 2 },
  type: { fontFamily: T.font, color: T.muted, fontSize: 12 },
  close: { width: 44, height: 44, marginTop: -8, marginRight: -6, alignItems: 'center' as const, justifyContent: 'center' as const },
  actions: { gap: 6, flexDirection: 'column-reverse' as const },
  pt: { gap: 1, paddingVertical: 4, paddingHorizontal: 8, borderRadius: 8, backgroundColor: T.raised },
  ptTitle: { fontFamily: T.fontMedium, color: T.muted, fontSize: 11 },
  ptLine: { fontFamily: T.font, color: T.text, fontSize: 12 },
  ptTotal: { fontFamily: T.fontTitle, color: T.accent, fontSize: 14 },
  action: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    minHeight: 44,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: T.raised,
  },
  actionPrimary: { backgroundColor: T.accent },
  actionText: { fontFamily: T.fontMedium, color: T.text, fontSize: 13, flexShrink: 1 },
  actionTextPrimary: { color: T.onAccent },
  pressed: { opacity: 0.6 },
  stepper: { flexDirection: 'row' as const, gap: 6, marginTop: 'auto' as const },
  stepBtn: {
    flex: 1,
    height: 40,
    borderRadius: 8,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderWidth: 1,
    borderColor: T.line,
  },
}));
