/**
 * Virtual table, Phase 1 — solo goldfish board (docs/VIRTUAL_TABLE_PLAN.md).
 *
 * Portrait layout, top to bottom:
 *   players row (the other players, your life) → the table (another player's board, a line you can drag, yours:
 *   splitLayout.ts) → the step line (rules engine on) →
 *   your commander and hand, peeking → one bottom bar: Library, Graveyard, Exile, More, and the
 *   turn's two buttons by the thumb.
 * Tap a battlefield card to tap it, long-press for its menu, drag to move it.
 */
import { Feather } from '@expo/vector-icons';
import { cloneElement, memo, type MutableRefObject, type ReactElement, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { runOnJS, type SharedValue, useAnimatedReaction } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  commanderTax,
  diceEvent,
  discardRandomEvent,
  locate,
  mulliganEvent,
  shuffleEvent,
  laneOf,
  type CardInstance,
  type TableDeck,
  type TableEvent,
  type TableState,
  type ZoneId,
} from '@/game';
import { shownDef, viewerName } from '@/game/faceDown';
import type { GamePlan } from '@/rules/ai/plan';
import { opponentOf, useGoldfish, type LogLine, type SoloOpponent, type SoloPersist } from '@/hooks/useGoldfish';
import { useAiOpponent } from '@/hooks/useAiOpponent';
import { gameStateText } from './gameStateText';
import { QuietOffer, ReportNote, ReportSheet } from './ReportSheet';
import { REPORT_ENABLED } from './faultReport';
import { SoloLogEntry } from './SoloLogEntry';
import { useRulesEngine, type RulesControls } from '@/hooks/useRulesEngine';
import type { TableCatalog } from '@/rules/engine/catalog';

import { BoardCard, CardBack, CARD_RATIO, CardRing, drawnAlike, faceOf } from './BoardCard';
import { tokenGroups } from './tokenGroups';
import { Z } from './layers';
import { CombatLook, FloatingHits, useCombatLookSetting } from './combatLook';
import { ptOf, ptSaid, type PtView } from './pt';
import { causeChip, creatureNow } from './creatureNow';
import { iconLines, keywordIcons, typeChips, type KeywordIcon, type TypeChip } from './cardIcons';
import { panelMax } from './focusSizes';
import { Foot, type Lift, useFoot, useLift } from './foot';
import { EventLine } from './EventLine';
import { RevealNotice, usePlayFeed } from './PlayFeed';
import { aimOf, aimWords, BoardShow, type Places, UnlessShown, useBoardShow } from './BoardShow';
import { onPane } from './showSpots';
import { useAwayRecap, useVisit, type Visit } from './useAwayRecap';
import { useTurnRecap } from './turnRecap';
import { RevealSheet, showsReveal, useReveals } from './reveals';
import { PlayerBadges, PlayerBadgeSheet } from './PlayerBadges';
import { PlayerTurnRow } from './PlayerTurnRow';
import { isEmblem, permanentStatus } from './playerStatus';
import { hostName, lookUnder, seesFace } from './linked';
import { attachmentLines, attachmentsByHost, rootHost } from './attachments';
import { ComingUpSheet } from './ComingUp';
import { layeredLines, sourcedText } from './layered';
import { unknownNoteAt } from '@/rules/engine/unknown';
import { turnMarks } from './turnMarks';
import { combatMarks, combatOf, creatureTurnMarks, pileMarksOf, type CombatMark } from './combatMarks';
import { DamageAskBar, DamageAskButtons } from './DamageAskBar';
import { useDamageAsk } from './useDamageAsk';
import { roomApart } from './divideRoom';
import { CombatStage, LANE_ID, LightCard, type StageHandle } from './CombatStage';
import { pileAmong } from './combatPick';
import { useOnTheWay } from './laneHold';
import { laneNote, laneWords } from './laneWords';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { type HeldBoards, type HeldRows, peekOf, stillHeld, useHeld, useHeldRows } from './rowHold';
import { setFolded, useFolded, useHoming, setEdged, useEdged } from './stageClock';
import { Place, PlaceStill } from './stageMotion';
import { FOLD_H, leastLine } from './stageLayout';
import { declaring, keyCard, type StageLook, type StageModel, stageModel, stageOpen } from './stageModel';
import { throughBy } from './blockCount';
import { combatDamageOf } from '@/rules/engine/combat';
import { blocksToCome, snapshotOf } from '@/rules/engine/live';
import { CombatPanel } from './CombatPanel';
import { combatDies, combatTable, forecast } from './combatTable';
import { damageDone } from './steps';
import { commanderDamageLines, CommanderDamageSteppers, enemyCommanders } from './CommanderDamage';
import { FocusPanel } from './FocusPanel';
import { HandFan } from './HandFan';
import { useHandOrder } from './handOrder';
import { setHandOrder, useHandOrderChoice } from './handOrderChoice';
import { dutyChips } from './combatDuties';
import { castBarred } from './castBarred';
import { ExileTopSheet, LetPlaySheet, MayPlayBar, useElsewhere } from './MayPlayBar';
import { NinjutsuBar, useNinjutsuReady } from './NinjutsuBar';
import { graveyardCastables, permissionLabel, permissionsFor, untilText, whereText } from './mayPlay';
import { AwaySeatBar } from './AwaySeatBar';
import { useSheetSettle } from './sheetSettle';
import { CommanderMoveSheet, useCommanderMove } from './CommanderMove';
import { BoardList } from './BoardList';
import { useBoardView } from './boardView';
import { HeldLives, useBlow, useStill } from './blowClock';
import { BlowSays, CombatPickBar, LanePickLines, LaneSays, LaneStrip, PickButtons, PileBar } from './CombatPickBar';
import { useCombatPick } from './useCombatPick';
import { type PassTurn, usePassTurn } from './usePassTurn';
import { useUndoName } from './undoName';
import { castFromHand } from './castFromHand';
import { ManaText } from './ManaText';
import { Outside, useOutside, useOutsideTaps } from './outside';
import { useTouchNet } from './useTouchNet';
import { SHEET_SETTLE_MS } from '@/hooks/useRulesEngine';
import { setFightFrame, useFightFrame } from '@/services/labs/fightFrame';
import { type BoardShowMode, getAwayRecap, getBoardShow, nextBoardShow, setAwayRecap, setBoardShow } from '@/services/labs/boardShow';
import { extraEngineActions, FOCUS_EXTRA, fromElsewhereFirst, mainEngineAction, GROUP_ROW } from './focusActions';
import { AbilityPicker, CardPeek, ManaButton, CountPrompt, ManaSheet, ModifySheet, PaySheet, pickOnTable, QuestionPrompt, tableChoices, StackSheet, TapPicker, TurnButton, TurnButtons } from './RulesPanel';
import { draftKeyOf, draftPicks } from './questionDraft';
import { PlayerDetailSheet, PlayersRow, type TableSeats } from './PlayersRow';
import { ZoneRail } from './ZoneRail';
import { LibraryTopCard, shownTop } from './libraryTop';
import { useSeatView } from './seatView';
import { spanish, tw, twHas } from './words';
import { badgeScale, edgeFor } from './badgeScale';
import { actionWords, hintWords } from './actionWords';
import { notesChanged, notesToDo, plainWords } from './askWords';
import { freeView, type Insets, refit } from './cameraMath';
import { seenByName } from './promptContext';
import { type Camera, TableViewport, useCamera } from './TableCamera';
import { SplitPanes } from './SplitPanes';
import { boardLocked, inCombat as inThisCombat } from './boardLock';
import { type BoardLock, BoardHeld, useBoardLock } from './padlock';
import { COMBAT_TIMES, TAP_LIFT } from './combatTimes';
import { type Axis, autoShare, clampLine, momentOf, ROOM_MINE } from './splitLayout';
import { type Size, type Turn, turnOf, turnView, useTableHeights, type Views } from './turned';
import { useShownOpponent, useSplitLine } from './useSplitLine';
import { glanceOf, glanceSpots, OpponentGlance } from './OpponentGlance';
import { TurnLabel } from './TurnLabel';
import { TurnSignal } from './TurnSignal';
import { myTurn, useTurnSignal } from './useTurnSignal';
import { stopOf } from './showRule';
import { arrangeField, type Band, dropPosition, type Field, type FieldView, keptPlaces } from './fieldLayout';
import { battlefieldBox, type Box, cardsBox, CARD_H, CARD_W, fanCardWidth, handArc, layoutTable, liftScale, type MatRect, neededHeight, type TableLayout } from './tableLayout';
import { type Carry, DragProvider, DraggableCard, type Drop, type DropZone, useDrag } from './DragLayer';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { bothClosed, SectionLabel, SheetAction, Sheet, tableStyles, useTableColors } from './Sheet';
import { firstRollWords } from './firstRoll';
import { createTold } from './told';
import { CardByHandSheet, PlayerByHandSheet, StackByHandSheet } from './ByHandSheet';
import { deckPictures, usePicturesAhead } from './pictures';
import { useTokenArt, type FindTokenArt } from './tokenArt';
import { deckKey } from './tokenArtMemory';
import {
  CardMenu,
  changesArt,
  CountersSheet,
  DiceSheet,
  LogSheet,
  LookTop,
  NumberPrompt,
  TokenSheet,
  TokenArtSheet,
  type TokenResult,
  ZoneBrowser,
} from './TableSheets';

const NO_DAMAGE = () => 0;
/** With the lane open nobody is marked on the boards. */
const NO_MARKS = new Map<string, CombatMark>();
/** Nothing is being picked: the fight as it stood in the damage moment. */
const NOBODY: ReadonlySet<string> = new Set();
const NO_PICK = { ask: null, active: false, pairs: new Map(), sent: false, follows: false };
const SEAT = 0;
/** The log sheet closes before the reveal sheet opens (iOS drops a Modal shown while another is being dismissed). */
const REVEAL_REOPEN_MS = 350;

/** Landscape (wider than tall): the zones down a left rail, the players, step and turn buttons down a right column. */
const LEFT_RAIL_W = 64;
/**
 * The right column is only as wide as its buttons (UX-02, Gabo 2026-12-24: at 216 / 300 pt it took more than a
 * quarter of an iPad's width, most of it empty): the players one under the other, the turn's buttons stacked.
 */
export const RIGHT_COL_W = 120;
/** A tablet (shorter side ≥ 600 pt): a little wider, for the players' names and 48 pt buttons side by side. */
export const RIGHT_COL_TABLET_W = 140;
/** What floats over the table's top (the turn pill) and bottom (the closed hand): the camera frames cards between them. */
const TABLE_TOP_INSET = 40;
const TABLE_BOTTOM_INSET = 76;
/** The opponent's zone rail on the left edge. */
const RAIL_INSET = 62;
const TABLE_INSETS = { top: TABLE_TOP_INSET, bottom: TABLE_BOTTOM_INSET };
/** The split table: what each board keeps clear of the line's handle. */
const LINE_INSET = 13;
/** Side by side, the least the large board keeps beside the small ones. */
const THEIRS_ALONE = 130;
/** Three or four players: the small boards beside the large one (a small phone, a phone, a tablet), and their pictures. */
const glanceSize = (winW: number, tablet: boolean) => (tablet ? { width: 196, tile: 42 } : winW < TINY_BAR_W ? { width: 88, tile: 23 } : { width: 104, tile: 27 });
/** Portrait: the players row, the hand's line and the bottom bar around the table. */
const PORTRAIT_BARS = 126;
/** The widest a card gets on the opening view, in points: a board of two cards doesn't fill the screen with them. */
export const MAX_CARD = 92;
export const MAX_CARD_TABLET = 150;
export const isTablet = (w: number, h: number) => Math.min(w, h) >= 600;
/** Below this width (portrait) the bottom bar's buttons go compact: every phone. At their full size they need about 540 (at 430 they ran off the screen). */
const COMPACT_BAR_W = 560;
/** Below this one the Zones button is its picture alone, and the pass setting waits outside a combat: standard phones are 375 to 402 wide. */
const NARROW_BAR_W = 430;
/** Narrower still (iPhone SE, 320): Mana goes into the ⋯ menu, or it slid under End turn. */
const TINY_BAR_W = 350;

const ATTACHABLE = /\b(Aura|Equipment|Fortification)\b/;

type SheetState =
  | { kind: 'none' }
  | { kind: 'card'; iid: string }
  | { kind: 'zone'; zone: ZoneId; seat?: number }
  | { kind: 'library' }
  | { kind: 'look'; count: number }
  | { kind: 'number'; title: string; initial: number; max: number; onConfirm: (n: number) => void }
  | { kind: 'counters'; iid: string }
  | { kind: 'tokens' }
  | { kind: 'dice' }
  | { kind: 'log'; /** Only from this turn on. */ from?: number }
  /** "This was wrong" (ReportSheet.tsx): about this line of the log (else the newest), or the list of reports. */
  | { kind: 'report'; line?: LogLine | null; list?: boolean }
  | { kind: 'shuffle-prompt' }
  | { kind: 'concede' } | { kind: 'new-game' }
  | { kind: 'stack' }
  | { kind: 'coming-up' }
  /** The game menu, and the two sheets behind it (engine on): what the board acts out, and the repairs of the whole game. */
  | { kind: 'menu' } | { kind: 'menu-show' } | { kind: 'menu-fix' }
  | { kind: 'modify' }
  | { kind: 'life' }
  | { kind: 'badges' }
  | { kind: 'player'; seat: number; read?: string }
  /** A card from your hand or command zone dropped onto the table, rules engine on: cast it, or put it there by hand. */
  | { kind: 'drop-cast'; iid: string; byHand: TableEvent[] }
  | { kind: 'token-art'; defId: string }
  /** Rules engine, by hand: exile the top card of this player's library (and maybe play it). */
  | { kind: 'exile-top'; seat: number }
  /** Rules engine, by hand: let me play this card from where it is. */
  | { kind: 'let-play'; iid: string }
  /** Rules engine, by hand (ByHandSheet.tsx): a card (anyone's), a player, a stack item ('new': one with no card); switching the engine off. */
  | { kind: 'hand-card'; iid: string }
  | { kind: 'hand-player'; seat: number }
  | { kind: 'hand-stack'; id: string }
  | { kind: 'engine-off' };

/** Drawn only with the rules engine on. */
const ENGINE_SHEETS: ReadonlySet<SheetState['kind']> = new Set(['menu-show', 'menu-fix', 'stack', 'coming-up', 'modify', 'drop-cast', 'exile-top', 'let-play', 'hand-card', 'hand-player', 'hand-stack', 'engine-off']);

interface Props {
  deck: TableDeck;
  playerName: string;
  onExit: () => void;
  searchTokens: (q: string) => Promise<TokenResult[]>;
  /** The printed token for a token made without a picture (components/table/tokenArt.ts). */
  findTokenArt?: FindTokenArt;
  /** Labs "Rules engine": the cards' records for this game; null/absent = no engine (the table as before). */
  catalog?: TableCatalog | null;
  /** Keep the game on this phone (saved as it goes), maybe resuming a saved one. */
  persist?: SoloPersist;
  /** Labs "Play against the computer": the computer plays this deck at seat 1 (a resumed game brings its own). */
  opponent?: SoloOpponent | null;
  /** LABS "Smart AI": a resumed game's plan (a new game's comes with `opponent`). */
  plan?: GamePlan | null;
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
  /** A solo game against the computer: its debug log on this phone (soloLog.ts). Never at a table game. */
  soloLog?: import('./soloLog').SoloRecorder | null;
  /** Table games: ask the server to show library cards (top N, search), or stop. */
  peek?: (what: { top: number } | 'all' | null) => Promise<void>;
  /** Table games: the server's last roll for this seat. */
  lastRoll?: string | null;
  /** Table games with the rules engine: send a rules action (seat 0 = this phone); the server runs the engine. */
  rules?: (action: import('@/rules/engine/live').RulesAction) => boolean;
  /** Table games: this phone holds the server's seat 0, which switches the rules engine on. */
  rulesHost?: boolean;
  /** The rules engine is off in the middle of a game and may be switched on from here (useRulesEngine). */
  engineOn?: () => void;
}

export function GoldfishTable({ deck, playerName, onExit, searchTokens, findTokenArt, catalog, persist, opponent, plan }: Props) {
  const solo = useGoldfish(deck, playerName, persist, opponent);
  // A game against the computer (a new one, or a saved one with a second seat): the computer plays seat 1.
  const versus = !!(opponent ?? opponentOf(persist?.saved?.state));
  // LABS "Smart AI": the new game's plan, or a resumed game's (kept on this phone with it).
  useAiOpponent(solo, versus ? catalog ?? null : null, versus ? 1 : null, opponent?.plan ?? plan ?? null);
  const engine = useRulesEngine(solo, catalog ?? null);
  // Against the computer the phone holds both seats' hidden cards: the board gets seat 0's view only, as at a table game.
  const { game, rules } = useSeatView(engine.game, engine.rules, versus);
  const mine = useMemo(() => deckPictures([...deck.commanders, ...deck.library.map((l) => l.def)].map((d) => ({ name: d.name, small: d.imageSmall }))), [deck]);
  return <TableBoard game={game} deck={deck} onExit={onExit} searchTokens={searchTokens} findTokenArt={findTokenArt} rules={rules} pictures={mine} />;
}

interface BoardProps {
  game: BoardGame;
  deck: { name: string; commanders: { id: string }[] };
  onExit: () => void;
  searchTokens: (q: string) => Promise<TokenResult[]>;
  findTokenArt?: FindTokenArt;
  /** Shown under the top bar (opponents at a table game). */
  /** Above the board (table games: the opponents' strip); as a function it gets `watch(seat)` to look at a player's board. */
  header?: ReactNode | ((api: { watch: (seat: number) => void; home: () => void; openZone: (seat: number, zone: 'graveyard' | 'exile') => void }) => ReactNode);
  /** A table game: pick the winner (or a draw) and close the match for everyone. */
  onEnd?: () => void;
  /** The rules engine, when it's on for this game. */
  rules?: RulesControls | null;
  /** A table game: this phone's seat at the server and who is connected (the dots in the players row). */
  seats?: TableSeats;
  /** A table game: which one, and whether this phone is there now (the recap when its player comes back). */
  visit?: Visit;
  /** The small pictures of this player's own deck, by name: asked for before they are drawn (pictures.ts). */
  pictures?: string[];
}

