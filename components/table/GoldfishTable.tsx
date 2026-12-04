/**
 * Virtual table, Phase 1 — solo goldfish board (docs/VIRTUAL_TABLE_PLAN.md).
 *
 * Portrait layout, tablet first, phone playable:
 *   top bar (turn, life, poison, undo) → tools → battlefield → piles → hand.
 * Tap a battlefield card to tap it, long-press for its menu, drag to move it.
 */
import { Feather } from '@expo/vector-icons';
import { memo, type ReactNode, useCallback, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  CARD_WIDTH,
  commanderTax,
  diceEvent,
  discardRandomEvent,
  locate,
  mulliganEvent,
  shuffleEvent,
  snapPosition,
  type CardInstance,
  type TableDeck,
  type TableEvent,
  type TableState,
  type ZoneId,
} from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';

import { BoardCard, CardBack, CARD_RATIO } from './BoardCard';
import { FocusPanel } from './FocusPanel';
import { type Camera, TableViewport, useCamera } from './TableCamera';
import { cardOrigin, CARD_H_FRAC, CARD_W, layoutTable, type MatRect, type TableLayout } from './tableLayout';
import { DragProvider, DraggableCard, type Drop, type DropZone, useDrag } from './DragLayer';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { SheetAction, Sheet, tableStyles, useTableColors } from './Sheet';
import {
  CardMenu,
  CountersSheet,
  DiceSheet,
  LogSheet,
  LookTop,
  NumberPrompt,
  TokenSheet,
  type TokenResult,
  ZoneBrowser,
} from './TableSheets';

const SEAT = 0;

const ATTACHABLE = /\b(Aura|Equipment|Fortification)\b/;

type SheetState =
  | { kind: 'none' }
  | { kind: 'card'; iid: string }
  | { kind: 'zone'; zone: ZoneId }
  | { kind: 'library' }
  | { kind: 'look'; count: number }
  | { kind: 'number'; title: string; initial: number; max: number; onConfirm: (n: number) => void }
  | { kind: 'counters'; iid: string }
  | { kind: 'tokens' }
  | { kind: 'dice' }
  | { kind: 'log' }
  | { kind: 'shuffle-prompt' }
  | { kind: 'menu' };

interface Props {
  deck: TableDeck;
  playerName: string;
  onExit: () => void;
  searchTokens: (q: string) => Promise<TokenResult[]>;
}

