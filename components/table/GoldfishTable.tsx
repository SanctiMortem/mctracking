/**
 * Virtual table, Phase 1 — solo goldfish board (docs/VIRTUAL_TABLE_PLAN.md).
 *
 * Portrait layout, tablet first, phone playable:
 *   top bar (turn, life, poison, undo) → tools → battlefield → piles → hand.
 * Tap a battlefield card to tap it, long-press for its menu, drag to move it.
 */
import { Feather } from '@expo/vector-icons';
import { memo, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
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
import { useGoldfish, type LogLine } from '@/hooks/useGoldfish';
import { useRulesEngine, type RulesControls } from '@/hooks/useRulesEngine';
import type { TableCatalog } from '@/rules/engine/catalog';

import { BoardCard, CardBack, CARD_RATIO } from './BoardCard';
import { QuestionPrompt, RulesBar, StackSheet } from './RulesPanel';
import { DragProvider, DraggableCard, type Drop, type DropZone, useDrag } from './DragLayer';
import { SheetAction, Sheet, T } from './Sheet';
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
  | { kind: 'stack' }
  | { kind: 'menu' };

interface Props {
  deck: TableDeck;
  playerName: string;
  onExit: () => void;
  searchTokens: (q: string) => Promise<TokenResult[]>;
  /** Labs "Rules engine": the cards' records for this game; null/absent = no engine (the table as before). */
  catalog?: TableCatalog | null;
}

/** Where the board's game comes from: this phone (solo) or the table server (Phase 2). */
export interface BoardGame {
  state: TableState;
  log: LogLine[];
  canUndo: boolean;
  dispatch: (events: TableEvent | TableEvent[] | null) => boolean;
  undo: () => void;
  /** Solo only: deal a new game. */
  restart?: () => void;
  /** Table games: ask the server to show library cards (top N, search), or stop. */
  peek?: (what: { top: number } | 'all' | null) => Promise<void>;
  /** Table games: the server's last roll for this seat. */
  lastRoll?: string | null;
  /** Table games with the rules engine: send a rules action (seat 0 = this phone); the server runs the engine. */
  rules?: (action: import('@/rules/engine/live').RulesAction) => boolean;
  /** Table games: this phone holds the server's seat 0, which switches the rules engine on. */
  rulesHost?: boolean;
}

export function GoldfishTable({ deck, playerName, onExit, searchTokens, catalog }: Props) {
  const solo = useGoldfish(deck, playerName);
  const { game, rules } = useRulesEngine(solo, catalog ?? null);
  return <TableBoard game={game} deck={deck} onExit={onExit} searchTokens={searchTokens} rules={rules} />;
}

interface BoardProps {
  game: BoardGame;
  deck: { name: string; commanders: { id: string }[] };
  onExit: () => void;
  searchTokens: (q: string) => Promise<TokenResult[]>;
  /** Shown under the top bar (opponents at a table game). */
  header?: ReactNode;
  /** The rules engine, when it's on for this game. */
  rules?: RulesControls | null;
}

/** The board for seat 0. A table game shows the phone's own seat as seat 0. */
export function TableBoard({ game, deck, onExit, searchTokens, header, rules }: BoardProps) {
  const { state, dispatch } = game;
  const [sheet, setSheet] = useState<SheetState>({ kind: 'none' });
  const [attachFrom, setAttachFrom] = useState<string | null>(null);
  const [bottomPicks, setBottomPicks] = useState<string[]>([]);
  const [lastRoll, setLastRoll] = useState<string | null>(null);
  const close = useCallback(() => setSheet({ kind: 'none' }), []);

  // Table games: library cards are hidden until the server shows them.
  const peekStage = useRef<'idle' | 'opening' | 'open'>('idle');
  const openPeek = (what: { top: number } | 'all', next: SheetState) => {
    if (!game.peek) {
      setTimeout(() => setSheet(next), 0);
      return;
    }
    peekStage.current = 'opening';
    game.peek(what).then(() => {
      peekStage.current = 'open';
      setSheet(next);
    });
  };
  const peekRef = useRef(game.peek);
  peekRef.current = game.peek;
  useEffect(() => {
    // The look or search sheet closed: the cards go back to hidden.
    const looking = sheet.kind === 'look' || (sheet.kind === 'zone' && sheet.zone === 'library');
    if (peekStage.current === 'open' && !looking) {
      peekStage.current = 'idle';
      void peekRef.current?.(null);
    }
  }, [sheet]);

  const commanderDefIds = useMemo(() => new Set(deck.commanders.map((c) => c.id)), [deck]);
  const me = state.players[SEAT];
  const mulligan = state.phase === 'mulligan';
  const choosingBottom = mulligan && me.kept && me.toBottom > 0;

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

      const rect = drop.rect!;
      const cardW = rect.width * CARD_WIDTH;
      const cardH = cardW * CARD_RATIO;
      // Dropped onto another card: an aura or equipment attaches to it.
      const def = state.defs[card.defId];
      if (def?.typeLine && ATTACHABLE.test(def.typeLine)) {
        const target = me.zones.battlefield.find((id) => {
          const c = state.cards[id];
          if (id === drop.iid || !c.pos || c.attachedTo) return false;
          const left = rect.x + c.pos.x * rect.width;
          const top = rect.y + c.pos.y * rect.height;
          return drop.x >= left && drop.x <= left + cardW && drop.y >= top && drop.y <= top + cardH;
        });
        if (target) {
          const events: TableEvent[] = [];
          if (loc.zone !== 'battlefield') events.push({ type: 'move', seat: SEAT, iids: [drop.iid], to: 'battlefield' });
          events.push({ type: 'attach', seat: SEAT, iid: drop.iid, to: target });
          dispatch(events);
          return;
        }
      }

      const pos = snapPosition({
        x: (drop.x - rect.x) / rect.width - CARD_WIDTH / 2,
        y: (drop.y - rect.y - cardH / 2) / rect.height,
      });
      if (loc.zone === 'battlefield') {
        const events: TableEvent[] = [];
        if (card.attachedTo) events.push({ type: 'attach', seat: SEAT, iid: drop.iid, to: null });
        events.push({ type: 'arrange', seat: SEAT, iid: drop.iid, pos });
        dispatch(events);
      } else {
        dispatch({ type: 'move', seat: SEAT, iids: [drop.iid], to: 'battlefield', positions: [pos] });
      }
    },
    [state, me, dispatch],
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
  const onHandTap = useCallback(
    (iid: string) => {
      if (choosingBottom) {
        setBottomPicks((p) => (p.includes(iid) ? p.filter((x) => x !== iid) : p.length < me.toBottom ? [...p, iid] : p));
        return;
      }
      openCard(iid);
    },
    [choosingBottom, me.toBottom, openCard],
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
        {header}
        {rules ? <RulesBar state={state} rules={rules} onStack={() => setSheet({ kind: 'stack' })} /> : null}
        {rules?.error ? <Banner text={rules.error} action="OK" onAction={rules.clearError} /> : null}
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

        <Battlefield state={state} onTap={onBattlefieldTap} onLongPress={openCard} />

        <PileRow
          state={state}
          commanderDefIds={commanderDefIds}
          onLibrary={() => setSheet({ kind: 'library' })}
          onZone={(zone) => setSheet({ kind: 'zone', zone })}
          onCommander={openCard}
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
        engineActions={rules?.cardActions}
      />
      {rules ? <StackSheet visible={sheet.kind === 'stack'} state={state} rules={rules} onClose={close} /> : null}
      {rules ? <QuestionPrompt state={state} rules={rules} /> : null}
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
      <DiceSheet visible={sheet.kind === 'dice'} last={game.lastRoll !== undefined ? game.lastRoll : lastRoll} onRoll={roll} onClose={close} />
      <LogSheet visible={sheet.kind === 'log'} log={game.log} onClose={close} />

      <Sheet visible={sheet.kind === 'library'} title="Library" subtitle={`${libSize} cards`} onClose={close}>
        <SheetAction primary label="Draw 1" disabled={libSize === 0 || mulligan} onPress={() => { dispatch({ type: 'draw', seat: SEAT, count: 1 }); close(); }} />
        <SheetAction label="Draw…" disabled={libSize === 0 || mulligan} onPress={() => askNumber('Draw how many?', 2, (n) => dispatch({ type: 'draw', seat: SEAT, count: n }))} />
        <SheetAction label="Look at the top…" hint="scry, surveil" disabled={libSize === 0 || mulligan} onPress={() => askNumber('Look at how many?', 3, (n) => openPeek({ top: n }, { kind: 'look', count: n }))} />
        <SheetAction label="Search" hint="tutor" disabled={libSize === 0 || mulligan} onPress={() => openPeek('all', { kind: 'zone', zone: 'library' })} />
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
        {game.restart ? (
          <SheetAction label="New game" hint="reshuffle, new hand" danger onPress={() => { game.restart?.(); setBottomPicks([]); close(); }} />
        ) : null}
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

interface BattlefieldProps {
  state: TableState;
  onTap: (iid: string) => void;
  onLongPress: (iid: string) => void;
}

function Battlefield({ state, onTap, onLongPress }: BattlefieldProps) {
  const zone = useZoneRef('battlefield');
  const [size, setSize] = useState({ width: 0, height: 0 });
  const ids = state.players[SEAT].zones.battlefield;
  const cardW = size.width * CARD_WIDTH;

  // Attachments by host, drawn peeking out above it.
  const attachments = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const id of ids) {
      const host = state.cards[id]?.attachedTo;
      if (host) m.set(host, [...(m.get(host) ?? []), id]);
    }
    return m;
  }, [ids, state.cards]);

  return (
    <View
      ref={zone.ref}
      style={styles.battlefield}
      onLayout={(e) => {
        setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height });
        zone.onLayout();
      }}
    >
      {ids.length === 0 ? <Text style={styles.emptyField}>Drag cards here to play them</Text> : null}
      {size.width > 0 &&
        ids.map((id) => {
          const card = state.cards[id];
          if (!card?.pos || card.attachedTo) return null;
          const attached = attachments.get(id) ?? [];
          return (
            <View key={id} style={[styles.slot, { left: card.pos.x * size.width, top: card.pos.y * size.height }]}>
              {attached.map((aid, i) => (
                <View key={aid} style={[styles.attached, { top: -(attached.length - i) * cardW * 0.3 }]}>
                  <FieldCard card={state.cards[aid]} def={state.defs[state.cards[aid].defId]} width={cardW} onTap={onTap} onLongPress={onLongPress} />
                </View>
              ))}
              <FieldCard card={card} def={state.defs[card.defId]} width={cardW} onTap={onTap} onLongPress={onLongPress} />
            </View>
          );
        })}
    </View>
  );
}