/** The board for seat 0. A table game shows the phone's own seat as seat 0. */
export function TableBoard({ game, deck, onExit, searchTokens, findTokenArt, header, onEnd, rules, seats, visit, pictures }: BoardProps) {
  const styles = useThemedStyles(createStyles);
  const { state } = game;
  usePicturesAhead(state, pictures);
  const [sheet, setSheet] = useState<SheetState>({ kind: 'none' });
  // Every move made by hand on this board goes through here: a commander into a graveyard or a library is asked first.
  const sheetRef = useRef(sheet);
  sheetRef.current = sheet;
  /** On the way back to a look or a search after Cancel: the cards shown for it stay shown. */
  const backToCards = useRef(false);
  const commander = useCommanderMove(state, game.dispatch, rules ?? null, () => {
    const from = sheetRef.current;
    setSheet({ kind: 'none' });
    return (moved) => {
      // Cancelled: back to the cards being looked through. Moved out of a search: the library is still to be shuffled.
      if (!moved && (from.kind === 'zone' || from.kind === 'look')) {
        backToCards.current = true;
        setTimeout(() => { backToCards.current = false; setSheet((s) => (s.kind === 'none' ? from : s)); }, SHEET_SETTLE_MS);
      } else if (moved && from.kind === 'zone' && from.zone === 'library') setTimeout(() => setSheet((s) => (s.kind === 'none' ? { kind: 'shuffle-prompt' } : s)), SHEET_SETTLE_MS);
    };
  });
  const { dispatch } = commander;
  const askingCommander = !!commander.ask;
  const commanderHeld = useSheetSettle(sheet.kind !== 'none', askingCommander ? 'commander' : null);
  // Tokens made without a picture (by the rules engine, or by hand) get their printed token's.
  const tokenDeck = useMemo(() => deckKey(deck), [deck]);
  const tokenArt = useTokenArt(state, dispatch, findTokenArt, SEAT, tokenDeck);
  // Cards revealed: one entry by the feed until dismissed, a sheet with all of them. (Your question waits while that sheet is open.)
  const reveals = useReveals(state, state.players.length > 1 || !!rules, rules?.snap.pending?.seat === SEAT);
  // A-14: a question opening while a board sheet closes waits for the close to settle (components/table/sheetSettle.ts).
  const settling = useSheetSettle(sheet.kind !== 'none' || askingCommander || reveals.open, rules?.snap.pending?.seat === SEAT ? `${rules.snap.pending.kind}|${rules.snap.pending.text}` : null);
  const questionHeld = settling || reveals.open;
  // The pay sheet too, after any sheet it is opened from (the Mana sheet, the {T} picker, a graveyard): dropped by iOS, it
  // stayed open unseen, with every later payment and question behind it (Gabo, 2026-12-28: a Signet "is freezing the app").
  const payHeld = useSheetSettle(sheet.kind !== 'none' || askingCommander || reveals.open || !!(rules && (rules.manaSheet || rules.tapPicker || rules.abilityPicker || rules.countAsk || rules.peek || (!rules.payAsk && rules.snap.pending?.seat === SEAT))), rules?.payAsk ? `${rules.payAsk.kind}|${rules.payAsk.iid}` : null);
  const [attachFrom, setAttachFrom] = useState<string | null>(null);
  /** Why the lifted hand card's button is grey, once asked by tapping it. */
  const [whyOff, setWhyOff] = useState<{ iid: string; text: string } | null>(null);
  const [bottomPicks, setBottomPicks] = useState<string[]>([]);
  const [lastRoll, setLastRoll] = useState<string | null>(null);
  const close = useCallback(() => setSheet({ kind: 'none' }), []);

  // A sheet with nothing to draw any more (its card is gone, the engine went off under it) is let go: it would count as open for ever.
  const emptySheet = (!rules && ENGINE_SHEETS.has(sheet.kind)) || ('iid' in sheet && !state.cards[sheet.iid]);
  useEffect(() => { if (emptySheet) setSheet({ kind: 'none' }); }, [emptySheet]);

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
    if (peekStage.current === 'open' && !looking && !askingCommander && !backToCards.current) {
      peekStage.current = 'idle';
      void peekRef.current?.(null);
    }
  }, [sheet, askingCommander]);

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
  // The attack and block questions answered on the table, and the cards any other question lets this phone pick.
  const board = useBoardView();
  const handOrder = useHandOrderChoice();
  const laneOn = useRef(false);
  const pick = useCombatPick(state, rules ?? null, laneOn);
  const pickRef = useRef(pick);
  pickRef.current = pick;
  // Combat damage divided on the lane, under its attacker (useDamageAsk), instead of in the question's sheet.
  const laneAttackers = useMemo(() => new Set((rules ? combatOf(state)?.attackers ?? [] : []).map((a) => a.iid)), [state, rules ? 1 : 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const laneSize = useRef({ width: 0, height: 0 });
  const dmg = useDamageAsk(state, rules ?? null, laneOn, laneAttackers, laneSize.current);
  const dmgRef = useRef(dmg);
  dmgRef.current = dmg;
  const onBoard = pick.active || pick.follows || dmg.active;
  const allChoices = useMemo(() => (rules ? tableChoices(rules.snap) : null), [rules?.snap]); // eslint-disable-line react-hooks/exhaustive-deps
  const questionChoices = pick.active ? pick.ring : pick.follows ? null : allChoices;
  // In a combat of yours, or asked to pick on the board: a drag never moves a card (boardLock.ts).
  const held = !!rules && boardLocked(state, SEAT, { picking: pick.active, asked: !!questionChoices?.size });
  // What is picked so far in a question set aside to look at the table: a pile says how many of it.
  const chosenIds = rules && !onBoard ? (draftPicks(draftKeyOf(rules.snap)) ?? []).join(' ') : '';
  const chosen = useMemo(() => new Set(chosenIds ? chosenIds.split(' ') : []), [chosenIds]);
  /** The other player whose zones stand beside their board (their chip in the players row is marked). */
  const [zonesOf, setWatching] = useState<number | null>(null);
  // Another player's board and mine share the table (splitLayout.ts); nothing to split alone, or over the opening hand.
  // (With the lane on screen the names are in it: sending creatures at somebody doesn't swap the large board, which
  // would draw a whole board again at every send. A tap on a small board still shows it.)
  const { seat: theirSeat, show } = useShownOpponent(state, { to: pick.active && pick.ask?.kind === 'attack' && !laneOn.current ? pick.to : null, choices: pick.active ? null : questionChoices });
  const watching = zonesOf !== null && zonesOf === theirSeat ? zonesOf : null;
  const split = theirSeat !== null && !mulligan;
  // The padlock on the gold line.
  const lock = useBoardLock(split, mulligan);
  const { width: winW, height: winH } = useWindowDimensions();
  const wide = winW > winH;
  const tablet = isTablet(winW, winH);
  const insets = useSafeAreaInsets();
  const rightW = tablet ? RIGHT_COL_TABLET_W : RIGHT_COL_W;
  /** The width of the table (and of the hand): the whole screen in portrait, the middle in landscape. */
  const handW = wide ? winW - LEFT_RAIL_W - rightW - insets.left - insets.right : winW;
  // The cards are packed for the table's own size; a banner coming and going must not move them, and turning the screen
  // and back finds the size they were packed for before (turned.ts).
  const [tableAt, setTableAt] = useState<Size | null>(null);
  const { tableH, packed: packedH } = useTableHeights({ width: winW, height: winH }, tableAt, Math.max(240, winH - insets.top - insets.bottom - (wide ? 0 : PORTRAIT_BARS)));
  const turn = turnOf(winW, winH);
  // A phone on its side is too low for two boards one above the other: side by side, mine on the left with my hand.
  const axis: Axis = wide && !tablet ? 'x' : 'y';
  const across = axis === 'x';
  const othersKey = state.players.filter((p) => p.seat !== SEAT && p.seat !== theirSeat && !p.lost).map((p) => p.seat).join(',');
  const others = useMemo(() => (othersKey ? othersKey.split(',').map(Number) : []), [othersKey]);
  const glanceW = split && others.length ? glanceSize(winW, tablet) : null;
  const railW = watching !== null ? RAIL_INSET : 0;
  const maxCard = tablet ? MAX_CARD_TABLET : MAX_CARD;
  const myInsets = useMemo<Insets>(() => (!split ? TABLE_INSETS : across ? { top: 8, bottom: TABLE_BOTTOM_INSET, right: LINE_INSET } : { top: LINE_INSET, bottom: TABLE_BOTTOM_INSET }), [split, across]);
  const tokensGrouped = !!rules;
  const engineView = useMemo(() => (rules ? { overlay: rules.snap.overlay, behaviourOf: rules.catalog?.behaviourOf } : undefined), [rules?.snap, rules?.catalog]); // eslint-disable-line react-hooks/exhaustive-deps
  const theirMat = table.mats.find((m) => m.seat === theirSeat) ?? null;
  // Where the line goes: the rule for this moment, unless the player dragged it (useSplitLine).
  const need = useMemo(() => (!split || across || !theirMat ? undefined : {
    theirs: neededHeight(state, theirMat, { width: handW - railW - (glanceW ? glanceW.width + 8 : 0), height: 0, maxCard }, TABLE_TOP_INSET + LINE_INSET, tokensGrouped, engineView),
    mine: neededHeight(state, myMat, { width: handW, height: 0, maxCard }, LINE_INSET + TABLE_BOTTOM_INSET, tokensGrouped, engineView),
  }), [split, across, theirMat, myMat, state, handW, railW, glanceW?.width, maxCard, tokensGrouped, engineView]); // eslint-disable-line react-hooks/exhaustive-deps
  // The combat lane (CombatLane): on an upright table with another board on it, while attackers are chosen and for as
  // long as a combat is on the table. The gold line opens into it; the two boards share what is left. (Not while the
  // board is a list, which has no lane: attackers and damage are then answered as they were before it, in their bar and sheet.)
  const fighting = rules ? combatOf(state) : null;
  laneOn.current = !!rules && split && !across && !board.list;
  // (Hooks above read it from the drawing before: when it changes, draw once more so they see it.)
  const laneCan = laneOn.current;
  const [, setLaneSeen] = useState(false);
  useEffect(() => { setLaneSeen(laneCan); }, [laneCan]);
  const laneOpen = laneOn.current && stageOpen(state, rules?.snap);
  // The lane holds your cards from the moment it opens, for anybody's attackers step and before anybody is in the combat:
  // whatever the padlock says, a drag of a creature then is answered in the lane and never moves the card.
  const heldNow = held || laneOpen;
  const heldWhy = !heldNow ? null : tw(questionChoices?.size && !pick.active && !laneOpen && !inThisCombat(state, SEAT) ? 'split.asked' : 'split.combat');
  const span = across ? handW : packedH;
  // While the lane is open the line rests: your half keeps its place and its size, whatever moment it is.
  const autoLine = autoShare(momentOf(state, { watching: watching !== null, picking: pick.active }), span, need);
  // (Opened in the middle of a combat: the place the line has outside it, which is where the close leaves it.)
  const calm = laneOpen ? (state.activeSeat === SEAT ? 'mine' as const : 'theirs' as const) : null;
  const rest = useRef({ moment: calm ?? momentOf(state, { watching: watching !== null, picking: pick.active }), auto: calm ? autoShare(calm, span, need) : autoLine });
  if (!laneOpen) rest.current = { moment: momentOf(state, { watching: watching !== null, picking: pick.active }), auto: autoLine };
  const line = useSplitLine(rest.current.moment, rest.current.auto, turn);
  const theirSpan = split ? Math.round(clampLine(line.share * span, span)) : 0;
  // (Side by side, a narrow part is theirs alone: the small boards wait, and the chips still switch between players.)
  const small = glanceW && (!across || theirSpan - railW - glanceW.width >= THEIRS_ALONE) ? glanceW : null;
  const sideW = small ? small.width + 8 : 0;
  const theirInsets = useMemo<Insets>(() => ({ top: TABLE_TOP_INSET, bottom: across ? 8 : LINE_INSET, left: (across ? LINE_INSET : 0) + railW, right: sideW }), [across, railW, sideW]);
  // Where the cards are drawn: packed for each board's part of the screen (fieldLayout.ts).
  const view = useMemo<FieldView>(() => { const f = freeView(across ? handW - theirSpan : handW, across ? packedH : packedH - theirSpan, myInsets); return { width: f.width, height: Math.max(60, f.height), maxCard }; }, [across, handW, theirSpan, packedH, myInsets, maxCard]);
  const theirView = useMemo<FieldView>(() => { const f = freeView(across ? theirSpan : handW, across ? packedH : theirSpan, theirInsets); return { width: f.width, height: Math.max(40, f.height), maxCard }; }, [across, handW, theirSpan, packedH, theirInsets, maxCard]);
  const viewOf = (seat: number) => (seat === SEAT ? view : theirView);
  const freshFields = useMemo(() => new Map((split && theirMat ? [myMat, theirMat] : [myMat]).map((m) => [m.seat, arrangeField(state, m, m.seat === SEAT ? view : theirView, tokensGrouped, engineView)])), [state, split, myMat, theirMat, view, theirView, tokensGrouped, engineView]);
  const [showMode, setShowMode] = useState<BoardShowMode>('off');
  useEffect(() => { let live = true; void getBoardShow().then((v) => live && setShowMode(v)); return () => { live = false; }; }, []);
  const showOn = showMode !== 'off';
  // While the blow lasts your cards stay where they lay. When the lane begins to close the rows are made anew, once, and
  // everything goes to its new place on one clock: those that fought from the lane, the others and the view by `glide`.
  const [rowsKept, setRowsKept] = useState(false);
  const before = useRef<{ field: Field; state: TableState } | null>(null);
  const fields = useMemo(() => {
    const was = rowsKept ? before.current : null;
    const mine = was && keptPlaces(freshFields.get(SEAT)!, was.field, new Map([...tokenGroups(was.state, SEAT).values()].flatMap((g) => g.map((id): [string, string] => [id, g[0]]))));
    return mine ? new Map(freshFields).set(SEAT, mine) : freshFields;
  }, [freshFields, rowsKept]);
  // While the live show tells what left a board, the others on it stay where they lay too (rowHold.ts): the board itself closes up after it.
  const smallLook = useRef<Parameters<typeof glanceOf>[2]>({});
  // (Asked as the next table is drawn, before `smallLook` is that one's.)
  const orderOf = useCallback((s: TableState, seat: number) => glanceOf(s, seat, smallLook.current).cards.map((c) => c.iid), []);
  const heldRows = useHeldRows(state, fields, showOn && !!rules && !rowsKept, orderOf);
  /** Where a board's cards are drawn now. */
  const fieldOf = (seat: number) => { const h = heldRows.get(seat); return (stillHeld(state, h) && h.field) || fields.get(seat); };
  const fieldsRef = useRef(fields);
  fieldsRef.current = fields;
  const camera = useCamera(table, myInsets);
  const theirCamera = useCamera(table, theirInsets);
  const cameraOf = (seat: number) => (seat === SEAT ? camera : theirCamera);
  const myBox = battlefieldBox(state, myMat, view, fieldOf(SEAT));
  const theirBox = theirMat && split ? battlefieldBox(state, theirMat, theirView, fieldOf(theirMat.seat)) : null;
  /** …and the same once the rows have closed up. */
  const closedBox = (m: MatRect, v: FieldView) => (heldRows.has(m.seat) ? battlefieldBox(state, m, v, fields.get(m.seat)) : null);
  const myClosed = closedBox(myMat, view), theirClosed = theirMat && split ? closedBox(theirMat, theirView) : null;
  /** The damage moment: the table stands still, its cameras too (they follow once it is over). */
  const standing = useRef(false);
  /** Your rows close up as the lane does: your view goes with them. Theirs only comes up again after it: it is there by then. */
  const gliding = useRef<'go' | 'still' | null>(null);
  const unseen = useRef<'there' | null>(null);
  const reduce = useReduceMotion();
  // Each camera stays with its board as cards come and go, until the player moves it; another player's board starts whole.
  useFollow(camera, `${SEAT}|${split}`, myBox, myInsets, turn, standing, gliding);
  useFollow(theirCamera, String(theirSeat), theirBox, theirInsets, turn, standing, unseen);
  const boxesRef = useRef({ mine: myBox, theirs: theirBox });
  boxesRef.current = { mine: myBox, theirs: theirBox };
  /** Both boards whole again. */
  const refitBoth = useCallback(() => {
    camera.fit(boxesRef.current.mine, true, undefined, true);
    if (boxesRef.current.theirs) theirCamera.fit(boxesRef.current.theirs, true, undefined, true);
  }, [camera, theirCamera]);
  /** Look at a player's board with its zones beside it (the line gives it the room); my own seat: back to both boards. */
  const watch = useCallback((seat: number) => {
    if (seat === SEAT) refitBoth(); else show(seat);
    setWatching(seat === SEAT ? null : seat);
  }, [refitBoth, show]);
  const unwatch = useCallback(() => setWatching(null), []);
  /** A small board tapped: large now, and while choosing whom to attack, the one the next creatures go at. */
  const showSmall = useCallback((seat: number) => {
    const p = pickRef.current;
    if (p.active && p.ask?.kind === 'attack' && p.ask.targets.some((t) => t.key === `p${seat}`)) p.target(`p${seat}`);
    show(seat);
  }, [show]);

  // "You may cast that card" (Ragavan, impulse draws): which cards, and the words on them, wherever they lie.
  const elsewhere = useElsewhere(state, rules ?? null);
  // Ninjas that can swap in right now (your priority after blocks, an unblocked attacker): said above the hand.
  const ninjas = useNinjutsuReady(state, rules ?? null);
  const behaviourOf = rules?.catalog.behaviourOf;
  const permissionLines = useCallback((iid: string) => (behaviourOf ? permissionsFor(state, iid, behaviourOf).map((e) => permissionLabel(state, e, SEAT)) : []), [state, behaviourOf]);
  const allowedForMe = useCallback((iid: string) => (behaviourOf ? permissionsFor(state, iid, behaviourOf, [SEAT]).some((e) => e.seat === SEAT) : false), [state, behaviourOf]);
  const onLetPlay = useMemo(() => (rules ? (iid: string) => setSheet({ kind: 'let-play', iid }) : undefined), [rules]);
  const onByHand = useMemo(() => (rules ? (iid: string) => setSheet({ kind: 'hand-card', iid }) : undefined), [rules]);
  const elsewhereIds = useMemo(() => new Set(elsewhere.map((e) => e.iid)), [elsewhere]);
  // Flashback, escape, unearth, "you may play lands from your graveyard": a count on the graveyard pile.
  const gyCastable = useMemo(() => (behaviourOf && rules ? graveyardCastables(state, SEAT, behaviourOf).length : 0), [state, behaviourOf, rules ? 1 : 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const handOthers = useMemo(() => elsewhere.map((e) => ({ iid: e.iid, tag: [e.holder === SEAT ? whereText(state, e, SEAT) : state.players[e.holder]?.name ?? '', untilText(state, e, SEAT)].filter(Boolean).join(' · ') })), [elsewhere, state]);

  /** The line on the screen now, in points from the table's top (0: no split). */
  const splitRef = useRef(0);
  const boardsH = tableH || span;
  laneSize.current = { width: handW, height: boardsH };
  const lineAt = split && !across ? clampLine(line.share * boardsH, boardsH) : 0;

  // ── Drops ────────────────────────────────────────────────────────────────
  const aimRef = useRef<((drop: Drop) => void) | null>(null);
  const onDrop = useCallback(
    (drop: Drop) => {
      // A line drawn from a card, not a card moved: the lane says what it reached.
      if (drop.aim) { aimRef.current?.(drop); return; }
      if (!drop.zone) return;
      const loc = locate(state, drop.iid);
      const card = state.cards[drop.iid];
      if (!loc || !card) return;
      // A card from elsewhere (the group beside the hand): dropped on the table it is cast or played as the engine
      // allows; anywhere else nothing happens (it isn't this player's to move).
      if (rules && elsewhereIds.has(drop.iid)) {
        if (drop.zone !== 'battlefield') return;
        const a = rules.cardActions(drop.iid).find((x) => !x.disabled && (x.label.startsWith('Cast') || x.label.startsWith('Play')));
        if (a) a.onPress(); else setSheet({ kind: 'card', iid: drop.iid });
        return;
      }

      if (drop.zone !== 'battlefield') {
        if (drop.zone === loc.zone) return;
        dispatch({ type: 'move', seat: SEAT, iids: [drop.iid], to: drop.zone as ZoneId, where: 'top' });
        return;
      }

      // The battlefield zone is the whole table view: turn the finger's
      // position into a spot on my mat through the camera.
      const rect = drop.rect!;
      // (My board is under the line, or left of it; let go over theirs, the card goes to the nearest line of mine.)
      const world = camera.toWorld(drop.x - rect.x, drop.y - rect.y - (across ? 0 : splitRef.current));
      // Rules engine on, a card from your hand or command zone: it's cast (or played), not just put
      // there. Asked first, with "put it there without casting" to fix the engine's mistakes.
      const ask = !!rules && !rules.stuck && (loc.zone === 'hand' || loc.zone === 'command');
      const go = (events: TableEvent[]) => (ask ? setSheet({ kind: 'drop-cast', iid: drop.iid, byHand: events }) : dispatch(events));
      // Dropped onto another card: an aura or equipment attaches to it.
      const def = state.defs[card.defId];
      if (def?.typeLine && ATTACHABLE.test(def.typeLine)) {
        const field = fieldsRef.current.get(SEAT)!;
        // The front-most card under the finger.
        const target = [...field.order].reverse().find((id) => {
          const at = field.spots.get(id)!;
          return id !== drop.iid && world.x >= at.x && world.x <= at.x + CARD_W && world.y >= at.y && world.y <= at.y + CARD_H;
        });
        if (target) {
          const events: TableEvent[] = [];
          if (loc.zone !== 'battlefield') events.push({ type: 'move', seat: SEAT, iids: [drop.iid], to: 'battlefield' });
          events.push({ type: 'attach', seat: SEAT, iid: drop.iid, to: target });
          go(events);
          return;
        }
      }

      // On the line under the finger, between its neighbours; a card from elsewhere goes to its own kind's line.
      const own: Band = { creature: 0 as const, other: 1 as const, land: 2 as const }[laneOf(def, card.faceIndex ?? 0, card.faceDown)];
      const pos = dropPosition(state, fieldsRef.current.get(SEAT)!, myMat, drop.iid, world, loc.zone === 'battlefield' ? undefined : own);
      if (loc.zone === 'battlefield') {
        const events: TableEvent[] = [];
        if (card.attachedTo) events.push({ type: 'attach', seat: SEAT, iid: drop.iid, to: null });
        events.push({ type: 'arrange', seat: SEAT, iid: drop.iid, pos });
        dispatch(events);
      } else {
        // A land whose copies are already out goes onto their pile (the table's own placement).
        const twin = own === 2 && me.zones.battlefield.some((id) => state.cards[id].defId === card.defId && !state.cards[id].isToken);
        go([{ type: 'move', seat: SEAT, iids: [drop.iid], to: 'battlefield', ...(twin ? {} : { positions: [pos] }) }]);
      }
    },
    [state, me, dispatch, camera, myMat, rules, elsewhereIds, across],
  );

  // Labs "Combat damage display": calm (default) floats each hit's damage over what was hit.
  const combatLook = useCombatLookSetting();
  // What the board acts out (showRule.ts, the "•••" menu): what stops you and a recap a turn, everything, or nothing.
  // "Recap when I come back" (useAwayRecap.ts), a table game's.
  const [recapOn, setRecapOn] = useState(true);
  useEffect(() => { let live = true; void getAwayRecap().then((v) => live && setRecapOn(v)); return () => { live = false; }; }, []);
  const lookup = useCallback(
    (iid: string) => {
      const card = state.cards[iid];
      return { card, def: card ? shownDef(state, card) : undefined };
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
  // The card shown large at the bottom of the table (FocusPanel).
  const [focus, setFocus] = useState<string | null>(null);
  const focusCard = useCallback((iid: string) => setFocus(iid), []);
  const focusRef = useRef(focus);
  focusRef.current = focus;
  const passTurn = usePassTurn(state, rules ?? null);
  // Power/toughness on the board: the engine's layer-7 result when it's on, else printed + counters.
  const ptEngine = rules ? { overlay: rules.snap.overlay, behaviourOf: rules.catalog.behaviourOf } : undefined;
  // What the coming combat damage kills: said on the cards before it happens.
  const dying = useMemo(() => (rules?.catalog ? combatDies(state, rules.catalog.behaviourOf) : undefined), [state, rules?.catalog]);
  const ptFor = useCallback((iid: string) => ptOf(state, iid, ptEngine), [state, rules?.snap, rules?.catalog]); // eslint-disable-line react-hooks/exhaustive-deps
  // Summoning-sick creatures (engine on): a small "zZ" so players see why one can't attack or tap; with a card that
  // cares (Goro-Goro), a "new" mark on creatures that entered this turn and aren't sick.
  // What stands on the combat stage (stageModel.ts): worked out when the picks or the table change, never at a mere drawing.
  const inCombat = !!fighting?.attackers.some((a) => state.cards[a.iid]);
  /** It is all dealt, and somebody still has the priority of that combat: nothing more comes, and the table's own line says what the stop is for. */
  const dealtOut = laneOpen && !!rules && damageDone({ table: state, overlay: rules.snap.overlay });
  const laneDamage = useMemo(() => (dealtOut ? NO_DAMAGE : laneOpen && rules?.catalog ? combatDamageOf({ table: state, overlay: rules.snap.overlay }, rules.catalog.behaviourOf) : null), [laneOpen, state, rules?.snap, rules?.catalog]); // eslint-disable-line react-hooks/exhaustive-deps
  const blockPicking = pick.active && pick.ask?.kind === 'block';
  const laneThrough = useMemo(() => {
    if (!laneOpen || !inCombat || !rules?.catalog) return null;
    // Choosing blockers: as picked so far (the pick's own count, one run of the damage plan per pick). Else as the table stands.
    if (blockPicking) return pick.count?.by ?? null;
    const f = forecast(state, rules.snap.overlay, rules.catalog.behaviourOf);
    return f ? throughBy(f, rules.snap.overlay) : null;
  }, [laneOpen, inCombat, blockPicking, pick.count, state, rules?.snap, rules?.catalog]); // eslint-disable-line react-hooks/exhaustive-deps
  // While its damage is divided, what an attacker sends past its blockers is what the taps say now (the group's total follows).
  const dmgPast = useMemo(() => (dmg.active ? new Map(dmg.rows.map((r) => [r.row.iid!, r.row.parts.reduce((n, part, k) => n + (part.past ? r.amounts[k] ?? 0 : 0), 0)])) : null), [dmg.active, dmg.rows]);
  const kwFor = useCallback((iid: string) => keywordIcons(state, iid, ptEngine), [state, rules?.snap, rules?.catalog]); // eslint-disable-line react-hooks/exhaustive-deps
  const has = useCallback((iid: string, key: string) => kwFor(iid).some((k) => k.key === key), [kwFor]);
  // (Your attack is sent and the engine asks at whom each goes, a message for each in a game on the line: it stands as you sent it.)
  const sentAs = useRef<StageModel | null>(null);
  const asSent = laneOpen && declaring(state, rules?.snap) && rules?.snap.pending?.seat === SEAT ? sentAs.current : null;
  // Those whose damage was divided here: their blockers stand one by one, and go on so until this combat is over (a pile again before the blow would be a motion for nothing).
  const apartNow = useRef<{ of: string; ids: ReadonlySet<string> }>({ of: '', ids: NOBODY }), combatIs = fighting ? `${state.turn}:${fighting.attackingSeat}` : '';
  if (combatIs && apartNow.current.of !== combatIs) apartNow.current = { of: combatIs, ids: NOBODY };
  if (dmg.active && dmg.rows.some((r) => !apartNow.current.ids.has(r.row.iid!))) apartNow.current = { of: combatIs, ids: new Set([...apartNow.current.ids, ...dmg.rows.map((r) => r.row.iid!)]) };
  const apart = apartNow.current.ids;
  const stage = useMemo(() => asSent ?? (laneOpen && rules && laneDamage ? stageModel(state, rules.snap, {
    pick: { ask: pick.ask, active: pick.active, pairs: pick.pairs, sent: pick.sent, follows: pick.follows }, damage: laneDamage, dealt: dealtOut,
    // (While a division is asked for there is no forecast: an attacker nobody blocks still deals all of its damage.)
    through: laneThrough || dmgPast ? (iid) => dmgPast?.get(iid) ?? laneThrough?.[iid] ?? (dmgPast && fighting?.attackers.some((a) => a.iid === iid && !a.blocked && !a.blockedBy.length) ? laneDamage(iid) : null) : undefined, ptFor, tramples: (iid) => has(iid, 'trample'), apart,
  }) : null), [asSent, laneOpen, state, rules?.snap, pick.ask, pick.active, pick.pairs, laneDamage, laneThrough, dmgPast, ptFor, has, apart]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!asSent) sentAs.current = stage?.picking === 'attack' ? { ...stage, picking: null } : null;
  /** "Whole table": the lane is folded to its step track, their board has the room, whoever fights stands at home. */
  const [whole, setWhole] = useState(false);
  /** What brought it back last: a card lifted. */
  const [quick, setQuick] = useState(false);
  // The damage moment: the lane holds for the blow, the rest stands still, and it is all drawn once when the lane closes.
  const blow = useBlow(state, laneOpen && !!stage, (b) => {
    const snap = snapshotOf(b.before);
    if (!snap || !rules?.catalog) return null;
    const at: TableState = { ...b.before, step: 'combat_damage' }, of = { ...snap, pending: undefined, overlay: { ...snap.overlay, combat: b.combat } };
    const look: StageLook = {
      pick: NO_PICK, damage: combatDamageOf({ table: b.before, overlay: snap.overlay }, rules.catalog.behaviourOf), through: (iid) => b.through[iid] ?? 0, ptFor, tramples: (iid) => keywordIcons(b.before, iid, ptEngine).some((k) => k.key === 'trample'), apart,
    };
    // A pile of blockers that only some fall of (somebody else divided the damage): each stands by itself, as when you divide
    // it, so each that falls has its own skull. No room for that: those that fall are one card, those that live another.
    const m = stageModel(at, of, look), fate = (iid: string) => b.beats.findIndex((x) => x.dead.has(iid));
    const torn = [...m.fights.values()].filter((f) => f.blockers.some((c) => c.iids.some((x) => fate(x) !== fate(c.iids[0])))).map((f) => f.attacker.key);
    if (!torn.length) return m;
    const all = new Set([...apart, ...torn]), { width, height } = laneSize.current;
    if (!roomApart(at, of, look, all, width, height)) return stageModel(at, of, { ...look, fate });
    if (combatIs) apartNow.current = { of: combatIs, ids: all };
    return stageModel(at, of, { ...look, apart: all });
  }, whole, dealtOut);
  standing.current = blow.holding || rowsKept;
  const still = useStill(blow.holding);
  const blowOn = !!blow.said;
  /** The lane begins to close, in this drawing: what changes places now goes there (only now: a later change is simply drawn). */
  const closing = blowOn && !blow.holding;
  const closings = useRef({ on: false, n: 0 });
  const glides = closing && !closings.current.on ? closings.current.n + 1 : 0;
  useEffect(() => { closings.current = { on: closing, n: closings.current.n + (closing ? 1 : 0) }; }, [closing]);
  // (Set while drawing, not after it: the board is drawn once for it, not twice.)
  if (rowsKept !== blow.holding) setRowsKept(blow.holding);
  if (!glides) gliding.current = null;
  else if (!rowsKept && before.current && moved(before.current.field, fields.get(SEAT)!)) gliding.current = reduce ? 'still' : 'go';
  unseen.current = glides ? 'there' : null;
  if (!blow.holding && !rowsKept) before.current = { field: fieldOf(SEAT)!, state };
  /** The lane is on screen, or its last words are: the box with the combat's rows waits until it is asked for. */
  const laneUp = laneOpen || blowOn;
  const laneSums = useMemo(() => (stage?.totals ?? []).map((t) => ({ name: t.name, total: t.total ?? 0 })), [stage]);
  /** The strip's words while there is nothing to pick; a spell on the stack or a question of its own has the event line. */
  const says = useMemo(() => (stage && rules && !dealtOut && !onBoard && !rules.snap.stack.items.length && rules.snap.pending?.seat !== SEAT ? laneWords(state, rules.snap, stage, () => blocksToCome(state, rules.catalog.behaviourOf, SEAT)) : null), [stage, state, rules?.snap, onBoard]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Attackers that one creature can't block alone (menace), with one in front of them so far. */
  const needs = useMemo(() => {
    const m = new Map<string, number>();
    if (blockPicking) for (const f of stage?.fights.values() ?? []) if (f.blockers.reduce((n, b) => n + b.iids.length, 0) === 1 && has(f.attacker.iids[0], 'menace')) m.set(f.attacker.iids[0], 2);
    return m;
  }, [blockPicking, stage, has]);
  // (Too little above it for the lane and the names: the line goes down with the opening, just enough, and stays there.)
  const laneLine = Math.max(lineAt, Math.min(leastLine(handW, boardsH), Math.max(lineAt, boardsH - ROOM_MINE)));
  splitRef.current = laneOpen ? laneLine : lineAt;
  // A card in the lane: choosing attackers it comes home; choosing blockers it is the attacker to block (or the blocker to take off); else it is read.
  const onLaneCard = useCallback((key: string) => {
    const p = pickRef.current, iid = keyCard(key);
    // Dividing damage, a blocker tapped takes one more (the card's own tap: a number's touch area stretched over it would share the finger with it). Held, it opens.
    if (dmgRef.current.active) {
      const same = stageNow.current?.cards.get(key)?.iids ?? [iid];
      for (const { row } of dmgRef.current.rows) { const k = row.parts.findIndex((x) => same.includes(x.id)); if (k >= 0) { dmgRef.current.tap(row.iid!, k); return; } }
    }
    if (p.active && p.ask?.kind === 'attack') {
      const at = stageRef.current?.placeOf(iid);
      if (at && p.laneTap(iid, at)) return;
      const seat = stateRef.current.cards[iid]?.controller;
      const to = p.ask.targets.find((t) => t.planeswalker === iid) ?? (p.lifted.length ? p.ask.targets.find((t) => t.key === `p${seat}`) : undefined);
      if (to) { p.target(to.key); return; }
    } else if (p.active) {
      const at = stageRef.current?.placeOf(key);
      if ((at && p.laneTap(iid, at)) || p.tap(iid)) { setFocus(null); return; }
    }
    setFocus(iid);
  }, []);
  const dividing = useMemo(() => (dmg.active ? new Map(dmg.rows.map((r) => [r.row.iid!, { parts: r.row.parts, amounts: r.amounts }])) : null), [dmg.active, dmg.rows]);
  const onLanePart = useCallback((attacker: string, part: number) => dmgRef.current.tap(attacker, part), []);
  const onLaneAll = useCallback((key: string) => pickRef.current.allHere(key), []);
  const onLaneTarget = useCallback((key: string) => pickRef.current.target(key), []);
  const lifting = useCallback(() => pickRef.current.active && pickRef.current.lifted.length > 0, []);
  const toggleWhole = useCallback((seat?: number) => { if (seat !== undefined) show(seat); pickRef.current.rest(); setQuick(false); setWhole((w) => !w); }, [show]);
  const unfold = useCallback(() => { setQuick(true); setWhole(false); }, []);
  // Damage arriving, or to be divided, brings it back first, then comes its moment; and so does a card lifted by a tap.
  const upNow = pick.active ? pick.blocker ?? pick.lifted.join(' ') : '', up = useRef({ lifted: upNow, dividing: dmg.active });
  if (whole && (!laneOpen || blow.holding || (dmg.active && !up.current.dividing))) setWhole(false);
  else if (whole && upNow && upNow !== up.current.lifted) unfold();
  up.current = { lifted: upNow, dividing: dmg.active };
  const folded = whole && !!stage && !blow.holding;
  useLayoutEffect(() => { setFolded(folded); }, [folded]);
  useEffect(() => () => setFolded(false), []);
  /** The room above the folded lane, for the small boards: kept until the lane closes, so they don't change under the eye as they go. */
  const room = useRef<number | undefined>(undefined);
  if (folded) room.current = laneLine - FOLD_H; else if (!laneOpen) room.current = undefined;
  // A line drawn from one of your creatures (DragLayer `aim`): what stands where the finger lifts is worked out from the
  // lane's own layout, nothing is measured.
  const stageRef = useRef<StageHandle | null>(null);
  const aimDrop = useCallback((drop: Drop) => {
    const { rect, iid: id } = drop, st = stageRef.current;
    if (!rect || !st) return;
    const from = id.startsWith(LANE_ID), key = from ? id.slice(LANE_ID.length) : id, iid = keyCard(key);
    const hit = st.hit(drop.x - rect.x, drop.y - rect.y), p = pickRef.current;
    const attack = p.ask?.kind === 'attack', to = attack ? hit.target : hit.attacker;
    const was = from ? st.placeOf(key) : null;
    // (Let go over the line but at nobody, or on your own side: home.)
    const moved = !to && !from ? null : p.dropAt(iid, was, to ? (attack ? [to] : laneMates(to)) : null);
    const c = drop.carried;
    if (c) st.land(moved?.[0] ?? iid, { x: c.x - rect.x, y: c.y - rect.y, width: c.width, height: c.height });
    if (moved) setFocus(null);
  }, []);
  aimRef.current = aimDrop;
  // In the lane, so away from its row: your creatures sent, attacking, or in front of an attacker.
  const away = useMemo(() => (stage ? new Set([...stage.cards.values()].filter((c) => c.role !== 'picture').flatMap((c) => c.iids)) : undefined), [stage]);
  /** Of theirs: the same set until another one fights, so the small boards are not drawn for your own picks. */
  const theirsKey = away ? [...away].filter((x) => state.cards[x]?.controller !== SEAT).join(' ') : '';
  const theirFighters = useMemo(() => (theirsKey ? new Set(theirsKey.split(' ')) : undefined), [theirsKey]);
  // A drag from any creature of yours is answered while the lane is open: sent, a line, or why not now. (The same set from
  // the opening to the close: a step of the combat draws no card for it.)
  const creaturesMine = useMemo(() => (laneOpen ? state.players[SEAT].zones.battlefield.filter((x) => !!creatureNow(state, x, ptEngine)).join(' ') : ''), [laneOpen, state, rules?.snap]); // eslint-disable-line react-hooks/exhaustive-deps
  const aimable = useMemo(() => (creaturesMine ? new Set(creaturesMine.split(' ')) : null), [creaturesMine]);
  const [note, setNote] = useState<{ why: string; next: string } | null>(null);
  const laneMoment = laneOpen ? `${stage?.step}:${stage?.choosing}:${stage?.picking}` : '';
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), COMBAT_TIMES.notYet);
    return () => clearTimeout(t);
  }, [note]);
  useEffect(() => { setNote(null); }, [laneMoment]);
  const dealtRef = useRef(false);
  dealtRef.current = dealtOut;
  const notNow = useCallback((id: string) => {
    const p = pickRef.current, m = stageNow.current, iid = id.startsWith(LANE_ID) ? keyCard(id.slice(LANE_ID.length)) : id;
    if (p.active && p.ask) return !id.startsWith(LANE_ID) && p.cant(iid);
    if (m) { setNote(laneNote(stateRef.current, m, dealtRef.current)); unfold(); }
    return true;
  }, [unfold]);
  // (Lifted by a tap: a step forward and a thin gold edge. The rest of your half stays as it always is.)
  const laneForward = useMemo(() => (laneOpen && pick.active ? new Set((pick.blocker ? [pick.blocker] : pick.lifted).flatMap((x) => pileAmong(stateRef.current, pick.ask!, x))) : null), [laneOpen, pick.active, pick.ask, pick.blocker, pick.lifted]);
  const homeRef = useRef<(iid: string) => Box | null>(() => null);
  const homeOf = useCallback((iid: string) => homeRef.current(iid), []);
  /** Attackers drawn as one card: a line to it may go to any of them. */
  const stageNow = useRef(stage);
  stageNow.current = stage;
  const laneMates = useCallback((key: string) => stageNow.current?.cards.get(key)?.iids ?? [key], []);
  // Choosing attackers, a drag carries the card itself (DragLayer Carry): from where it lies now, drawn as the lane draws it.
  // Choosing blocks it stays, and a line goes from its middle to the finger.
  const carrying = laneOpen ? (pick.active && pick.ask?.kind) || 'none' : null;
  const carryRef = useRef({ ptFor, kwFor, dropping: (_iid: string): number => 1 });
  carryRef.current = { ptFor, kwFor, dropping: (iid) => { const a = pickRef.current.ask; return a ? pileAmong(stateRef.current, a, iid).filter((x) => !pickRef.current.pairs.has(x)).length : 1; } };
  const carry = useMemo<Carry | null>(() => (carrying ? {
    not: notNow,
    line: carrying === 'block',
    boxOf: (id, r) => {
      const lane = id.startsWith(LANE_ID), b = lane ? stageRef.current?.view(stateRef.current)?.card(id.slice(LANE_ID.length)) : homeRef.current(id);
      return b ? { x: b.x + r.x, y: b.y + r.y, width: b.width, height: b.height } : null;
    },
    whole: (id) => id.startsWith(LANE_ID) || carryRef.current.dropping(id) < 2,
    draw: (id, width) => {
      const lane = id.startsWith(LANE_ID), iid = lane ? id.slice(LANE_ID.length) : id, st = stateRef.current, card = st.cards[iid];
      return card ? <LightCard card={card} def={shownDef(st, card)} pt={carryRef.current.ptFor(iid)} kws={carryRef.current.kwFor(iid).slice(0, 3)} width={width} count={lane ? [...(stageNow.current?.cards.values() ?? [])].find((c) => c.role !== 'picture' && c.iids.includes(iid))?.iids.length ?? 1 : 1} /> : null;
    },
  } : null), [carrying, notNow]);
  const onDragBegin = unfold;
  const onTableTouch = useCallback(() => { stageRef.current?.finish(); camera.settle?.(); }, [camera]);
  // (In the middle of a combat it is there from the first drawing, on the height the table will most likely have: the
  // boards as they lie without it are never seen.)
  const laneCanOpen = laneOn.current && (tableH > 0 || !!stage);
  // What the game stopped this player for, and the cards the live show then points at: in the lane they are never out of sight.
  const stopped = rules ? stopOf(state, passTurn.passing) : null;
  const stopWhy = showOn && stopped ? aimWords(stopped, state).why : undefined;
  const pointsAt = showOn && stopped ? (({ moment: m }) => [...m.sources.map((s) => s.iid), ...m.aims.slice(0, 16)].join(' '))(aimOf(stopped, state)) : '';
  const shows = useMemo(() => (showOn ? new Set(pointsAt.split(' ').filter(Boolean)) : null), [showOn, pointsAt]);
  const laneAs = (fold: boolean) => (laneCanOpen ? {
    open: !!stage, veiled: !!stage && !fold, line: laneLine, above: fold ? laneLine - FOLD_H : undefined, room: room.current,
    node: <CombatStage state={state} model={stage} width={handW} height={boardsH} measured={tableH > 0} line={stage ? laneLine : lineAt} ptFor={ptFor} kwFor={kwFor} homeOf={homeOf} handle={stageRef} selected={pick.there?.iid ?? null} refused={pick.refused?.at === 'note' ? null : pick.refused} note={pick.refused?.at === 'note' ? { why: pick.refused.text } : note} onTarget={onLaneTarget} lifting={lifting} onAll={onLaneAll} onCard={onLaneCard} onRead={focusCard} onWhole={toggleWhole} whole={fold} quick={quick} dividing={dividing} onPart={onLanePart} needs={needs} shows={shows} />,
  } : null);
  const lane = useMemo(() => laneAs(folded), [laneCanOpen, stage, folded, quick, laneLine, lineAt, handW, boardsH, tableH > 0, state, ptFor, kwFor, homeOf, pick.there?.iid, pick.refused?.text, pick.refused?.at, note, onLaneTarget, onLaneAll, onLaneCard, focusCard, dividing, onLanePart, needs, shows]); // eslint-disable-line react-hooks/exhaustive-deps
  // (Damage that arrives while it is folded: the table stands still for the moment, but with the lane back.)
  const tableNode = (node: ReactElement<{ lane?: typeof lane }>) => still(node, folded ? cloneElement(node, { lane: laneAs(false) }) : undefined);
  const sick = useMemo(() => (rules ? creatureTurnMarks(state, rules.catalog.behaviourOf) : undefined), [state, rules?.snap, rules?.catalog]); // eslint-disable-line react-hooks/exhaustive-deps
  // Keywords as small icons on each permanent (engine on), temporary ones included; tapping lists them.
  // …and what it remembers or has on it for a while: a chosen type, a Class level, goaded, a regeneration shield, "can't block".
  // The card that made it a creature (or set its size) comes first: "1/1" on a Forest with no reason was a riddle.
  const creatureFor = useCallback((iid: string) => creatureNow(state, iid, ptEngine), [state, rules?.snap, rules?.catalog]); // eslint-disable-line react-hooks/exhaustive-deps
  const isCreatureNow = useCallback((iid: string) => !!creatureFor(iid), [creatureFor]);
  const madeCreature = (iid: string) => { const c = causeChip(state, iid, ptEngine, SEAT); return [...(c ? [c] : []), ...typeChips(state, iid, ptEngine).filter((t) => !c || t.name !== 'Creature')]; };
  const typesFor = useCallback((iid: string) => [...madeCreature(iid), ...dutyChips(state, iid, ptEngine, SEAT), ...permanentStatus(state, iid)], [state, rules?.snap, rules?.catalog]); // eslint-disable-line react-hooks/exhaustive-deps
  // A card's details, in lines (FocusPanel, CardPeek): keywords and counters with their sources, what it
  // remembers or has on it, what is attached to it and what it is attached to.
  // (`panel`: the tap panel, which draws linked cards as cards and says where an exiled card is linked: not again in words.)
  // Hand cards a "can't cast" rule stops (Reflector Mage): dimmed, and why when one is lifted.
  const barred = useMemo(() => (rules ? castBarred(state, SEAT, ptEngine) : undefined), [state, rules?.snap, rules?.catalog]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The engine can't run all of this card (an ability it can't read, no behaviour): said on its details. */
  const notKnown = rules ? (iid: string) => !!unknownNoteAt(state, iid, rules.catalog.behaviourOf) : undefined;
  const detailLines = (iid: string, panel = false) => [...iconLines(state, iid, ptEngine), ...dutyChips(state, iid, ptEngine, SEAT).map((s) => `${s.name} · ${s.source}`), ...permanentStatus(state, iid, SEAT, { links: !panel }).map((s) => [s.name, s.source, s.until].filter(Boolean).join(' · ')), ...attachmentLines(state, iid, SEAT)];
  // Table games: what the other players just did, for the line above the buttons.
  const [plays, dropPlay, clearPlays] = usePlayFeed(state, state.players.length > 1, !!rules);
  const recap = useTurnRecap(state);
  // The event line comes up over the foot of the table: the hand, the round buttons and a card's details go up with it.
  const [lineH, setLineH] = useState(0);
  const lift = useLift(lineH);
  /** The lane's own words stand over the foot; and whether they did in the drawing before. */
  const strip = blowOn || (laneOpen && (pick.active || dmg.active || !!says)), stripWas = useRef(false);
  useEffect(() => { stripWas.current = strip; }, [strip]);
  // The combat's rows: open by themselves only where there is room for them, and never after the lane, which has shown it
  // all (they would come up over the boards as it closes); the line opens them anywhere. (null: not said yet.)
  const [combatSaid, setCombatOpen] = useState<boolean | null>(null);
  const combatOpen = combatSaid ?? (!laneCan && isTablet(winW, winH));
  if (combatSaid && laneUp) setCombatOpen(null);
  // An earlier turn's combat stays closed until it is opened, and only during that turn.
  const [combatReread, setCombatReread] = useState('');
  const turnKey = `${state.turn}|${state.activeSeat}`;
  // Over the lane it opens only when asked for, and for that combat.
  const [combatAsked, setCombatAsked] = useState(false);
  if (combatAsked && !laneUp) setCombatAsked(false);
  const openCombat = useCallback((earlier: boolean) => (earlier ? setCombatReread(turnKey) : laneUp ? setCombatAsked(true) : setCombatOpen(true)), [turnKey, laneUp]);
  const openThisCombat = useCallback(() => setCombatAsked(true), []);
  const foldCombat = useCallback((earlier: boolean) => (earlier ? setCombatReread('') : laneUp ? setCombatAsked(false) : setCombatOpen(false)), [laneUp]);
  // The big card of the combat that ended it, for you ('out') or for everyone ('end'). Closed, it stays closed: the board can be
  // seen, the combats after it are the event line's (tapped, they open as ever). The end of the game shows its own once more.
  const ended = state.players.length > 1 && state.players.filter((p) => !p.lost).length < 2;
  const overKey = ended ? 'end' : state.players[SEAT].lost ? 'out' : '';
  const [closedOver, setClosedOver] = useState('');
  useEffect(() => { if (!overKey) setClosedOver(''); }, [overKey]);
  const closeOver = useCallback(() => { setClosedOver(overKey); setCombatOpen(false); setCombatReread(''); }, [overKey]);
  const openStack = useCallback(() => setSheet({ kind: 'stack' }), []);
  const openLog = useCallback((from?: number) => setSheet({ kind: 'log', from }), []);
  // "This was wrong": what this seat sees, read as it is; the game is not touched (faultReport.ts).
  const flag = useCallback((line?: LogLine | null) => setSheet({ kind: 'report', line: line ?? null }), []);
  const flagNow = useCallback(() => setSheet({ kind: 'report' }), []);
  const [noted, setNoted] = useState<{ ok: boolean; n: number } | null>(null);
  const tableId = visit?.id, serverSeat = seats?.mySeat;
  const moment = useMemo(() => ({ view: state, log: game.log, soloLog: game.soloLog, table: tableId !== undefined ? { id: tableId, seat: serverSeat ?? 0 } : null }), [state, game.log, game.soloLog, tableId, serverSeat]);
  /** The last combat's rows (this turn's, or the last one against you) stay readable from the log. */
  const combatFromLog = () => {
    const t = rules && combatTable(state, rules.catalog.behaviourOf, SEAT);
    return t ? () => { setSheet({ kind: 'none' }); openCombat(!!t.earlier); } : undefined;
  };
  const showPeek = rules?.showPeek;
  // The card panel's picture, tapped: the card large (CardPeek). With the engine off there is no `rules` to keep which one.
  const [read, setRead] = useState<RulesControls['peek']>(null);
  const readCard = useCallback((iid: string, turned: boolean) => (showPeek ?? setRead)({ iid, turned }), [showPeek]);
  const readEvent = useCallback((iid: string) => (showPeek ? showPeek({ iid }) : setFocus(iid)), [showPeek]);
  const revealLine = useCallback((l: LogLine) => showsReveal(reveals.reveal, l), [reveals.reveal]);
  const gameRef = useRef(game);
  gameRef.current = game;
  const toggleTap = useCallback((iid: string) => {
    const c = stateRef.current.cards[iid];
    if (c) dispatch({ type: 'tap', seat: SEAT, iids: [iid], tapped: !c.tapped });
  }, [dispatch]);
  // Rules engine on: a tap opens the card (you usually want to read it); a long-press taps it,
  // asking which {T} ability when it has one.
  const rulesRef = useRef(rules);
  rulesRef.current = rules;
  // A question asks to pick among cards on the table (they are ringed there): a tap on one picks it and
  // brings the question back with it picked, to confirm (Gabo: "I want to see the cards it's asking me about").
  const pickForQuestion = (iid: string) => {
    const r = rulesRef.current;
    if (!r || !pickOnTable(r.snap, iid, stateRef.current)) return false;
    r.reopenPrompt();
    return true;
  };
  // Attackers and blockers: a tap picks; any other card (or a long press) opens as usual, to be read.
  const pickForCombat = (iid: string) => {
    if (!pickRef.current.active) return false;
    if (pickRef.current.tap(iid)) setFocus(null);
    else setFocus(iid);
    return true;
  };
  const onFieldTap = useCallback((iid: string) => {
    if (attachFromRef.current) { onBattlefieldTap(iid); return; }
    if (pickForCombat(iid)) return;
    if (pickForQuestion(iid)) return;
    setFocus(iid);
  }, [onBattlefieldTap]); // eslint-disable-line react-hooks/exhaustive-deps
  // The card tucked under a hideaway permanent (702.75a): shown large to whoever controls the permanent now;
  // for anyone else the permanent's details (which say a card is hidden there, as a back).
  const onTucked = useCallback((host: string, hiddenIid: string) => {
    const r = rulesRef.current;
    const st = stateRef.current;
    if (r && lookUnder(st, host, SEAT) === hiddenIid) r.showPeek({ iid: hiddenIid, caption: tw('linked.under', { name: hostName(st, host, SEAT) }) });
    else setFocus(host);
  }, []);
  const onFieldLongPress = useCallback((iid: string) => {
    if (pickRef.current.active) { setFocus(iid); return; }
    if (pickForQuestion(iid)) return;
    const c = stateRef.current.cards[iid];
    const r = rulesRef.current;
    if (!c || !r || c.controller !== SEAT) { setFocus(iid); return; }
    if (!c.tapped && r.tapAbilities(iid).length) r.pickTap(iid);
    else toggleTap(iid);
  }, [toggleTap]); // eslint-disable-line react-hooks/exhaustive-deps
  // A basic land, or a land in a pile with its copies: one tap taps it for its mana (nobody needs to read it, and
  // the next copy is right behind it), one on a tapped one untaps it; a long press opens it (Gabo, 2026-12-24).
  // Tapping the wrong land: untapping it takes its mana back too (an undo), while nothing else has happened since.
  const manaTaps = useRef<{ def: string; before: number; after: number | null }[]>([]);
  useEffect(() => {
    const last = manaTaps.current[manaTaps.current.length - 1];
    if (last && last.after === null && state.seq !== last.before) last.after = state.seq;
  }, [state.seq]);
  const onLandTap = useCallback((iid: string) => {
    if (attachFromRef.current) { onBattlefieldTap(iid); return; }
    if (pickForCombat(iid)) return;
    if (pickForQuestion(iid)) return;
    const c = stateRef.current.cards[iid];
    const r = rulesRef.current;
    // (While a card is shown large, a tap on another only shows that one.)
    if (!c || !r || c.controller !== SEAT || focusRef.current) { setFocus(iid); return; }
    const last = manaTaps.current[manaTaps.current.length - 1];
    if (c.tapped && last?.after === stateRef.current.seq && last.def === c.defId && gameRef.current.canUndo) {
      manaTaps.current.pop();
      gameRef.current.undo();
      return;
    }
    const list = c.tapped ? [] : r.tapAbilities(iid);
    if (!list.length) toggleTap(iid);
    else if (list.length === 1 && list[0].mana && !list[0].cost && !list[0].disabled) {
      const before = stateRef.current.seq;
      if (r.act({ kind: 'activate', seat: SEAT, iid, index: list[0].index, face: list[0].face })) manaTaps.current.push({ def: c.defId, before, after: null });
    }
    else r.pickTap(iid);
  }, [onBattlefieldTap, toggleTap]); // eslint-disable-line react-hooks/exhaustive-deps
  // The zoomed-in hand (HandFan) and the card lifted in it.
  // Deciding to keep: the hand is open, its cards big enough to read; it closes when the game starts.
  const deciding = mulligan && !(me.kept && me.toBottom === 0);
  const [handOpen, setHandOpen] = useState(deciding);
  const wasDeciding = useRef(deciding);
  useEffect(() => {
    if (wasDeciding.current === deciding) return;
    wasDeciding.current = deciding;
    setHandOpen(deciding);
    setHandSel(null);
  }, [deciding]);
  const [rollRead, setRollRead] = useState(false);
  /** A shared table: the players whose loss was read (their seats). */
  const [outRead, setOutRead] = useState<number[]>([]);
  const [handSel, setHandSel] = useState<string | null>(null);
  const togglePick = useCallback(
    (iid: string) =>
      setBottomPicks((p) => (p.includes(iid) ? p.filter((x) => x !== iid) : p.length < me.toBottom ? [...p, iid] : p)),
    [me.toBottom],
  );
  const openHand = useCallback((iid: string | null) => {
    setFocus(null);
    setHandSel(iid);
    setHandOpen(true);
  }, []);
  const closeHand = useCallback(() => { setHandOpen(false); setHandSel(null); }, []);
  // The card shown large covers the bottom of the table: its own spot on the battlefield stays in sight above it.
  const [panelBox, setPanelH] = useState(0);
  const panelH = panelBox && panelBox + lineH;
  const lifted0 = useRef(false);
  useEffect(() => {
    const host = focus ? rootHost(state, focus) : null;
    const seat = host ? [...fields].find(([, f]) => f.spots.has(host))?.[0] : undefined;
    if (seat !== undefined && panelH) {
      const at = fields.get(seat)!.spots.get(host!)!;
      // (Of their board, only what the panel covers past mine.)
      const covered = seat === SEAT || across ? panelH : panelH - (tableH - splitRef.current);
      cameraOf(seat).keepAbove(covered > 0 ? { x: at.x, y: at.y, width: CARD_W, height: CARD_H } : null, Math.max(0, covered));
      cameraOf(seat === SEAT ? theirSeat ?? SEAT : SEAT)?.keepAbove(null, 0);
      lifted0.current = true;
    } else if (lifted0.current) { lifted0.current = false; camera.keepAbove(null, 0); if (split) theirCamera.keepAbove(null, 0); }
  }, [focus, panelH, fields, camera, theirCamera]); // eslint-disable-line react-hooks/exhaustive-deps
  // Picking on the table: nothing over it, your own creatures in sight (the attackers to block are in the bar).
  const pickKey = pick.active ? `${state.turn}|${pick.ask!.kind}` : '';
  useEffect(() => {
    if (!pickKey) return;
    setFocus(null);
    closeHand();
    watch(SEAT);
  }, [pickKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const onHandTap = useCallback(
    (iid: string) => {
      if (choosingBottom) togglePick(iid);
      else openHand(iid);
    },
    [choosingBottom, togglePick, openHand],
  );
  const handMove = (iid: string, to: ZoneId) => {
    if (dispatch({ type: 'move', seat: SEAT, iids: [iid], to })) setHandSel(null);
  };

  // ── Library tools ────────────────────────────────────────────────────────
  const libSize = me.zones.library.length;
  const askNumber = (title: string, initial: number, onConfirm: (n: number) => void) =>
    setSheet({ kind: 'number', title, initial, max: libSize, onConfirm });

  const searchRow = <SheetAction key="search" label={tw('sheets.search')} hint="tutor" disabled={libSize === 0 || mulligan} onPress={() => openPeek('all', { kind: 'zone', zone: 'library' })} />;
  const topRow = <SheetAction key="look" label={tw('sheets.look')} hint="scry, surveil" disabled={libSize === 0 || mulligan} onPress={() => askNumber(tw('sheets.lookAsk'), 3, (n) => openPeek({ top: n }, { kind: 'look', count: n }))} />;
  const lookRows = rules ? [searchRow, topRow] : [topRow, searchRow];

  const roll = (sides: number) => {
    const e = diceEvent(SEAT, sides);
    if (e.type === 'dice') {
      dispatch(e);
      setLastRoll(sides === 2 ? (e.result === 1 ? 'Heads' : 'Tails') : `d${sides}: ${e.result}`);
    }
  };

  const undoWhat = useUndoName(state);
  // (The same from one drawing to the next: a player nothing changed for is not drawn again.)
  const openPlayer = useCallback((seat: number) => setSheet({ kind: 'player', seat }), []), openLife = useCallback(() => setSheet({ kind: 'life' }), []);
  const playersRow = (column: boolean) => <HeldLives on={blow.holding} state={state} draw={(shown) => (
    <PlayersRow
      state={shown}
      deckName={deck.name}
      behaviourOf={behaviourOf}
      seats={seats}
      watching={watching}
      onWatch={watch}
      onDetails={openPlayer}
      onLife={openLife}
      beat={signal.beat}
      // Top right in portrait (Gabo); in the landscape column beside your life.
      undo={{ can: game.canUndo, onPress: () => { passTurn.off(); game.undo(); }, what: undoWhat }}
      column={column}
    />
  )} />;
  // Safety net (touchWatch.ts): what should be covering the board now; a finger that reaches the board anyway shows the pill.
  const nonceBase = useRef({ q: '', n: 0 });
  const askedKey = rules?.snap.pending?.seat === SEAT ? `${rules.snap.pending.kind}|${rules.snap.pending.text}` : '';
  if (nonceBase.current.q !== askedKey) nonceBase.current = { q: askedKey, n: rules?.promptNonce ?? 0 };
  const openKey = sheet.kind !== 'none' ? `sheet:${sheet.kind}`
    : reveals.open ? 'reveal'
    : rules && (rules.payAsk || rules.manaSheet || rules.tapPicker || rules.abilityPicker || rules.countAsk || rules.peek) ? 'engine-sheet'
    : !rules && read ? 'read'
    // (Brought back twice already: its plain list is on the table itself, QuestionPrompt.)
    : rules && askedKey && !onBoard && !rules.promptHidden && !rules.promptBlocked && !questionHeld && rules.promptNonce - nonceBase.current.n < 2 ? 'question'
    : null;
  const net = useTouchNet(openKey);
  const outside = useOutsideTaps();
  const shownAgain = useRef<SheetState | null>(null);
  const showWaiting = () => {
    net.clear();
    if (sheet.kind !== 'none') {
      // Once more from the start; if that didn't bring it either, it is let go.
      const again = shownAgain.current === sheet ? null : sheet;
      shownAgain.current = again;
      close();
      if (again) setTimeout(() => setSheet((now) => (now.kind === 'none' ? again : now)), SHEET_SETTLE_MS);
      return;
    }
    if (reveals.open) reveals.setOpen(false);
    rules?.reopenPrompt();
  };
  const gameOver = !!me.lost || (state.players.length > 1 && state.players.every((p) => p.seat === SEAT || p.lost));
  // Only what asks for something; the rest is in Stack and history (UX-15).
  const toDo = rules && !gameOver ? notesToDo(rules.recent) : [];
  // …and what the engine did by itself: it changed a declaration, skipped a step.
  const changed = rules && !gameOver ? notesChanged(rules.recent) : [];
  // Your counters (energy, experience…), the monarch, emblems, effects on you: small badges; a tap says what each is.
  const badges = <PlayerBadges state={state} seat={SEAT} behaviourOf={behaviourOf} dispatch={(e) => dispatch(e)} onCard={focusCard} />;
  // Being cast: the engine keeps the card in the hand until it resolves; it says so and isn't offered to discard.
  const onStack = castFromHand(state, SEAT);
  const tiny = !wide && winW < TINY_BAR_W;
  // The open hand's lifted card: its buttons go in the bar (Cast or Play, More; Discard with the engine off).
  const lifted = handOpen && handSel && !choosingBottom && !mulligan && (me.zones.hand.includes(handSel) || elsewhereIds.has(handSel)) ? handSel : null;
  const cardButtons = lifted ? (
    <HandCardButtons
      stacked={wide}
      main={rules ? (() => {
        const acts = rules.cardActions(lifted);
        const a = mainEngineAction(acts) ?? (elsewhereIds.has(lifted) ? acts.find((x) => x.label.startsWith('Cast') || x.label.startsWith('Play')) : undefined);
        return a ? { ...a, onPress: () => { a.onPress(); setHandSel(null); } } : null;
      })() : { label: 'Play', onPress: () => handMove(lifted, 'battlefield') }}
      note={onStack.has(lifted) ? tw('sr.onStack') : undefined}
      // (Engine on: discarding by hand is a repair, in the card's own menu.)
      onDiscard={rules || elsewhereIds.has(lifted) || onStack.has(lifted) ? undefined : () => handMove(lifted, 'graveyard')}
      onMore={() => openCard(lifted)}
      small={tiny}
      icons={!rules && !tablet}
      onWhy={(text) => setWhyOff({ iid: lifted, text })}
    />
  ) : null;
  // A narrow phone in portrait (iPhone mini / SE / standard): the bar's buttons tighten so all of them fit (Spanish too).
  const narrow = !wide && winW < NARROW_BAR_W, compactBar = wide || winW < COMPACT_BAR_W;
  const floating = Object.values(rules?.snap.pool?.[String(SEAT)] ?? {}).some((n) => (n ?? 0) > 0);
  // The right column in landscape is narrow too: the compact buttons, stacked.
  const pileOpen = laneOpen && !!pick.there;
  const turnArea = dmg.active ? <DamageAskButtons dmg={dmg} off={folded} compact={compactBar} stacked={wide} /> : pick.active ? <PickButtons pick={pick} lane={laneOpen} off={folded} compact={compactBar} stacked={wide} /> : <TurnArea tight={tiny && !!lifted && !rules} passTurn={passTurn} compact={compactBar} stacked={wide} small={!lifted || wide || tablet} quiet={!!lifted && tablet} setting={!(tiny && floating)} settingIcon={narrow && laneOpen} state={state} locked={mulligan} alone={!seats} rules={rules ?? null} onNextTurn={() => dispatch({ type: 'next_turn', seat: SEAT })} onDraw={() => dispatch({ type: 'draw', seat: SEAT, count: 1 })} />;
  const piles = (vertical: boolean) => (
    <Piles fromBottom={tablet} gyCastable={gyCastable} state={state} vertical={vertical} extra={rules ? <ManaButton rules={rules} state={state} tall /> : null} onLibrary={() => setSheet({ kind: 'library' })} onZone={(zone) => setSheet({ kind: 'zone', zone })} onMore={() => setSheet({ kind: 'menu' })} />
  );
  // Portrait: one button for your zones; Library, Graveyard and Exile pop out above it in a line
  // (on a tap, and on their own while you drag a card).
  const zoneButton = <ZonePop gyCastable={gyCastable} compact={narrow} state={state} onLibrary={() => setSheet({ kind: 'library' })} onZone={(zone) => setSheet({ kind: 'zone', zone })} />;
  // The hand: closed, a small arc held in the table's bottom-left corner with the commander; open,
  // one line under the table that closes it (the cards themselves float over the table).
  const handStrip = (
    <Hand
      told={showOn && !!rules}
      lift={lift}
      state={state}
      picks={choosingBottom ? bottomPicks : null}
      draggable={!mulligan}
      onTap={onHandTap}
      onExpand={() => openHand(null)}
      onCollapse={closeHand}
      open={handOpen}
      hint={choosingBottom ? tw('hand.pickBottom') : mulligan ? tw('hand.keepFirst') : handOpen && !lifted ? tw('hand.tapToLift') : null}
      onCommander={focusCard}
      barred={barred}
      width={handW}
      cardW={wide ? Math.round(Math.min(76, Math.max(40, winH * 0.13))) : undefined}
      bottomInset={wide ? insets.bottom : 0}
    />
  );

  // The live show: where each card and board is now, for what it points at.
  const tableRef = useRef<View>(null);
  /** A finger on the buttons is not one on the table: the show stays (said before the whole screen hears of the touch). */
  const onBar = useRef(false), markBar = useCallback(() => { onBar.current = true; }, []);
  const splitAt = splitRef.current;
  const rows = useRef<(iid: string) => Box | null>(() => null);
  smallLook.current = { ptFor, isCreature: rules ? isCreatureNow : undefined, first: theirFighters };
  const places: Places = (() => {
    const h = tableH || span;
    const theirs: Box | null = split ? (across ? { x: handW - theirSpan, y: 0, width: theirSpan, height: h } : { x: 0, y: 0, width: handW, height: splitAt }) : null;
    const mine: Box = !split ? { x: 0, y: 0, width: handW, height: h } : across ? { x: 0, y: 0, width: handW - theirSpan, height: h } : { x: 0, y: splitAt, width: handW, height: h - splitAt };
    const column = small && split ? { x: handW - 6 - small.width, y: TABLE_TOP_INSET } : null;
    let little: ReturnType<typeof glanceSpots> | null = null;
    const glance = () => (little ??= column ? glanceSpots(state, others, { width: small!.width, height: (across ? packedH : splitRef.current || theirSpan) - TABLE_TOP_INSET - (across ? 8 : LINE_INSET), tile: small!.tile }, { ptFor, isCreature: rules ? isCreatureNow : undefined, first: theirFighters }, heldRows) : null);
    const by = (b: Box | undefined): Box | null => (b && column ? { ...b, x: b.x + column.x, y: b.y + column.y } : null);
    /** On the boards alone, the lane left aside. */
    const boardOf = (seat: number): Box | null => (seat === theirSeat && theirs ? { ...theirs, width: theirs.width - sideW } : by(glance()?.boards.get(seat)));
    const rowOf = (iid: string): Box | null => {
      for (const seat of fields.keys()) {
        const f = fieldOf(seat)!;
        const head = f.spots.has(iid) ? iid : [...tokenGroups(state, seat).values()].find((g) => g.includes(iid))?.find((x) => f.spots.has(x));
        if (!head) continue;
        const cam = cameraOf(seat);
        return onPane(f.spots.get(head)!, { width: CARD_W, height: CARD_H }, { box: seat === SEAT ? mine : theirs ?? mine, tx: cam.tx?.value ?? 0, ty: cam.ty?.value ?? 0, scale: cam.scale?.value ?? 1 }); // (a camera that is not up yet: as drawn)
      }
      return by(glance()?.cards.get(iid));
    };
    rows.current = rowOf;
    // The one answer to "where is it drawn now": the combat lane first, which stands over their boards while it is open (laneSpots.ts), then the boards.
    const lane = () => stageRef.current?.view(state) ?? null, ofMine = new Set(state.players[SEAT].zones.battlefield);
    return {
      strip: split && !across ? splitAt : 58,
      lane: () => !!lane(),
      all: () => {
        const v = lane(), on = v ? [...ofMine].filter((x) => !v.card(x)) : state.players.flatMap((q) => q.zones.battlefield);
        return [...(v?.all() ?? []), ...on.flatMap((x) => rowOf(x) ?? [])];
      },
      board: (seat) => (seat === SEAT ? mine : lane()?.board(seat) ?? boardOf(seat)),
      card: (iid) => {
        const v = lane(), b = v?.card(iid);
        // (Neither in the lane nor a picture over it, a land of theirs: their board is out of sight, so it is nowhere.)
        return b ? { ...b, lane: v!.side(iid) } : v && !ofMine.has(iid) ? null : rowOf(iid);
      },
    };
  })();
  // Where a card goes home to, or comes from (the camera as it will be with the line where it is going).
  homeRef.current = (iid) => {
    const f = fields.get(SEAT), head = f && (f.spots.has(iid) ? iid : [...tokenGroups(state, SEAT).values()].find((g) => g.includes(iid))?.find((x) => f.spots.has(x)));
    if (!f || !head || !camera.vw || !camera.intent) return rows.current(iid);
    const box = places.board(SEAT)!, c = { tx: { value: camera.tx.value }, ty: { value: camera.ty.value }, scale: { value: camera.scale.value }, vw: { value: 0 }, vh: { value: 0 }, intent: camera.intent };
    // (Where it will be: the rows may have changed places in this very drawing, and a view that follows them goes with them.)
    refit(camera.follow.value ? { ...c, intent: { value: { ...myBox, inset: myInsets } } } : c, box.width, box.height);
    return onPane(f.spots.get(head)!, { width: CARD_W, height: CARD_H }, { box, tx: c.tx.value, ty: c.ty.value, scale: c.scale.value });
  };
  // Never over something open, or while the game waits for this player's answer. (Out of the game and watching: still on.)
  const busy = mulligan || onBoard || !!openKey || !!askedKey || handOpen || !!focus || board.list || !!attachFrom || state.players.filter((p) => !p.lost).length < 2 || !tableH;
  const { catching, back } = useVisit(state, places, visit, seats?.mySeat ?? 0);
  const boardShow = useBoardShow(state, places, { on: showOn && !!rules, mode: rules ? showMode : 'off', hold: busy || catching, quiet: catching, lane: blow.holding, stop: stopped });
  const { offer: recapOffer } = useAwayRecap(state, places, back, { on: recapOn, hold: busy, show: boardShow, clearFeed: clearPlays });
  const signal = useTurnSignal(state, { catching, back, show: boardShow.store, busy });
  /** Your side of the table, while it is your turn. */
  const turnBox = myTurn(state) !== null && !board.list ? places.board(SEAT) : null;
  // (With the gold line it lies in your pane and rides with it.)
  const paned = !!(split && theirMat && theirBox);

  /** The game menu's rows that stand in one place with the rules engine on and in another with it off. */
  const fightFrame = useFightFrame();
  const menuRows = {
    untap: <SheetAction label={tw('menu.untapAll')} disabled={mulligan} onPress={() => { dispatch({ type: 'untap_all', seat: SEAT }); close(); }} />,
    token: <SheetAction label={tw('menu.token')} disabled={mulligan} onPress={() => setSheet({ kind: 'tokens' })} />,
    discard: <SheetAction label={tw('menu.discardRandom')} disabled={me.zones.hand.length === 0 || mulligan} onPress={() => { dispatch(discardRandomEvent(state, SEAT)); close(); }} />,
    list: <SheetAction label={tw(board.list ? 'list.showTable' : 'list.show')} hint={tw(board.list ? 'list.showTableHint' : 'list.showHint')} onPress={() => { board.setList(!board.list); close(); }} />,
    handOrder: <SheetAction label={tw(handOrder === 'drawn' ? 'menu.handDrawn' : 'menu.handCost')} hint={tw(handOrder === 'drawn' ? 'menu.handDrawnHint' : 'menu.handCostHint')} onPress={() => setHandOrder(handOrder === 'drawn' ? 'cost' : 'drawn')} />,
    boardShow: rules && state.players.length > 1 ? <SheetAction label={tw(`show.mode${showMode === 'stops' ? 'Stops' : showMode === 'all' ? 'All' : 'Off'}`)} hint={tw(`show.mode${showMode === 'stops' ? 'Stops' : showMode === 'all' ? 'All' : 'Off'}Hint`)} onPress={() => { const next = nextBoardShow(showMode); setShowMode(next); void setBoardShow(next); }} /> : null,
    frame: rules ? <SheetAction label={tw(fightFrame === 'plate' ? 'show.framePlate' : 'show.frameCorners')} hint={tw('show.frameHint')} onPress={() => setFightFrame(fightFrame === 'plate' ? 'corners' : 'plate')} /> : null,
    recap: visit ? <SheetAction label={tw(recapOn ? 'show.backOn' : 'show.backOff')} hint={tw(recapOn ? 'show.backOnHint' : 'show.backOffHint')} onPress={() => { const next = !recapOn; setRecapOn(next); void setAwayRecap(next); if (!rules) close(); }} /> : null,
    dice: <SheetAction label={tw('menu.dice')} onPress={() => setSheet({ kind: 'dice' })} />,
    log: <SheetAction label={tw('menu.log')} onPress={() => setSheet({ kind: 'log' })} />,
    report: REPORT_ENABLED ? <SheetAction label={tw('report.menu')} onPress={flagNow} /> : null,
    engineOn: game.engineOn ? <SheetAction label={tw('byHand.engineOn')} hint={tw('byHand.engineOnHint')} onPress={() => { close(); game.engineOn?.(); }} /> : null,
  };

  return (
    <Outside.Provider value={outside.taps}>
    <CombatLook.Provider value={combatLook}>
    <FloatingHits state={state} on={!!rules && combatLook === 'calm' && !blow.holding} show={showMode} said={boardShow.said}>
    <BoardHeld.Provider value={lock.held}>
    <DragProvider lookup={lookup} onDrop={onDrop} carry={carry} onBegin={onDragBegin}>
      <View key={`board-${net.viewKey}`} style={[styles.screen, wide && styles.screenWide]} onTouchStart={(e) => { blow.finger(true); if (!onBar.current) boardShow.touch(); onBar.current = false; net.onTouchStart(); outside.onTouchStart(e); }} onTouchEnd={(e) => { if (!e.nativeEvent.touches?.length) blow.finger(false); boardShow.rest(); outside.onTouchEnd(e); }} onTouchCancel={(e) => { blow.finger(false); boardShow.rest(); outside.onTouchCancel(e); }} testID="board">
        {wide ? (
          <View style={[styles.leftRail, tablet && styles.leftRailLow, { width: LEFT_RAIL_W + insets.left, paddingLeft: insets.left, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]} testID="left-rail">
            {piles(true)}
          </View>
        ) : null}
        <View style={[styles.center, wide && { paddingTop: insets.top }]}>
        {wide ? null : playersRow(false)}
        {wide ? null : badges}
        {typeof header === 'function' ? header({ watch, home: () => watch(SEAT), openZone: (seat, zone) => setSheet({ kind: 'zone', zone, seat }) }) : header}
        {/* Solo: you lost (drew from an empty library, life 0…). Said plainly, so the table doesn't look frozen. */}
        {state.players.length === 1 && me.lost ? (
          <Banner text={tw('end.lost', { n: state.turn, why: lossWords(me.lost) })} action={tw(game.restart ? 'end.newGame' : 'end.leave')} onAction={() => (game.restart ? game.restart() : onExit())} />
        ) : null}
        {/* Against the computer (only a game on this phone has New game): who won, said plainly. */}
        {state.players.length > 1 && game.restart && (me.lost || state.players.every((p) => p.seat === SEAT || p.lost)) ? (
          <Banner text={me.lost ? tw('end.lost', { n: state.turn, why: lossWords(me.lost) }) : tw('end.won', { n: state.turn })} action={tw('end.newGame')} onAction={() => game.restart?.()} />
        ) : null}
        {/* A shared table: the end of the game, and each player who goes out, with why. */}
        {state.players.length > 1 && !game.restart ? (state.players.filter((p) => !p.lost).length <= 1 ? (
          <Banner text={me.lost ? tw('end.lost', { n: state.turn, why: lossWords(me.lost) }) : tw('end.won', { n: state.turn })} action={tw(onEnd ? 'menu.end' : 'end.leave')} onAction={() => (onEnd ? onEnd() : onExit())} />
        ) : state.players.filter((p) => p.lost && !outRead.includes(p.seat)).slice(0, 1).map((p) => (
          <Banner key={`out-${p.seat}`} text={p.seat === SEAT ? tw('end.lost', { n: state.turn, why: lossWords(p.lost!) }) : tw('sp.isOut', { name: p.name, why: twHas(`sp.why.${p.lost}`) ? tw(`sp.why.${p.lost}`) : p.lost! })} action={tw('common.ok')} onAction={() => setOutRead((r) => [...r, p.seat])} />
        ))) : null}
        <SoloLogEntry log={game.soloLog} over={state} />
        {/* Who goes first (103.1): the roll, on every phone, during the first turn or until read. */}
        {rules?.snap.firstRoll && state.turn === 1 && !rollRead ? (
          <Banner lines={3} text={firstRollWords(state, rules.snap.firstRoll, SEAT)} action={tw('firstRoll.ok')} onAction={() => setRollRead(true)} />
        ) : null}
        {/* The engine gave up on a step: the table carries on by hand until "Try again". */}
        {rules?.stuck ? <Banner lines={3} text={tw('paused.text')} detail={rules.snap.stuck?.action === 'cancel' ? undefined : plainWords(rules.stuck)} action={tw('paused.on')} onAction={() => { rules.clearError(); rules.resume(); }} /> : null}
        {rules?.error && rules.error !== rules.stuck ? <Banner lines={3} text={hintWords(rules.error) ?? ''} action={tw('common.ok')} onAction={rules.clearError} /> : null}
        {rules && !rules.stuck && !rules.error && toDo.length + changed.length ? <NoteBanner key={[...toDo, ...changed].join('|')} byHand={toDo} changed={changed} state={state} onSee={openCard} onDone={rules.dismissRecent} /> : null}

        {/* The lifted card's grey button, tapped: why it can't be done now. */}
        {whyOff && whyOff.iid === lifted ? <Banner lines={3} text={whyOff.text} action={tw('common.ok')} onAction={() => setWhyOff(null)} /> : null}

        {attachFrom ? (
          <Banner
            text={tw('card.attachPick', { name: state.defs[state.cards[attachFrom]?.defId]?.name ?? '' })}
            action={tw('common.cancel')}
            onAction={() => setAttachFrom(null)}
          />
        ) : null}

        {seats && (rules || game.rules) ? <AwaySeatBar state={state} rules={rules ?? null} act={rules?.act ?? game.rules!} seats={seats} /> : null}
        {rules && !wide && !tablet ? <MayPlayBar state={state} items={elsewhere} onOpen={(iid) => openHand(iid)} onList={() => openHand(null)} atTop /> : null}
        {rules && !wide && !tablet ? <NinjutsuBar state={state} items={ninjas} onOpen={(n) => (n?.from === 'command' ? openCard(n.iid) : openHand(n?.iid ?? null))} atTop /> : null}

        {net.covered ? (
          <Pressable onPress={showWaiting} accessibilityRole="button" style={({ pressed }) => [styles.waiting, pressed && styles.pressed]} testID="something-waiting">
            <Text style={styles.waitingText}>{tw('net.waiting')}</Text>
            <Text style={styles.waitingAction}>{tw('net.show')}</Text>
          </Pressable>
        ) : null}
        <View style={styles.tableBox} onTouchStart={laneCanOpen ? onTableTouch : undefined}>
        <View ref={tableRef} collapsable={false} style={styles.tableWrap} testID="table-wrap" onTouchStart={() => outside.taps.mark('table')} onLayout={(e) => { const { width, height } = e.nativeEvent.layout; setTableAt({ width, height }); }}>
          {board.list ? (
            <BoardList state={state} dying={dying} focused={focus} choices={questionChoices} chosen={chosen} picks={pick.active ? pick.marks : undefined} watching={watching} ptFor={ptFor} kwFor={rules ? kwFor : undefined} typesFor={rules ? typesFor : undefined} creatureFor={rules ? creatureFor : undefined} sick={sick}
              onTap={rules ? onFieldTap : onBattlefieldTap} onLand={rules ? onLandTap : undefined} onRead={focusCard} onZone={(seat, zone) => setSheet({ kind: 'zone', zone, seat })} onTable={() => board.setList(false)} onComingUp={rules ? () => setSheet({ kind: 'coming-up' }) : undefined} under={(handOpen ? 0 : wide ? 72 : 92) + lineH} covered={focus ? panelH : 0} />
          ) : (
            tableNode(<Table lift={lift} dying={dying} fields={fields} heldRows={heldRows} closed={{ mine: myClosed, theirs: theirClosed }} view={view} oneTap={rules ? onLandTap : undefined} onRead={focusCard} state={state} table={table} camera={camera} home={myBox} focused={focus} choices={laneForward ?? questionChoices} chosen={chosen} picks={pick.active && !laneOpen ? pick.marks : undefined} forward={laneForward ?? (pick.active ? pick.forward : undefined)} away={away} glides={glides} lane={lane} held={heldNow} picking={pick.active} aiming={aimable} onHome={() => watch(SEAT)} buttonsBottom={handOpen ? Math.round(fanCardWidth(handW, winH, wide, tablet) * CARD_RATIO * (handSel && (me.zones.hand.includes(handSel) || elsewhereIds.has(handSel)) && sheet.kind === 'none' && !(rules && (rules.snap.pending?.seat === SEAT || rules.promptBlocked)) ? liftScale(tablet) : 1)) + 34 : undefined} onTap={rules ? onFieldTap : onBattlefieldTap} onLongPress={rules ? onFieldLongPress : focusCard} stackTokens={!!rules} ptFor={ptFor} sick={sick} kwFor={rules ? kwFor : undefined} typesFor={rules ? typesFor : undefined} onTucked={onTucked} onComingUp={rules ? () => setSheet({ kind: 'coming-up' }) : undefined}
              split={split && theirMat && theirBox ? {
                axis, share: line.share, size: { width: handW, height: tableH || packedH }, fixed: heldWhy, lock, light: turnBox ? <TurnSignal box={null} say={signal.say} due={signal.due} onSaid={signal.said} /> : null, onHold: line.hold, onAuto: line.release,
                mat: theirMat, camera: theirCamera, home: theirBox, height: across ? packedH : theirSpan,
                watching: watching !== null, onZones: () => (watching !== null ? unwatch() : watch(theirMat.seat)),
                onRailZone: (seat, zone) => setSheet({ kind: 'zone', zone, seat }), onRailCommander: (seat, iid) => setSheet({ kind: 'player', seat, read: iid }),
                glance: small ? <OpponentGlance held={heldRows.size ? heldRows : undefined} state={state} seats={others} width={small.width} tile={small.tile} top={TABLE_TOP_INSET} height={(across ? packedH : lane?.room ?? (splitRef.current || theirSpan)) - TABLE_TOP_INSET - (across ? 8 : LINE_INSET)} ptFor={ptFor} isCreature={rules ? isCreatureNow : undefined} choices={questionChoices} fighting={theirFighters} onShow={showSmall} /> : null,
              } : null} />)
          )}
          {/* A screen reader is on: the list, one tap away. */}
          {board.reader && !board.list ? (
            <Pressable onPress={() => board.setList(true)} accessibilityRole="button" testID="offer-list" style={({ pressed }) => [styles.offerList, pressed && styles.pressed]}>
              <Text style={styles.offerListText}>{tw('list.show')}</Text>
            </Pressable>
          ) : null}
          {focus && tableH > 0 ? (
            <FocusPanel
              state={state}
              iid={focus}
              mySeat={SEAT}
              locked={mulligan}
              lift={lift}
              maxHeight={panelMax(tableH, lineH, wide)}
              wide={wide}
              onHeight={setPanelH}
              dispatch={dispatch}
              onFocus={setFocus}
              onMore={openCard}
              onCounters={(iid) => setSheet({ kind: 'counters', iid })}
              ptLines={(iid) => ptFor(iid)?.lines ?? null}
              iconLines={(iid) => detailLines(iid, !!rules)}
              engineMain={rules ? (iid) => focusMain(rules, iid) : undefined}
              onByHand={onByHand}
              engineMore={rules ? (iid) => focusMore(rules, state, iid) : undefined}
              hasMore={rules ? (iid) => menuHolds(rules, state, iid, !!findTokenArt) : undefined}
              onPeek={rules ? (x) => rules.showPeek({ iid: x }) : undefined}
              onRead={readCard}
              sourced={(iid) => layeredLines(state, iid, ptEngine, SEAT)}
              notKnown={notKnown}
            />
          ) : null}
          {/* (Out of the game it lies over the middle of the table: not while the board is showing something there.) */}
          {rules ? <UnlessShown store={boardShow.store} when={!!me.lost}><CombatPanel open={laneUp ? combatAsked : combatOpen} reread={combatReread === turnKey} onFold={foldCombat} state={state} behaviourOf={rules.catalog.behaviourOf} onOpen={(iid) => rules.showPeek({ iid })} over={overKey !== '' && closedOver !== overKey} onCloseOver={closeOver} /></UnlessShown> : null}
          {turnBox && !paned ? <TurnSignal box={turnBox} say={signal.say} due={signal.due} onSaid={signal.said} /> : null}
          {tokenArt.offer && !noted && !board.list && sheet.kind === 'none' ? <QuietOffer key={tokenArt.offer.defId} text={tw('tokenArt.offer', { name: tokenArt.offer.name })} link={tw('tokenArt.offerLink')} box={places.board(SEAT)} onOpen={() => { const id = tokenArt.offer!.defId; tokenArt.clearOffer(); setSheet({ kind: 'token-art', defId: id }); }} onDone={tokenArt.clearOffer} /> : null}
          {noted && !board.list ? <ReportNote key={noted.n} ok={noted.ok} box={places.board(SEAT)} onList={() => setSheet({ kind: 'report', list: true })} onDone={() => setNoted(null)} /> : null}
          {recapOffer ? (
            <Pressable onPress={recapOffer} hitSlop={8} accessibilityRole="button" accessibilityLabel={tw('show.recapLabel')} testID="recap-button" style={({ pressed }) => [styles.recapBtn, pressed && styles.pressed]}>
              <Text style={styles.recapText} maxFontSizeMultiplier={1.3}>↺ {tw('show.recap')}</Text>
            </Pressable>
          ) : null}
          <RevealNotice right={8 + sideW} reveal={reveals.notice} onReveal={() => reveals.setOpen(true)} onDismissReveal={reveals.dismiss} />
          {/* The closed hand: a small arc in the table's bottom-left corner, beside the commander. */}
          {handOpen ? null : handStrip}
          {/* The open hand floats over the bottom of the table: the table keeps its size, so the camera doesn't move. */}
          {handOpen ? (
            <HandFan
              lift={lift}
              state={state}
              seat={SEAT}
              selected={handSel}
              picks={choosingBottom ? bottomPicks : null}
              locked={mulligan}
              onClose={mulligan ? undefined : closeHand}
              onSelect={setHandSel}
              onPick={togglePick}
              onMore={openCard}
              width={handW}
              wide={wide}
              bigIn={deciding && tableH > 0 ? tableH : undefined}
              rest={sheet.kind !== 'none' || !!(rules && (rules.snap.pending?.seat === SEAT || rules.promptBlocked))}
              others={handOthers}
              barred={barred}
            />
          ) : null}
        </View>
        {/* The one line of what is happening, over the table's foot while it has something to say; choosing attackers or blocks, that bar says it. */}
        {onBoard || mulligan || says || blowOn ? null : (
          <EventLine after={stripWas.current} onHeight={setLineH} recap={recap} state={state} rules={rules ?? undefined} why={stopWhy} passing={passTurn.passing} plays={plays} onPlayDone={dropPlay} onStack={openStack} onLog={openLog} onCard={readEvent} onCombat={openCombat} onFlag={REPORT_ENABLED ? flagNow : undefined} />
        )}
        {blowOn ? <LaneStrip onHeight={setLineH}><BlowSays said={blow.said!} /></LaneStrip> : strip ? <LaneStrip onHeight={setLineH}>{folded ? <LaneSays title={tw('stage.whole')} does={tw('stage.folded')} /> : says ? <LaneSays title={says.title} does={says.does} onPress={inCombat ? openThisCombat : undefined} onFlag={REPORT_ENABLED ? flagNow : undefined} /> : dmg.active ? <DamageAskBar dmg={dmg} reader={board.reader} /> : <LanePickLines pick={pick} sums={laneSums} reader={board.reader} />}{pileOpen && wide ? <PileBar pick={pick} state={state} sends={false} /> : null}</LaneStrip> : null}
        </View>
        {laneOpen ? null : <CombatPickBar pick={pick} state={state} ptFor={ptFor} onRead={focusCard} />}
        {rules && (wide || tablet) ? <MayPlayBar state={state} items={elsewhere} onOpen={(iid) => openHand(iid)} onList={() => openHand(null)} /> : null}
        {rules && (wide || tablet) ? <NinjutsuBar state={state} items={ninjas} onOpen={(n) => (n?.from === 'command' ? openCard(n.iid) : openHand(n?.iid ?? null))} /> : null}

        {mulligan ? (
          <MulliganBar
            mulligans={me.mulligans}
            handSize={me.zones.hand.length}
            kept={me.kept}
            toBottom={me.toBottom}
            picked={bottomPicks.length}
            waitingFor={state.players.filter((p) => p.seat !== SEAT && !(p.kept && p.toBottom === 0)).map((p) => p.name)}
            onMulligan={() => dispatch(mulliganEvent(state, SEAT))}
            onKeep={() => dispatch({ type: 'keep', seat: SEAT })}
            onConfirmBottom={() => {
              if (dispatch({ type: 'move', seat: SEAT, iids: bottomPicks, to: 'library', where: 'bottom' })) {
                setBottomPicks([]);
              }
            }}
          />
        ) : null}

        {handOpen ? handStrip : null}

        {wide ? null : (
          <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 6 }]} onTouchStart={markBar} testID="bottom-bar">
            {pileOpen ? <PileBar pick={pick} state={state} /> : <>
            {zoneButton}
            {cardButtons && !tablet ? cardButtons : (
              <>
                <GameMore onPress={() => setSheet({ kind: 'menu' })} />
                {/* Floating mana is always in sight: on the narrowest phones it takes the pass setting's place. */}
                {rules && (!tiny || floating) ? <ManaButton rules={rules} state={state} /> : null}
                {cardButtons}
              </>
            )}
            <View style={styles.barSpacer} />
            {turnArea}
            </>}
          </View>
        )}
        </View>
        {wide ? (
          <View style={[styles.rightCol, { width: rightW + insets.right, paddingRight: insets.right + 6, paddingTop: insets.top + 6, paddingBottom: insets.bottom + 8 }]} testID="right-column">
            {/* A full table on a short screen: the players scroll, the buttons stay. */}
            <ScrollView style={styles.rightPlayers} contentContainerStyle={styles.rightPlayersBody} showsVerticalScrollIndicator={false}>
              {playersRow(true)}
              {badges}
            </ScrollView>
            {cardButtons ? <View style={styles.rightCard}>{cardButtons}</View> : null}
            <View style={styles.rightTurn} onTouchStart={markBar} testID="bottom-bar">{turnArea}</View>
          </View>
        ) : null}
        <BoardShow show={boardShow} places={places} tableRef={tableRef} bottom={lineH} ptFor={ptFor} />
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
        onChangeArt={findTokenArt ? (defId) => setSheet({ kind: 'token-art', defId }) : undefined}
        notKnown={notKnown}
        permissionLines={rules ? permissionLines : undefined}
        onLetPlay={onLetPlay}
        allowedForMe={rules ? allowedForMe : undefined}
        onByHand={onByHand}
      />
      {rules ? <ExileTopSheet state={state} rules={rules} from={sheet.kind === 'exile-top' ? sheet.seat : null} onClose={close} /> : null}
      {rules ? <LetPlaySheet state={state} rules={rules} iid={sheet.kind === 'let-play' ? sheet.iid : null} onClose={close} /> : null}
      {rules ? <StackSheet visible={sheet.kind === 'stack'} state={state} rules={rules} onClose={close} onFix={(id) => setSheet({ kind: 'hand-stack', id })} /> : null}
      {/* Mounted only while open: a table render stays as cheap as before. */}
      {rules && sheet.kind === 'hand-card' ? <CardByHandSheet state={state} rules={commander.rules!} iid={sheet.iid} onClose={close} dispatch={dispatch} commanderDefIds={commanderDefIds} onAttachPick={setAttachFrom} /> : null}
      {rules && sheet.kind === 'hand-player' ? <PlayerByHandSheet state={state} rules={commander.rules!} seat={sheet.seat} onClose={close} /> : null}
      {rules && sheet.kind === 'hand-stack' ? <StackByHandSheet state={state} rules={commander.rules!} id={sheet.id} onClose={close} /> : null}
      {rules ? <QuestionPrompt state={state} rules={rules} held={questionHeld} onBoard={onBoard} onTable={(iids) => {
        // Each board that has some shows them; when none of the two does, the player who has them comes up (useShownOpponent).
        for (const [seat, field] of fields) { const b = cardsBox(stateRef.current, table.mats.filter((m) => m.seat === seat), iids, viewOf(seat), new Map([[seat, field]])); if (b) cameraOf(seat).fit(b); }
        setWatching(null);
        closeHand();
      }} /> : null}
      {rules ? <ComingUpSheet visible={sheet.kind === 'coming-up'} state={state} onClose={close} onOpen={setFocus} /> : null}
      {rules ? <AbilityPicker state={state} rules={rules} /> : null}
      {rules ? <CountPrompt rules={rules} /> : null}
      {rules ? <PaySheet state={state} rules={rules} held={payHeld} /> : null}
      {rules ? <ManaSheet state={state} rules={rules} /> : null}
      {rules ? <ModifySheet state={state} rules={rules} visible={sheet.kind === 'modify'} onClose={close} dispatch={(events) => dispatch(events)} /> : null}
      {rules ? <TapPicker state={state} rules={rules} onJustTap={toggleTap} /> : null}
      <ZoneBrowser
        state={state}
        zone={sheet.kind === 'zone' ? sheet.zone : null}
        seat={sheet.kind === 'zone' ? sheet.seat ?? SEAT : SEAT}
        commanderDefIds={commanderDefIds}
        dispatch={dispatch}
        // (As in the tap panel: what the rules let you do from there first, foretell and flashback before a plain Cast the engine would ask about.)
        engineActions={rules ? (iid) => fromElsewhereFirst(rules.cardActions(iid)) : undefined}
        permissionLines={rules ? permissionLines : undefined}
        onLetPlay={onLetPlay}
        allowedForMe={rules ? allowedForMe : undefined}
        onByHand={onByHand}
        onShowCard={setFocus}
        onRead={(iid) => (rules ? rules.showPeek({ iid }) : setFocus(iid))}
        onClose={(movedFromLibrary) => setSheet(movedFromLibrary ? { kind: 'shuffle-prompt' } : { kind: 'none' })}
      />
      <LookTop state={state} count={sheet.kind === 'look' ? sheet.count : null} dispatch={dispatch} onClose={close} />
      <NumberPrompt prompt={sheet.kind === 'number' ? sheet : null} onClose={close} />
      <CountersSheet state={state} iid={sheet.kind === 'counters' ? sheet.iid : null} dispatch={dispatch} onClose={close} />
      <TokenSheet visible={sheet.kind === 'tokens'} onClose={close} dispatch={dispatch} searchTokens={searchTokens} />
      <TokenArtSheet state={state} defId={sheet.kind === 'token-art' ? sheet.defId : null} dispatch={dispatch} find={findTokenArt} onPlain={tokenArt.keepPlain} onKeep={tokenArt.keep} onClose={close} />
      <DiceSheet visible={sheet.kind === 'dice'} last={game.lastRoll !== undefined ? game.lastRoll : lastRoll} onRoll={roll} onClose={close} />
      <RevealSheet reveal={reveals.reveal} visible={reveals.open && sheet.kind === 'none'} onClose={() => reveals.setOpen(false)} onDismiss={reveals.dismiss} />
      <ReportSheet visible={sheet.kind === 'report'} moment={moment} line={sheet.kind === 'report' ? sheet.line : null} list={sheet.kind === 'report' && sheet.list} onClose={close} onSaved={(ok) => setNoted((was) => ({ ok, n: (was?.n ?? 0) + 1 }))} />
      <LogSheet onFlag={REPORT_ENABLED ? flag : undefined} visible={sheet.kind === 'log'} from={sheet.kind === 'log' ? sheet.from : undefined} onAll={openLog} onCombat={sheet.kind === 'log' && rules ? combatFromLog() : undefined} log={game.log} onClose={close} revealLine={revealLine} onRevealLine={() => { close(); setTimeout(() => reveals.setOpen(true), REVEAL_REOPEN_MS); }} copyState={rules && game.restart ? () => gameStateText(state, game.log, state.players.length > 1 ? 1 : null) : undefined} />

      <Sheet visible={sheet.kind === 'library'} title={tw('zone.library')} subtitle={tw(libSize === 1 ? 'sheets.cards_one' : 'sheets.cards', { n: libSize })} onClose={close}>
        {rules && !mulligan ? <TopOfLibrary state={state} rules={rules} onClose={close} /> : null}
        {/* Engine on: looking first; what the game does by itself is under its heading, and none of it is gold. */}
        {rules ? <>{lookRows}<SectionLabel>{tw('sheets.byHandHead')}</SectionLabel></> : null}
        <SheetAction primary={!rules} label={tw('sheets.draw1')} disabled={libSize === 0 || mulligan} onPress={() => { dispatch({ type: 'draw', seat: SEAT, count: 1 }); close(); }} />
        <SheetAction label={tw('sheets.draw')} disabled={libSize === 0 || mulligan} onPress={() => askNumber(tw('sheets.drawAsk'), 2, (n) => dispatch({ type: 'draw', seat: SEAT, count: n }))} />
        {rules ? null : lookRows}
        <SheetAction label={tw('lib.shuffle')} disabled={mulligan} onPress={() => { dispatch(shuffleEvent(state, SEAT)); close(); }} />
        <SheetAction label={tw('sheets.mill')} disabled={libSize === 0 || mulligan} onPress={() => askNumber(tw('sheets.millAsk'), 1, (n) => dispatch({ type: 'mill', seat: SEAT, count: n }))} />
        {rules ? <SheetAction label={tw('mayPlay.exileTop')} hint={tw('mayPlay.exileTopHint')} disabled={libSize === 0 || mulligan} onPress={() => setSheet({ kind: 'exile-top', seat: SEAT })} /> : null}
        <SheetAction
          label={tw(me.topRevealed ? 'sheets.topHide' : 'sheets.topShow')}
          disabled={mulligan}
          onPress={() => { dispatch({ type: 'top_revealed', seat: SEAT, on: !me.topRevealed }); close(); }}
        />
      </Sheet>

      <LifeSheet
        visible={sheet.kind === 'life'}
        life={me.life}
        poison={me.poison}
        onLife={(d) => dispatch({ type: 'life', seat: SEAT, delta: d })}
        onPoison={(d) => dispatch({ type: 'poison', seat: SEAT, delta: d })}
        onClose={close}
      >
        <PlayerTurnRow state={state} seat={SEAT} behaviourOf={behaviourOf} />
        <SheetAction label={tw('sheets.badges')} hint={tw('sheets.badgesHint')} onPress={() => setSheet({ kind: 'badges' })} />
        {rules && me.zones.hand.length ? <SheetAction label={tw('byHand.revealHand')} hint={tw('byHand.revealHandHint')} onPress={() => { if (rules.act({ kind: 'by_hand', seat: SEAT, events: [{ type: 'reveal', seat: SEAT, iids: [...me.zones.hand] }] })) close(); }} /> : null}
        {rules ? <SheetAction label={tw('byHand.playerMenu')} hint={tw('byHand.playerMenuHint')} onPress={() => setSheet({ kind: 'hand-player', seat: SEAT })} /> : null}
        {enemyCommanders(state, SEAT).length || commanderDamageLines(state, SEAT).length ? (
          <>
            <SectionLabel>{tw('sheets.cmdrTook')}</SectionLabel>
            <CommanderDamageSteppers state={state} seat={SEAT} actor={SEAT} dispatch={(e) => dispatch(e)} />
          </>
        ) : null}
      </LifeSheet>

      {sheet.kind === 'drop-cast' && rules && state.cards[sheet.iid] ? (
        <Sheet visible title={tw('dropCast.title', { name: state.defs[state.cards[sheet.iid].defId]?.name ?? '' })} subtitle={tw('dropCast.subtitle')} onClose={close}>
          {rules.cardActions(sheet.iid).filter((x) => x.label.startsWith('Cast') || x.label.startsWith('Play')).map((x, i) => (
            <SheetAction key={i} primary={i === 0 && !x.disabled} disabled={!!x.disabled} label={actionWords(x.label)} hint={hintWords(x.disabled ?? x.hint)} onPress={() => { close(); x.onPress(); }} />
          ))}
          <SheetAction label={tw('dropCast.byHand')} hint={tw('dropCast.byHandHint')} onPress={() => { const events = sheet.byHand; close(); dispatch(events); }} />
          <SheetAction label={tw('dropCast.cancel')} onPress={close} />
        </Sheet>
      ) : null}
      <CommanderMoveSheet state={state} ask={commander.ask} visible={!commanderHeld} />
      <PlayerBadgeSheet visible={sheet.kind === 'badges'} state={state} seat={SEAT} behaviourOf={behaviourOf} dispatch={(e) => dispatch(e)} onCard={focusCard} onClose={close} />
      <PlayerDetailSheet state={state} behaviourOf={behaviourOf} seat={sheet.kind === 'player' ? sheet.seat : null} read={sheet.kind === 'player' ? sheet.read : undefined} seats={seats} dispatch={(e) => dispatch(e)} onWatch={watch} onZone={(seat, zone) => setSheet({ kind: 'zone', zone, seat })} onExileTop={rules ? (seat) => setSheet({ kind: 'exile-top', seat }) : undefined} onByHand={rules ? (seat) => setSheet({ kind: 'hand-player', seat }) : undefined} onClose={close} />

      <Sheet visible={sheet.kind === 'shuffle-prompt'} title={tw('lib.shuffleAsk')} subtitle={tw('lib.shuffleSub')} onClose={close}>
        <SheetAction primary label={tw('lib.shuffle')} onPress={() => { dispatch(shuffleEvent(state, SEAT)); close(); }} />
        <SheetAction label={tw('lib.notNow')} onPress={close} />
      </Sheet>

      <Sheet tall visible={sheet.kind === 'menu'} title={tw('menu.title')} onClose={close}>
        {rules ? (
          <>
            {tiny ? <SheetAction label={tw('card.mana')} hint={tw('menu.manaHint')} disabled={mulligan} onPress={() => { close(); rules.openManaSheet(true); }} /> : null}
            {menuRows.log}
            <SheetAction label={tw('bar.stackMenu')} hint={tw('bar.stackMenuHint')} onPress={() => setSheet({ kind: 'stack' })} />
            {menuRows.dice}
            {menuRows.list}
            {menuRows.handOrder}
            {/* The settings of what the board plays and how a fight looks: behind one row; when only one of them applies, that one itself. */}
            {menuRows.boardShow || menuRows.recap ? <SheetAction label={tw('menu.show')} hint={tw('menu.showHint')} onPress={() => setSheet({ kind: 'menu-show' })} /> : menuRows.frame}
            <SheetAction label={tw('menu.fix')} hint={tw('menu.fixHint')} onPress={() => setSheet({ kind: 'menu-fix' })} />
            {menuRows.report}
          </>
        ) : (
          // With the engine off these are how the game is played: at the top, as they always were.
          <>
            {menuRows.untap}
            {menuRows.token}
            {menuRows.list}
            {menuRows.handOrder}
            {menuRows.recap}
            {menuRows.dice}
            {menuRows.log}
            <SoloLogEntry log={game.soloLog} />
            {menuRows.report}
            {menuRows.discard}
          </>
        )}
        {rules ? menuRows.engineOn : null}
        {game.restart ? (
          <SheetAction label={tw('menu.newGame')} hint={tw('menu.newGameHint')} danger onPress={() => { if (gameOver) { game.restart?.(); setBottomPicks([]); close(); } else setSheet({ kind: 'new-game' }); }} />
        ) : null}
        {rules ? null : menuRows.engineOn}
        {rules && state.players.length > 1 && !mulligan && !me.lost ? <SheetAction label={tw('concede.menu')} hint={tw('concede.menuHint')} danger onPress={() => setSheet({ kind: 'concede' })} /> : null}
        {onEnd ? <SheetAction label={tw('menu.end')} hint={tw('menu.endHint')} onPress={() => { close(); onEnd(); }} /> : null}
        <SheetAction label={tw('menu.leave')} hint={onEnd ? tw('menu.leaveHint') : undefined} onPress={() => { close(); onExit(); }} />
      </Sheet>
      {/* Both stay open as a setting changes: the row says what is on now. */}
      <Sheet visible={sheet.kind === 'menu-show'} title={tw('menu.showTitle')} onClose={close}>
        {menuRows.boardShow}
        {menuRows.frame}
        {menuRows.recap}
      </Sheet>
      <Sheet visible={sheet.kind === 'menu-fix'} title={tw('menu.fixTitle')} subtitle={tw('menu.fixSub')} onClose={close}>
        {menuRows.token}
        <SheetAction label={tw('menu.modify')} hint={tw('menu.modifyHint')} disabled={mulligan} onPress={() => setSheet({ kind: 'modify' })} />
        {menuRows.untap}
        {menuRows.discard}
        {!game.rules || game.rulesHost ? <SheetAction label={tw('byHand.engineOff')} hint={tw('byHand.engineOffHint')} onPress={() => setSheet({ kind: 'engine-off' })} /> : null}
        <SoloLogEntry log={game.soloLog} />
      </Sheet>

      {/* The host switches the rules engine off for everyone (a table game: only seat 0 may, server.ts). */}
      {sheet.kind === 'engine-off' ? (
        <Sheet visible title={tw('byHand.engineOffTitle')} subtitle={tw('byHand.engineOffSubtitle')} onClose={close}>
          <SheetAction danger label={tw('byHand.engineOffConfirm')} onPress={() => { rules?.act({ kind: 'stop' }); close(); }} />
          <SheetAction label={tw('byHand.cancel')} onPress={close} />
        </Sheet>
      ) : null}

      {/* One tap wiped a game in progress, and its save (UX-14). */}
      <Sheet visible={sheet.kind === 'new-game'} title={tw('newGame.title')} subtitle={tw('newGame.sub', { n: state.turn })} onClose={close}>
        <SheetAction danger label={tw('newGame.yes')} onPress={() => { game.restart?.(); setBottomPicks([]); close(); }} />
        <SheetAction label={tw('concede.cancel')} onPress={close} />
      </Sheet>
      {/* 104.3a: a player may concede at any time; the engine then follows 800.4 (everything they own leaves with them). */}
      <Sheet visible={sheet.kind === 'concede'} title={tw('concede.title')} subtitle={tw('concede.subtitle')} onClose={close}>
        <SheetAction danger label={tw('concede.confirm')} onPress={() => { dispatch({ type: 'player_lost', seat: SEAT, reason: 'conceded' }); close(); }} />
        <SheetAction label={tw('concede.cancel')} onPress={close} />
      </Sheet>
      {/* A card's details come up over every other sheet (rendered last; see layers.ts). */}
      {rules || read ? <CardPeek state={state} rules={rules ?? { peek: read, showPeek: setRead }} lines={(iid) => [...(ptFor(iid)?.lines.filter((l) => l.startsWith('=')) ?? []), ...layeredLines(state, iid, ptEngine, SEAT).map(sourcedText), ...detailLines(iid), ...(notKnown?.(iid) ? [tw('card.notKnown')] : [])]} onHost={(h) => { (showPeek ?? setRead)(null); setFocus(h); }} /> : null}
    </DragProvider>
    </BoardHeld.Provider>
    </FloatingHits>
    </CombatLook.Provider>
    </Outside.Provider>
  );
}

// ─── Life ─────────────────────────────────────────────────────────────────────

/** The library sheet's first rows. A component of its own, so the engine is asked about the top card only while the sheet is open. */
function TopOfLibrary({ state, rules, onClose: close }: { state: TableState; rules: RulesControls; onClose: () => void }) {
  const me = state.players[SEAT];
  const libSize = me.zones.library.length;
  const t = shownTop(state, SEAT);
  return (
    <>
      {/* Your top card, when you may see it (revealed, or "look at the top card any time"): read it large. */}
      {t ? <SheetAction label={tw('libraryTop.read', { name: shownDef(state, state.cards[t.iid])?.name ?? '' })} hint={t.revealed ? tw('libraryTop.revealedHint') : tw('libraryTop.mineHint')} onPress={() => { close(); rules.showPeek({ iid: t.iid, caption: t.revealed ? tw('libraryTop.revealedHint') : tw('libraryTop.mineHint') }); }} /> : null}
      {/* "You may play lands / cast spells from the top of your library": the engine's action for the top card, when a card allows it. */}
      {libSize > 0 && state.cards[me.zones.library[0]] ? rules.cardActions(me.zones.library[0]).map((a, i) => (
        <SheetAction key={`top-${i}`} primary={!a.disabled} disabled={!!a.disabled} label={`${actionWords(a.label)} ${state.defs[state.cards[me.zones.library[0]].defId]?.name ?? tw('sheets.theTopCard')}`} hint={spanish() ? hintWords(a.hint) : a.hint} onPress={() => { a.onPress(); close(); }} />
      )) : null}
    </>
  );
}

const LifeSheet = memo(function LifeSheet({
  visible,
  life,
  poison,
  onLife,
  onPoison,
  onClose,
  children,
}: {
  visible: boolean;
  life: number;
  poison: number;
  onLife: (d: number) => void;
  onPoison: (d: number) => void;
  onClose: () => void;
  children?: React.ReactNode;
}) {
  return (
    <Sheet visible={visible} title={tw('life.title')} onClose={onClose}>
      <Stepper label={tw('life.life')} value={life} steps={[-5, -1, 1, 5]} onChange={onLife} big />
      <Stepper label={tw('life.poison')} value={poison} steps={[-1, 1]} onChange={onPoison} />
      {children}
    </Sheet>
  );
}, bothClosed);

function Stepper({ label, value, steps, onChange, big }: { label: string; value: number; steps: number[]; onChange: (d: number) => void; big?: boolean }) {
  const styles = useThemedStyles(createStyles);
  const down = steps.filter((d) => d < 0);
  const up = steps.filter((d) => d > 0);
  const btn = (d: number) => (
    <Pressable
      key={d}
      onPress={() => onChange(d)}
      accessibilityRole="button"
      accessibilityLabel={tw(d > 0 ? 'sheets.plusN' : 'sheets.minusN', { label, n: Math.abs(d) })}
      style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}
    >
      <Text style={styles.stepBtnText}>{d > 0 ? `+${d}` : `−${-d}`}</Text>
    </Pressable>
  );
  return (
    <View style={styles.stepper}>
      {down.map(btn)}
      <View style={styles.stepMid}>
        <Text style={[styles.stepValue, big && styles.stepValueBig]}>{value}</Text>
        <Text style={styles.stepLabel}>{label}</Text>
      </View>
      {up.map(btn)}
    </View>
  );
}

const LOSS = ['life', 'poison', 'commander_damage', 'empty_library', 'conceded', 'card_effect', 'other_won'];
const lossWords = (why: string) => (LOSS.includes(why) ? tw(`loss.${why}`) : why);

/** What the engine left to the players, then what it changed by itself, one note at a time, whole; "See card" opens that card's own menu, where it is done. */
export function NoteBanner({ byHand, changed = [], state, onSee, onDone }: { byHand: string[]; changed?: string[]; state: TableState; onSee: (iid: string) => void; onDone: () => void }) {
  const [k, setK] = useState(0);
  const notes = [...byHand, ...changed];
  const note = notes[Math.min(k, notes.length - 1)] ?? '';
  // "Card name: what to do" (a name may hold ": ": the longest one that is a card here).
  const parts = note.split(': ');
  const card = parts.slice(1).map((_, i) => parts.slice(0, parts.length - 1 - i).join(': ')).map((name) => seenByName(state, name, SEAT)).find((x) => !!x);
  const text = k < byHand.length ? tw('note.byHand', { what: note }) : note;
  const more = k < notes.length - 1;
  return <Banner lines={8} text={notes.length > 1 ? tw('sa.noteOf', { n: k + 1, total: notes.length, what: text }) : text} {...(card ? { also: tw('sa.seeCard'), onAlso: () => onSee(card) } : {})} action={tw(more ? 'sa.next' : 'common.ok')} onAction={more ? () => setK(k + 1) : onDone} />;
}

function Banner({ text, detail, action, onAction, also, onAlso, lines = 2 }: { text: string; /** Smaller, under it. */ detail?: string; action: string; onAction: () => void; /** A second button, before it. */ also?: string; onAlso?: () => void; lines?: number }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.banner}>
      <View style={{ flex: 1, minWidth: 0 }} accessibilityLiveRegion="polite">
        <ManaText style={styles.bannerText} numberOfLines={lines}>{text}</ManaText>
        {detail ? <Text style={styles.bannerDetail} numberOfLines={2}>{detail}</Text> : null}
      </View>
      {also ? <Pressable onPress={onAlso} hitSlop={6} accessibilityRole="button" style={styles.bannerBtn}><Text style={styles.bannerAction}>{also}</Text></Pressable> : null}
      <Pressable onPress={onAction} hitSlop={also ? 6 : 12} accessibilityRole="button" style={styles.bannerBtn}>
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

interface SplitProps {
  /** The padlock on the line: why it is held now, and a tap on it. */
  fixed: string | null;
  lock: BoardLock;
  axis: Axis;
  share: number;
  size: { width: number; height: number };
  light: ReactNode;
  onHold: (share: number) => void;
  onAuto: () => void;
  mat: MatRect;
  camera: Camera;
  home: Box;
  /** The height of their part. */
  height: number;
  /** Their library, graveyard, exile and commander stand down its left edge. */
  watching: boolean;
  onZones: () => void;
  onRailZone: (seat: number, zone: 'graveyard' | 'exile') => void;
  onRailCommander: (seat: number, iid: string) => void;
  /** Three or four players: the others, small. */
  glance: ReactNode;
}

interface TableProps {
  /** What the coming combat damage kills (combatTable.ts). */
  dying?: Set<string>;
  /** Attackers or blockers being picked on this phone: their marks, and which step forward. */
  picks?: Map<string, CombatMark>;
  forward?: Set<string>;
  /** Cards can't be dragged now (boardLock.ts). */
  held?: boolean;
  /** Standing in the combat lane: faint in their row. */
  away?: Set<string>;
  glides?: number;
  /** The combat lane, for the split view to make room for. */
  lane?: Parameters<typeof SplitPanes>[0]['lane'];
  /** Attackers or blockers are being chosen: a tap on another player's card is a pick too (their attacker, their planeswalker). */
  picking?: boolean;
  /** And the lane is open: a drag from one of these (the creatures the question is about) draws a line to whom it attacks or what it blocks. */
  aiming?: Set<string> | null;
  state: TableState;
  table: TableLayout;
  camera: Camera;
  /** Where each player's cards are drawn (fieldLayout.ts). */
  fields: Map<number, Field>;
  /** Boards whose cards still lie where they did before one left, and what their view closes up to. */
  heldRows: HeldBoards;
  closed: { mine: Box | null; theirs: Box | null };
  view: FieldView;
  /** A tap on one of my basic or piled lands (engine on). */
  oneTap?: (iid: string) => void;
  /** Open a card to read it: what a long press does where one tap already taps it. */
  onRead?: (iid: string) => void;
  focused: string | null;
  /** The cards a question lets you pick: ringed on the table. */
  choices?: Set<string> | null;
  /** Those of them picked so far. */
  chosen?: Set<string>;
  /** The crosshair: the boards whole again, and nobody's zones open. */
  onHome: () => void;
  /** What a double tap goes back to: the cards on my battlefield. */
  home: Box;
  /** Another player's board shares the table (splitLayout.ts); null: alone, or still on the opening hand. */
  split: SplitProps | null;
  /** Keep the camera buttons this far up (the open hand floats over the bottom of the table). */
  buttonsBottom?: number;
  /** How far the event line lifts what stands at the foot of the table. */
  lift: Lift;
  onTap: (iid: string) => void;
  onLongPress: (iid: string) => void;
  /** Rules engine on: identical tokens show as one card with a count. */
  stackTokens?: boolean;
  /** A creature's power/toughness total for its badge. */
  ptFor?: (iid: string) => PtView | null;
  /** Summoning-sick creatures, and those that entered this turn when a card cares (engine on). */
  sick?: Map<string, 'sick' | 'fresh'>;
  /** Keyword icons of a permanent (engine on). */
  kwFor?: (iid: string) => KeywordIcon[];
  typesFor?: (iid: string) => TypeChip[];
  /** A tap on the card tucked under a hideaway permanent (702.75a). */
  onTucked?: (host: string, iid: string) => void;
  /** Open the "Coming up" list (delayed triggers). */
  onComingUp?: () => void;
}

/**
 * The focus panel's main action with the rules engine on: Cast / Play land from the hand or command
 * zone; on the battlefield the card's {T} ability (one non-mana one: activate it, as Fabled Passage's
 * search; several: the tap picker), else "Mana" for a mana source. null: no engine action (plain Tap).
 */
function focusMain(rules: RulesControls, iid: string) {
  const actions = rules.cardActions(iid);
  // (A-16: also "Cast <face>" for a modal double-faced card or a Room, an MDFC commander too.)
  const play = mainEngineAction(actions);
  if (play) return play;
  const taps = rules.tapAbilities(iid);
  if (taps.length && rules.snap) {
    const other = taps.filter((t) => !t.mana);
    if (other.length === 1 && taps.length === 1) return { label: 'Activate', hint: other[0].label, disabled: other[0].disabled, onPress: () => rules.castOrActivate({ kind: 'activate', iid, index: other[0].index, face: other[0].face }) };
    if (other.length) return { label: 'Use {T} ability', hint: tw(taps.length === 1 ? 'sheets.abilities_one' : 'sheets.abilities', { n: taps.length }), onPress: () => rules.pickTap(iid) };
  }
  return actions.find((x) => x.label === 'Mana') ?? null;
}

/**
 * The tap panel's other engine buttons (A-16, focusActions.ts): Turn face up, Unlock, Equip, Crew, a level…
 * after the main one; in a graveyard or exile every rules action first (flashback, unearth, a card you may play).
 */
function focusMore(rules: RulesControls, state: TableState, iid: string, max = FOCUS_EXTRA) {
  const actions = rules.cardActions(iid);
  const zone = locate(state, iid)?.zone;
  if (zone === 'graveyard' || zone === 'exile') return extraEngineActions(fromElsewhereFirst(actions), null, FOCUS_EXTRA + 1);
  const main = zone === 'battlefield' ? null : mainEngineAction(actions);
  // On the battlefield the main button is the {T} ability or Mana (focusMain): the rest, minus what it already covers.
  const taps = zone === 'battlefield' ? rules.tapAbilities(iid).map((t) => t.label) : [];
  const covered = (h: string) => taps.some((t) => t === h || (h.endsWith('…') && t.startsWith(h.slice(0, -1))));
  return extraEngineActions(actions.filter((a) => !(a.label === 'Activate' && a.hint && covered(a.hint))), main, max);
}

/**
 * Does a permanent's menu (More) hold anything its panel doesn't? More engine actions than it has buttons for, a pile of
 * tokens' own rows, or a token's picture. Every repair is in "Fix this card…". A card elsewhere: as always.
 */
function menuHolds(rules: RulesControls, state: TableState, iid: string, art: boolean): boolean {
  const zone = locate(state, iid)?.zone as string | undefined;
  if (zone !== 'battlefield' && zone !== 'phased') return true;
  return focusMore(rules, state, iid, Infinity).length > FOCUS_EXTRA || (art && zone === 'battlefield' && changesArt(state, iid)) || rules.cardActions(iid).some((a) => GROUP_ROW.test(a.label));
}

const FORWARD = { zIndex: 5 };
/** Any card lies elsewhere than before. */
const moved = (was: Field, now: Field) => now.order.some((id) => { const a = was.spots.get(id), b = now.spots.get(id)!; return !a || a.x !== b.x || a.y !== b.y; });

/**
 * The camera shows a board whole and stays with it as its cards change, until the player moves it; `key`: another board,
 * or another shape of the table, starts whole again. The screen turned: a view the player chose stays with the
 * orientation it was chosen in (turned.ts).
 */
function useFollow(camera: Camera, key: string, box: Box | null, insets: Insets, turn: Turn, standing: MutableRefObject<boolean>, how: MutableRefObject<'go' | 'still' | 'there' | null>) {
  const last = useRef({ key, turn, at: '' });
  const views = useRef<Views>({});
  useEffect(() => {
    if (!box || standing.current) return;
    const at = [box.x, box.y, box.width, box.height, insets.top ?? 0, insets.bottom ?? 0, insets.left ?? 0, insets.right ?? 0].map(Math.round).join('|');
    const was = last.current;
    const other = was.key !== key;
    const turned = was.turn !== turn;
    if (how.current === 'go' && !other && !turned) {
      // (Also when the view itself stays: the cards go by its clock.)
      last.current = { key, turn, at };
      camera.glide(box);
      return;
    }
    if (!other && !turned && at === was.at) return;
    last.current = { key, turn, at };
    const chosen = turned ? turnView(views.current, was, { turn, key }, camera.follow?.value ? null : camera.intent?.value ?? null) : null;
    if (chosen) camera.look(chosen);
    else if (other || turned || camera.follow?.value) camera.fit(box, !how.current, undefined, true);
  });
}

/** The table: my board, and another player's beside it, each under its own camera. */
function Table({ state, table, camera, home, fields, heldRows, closed, oneTap, onRead, focused, choices, chosen, onHome, buttonsBottom, onTap, onLongPress, stackTokens, ptFor, sick, kwFor, typesFor, onTucked, onComingUp, picks, forward, held, picking, aiming, away, glides, lane, split, dying, lift }: TableProps) {
  const foot = useFoot(lift, buttonsBottom ?? 8);
  const styles = useThemedStyles(createStyles);
  const marks = turnMarks(state);
  // Combat (engine on): attackers in red, blockers with what they block — the same on every phone.
  // (Picking attackers or blockers: this phone's own picks on top. With the lane open it says who fights whom, and your half stays plain.)
  const laned = !!lane?.open;
  const fight = useMemo(() => (laned ? NO_MARKS : new Map([...combatMarks(state, SEAT, dying), ...(picks ?? [])])), [state, picks, dying, laned]);
  // A drop anywhere on the table is a drop on my board.
  const zone = useZoneRef('battlefield');
  const ringed = useMemo(() => new Set([...(choices ?? []), ...(focused ? [focused] : [])]), [choices, focused]);
  const same = { state, marks, chosen, onTap, onLongPress, stackTokens, ptFor, fight, sick, kwFor, typesFor, onTucked, onRead, held, picking, aiming, away, glides };
  const mine = <BoardPane {...same} world={table} camera={camera} home={home} mat={table.mats.find((m) => m.seat === SEAT)!} field={fields.get(SEAT)!} heldRows={heldRows} closed={closed.mine} mine oneTap={oneTap} forward={forward} />;
  const them = split ? state.players[split.mat.seat] : null;
  const theirs = split && them ? (
    <View style={styles.theirs}>
      <BoardPane {...same} key={split.mat.seat} world={table} camera={split.camera} home={split.home} mat={split.mat} field={fields.get(split.mat.seat)!} heldRows={heldRows} closed={closed.theirs} mine={false} />
      {fields.get(split.mat.seat)?.order.length ? null : <View style={styles.theirsEmpty} pointerEvents="none"><Text style={styles.theirsEmptyText}>{tw('split.empty')}</Text></View>}
      {split.watching ? <ZoneRail state={state} seat={split.mat.seat} onZone={split.onRailZone} onCommander={split.onRailCommander} room={split.height} /> : null}
      {split.glance}
      {/* Whose board it is; a tap opens their zones beside it. */}
      <Pressable onPress={split.onZones} accessibilityRole="button" accessibilityState={{ expanded: split.watching }} accessibilityLabel={`${tw('split.zones', { name: them.name })}${marks.acting === them.seat ? tw('board.toAct') : ''}`} testID="their-name" hitSlop={{ top: 6, bottom: 8, left: 8, right: 8 }} style={({ pressed }) => [styles.theirName, lane?.room !== undefined && styles.theirNameLow, pressed && styles.pressed]}>
        <Text style={[styles.theirNameText, marks.acting === them.seat && styles.theirNameActs]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{marks.acting === them.seat ? tw('label.toAct', { name: them.name }) : them.name}</Text>
        <Feather name={split.watching ? 'chevron-left' : 'chevron-right'} size={14} color={styles.theirNameText.color} />
      </Pressable>
    </View>
  ) : null;

  return (
    <View ref={zone.ref} onLayout={zone.onLayout} collapsable={false} style={styles.tableArea}>
      <Ringed.Provider value={ringed}>
      {split && theirs ? (
        <SplitPanes axis={split.axis} size={split.size} share={split.share} onHold={split.onHold} onAuto={split.onAuto} cameras={{ theirs: split.camera, mine: camera }} theirs={theirs} mine={mine} locked={held} fixed={split.fixed} lock={split.lock} lane={lane} light={split.light} />
      ) : mine}
      </Ringed.Provider>
      {/* Whose turn and who must act, in words, sharp at any zoom (it replaced the glow on the mats). */}
      <TurnLabel state={state} noActing={!!split} lane={laned} onComingUp={onComingUp} />
      {/* (Nothing to look at yet while deciding on the opening hand.) */}
      {state.phase !== 'mulligan' ? <Foot style={[styles.cameraButtons, split?.axis === 'x' && { right: clampLine(split.share * split.size.width, split.size.width) + 22 }, foot]} pointerEvents="box-none">
        {Platform.OS === 'web' ? (
          <>
            <CameraButton icon="plus" label={tw('board.zoomIn')} onPress={() => camera.zoomBy(1.4)} />
            <CameraButton icon="minus" label={tw('board.zoomOut')} onPress={() => camera.zoomBy(1 / 1.4)} />
          </>
        ) : null}
        <CameraButton icon="crosshair" label={tw(split ? 'board.both' : 'board.home')} onPress={onHome} />
      </Foot> : null}
    </View>
  );
}

/** One board under its camera. */
function BoardPane({ camera, world, home: from0, heldRows, closed, field, ...mat }: { camera: Camera; world: { width: number; height: number }; home: Box; heldRows: HeldBoards; closed: Box | null } & Omit<Parameters<typeof Mat>[0], 'sharp' | 'badge' | 'way'>) {
  // Zoomed in far enough to read cards: the battlefield's large images. A card that has one keeps it (CardPicture), so
  // zooming back and forth doesn't reload; one that comes while the cards are small again takes the small image only.
  const [sharp, setSharp] = useState(false);
  // (Nobody closes up while the live show tells what left: this board alone is drawn once more after it, and its view follows.)
  const holds = useHeld(mat.state, heldRows, [mat.mat.seat]) !== '', lay = holds ? heldRows.get(mat.mat.seat)!.field : null, home = holds || !closed ? from0 : closed;
  const held = useRef(holds);
  useEffect(() => { const ended = held.current && !holds; held.current = holds; if (ended && closed && camera.follow?.value) camera.fit(closed, true, undefined, true); }); // eslint-disable-line react-hooks/exhaustive-deps
  const from = mat.mine ? SHARP_CARD_WIDTH : SHARP_THEIRS;
  useAnimatedReaction(
    () => camera.scale.value * CARD_W > from,
    (now, before) => {
      if (now !== before) runOnJS(setSharp)(now);
    },
    [from],
  );
  const [badge, setBadge] = useState(1);
  useAnimatedReaction(
    () => badgeScale(camera.scale.value),
    (now, before) => {
      if (now !== before) runOnJS(setBadge)(now);
    },
  );
  // Kept as the same object while its numbers don't change, so the camera's home doesn't churn on every event.
  const at = useMemo(() => home, [home.x, home.y, home.width, home.height]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <TableViewport camera={camera} world={world} home={at}>
      <Mat {...mat} ghosts={lay ? heldRows.get(mat.mat.seat) : undefined} field={lay ?? field} way={camera.way} sharp={sharp} badge={badge} zoom={camera.scale} />
    </TableViewport>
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
  ghosts,
  field,
  oneTap,
  onRead,
  state,
  mine,
  chosen,
  sharp,
  badge,
  onTap,
  onLongPress,
  forward,
  stackTokens,
  ptFor,
  marks,
  fight,
  sick,
  kwFor,
  typesFor,
  onTucked,
  held,
  picking,
  aiming,
  away,
  glides,
  way,
  zoom,
}: {
  mat: MatRect;
  /** What just left it, still drawn where it lay (rowHold.ts). */
  ghosts?: HeldRows;
  held?: boolean;
  picking?: boolean;
  aiming?: Set<string> | null;
  away?: Set<string>;
  /** The rows close up in this drawing: what changes places goes there, by the camera's clock (`way`). */
  glides?: number;
  way: Camera['way'];
  zoom?: SharedValue<number>;
  field: Field;
  oneTap?: (iid: string) => void;
  onRead?: (iid: string) => void;
  state: TableState;
  mine: boolean;
  /** The cards picked so far in the open question. */
  chosen?: Set<string>;
  sharp: boolean;
  badge: number;
  onTap: (iid: string) => void;
  onLongPress: (iid: string) => void;
  stackTokens?: boolean;
  ptFor?: (iid: string) => PtView | null;
  marks?: { turn: number | null; acting: number | null };
  fight?: Map<string, CombatMark>;
  sick?: Map<string, 'sick' | 'fresh'>;
  kwFor?: (iid: string) => KeywordIcon[];
  typesFor?: (iid: string) => TypeChip[];
  onTucked?: (host: string, iid: string) => void;
  /** Picked to attack or block (this phone's own picks): they stand a step forward. */
  forward?: Set<string>;
}) {
  const styles = useThemedStyles(createStyles);
  const player = state.players[mat.seat];
  const turn = marks?.turn === mat.seat;
  const acting = marks?.acting === mat.seat;
  // Phased-out permanents (702.26) stay where they were, faded: they're treated as though they don't exist.
  const phasedOut = player.zones.phased;
  const ids = useMemo(() => (phasedOut?.length ? [...player.zones.battlefield, ...phasedOut] : player.zones.battlefield), [player.zones.battlefield, phasedOut]);
  const isPhased = (id: string) => !!phasedOut?.includes(id);
  // Identical tokens: the first stands for the group, with a count; the rest aren't drawn.
  // (Phased-out tokens group among themselves: a hundred tokens phased out together stay one faded card with a count.)
  const groups = useMemo(() => (stackTokens ? new Map([...tokenGroups(state, mat.seat), ...(phasedOut?.length ? tokenGroups(state, mat.seat, 'phased') : [])]) : new Map<string, string[]>()), [stackTokens, state, mat.seat, phasedOut]);

  // Attachments by host, drawn peeking out from behind it (toward its owner's far edge): from every
  // player's battlefield, so your Aura on another player's creature is drawn with that creature.
  const attachments = useMemo(() => attachmentsByHost(state, ids), [ids, state]);
  const peekDir = mat.mirrored ? 1 : -1;
  // Picked to attack or block: a step toward the middle of the table (a pile when any of it is picked).
  const steps = (id: string) => !!forward?.size && (forward.has(id) || !!groups.get(id)?.some((x) => forward.has(x)));
  // A pile is one drawn card, and its creatures may be doing different things (three attack you, two attack Beto, some
  // stay home): its mark counts them, instead of saying the first one's for all of them.
  const pileMarks = useMemo(() => pileMarksOf(groups, fight), [fight, groups]);
  // Standing in the combat lane: how many of this card (a pile counts each) are away from their row.
  const homing = useHoming(mine);
  // (The lane folded: whoever fights is at home, with a gold edge.)
  const folded = useFolded(), fighting = folded ? away : undefined, out = folded ? undefined : away;
  // The lane says who walks home only once this drawing is done, and a phone may show it before the next one: those that
  // leave the lane now stay out of the row until it has spoken.
  const [left, setLeft] = useState<{ away?: Set<string>; ids: ReadonlySet<string> | null }>({ away: out, ids: null });
  let leaving = left.ids;
  if (left.away !== out) {
    const ids = mine && left.away ? [...left.away].filter((x) => !out?.has(x)) : [];
    leaving = ids.length ? new Set(ids) : null;
    setLeft({ away: out, ids: leaving });
  }
  useLayoutEffect(() => { if (left.ids) setLeft((l) => ({ ...l, ids: null })); }, [left.ids]);
  const gone = (id: string) => (out?.size || homing.size || leaving ? (groups.get(id) ?? [id]).filter((x) => out?.has(x) || homing.has(x) || leaving?.has(x)).length : 0);
  /** Nobody is left at this place: it is kept, as a faint dashed outline. */
  const empty = (id: string) => gone(id) >= (groups.get(id)?.length ?? 1);
  /** The cards that have the gold edge now, told to them alone. */
  const edged = fighting?.size ? field.order.filter((id) => !empty(id) && (groups.get(id) ?? [id]).some((x) => fighting.has(x))).join(' ') : '';
  useLayoutEffect(() => {
    setEdged(mat.seat, edged ? { on: new Set(edged.split(' ')), zoom } : null);
    return () => setEdged(mat.seat, null);
  }, [edged, zoom, mat.seat]);
  // Hideaway (702.75): the card each permanent exiled face down, tucked under it, face down on every screen (its owner looks at it from the card's menu).
  const Seat = mine ? Place : PlaceStill;
  const tucked = (state.rules as { overlay?: { hidden?: Record<string, string> } } | undefined)?.overlay?.hidden ?? {};

  /** One card in its place. `of`: it is gone from that table, and this is how it lay (no taps; what was on it and is still there is drawn by itself). */
  const place = (id: string, of?: TableState) => {
    const card = state.cards[id];
    const o = field.spots.get(id);
    if (!card || !o || (of && empty(id))) return null;
    const attached = attachments.get(id) ?? [];
    // (One with something of its own on it, an earthbent Forest, opens instead: a creature is not spent by a stray tap.)
    const land = !!oneTap && !card.faceDown && card.controller === SEAT && !(ptFor?.(id) && Object.values(card.counters).some(Boolean)) && (o.piled && !card.isToken || /\bBasic\b.*\bLand\b/.test(shownDef(state, card)?.typeLine ?? ''));
    return (
      <Seat key={id} x={o.x} y={steps(id) ? o.y + peekDir * CARD_H * TAP_LIFT : o.y} glides={glides} way={way} of={of} ghost={of && id} pointerEvents={of || empty(id) ? 'none' : 'auto'} style={[styles.slot, isPhased(id) && styles.phased, empty(id) && styles.away, !o.piled && (groups.get(id)?.length ?? 1) > 1 && styles.counted, steps(id) && FORWARD]} testID={`slot-${id}`} accessibilityLabel={isPhased(id) ? tw('zone.phased') : undefined}>
        {tucked[id] && state.cards[tucked[id]] ? (
          <Pressable style={[styles.attached, { top: peekDir * CARD_W * 0.22, left: CARD_W * 0.2 }]} onPress={onTucked ? () => onTucked(id, tucked[id]) : undefined}
            accessibilityRole="button" testID={`tucked-${id}`}
            accessibilityLabel={card.controller === SEAT ? tw('linked.tuckedMine') : tw('linked.tuckedTheirs')}>
            {/* A card back on every screen: the face is one tap away for whoever controls the permanent. */}
            <BoardCard def={undefined} card={{ ...state.cards[tucked[id]], faceDown: true }} width={CARD_W * 0.6} />
          </Pressable>
        ) : null}
        {attached.map((aid, i) => {
          // Its controller taps and opens it wherever it is drawn; it is dragged only on its own side.
          const own = state.cards[aid].controller === SEAT;
          if (of?.players.some((q) => q.zones.battlefield.includes(aid))) return null;
          return (
            <View key={aid} style={[styles.attached, { top: peekOf(mat.seat, i, attached.length) }]} testID={`attached-${aid}`}>
              <FieldCard card={state.cards[aid]} def={shownDef(state, state.cards[aid])} sharp={sharp} badge={badge} draggable={mine && own && !held} onTap={own ? onTap : onLongPress} onLongPress={onLongPress} pt={ptFor?.(aid)} combat={fight?.get(aid)} sick={sick?.get(aid)} keywords={kwFor?.(aid)} types={typesFor?.(aid)} />
            </View>
          );
        })}
        <FieldCard peekName={card.faceDown && card.controller === SEAT && seesFace(state, id, SEAT) ? shownDef(state, card)?.name : undefined} card={card} def={shownDef(state, card)} sharp={sharp} badge={badge} draggable={mine && !isPhased(id) && !held} aim={mine && !!aiming && !isPhased(id) && (aiming.has(id) || !!groups.get(id)?.some((x) => aiming.has(x)))} onTap={mine && !isPhased(id) ? (land ? oneTap! : onTap) : (picking || (!!stackTokens && card.controller === SEAT)) && !isPhased(id) ? onTap : onLongPress} onLongPress={land && onRead ? onRead : onLongPress} count={gone(id) && gone(id) < (groups.get(id)?.length ?? 1) ? groups.get(id)!.length - gone(id) : o.count ?? groups.get(id)?.length} chosen={chosen?.size ? (groups.get(id) ?? []).filter((x) => chosen.has(x)).length : 0} pt={isPhased(id) ? null : ptFor?.(id)} combat={pileMarks.get(id) ?? fight?.get(id)} sick={sick?.get(id)} keywords={isPhased(id) ? undefined : kwFor?.(id)} types={isPhased(id) ? undefined : typesFor?.(id)} />
      </Seat>
    );
  };
  // One that is gone is drawn by the drawing it was last seen in: the same view with the same things in it.
  const lay = useRef({ place, gone: new Map<string, typeof place>() }), ghostly = new Map((ghosts?.ghosts ?? []).map((id) => [id, lay.current.gone.get(id) ?? lay.current.place]));
  lay.current = { place, gone: ghostly };

  return (
    <>
      <View style={[styles.mat, { left: mat.x, top: mat.y, width: mat.width, height: mat.height }]} testID={`mat-${mat.seat}`} accessibilityLabel={mine ? `${tw('board.yours')}${turn ? tw('board.yourTurn') : ''}${acting ? tw('board.youAct') : ''}` : `${tw('board.theirs', { name: player.name })}${turn ? tw('players.theirTurn') : ''}${acting ? tw('board.toAct') : ''}`}>
        <Text style={[styles.matName, mat.mirrored ? { bottom: 18 } : { top: 18 }]}>{player.name}</Text>
        {ids.length === 0 && mine && !ghosts?.draw.length ? <Text style={styles.emptyField}>{tw('board.empty')}</Text> : null}
      </View>
      {mine && (out?.size || homing.size || leaving) ? field.order.map((id) => { const o = field.spots.get(id); return o && empty(id) ? <Seat key={`empty-${id}`} x={o.x} y={o.y} glides={glides} way={way} style={[styles.slot, styles.emptySeat]} pointerEvents="none" testID={`empty-seat-${id}`} /> : null; }) : null}
      {(ghosts?.draw ?? field.order).map((id) => (ghostly.has(id) ? ghostly.get(id)!(id, state) : place(id)))}
    </>
  );
}

/** The gold edge of a creature that fights, while the lane is folded: about as thin on the screen whatever the board's zoom. */
function FightEdge({ zoom, id }: { zoom?: SharedValue<number>; id: string }) {
  const styles = useThemedStyles(createStyles);
  const [w, setW] = useState(() => edgeFor(zoom?.value ?? 1));
  useAnimatedReaction(() => edgeFor(zoom?.value ?? 1), (now, before) => { if (now !== before) runOnJS(setW)(now); }, [zoom]);
  return <View pointerEvents="none" style={[styles.fightEdge, { borderWidth: w }]} testID={`fight-edge-${id}`} />;
}

/** On-screen card width (points) above which the battlefield loads the large images. */
const SHARP_CARD_WIDTH = 80;
/** The same on another player's board: wider than its cards ever lie on a phone by themselves (MAX_CARD), so only for whoever zooms in. */
const SHARP_THEIRS = MAX_CARD + 8;

/** How big a battlefield card is while it is being dragged, in screen points. */
const FIELD_GHOST_WIDTH = 84;

/** "Bear, tapped, 2/2, attacking → you, ×3": a battlefield card for a screen reader. */
function cardLabel(card: CardInstance, def: TableState['defs'][string] | undefined, on: { pt?: PtView | null; combat?: CombatMark; count?: number; sick?: 'sick' | 'fresh'; peekName?: string }): string {
  const name = card.faceDown ? on.peekName ?? tw('card.isFaceDown') : faceOf(def, card.faceIndex ?? 0).name;
  return [name, on.count && on.count > 1 ? `×${on.count}` : '', card.tapped ? tw('card.tapped') : '', on.pt ? ptSaid(on.pt) : '', on.combat ? (on.combat.role === 'attacker' ? tw('card.attacking', { what: on.combat.label }) : on.combat.label) : '', on.sick === 'sick' ? tw('card.sick') : ''].filter(Boolean).join(', ');
}

/**
 * The cards ringed in gold: the one being read, and those a tap would pick now. While blockers are chosen the ring moves
 * from all your creatures to the attackers and back at every tap: each card's frame hears of its own, no card is drawn.
 */
const Ringed = createTold<ReadonlySet<string>>(new Set());
/** (And the gold edge of one that fights: both lie on the picture, under a pile's number, and turn with the card.) */
function Ring({ iid }: { iid: string }) {
  const ring = Ringed.useTold((on) => on.has(iid)), edge = useEdged<SharedValue<number>>(iid);
  return ring || edge ? <>{edge ? <FightEdge id={iid} zoom={edge === true ? undefined : edge} /> : null}{ring ? <CardRing width={CARD_W} /> : null}</> : null;
}

const FieldCard = memo(function FieldCard({
  card,
  def,
  sharp,
  badge,
  draggable,
  aim,
  onTap,
  onLongPress,
  count,
  chosen,
  pt,
  combat,
  sick,
  keywords,
  types,
  peekName,
}: {
  card: CardInstance;
  def: TableState['defs'][string] | undefined;
  sharp: boolean;
  badge: number;
  draggable: boolean;
  /** A drag draws a line from it (DragLayer). */
  aim?: boolean;
  onTap: (iid: string) => void;
  onLongPress: (iid: string) => void;
  /** Identical tokens shown as this one card. */
  count?: number;
  /** How many of them are picked in the open question. */
  chosen?: number;
  pt?: PtView | null;
  combat?: CombatMark;
  sick?: 'sick' | 'fresh';
  keywords?: KeywordIcon[];
  types?: TypeChip[];
  /** Your own face-down permanent (708.5): its name in a small tag, on your phone only, so the backs can be told apart. */
  peekName?: string;
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <DraggableCard iid={card.iid} width={FIELD_GHOST_WIDTH} onTap={onTap} onLongPress={onLongPress} draggable={draggable} lockable aim={aim}>
      <View
        style={card.tapped ? styles.tapped : undefined}
        // Read out as one card with what matters on it (UX-17): it had no name at all for a screen reader.
        accessible
        accessibilityRole="button"
        accessibilityLabel={cardLabel(card, def, { pt, combat, count, sick, peekName })}
        accessibilityActions={[{ name: 'activate' }, { name: 'longpress' }]}
        onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'longpress' ? onLongPress(card.iid) : onTap(card.iid))}
      >
        <BoardCard def={def} card={card} width={CARD_W} sharp={sharp} badge={badge} pt={pt} combat={combat} sick={sick} keywords={keywords} types={types} doors />
        <Ring iid={card.iid} />
        {count && count > 1 ? (
          <View style={[styles.countBadge, card.tapped ? styles.countBadgeTurned : styles.countBadgeUpright, badge !== 1 && { transform: [...(card.tapped ? [{ rotate: '-90deg' as const }] : []), { scale: badge }] }]} accessibilityLabel={chosen ? tw('ask.pileChosen', { n: chosen, total: count }) : tw('sheets.ofThem', { n: count })}>
            <Text style={styles.countBadgeText}>{chosen ? tw('pay.of', { n: chosen, total: count }) : `×${count}`}</Text>
          </View>
        ) : null}
        {peekName ? (
          <View style={styles.peekTag} pointerEvents="none" accessibilityLabel={tw('notes.faceDownMine')} testID={`peek-tag-${card.iid}`}>
            <Text style={styles.peekTagText} numberOfLines={1}>◉ {peekName}</Text>
          </View>
        ) : null}
      </View>
    </DraggableCard>
  );
}, drawnAlike);