export function GoldfishTable({ deck, playerName, onExit, searchTokens }: Props) {
  const styles = useThemedStyles(createStyles);
  const game = useGoldfish(deck, playerName);
  const { state, dispatch } = game;
  const [sheet, setSheet] = useState<SheetState>({ kind: 'none' });
  const [attachFrom, setAttachFrom] = useState<string | null>(null);
  const [bottomPicks, setBottomPicks] = useState<string[]>([]);
  const [lastRoll, setLastRoll] = useState<string | null>(null);
  const close = useCallback(() => setSheet({ kind: 'none' }), []);

  const commanderDefIds = useMemo(() => new Set(deck.commanders.map((c) => c.id)), [deck]);
  const me = state.players[SEAT];
  const mulligan = state.phase === 'mulligan';
  const choosingBottom = mulligan && me.kept && me.toBottom > 0;

  // ── Table and camera ─────────────────────────────────────────────────────
  const seatKey = state.players.map((p) => p.seat).join(',');
  const table = useMemo(
    () => layoutTable(seatKey.split(',').map(Number), SEAT),
    [seatKey],
  );
  const myMat = table.mats.find((m) => m.seat === SEAT)!;
  const camera = useCamera(table);

  // ── Drops ────────────────────────────────────────────────────────────────
  const onDrop = useCallback(
    (drop: Drop) => {
      if (!drop.zone) return;
      const loc = locate(state, drop.iid);
      const card = state.cards[drop.iid];
      if (!loc || !card) return;

      if (drop.zone !== 'battlefield') {
        if (drop.zone === loc.zone) return;
        dispatch({ type: 'move', seat: SEAT, iids: [drop.iid], to: drop.zone as ZoneId, where: 'top' });
        return;
      }

      // The battlefield zone is the whole table view: turn the finger's
      // position into a spot on my mat through the camera.
      const rect = drop.rect!;
      const world = camera.toWorld(drop.x - rect.x, drop.y - rect.y);
      const fx = (world.x - myMat.x) / myMat.width;
      const fy = (world.y - myMat.y) / myMat.height;
      // Dropped onto another card: an aura or equipment attaches to it.
      const def = state.defs[card.defId];
      if (def?.typeLine && ATTACHABLE.test(def.typeLine)) {
        const target = me.zones.battlefield.find((id) => {
          const c = state.cards[id];
          if (id === drop.iid || !c.pos || c.attachedTo) return false;
          return fx >= c.pos.x && fx <= c.pos.x + CARD_WIDTH && fy >= c.pos.y && fy <= c.pos.y + CARD_H_FRAC;
        });
        if (target) {
          const events: TableEvent[] = [];
          if (loc.zone !== 'battlefield') events.push({ type: 'move', seat: SEAT, iids: [drop.iid], to: 'battlefield' });
          events.push({ type: 'attach', seat: SEAT, iid: drop.iid, to: target });
          dispatch(events);
          return;
        }
      }

      const pos = snapPosition({ x: fx - CARD_WIDTH / 2, y: fy - CARD_H_FRAC / 2 });
      if (loc.zone === 'battlefield') {
        const events: TableEvent[] = [];
        if (card.attachedTo) events.push({ type: 'attach', seat: SEAT, iid: drop.iid, to: null });
        events.push({ type: 'arrange', seat: SEAT, iid: drop.iid, pos });
        dispatch(events);
      } else {
        dispatch({ type: 'move', seat: SEAT, iids: [drop.iid], to: 'battlefield', positions: [pos] });
      }
    },
    [state, me, dispatch, camera, myMat],
  );

  const lookup = useCallback(
    (iid: string) => {
      const card = state.cards[iid];
      return { card, def: card ? state.defs[card.defId] : undefined };
    },
    [state],
  );

  // ── Card taps ────────────────────────────────────────────────────────────
  // Read through refs so the callbacks stay the same and cards that did not
  // change skip re-rendering.
  const stateRef = useRef(state);
  stateRef.current = state;
  const attachFromRef = useRef(attachFrom);
  attachFromRef.current = attachFrom;
  const onBattlefieldTap = useCallback(
    (iid: string) => {
      const from = attachFromRef.current;
      if (from) {
        if (iid !== from) dispatch({ type: 'attach', seat: SEAT, iid: from, to: iid });
        setAttachFrom(null);
        return;
      }
      const c = stateRef.current.cards[iid];
      if (c) dispatch({ type: 'tap', seat: SEAT, iids: [iid], tapped: !c.tapped });
    },
    [dispatch],
  );
  const openCard = useCallback((iid: string) => setSheet({ kind: 'card', iid }), []);
  // The card shown large at the top of the table (FocusPanel).
  const [focus, setFocus] = useState<string | null>(null);
  const focusCard = useCallback((iid: string) => setFocus(iid), []);
  const [tableH, setTableH] = useState(0);
  const onHandTap = useCallback(
    (iid: string) => {
      if (choosingBottom) {
        setBottomPicks((p) => (p.includes(iid) ? p.filter((x) => x !== iid) : p.length < me.toBottom ? [...p, iid] : p));
        return;
      }
      focusCard(iid);
    },
    [choosingBottom, me.toBottom, focusCard],
  );

  // ── Library tools ────────────────────────────────────────────────────────
  const libSize = me.zones.library.length;
  const askNumber = (title: string, initial: number, onConfirm: (n: number) => void) =>
    setSheet({ kind: 'number', title, initial, max: libSize, onConfirm });

  const roll = (sides: number) => {
    const e = diceEvent(SEAT, sides);
    if (e.type === 'dice') {
      dispatch(e);
      setLastRoll(sides === 2 ? (e.result === 1 ? 'Heads' : 'Tails') : `d${sides}: ${e.result}`);
    }
  };

  return (
    <DragProvider lookup={lookup} onDrop={onDrop}>
      <View style={styles.screen}>
        <TopBar
          state={state}
          deckName={deck.name}
          canUndo={game.canUndo}
          dispatch={dispatch}
          onUndo={game.undo}
          onExit={onExit}
          onMenu={() => setSheet({ kind: 'menu' })}
        />
        <ToolRow
          disabled={mulligan}
          onNextTurn={() => dispatch({ type: 'next_turn', seat: SEAT })}
          onUntap={() => dispatch({ type: 'untap_all', seat: SEAT })}
          onDraw={() => dispatch({ type: 'draw', seat: SEAT, count: 1 })}
          onTokens={() => setSheet({ kind: 'tokens' })}
          onDice={() => setSheet({ kind: 'dice' })}
          onLog={() => setSheet({ kind: 'log' })}
        />

        {attachFrom ? (
          <Banner
            text={`Tap the card to attach ${state.defs[state.cards[attachFrom]?.defId]?.name ?? 'it'} to`}
            action="Cancel"
            onAction={() => setAttachFrom(null)}
          />
        ) : null}

        <View style={styles.tableWrap} onLayout={(e) => setTableH(e.nativeEvent.layout.height)}>
          <Table state={state} table={table} camera={camera} focused={focus} onTap={onBattlefieldTap} onLongPress={focusCard} />
          {focus && tableH > 0 ? (
            <FocusPanel
              state={state}
              iid={focus}
              mySeat={SEAT}
              locked={mulligan}
              maxHeight={Math.max(180, tableH * 0.62)}
              dispatch={dispatch}
              onFocus={setFocus}
              onMore={openCard}
              onCounters={(iid) => setSheet({ kind: 'counters', iid })}
            />
          ) : null}
        </View>

        <PileRow
          state={state}
          commanderDefIds={commanderDefIds}
          onLibrary={() => setSheet({ kind: 'library' })}
          onZone={(zone) => setSheet({ kind: 'zone', zone })}
          onCommander={focusCard}
        />

        {mulligan ? (
          <MulliganBar
            mulligans={me.mulligans}
            kept={me.kept}
            toBottom={me.toBottom}
            picked={bottomPicks.length}
            onMulligan={() => dispatch(mulliganEvent(state, SEAT))}
            onKeep={() => dispatch({ type: 'keep', seat: SEAT })}
            onConfirmBottom={() => {
              if (dispatch({ type: 'move', seat: SEAT, iids: bottomPicks, to: 'library', where: 'bottom' })) {
                setBottomPicks([]);
              }
            }}
          />
        ) : null}

        <Hand
          state={state}
          picks={choosingBottom ? bottomPicks : null}
          draggable={!mulligan}
          focused={focus}
          onTap={onHandTap}
        />
      </View>

      {/* ── Sheets ── */}
      <CardMenu
        state={state}
        iid={sheet.kind === 'card' ? sheet.iid : null}
        commanderDefIds={commanderDefIds}
        dispatch={dispatch}
        onClose={close}
        onCounters={(iid) => setSheet({ kind: 'counters', iid })}
        onAttachPick={setAttachFrom}
      />
      <ZoneBrowser
        state={state}
        zone={sheet.kind === 'zone' ? sheet.zone : null}
        commanderDefIds={commanderDefIds}
        dispatch={dispatch}
        onClose={(movedFromLibrary) => setSheet(movedFromLibrary ? { kind: 'shuffle-prompt' } : { kind: 'none' })}
      />
      <LookTop state={state} count={sheet.kind === 'look' ? sheet.count : null} dispatch={dispatch} onClose={close} />
      <NumberPrompt prompt={sheet.kind === 'number' ? sheet : null} onClose={close} />
      <CountersSheet state={state} iid={sheet.kind === 'counters' ? sheet.iid : null} dispatch={dispatch} onClose={close} />
      <TokenSheet visible={sheet.kind === 'tokens'} onClose={close} dispatch={dispatch} searchTokens={searchTokens} />
      <DiceSheet visible={sheet.kind === 'dice'} last={lastRoll} onRoll={roll} onClose={close} />
      <LogSheet visible={sheet.kind === 'log'} log={game.log} onClose={close} />

      <Sheet visible={sheet.kind === 'library'} title="Library" subtitle={`${libSize} cards`} onClose={close}>
        <SheetAction primary label="Draw 1" disabled={libSize === 0 || mulligan} onPress={() => { dispatch({ type: 'draw', seat: SEAT, count: 1 }); close(); }} />
        <SheetAction label="Draw…" disabled={libSize === 0 || mulligan} onPress={() => askNumber('Draw how many?', 2, (n) => dispatch({ type: 'draw', seat: SEAT, count: n }))} />
        <SheetAction label="Look at the top…" hint="scry, surveil" disabled={libSize === 0 || mulligan} onPress={() => askNumber('Look at how many?', 3, (n) => setTimeout(() => setSheet({ kind: 'look', count: n }), 0))} />
        <SheetAction label="Search" hint="tutor" disabled={libSize === 0 || mulligan} onPress={() => setSheet({ kind: 'zone', zone: 'library' })} />
        <SheetAction label="Shuffle" disabled={mulligan} onPress={() => { dispatch(shuffleEvent(state, SEAT)); close(); }} />
        <SheetAction label="Mill…" disabled={libSize === 0 || mulligan} onPress={() => askNumber('Mill how many?', 1, (n) => dispatch({ type: 'mill', seat: SEAT, count: n }))} />
        <SheetAction
          label={me.topRevealed ? 'Stop playing with the top revealed' : 'Play with the top card revealed'}
          disabled={mulligan}
          onPress={() => { dispatch({ type: 'top_revealed', seat: SEAT, on: !me.topRevealed }); close(); }}
        />
      </Sheet>

      <Sheet visible={sheet.kind === 'shuffle-prompt'} title="Shuffle your library?" subtitle="You searched it." onClose={close}>
        <SheetAction primary label="Shuffle" onPress={() => { dispatch(shuffleEvent(state, SEAT)); close(); }} />
        <SheetAction label="Not now" onPress={close} />
      </Sheet>

      <Sheet visible={sheet.kind === 'menu'} title="Game" onClose={close}>
        <SheetAction label="Discard at random" disabled={me.zones.hand.length === 0 || mulligan} onPress={() => { dispatch(discardRandomEvent(state, SEAT)); close(); }} />
        <SheetAction label="New game" hint="reshuffle, new hand" danger onPress={() => { game.restart(); setBottomPicks([]); close(); }} />
        <SheetAction label="Leave the table" onPress={() => { close(); onExit(); }} />
      </Sheet>
    </DragProvider>
  );
}

