/**
 * Combat on the table (the approved board, docs/design/combat/play.html: "the line opens, face to face"). The gold line
 * parts: its lower edge stays where it is, so your half does not move; the upper one rises and the far half becomes your
 * opponents side by side, each with their creatures as small pictures and under them their part of the lane. Yours stand
 * nearest you, theirs beyond. On its edge the step it is, and who the table waits for.
 *
 * What stands on it is stageModel.ts, where is stageLayout.ts (the board's own numbers), how it moves stageMotion.tsx,
 * how fast combatTimes.ts. It lies over the boards: they stay mounted and measured as they were, so opening and closing
 * draws no card of theirs or yours again. Each card here hears of itself only (memo), and its picture is the small one.
 */
import { Fragment, memo, type MutableRefObject, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Feather, Ionicons } from '@expo/vector-icons';
import { PixelRatio, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect as Box2, Stop } from 'react-native-svg';

import type { CardDef, CardInstance, TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { CardBack, CARD_RATIO, drawnAlike, faceOf } from './BoardCard';
import type { Box } from './cameraMath';
import { isManaGlyph, type KeywordIcon, MANA_FONT } from './cardIcons';
import { CardPicture } from './CardPicture';
import { cardName } from './combatMarks';
import { COMBAT_TIMES, type Motion, TRAVEL_MAX } from './combatTimes';
import type { DividePart } from './damageAsk';
import { DraggableCard } from './DragLayer';
import { allWidth, NAME_SCALE, nameFit } from './laneNames';
import { type HeldModel, heldModel, type HeldPlace, placeIn, useStaying, useStillTold, useSum } from './laneHold';
import { laneView, type LaneView, seatOfCard } from './laneSpots';
import { ptBox, ptSaid, ptText, type PtView } from './pt';
import { tableStyles, useTableColors } from './Sheet';
import { Z } from './layers';
import { blowLead, useBlowLife, useBlowOn, useBlowPhase } from './blowClock';
import { AimEdge, PartLight } from './stageAims';
import { framesOf, laneArrows } from './stageArrows';
import { BlowArrows, PlanText, PlanView, usePlanOut } from './stageBlow';
import { finishMotions, type Motions, setHoming } from './stageClock';
import { StageFrames } from './stageFrames';
import { fightAt, partAt, PAST_W, pillRoom, stageLayout, type StageLayout, WIDE } from './stageLayout';
import { foldOf, type StageCardInfo, type StageModel, wideOf } from './stageModel';
import { Go, type Pose, StageMotions, Turn } from './stageMotion';
import { tw } from './words';

export interface StageHit { /** Whom a drop here attacks (an engine target's key). */ target: string | null; /** The attacker a line let go here is drawn to. */ attacker: string | null; /** In the far half or the lane. */ inside: boolean }
export interface StageHandle {
  hit: (x: number, y: number) => StageHit;
  finish: () => void;
  /** Where its cards stand (laneSpots.ts): as it was drawn for this table, or, of one it did not draw, as it is on screen. Null: closed or folded. */
  view: (state: TableState) => LaneView | null;
  /** At whom, or in front of whom, this card of yours stands. */
  placeOf: (key: string) => string | null;
  /** A card was let go there: it goes on from there to its new place, in the lane or at home. */
  land: (iid: string, box: Box) => void;
}
/** A card of the lane under a finger has an id of its own: the same creature may also lie in its row (a pile). */
export const LANE_ID = 'lane:';

export interface StageProps {
  state: TableState;
  model: StageModel | null;
  width: number;
  height: number;
  /** Where the gold line lies: the lane's near edge. */
  line: number;
  /** The table's height is known; false: `height` is a guess, and what the real one moves is simply there. */
  measured?: boolean;
  ptFor?: (iid: string) => PtView | null;
  kwFor?: (iid: string) => KeywordIcon[];
  /** Where a card lies on its own board now, in points of the table. */
  homeOf: (iid: string) => Box | null;
  handle?: MutableRefObject<StageHandle | null>;
  /** The live show is on, and points at these: they are never out of sight. */
  shows?: ReadonlySet<string> | null;
  /** The pile whose count is set now. */
  selected?: string | null;
  /** The answer to a gesture at the wrong step, in the middle of the lane for a moment. */
  note?: { why: string; next?: string } | null;
  /** A refusal, said for a moment under this player or attacker. */
  refused?: { at: string; text: string } | null;
  onTarget?: (key: string) => void;
  /** Something is lifted, waiting to be sent: a tap on a player sends it. Nothing is: it makes their part wide. */
  lifting?: () => boolean;
  onAll?: (key: string) => void;
  onCard: (iid: string) => void;
  onRead?: (iid: string) => void;
  /** The boards as usual, until it is tapped again or something is dragged. */
  /** `seat`: with this player's board the large one. */
  onWhole?: (seat?: number) => void;
  whole?: boolean;
  /** It comes back because a card was lifted: faster. */
  quick?: boolean;
  dividing?: ReadonlyMap<string, { parts: DividePart[]; amounts: number[] }> | null;
  onPart?: (attacker: string, part: number) => void;
  /** Attackers that still need another blocker, with how many. */
  needs?: ReadonlyMap<string, number>;
}

interface Going { key: string; role: StageCardInfo['role']; iids: string[]; mine: boolean; spot: { x: number; y: number; w: number }; home: Box | null; /** It is on the table no more (a token): as it was. */ was?: CardInstance; def?: CardDef }
interface Kept { state: TableState; model: StageModel | null; layout: StageLayout | null; going: Going[]; /** The lane as it was, until it has closed. */ frame: StageLayout | null; ms: Motion; n: number; /** Where a finger let a card go, last. */ land: Landing | null; from: ReadonlyMap<string, { box: Box; n: number }> }
interface Landing { iid: string; box: Box }

/** The cards that stood there and don't any more, with where each goes. */
function leaving(model: StageModel, layout: StageLayout, next: StageModel | null, was: TableState, state: TableState, homeOf: StageProps['homeOf']): Going[] {
  const here = new Set([...(next?.cards.values() ?? [])].flatMap((c) => c.iids));
  const left: Going[] = [];
  for (const [key, c] of model.cards) {
    const spot = layout.spots.get(key), iids = c.iids.filter((x) => !here.has(x));
    if (!spot || next?.cards.has(key) || !iids.length) continue;
    left.push({ key, role: c.role, iids, mine: c.mine, spot, home: state.players.some((q) => q.zones.battlefield.includes(iids[0])) ? homeOf(iids[0]) : null, ...(!state.cards[key] && was.cards[key] ? { was: was.cards[key], def: shownDef(was, was.cards[key]) } : {}) });
  }
  return left;
}

/** A total and its words; the number alone where it stands in a line of its own. It alone is drawn again when a death is seen. */
function Sum({ state, held, of, now, words, red, out }: { state: TableState; held: readonly HeldPlace[]; of: string; now: number; words?: string; red?: boolean; out?: ReturnType<typeof usePlanOut> }) {
  const styles = useThemedStyles(createStyles), n = useSum(state, held, of, now);
  if (words === undefined) return <>{n || ''}</>;
  if (!n) return null;
  const say = <PlanText style={[styles.at, out]} numberOfLines={1}>{words}</PlanText>;
  return <>{red ? say : null}<PlanText style={[styles.sum, red && styles.red, out]}>{n}</PlanText>{red ? null : say}</>;
}

export const CombatStage = memo(function CombatStage(p: StageProps) {
  const { state, width, height, line, measured = true } = p;
  // The damage moment: the fight as it stood, on the table as it was drawn (blowClock.ts). The table that comes after ends it.
  // (What each arrow does as it lands is told to the card and the name it hit: the lane is not drawn for it.)
  const told = useBlowPhase(), blow = told?.blow.before === state ? told : null;
  /** What was drawn for this table and the one before, newest first. */
  const views = useRef<{ state: TableState; model: StageModel | null; raw: StageModel | null; layout: StageLayout | null; opened: StageLayout | null }[]>([]);
  const lastRaw = views.current[0]?.state === state ? null : views.current[0]?.raw ?? null;
  // One that died here keeps its place, empty, until the live show has told it (laneHold.ts).
  const [holding, setHeld] = useState<readonly HeldPlace[]>([]);
  let held = useStillTold(state, holding);
  if (lastRaw && p.model && p.shows) {
    const lie = (x: string) => state.players.some((q) => q.zones.battlefield.includes(x)), here = new Set([...p.model.cards.values()].flatMap((c) => c.iids));
    const left = [...lastRaw.cards.values()].filter((c) => !c.iids.some((x) => here.has(x) || lie(x)));
    const sums = left.length ? new Map(lastRaw.totals.flatMap((t) => (t.total ? [[t.key, t.total] as const] : []))) : undefined;
    if (left.length) held = [...held, ...left.map((c) => ({ key: c.key, iids: c.iids, sums, mates: [...lastRaw.cards.values()].filter((b) => b.role === 'blocker' && b.of === c.key && b.iids.every(lie)) }))].flatMap((h) => { const at = placeIn(lastRaw.input, h.key); return at ? [{ key: h.key, iids: h.iids, at, sums: h.sums, mates: h.mates }] : []; });
  }
  if (held.length && (!p.model || !p.shows)) held = [];
  if (held !== holding && (held.length || holding.length)) setHeld(held);
  // Those that blocked an attacker that died stand there until its death is seen: they leave in the drawing its number goes in.
  const staying = useStaying(state, held);
  /** The lane as it is to be laid out: with those places. */
  const raw = useMemo<HeldModel | null>(() => (p.model && held.length ? heldModel(p.model, held, staying, (x) => state.players.some((q) => q.zones.battlefield.includes(x))) : p.model), [p.model, held, staying]); // eslint-disable-line react-hooks/exhaustive-deps
  const stays = raw?.stays;
  const folded = useMemo(() => (p.whole && raw ? foldOf(raw) : null), [p.whole, raw]);
  // One opponent's part at the full width: this phone's own look at the lane, for this combat only. (Kept here: a tap
  // on a name draws the lane again, not the table.) Nothing happens out of sight: blocks arriving and the damage, dealt or
  // divided at somebody else, bring everybody back. (In this very drawing: one motion with the row the blocks need.)
  const [chosen, setLook] = useState<number | null>(null), blocksIn = !!p.model?.blocked, [blocksWere, setBlocksWere] = useState(blocksIn);
  // (Nor what the live show is about: a card it points at in another part, or one that left the table from there.)
  const other = (at: StageModel | null, iid: string) => { const seat = at && seatOfCard(at, iid); return seat !== null && seat !== chosen; };
  const pointed = chosen !== null && !!p.shows && ([...p.shows].some((x) => other(p.model, x)) || (!!lastRaw && [...lastRaw.cards.values()].some((c) => c.iids.some((x) => other(lastRaw, x) && !state.players.some((q) => q.zones.battlefield.includes(x))))));
  const over = chosen !== null && (!!blow || pointed || (blocksIn && !blocksWere) || !p.model || p.model.kind !== 'attack' || !p.model.input.parts.some((q) => q.seat === chosen));
  const look = over ? null : chosen;
  if (over) setLook(null);
  if (blocksIn !== blocksWere) setBlocksWere(blocksIn);
  const elsewhere = look !== null && !!p.dividing && !!p.model?.input.parts.some((q) => q.seat !== look && q.groups.some((g) => g.fights.some((f) => p.model!.fights.get(f.key)?.attacker.iids.some((x) => p.dividing!.has(x)))));
  const widened = useMemo(() => (raw ? wideOf(raw, elsewhere ? null : look) : null), [raw, look, elsewhere]);
  const model = blow?.model ?? folded ?? widened;
  const wide = model?.input.wide;
  /** Where the pictures stand when it is not folded, and everybody's cards when no part is wide. */
  const opened = useMemo(() => ((folded || wide !== undefined) && raw ? stageLayout({ ...raw.input, width, height, line }) : null), [folded, wide === undefined, raw, width, height, line]); // eslint-disable-line react-hooks/exhaustive-deps
  const styles = useThemedStyles(createStyles);
  const T = useTableColors();
  const reduce = useReduceMotion();
  const motions = useRef<Motions>({ ends: new Set(), still: false, now: COMBAT_TIMES.open }).current;
  const large = Math.min(PixelRatio.getFontScale(), NAME_SCALE), allW = allWidth(tw('stage.everybody'), width >= WIDE, large);
  const layout = useMemo(() => (model ? stageLayout({ ...model.input, width, height, line, all: allW }) : null), [model, width, height, line, allW]);

  // What was drawn last tells how fast the next change goes, and who leaves: yours walk home, theirs go back to their
  // boards as those come up, the dead stay where they fell and fade. (Worked out before the change is drawn, so a card
  // that leaves is never missing for a frame.)
  const [kept, setKept] = useState<Kept>(() => ({ state, model, layout, going: [], frame: layout, ms: COMBAT_TIMES.open, n: 0, land: null, from: new Map() }));
  const [land, setLand] = useState<Landing | null>(null);
  /** The first drawing is on screen, at the table's real height: from then on things travel. */
  const mounted = useRef(false);
  const split = useRef({ times: 0, of: new Map<string, { cards: number; n: number }>() });
  let now = kept;
  if (kept.model !== model || kept.layout !== layout || kept.land !== land) {
    const before = kept.model && kept.layout ? kept : null;
    const going = before ? leaving(before.model!, before.layout!, model, before.state, state, p.homeOf) : [];
    const ms = !layout ? COMBAT_TIMES.close : !before ? (blow?.blow.wait ? COMBAT_TIMES.fold : COMBAT_TIMES.open) : before.layout!.geo.fold !== layout.geo.fold ? (p.quick && before.layout!.geo.fold ? COMBAT_TIMES.unfoldLift : COMBAT_TIMES.fold) : before.layout!.geo.lane !== layout.geo.lane ? COMBAT_TIMES.grow : COMBAT_TIMES.settle;
    // (Cards still walking home go on, unless they were called back.)
    const back = new Set([...(model?.cards.values() ?? [])].flatMap((c) => c.iids));
    // The one just let go starts again from under the finger, wherever it goes now.
    const from = new Map(layout ? kept.from : []);
    if (land && land !== kept.land && before && model) {
      const from0 = (key: string) => from.set(key, { box: land.box, n: (from.get(key)?.n ?? 0) + 1 });
      const stands = [...model.cards.values()].find((c) => c.role !== 'picture' && c.iids.includes(land.iid));
      const left = going.find((g) => g.iids.includes(land.iid));
      if (stands) from0(stands.key);
      else if (left) { left.spot = { x: land.box.x, y: land.box.y, w: land.box.width }; from0(left.key); }
      else { going.push({ key: land.iid, role: 'attacker', iids: [land.iid], mine: true, spot: { x: land.box.x, y: land.box.y, w: land.box.width }, home: p.homeOf(land.iid) }); from0(land.iid); }
    }
    // (A pile of blockers that now stand one by one, to divide damage among them: each comes from where the pile stood, not from its board.)
    if (before && model && layout) for (const c of model.cards.values()) {
      if (c.role !== 'blocker' || from.has(c.key) || before.model!.cards.has(c.key)) continue;
      const pile = [...before.model!.cards.values()].find((x) => x.role === 'blocker' && x.of === c.of && x.iids.length > 1 && x.iids.includes(c.iids[0])), at = pile && before.layout!.spots.get(pile.key);
      if (at) from.set(c.key, { box: { x: at.x, y: at.y, width: at.w, height: at.w * CARD_RATIO }, n: 0 });
    }
    const fresh = new Set(going.map((g) => g.key));
    now = { state, model, layout, land, from, frame: layout ?? kept.frame, ms, n: kept.n + 1, going: [...(layout ? kept.going.filter((g) => !fresh.has(g.key) && !g.iids.some((x) => back.has(x))) : []), ...going] };
    setKept(now);
  }
  motions.still = reduce || !mounted.current;
  motions.now = now.ms;
  const { going } = now;
  useLayoutEffect(() => { if (measured) mounted.current = true; }, [measured]);
  // (Yours that stay a moment longer are not at home yet either.)
  const away = folded || !stays ? '' : stays.flatMap((x) => x.blockers).flatMap((k) => { const c = raw!.cards.get(k)!; return c.mine ? c.iids : []; }).join(' ');
  const homing = useRef<string[]>([]);
  homing.current = away ? away.split(' ') : [];
  useLayoutEffect(() => { setHoming(new Set([...homing.current, ...going.filter((g) => g.mine && g.home).flatMap((g) => g.iids)])); }, [going, away]);
  useEffect(() => {
    if (!kept.going.length && (kept.layout || !kept.frame)) return;
    const t = setTimeout(() => {
      // (Its place in the row first, then the one that walked there goes: never a moment with neither.)
      setHoming(new Set(homing.current));
      setKept((k) => ({ ...k, going: [], frame: k.layout }));
    }, motions.still ? COMBAT_TIMES.still : Math.max(kept.ms.cards, kept.layout ? 0 : kept.ms.edge));
    return () => clearTimeout(t);
  }, [kept.n, reduce]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => setHoming(new Set()), []);

  // (And the table before this one: whoever left it is asked for by the table it stood on.)
  if (views.current[0]?.state === state) views.current.shift();
  views.current = [{ state, model, raw, layout, opened }, ...views.current.slice(0, 1)];
  const drawn = useRef({ model, layout, p });
  drawn.current = { model, layout, p };
  const handle = useMemo<StageHandle>(() => ({
    finish: () => finishMotions(motions),
    view: (at) => { const v = views.current.find((x) => x.state === at) ?? views.current[0]; return v ? laneView(v.model, v.layout, v.opened) : null; },
    placeOf: (iid) => {
      const m = drawn.current.model, c = m && [...(m.cards.has(iid) ? [m.cards.get(iid)!] : []), ...m.cards.values()].find((x) => x.role !== 'picture' && x.iids.includes(iid));
      if (!m || !c) return null;
      return c.of ?? m.input.parts.flatMap((q) => q.groups).find((g) => g.fights.some((f) => f.key === c.key))?.key ?? null;
    },
    land: (iid, box) => setLand({ iid, box }),
    hit: (x, y) => {
      const { model: m, layout: l } = drawn.current;
      if (!m || !l || y > l.geo.near - 4) return { target: null, attacker: null, inside: false };
      const card = [...m.cards.values()].filter((c) => { const s = l.spots.get(c.key); return s && !l.more.some((q) => q.ids.includes(c.key)) && x >= s.x - 8 && x <= s.x + s.w + 8 && y >= s.y - 8 && y <= s.y + s.w * CARD_RATIO + 8; }).pop();
      // An attackable planeswalker is a target of its own: its picture, or what is sent at it already.
      const own = card && m.totals.find((t) => t.planeswalker === card.key || m.input.parts.some((q) => q.groups.some((g) => g.key === t.key && t.planeswalker && g.fights.some((f) => f.key === card.key))));
      const seat = m.input.parts[partAt(l.geo.dx, x)]?.seat;
      const target = own?.key ?? m.totals.find((t) => t.part === seat && !t.planeswalker)?.key ?? null;
      return { target, attacker: y > l.geo.far - 20 ? fightAt(new Map([...l.columns].filter(([k]) => m.cards.has(k))), x) : null, inside: true };
    },
  }), [motions]);
  if (p.handle) p.handle.current = handle;
  useEffect(() => () => { if (p.handle?.current === handle) p.handle.current = null; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const open = !!layout;
  /** Where a tap gives a part the whole width: each side, down to just above the step track. */
  const canWiden = !!model && !!layout && !layout.geo.fold && model.kind === 'attack' && model.input.parts.length > 1 && wide === undefined && !blow, sideEnd = (layout?.geo.far ?? 0) - 14;
  const tapRef = useRef({ p, canWiden, model });
  tapRef.current = { p, canWiden, model };
  /** (A picture of theirs is part of their side: with nothing lifted it widens, and opens the card only once it is wide.) */
  const onCard = useCallback((iid: string) => {
    const { p: q, canWiden: can, model: at } = tapRef.current;
    const part = can && !q.lifting?.() ? at!.input.parts.find((x) => x.pictures.includes(iid)) : undefined;
    if (part) setLook(part.seat); else q.onCard(iid);
  }, []);
  const wasLine = useRef(line);
  useEffect(() => { if (!open) wasLine.current = line; }, [open, line]);
  const l = layout ?? now.frame;
  const m = model;
  /** The lane's totals and what gets through: gone as the arrows start, and not said again once it is all dealt. */
  const planned = usePlanOut(blow ? blowLead(blow.blow) - COMBAT_TIMES.planOut : m ? !!m.dealt : null, reduce);
  if (!l) return null;
  const { geo } = l;
  const base = geo.attacker;
  // Its edges leave from where the gold line was, and close onto where the line goes now: another place, when the phone
  // came in the middle of the combat or the table's height changed.
  const shut = open ? wasLine.current : line;
  const partW = (at: StageLayout) => Math.max(60, Math.min(...at.geo.dw.filter((w) => w > 0)) - 8), nameW = partW(l);
  const crowd = [...(m?.cards.values() ?? [])].filter((c) => c.role === 'picture').length > TRAVEL_MAX;
  const poseOf = (b: Box | null): Partial<Pose> => (b ? { x: b.x, y: b.y, scale: b.width / base, opacity: 1 } : { opacity: 0 });
  const label = (key: string, x: number, y: number, node: ReactNode, o: { w?: number; touch?: boolean; z?: number; gone?: boolean } = {}) => (
    <Label key={key} x={x} y={y} w={o.w ?? 170} z={o.z ?? 20} touch={!!o.touch} gone={o.gone}>{node}</Label>
  );
  /** The parts in sight, with where each lies: all of them, or the wide one alone. */
  const shown = (m ?? now.model)?.input.parts.flatMap((q, i) => (geo.dw[i] > 0 ? [{ seat: q.seat, i }] : [])) ?? [], big = geo.f > 1;
  const kwsOf = (id: string) => { const k = p.kwFor?.(id); return k?.length ? k.slice(0, 3) : undefined; };
  const unseen = new Set(l.more.flatMap((x) => x.ids));
  const things: ReactNode[] = [];
  if (m && layout) {
    for (const [key, c] of m.cards) {
      // (Folded, the pictures are at home and out of sight; too many to travel, they only fade where they stood.)
      const home = geo.fold ? (crowd ? null : p.homeOf(c.iids[0])) : null;
      // (Another player's part is wide: theirs, and yours sent there, fade where they stood. None travels: a card on its way to your rows would be one that came home.)
      const waits = wide !== undefined && !layout.spots.has(key);
      const spot = home ? { x: home.x, y: home.y, w: home.width, z: 1 } : (geo.fold || waits ? opened : layout)?.spots.get(key);
      const id = c.iids[0], card = state.cards[id];
      if (!spot || !card) continue;
      const drop = now.from.get(key);
      const from = drop ? poseOf(drop.box) : waits ? { opacity: 0 } : c.role === 'picture' && crowd ? { opacity: 0 } : poseOf(p.homeOf(c.iids[0]));
      if (blow && c.iids.every((x) => blow.blow.beats[blow.blow.beats.length - 1].dead.has(x))) things.push(<Fell key={`dead:${key}`} id={key} iids={c.iids} x={spot.x} y={spot.y} w={spot.w} color={T.text} />);
      things.push(
        <Standing key={`c:${key}:${drop?.n ?? 0}`} iids={c.iids} iid={key} role={c.role} aim={c.mine && c.role !== 'picture'} x={spot.x} y={spot.y} scale={spot.w / base} opacity={geo.fold || waits || unseen.has(key) ? 0 : 1} gone={waits} z={spot.z} base={base} from={from} card={card} def={shownDef(state, card)} pt={p.ptFor?.(id) ?? null}
          kws={kwsOf(id)} count={c.iids.length} tapped={c.role === 'picture' && !!card.tapped} ring={(!!p.selected && c.role !== 'picture' && c.iids.includes(p.selected)) || (c.role === 'picture' && m.picking === 'attack' && m.totals.some((t) => t.planeswalker === key))}
          touch={!geo.fold && !waits && !unseen.has(key)} onTap={onCard} onRead={p.onRead} name={cardName(state, id)} />,
      );
    }
    // ("Whole table": their boards stand there instead.)
    if (!p.whole) for (const d of layout.doors) {
      const q = state.players[d.seat];
      things.push(label(`door:${d.seat}`, d.x, d.y, <Door seat={d.seat} name={q.name} life={q.life} lands={m.lands.get(d.seat) ?? 0} width={nameW + 8} />));
    }
    if (!p.whole) for (const d of layout.names) {
      const q = d.seat === null ? null : state.players[d.seat], sent = q ? m.totals.reduce((n, t) => n + (t.part === d.seat ? t.total ?? 0 : 0), 0) : 0, on = d.seat === wide;
      const fit = nameFit(q ? q.name : tw('stage.everybody'), q?.life ?? 0, sent, d.width, big, large), most = fit.size < 1 ? 1 : NAME_SCALE, less = (n: number) => (fit.size < 1 ? { fontSize: n * fit.size * large } : null);
      things.push(label(`name:${d.seat ?? 'all'}`, d.x, d.y, (
        <Pressable onPress={() => setLook(d.seat)} hitSlop={{ top: 10, bottom: 12 }} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={q ? `${q.name}, ${tw('stage.life', { n: q.life })}${sent ? `, ${tw('stage.sentA11y', { n: sent })}` : ''}` : tw('stage.everybodyA11y')} testID={`lane-name-${d.seat ?? 'all'}`} style={({ pressed }) => [styles.name, big && styles.nameBig, { maxWidth: d.width - 4 }, fit.tight && (big ? styles.nameTightBig : styles.nameTight), on && styles.nameOn, pressed && styles.pressed]}>
          <Text style={[styles.nameWho, big && styles.nameWhoBig, on && styles.nameWhoOn, { minWidth: fit.least }, less(big ? 21 : 12.5)]} numberOfLines={1} maxFontSizeMultiplier={most}>{q ? q.name : tw('stage.everybody')}</Text>
          {q && fit.life ? <Text style={[styles.nameLife, big && styles.nameLifeBig]} maxFontSizeMultiplier={most}>{q.life}</Text> : null}
          {sent ? <Text style={[styles.nameSent, big && styles.nameSentBig, less(big ? 20 : 12)]} maxFontSizeMultiplier={most} testID={`lane-sent-${d.seat}`}>{sent}</Text> : null}
        </Pressable>
      ), { w: width, z: 26, touch: true }));
    }
    if (!p.whole) for (const q of layout.more) {
      const n = q.ids.reduce((k, id) => k + (m.cards.get(id)?.iids.length ?? 0), 0);
      // (There only while "Whole table" is off, so the toggle turns it on, with that player's board the large one: two rows
      // in the lane leave the small boards no room for pictures. No room around it: beside it lies the player attackers are
      // sent to. And while they are chosen a tap on the number is a tap on that player too: words alone then, since a
      // button that is off still catches the tap in a browser.)
      const n0 = <Text style={styles.small} numberOfLines={1} maxFontSizeMultiplier={1} testID={`lane-more-${q.seat}`}>+{n}</Text>, still = m.picking === 'attack';
      things.push(label(`more:${q.seat}`, q.x, q.y - 7, still ? n0 : (
        <Pressable onPress={() => p.onWhole?.(q.seat)} style={styles.moreN} accessibilityRole="button" accessibilityLabel={tw('stage.moreA11y', { n })}>{n0}</Pressable>
      ), { w: 30, touch: !still }));
    }
    const wasSum = (key: string) => held.find((h) => h.sums?.get(key))?.sums!.get(key) ?? 0;
    for (const t of m.totals) {
      // (A part that waits while another is wide: its words fade where they stand, with its cards.)
      const waits = wide !== undefined && t.part !== null && t.part !== wide;
      const spot = waits ? opened?.totals.get(t.key) : layout.totals.get(t.key) ?? (t.part === null ? layout.asides.get(t.key) ?? (m.kind === 'defend' && !m.input.others?.some((o) => o.key === t.key) ? layout.totals.get('you') : undefined) : undefined);
      if (!spot) continue;
      if (layout.asides.has(t.key)) { things.push(label(`tot:${t.key}`, spot.x, spot.y, <PlanText style={[styles.aside, planned]} numberOfLines={1}>{tw('stage.at', { name: t.name })} <Text style={styles.asideN}><Sum state={state} held={held} of={t.key} now={t.total ?? 0} /></Text></PlanText>, { w: 74 })); continue; }
      const mineToSend = m.picking === 'attack', live = mineToSend && !!t.more && !waits;
      if (!t.total && !wasSum(t.key) && !(mineToSend && t.more > 0)) continue;
      const red = m.kind !== 'attack';
      const words = m.kind === 'watch' && m.attacker !== null ? tw('stage.whoAt', { who: state.players[m.attacker].name, name: t.name }) : m.kind === 'defend' ? (t.planeswalker ? tw('stage.at', { name: t.name }) : tw('stage.atYou')) : tw('stage.at', { name: t.name });
      things.push(label(`tot:${t.key}`, spot.x, spot.y - 1, (
        <Pressable disabled={!live} accessible={!waits} accessibilityElementsHidden={waits} importantForAccessibility={waits ? 'no-hide-descendants' : 'auto'} onPress={() => p.onAll?.(t.key)} hitSlop={{ top: 8, bottom: 10, left: 10, right: 10 }} style={[styles.total, { maxWidth: m.kind === 'attack' ? Math.max(90, (waits ? partW(opened!) : nameW) + 8) : 190 }]} accessibilityRole={mineToSend && t.more ? 'button' : 'text'} accessibilityLabel={mineToSend && t.more ? `${words} ${t.total ?? 0}. ${tw('stage.allAt', { name: t.name })}` : `${words} ${t.total ?? 0}`} testID={mineToSend && t.more ? `lane-all-${t.key}` : `lane-total-${t.key}`}>
          <Sum state={state} held={held} of={t.key} now={t.total ?? 0} words={words} red={red} out={planned} />
          {mineToSend && t.more ? <Text style={styles.all}>{tw('stage.all')}</Text> : null}
        </Pressable>
      ), { w: width, touch: live, gone: waits }));
    }
    // Numbers while dividing: where they stand, so that none covers another or a tile.
    const split = p.dividing ? [...layout.columns].flatMap(([key, c]) => { const f = m.fights.get(key), d = f && p.dividing!.get(f.attacker.iids[0]); return f && d ? [{ c, d, f }] : []; }) : [];
    const middles = split.flatMap(({ f }) => f.blockers.flatMap((b) => { const s = layout.spots.get(b.key); return s ? [s.x + s.w / 2] : []; }));
    const tiles = split.flatMap(({ c, d, f }) => (d.parts.some((x) => !f.blockers.some((b) => b.iids.includes(x.id))) ? [c.past] : []));
    for (const [key, c] of layout.columns) {
      const f = m.fights.get(key);
      if (!f) continue;
      const cut = p.dividing?.get(f.attacker.iids[0]);
      if (cut) {
        cut.parts.forEach((part, k) => {
          const b = f.blockers.find((x) => x.iids.includes(part.id));
          const n = cut.amounts[k] ?? 0, kills = part.need !== undefined && n >= part.need;
          const s = b && layout.spots.get(b.key);
          const a11y = `${part.label}: ${n}${kills ? `, ${tw('pick.dies')}` : ''}`;
          // (As wide as it likes where there is room; else as wide as there is, its words as large as fit, but never under nine points.)
          const words = String(n).length * 7.5 + (kills ? 13 : 0), room = s ? pillRoom(s.x + s.w / 2, middles, tiles) : 60;
          const wide = Math.max(words * 0.7 + 4, Math.min(Math.max(26, words + 18), room)), fit = Math.min(1, (wide - 4) / words);
          const press = () => p.onPart?.(f.attacker.iids[0], k);
          const says = (
            <>
              {s ? null : <Text style={styles.pastWord} numberOfLines={1}>{tw('stage.past')}</Text>}
              <Text style={s ? [styles.numText, fit < 1 && { fontSize: 13 * fit }] : styles.pastN} numberOfLines={1} maxFontSizeMultiplier={1} testID={`lane-amount-${key}-${k}`}>{n}{kills && s ? <Ionicons name="skull" size={13 * fit} color={T.text} accessibilityLabel={tw('pick.dies')} testID={`lane-dies-${key}-${k}`} /> : null}</Text>
              {s ? null : <Text style={styles.pastWord} numberOfLines={1}>{tw('stage.to', { name: m.totals.find((t) => t.part !== null && m.input.parts.some((q) => q.seat === t.part && q.groups.some((g) => g.key === t.key && g.fights.some((x) => x.key === key))))?.name ?? '' })}</Text>}
            </>
          );
          // (Part of the plan too: in the blow there is nothing left to divide, and it gives way with the totals.)
          things.push(label(`num:${key}:${k}`, s ? s.x + s.w / 2 : c.past, s ? c.number : c.pastTop, blow ? (
            <PlanView accessible accessibilityLabel={a11y} testID={`lane-part-${key}-${k}`} style={[s ? styles.num : styles.past, s && { width: wide }, planned]}>{says}</PlanView>
          ) : (
            <Pressable onPress={press} hitSlop={s ? { top: 3, bottom: 8, left: 1, right: 1 } : { top: 8, bottom: 8, left: 2, right: 6 }} accessibilityRole="button" accessibilityLabel={a11y} testID={`lane-part-${key}-${k}`} style={({ pressed }) => [s ? styles.num : styles.past, s && { width: wide }, pressed && styles.pressed]}>{says}</Pressable>
          ), { w: 60, touch: !blow, z: 21 }));
        });
        continue;
      }
      if (m.dealt) continue;
      if (m.kind === 'defend') {
        if (!f.blockers.length) things.push(label(`place:${key}`, c.x, c.place, <PlanView style={[styles.place, planned, { width: c.placeW, height: c.placeW * CARD_RATIO }]}><Text style={styles.placeN} testID={`lane-through-${key}`}>{f.blocked ? '–' : f.through ?? ''}</Text></PlanView>, { w: 60 }));
        const need = p.needs?.get(f.attacker.iids[0]);
        if (need) things.push(label(`word:${key}`, c.x, c.word, <Text style={styles.word} testID={`lane-needs-${key}`}>{tw('stage.needs', { n: need })}</Text>, { w: 90 }));
      // (Not over those who fell there, while they fade.)
      } else if (m.blocked && !f.blockers.length && f.through !== null && !held.some((h) => h.at.in === 'blockers' && h.at.of === key) && !going.some((g) => !g.home && Math.abs(g.spot.x + g.spot.w / 2 - c.x) < g.spot.w + 10 && Math.abs(g.spot.y - c.place) < g.spot.w * CARD_RATIO)) {
        things.push(label(`thr:${key}`, c.x, c.place, <PlanView style={[styles.through, planned]}><Text style={styles.arrow}>↑</Text><Text style={styles.throughN} testID={`lane-through-${key}`}>{f.blocked ? 0 : f.through}</Text></PlanView>, { w: 60 }));
      }
    }
    if (p.refused) {
      const { at, text } = p.refused, i = m.input.parts.findIndex((q) => q.groups.some((g) => g.key === at) || m.totals.some((t) => t.key === at && t.part === q.seat));
      const c = layout.columns.get(at) ?? [...layout.columns].find(([key]) => m.cards.get(key)?.iids.includes(at))?.[1];
      const long = text.length > 18, w = long ? Math.min(190, width - 16) : c ? 120 : Math.max(90, nameW + 8), mid = c ? c.x : i >= 0 ? geo.dx[i] + geo.dw[i] / 2 : null;
      const x = mid === null ? null : Math.min(width - 8 - w / 2, Math.max(8 + w / 2, mid));
      if (x !== null) things.push(label('refused', x, c ? c.word : geo.far + 32, <Text style={[styles.word, long && styles.wordLong]} numberOfLines={long ? 4 : 1} accessibilityLiveRegion="assertive" testID="lane-refused">{text}</Text>, { w, z: long ? 45 : 24 }));
    }
    if (p.note) things.push(label('note', l.note.x, l.note.y, (
      <View style={styles.note} accessibilityLiveRegion="polite" testID="lane-note">
        <Text style={styles.noteText}><Text style={styles.noteWhy}>{p.note.why}</Text>{p.note.next ? `${p.note.next.includes('\n') ? ' ' : '\n'}${p.note.next}` : ''}</Text>
      </View>
    ), { w: width - 24, z: 45 }));
    else if (!geo.fold && m.kind === 'defend' && !m.input.foes?.length && m.choosing !== null) things.push(label('wait', width / 2, l.note.y + 8, <Text style={styles.wait} testID="stage-wait">{tw('stage.choosesAttackers', { name: state.players[m.choosing].name })}</Text>, { w: width - 24 }));
    things.push(label('track', l.track.x, l.track.y, <Track step={m.step} ending={m.ending} who={m.choosing === null ? null : state.players[m.choosing].name} />, { w: width - 16, z: 25 }));
    things.push(
      <Label key="whole" x={12} y={9} w={0} z={26} touch><Pressable onPress={() => p.onWhole?.()} hitSlop={{ top: 8, bottom: 6, left: 8, right: 12 }} accessibilityRole="button" accessibilityLabel={tw('stage.wholeA11y')} accessibilityState={{ selected: !!p.whole }} testID="whole-table"><Text style={[styles.whole, p.whole && styles.wholeOn]}>{tw('stage.whole')}</Text></Pressable></Label>,
    );
  }

  /** The blow's arrows and the frame of each fight, where they lie now. */
  const plan = blow?.plans[blow.beat], ends = blow && blow.beat < blow.plans.length - 1 ? COMBAT_TIMES.strike + COMBAT_TIMES.strikeRest : undefined;
  const run = plan && plan.arrows.length ? `${blowNo(blow!.blow)}:${blow!.beat}` : null, arrows = plan && layout ? laneArrows(plan, layout, Math.min(1.2, PixelRatio.getFontScale())) : [];
  const fights = m && layout && !geo.fold ? [...m.fights.values()].map((f) => ({ key: f.attacker.key, blockers: f.blockers.map((b) => b.key) })).concat(stays ?? []) : [];
  // (A pile that now stands one by one, or the other way round: as many creatures, other cards.)
  for (const f of layout && m ? m.fights.values() : []) {
    const cards = f.blockers.length, n = f.blockers.reduce((t, b) => t + b.iids.length, 0), had = split.current.of.get(f.attacker.key);
    if (had && had.n === n && had.cards !== cards) split.current.times++;
    split.current.of.set(f.attacker.key, { cards, n });
  }
  const ground = `${split.current.times}|${width}|${height}|${geo.near}|${geo.fold}|${wide ?? ''}|${geo.lane}`;
  /** Those a line can point at. */
  const aimed = m?.picking === 'block' ? [...l.columns].flatMap(([key, c]) => { const s = l.spots.get(key); return s ? [{ x: c.x, s }] : []; }) : [];
  // (The same key and the same tree as when it stood there: it walks on from where it is, its picture is not asked for
  // again, and one that attacked turns on the way, to lie as it does on the board.)
  for (const g of going) {
    const card = state.cards[g.key] ?? g.was;
    if (!card || m?.cards.has(g.key)) continue;
    const to = g.home ?? { x: g.spot.x, y: g.spot.y, width: g.spot.w };
    if (!g.home) things.push(<Fell key={`dead:${g.key}`} id={g.key} iids={NOBODY} x={g.spot.x} y={g.spot.y} w={g.spot.w} color={T.text} gone />);
    // (Theirs melt into their boards, which come up meanwhile: at the close, and when the lane folds.)
    things.push(<Standing key={`c:${g.key}:${now.from.get(g.key)?.n ?? 0}`} iids={NOBODY} iid={g.key} role={g.role} aim={g.mine && g.role !== 'picture'} turned={g.role !== 'picture' && !!g.home && !!card.tapped} tapped={g.role === 'picture' && !!card.tapped} kws={kwsOf(g.key)} x={to.x} y={to.y} scale={to.width / base} opacity={g.home && (g.mine || (open && !geo.fold)) ? 1 : 0} z={7} base={base} from={{ x: g.spot.x, y: g.spot.y, scale: g.spot.w / base, opacity: 1 }} card={card} def={g.def ?? shownDef(state, card)} pt={p.ptFor?.(g.key) ?? null} count={g.iids.length} touch={false} onTap={onCard} onRead={p.onRead} name="" />);
  }

  return (
    <StageMotions.Provider value={motions}>
      <View style={[StyleSheet.absoluteFill, styles.stage]} pointerEvents="box-none" testID="combat-lane" accessibilityLabel={open ? tw('pick.laneA11y') : undefined}>
        {/* Each part, top to bottom: a tap on it sends what is lifted there; with nothing lifted, one on their side (above the
            lane) gives it the whole width. */}
        {canWiden && m?.picking !== 'attack' ? shown.map(({ seat, i }) => (
          <Pressable key={`side:${seat}`} onPress={() => setLook(seat)} accessibilityRole="button" accessibilityLabel={tw('stage.wideA11y', { name: state.players[seat].name })} testID={`lane-side-${seat}`} style={{ position: 'absolute', left: geo.dx[i], top: 30, width: geo.dw[i], height: sideEnd - 30 }} />
        )) : null}
        {m?.picking === 'attack' && !p.whole ? shown.map(({ seat, i }) => {
          const t = m.totals.find((x) => x.part === seat && !x.planeswalker);
          return t ? <Fragment key={`part:${seat}`}><Pressable onPress={() => { if (canWiden && !p.lifting?.()) setLook(seat); else p.onTarget?.(t.key); }} accessibilityRole="button" accessibilityLabel={`${tw('pick.placeA11y', { name: t.name, n: m.input.parts[i].groups.reduce((n, g) => n + g.fights.reduce((k, f) => k + (m.cards.get(f.key)?.iids.length ?? 0), 0), 0), total: t.total ?? 0 })}${t.tax ? `. ${t.tax}` : ''}`} testID={`lane-place-${t.key}`} accessibilityHint={canWiden ? tw('stage.wideHint') : undefined} style={{ position: 'absolute', left: geo.dx[i], top: 30, width: geo.dw[i], height: sideEnd - 30 }} />
            <Pressable onPress={() => p.onTarget?.(t.key)} accessible={false} testID={`lane-below-${t.key}`} style={{ position: 'absolute', left: geo.dx[i], top: sideEnd, width: geo.dw[i], height: geo.near - sideEnd }} /></Fragment> : null;
        }) : null}
        {/* The light between the two edges: it grows upward from the line. */}
        <Go edge to={{ x: 0, y: open ? geo.far : shut, scaleY: open ? geo.lane / GLOW_H : 0.001, opacity: open ? 1 : 0 }} from={{ y: shut, scaleY: 0.001, opacity: 0 }} style={{ width, height: GLOW_H }} pointerEvents="none"><Glow width={width} height={GLOW_H} color={T.accent} /></Go>
        {geo.dx.slice(1).map((x, i) => (
          <Go edge key={`sep:${i}`} to={{ x, y: 34, scaleY: (m ?? now.model)?.kind === 'defend' ? (geo.far - 44) / (geo.near - 34) : 1, opacity: open && !geo.fold && !l.names.length ? 0.38 : 0 }} from={{ opacity: 0 }} style={[styles.sep, { height: geo.near - 34 }]} pointerEvents="none" />
        ))}
        <Go edge to={{ x: 0, y: open ? geo.far : shut - 1 }} from={{ y: shut - 1 }} style={[styles.hair, { width }]} pointerEvents="none" testID="lane-hairline" />
        {m?.picking === 'attack' && !p.whole ? shown.map(({ seat, i }, k) => <PartLight key={`light:${seat}`} x={geo.dx[i]} width={geo.dw[i]} height={geo.near} color={T.accent} first={!k} last={k === shown.length - 1} />) : null}
        <BlowArrows arrows={arrows} run={run} next={ends} calm={reduce} cut />
        <StageFrames frames={framesOf(fights, l)} on={open} final={!!blow || !!m?.blocked} k={geo.f} ground={ground} />
        {things}
        {m?.picking === 'block' ? <AimEdge spots={aimed.map((a) => a.s)} middles={aimed.map((a) => a.x)} top={geo.far - 20} bottom={geo.near - 4} color={T.accent} ratio={CARD_RATIO} /> : null}
      </View>
    </StageMotions.Provider>
  );
});

/** (Centred on its point by its own width `w`, which so never changes while it stands there: what limits its words is on them. Another width would put them elsewhere at once, and only then let them walk back.) */
const Label = memo(function Label({ x, y, w, z, touch, gone, children }: { x: number; y: number; w: number; z: number; touch: boolean; gone?: boolean; children: ReactNode }) {
  // (Centred on its point; w 0: it starts there.)
  return <Go to={{ x: x - w / 2, y, opacity: gone ? 0 : 1 }} gone={gone} from={{ opacity: 0 }} style={[w ? { width: w, alignItems: 'center' } : null, { zIndex: z }]} pointerEvents={touch ? 'box-none' : 'none'}>{children}</Go>;
});

interface StandingProps { /** All it stands for: what an arrow does to them as it lands draws this one card. */ iids: string[]; iid: string; role: 'picture' | 'attacker' | 'blocker'; /** One of yours: it can be carried on, or a line drawn from it, or a drag of it is answered. */ aim?: boolean; /** It lies tapped where it goes. */ turned?: boolean; x: number; y: number; scale: number; opacity?: number; /** Out of sight while another part is wide. */ gone?: boolean; z: number; base: number; from: Partial<Pose>; card: CardInstance; def: CardDef | undefined; pt: PtView | null; kws?: KeywordIcon[]; count: number; tapped?: boolean; ring?: boolean; touch: boolean; onTap?: (iid: string) => void; onRead?: (iid: string) => void; name: string }

/** One creature on the stage. Where it came from matters once, so it is not a reason to draw it again. */
const Standing = memo(function Standing({ iids, iid, role, aim, turned = false, x, y, scale, opacity: seen = 1, gone, z, base, from, card, def, pt: was, kws, count, tapped, ring, touch, onTap, onRead, name }: StandingProps) {
  const { dead, hurt } = useBlowOn(iids), opacity = dead ? DEAD : seen, pt = was && hurt && hurt !== was.damage ? { ...was, damage: hurt } : was;
  const tapped0 = useCallback((id: string) => onTap?.(id.slice(LANE_ID.length)), [onTap]);
  const read0 = useCallback((id: string) => onRead?.(id.slice(LANE_ID.length)), [onRead]);
  const says = `${name}${count > 1 ? ` ×${count}` : ''}${pt ? `, ${ptSaid(pt)}` : ''}${tapped ? `, ${tw('card.tapped')}` : ''}`;
  const light = <LightCard card={card} def={def} pt={pt} kws={kws} width={base} count={count} low={role !== 'picture' && !aim} tapped={tapped} ring={ring} />;
  // (Tapped on the board as it leaves for the lane, when the phone comes in the middle of a combat: it turns the other way.)
  const began = useRef(role !== 'picture' && !!card.tapped).current;
  return (
    <Go to={{ x, y, scale, opacity }} gone={gone} from={from} style={{ zIndex: z }} pointerEvents={touch ? 'box-none' : 'none'} testID={`stage-card-${iid}`}>
      {role === 'picture' ? <Pressable onPress={onTap ? () => onTap(iid) : undefined} onLongPress={onRead ? () => onRead(iid) : undefined} hitSlop={3} accessible={touch} accessibilityRole="button" accessibilityLabel={says} testID={touch ? `lane-card-${iid}` : undefined}>{light}</Pressable>
        : <DraggableCard iid={`${LANE_ID}${iid}`} width={base} draggable={false} aim={aim} onTap={onTap ? tapped0 : undefined} onLongPress={onRead ? read0 : undefined}>
            <View accessible={touch} accessibilityRole="button" accessibilityLabel={says} onAccessibilityTap={onTap ? () => onTap(iid) : undefined} testID={touch ? `lane-card-${iid}` : undefined}><Turn on={turned} began={began} width={base} height={base * CARD_RATIO}>{light}</Turn></View>
          </DraggableCard>}
    </Go>
  );
}, ({ from: _a, ...a }, { from: _b, ...b }) => drawnAlike(a, b));

/** One that fell, while the lane holds. */
const DEAD = 0.42;
const NOBODY: string[] = [];
/** On one that fell; `gone`: it fades with its card (over one that left in any other way it was never there, and stays unseen). */
const Fell = memo(function Fell({ id, iids, x, y, w, color, gone = false }: { id: string; iids: string[]; x: number; y: number; w: number; color: string; gone?: boolean }) {
  const { dead } = useBlowOn(iids), size = (22 * w) / 44;
  if (!dead && !gone) return null;
  return <Label x={x + w / 2} y={y + (18 * w) / 44} w={size + 4} z={30} touch={false} gone={gone}><Ionicons name="skull" size={size} color={color} accessibilityLabel={gone ? undefined : tw('pick.dies')} testID={`lane-${gone ? 'fading' : 'fell'}-${id}`} /></Label>;
}, drawnAlike);
/** A player over their part of the lane; the life counts down with the arrows that land. */
const Door = memo(function Door({ seat, name, life: was, lands, width }: { seat: number; name: string; life: number; lands: number; width: number }) {
  const styles = useThemedStyles(createStyles), life = useBlowLife(seat, was);
  return (
    <View style={[styles.door, { maxWidth: width }]} accessible accessibilityLabel={`${name}, ${tw('stage.life', { n: life })}, ${tw('stage.landsUp', { n: lands })}`}>
      <Text style={styles.doorName} numberOfLines={1} maxFontSizeMultiplier={1.2}>{name}<Text style={styles.doorLife}>  {life}</Text></Text>
      <Text style={styles.small} numberOfLines={1} maxFontSizeMultiplier={1.2}>{tw('stage.landsUp', { n: lands })}</Text>
    </View>
  );
});
/** Each blow its own number: the arrows of a second one are not those of the first. */
const blows = new WeakMap<object, number>();
let lastBlow = 0;
const blowNo = (b: object): number => { const n = blows.get(b) ?? ++lastBlow; blows.set(b, n); return n; };
/** A card as small as it stands here: its picture, its numbers, what it can do, how many it is. */
export const LightCard = memo(function LightCard({ card, def, pt, kws, width, count, low, tapped, ring }: { card: CardInstance; def: CardDef | undefined; pt: PtView | null; kws?: KeywordIcon[]; width: number; count: number; /** Words stand right over it: its count stays within its edge. */ low?: boolean; tapped?: boolean; ring?: boolean }) {
  const T = useTableColors(), styles = useThemedStyles(createStyles);
  const height = width * CARD_RATIO, k = width / 44, box = pt && ptBox(T, pt);
  const face = faceOf(def, card.faceIndex ?? 0);
  const words = () => <View style={[styles.tile, { width, height }]}><Text style={[styles.tileName, { fontSize: 7.5 * k }]} numberOfLines={3}>{face.name}</Text></View>;
  return (
    <View style={{ width, height }}>
      {/* (On a phone a picture just mounted comes a moment later, also one it has: the card's own shade is there meanwhile.) */}
      <View style={[styles.under, { width, height }, tapped && styles.tapped]}>
        {card.faceDown ? <CardBack width={width} /> : face.imageSmall || face.imageNormal ? <CardPicture small={face.imageSmall} normal={face.imageNormal} style={{ width, height, borderRadius: 3 }} words={words} /> : words()}
      </View>
      {kws?.length ? <View style={[styles.kws, { top: height * 0.22 }]} pointerEvents="none">{kws.map((x) => <Text key={x.key} style={[styles.kw, { fontSize: 7.5 * k, width: 12 * k, lineHeight: 12 * k, borderRadius: 6 * k }, isManaGlyph(x.glyph) && { fontFamily: MANA_FONT }]}>{x.glyph}</Text>)}</View> : null}
      {pt ? <View style={[styles.pt, box]} pointerEvents="none"><Text style={[styles.ptText, box && styles.ptOn, { fontSize: 12 * k, lineHeight: 14 * k }]} allowFontScaling={false}>{ptText(pt)}</Text></View> : null}
      {ring ? <View style={styles.ring} pointerEvents="none" /> : null}
      {count > 1 ? <View style={[styles.pill, low && styles.pillLow]} pointerEvents="none"><Text style={[styles.pillText, { fontSize: 11 * k, lineHeight: 15 * k }]} allowFontScaling={false}>×{count}</Text></View> : null}
    </View>
  );
}, drawnAlike);

/** Attackers › Blockers › Damage: the one it is in gold, with who is choosing; those behind dim. `ending`: its last word is the end of combat step's. */
const Track = memo(function Track({ step, who, ending }: { step: 0 | 1 | 2; who: string | null; ending?: boolean }) {
  const styles = useThemedStyles(createStyles);
  const names = [tw('stage.attackers'), tw('stage.blockers'), tw(ending ? 'step.end_of_combat' : 'stage.damage')];
  return (
    <View style={styles.track} accessible accessibilityRole="text" accessibilityLabel={`${tw('stage.stepA11y', { n: step + 1, step: names[step] })}${who ? `. ${tw('stage.chooses', { name: who })}` : ''}`} testID="step-track">
      {names.map((n, i) => (
        <View key={n} style={styles.stepRow}>
          {i ? <Text style={styles.chevron}>›</Text> : null}
          <View style={i === step && styles.stepOn}><Text style={[styles.step, i === step && styles.stepOnText, i < step && styles.stepWas]} numberOfLines={1} maxFontSizeMultiplier={1.15}>{n}{i === step && who ? ` · ${who.length > 8 ? `${who.slice(0, 8)}…` : who}` : ''}</Text></View>
        </View>
      ))}
    </View>
  );
});

/** The light is drawn once, this high, and stretched: the lane has another height with two rows, and folded. */
const GLOW_H = 200;
const Glow = memo(function Glow({ width, height, color }: { width: number; height: number; color: string }) {
  return (
    <Svg width={width} height={height}>
      <Defs><LinearGradient id="lane" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={color} stopOpacity={0.03} /><Stop offset="0.6" stopColor={color} stopOpacity={0.11} /><Stop offset="1" stopColor={color} stopOpacity={0.04} /></LinearGradient></Defs>
      <Box2 x={0} y={0} width={width} height={height} fill="url(#lane)" />
    </Svg>
  );
});

/** The padlock that stands for the line's handle while the lane is open. */
export function LanePadlock() {
  const T = useTableColors(), styles = useThemedStyles(createStyles);
  return <View style={styles.lock} testID="split-locked"><Feather name="lock" size={9} color={T.accent} /></View>;
}

const createStyles = tableStyles((T) => ({
  stage: { zIndex: Z.lane, overflow: 'hidden' as const },
  hair: { height: 1, backgroundColor: T.accent, zIndex: 3 },
  sep: { width: 1, backgroundColor: T.accent, zIndex: 2 },
  door: { alignItems: 'center' as const },
  doorName: { fontFamily: T.fontTitle, color: T.text, fontSize: 14, lineHeight: 16 },
  doorLife: { fontFamily: T.fontNumber, color: T.muted, fontSize: 14 },
  /** The names along the top while one part is wide. */
  name: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 5, height: 22, paddingHorizontal: 9, borderRadius: 11, borderWidth: 1, borderColor: T.line, backgroundColor: T.panel },
  nameTight: { paddingHorizontal: 5 },
  nameTightBig: { paddingHorizontal: 11 },
  nameBig: { height: 37, paddingHorizontal: 15, borderRadius: 19, gap: 8 },
  nameOn: { borderColor: T.accent },
  nameWho: { fontFamily: T.fontTitle, color: T.text, fontSize: 12.5, lineHeight: 20, flexShrink: 1 },
  nameWhoBig: { fontSize: 21, lineHeight: 30 },
  nameWhoOn: { color: T.accent },
  nameLife: { fontFamily: T.fontMedium, color: T.muted, fontSize: 11, lineHeight: 20 },
  nameLifeBig: { fontSize: 18, lineHeight: 30 },
  nameSent: { fontFamily: T.fontNumber, color: T.accent, fontSize: 12, lineHeight: 20 },
  nameSentBig: { fontSize: 20, lineHeight: 30 },
  small: { fontFamily: T.font, color: T.muted, fontSize: 9.5, lineHeight: 12 },
  total: { flexDirection: 'row' as const, alignItems: 'baseline' as const, gap: 5 },
  sum: { fontFamily: T.fontNumber, color: T.accent, fontSize: 16, lineHeight: 18 },
  red: { color: T.danger },
  at: { fontFamily: T.fontMedium, color: T.text, fontSize: 10.5, lineHeight: 14, flexShrink: 1 },
  all: { fontFamily: T.fontMedium, color: T.accent, fontSize: 10.5, lineHeight: 14 },
  aside: { fontFamily: T.fontMedium, color: T.muted, fontSize: 9.5, lineHeight: 12 },
  asideN: { color: T.text },
  through: { alignItems: 'center' as const },
  arrow: { fontFamily: T.fontMedium, color: T.accent, fontSize: 11, lineHeight: 11 },
  throughN: { fontFamily: T.fontNumber, color: T.text, fontSize: 17, lineHeight: 19 },
  place: { borderWidth: 1, borderStyle: 'dashed' as const, borderColor: T.line, borderRadius: 3, alignItems: 'center' as const, justifyContent: 'center' as const },
  placeN: { fontFamily: T.fontNumber, color: T.muted, fontSize: 17 },
  note: { backgroundColor: T.raised, borderWidth: 1, borderColor: T.accent, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 14 },
  noteText: { color: T.text, fontSize: 12, lineHeight: 16, textAlign: 'center' as const },
  noteWhy: { fontFamily: T.fontMedium },
  word: { fontFamily: T.fontMedium, color: T.danger, fontSize: 11, lineHeight: 14, textAlign: 'center' as const },
  /** More than a word: whole, on its own ground. */
  wordLong: { backgroundColor: T.panel, borderWidth: 1, borderColor: T.danger, borderRadius: 8, overflow: 'hidden' as const, paddingHorizontal: 8, paddingVertical: 4 },
  num: { backgroundColor: T.panel, borderWidth: 1, borderColor: T.line, borderRadius: 9, paddingVertical: 1, alignItems: 'center' as const },
  numText: { fontFamily: T.fontNumber, color: T.text, fontSize: 13, lineHeight: 16 },
  past: { width: PAST_W, borderWidth: 1, borderStyle: 'dashed' as const, borderColor: T.line, borderRadius: 3, paddingHorizontal: 3, paddingVertical: 4, alignItems: 'center' as const },
  pastN: { fontFamily: T.fontNumber, color: T.text, fontSize: 15, lineHeight: 18 },
  pastWord: { fontFamily: T.font, color: T.muted, fontSize: 8.5, lineHeight: 10 },
  wait: { fontFamily: T.fontMedium, color: T.muted, fontSize: 12, lineHeight: 16 },
  moreN: { alignSelf: 'center' as const },
  whole: { fontFamily: T.fontMedium, color: T.muted, fontSize: 11, lineHeight: 16, textDecorationLine: 'underline' as const },
  wholeOn: { color: T.accent, textDecorationColor: T.accent },
  track: { flexDirection: 'row' as const, alignItems: 'center' as const, height: 20, paddingHorizontal: 3, borderRadius: 10, backgroundColor: T.bg, borderWidth: 1, borderColor: T.line },
  stepRow: { flexDirection: 'row' as const, alignItems: 'center' as const },
  step: { fontFamily: T.fontMedium, color: T.muted, fontSize: 10.5, lineHeight: 14, paddingHorizontal: 5 },
  stepOn: { backgroundColor: T.accent, borderRadius: 8 },
  stepOnText: { color: T.onAccent },
  stepWas: { opacity: 0.6 },
  chevron: { color: T.muted, fontSize: 10, lineHeight: 14, marginHorizontal: 4 },
  lock: { width: 26, height: 14, borderRadius: 7, borderWidth: 1, borderColor: T.accent, backgroundColor: T.bg, alignItems: 'center' as const, justifyContent: 'center' as const },
  under: { backgroundColor: T.raised, borderRadius: 3 },
  tile: { backgroundColor: T.raised, borderWidth: 1, borderColor: T.line, borderRadius: 3, padding: 2 },
  tileName: { fontFamily: T.fontMedium, color: T.text },
  tapped: { opacity: 0.5 },
  kws: { position: 'absolute' as const, left: 1, gap: 1 },
  kw: { color: T.text, backgroundColor: T.panel, textAlign: 'center' as const, overflow: 'hidden' as const },
  pt: { position: 'absolute' as const, right: 0, bottom: 0, backgroundColor: T.panel, paddingHorizontal: 3, borderTopLeftRadius: 3 },
  ptText: { fontFamily: T.fontNumber, color: T.text },
  ptOn: { color: T.onAccent },
  ring: { position: 'absolute' as const, left: -1, top: -1, right: -1, bottom: -1, borderWidth: 1, borderColor: T.accent, borderRadius: 4 },
  pillLow: { top: 0 },
  pill: { position: 'absolute' as const, right: -6, top: -7, borderRadius: 8, paddingHorizontal: 4, backgroundColor: T.accent },
  pillText: { fontFamily: T.fontMedium, color: T.onAccent },
  pressed: { opacity: 0.6 },
}));