// ─── Your piles, More, and the turn's two buttons ───────────────────────────

/**
 * Your library, graveyard and exile, small, still drop targets, then More. A row in the portrait
 * bottom bar; a column down the left rail in landscape.
 */
function Piles({ state, vertical, fromBottom, extra, onLibrary, onZone, onMore, gyCastable = 0 }: { state: TableState; vertical: boolean; /** A tablet's rail: Mana, ••• and the library nearest the hand that holds it. */ fromBottom?: boolean; /** Under More (the landscape rail): Mana. */ extra?: ReactNode; onLibrary: () => void; onZone: (zone: ZoneId) => void; onMore: () => void; /** Graveyard cards you may cast or play from there. */ gyCastable?: number }) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  const { width, height } = useWindowDimensions();
  // Sized by the short side of the screen: the same piles whichever way the phone is held.
  const pileW = vertical ? Math.min(46, Math.max(30, height * 0.1)) : Math.min(64, Math.max(32, width * 0.09));
  const me = state.players[SEAT];
  const top = (zone: ZoneId) => {
    const list = me.zones[zone];
    return list.length ? list[list.length - 1] : null;
  };
  const libTop = shownTop(state, SEAT);
  const gy = top('graveyard');
  const ex = top('exile');
  const library = (
    <Pile zone="library" label={tw('bar.library')} count={me.zones.library.length} width={pileW} onPress={onLibrary}>
      {libTop ? (
        <LibraryTopCard state={state} top={libTop} width={pileW} />
      ) : me.zones.library.length ? (
        <CardBack width={pileW} />
      ) : null}
    </Pile>
  );
  const graveyard = (
    <Pile zone="graveyard" label={tw('bar.graveyard')} count={me.zones.graveyard.length} width={pileW} onPress={() => onZone('graveyard')} emptyIcon="trash-2" castable={gyCastable}>
      {gy ? <BoardCard def={shownDef(state, state.cards[gy])} card={state.cards[gy]} width={pileW} /> : null}
    </Pile>
  );
  const exile = (
    <Pile zone="exile" label={tw('bar.exile')} count={me.zones.exile.length} width={pileW} onPress={() => onZone('exile')} emptyIcon="slash">
      {ex ? <BoardCard def={shownDef(state, state.cards[ex])} card={state.cards[ex]} width={pileW} /> : null}
    </Pile>
  );
  return (
    <View style={vertical ? styles.pilesColumn : styles.pilesRow}>
      <View style={vertical ? styles.pilesColumn : styles.barPiles}>
        {fromBottom && vertical ? <>{exile}{graveyard}{library}</> : <>{library}{graveyard}{exile}</>}
      </View>
      <Pressable onPress={onMore} accessibilityRole="button" accessibilityLabel={tw('bar.more')} style={({ pressed }) => [styles.moreBtn, pressed && styles.pressed]}>
        <Feather name="more-horizontal" size={20} color={T.text} />
      </Pressable>
      {extra}
    </View>
  );
}