// ─── Top bar ──────────────────────────────────────────────────────────────────

interface TopBarProps {
  state: TableState;
  deckName: string;
  canUndo: boolean;
  dispatch: (e: TableEvent) => boolean;
  onUndo: () => void;
  onExit: () => void;
  onMenu: () => void;
}

function TopBar({ state, deckName, canUndo, dispatch, onUndo, onExit, onMenu }: TopBarProps) {
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const me = state.players[SEAT];
  return (
    <View style={[styles.topBar, { paddingTop: insets.top + 6 }]}>
      <IconButton icon="x" label="Leave the table" onPress={onExit} />
      <View style={styles.titleBlock}>
        <Text style={styles.deckName} numberOfLines={1}>{deckName || 'Goldfish'}</Text>
        <Text style={styles.turn}>{state.phase === 'mulligan' ? 'Mulligan' : `Turn ${state.turn}`}</Text>
      </View>
      <Counter label="Life" value={me.life} onChange={(d) => dispatch({ type: 'life', seat: SEAT, delta: d })} big />
      <Counter label="Poison" value={me.poison} onChange={(d) => dispatch({ type: 'poison', seat: SEAT, delta: d })} />
      <IconButton icon="rotate-ccw" label="Undo" onPress={onUndo} disabled={!canUndo} />
      <IconButton icon="more-vertical" label="Game menu" onPress={onMenu} />
    </View>
  );
}