const FieldCard = memo(function FieldCard({
  card,
  def,
  width,
  onTap,
  onLongPress,
}: {
  card: CardInstance;
  def: TableState['defs'][string] | undefined;
  width: number;
  onTap: (iid: string) => void;
  onLongPress: (iid: string) => void;
}) {
  return (
    <DraggableCard iid={card.iid} width={width * 1.6} onTap={onTap} onLongPress={onLongPress}>
      <View style={card.tapped ? styles.tapped : undefined}>
        <BoardCard def={def} card={card} width={width} />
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
  const z = useZoneRef(zone);
  return (
    <Pressable ref={z.ref} onLayout={z.onLayout} onPress={onPress} style={styles.pile} accessibilityRole="button" accessibilityLabel={`${label}, ${count} cards`}>
      <View style={[styles.pileSlot, { width, height: width * CARD_RATIO }]}>{children}</View>
      <Text style={styles.pileLabel} numberOfLines={1}>{label} · {count}</Text>
    </Pressable>
  );
}

function CommandPile({ state, width, onOpen }: { state: TableState; width: number; onOpen: (iid: string) => void }) {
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

function Hand({ state, picks, draggable, onTap }: { state: TableState; picks: string[] | null; draggable: boolean; onTap: (iid: string) => void }) {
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
              <BoardCard def={state.defs[state.cards[id].defId]} card={state.cards[id]} width={cardW} peek selected={!!picks?.includes(id)} />
            </DraggableCard>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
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
  battlefield: { flex: 1, margin: 6, borderRadius: 10, borderWidth: 1, borderColor: T.line, backgroundColor: '#211706' },
  emptyField: { color: T.muted, textAlign: 'center', marginTop: '30%', fontSize: 14 },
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
});