/**
 * The turn's two buttons, by the thumb (bottom right in both orientations). With the rules engine on
 * they are the engine's (TurnButtons); with it off, or while it is stuck, Draw and Next turn by hand.
 */
function TurnArea({ tight, state, locked, alone, rules, onNextTurn, onDraw, small = true, quiet, compact, stacked, setting = true, settingIcon, passTurn }: { /** The narrowest phones with a hand card lifted and the engine off: beside its three buttons there is no room for the full width. */ tight?: boolean; /** A hand card is lifted and its Cast is the gold one: the big button is not. */ quiet?: boolean; /** Room for its icon only (a narrow phone in a combat). */ settingIcon?: boolean; /** Everybody plays on this phone (against the computer): the turn can be passed for the other seat. */ alone?: boolean; passTurn?: PassTurn; /** The pass setting has room. */ setting?: boolean;  /** The landscape column: the big button across, the small ones above it. */ stacked?: boolean; state: TableState; locked: boolean; rules: RulesControls | null; onNextTurn: () => void; onDraw: () => void; /** The small button too (it gives way to a lifted card's buttons in portrait). */ small?: boolean; /** A narrow portrait bar. */ compact?: boolean }) {
  const styles = useThemedStyles(createStyles);
  const me = state.players[SEAT];
  if (rules && !rules.stuck) return <TurnButtons passTurn={passTurn} setting={setting} settingIcon={settingIcon} state={state} rules={rules} small={small} quiet={quiet} compact={compact} stacked={stacked} />;
  return (
    <View style={[styles.turnByHand, stacked && styles.turnByHandStacked]}>
      {small ? <TurnButton label={tw('bar.draw')} disabled={locked || me.zones.library.length === 0} onPress={onDraw} /> : null}
      <TurnButton big gives={!stacked} tight={tight} compact={tight} primary={!quiet} label={tw('bar.nextTurn')} a11y={`${tw('bar.nextTurn')}: ${tw('bar.nextTurnHint')}`} disabled={locked || (!alone && state.players.length > 1 && state.phase === 'playing' && state.activeSeat !== SEAT && !state.players[state.activeSeat]?.lost)} onPress={onNextTurn} />
    </View>
  );
}