function Counter({ label, value, onChange, big }: { label: string; value: number; onChange: (d: number) => void; big?: boolean }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.counter}>
      <Pressable onPress={() => onChange(-1)} onLongPress={() => onChange(-5)} hitSlop={6} style={styles.counterBtn} accessibilityLabel={`${label} minus one`}>
        <Text style={styles.counterSign}>−</Text>
      </Pressable>
      <View style={styles.counterMid}>
        <Text style={[styles.counterValue, big && styles.counterValueBig]}>{value}</Text>
        <Text style={styles.counterLabel}>{label}</Text>
      </View>
      <Pressable onPress={() => onChange(1)} onLongPress={() => onChange(5)} hitSlop={6} style={styles.counterBtn} accessibilityLabel={`${label} plus one`}>
        <Text style={styles.counterSign}>+</Text>
      </Pressable>
    </View>
  );
}

function IconButton({ icon, label, onPress, disabled }: { icon: keyof typeof Feather.glyphMap; label: string; onPress: () => void; disabled?: boolean }) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={8} accessibilityRole="button" accessibilityLabel={label} style={[styles.iconBtn, disabled && styles.disabled]}>
      <Feather name={icon} size={20} color={T.text} />
    </Pressable>
  );
}

// ─── Tools ────────────────────────────────────────────────────────────────────

interface ToolRowProps {
  disabled: boolean;
  onNextTurn: () => void;
  onUntap: () => void;
  onDraw: () => void;
  onTokens: () => void;
  onDice: () => void;
  onLog: () => void;
}

function ToolRow({ disabled, onNextTurn, onUntap, onDraw, onTokens, onDice, onLog }: ToolRowProps) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  const tools: { icon: keyof typeof Feather.glyphMap; label: string; onPress: () => void; off?: boolean }[] = [
    { icon: 'skip-forward', label: 'Next turn', onPress: onNextTurn, off: disabled },
    { icon: 'refresh-cw', label: 'Untap all', onPress: onUntap, off: disabled },
    { icon: 'download', label: 'Draw', onPress: onDraw, off: disabled },
    { icon: 'plus-square', label: 'Token', onPress: onTokens, off: disabled },
    { icon: 'hexagon', label: 'Dice', onPress: onDice },
    { icon: 'list', label: 'Log', onPress: onLog },
  ];
  return (
    <View style={styles.toolRow}>
      {tools.map((t) => (
        <Pressable
          key={t.label}
          onPress={t.onPress}
          disabled={t.off}
          accessibilityRole="button"
          accessibilityLabel={t.label}
          style={({ pressed }) => [styles.tool, pressed && styles.pressed, t.off && styles.disabled]}
        >
          <Feather name={t.icon} size={16} color={T.accent} />
          <Text style={styles.toolText} numberOfLines={1}>{t.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Banner({ text, action, onAction }: { text: string; action: string; onAction: () => void }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.banner}>
      <Text style={styles.bannerText} numberOfLines={2}>{text}</Text>
      <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button">
        <Text style={styles.bannerAction}>{action}</Text>
      </Pressable>
    </View>
  );
}

// ─── Battlefield ──────────────────────────────────────────────────────────────

function useZoneRef(zone: DropZone) {
  const { registerZone, measureZone } = useDrag();
  const ref = useCallback((view: View | null) => registerZone(zone, view), [registerZone, zone]);
  const onLayout = useCallback(() => measureZone(zone), [measureZone, zone]);
  return { ref, onLayout };
}

interface TableProps {
  state: TableState;
  table: TableLayout;
  camera: Camera;
  focused: string | null;
  onTap: (iid: string) => void;
  onLongPress: (iid: string) => void;
}

/** The big table: every player's mat, under a camera you pan and zoom. */
function Table({ state, table, camera, focused, onTap, onLongPress }: TableProps) {
  const styles = useThemedStyles(createStyles);
  const zone = useZoneRef('battlefield');
  const home = table.mats.find((m) => m.seat === SEAT)!;
  const others = table.mats.filter((m) => m.seat !== SEAT);
  const everything = useMemo(() => ({ x: 0, y: 0, width: table.width, height: table.height }), [table]);

  const overlay = (
    <>
      {others.length > 0 ? (
        <View style={styles.seatChips} pointerEvents="box-none">
          {others.map((m) => {
            const p = state.players[m.seat];
            return (
              <Pressable key={m.seat} onPress={() => camera.fit(m)} style={styles.seatChip} accessibilityRole="button" accessibilityLabel={`Look at ${p.name}'s board`}>
                <Text style={styles.seatChipName} numberOfLines={1}>{p.name}</Text>
                <Text style={styles.seatChipLife}>{p.life}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <View style={styles.cameraButtons} pointerEvents="box-none">
        {Platform.OS === 'web' ? (
          <>
            <CameraButton icon="plus" label="Zoom in" onPress={() => camera.zoomBy(1.4)} />
            <CameraButton icon="minus" label="Zoom out" onPress={() => camera.zoomBy(1 / 1.4)} />
          </>
        ) : null}
        {others.length > 0 ? <CameraButton icon="maximize" label="See the whole table" onPress={() => camera.fit(everything)} /> : null}
        <CameraButton icon="crosshair" label="Back to your board" onPress={() => camera.fit(home)} />
      </View>
    </>
  );

  return (
    <View style={styles.tableArea}>
      <TableViewport camera={camera} world={table} home={home} viewRef={zone.ref} onLayout={zone.onLayout} overlay={overlay}>
        {table.mats.map((mat) => (
          <Mat key={mat.seat} mat={mat} state={state} mine={mat.seat === SEAT} focused={focused} onTap={onTap} onLongPress={onLongPress} />
        ))}
      </TableViewport>
    </View>
  );
}

function CameraButton({ icon, label, onPress }: { icon: keyof typeof Feather.glyphMap; label: string; onPress: () => void }) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.cameraButton, pressed && styles.pressed]}>
      <Feather name={icon} size={18} color={T.text} />
    </Pressable>
  );
}

/** One player's battlefield, drawn in world units. Opponents' cards can be looked at, not moved. */
function Mat({
  mat,
  state,
  mine,
  focused,
  onTap,
  onLongPress,
}: {
  mat: MatRect;
  state: TableState;
  mine: boolean;
  focused: string | null;
  onTap: (iid: string) => void;
  onLongPress: (iid: string) => void;
}) {
  const styles = useThemedStyles(createStyles);
  const player = state.players[mat.seat];
  const ids = player.zones.battlefield;

  // Attachments by host, drawn peeking out from behind it (toward its owner's far edge).
  const attachments = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const id of ids) {
      const host = state.cards[id]?.attachedTo;
      if (host) m.set(host, [...(m.get(host) ?? []), id]);
    }
    return m;
  }, [ids, state.cards]);
  const peekDir = mat.mirrored ? 1 : -1;

  return (
    <>
      <View style={[styles.mat, { left: mat.x, top: mat.y, width: mat.width, height: mat.height }]}>
        <Text style={[styles.matName, mat.mirrored ? { bottom: 18 } : { top: 18 }]}>{player.name}</Text>
        {ids.length === 0 && mine ? <Text style={styles.emptyField}>Drag cards here to play them</Text> : null}
      </View>
      {ids.map((id) => {
        const card = state.cards[id];
        if (!card?.pos || card.attachedTo) return null;
        const attached = attachments.get(id) ?? [];
        const o = cardOrigin(mat, card.pos);
        return (
          <View key={id} style={[styles.slot, { left: o.x, top: o.y }]}>
            {attached.map((aid, i) => (
              <View key={aid} style={[styles.attached, { top: peekDir * (attached.length - i) * CARD_W * 0.3 }]}>
                <FieldCard card={state.cards[aid]} def={state.defs[state.cards[aid].defId]} selected={aid === focused} draggable={mine} onTap={mine ? onTap : onLongPress} onLongPress={onLongPress} />
              </View>
            ))}
            <FieldCard card={card} def={state.defs[card.defId]} selected={id === focused} draggable={mine} onTap={mine ? onTap : onLongPress} onLongPress={onLongPress} />
          </View>
        );
      })}
    </>
  );
}

/** How big a battlefield card is while it is being dragged, in screen points. */
const FIELD_GHOST_WIDTH = 84;

const FieldCard = memo(function FieldCard({
  card,
  def,
  selected,
  draggable,
  onTap,
  onLongPress,
}: {
  card: CardInstance;
  def: TableState['defs'][string] | undefined;
  selected: boolean;
  draggable: boolean;
  onTap: (iid: string) => void;
  onLongPress: (iid: string) => void;
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <DraggableCard iid={card.iid} width={FIELD_GHOST_WIDTH} onTap={onTap} onLongPress={onLongPress} draggable={draggable}>
      <View style={card.tapped ? styles.tapped : undefined}>
        <BoardCard def={def} card={card} width={CARD_W} selected={selected} />
      </View>
    </DraggableCard>
  );
});

// ─── Piles ────────────────────────────────────────────────────────────────────

interface PileRowProps {
  state: TableState;
  commanderDefIds: Set<string>;
  onLibrary: () => void;
  onZone: (zone: ZoneId) => void;
  onCommander: (iid: string) => void;
}

function PileRow({ state, onLibrary, onZone, onCommander }: PileRowProps) {
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const pileW = Math.min(84, Math.max(46, width * 0.11));
  const me = state.players[SEAT];
  const top = (zone: ZoneId) => {
    const list = me.zones[zone];
    return list.length ? list[list.length - 1] : null;
  };
  const libTop = me.zones.library[0];

  return (
    <View style={styles.pileRow}>
      <Pile zone="library" label="Library" count={me.zones.library.length} width={pileW} onPress={onLibrary}>
        {me.topRevealed && libTop ? (
          <BoardCard def={state.defs[state.cards[libTop].defId]} card={state.cards[libTop]} width={pileW} />
        ) : me.zones.library.length ? (
          <CardBack width={pileW} />
        ) : null}
      </Pile>
      <Pile zone="graveyard" label="Graveyard" count={me.zones.graveyard.length} width={pileW} onPress={() => onZone('graveyard')}>
        {top('graveyard') ? <BoardCard def={state.defs[state.cards[top('graveyard')!].defId]} card={state.cards[top('graveyard')!]} width={pileW} /> : null}
      </Pile>
      <Pile zone="exile" label="Exile" count={me.zones.exile.length} width={pileW} onPress={() => onZone('exile')}>
        {top('exile') ? <BoardCard def={state.defs[state.cards[top('exile')!].defId]} card={state.cards[top('exile')!]} width={pileW} /> : null}
      </Pile>
      <CommandPile state={state} width={pileW} onOpen={onCommander} />
    </View>
  );
}

function Pile({ zone, label, count, width, onPress, children }: { zone: DropZone; label: string; count: number; width: number; onPress: () => void; children: ReactNode }) {
  const styles = useThemedStyles(createStyles);
  const z = useZoneRef(zone);
  return (
    <Pressable ref={z.ref} onLayout={z.onLayout} onPress={onPress} style={styles.pile} accessibilityRole="button" accessibilityLabel={`${label}, ${count} cards`}>
      <View style={[styles.pileSlot, { width, height: width * CARD_RATIO }]}>{children}</View>
      <Text style={styles.pileLabel} numberOfLines={1}>{label} · {count}</Text>
    </Pressable>
  );
}

function CommandPile({ state, width, onOpen }: { state: TableState; width: number; onOpen: (iid: string) => void }) {
  const styles = useThemedStyles(createStyles);
  const z = useZoneRef('command');
  const ids = state.players[SEAT].zones.command;
  const w = ids.length > 1 ? width * 0.8 : width;
  const tax = ids.length ? commanderTax(state, SEAT, state.cards[ids[0]].defId) : 0;
  return (
    <View ref={z.ref} onLayout={z.onLayout} style={styles.pile}>
      <View style={[styles.pileSlot, styles.commandSlot, { minWidth: width, height: width * CARD_RATIO }]}>
        {ids.map((id) => (
          <DraggableCard key={id} iid={id} width={w * 1.6} onTap={onOpen} onLongPress={onOpen}>
            <BoardCard def={state.defs[state.cards[id].defId]} card={state.cards[id]} width={w} />
          </DraggableCard>
        ))}
      </View>
      <Text style={styles.pileLabel} numberOfLines={1}>
        Command{tax > 0 ? ` · tax ${tax}` : ''}
      </Text>
    </View>
  );
}

// ─── Mulligan ─────────────────────────────────────────────────────────────────

function MulliganBar({
  mulligans,
  kept,
  toBottom,
  picked,
  onMulligan,
  onKeep,
  onConfirmBottom,
}: {
  mulligans: number;
  kept: boolean;
  toBottom: number;
  picked: number;
  onMulligan: () => void;
  onKeep: () => void;
  onConfirmBottom: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  if (kept) {
    return (
      <View style={styles.mulligan}>
        <Text style={styles.mulliganText}>
          Tap {toBottom} card{toBottom === 1 ? '' : 's'} to put on the bottom ({picked}/{toBottom})
        </Text>
        <Pressable onPress={onConfirmBottom} disabled={picked !== toBottom} style={[styles.mulliganBtn, styles.mulliganPrimary, picked !== toBottom && styles.disabled]} accessibilityRole="button">
          <Text style={styles.mulliganPrimaryText}>Confirm</Text>
        </Pressable>
      </View>
    );
  }
  const note = mulligans === 0 ? 'Opening hand · first mulligan is free' : `Mulligan ${mulligans} · you’ll put ${Math.max(0, mulligans - 1)} on the bottom`;
  return (
    <View style={styles.mulligan}>
      <Text style={styles.mulliganText}>{note}</Text>
      <Pressable onPress={onMulligan} style={styles.mulliganBtn} accessibilityRole="button">
        <Text style={styles.mulliganBtnText}>Mulligan</Text>
      </Pressable>
      <Pressable onPress={onKeep} style={[styles.mulliganBtn, styles.mulliganPrimary]} accessibilityRole="button">
        <Text style={styles.mulliganPrimaryText}>Keep</Text>
      </Pressable>
    </View>
  );
}

// ─── Hand ─────────────────────────────────────────────────────────────────────

function Hand({ state, picks, focused, draggable, onTap }: { state: TableState; picks: string[] | null; focused: string | null; draggable: boolean; onTap: (iid: string) => void }) {
  const styles = useThemedStyles(createStyles);
  const z = useZoneRef('hand');
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  const ids = state.players[SEAT].zones.hand;
  const cardW = Math.min(110, Math.max(58, screenW * 0.15));
  const available = screenW - 24;
  const step = ids.length > 1 ? Math.min(cardW + 6, (available - cardW) / (ids.length - 1)) : 0;

  return (
    <View ref={z.ref} onLayout={z.onLayout} style={[styles.hand, { height: cardW * CARD_RATIO + 26 + insets.bottom, paddingBottom: insets.bottom }]}>
      <Text style={styles.handLabel}>Hand · {ids.length}</Text>
      <View style={{ height: cardW * CARD_RATIO }}>
        {ids.map((id, i) => (
          <View key={id} style={[styles.handCard, { left: 12 + i * step }]}>
            <DraggableCard iid={id} width={cardW} onTap={onTap} onLongPress={onTap} draggable={draggable}>
              <BoardCard def={state.defs[state.cards[id].defId]} card={state.cards[id]} width={cardW} peek selected={picks ? picks.includes(id) : id === focused} />
            </DraggableCard>
          </View>
        ))}
      </View>
    </View>
  );
}

const createStyles = tableStyles((T) => ({
  screen: { flex: 1, backgroundColor: T.bg },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingBottom: 6,
    gap: 6,
    backgroundColor: T.panel,
    borderBottomWidth: 1,
    borderBottomColor: T.line,
  },
  titleBlock: { flex: 1, minWidth: 0 },
  deckName: { color: T.text, fontSize: 14, fontWeight: '700' },
  turn: { color: T.accent, fontSize: 12, fontWeight: '700' },
  counter: { flexDirection: 'row', alignItems: 'center' },
  counterBtn: { width: 28, height: 36, alignItems: 'center', justifyContent: 'center' },
  counterSign: { color: T.text, fontSize: 20, fontWeight: '700' },
  counterMid: { alignItems: 'center', minWidth: 30 },
  counterValue: { color: T.text, fontSize: 18, fontWeight: '700' },
  counterValueBig: { fontSize: 24 },
  counterLabel: { color: T.muted, fontSize: 9, textTransform: 'uppercase', letterSpacing: 0.5 },
  iconBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.35 },
  pressed: { opacity: 0.6 },
  toolRow: {
    flexDirection: 'row',
    paddingHorizontal: 6,
    paddingVertical: 6,
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: T.line,
  },
  tool: {
    flex: 1,
    minHeight: 40,
    borderRadius: 8,
    backgroundColor: T.raised,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  toolText: { color: T.text, fontSize: 11, fontWeight: '600' },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: T.accent,
  },
  bannerText: { color: T.onAccent, flex: 1, fontSize: 14, fontWeight: '600' },
  bannerAction: { color: T.onAccent, fontSize: 14, fontWeight: '800', textDecorationLine: 'underline' },
  tableWrap: { flex: 1 },
  tableArea: { flex: 1, backgroundColor: T.felt },
  mat: { position: 'absolute', borderRadius: 36, borderWidth: 4, borderColor: T.line, backgroundColor: T.mat },
  matName: { position: 'absolute', left: 28, color: T.muted, fontSize: 44, fontWeight: '700' },
  emptyField: { color: T.muted, textAlign: 'center', marginTop: '40%', fontSize: 56 },
  seatChips: { position: 'absolute', top: 8, left: 8, right: 56, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  seatChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    minHeight: 32,
    borderRadius: 16,
    backgroundColor: T.panel,
    borderWidth: 1,
    borderColor: T.line,
  },
  seatChipName: { color: T.text, fontSize: 12, fontWeight: '600', maxWidth: 90 },
  seatChipLife: { color: T.accent, fontSize: 14, fontWeight: '800' },
  cameraButtons: { position: 'absolute', right: 8, bottom: 8, gap: 8 },
  cameraButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: T.panel,
    borderWidth: 1,
    borderColor: T.line,
  },
  slot: { position: 'absolute' },
  attached: { position: 'absolute', left: 0 },
  tapped: { transform: [{ rotate: '90deg' }] },
  pileRow: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 6, paddingVertical: 4 },
  pile: { alignItems: 'center', gap: 3 },
  pileSlot: {
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: T.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  commandSlot: { flexDirection: 'row', gap: 4, borderColor: T.accent },
  pileLabel: { color: T.muted, fontSize: 11, fontWeight: '600' },
  mulligan: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: T.panel,
    borderTopWidth: 1,
    borderTopColor: T.accent,
  },
  mulliganText: { color: T.text, flex: 1, fontSize: 13 },
  mulliganBtn: { paddingHorizontal: 14, minHeight: 38, borderRadius: 8, justifyContent: 'center', backgroundColor: T.raised },
  mulliganBtnText: { color: T.text, fontWeight: '700' },
  mulliganPrimary: { backgroundColor: T.accent },
  mulliganPrimaryText: { color: T.onAccent, fontWeight: '800' },
  hand: { backgroundColor: T.panel, borderTopWidth: 1, borderTopColor: T.line },
  handLabel: { color: T.muted, fontSize: 11, fontWeight: '600', paddingHorizontal: 12, paddingVertical: 4 },
  handCard: { position: 'absolute', top: 0 },
}));