/**
 * Portrait: your zones as one button in the bar. A tap pops Library, Graveyard and Exile out above it
 * in a line, each with its top card and count (tap one to look into it); they also pop out on their
 * own while you drag a card, as drop targets.
 */
export function ZonePop({ state, onLibrary, onZone, compact, gyCastable = 0 }: { state: TableState; onLibrary: () => void; onZone: (zone: ZoneId) => void; /** Narrow bar: the card and its count only (the words are in the accessibility label and the piles). */ compact?: boolean; /** Graveyard cards you may cast or play from there. */ gyCastable?: number }) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  const { draggingId, aimingLine } = useDrag() as ReturnType<typeof useDrag> & { draggingId?: { value: string }; aimingLine?: { value: boolean } };
  const [open, setOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  useAnimatedReaction(
    // (A line drawn from a card in combat is not a card to drop on a pile: they stay shut.)
    () => (draggingId ? draggingId.value !== '' && !aimingLine?.value : false),
    (now, before) => {
      if (now !== before) runOnJS(setDragging)(now);
    },
  );
  const me = state.players[SEAT];
  const pileW = 46;
  const top = (zone: ZoneId) => {
    const list = me.zones[zone];
    const id = list.length ? list[list.length - 1] : null;
    return id ? <BoardCard def={shownDef(state, state.cards[id])} card={state.cards[id]} width={pileW} /> : null;
  };
  const libTop = shownTop(state, SEAT);
  const shown = open || dragging;
  const outside = useOutside('zones', open, () => setOpen(false));
  const pick = (f: () => void) => () => { setOpen(false); f(); };
  return (
    <View {...outside}>
      {shown ? (
        <View style={styles.zonePop} testID="zone-pop">
          <Pile zone="exile" label={tw('bar.exile')} count={me.zones.exile.length} width={pileW} onPress={pick(() => onZone('exile'))} emptyIcon="slash">{top('exile')}</Pile>
          <Pile zone="graveyard" label={tw('bar.graveyard')} count={me.zones.graveyard.length} width={pileW} onPress={pick(() => onZone('graveyard'))} emptyIcon="trash-2" castable={gyCastable}>{top('graveyard')}</Pile>
          <Pile zone="library" label={tw('bar.library')} count={me.zones.library.length} width={pileW} onPress={pick(onLibrary)}>
            {libTop ? <LibraryTopCard state={state} top={libTop} width={pileW} /> : me.zones.library.length ? <CardBack width={pileW} /> : null}
          </Pile>
        </View>
      ) : null}
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: shown }}
        accessibilityLabel={`${tw('bar.zonesLabel', { library: me.zones.library.length, graveyard: me.zones.graveyard.length, exile: me.zones.exile.length })}${libTop ? `. ${tw('st2.topIs', { name: viewerName(state, libTop.iid) })}` : ''}`}
        style={({ pressed }) => [styles.zoneBtn, shown && styles.zoneBtnOpen, pressed && styles.pressed]} testID="zones-button">
        <View style={styles.zoneBtnCard}>
          {/* (401.5: a revealed top card is in plain view, not only once the zones are open.) */}
          {libTop ? <LibraryTopCard state={state} top={libTop} width={26} /> : <CardBack width={26} />}
          <View style={styles.pileCount}><Text style={styles.pileCountText}>{me.zones.library.length}</Text></View>
        </View>
        {compact ? null : <View style={styles.zoneBtnText}>
          <Text style={styles.zoneBtnLabel}>{tw('bar.zones')}</Text>
          <Text style={styles.zoneBtnCounts} numberOfLines={1}>
            <Feather name="trash-2" size={10} color={T.muted} />{` ${me.zones.graveyard.length}`}{gyCastable ? <Text style={{ color: T.accent }}>{` ⚡${gyCastable}`}</Text> : null}{'  '}<Feather name="slash" size={10} color={T.muted} />{` ${me.zones.exile.length}`}
          </Text>
        </View>}
      </Pressable>
    </View>
  );
}

/** The game's menu (More): tokens, dice, log, untap all, leave. */
function GameMore({ onPress }: { onPress: () => void }) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={tw('bar.more')} style={({ pressed }) => [styles.moreBtn, pressed && styles.pressed]}>
      <Feather name="more-horizontal" size={20} color={T.text} />
    </Pressable>
  );
}

/** The lifted hand card's buttons, in the bar: Cast (or Play land; Play with the engine off), More, and Discard with the engine off. */
export function HandCardButtons({ note, main, onDiscard, onMore, onWhy, stacked, small, icons }: { /** A phone with the engine off: three buttons, so More and Discard are icons. */ icons?: boolean; /** The narrowest phones: More keeps its icon, there is no room for the word. */ small?: boolean; /** In place of its main button: "on the stack". */ note?: string; /** Its grey button was tapped: why it can't be done now. */ onWhy?: (text: string) => void; /** The narrow landscape column. */ stacked?: boolean; main: { label: string; hint?: string; disabled?: string; onPress: () => void } | null; /** None for a card from elsewhere (not yours to discard). */ onDiscard?: () => void; onMore: () => void }) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  const off = !!main?.disabled;
  // The narrowest phones with the engine off: three buttons and Next turn beside them, or Next turn ran off the screen.
  const tight = small && icons && !stacked;
  const words = main ? actionWords(main.label) : '';
  return (
    <View style={[styles.cardBtns, icons && styles.cardBtnsIcons, tight && styles.cardBtnsTight, stacked && styles.cardBtnsStacked]} testID="hand-card-buttons">
      {main ? (
        <Pressable onPress={off ? () => onWhy?.(tw('sa.whyOff', { action: words, why: hintWords(main.disabled) ?? '' })) : main.onPress} accessibilityRole="button" accessibilityLabel={off ? `${words}: ${hintWords(main?.disabled)}` : words} accessibilityState={{ disabled: off }}
          style={({ pressed }) => [styles.cardBtn, styles.cardBtnMain, tight && styles.cardBtnMainTight, stacked && styles.cardBtnMainStacked, pressed && styles.pressed, off && styles.disabled]}>
          <Feather name="play" size={15} color={T.onAccent} />
          <Text style={styles.cardBtnMainText} numberOfLines={2} maxFontSizeMultiplier={1.3} adjustsFontSizeToFit minimumFontScale={0.85}>{words}</Text>
        </Pressable>
      ) : note ? <Text style={styles.cardNote} numberOfLines={2}>{note}</Text> : null}
      <Pressable onPress={onMore} accessibilityRole="button" accessibilityLabel={tw('hand.more')} style={({ pressed }) => [styles.cardBtn, small || icons ? styles.cardBtnIcon : styles.cardBtnWord, stacked && styles.cardBtnIconStacked, pressed && styles.pressed]}>
        {small || icons ? <Feather name="more-vertical" size={18} color={T.text} /> : <Text style={styles.cardBtnWordText} numberOfLines={1} maxFontSizeMultiplier={1.3} adjustsFontSizeToFit minimumFontScale={0.75}>{tw('card.more')}</Text>}
      </Pressable>
      {onDiscard ? (
        <Pressable onPress={onDiscard} accessibilityRole="button" accessibilityLabel={tw('hand.discard')} style={({ pressed }) => [styles.cardBtn, icons ? styles.cardBtnIcon : styles.cardBtnWord, stacked && styles.cardBtnIconStacked, pressed && styles.pressed]}>
          {icons ? <Feather name="trash-2" size={18} color={T.text} /> : <Text style={styles.cardBtnWordText} numberOfLines={1} maxFontSizeMultiplier={1.3} adjustsFontSizeToFit minimumFontScale={0.75}>{tw('hand.discard')}</Text>}
        </Pressable>
      ) : null}
    </View>
  );
}

function Pile({
  zone,
  label,
  count,
  width,
  onPress,
  emptyIcon,
  castable = 0,
  children,
}: {
  zone: DropZone;
  label: string;
  count: number;
  width: number;
  onPress: () => void;
  emptyIcon?: keyof typeof Feather.glyphMap;
  /** Cards in it you may cast or play from there (flashback, escape, …): a small gold count. */
  castable?: number;
  children: ReactNode;
}) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  const z = useZoneRef(zone);
  return (
    <Pressable ref={z.ref} onLayout={z.onLayout} onPress={onPress} style={[styles.pile, { width: Math.max(46, width + 8) }]} accessibilityRole="button" accessibilityLabel={`${label}, ${tw(count === 1 ? 'bar.card1' : 'bar.cards', { n: count })}${castable ? `. ${tw('mayPlay.graveyardCastable', { n: castable })}` : ''}`}>
      <View style={[styles.pileSlot, { width, height: width * CARD_RATIO }]}>
        {children ?? (emptyIcon ? <Feather name={emptyIcon} size={Math.round(width * 0.38)} color={T.muted} /> : null)}
        {count > 0 ? (
          <View style={styles.pileCount}>
            <Text style={styles.pileCountText}>{count}</Text>
          </View>
        ) : null}
        {castable > 0 ? (
          <View style={styles.pileCastable} testID={`${zone}-castable`} pointerEvents="none">
            <Feather name="zap" size={9} color={T.accent} />
            <Text style={styles.pileCastableText}>{castable}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.pileLabel} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

/**
 * Your commander, beside your hand like a card you can cast: its top peeks out as the hand's cards do.
 * Still the command zone's drop target; the tax so far is its badge.
 */
function CommandSlot({ state, width, show, onOpen }: { state: TableState; width: number; show: number; onOpen: (iid: string) => void }) {
  const styles = useThemedStyles(createStyles);
  const z = useZoneRef('command');
  // Emblems live in the command zone too (114) but aren't commanders or cards: they show as badges, never in this pile.
  const ids = state.players[SEAT].zones.command.filter((id) => !isEmblem(state, id));
  const w = ids.length > 1 ? width * 0.8 : width;
  const tax = ids.length ? commanderTax(state, SEAT, state.cards[ids[0]].defId) : 0;
  return (
    <View ref={z.ref} onLayout={z.onLayout} style={styles.commandSlot} accessibilityLabel={tw('bar.commander')}>
      <Text style={styles.commandLabel} numberOfLines={1}>{tw('bar.commander')}</Text>
      <View style={[styles.commandCards, { minWidth: width, height: show }]}>
        {ids.map((id) => (
          <DraggableCard key={id} iid={id} width={Math.max(w * 1.6, 64)} onTap={onOpen} onLongPress={onOpen}>
            <BoardCard def={shownDef(state, state.cards[id])} card={state.cards[id]} width={w} />
          </DraggableCard>
        ))}
        {tax > 0 ? (
          <View style={styles.taxBadge}>
            <Text style={styles.pileCountText}>+{tax}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

// ─── Mulligan ─────────────────────────────────────────────────────────────────

function MulliganBar({
  mulligans,
  handSize,
  kept,
  toBottom,
  picked,
  waitingFor,
  onMulligan,
  onKeep,
  onConfirmBottom,
}: {
  mulligans: number;
  /** Cards in the hand now, before any goes to the bottom. */
  handSize: number;
  kept: boolean;
  toBottom: number;
  picked: number;
  /** Other players still deciding (table games): the game starts once everyone has kept. */
  waitingFor: string[];
  onMulligan: () => void;
  onKeep: () => void;
  onConfirmBottom: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  if (kept && toBottom === 0) {
    return (
      <View style={styles.mulligan}>
        <Text style={styles.mulliganText}>
          {waitingFor.length > 0
            ? tw('mull.waiting', { names: waitingFor.join(', ') })
            : tw('mull.starting')}
        </Text>
      </View>
    );
  }
  if (kept) {
    return (
      <View style={styles.mulligan}>
        <Text style={styles.mulliganText}>
          {tw(toBottom === 1 ? 'mull.pickOne' : 'mull.pickBottom', { n: toBottom, k: picked })}
        </Text>
        <Pressable onPress={onConfirmBottom} disabled={picked !== toBottom} style={[styles.mulliganBtn, styles.mulliganPrimary, picked !== toBottom && styles.disabled]} accessibilityRole="button">
          <Text style={styles.mulliganPrimaryText}>{tw('common.confirm')}</Text>
        </Pressable>
      </View>
    );
  }
  const note = mulligans === 0 ? tw('mull.first') : mulligans === 1 ? tw('mull.free', { h: handSize }) : tw('mull.again', { n: mulligans, k: mulligans - 1, h: Math.max(0, handSize - (mulligans - 1)) });
  return (
    <View style={styles.mulligan}>
      <Text style={styles.mulliganText}>{note}</Text>
      <Pressable onPress={onMulligan} style={styles.mulliganBtn} accessibilityRole="button">
        <Text style={styles.mulliganBtnText}>{tw('players.mulligan')}</Text>
      </Pressable>
      <Pressable onPress={onKeep} style={[styles.mulliganBtn, styles.mulliganPrimary]} accessibilityRole="button">
        <Text style={styles.mulliganPrimaryText}>{tw('mull.keep')}</Text>
      </Pressable>
    </View>
  );
}

// ─── Hand ─────────────────────────────────────────────────────────────────────

/** How much of a card's height shows in the closed hand, as a share of its width (name, cost and most of the art). */
const HAND_PEEK = 0.9;
/** Landscape: less of each card (its name and the top of its art), so the table keeps the height. */
const HAND_PEEK_LOW = 0.72;
/** Room above the middle card for the turned cards' raised corners. */
const ARC_TOP = 4;

function Hand({
  state,
  picks,
  draggable,
  onTap,
  onExpand,
  onCollapse,
  open,
  hint,
  onCommander,
  width,
  cardW: given,
  bottomInset = 0,
  barred,
  lift,
  told,
}: {
  lift: Lift;
  /** The live show is on: a card it carries here is not in the hand until it arrives. */
  told: boolean;
  state: TableState;
  picks: string[] | null;
  draggable: boolean;
  onTap: (iid: string) => void;
  onExpand: () => void;
  /** The open hand floats over the table: the strip is one line that closes it. */
  onCollapse: () => void;
  open: boolean;
  /** A word about what a tap does now (lift, pick for the bottom, keep first). */
  hint: string | null;
  onCommander: (iid: string) => void;
  /** The width the hand row has (the middle of the screen in landscape). */
  width: number;
  /** Card width; in landscape it follows the screen's height, so the strip stays low. */
  cardW?: number;
  /** Space kept for the home indicator when nothing sits under the hand (landscape). */
  bottomInset?: number;
  /** Cards a "can't cast" rule stops now: drawn dimmed (castBarred.ts). */
  barred?: Map<string, string>;
}) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  const z = useZoneRef('hand');
  const all = useHandOrder(state, SEAT), coming = useOnTheWay(state, SEAT, told);
  const ids = coming.size ? all.filter((id) => !coming.has(id)) : all;
  const foot = useFoot(lift);
  const casting = castFromHand(state, SEAT);
  const cardW = given ?? Math.min(110, Math.max(width < TINY_BAR_W ? 50 : 58, width * 0.15));
  const show = Math.round(cardW * (given ? HAND_PEEK_LOW : HAND_PEEK));
  // Held like a hand of cards: a small arc beside the commander, rising from behind the bar.
  const arc = handArc(ids.length, cardW, cardW * CARD_RATIO);

  if (open) {
    return (
      <Pressable onPress={onCollapse} accessibilityRole="button" accessibilityLabel={tw('hand.close')} testID="hand-row"
        style={({ pressed }) => [styles.handOpenLine, bottomInset ? { paddingBottom: bottomInset } : null, pressed && styles.pressed]}>
        <Text style={styles.handLabel}>{tw('bar.hand', { n: ids.length })}</Text>
        <Feather name="chevron-down" size={16} color={T.muted} />
        {hint ? <Text style={styles.handHint} numberOfLines={1}>{hint}</Text> : null}
      </Pressable>
    );
  }
  return (
    <Foot style={[styles.handOverlay, bottomInset ? { paddingBottom: bottomInset } : null, foot]} testID="hand-row" pointerEvents="box-none">
      <CommandSlot state={state} width={cardW} show={show} onOpen={onCommander} />
      <View ref={z.ref} onLayout={z.onLayout} style={styles.handCards}>
        <Pressable onPress={onExpand} hitSlop={{ top: 12, bottom: 4, left: 8, right: 24 }} accessibilityRole="button" accessibilityLabel={tw('bar.openHand')} style={styles.handHeader}>
          <Text style={styles.handLabel}>{tw('bar.hand', { n: ids.length })}</Text>
          <Feather name="chevron-up" size={14} color={T.text} />
        </Pressable>
        <View style={{ height: show + ARC_TOP, width: arc.width + 8, overflow: 'hidden' }} testID="hand-arc">
          {ids.map((id, i) => (
            <View key={id} style={[styles.handCard, { left: arc.slots[i].left + 4, top: arc.slots[i].top + ARC_TOP, transform: [{ rotate: `${arc.slots[i].rotate}deg` }] }]}>
              <DraggableCard iid={id} width={cardW} onTap={onTap} onLongPress={onTap} draggable={draggable}>
                <BoardCard def={shownDef(state, state.cards[id])} card={state.cards[id]} width={cardW} peek selected={!!picks?.includes(id)} dimmed={!picks && (casting.has(id) || barred?.has(id))} />
                {casting.has(id) ? <View style={styles.stackTag} pointerEvents="none" testID={`hand-on-stack-${id}`}><Text style={styles.stackTagText} numberOfLines={1}>{tw('sr.onStack')}</Text></View> : null}
              </DraggableCard>
            </View>
          ))}
        </View>
      </View>
    </Foot>
  );
}

const createStyles = tableStyles((T) => ({
  screen: { flex: 1, backgroundColor: T.bg },
  screenWide: { flexDirection: 'row' },
  center: { flex: 1, minWidth: 0 },
  leftRailLow: { justifyContent: 'flex-end' },
  leftRail: { alignItems: 'center', backgroundColor: T.panel, borderRightWidth: 1, borderRightColor: T.line },
  rightCol: { paddingLeft: 6, gap: 6, backgroundColor: T.panel, borderLeftWidth: 1, borderLeftColor: T.line },
  // The turn buttons never stick out of the column over the table (they shrink to fit, see TurnButtons compact).
  // No overflow hidden: it clipped the pass setting's pop-up (the buttons fit the tablet column by width).
  rightTurn: { alignSelf: 'stretch' },
  rightPlayers: { flex: 1, minHeight: 0 },
  rightPlayersBody: { gap: 6 },
  rightCard: { alignItems: 'stretch' },
  zonePop: { position: 'absolute', left: -2, bottom: 54, gap: 6, paddingVertical: 8, paddingHorizontal: 4, borderRadius: 12, backgroundColor: T.panel, borderWidth: 1, borderColor: T.line, zIndex: Z.pop },
  zoneBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingLeft: 6, paddingRight: 8, borderRadius: 10, backgroundColor: T.raised, borderWidth: 1, borderColor: T.line },
  zoneBtnOpen: { borderColor: T.accent },
  zoneBtnCard: { width: 26 },
  zoneBtnText: { gap: 1 },
  zoneBtnLabel: { fontFamily: T.fontMedium, color: T.text, fontSize: 12 },
  zoneBtnCounts: { fontFamily: T.font, color: T.muted, fontSize: 11 },
  // (The words give way before the bar runs over: Spanish on a narrow phone.)
  cardBtns: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, minWidth: 0 },
  // The landscape column: Cast across its width, the two small ones under it.
  cardBtnsIcons: { flexShrink: 0 },
  cardBtnsTight: { flexShrink: 1, gap: 4 },
  cardBtnMainTight: { paddingHorizontal: 6, minWidth: 56, flexShrink: 1 },
  cardBtnsStacked: { flexWrap: 'wrap', justifyContent: 'space-between' },
  cardBtnMainStacked: { flexBasis: '100%', paddingHorizontal: 6 },
  cardBtnIconStacked: { width: undefined, flex: 1 },
  cardBtn: { minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: T.raised, borderWidth: 1, borderColor: T.line },
  cardBtnMain: { flexDirection: 'row', gap: 5, paddingHorizontal: 12, minWidth: 76, backgroundColor: T.accent, borderColor: T.accent },
  cardBtnMainText: { fontFamily: T.fontMedium, color: T.onAccent, fontSize: 14, maxWidth: 110 },
  cardBtnIcon: { width: 44 },
  cardBtnWord: { minWidth: 44, flexShrink: 1, paddingHorizontal: 8 },
  cardBtnWordText: { fontFamily: T.fontMedium, color: T.text, fontSize: 14 },
  cardNote: { fontFamily: T.fontMedium, color: T.text, fontSize: 13, maxWidth: 90, flexShrink: 1 },
  stackTag: { position: 'absolute', left: 2, right: 2, top: 2, paddingHorizontal: 2, paddingVertical: 1, borderRadius: 5, backgroundColor: T.priority },
  stackTagText: { fontFamily: T.fontMedium, color: T.onPriority, fontSize: 9, textAlign: 'center' },
  handOpenLine: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32, paddingHorizontal: 12, backgroundColor: T.panel, borderTopWidth: 1, borderTopColor: T.line },
  handHint: { flex: 1, fontFamily: T.font, color: T.muted, fontSize: 11, textAlign: 'right' },
  pilesRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  pilesColumn: { alignItems: 'center', gap: 4 },
  disabled: { opacity: 0.35 },
  pressed: { opacity: 0.6 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: T.accent,
  },
  bannerText: { fontFamily: T.fontMedium, color: T.onAccent, flex: 1, fontSize: 14 },
  bannerDetail: { fontFamily: T.font, color: T.onAccent, fontSize: 12, marginTop: 2 },
  bannerBtn: { minHeight: 32, justifyContent: 'center' },
  bannerAction: { fontFamily: T.fontMedium, color: T.onAccent, fontSize: 14, textDecorationLine: 'underline' },
  waiting: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, marginHorizontal: 12, marginVertical: 4, paddingHorizontal: 14, borderRadius: 22, backgroundColor: T.priority },
  waitingText: { fontFamily: T.fontMedium, color: T.onPriority, fontSize: 14 },
  waitingAction: { fontFamily: T.fontMedium, color: T.onPriority, fontSize: 14, textDecorationLine: 'underline' },
  tableBox: { flex: 1, overflow: 'hidden' },
  tableWrap: { flex: 1 },
  tableArea: { flex: 1, backgroundColor: T.mat },
  theirs: { flex: 1 },
  recapBtn: { position: 'absolute' as const, left: 8, top: 40, zIndex: Z.feed, minHeight: 32, justifyContent: 'center' as const, paddingHorizontal: 12, borderRadius: 16, backgroundColor: T.raised, borderWidth: 1, borderColor: T.accent },
  recapText: { fontFamily: T.fontMedium, color: T.text, fontSize: 13 },
  // (Under the lane's "Whole table", which stands in that corner then.)
  theirNameLow: { top: 28 },
  theirName: { position: 'absolute', left: 6, top: 6, flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 30, maxWidth: '44%', paddingHorizontal: 6, borderRadius: 8, zIndex: Z.rail },
  theirNameText: { fontFamily: T.fontMedium, color: T.text, fontSize: 13, flexShrink: 1 },
  theirNameActs: { color: T.priority },
  theirsEmpty: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', paddingTop: 24 },
  theirsEmptyText: { fontFamily: T.font, color: T.muted, fontSize: 13 },
  // (No edge: each board fills its part of the split table, and the edge showed as a stray line across it.)
  mat: { position: 'absolute', backgroundColor: T.mat, overflow: 'hidden' },
  matName: { fontFamily: T.fontMedium, position: 'absolute', left: 28, color: T.muted, fontSize: 44 },
  // High on the mat: the open hand floats over its lower half.
  emptyField: { fontFamily: T.font, color: T.muted, textAlign: 'center', marginTop: '14%', fontSize: 56 },
  cameraButtons: { position: 'absolute', right: 8, bottom: 8, gap: 8 },
  cameraButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: T.panel,
    borderWidth: 1,
    borderColor: T.line,
  },
  slot: { position: 'absolute' },
  // (Its number reaches past the card: over the one beside it. A pile of lands keeps its order, turned ones partly behind.)
  counted: { zIndex: 1 },
  attached: { position: 'absolute', left: 0 },
  tapped: { transform: [{ rotate: '90deg' }] },
  phased: { opacity: 0.3 },
  // Standing in the combat lane: its place in the row is kept, empty.
  away: { opacity: 0 },
  fightEdge: { position: 'absolute' as const, left: 0, top: 0, width: CARD_W, height: CARD_H, borderRadius: 5, borderColor: T.accent },
  emptySeat: { width: CARD_W, height: CARD_H, borderWidth: 1.5, borderStyle: 'dashed' as const, borderColor: T.line, borderRadius: 5, opacity: 0.55 },
  offerListText: { fontFamily: T.fontMedium, color: T.accent, fontSize: 14 },
  offerList: { position: 'absolute' as const, top: 8, left: 8, minHeight: 44, justifyContent: 'center' as const, paddingHorizontal: 14, borderRadius: 8, backgroundColor: T.panel, borderWidth: 1, borderColor: T.accent },
  peekTag: { position: 'absolute', left: 4, right: 4, bottom: 6, paddingHorizontal: 4, paddingVertical: 2, borderRadius: 6, backgroundColor: T.panel, borderWidth: 1, borderColor: T.accentDim },
  peekTagText: { fontFamily: T.fontMedium, fontSize: 10, color: T.accent },
  countBadge: { position: 'absolute' as const, top: -6, minWidth: 26, paddingHorizontal: 5, height: 22, borderRadius: 11, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: T.accent, borderWidth: 1, borderColor: T.bg },
  /** On a turned card: its left-hand corner is the top right on the screen, and the number reads upright. */
  countBadgeUpright: { right: -6 },
  countBadgeTurned: { left: -6, transform: [{ rotate: '-90deg' as const }] },
  countBadgeText: { color: T.onAccent, fontSize: 13, fontWeight: '800' as const },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingTop: 6,
    backgroundColor: T.panel,
    borderTopWidth: 1,
    borderTopColor: T.line,
  },
  barPiles: { flexDirection: 'row', gap: 2 },
  barSpacer: { flex: 1, minWidth: 0 },
  moreBtn: { width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: T.raised, borderWidth: 1, borderColor: T.line },
  turnByHand: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  turnByHandStacked: { flexDirection: 'column', alignItems: 'stretch' },
  pile: { alignItems: 'center', gap: 2, minWidth: 44 },
  pileCount: {
    position: 'absolute',
    top: -6,
    right: -8,
    minWidth: 20,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: T.raised,
    borderWidth: 1,
    borderColor: T.line,
  },
  pileCountText: { fontFamily: T.fontMedium, color: T.text, fontSize: 10 },
  pileCastable: { position: 'absolute', bottom: -6, left: -8, minWidth: 20, height: 18, paddingHorizontal: 3, borderRadius: 9, flexDirection: 'row', gap: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: T.raised, borderWidth: 1, borderColor: T.accent },
  pileCastableText: { fontFamily: T.fontMedium, color: T.accent, fontSize: 10 },
  pileSlot: {
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: T.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pileLabel: { fontFamily: T.fontMedium, color: T.muted, fontSize: 9, alignSelf: 'stretch', textAlign: 'center' },
  commandSlot: { gap: 2 },
  commandLabel: { fontFamily: T.fontMedium, color: T.accent, fontSize: 11, height: 16 },
  commandCards: { flexDirection: 'row', gap: 4, overflow: 'hidden', borderTopLeftRadius: 6, borderTopRightRadius: 6, borderWidth: 1, borderBottomWidth: 0, borderStyle: 'dashed', borderColor: T.accent },
  taxBadge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 20,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: T.raised,
    borderWidth: 1,
    borderColor: T.line,
  },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  stepBtn: {
    width: 56,
    height: 52,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: T.raised,
  },
  stepBtnText: { fontFamily: T.fontMedium, color: T.text, fontSize: 18 },
  stepMid: { flex: 1, alignItems: 'center' },
  stepValue: { fontFamily: T.fontNumber, color: T.text, fontSize: 30 },
  stepValueBig: { fontSize: 44 },
  stepLabel: { fontFamily: T.font, color: T.muted, fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 },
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
  mulliganText: { fontFamily: T.font, color: T.text, flex: 1, fontSize: 13 },
  mulliganBtn: { paddingHorizontal: 14, minHeight: 38, borderRadius: 8, justifyContent: 'center', backgroundColor: T.raised },
  mulliganBtnText: { fontFamily: T.fontMedium, color: T.text },
  mulliganPrimary: { backgroundColor: T.accent },
  mulliganPrimaryText: { fontFamily: T.fontMedium, color: T.onAccent },
  handCards: { minWidth: 0, gap: 2 },
  // Over the table's bottom-left corner, no background: the board shows around it.
  handOverlay: { position: 'absolute', left: 0, bottom: 0, flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 8, zIndex: Z.handStrip },
  handHeader: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', height: 20, paddingHorizontal: 8, borderRadius: 10, backgroundColor: T.panel, borderWidth: 1, borderColor: T.line },
  handLabel: { fontFamily: T.fontMedium, color: T.muted, fontSize: 11 },
  handCard: { position: 'absolute', top: 0 },
}));
