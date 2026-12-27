/**
 * The loop between "something happened" and "players get priority again":
 *
 *   apply the events (table + rules overlay)
 *   → state-based actions, repeated until none apply (704.3)
 *   → every ability that triggered along the way, ready for the stack (603.3)
 *
 * Leaves-the-battlefield triggers look back (603.10a): each batch of events is
 * checked against the permanents just before that batch, so creatures dying
 * to state-based actions see each other die. Every batch is added to the
 * turn's memory (once each turn, first time each turn, "this turn").
 */
import { shuffleEvent, type Rng } from '@/game/actions';
import { apply } from '@/game/core';
import type { SeatId, TableEvent, TableState, ZoneId } from '@/game/types';
import type { CardBehaviour, CopyExceptions } from '../behaviour/types';
import { checkCommanderStateBasedActions, type SbaProposal } from '../sba/commander';
import { applyOverlay, currentPT, emptyOverlay, forgetObjects, GOLDFISH, lastsWithSource, newObjects, sourcesLeft, pruneOverlay, type Delayed, type OverlayEvent, type RulesOverlay } from '../state/overlay';
import { charsFor } from './characteristics';
import { abilitiesNow, recordNow } from './abilitiesNow';
import { covers } from './statics';
import { batchIn, castsThisTurn, contextOf, detectTriggers, listenersOf, matches, memoryFor, remember, STEP_OF, timesTriggered, type DetectOptions, type GameEvent, type Listener, type Triggered, type TurnMemory } from '../stack/triggers';
import { apnap } from '../stack/stack';
import { evalAmount, evalCondition } from './conditions';
import { inChosenOrder, orderMatters } from './entryOrder';
import { handOverDesignations, inherentTriggers } from './designations';
import { aurasStayPut, entryEvents, replaceEvents } from './replace';
import { asResolutionKnows, eventsForMinted, mintedMap, withMinted } from './minted';
import { BESTOW_TARGET } from './altCosts';
import type { Answer, Question } from '../stack/resolve';
import { withReturned } from '../stack/stack';
import { cardFront, ownTypeLine } from './halves';
import { defIdOf, hasType, objInfo, rememberTable, type ObjInfo } from './objects';
import { faceDownTypeLine, publicName } from '@/game/faceDown';
import { countersBarred, legendRuleOff, permanentCant, playerCant, ruleSource } from './restrictions';
import { tick } from './budget';
import { askKey, word } from '../stack/ask';
import { ageOf, carryMarks, fillMarks, sameMarks, stepOf } from '../stack/parts';
import { wouldReplace } from './replaceTable';
import { ascended, grantedListeners } from './keywordAbilities';
import { enchantSpec } from './catalog';
import { CAME_OFF, offPlayer } from './onPlayer';
import { finalChapter, worksAsSaga } from './sagas';
import { replaceDestruction } from './destruction';
import { fitsObject } from './objects';
import { asItLeft, objectKey } from '../state/lastKnown';

export interface EngineView {
  table: TableState;
  overlay: RulesOverlay;
}

export type BehaviourOf = (defId: string) => CardBehaviour | null;

/** Keywords a permanent has now (printed, granted, lost: layer 6). Pass the overlay for granted ones. */
export function keywordsOf(table: TableState, behaviourOf: BehaviourOf, overlay: RulesOverlay = emptyOverlay()) {
  const chars = charsFor({ table, overlay }, behaviourOf);
  return (iid: string): string[] => chars(iid)?.keywords ?? [];
}

export interface Settled extends EngineView {
  /** Everything that triggered, in the order it happened. */
  triggered: Triggered[];
  /** State-based actions carried out, for the log. */
  sba: SbaProposal[];
  /** SBAs that need a person (a player losing, the legend rule, a commander to the command zone). */
  pendingSba: SbaProposal[];
  /** Listeners the detector couldn't check. */
  unsure: string[];
  /** Players who lost during this settle, for the stack (`player_left`). */
  lost: SeatId[];
  /** Replacement effects the engine assumed or left to the players. */
  notes: string[];
  /** Everything that happened, as game events, in order. */
  happened: GameEvent[];
}

/** The cards something in the overlay is tied to (a permission, "exiled with", "until …") that these events made new objects: moved to another zone, or exiled again from exile (400.7, 406.7). */
function movedOn(before: TableState, after: TableState, events: TableEvent[], o: RulesOverlay): [moved: Set<string>, leftExile: Set<string>, leftYard: Set<string>] {
  const tied = new Set([...(o.mayPlay ?? []).flatMap((m) => m.iids), ...(o.mayPlaySpent ?? []).flatMap((m) => m.iids), ...Object.keys(o.exiledWith ?? {}), ...(o.delayed ?? []).flatMap((d) => [...d.objects, ...(d.held ?? [])])]);
  const out = new Set<string>();
  if (!tied.size || before.players === after.players) return [out, out, out];
  const was = zones(before), is = zones(after);
  for (const x of tied) if (was.get(x) !== is.get(x)) out.add(x);
  for (const e of events) if (e.type === 'move') for (const x of e.iids) if (tied.has(x) && (e.to !== was.get(x) || e.to === 'exile')) out.add(x);
  return [out, new Set([...out].filter((x) => was.get(x) === 'exile')), new Set([...out].filter((x) => was.get(x) === 'graveyard'))];
}

function zones(t: TableState): Map<string, ZoneId> {
  const m = new Map<string, ZoneId>();
  for (const p of t.players) for (const z of Object.keys(p.zones) as ZoneId[]) for (const iid of p.zones[z]) m.set(iid, z);
  return m;
}

const isCreature = (o: ObjInfo) => /\bcreature\b/i.test(o.typeLine.split(' — ')[0]);

/** A face-up Saga on the table (714). */
export function isSaga(table: TableState, iid: string): boolean {
  const c = table.cards[iid];
  if (!c || c.faceDown) return false;
  const d = table.defs[c.copyOf ?? c.defId];
  return hasType(d?.faces?.[c.faceIndex]?.typeLine ?? ownTypeLine(d), 'saga');
}

/**
 * Apply table events one at a time and report what happened as game events:
 * enters, leaves, dies, put into a graveyard, cards drawn, life changes,
 * tokens created. Objects leaving are described as they last were.
 */
/**
 * Every table event the engine applies, while `recording` runs (the live table turns an engine
 * step into the same events, so it syncs and undoes like a player's step).
 */
let recorder: TableEvent[] | null = null;
/**
 * 800.4a: a player who leaves the game takes everything they own with them (their permanents leave
 * the battlefield, out of everyone's reach: put at the bottom of their library, which nobody uses
 * again), effects giving them control of something end (it goes back to its owner), and anything
 * else they still control is exiled. Done as one step; what left the battlefield is
 * told to those who stay by `leftWith` (their "whenever … leaves the battlefield", 603.6c).
 */
function leaveGame(out: Settled, seats: SeatId[]): TableEvent[] {
  const gone = new Set(seats);
  let t = out.table;
  let overlay = out.overlay;
  const inPlay = (x: TableState) => new Set(x.players.flatMap((p) => [...p.zones.battlefield, ...(p.zones.phased ?? [])]));
  const wasInPlay = inPlay(t);
  // Control effects that gave a leaving player something end (800.4a). Not "it entered under their control" (the
  // rule's own example): nothing ends there, and the permanent is exiled below.
  const enteredUnder = new Set((overlay.effects ?? []).flatMap((e) => (e.kind === 'control' && e.entered && gone.has(e.controller) ? [e.iid] : [])));
  if (overlay.effects?.some((e) => e.kind === 'control' && gone.has(e.controller) && !e.entered)) {
    overlay = { ...overlay, effects: overlay.effects.filter((e) => !(e.kind === 'control' && gone.has(e.controller) && !e.entered)) };
  }
  // Everything they own leaves the game, in every zone: their hand, graveyard, exile and command zone too, and a
  // phased-out permanent (it still exists, 702.26d). A line per permanent, one per other zone; the log never names
  // a card in a hand.
  // 708.9: a face-down permanent is shown to everyone as its owner leaves the game.
  for (const p of t.players) for (const iid of p.zones.battlefield) { const c = t.cards[iid]; if (c && gone.has(c.owner) && c.faceDown && !c.isToken && t.defs[c.defId]) out.notes.push(`${publicName(t, iid)} was ${t.defs[c.defId].name}: revealed as its owner left the game (708.9)`); }
  for (const p of t.players) {
    // (Graveyard, exile and command zone go in one line per owner.)
    for (const z of ['battlefield', 'phased', 'hand', 'graveyard'] as ZoneId[]) {
      const theirs = (z === 'graveyard' ? [...p.zones.graveyard, ...p.zones.exile, ...p.zones.command] : (p.zones[z] as string[] | undefined) ?? []).filter((iid) => t.cards[iid] && gone.has(t.cards[iid].owner));
      const groups = z === 'battlefield' || (z as string) === 'phased' ? theirs.map((iid) => [iid]) : [...new Set(theirs.map((iid) => t.cards[iid].owner))].map((owner) => theirs.filter((iid) => t.cards[iid].owner === owner));
      for (const iids of groups) t = applyRecorded(t, { type: 'move', seat: t.cards[iids[0]].owner, iids, to: 'library', where: 'bottom', leftGame: true });
    }
  }
  for (const p of t.players) {
    for (const iid of [...p.zones.battlefield, ...(p.zones.phased ?? [])]) {
      const c = t.cards[iid];
      if (!c || !gone.has(c.controller)) continue;
      // A control effect gave it to them: the effect ends and it goes back. It entered under their control
      // (a creature of yours they cast or put onto the battlefield): nothing to end, it is exiled (800.4a).
      const before = out.overlay.baseController?.[iid];
      const back = !enteredUnder.has(iid) && before !== undefined && !gone.has(before) && !t.players[before]?.lost ? before : undefined;
      if (back === undefined) t = applyRecorded(t, { type: 'move', seat: c.owner, iids: [iid], to: 'exile' });
      else if (p.zones.battlefield.includes(iid)) t = applyRecorded(t, { type: 'control', seat: c.owner, iid, controller: back });
      else {
        // Phased out: it goes back as it is, still phased out, and phases in with that player's untap step (702.26).
        t = applyRecorded(t, { type: 'phase', seat: back, iids: [iid], out: false });
        t = applyRecorded(t, { type: 'control', seat: c.owner, iid, controller: back });
        t = applyRecorded(t, { type: 'phase', seat: back, iids: [iid], out: true });
      }
    }
  }
  // 610.3: "exiled until this leaves the battlefield" by a permanent that just left with them: the cards it still
  // holds come back at once (a card whose owner has left is no longer in exile, and never returns).
  const stillInPlay = inPlay(t);
  const inExile = new Set(t.players.flatMap((p) => p.zones.exile));
  const returns: TableEvent[] = [];
  for (const dl of overlay.delayed ?? []) {
    const back = dl.effects[0];
    if (dl.event.on !== 'leaves' || !dl.source || !wasInPlay.has(dl.source) || stillInPlay.has(dl.source) || back?.kind !== 'move' || back.from !== 'exile') continue;
    overlay = { ...overlay, delayed: (overlay.delayed ?? []).filter((x) => x.id !== dl.id) };
    const to = typeof back.to === 'string' && back.to !== 'library_top' && back.to !== 'library_bottom' ? back.to : 'battlefield';
    for (const iid of dl.objects) if (t.cards[iid] && inExile.has(iid)) if (to === 'battlefield' && cantEnter(t, iid)) out.notes.push(cantEnter(t, iid)!); else returns.push({ type: 'move', seat: t.cards[iid].owner, iids: [iid], to: to as ZoneId, ...(to === 'battlefield' ? { put: true } : {}) });
  }
  for (const seat of seats) out.notes.push(`${t.players[seat]?.name} left the game: everything they own left with them (800.4a)`);
  out.table = t;
  out.overlay = pruneOverlay(overlay, t);
  return returns;
}

/**
 * 603.6c, 800.4a: the permanents that left the battlefield with a player, each as it last was there. They leave the game,
 * so nothing dies or is put anywhere (`to` null), but what they no longer controlled goes to exile. Phased-out ones
 * leave without triggering anything (702.26k).
 */
function leftWith(before: EngineView, after: TableState, behaviourOf: BehaviourOf): GameEvent[] {
  const now = zones(after), was = charsFor(before, behaviourOf);
  return before.table.players.flatMap((p) => p.zones.battlefield).flatMap((iid): GameEvent[] => {
    const to = now.get(iid) ?? null, obj = to === 'battlefield' ? null : was(iid);
    return obj ? [{ kind: 'leaves', obj, to: to === 'exile' ? 'exile' : null }] : [];
  });
}

/** 304.4, 307.4: an instant or sorcery card (one that was face down on the battlefield, say) can't come back onto the battlefield: the note saying it stays in exile, or null. */
function cantEnter(t: TableState, iid: string): string | null {
  const c = t.cards[iid];
  const front = c.isToken || c.copyOf ? '' : cardFront(t.defs[c.defId]).typeLine.split(' — ')[0];
  return /\b(Instant|Sorcery)\b/.test(front) ? `${publicName(t, iid, 'That card')} is ${/Instant/.test(front) ? 'an instant' : 'a sorcery'} card: it can't be put onto the battlefield and stays in exile (400.4a)` : null;
}

/**
 * A card told to enter that didn't (an Aura with nothing to enchant, 303.4g; an entry replaced by something else): the
 * rest of its entry can't be done either and is ignored (101.3): no "tapped", no counters, no attaching. Without this
 * the table refuses the tap of a card that isn't on the battlefield, and the whole resolution with it.
 */
export function withoutFollowUps(asked: TableEvent[], events: TableEvent[], table: TableState): TableEvent[] {
  const entering = (list: TableEvent[]) => list.flatMap((e) => (e.type === 'move' && e.to === 'battlefield' ? e.iids : []));
  const enters = new Set(entering(events));
  const stopped = new Set(entering(asked).filter((iid) => !enters.has(iid)));
  if (!stopped.size) return events;
  const here = new Set(table.players.flatMap((p) => p.zones.battlefield).filter((iid) => stopped.has(iid)));
  const out = (iid: string | null) => iid !== null && stopped.has(iid) && !here.has(iid);
  return events.flatMap((e): TableEvent[] => {
    switch (e.type) {
      case 'move': for (const iid of e.iids) here.delete(iid); return [e];
      case 'tap':
      case 'goad': {
        const iids = e.iids.filter((iid) => !out(iid));
        return iids.length === e.iids.length ? [e] : iids.length ? [{ ...e, iids }] : [];
      }
      case 'attach': return out(e.iid) || out(e.to) ? [] : [e];
      case 'counter':
      case 'transform':
      case 'monstrous':
      case 'become_copy':
      case 'control': return out(e.iid) ? [] : [e];
      default: return [e];
    }
  });
}

/** 608.2c: the overlay as a resolution's instructions up to number n leave it: without the effects of the later ones. */
function overlaysByStep(evs: OverlayEvent[], all: RulesOverlay, make: (evs: OverlayEvent[]) => RulesOverlay): (n: number) => RulesOverlay {
  const made = new Map<number, RulesOverlay>();
  return (n) => {
    const kept = evs.filter((e) => e.type !== 'effect' || (stepOf(e) ?? n) <= n);
    if (kept.length === evs.length) return all;
    if (!made.has(kept.length)) made.set(kept.length, make(kept));
    return made.get(kept.length)!;
  };
}

/**
 * 611.2e, 608.2c: what a permanent is as instruction `n` puts it onto the battlefield: without what the later instructions of the same
 * resolution make of it ("that land becomes a 0/0 creature", "it gains haste"), but with what it "is" ("It's an enchantment", "It's a
 * Phyrexian in addition to its other types"), which applies as it enters. (A record says both with `becomes`; one that sets a size is the
 * printed "becomes".)
 */
function asItEnters(o: RulesOverlay, evs: OverlayEvent[], n: number | undefined): RulesOverlay {
  if (n === undefined || !o.effects?.length) return o;
  const plain = (e: object) => JSON.stringify(Object.entries(e).filter(([k, v]) => k !== 'seq' && k !== 'sourceSeq' && v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)));
  const later = new Set(evs.flatMap((e) => (e.type === 'effect' && (stepOf(e) ?? n) > n && !(e.effect.kind === 'becomes' && e.effect.power === undefined && e.effect.toughness === undefined) ? [plain(e.effect)] : [])));
  return later.size ? { ...o, effects: o.effects.filter((e) => !later.has(plain(e))) } : o;
}

/** Take the last "tapped, then untapped" of a permanent that entered untapped out of what was recorded. */
function neverTapped(iid: string): void {
  if (!recorder) return;
  const last = (tapped: boolean, from: number) => { for (let k = from; k >= 0; k--) { const e = recorder![k]; if (e.type === 'tap' && e.tapped === tapped && e.iids.includes(iid)) return k; if (e.type === 'move' && e.iids.includes(iid)) return -1; } return -1; };
  const off = last(false, recorder.length - 1), on = off > 0 ? last(true, off - 1) : -1;
  // (Found by a search and put there tapped: the search itself says so.)
  let found = off < 0 || on >= 0 ? -1 : off - 1;
  for (; found >= 0; found--) { const e = recorder[found]; if (e.type === 'search_library' && e.found.some((x) => x.iid === iid && x.to === 'battlefield' && x.tapped)) break; }
  if (found >= 0) {
    const e = recorder[found] as Extract<TableEvent, { type: 'search_library' }>;
    recorder[found] = { ...e, found: e.found.map((x) => (x.iid === iid ? { ...x, tapped: false } : x)) };
  }
  if (on < 0 && found < 0) return;
  for (const k of on < 0 ? [off] : [off, on]) {
    const e = recorder[k] as Extract<TableEvent, { type: 'tap' }>;
    const iids = e.iids.filter((x) => x !== iid);
    if (iids.length) recorder[k] = { ...e, iids }; else recorder.splice(k, 1);
  }
}

function applyRecorded(t: TableState, e: TableEvent): TableState {
  // A shuffle ordered in the middle of a resolution (608.2c) names the library as the resolver expected it; if an
  // earlier event was replaced meanwhile (a draw that didn't happen), the cards it didn't name go underneath
  // rather than the event being refused.
  if (e.type === 'shuffle') {
    const lib = t.players[e.seat]?.zones.library ?? [];
    const order = e.order;
    if (lib.length !== order.length || order.some((x) => !lib.includes(x))) e = { ...e, order: [...order.filter((x) => lib.includes(x)), ...lib.filter((x) => !order.includes(x))] };
  }
  const next = apply(t, e);
  // 701.26: only what is untapped becomes tapped, and the other way round: the log names those.
  if (recorder && e.type === 'tap') {
    const iids = e.iids.filter((x) => t.cards[x]?.tapped !== e.tapped);
    if (iids.length) recorder.push(iids.length === e.iids.length ? e : { ...e, iids });
  } else recorder?.push(e);
  rememberTable(next);
  return next;
}

/**
 * The notes for what a resolving ability of `by` just made: `createdWith` on its tokens, `exiledWith`
 * on the cards it exiled — only when `by`'s own text speaks of "tokens created with this" / "cards
 * exiled with this" (so other cards cost nothing).
 */
export function madeWith(table: TableState, by: string, happened: GameEvent[], events: TableEvent[], /** What the effect said, before replacement effects. */ told: TableEvent[], /** What `by` says, abilities it was given included (613.1f). */ b: CardBehaviour | null): TableEvent[] {
  const c = table.cards[by];
  if (!c || !b) return [];
  const text = wantsMarks(b);
  const out: TableEvent[] = [];
  if (text.created) for (const e of happened) if (e.kind === 'token_created' && e.obj.iid && table.cards[e.obj.iid]) out.push({ type: 'choose', seat: c.controller, iid: e.obj.iid, key: 'createdWith', value: by });
  if (text.exiled) {
    // 607.2a: exiled by the effect itself; not a card it sacrificed or destroyed that something else sent to exile instead (122.1h, 614.6).
    const exiled = new Set(events.flatMap((e) => (e.type === 'move' && e.to === 'exile' ? e.iids : [])));
    for (const e of told) if (e.type === 'move' && e.to !== 'exile') for (const iid of e.iids) exiled.delete(iid);
    for (const p of table.players) for (const iid of p.zones.exile) if (exiled.has(iid) && table.cards[iid]) out.push({ type: 'choose', seat: c.controller, iid, key: 'exiledWith', value: by });
  }
  return out;
}
const marksMemo = new WeakMap<CardBehaviour, { created: boolean; exiled: boolean }>();
function wantsMarks(b: CardBehaviour): { created: boolean; exiled: boolean } {
  let m = marksMemo.get(b);
  if (!m) { const j = JSON.stringify(b.faces); m = { created: j.includes('"createdWith"'), exiled: j.includes('"exiledWith"') }; marksMemo.set(b, m); }
  return m;
}

/** Does this Aura say "enchant player" / "enchant opponent" (702.5)? Which. */
export function enchantsPlayer(table: TableState, iid: string, behaviourOf: BehaviourOf): 'player' | 'opponent' | null {
  const c = table.cards[iid];
  if (!c || c.faceDown) return null;
  const b = behaviourOf(c.copyOf ?? c.defId);
  const k = b?.faces[b.faces[c.faceIndex] ? c.faceIndex : 0]?.abilities.find((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'enchant');
  if (!k || k.kind !== 'keyword' || !k.param) return null;
  return /^opponent\b/i.test(k.param.trim()) ? 'opponent' : /^player\b/i.test(k.param.trim()) ? 'player' : null;
}

function enchantPlayers(out: Settled, behaviourOf: BehaviourOf, choose?: (q: Question) => Answer) {
  for (const p of out.table.players) for (const iid of p.zones.battlefield) {
    const c = out.table.cards[iid];
    if (!c || c.chosen?.player !== undefined || c.chosen?.[CAME_OFF] || c.attachedTo || c.faceDown) continue;
    // Only Auras (a quick look at the type line before the record).
    const d = out.table.defs[c.copyOf ?? c.defId];
    if (!/\bAura\b/.test(d?.faces?.[c.faceIndex]?.typeLine ?? ownTypeLine(d))) continue;
    const kind = enchantsPlayer(out.table, iid, behaviourOf);
    if (!kind) continue;
    const among = out.table.players.filter((x) => !x.lost && (kind === 'player' || x.seat !== c.controller)).map((x) => x.seat);
    if (!among.length) continue;
    let seat = among[0];
    if (among.length > 1) {
      if (!choose) continue;
      const a = choose({ kind: 'choose_objects', seat: c.controller, among: among.map((x) => `p${x}`), min: 1, max: 1, text: `${out.table.players[c.controller]?.name}: ${publicName(out.table, iid)} — which ${kind} does it enchant? (303.4f)`, ask: askKey(kind === 'player' ? 'enchantPlayer' : 'enchantOpponent', { card: publicName(out.table, iid) }) }) as string[];
      const n = Number((a?.[0] ?? '').slice(1));
      if (among.includes(n)) seat = n;
    }
    out.table = applyRecorded(out.table, { type: 'choose', seat: c.controller, iid, key: 'player', value: String(seat) });
  }
}

/** "creature you control" from an Aura's enchant ability, in words. */
function describeEnchant(spec: { types?: string[]; noun?: string; controller?: unknown }): string {
  const what = spec.types?.length ? spec.types.join(' ') : spec.noun ?? 'permanent';
  return `${/^[aeiou]/.test(what) ? 'an' : 'a'} ${what}${spec.controller === 'you' ? ' its controller controls' : spec.controller === 'opponent' ? " its controller's opponent controls" : ''}`;
}

/**
 * The Auras with umbra armor (702.89a; printed as "totem armor" on older cards) attached to a permanent: if it would be
 * destroyed, instead all damage is removed from it and the Aura is destroyed (rules/engine/destruction.ts). Not
 * regeneration: it doesn't tap the permanent, and "can't be regenerated" doesn't stop it.
 */
export function armorsOf(view: EngineView, behaviourOf: BehaviourOf): (host: string) => string[] {
  const onField = view.table.players.flatMap((p) => p.zones.battlefield);
  const chars = charsFor(view, behaviourOf);
  return (host) => onField.filter((x) => {
    const c = view.table.cards[x];
    if (!c || c.attachedTo !== host) return false;
    // (As it is now: one that lost its abilities, or is face down, has none, 613.1f, 708.2.)
    return !!chars(x)?.keywords.some((k) => /^(umbra|totem) armor$/i.test(k));
  });
}

/** A line for the table's log alone, at its place among what happens (nothing changes with it). */
export function logOnly(e: Extract<TableEvent, { type: 'hand_note' }>): void { recorder?.push(e); }

/** `mine`: where they are kept, for a caller that needs them when `fn` stops half-way (a question). */
export function recording<T>(fn: () => T, mine: TableEvent[] = []): { result: T; events: TableEvent[] } {
  const outer = recorder;
  recorder = mine;
  try {
    return { result: fn(), events: mine };
  } finally {
    recorder = outer;
    outer?.push(...mine);
  }
}

/** "A card exiled with this" (607.2a): the permanents a card still in exile was exiled with, for what triggers on its being played from there; undefined for a card anywhere else. */
export function exilersOf(table: TableState, overlay: RulesOverlay | undefined, iid: string): string[] | undefined {
  if (!table.players.some((p) => p.zones.exile.includes(iid))) return undefined;
  return [...new Set([overlay?.exiledWith?.[iid], table.cards[iid]?.chosen?.exiledWith].filter((x): x is string => !!x))];
}

export function applyTableEvents(
  table: TableState, events: TableEvent[], overlay?: RulesOverlay, memory?: TurnMemory, behaviourOf?: BehaviourOf,
  /** 704.8: the events are one check's state-based actions: what leaves is described as it was before any of them. */
  oneEvent = false,
  /** The overlay as what one instruction puts onto the battlefield finds it (`asItEnters`). */
  entering?: (step: number | undefined) => RulesOverlay | undefined,
): { table: TableState; happened: GameEvent[] } {
  const happened: GameEvent[] = [];
  const info = (t: TableState, iid: string, o = overlay): ObjInfo | null => {
    const c = t.cards[iid];
    if (!c) return null;
    if (behaviourOf && o && t.players.some((p) => p.zones.battlefield.includes(iid))) return charsFor({ table: t, overlay: o }, behaviourOf)(iid);
    return objInfo(t, iid, { pt: currentPT(c, t.defs[defIdOf(c)], o) });
  };
  const priorDraws = (seat: SeatId) => [...(memory?.turn === table.turn ? memory.events : []), ...happened].filter((e) => e.kind === 'draws' && e.seat === seat).length;
  const drewThisDrawStep = (seat: SeatId) => {
    const evs = [...(memory?.turn === table.turn ? memory.events : []), ...happened];
    const start = evs.map((e) => e.kind === 'step' && e.step === 'draw').lastIndexOf(true);
    return evs.slice(start + 1).some((e) => e.kind === 'draws' && e.seat === seat);
  };
  let t = table;
  // 603.10a: permanents one instruction moves off the battlefield together ("destroy all creatures") leave at the same time:
  // each is described as it was before the first of them left, with the bonus of a lord that goes too.
  let together: { at: TableState; like: TableEvent } | null = null;
  const offField = (e: TableEvent) => e.type === 'move' && e.to !== 'battlefield' && e.iids.some((x) => t.players.some((p) => p.zones.battlefield.includes(x)));
  /** A permanent as it last was on the battlefield: before `now`, or before all that left with it. */
  const lastWas = (now: TableState, iid: string): ObjInfo => {
    const at = oneEvent ? table : together?.at;
    const whole = at && at !== now && at.players.some((p) => p.zones.battlefield.includes(iid)) && info(at, iid) ? at : now;
    return asItLeft(whole, overlay, iid, info(whole, iid)!);
  };
  for (let i = 0; i < events.length; i++) {
    const e = events[i], from0 = happened.length;
    // (Saved ones, tapped as they regenerate, come between them.)
    if (offField(e)) { if (!together || !sameMarks(together.like, e)) together = { at: t, like: e }; }
    else if (e.type !== 'tap') together = null;
    // A run of counters (Voja putting X on each of 150 creatures): applied together and the cards
    // worked out once for the run, not once per counter (each recompute is the whole board).
    if (e.type === 'counter') {
      let j = i;
      while (j < events.length && events[j].type === 'counter' && sameMarks(events[j], e)) j++;
      const run = events.slice(i, j) as Extract<TableEvent, { type: 'counter' }>[];
      const t0 = t;
      for (const c of run) t = applyRecorded(t, c);
      // 702.62a: the last counter of a kind removed ("when the last time counter is removed from this card").
      for (const key of new Set(run.filter((c) => c.delta < 0).map((c) => `${c.iid}\u0000${c.kind}`))) {
        const [iid, kind] = key.split('\u0000');
        if ((t0.cards[iid]?.counters?.[kind] ?? 0) > 0 && (t.cards[iid]?.counters?.[kind] ?? 0) === 0 && t.cards[iid]) happened.push({ kind: 'last_counter_removed', obj: info(t, iid)!, counter: kind });
      }
      // One "counters were put" event per permanent for the run (Voja: X counters on each creature is one
      // trigger per creature, "that much" = all it got), by kind too when it got several kinds.
      const per = new Map<string, { by: SeatId; counts: Record<string, number> }>();
      for (const c of run) {
        if (c.delta <= 0 || !t.cards[c.iid]) continue;
        const p = per.get(c.iid) ?? { by: c.seat, counts: {} };
        p.counts[c.kind] = (p.counts[c.kind] ?? 0) + c.delta;
        per.set(c.iid, p);
      }
      for (const [iid, p] of per) {
        const kinds = Object.keys(p.counts);
        happened.push({ kind: 'counter_placed', obj: info(t, iid)!, counter: kinds[0], amount: kinds.reduce((n, k) => n + p.counts[k], 0), by: p.by, ...(kinds.length > 1 ? { counts: p.counts } : {}) });
      }
      carryMarks(e, happened.slice(from0));
      i = j - 1;
      continue;
    }
    const before = t;
    t = applyRecorded(t, e);
    const zb = zones(before), za = zones(t);
    for (const iid of new Set([...zb.keys(), ...za.keys()])) {
      const from = zb.get(iid) ?? null, to = za.get(iid) ?? null;
      let last: ObjInfo | undefined;
      // 601.2a, 608.2n: a spell's card waits in the table where it was cast from; leaving the stack it comes from the stack, never from
      // there (a countered spell cast from a graveyard is put into the graveyard; the graveyard was left when it was cast, live.ts).
      const offStack = e.type === 'move' && !!e.resolved;
      if (offStack && from === 'graveyard' && to === 'graveyard' && e.iids.includes(iid)) happened.push({ kind: 'to_graveyard', obj: info(t, iid)!, from: 'stack' });
      if (from === to) continue;
      // 702.26d: phasing out or in isn't a zone change: nothing leaves, enters or triggers.
      if ((from as string) === 'phased' || (to as string) === 'phased') continue;
      const gone = to === null; // a token that stopped existing
      const toZone: ZoneId | null = gone && e.type === 'move' ? e.to : to;
      // A spell cast at the table (601): reported before it lands, with how it was cast.
      // (A spell leaving the stack as it resolves was reported when it was cast: not again, 601.2i.)
      if (e.type === 'move' && e.cast && !e.resolved && from !== null && from !== 'battlefield') {
        const o = info(before, iid) ?? { iid, controller: e.seat, typeLine: '' };
        const seat = e.seat;
        happened.push({ kind: 'cast', seat, iid, obj: { ...o, controller: seat }, priorCasts: [...castsThisTurn(memory, table.turn, seat), ...happened.flatMap((h) => (h.kind === 'cast' && h.seat === seat ? [h.obj.typeLine] : []))], info: e.cast });
      }
      if (to === 'battlefield') {
        // 712.12, 603.6a: a card put onto the battlefield with its back face up (a land face played) enters as that face:
        // the turn that comes with the move is part of it.
        const next = events.slice(i + 1).findIndex((x) => x.type === 'move');
        const turned = events.slice(i + 1, next < 0 ? undefined : i + 1 + next).find((x) => x.type === 'transform' && x.iid === iid);
        const o = info(turned ? apply(t, turned) : t, iid, entering?.(stepOf(e)) ?? overlay)!; // (only looked at here: its own event still comes)
        happened.push({ kind: 'enters', obj: o, from });
        if (e.type === 'move' && e.played) happened.push({ kind: 'land_played', seat: o.controller, obj: from === 'exile' ? { ...o, exiledWith: exilersOf(before, overlay, iid) } : o, ...(from ? { from } : {}) });
        if (from === null && e.type === 'token_create' && !e.notCreated) happened.push({ kind: 'token_created', seat: e.seat, obj: o });
      }
      if (from === 'battlefield') {
        const o = lastWas(before, iid);
        last = o;
        happened.push({ kind: 'leaves', obj: o, to: toZone });
        if (e.type === 'move' && e.sacrifice) happened.push({ kind: 'sacrificed', seat: o.controller, obj: o });
        if (e.type === 'move' && e.destroy && e.destroyBy !== undefined) happened.push({ kind: 'destroyed', seat: e.destroyBy, obj: o });
        if (toZone === 'graveyard' && isCreature(o)) happened.push({ kind: 'dies', obj: o });
      }
      // A spell finishing (its card waited in hand while on the stack) isn't a discard (701.9a, 608.2n).
      // (One a replacement effect sent elsewhere was discarded all the same: 701.9, 614.6.)
      if ((toZone === 'graveyard' || (e.type === 'move' && e.discarded)) && from === 'hand' && !(e.type === 'move' && e.resolved)) happened.push({ kind: 'discards', seat: before.cards[iid].owner, obj: info(t, iid)! });
      if (toZone === 'graveyard' && from !== null) {
        happened.push({ kind: 'to_graveyard', obj: (gone ? info(before, iid) : info(t, iid))!, from: offStack ? 'stack' : from, ...(last ? { last } : {}) });
        // 701.13: milled = put from the top of a library into the graveyard by a mill.
        if (from === 'library' && e.type === 'mill') happened.push({ kind: 'milled', seat: before.cards[iid].owner, obj: (gone ? info(before, iid) : info(t, iid))! });
      }
      // 903.9a-b: put into the command zone from anywhere; from the battlefield it is described as it last was there.
      if (toZone === 'command' && from !== null) happened.push({ kind: 'to_command', obj: from === 'battlefield' ? lastWas(before, iid) : (gone ? info(before, iid) : info(t, iid))!, from, ...(last ? { last } : {}) });
      // A card leaving a graveyard (Syr Konrad, "whenever one or more cards leave your graveyard").
      if (from === 'graveyard' && toZone !== 'graveyard' && !offStack) happened.push({ kind: 'left_graveyard', obj: info(before, iid)!, to: toZone });
    }
    if (e.type === 'draw') {
      const drawn = t.players[e.seat].zones.hand.length - before.players[e.seat].zones.hand.length;
      for (let k = 0; k < drawn; k++) {
        tick('drawing cards');
        const first = t.step === 'draw' && e.seat === t.activeSeat && !drewThisDrawStep(e.seat);
        happened.push({ kind: 'draws', seat: e.seat, index: priorDraws(e.seat) + 1, firstInDrawStep: first, iid: before.players[e.seat].zones.library[k] });
      }
    }
    if (e.type === 'life' && e.delta !== 0) happened.push({ kind: 'life', seat: e.seat, delta: e.delta });
    // Poison counters on a player (122.1f), put by the player whose turn it is (combat, their spells) as far as the table knows.
    if (e.type === 'poison' && e.delta > 0) happened.push({ kind: 'player_counter_placed', seat: e.seat, counter: 'poison', amount: e.delta, by: t.activeSeat });
    // 502.3: the untap step untaps the active player's permanents: "whenever … becomes untapped" sees it.
    if (e.type === 'untap_all') {
      for (const iid of t.players.flatMap((p) => p.zones.battlefield)) if (before.cards[iid]?.tapped && !t.cards[iid].tapped) happened.push({ kind: 'tapped', obj: info(t, iid)!, tapped: false });
    }
    if (e.type === 'tap') {
      for (const iid of e.iids) if (before.cards[iid] && before.cards[iid].tapped !== e.tapped) happened.push({ kind: 'tapped', obj: info(t, iid)!, tapped: e.tapped, ...(e.forMana ? { forMana: true } : {}) });
    }
    carryMarks(e, happened.slice(from0));
  }
  return { table: t, happened };
}

/**
 * What a list of table events would amount to (discards, draws, deaths…) without applying or recording
 * anything: for "this turn" counts read in the middle of a resolution (608.2h).
 */
export function happenedIf(table: TableState, events: TableEvent[], overlay?: RulesOverlay, memory?: TurnMemory, behaviourOf?: BehaviourOf): GameEvent[] {
  const outer = recorder;
  recorder = null;
  try { return applyTableEvents(table, events, overlay, memory, behaviourOf).happened; } finally { recorder = outer; rememberTable(table); }
}

/** The table a list of table events would leave, without applying or recording anything: for "the number of … you control" read in the middle of a resolution (608.2h). */
export function tableIf(table: TableState, events: TableEvent[], overlay?: RulesOverlay, memory?: TurnMemory, behaviourOf?: BehaviourOf): TableState {
  const outer = recorder;
  recorder = null;
  try { return applyTableEvents(table, events, overlay, memory, behaviourOf).table; } finally { recorder = outer; rememberTable(table); }
}

/** Token copies (707.2): the copy's "except …" values, for the tokens of that card just made. */
export function copiesExcept(table: TableState, happened: GameEvent[], copies: { defId: string; seat: SeatId; exceptions: CopyExceptions }[] | undefined, overlay: RulesOverlay): RulesOverlay {
  for (const m of copies ?? []) {
    const made = happened.flatMap((e) => (e.kind === 'enters' && e.obj.iid && e.obj.isToken && table.cards[e.obj.iid]?.defId === m.defId && table.cards[e.obj.iid]?.controller === m.seat ? [e.obj.iid] : []));
    if (Object.keys(m.exceptions).length) for (const iid of made) overlay = applyOverlay(overlay, { type: 'copy_exceptions', iid, exceptions: m.exceptions });
  }
  return overlay;
}

/** Both at once: the table a list of table events would leave and what they would amount to (608.2c, 608.2h). */
export function boardIf(table: TableState, events: TableEvent[], overlay?: RulesOverlay, memory?: TurnMemory, behaviourOf?: BehaviourOf): { table: TableState; happened: GameEvent[] } {
  const outer = recorder;
  recorder = null;
  try { return applyTableEvents(table, events, overlay, memory, behaviourOf); } finally { recorder = outer; rememberTable(table); }
}

export interface Detected {
  overlay: RulesOverlay;
  triggered: Triggered[];
  unsure: string[];
  /** Triggers a static ability stopped (Elesh Norn, Mother of Machines), in words for the log. */
  stopped?: string[];
}

const STEP_ORDER = ['untap', 'upkeep', 'draw', 'main1', 'beginning_of_combat', 'declare_attackers', 'declare_blockers', 'combat_damage', 'end_of_combat', 'main2', 'end', 'cleanup'];

/** The object a triggering event is about, for the trigger event's own `what` (the damage's source, the creature that died…). */
function subjectOf(te: Delayed['event'], ev: GameEvent): string | undefined {
  if (ev.kind === 'damage') return te.on === 'dealt_damage' ? ev.toObj?.iid : ev.source.iid;
  return 'obj' in ev ? ev.obj?.iid : undefined;
}

/** Does a trigger event speak of "that creature" / "it" (the objects its delayed trigger was made about)? */
function aboutThat(te: Delayed['event']): boolean {
  if (te.on === 'any_of') return te.events.some(aboutThat);
  const what = 'what' in te && te.what && typeof te.what === 'object' ? te.what : null;
  return !!what && (what.quantifier === 'that' || what.quantifier === 'one_of_those');
}

/** When a delayed trigger that repeats, or lasts only so long, stops (603.7c): its duration, "this turn" when none was written down. */
function delayedEnds(dl: Delayed, at: OverlayEvent, table: TableState): boolean {
  if (!dl.repeats && !dl.until) return false;
  const until = dl.until ?? 'end_of_turn';
  switch (at.type) {
    case 'cleanup':
      if (until === 'end_of_turn' || until === 'this_combat') return true;
      return until === 'until_end_of_your_next_turn' && at.seat === dl.controller && (at.turn ?? table.turn) > dl.turn;
    case 'end_combat': return until === 'this_combat';
    case 'turn_started': return until === 'until_your_next_turn' && at.seat === dl.controller;
    default: return false;
  }
}

/** Is this event the moment a delayed trigger waits for? "The next end step" is never the one it was made in. */
function delayedMatches(dl: Delayed, ev: GameEvent, table: TableState, overlay: RulesOverlay): boolean {
  const te = dl.event;
  if (te.on === 'step') {
    if (ev.kind !== 'step' || STEP_OF[te.step] !== ev.step) return false;
    // (500.8: with additional combat phases the turn goes back from the second main phase, or the end of combat, into
    // combat: a step from combat to the second main phase that begins after this was made there is later, whatever its place.)
    const again = (x: string | undefined) => STEP_ORDER.indexOf(x ?? '') >= STEP_ORDER.indexOf('beginning_of_combat') && STEP_ORDER.indexOf(x ?? '') <= STEP_ORDER.indexOf('main2');
    const later = table.turn > dl.turn || (table.turn === dl.turn && (STEP_ORDER.indexOf(ev.step) > STEP_ORDER.indexOf(dl.step ?? '') || (again(ev.step) && again(dl.step))));
    if (!later) return false;
    switch (te.whose) {
      case 'next': case 'each': return true;
      case 'your': case 'your_next': return ev.activeSeat === dl.controller;
      // 'that_turn': the extra turn the same effect made (500.7: another made since comes before it); one with no number
      // kept is a later turn of its controller, never the one it was made in.
      case 'that_turn': return dl.extraTurn !== undefined ? overlay.extraTurnNow === dl.extraTurn : ev.activeSeat === dl.controller && table.turn > dl.turn;
      case 'opponent': return ev.activeSeat !== dl.controller;
      default: return false;
    }
  }
  if (matches(te, ev, { iid: dl.source ?? '', controller: dl.controller, ...(dl.player !== undefined ? { thatPlayer: dl.player } : {}) }) !== true) return false;
  // 603.7b: "whenever THAT creature deals combat damage this turn" is about the objects the effect named, no others.
  if (aboutThat(te)) { const s = subjectOf(te, ev); return s !== undefined && dl.objects.includes(s); }
  return true;
}

/** Detect triggers for one batch of events and add the batch to the turn's memory. */
/** 603.8: the state triggers whose state is so on this board (the caller leaves out the ones already waiting or on the stack). */
export function stateTriggers(view: EngineView, behaviourOf: BehaviourOf): Triggered[] {
  const { table, overlay } = view;
  const ls = grantedListeners(view, behaviourOf, listenersOf(table, behaviourOf)).filter((l) => l.behaviour?.faces.some((f) => f.abilities.some((a) => a.kind === 'triggered' && a.event.on === 'state')));
  if (!ls.length) return [];
  const infoOf = charsFor(view, behaviourOf), memory = memoryFor(overlay.memory, table.turn);
  return detectTriggers([{ kind: 'state' }], [], ls, {
    condition: (c, l) => evalCondition(c, { table, overlay, controller: l.controller, sourceIid: l.iid, memory, infoOf, ...(l.cast ? { cast: l.cast } : {}) }),
  }).triggered;
}

/**
 * 603.4 with 603.12: "When you do, if …, [effect]" triggers only when the condition holds right after the action, on the
 * table as it is then. (A condition the engine can't judge here stays with the ability: it is checked as it resolves.)
 */
export function reflexiveHolds(view: EngineView, behaviourOf: BehaviourOf, t: Triggered): boolean {
  const a = t.behaviour.faces[t.face]?.abilities[t.index];
  const only = a?.kind === 'triggered' && a.effects.length === 1 ? a.effects[0] : undefined;
  if (only?.kind !== 'if' || only.else?.length) return true;
  const { table, overlay } = view;
  return evalCondition(only.condition, { table, overlay, controller: t.controller, sourceIid: t.sourceIid, context: withReturned(table, t.context), memory: memoryFor(overlay.memory, table.turn), infoOf: charsFor(view, behaviourOf) }) !== false;
}

/** Is a listener one of the permanents a "triggers an additional time" effect names? As it is, or as it last was when the event is its own leaving. */
const doublesWith = (infoOf: ((iid: string) => ObjInfo | null) | undefined): NonNullable<DetectOptions['doubles']> => (f, l, by, ev) => {
  const o = 'obj' in ev && ev.obj?.iid === l.iid && ev.obj.typeLine ? ev.obj : infoOf?.(l.iid);
  return o ? covers(f, o, { sourceIid: by.iid, controller: by.controller, attachedTo: by.attachedTo }) : null;
};

/** `timesTriggered` on this board, for an ability of the permanent `iid` that no record carries (ward, evoke, offspring, squad, gift). `stopped`: the line that says why it doesn't trigger. */
export function timesOnBoard(view: EngineView, behaviourOf: BehaviourOf, ev: GameEvent, iid: string, controller: SeatId): { times: number; stopped?: string } {
  const all = grantedListeners(view, behaviourOf, listenersOf(view.table, behaviourOf));
  const me = all.find((l) => l.zone === 'battlefield' && l.iid === iid) ?? { iid, controller, zone: 'battlefield' as const, behaviour: null };
  const { table, overlay } = view, infoOf = charsFor(view, behaviourOf), memory = memoryFor(overlay.memory, table.turn);
  const r = timesTriggered(ev, { ...me, controller }, all, { doubles: doublesWith(infoOf), condition: (c, l) => evalCondition(c, { table, overlay, controller: l.controller, sourceIid: l.iid, memory, infoOf }) });
  return { times: r.times, ...(r.stopper ? { stopped: `${r.stopper.behaviour?.name ?? 'A static ability'} stops ${publicName(view.table, iid)}'s triggered ability` } : {}) };
}

export function detectAndRemember(
  view: EngineView, events: GameEvent[], lookBack: Listener[], lookForward: Listener[], spellOrBehaviour?: Listener | BehaviourOf, behaviourOf?: BehaviourOf,
  /** Delayed triggers this very batch created, by id: they don't see the batch's events older than this (603.7a). */ since?: Map<string, number>,
  lookBackAt?: (step: number) => Listener[] | null,
  /** The board right after instruction `step` of the resolution, when later ones changed it (603.4). */
  boardAfter?: (step: number) => EngineView | null,
): Detected {
  const { table, overlay } = view;
  const spell = typeof spellOrBehaviour === 'function' ? undefined : spellOrBehaviour;
  const bOf = typeof spellOrBehaviour === 'function' ? spellOrBehaviour : behaviourOf;
  const infoOf = bOf ? charsFor(view, bOf) : undefined;
  const memory = memoryFor(overlay.memory, table.turn);
  const d = detectTriggers(events, lookBack, lookForward, {
    memory,
    ...(lookBackAt ? { lookBackAt } : {}),
    spell,
    entered: (l) => l.entered ?? (l.zone === 'battlefield' ? overlay.entered?.[l.iid]?.seq : undefined) ?? 0,
    // (Back on the battlefield already as this triggers, exiled and returned at once: a new object, 400.7.)
    // (603.4: as the event happens: what a later instruction of the same resolution did doesn't count.)
    condition: (c, l, context, ev) => {
      const step = ev && boardAfter ? stepOf(ev) : undefined;
      const at = step !== undefined ? boardAfter!(step) : null;
      return evalCondition(c, { table: at?.table ?? table, overlay: at?.overlay ?? overlay, controller: l.controller, sourceIid: l.iid, context: withReturned(at?.table ?? table, context), memory, infoOf: at && bOf ? charsFor(at, bOf) : infoOf, ...(l.cast ? { cast: l.cast } : {}) });
    },
    amount: (a, l) => evalAmount(a, { table, overlay, controller: l.controller, sourceIid: l.iid, memory, infoOf }),
    // As it last was on the battlefield when the event is its own leaving (603.10a); else as it is now.
    doubles: doublesWith(infoOf),
  });
  let next = applyOverlay(overlay, { type: 'memory', memory: remember(memory, events, d, table.turn) });
  // 607.2a: a permanent that exiled cards with its own ability left the battlefield: its triggers from that
  // moment are told which cards it held ("return the exiled card"): the link is to that object (400.7).
  // An ability of it already on the stack still finds them (last known information); a permanent that enters
  // with that id is a new object and starts with none.
  for (const ev of events) {
    if ((ev.kind !== 'leaves' && ev.kind !== 'enters') || !ev.obj.iid) continue;
    const held = Object.entries(next.exiledWith ?? {}).filter(([, s]) => s === ev.obj.iid).map(([x]) => x);
    if (ev.kind === 'enters') {
      if (held.length) next = applyOverlay(next, { type: 'exiled_with', source: ev.obj.iid });
      // (Cards exiled as a cost of the spell it was: those are its own, 607.2.)
      const paid = (next.castOf?.[ev.obj.iid]?.costExiled ?? []).filter((x) => table.players.some((p) => p.zones.exile.includes(x)));
      if (paid.length) next = applyOverlay(next, { type: 'exiled_with', source: ev.obj.iid, iids: paid });
      // Hideaway (702.75): the card the old object hid stays exiled face down; the new one has none.
      if (next.hidden?.[ev.obj.iid]) next = applyOverlay(next, { type: 'hidden', source: ev.obj.iid, iid: null });
      continue;
    }
    // (Told even when it held nothing: a flickered permanent keeps its id, and the new object's cards aren't the old one's.)
    for (const t of d.triggered) if (t.sourceIid === ev.obj.iid && (t.event.kind === 'leaves' || t.event.kind === 'dies' || t.event.kind === 'sacrificed' || t.event.kind === 'to_graveyard')) t.context = { ...t.context, exiledWith: held };
  }
  // Delayed triggers (603.7): made earlier by an effect; each triggers once at its moment.
  const fired: Triggered[] = [];
  for (const dl of overlay.delayed ?? []) {
    if (dl.bindCreated) continue;
    // A repeating one ("whenever … this turn") triggers for every such event; the others once.
    const made = since?.get(dl.id);
    const hits = events.filter((e) => (made === undefined || (ageOf(e) ?? made) >= made) && delayedMatches(dl, e, table, overlay));
    if (!hits.length) continue;
    const behaviour = { oracleId: `delayed:${dl.id}`, name: `${dl.sourceName} (${dl.label ?? 'delayed'})`, source: 'reader', version: 1, schema: 1,
      faces: [{ name: `${dl.sourceName} (${dl.label ?? 'delayed'})`, abilities: [{ kind: 'triggered', event: dl.event, effects: dl.effects }] }] } as unknown as CardBehaviour;
    // 603.2c: "one or more …", and all the damage of one moment, are one event here as in a card's own ability.
    const batches = new Map<string, GameEvent[]>();
    hits.forEach((e, k) => { const te = dl.event.on === 'any_of' ? dl.event.events.find((x) => delayedMatches({ ...dl, event: x }, e, table, overlay)) ?? dl.event : dl.event, key = batchIn(te, e)?.key ?? `each${k}`; batches.set(key, [...(batches.get(key) ?? []), e]); });
    for (const evs of dl.repeats ? batches.values() : [...batches.values()].slice(0, 1)) {
      const ev = evs[0];
      // "It" stays the objects the effect named; "that much" / "that player" come from the event.
      const from = ev.kind === 'step' ? {} : contextOf(ev);
      if (evs.length > 1) from.amount = ev.kind === 'damage' && batchIn(dl.event, ev)?.sum !== false ? evs.reduce((n, e) => n + (contextOf(e).amount ?? 0), 0) : evs.length;
      fired.push({ sourceIid: dl.source ?? '', controller: dl.controller, behaviour, face: 0, index: 0, event: ev, copy: 0,
        context: { player: dl.repeats && from.player !== undefined ? from.player : dl.controller, ...(from.amount !== undefined ? { amount: from.amount } : {}), ...(dl.objects.length ? { iid: dl.objects[0], iids: dl.objects } : {}), ...(from.lki && from.iid === dl.objects[0] && !dl.repeats ? { lki: from.lki } : {}), ...(ev.kind === 'cast' ? { ...(from.castIid ? { castIid: from.castIid } : {}), ...(from.stackId ? { stackId: from.stackId } : {}) } : {}), ...(dl.held ? { exiledWith: dl.held } : {}), ...(dl.player !== undefined ? { aboutPlayer: dl.player } : {}), ...(dl.sourceLeft ? { srcLki: dl.sourceLeft.lki, srcLeft: dl.sourceLeft } : {}) }, caveats: [] });
    }
    if (!dl.repeats) next = applyOverlay(next, { type: 'delayed_remove', id: dl.id });
  }
  // 400.7: a permanent that left the battlefield is a new object: delayed triggers about it as a permanent
  // ("sacrifice it at the beginning of the next end step") no longer find it, even if it comes back. One that
  // still does something else is kept (Fortune: "exile … up to one creature that saddled it").
  const leftNow = events.flatMap((e) => (e.kind === 'leaves' && e.obj.iid ? [e.obj.iid] : []));
  if (leftNow.length) next = applyOverlay(next, { type: 'delayed_forget', iids: leftNow });
  // The monarch, the initiative and dungeon rooms (724, 725, 309.4c): triggers no card carries.
  fired.push(...inherentTriggers(table, events));
  return { overlay: next, triggered: [...d.triggered, ...fired], unsure: d.unsure, ...(d.stopped?.length ? { stopped: d.stopped } : {}) };
}

/**
 * Apply what a resolution (or a cost, or a player's action) produced, then
 * settle the game: SBAs until none apply, collecting triggers throughout.
 */
export function settle(
  view: EngineView, tableEvents: TableEvent[], overlayEvents: OverlayEvent[], behaviourOf: BehaviourOf,
  options: {
    eliminated?: SeatId[]; extraEvents?: GameEvent[]; keywordsOf?: (iid: string) => string[]; choose?: (q: Question) => Answer; copies?: { defId: string; seat: SeatId; exceptions: CopyExceptions; cast?: import('@/game/types').CastInfo; attachTo?: string }[];
    /** The permanent whose ability is resolving: tokens it makes and cards it exiles are noted as "created with" / "exiled with" it, when its text speaks of them. */
    by?: string | null;
    /** These events are a move the players made by hand (the engine doesn't hold it back). */
    byHand?: boolean;
    /** A spell or ability is still resolving: no state-based actions until it has finished (704.3, 704.4). */
    midResolution?: boolean;
    /** Commanders that got to a graveyard or exile while those checks were waiting (704.6d looks at them now), and `draw:<seat>`: that player drew from an empty library then (704.5b). */
    unchecked?: string[];
    /** A cost paid while a spell or ability is being cast or activated: no state-based actions yet (704.3, 117.5). */
    noSba?: boolean;
    /** The random source for a library shuffled by a replacement effect. */
    rng?: Rng;
  } = {},
): Settled {
  const out: Settled = { ...view, triggered: [], sba: [], pendingSba: [], unsure: [], lost: [], notes: [], happened: [] };
  let isFirstBatch = true;
  const batch = (events: TableEvent[], overlayEv: OverlayEvent[], extra: GameEvent[] = [], oneEvent = false) => {
    const before = out.table;
    const seqBefore = out.overlay.seq;
    const withOverlayEvents = (evs: OverlayEvent[]) => {
      let o = evs.reduce(applyOverlay, out.overlay);
      // 603.7c: "whenever … this turn" delayed triggers stop when their time ends (cleanup, end of combat, your next turn).
      for (const e of evs) for (const dl of o.delayed ?? []) if (delayedEnds(dl, e, out.table)) o = applyOverlay(o, { type: 'delayed_remove', id: dl.id });
      return o;
    };
    let overlay = withOverlayEvents(overlayEv);
    let overlayDone = overlayEv; // (as finally applied: about every token a doubler made)
    // 614.8: what replaces a destruction: regeneration, umbra armor, a shield counter.
    const saved = replaceDestruction(events, { table: out.table, overlay }, out.notes, behaviourOf, options.choose);
    events = saved.events;
    for (const e of saved.overlayEvents) overlay = applyOverlay(overlay, e);
    // 614: replacement effects rewrite the events before they happen.
    const overlayOut: OverlayEvent[] = [];
    const rctx = { view: { table: asResolutionKnows(out.table, events), overlay }, behaviourOf, choose: options.choose, notes: out.notes, overlayOut, shuffles: [] as SeatId[], ...(options.rng ? { rng: options.rng } : {}),
      ...(overlayEv.some((e) => stepOf(e) !== undefined && e.type === 'effect') ? { overlayAt: overlaysByStep(overlayEv, overlay, withOverlayEvents) } : {}) };
    // The goldfish (solo table) isn't a seat: its life and poison live beside the table.
    const origins: number[] = [];
    let fish = replaceEvents(events, rctx, origins);
    const toFish = (e: TableEvent) => e.seat === GOLDFISH || (e.type === 'commander_damage' && e.to === GOLDFISH);
    // 608.2c: "they gain haste", "put a counter on it": every token the creation made, a doubler's included.
    // "You may cast one of the cards milled this way": wherever a replacement sent them instead of the graveyard (614.6), those are the cards.
    const lands: Record<string, string> = {};
    for (const e of fish) if (e.type === 'move') for (const x of e.iids) lands[x] = e.to;
    const granted = overlayEv.map((e): OverlayEvent => {
      if (e.type !== 'may_play' || !e.grant.zone || !e.grant.iids.some((x) => lands[x] && lands[x] !== e.grant.zone)) return e;
      const to = [...new Set(e.grant.iids.map((x) => lands[x] ?? e.grant.zone))];
      return to.length === 1 && (to[0] === 'exile' || to[0] === 'graveyard') ? { ...e, grant: { ...e.grant, zone: to[0] } } : e;
    });
    if (granted.some((e, k) => e !== overlayEv[k])) {
      overlayDone = granted;
      overlay = withOverlayEvents(granted);
      for (const e of saved.overlayEvents) overlay = applyOverlay(overlay, e);
    }
    const minted = mintedMap(events, fish, origins, out.table.nextIid, toFish, out.table.hiddenIds && fish.some((e) => e.type === 'move' && (e.to === 'hand' || e.to === 'library'))
      ? (k) => tableIf(out.table, fish.slice(0, k).filter((e) => !toFish(e) && (e.type === 'move' || e.type === 'token_create' || e.type === 'copy')), out.overlay, out.overlay.memory, behaviourOf).nextIid : undefined);
    if (minted) {
      fish = fish.flatMap((e) => eventsForMinted(e, minted));
      extra = extra.map((e) => withMinted(e, minted));
      overlayDone = granted.flatMap((e) => eventsForMinted(e, minted));
      overlay = withOverlayEvents(overlayDone);
      for (const e of saved.overlayEvents) overlay = applyOverlay(overlay, e);
    }
    // Skullbriar (counters_remain): its own move keeps its counters (not to a hand or library).
    const keeps = (iid: string) => {
      const c = out.table.cards[iid];
      // (400.7, 113.10, 708.2a: one that lost its abilities where it was, or was face down there, has no such ability.)
      return !!c && !c.faceDown && !!recordNow({ table: out.table, overlay }, behaviourOf, iid)?.faces[c.faceIndex]?.abilities.some((a) => a.kind === 'static' && a.effect.kind === 'counters_remain');
    };
    const replaced0 = fish.filter((e) => !toFish(e)).flatMap((e): TableEvent[] => {
      // "Your life total can't change", "players can't gain life" (119.7-8): the life event doesn't happen.
      if (e.type === 'life' && e.delta !== 0) {
        const rule = playerCant({ table: out.table, overlay }, behaviourOf, e.seat, ['life_change', e.delta > 0 ? 'gain_life' : 'lose_life']);
        if (rule) { out.notes.push(`${out.table.players[e.seat]?.name}'s life total ${e.delta > 0 ? "can't go up" : "can't go down"} (${ruleSource({ table: out.table, overlay }, rule)})`); return []; }
      }
      // "You can't lose the game" (104.3): the loss doesn't happen (conceding always does, 104.3a).
      if (e.type === 'player_lost' && e.reason !== 'conceded' && playerCant({ table: out.table, overlay }, behaviourOf, e.seat, ['lose'])) return [];
      // "As this is turned face up, put five +1/+1 counters on it" (614.1c): with the turning, by any route
      // (its own morph cost, or an effect that turns it face up).
      if (e.type === 'flip' && e.faceDown === false) {
        const more: TableEvent[] = [];
        // Asked of the permanent as it would be face up: with no abilities then (an Aura on it takes them), there is no such
        // replacement. (By analogy with 614.12, which says so for entering: no rule states it for turning face up.)
        // (One that returned face down in these very events is on the battlefield only after them.)
        const came = out.table.players.some((p) => p.zones.battlefield.includes(e.iid)) ? [] : fish.slice(0, fish.indexOf(e)).filter((x) => x.type === 'move' && x.iids.includes(e.iid));
        const up = out.table.cards[e.iid] ? [...came, e].reduce((t, x) => apply(t, x), out.table) : out.table;
        for (const { ability: a } of abilitiesNow({ table: up, overlay }, behaviourOf, e.iid)) {
          if (a.kind !== 'replacement' || a.effect.kind !== 'turned_face_up_with_counters') continue;
          const barred = countersBarred({ table: out.table, overlay }, behaviourOf, e.iid, a.effect.counter, { as: () => charsFor({ table: up, overlay }, behaviourOf)(e.iid) });
          if (barred) { out.notes.push(`${publicName(up, e.iid, 'That permanent')} can't have ${a.effect.counter} counters put on it (${ruleSource({ table: out.table, overlay }, barred)})`); continue; }
          if (typeof a.effect.amount === 'number') more.push({ type: 'counter', seat: e.seat, iid: e.iid, kind: a.effect.counter, delta: a.effect.amount });
          else out.notes.push(`${publicName(up, e.iid, 'That permanent')}: put the ${a.effect.counter} counters it gets as it is turned face up on it by hand`);
        }
        if (more.length) return [e, ...more];
      }
      // 704.6c: 21 commander damage loses the game at the next state-based check, like 0 life, not as it is dealt: their
      // creatures killed by the same damage die in that check too, and the loss is said (nor while they can't lose).
      if (e.type === 'commander_damage' && e.delta > 0) return [{ ...e, noLoss: true }];
      if (e.type !== 'move' || e.to === 'hand' || e.to === 'library' || !e.iids.some(keeps)) return [e];
      return e.iids.map((iid, i) => ({ ...e, iids: [iid], ...(e.positions ? { positions: [e.positions[i] ?? null] } : {}), ...(keeps(iid) ? { keepCounters: true } : {}) }));
    });
    // 303.4g: an Aura with nothing to enchant doesn't enter.
    const replaced = options.byHand ? replaced0 : withoutFollowUps(events, aurasStayPut(replaced0, { table: out.table, overlay }, behaviourOf, out.notes), out.table);
    fillMarks(replaced);
    const fishLife: GameEvent[] = [];
    for (const e of fish) {
      if (e.type === 'commander_damage' && e.to === GOLDFISH) overlay = applyOverlay(overlay, { type: 'commander_damage', to: GOLDFISH, commander: e.commander, amount: e.delta });
      if (e.seat !== GOLDFISH) continue;
      if (e.type === 'life' && e.delta) { overlay = applyOverlay(overlay, { type: 'goldfish', life: e.delta }); fishLife.push({ kind: 'life', seat: GOLDFISH, delta: e.delta }); }
      if (e.type === 'poison' && e.delta) {
        overlay = applyOverlay(overlay, { type: 'goldfish', poison: e.delta });
        if (e.delta > 0) fishLife.push({ kind: 'player_counter_placed', seat: GOLDFISH, counter: 'poison', amount: e.delta, by: out.table.activeSeat });
      }
    }
    const known = overlay;
    const first = applyTableEvents(out.table, replaced, overlay, overlay.memory, behaviourOf, oneEvent, (n) => asItEnters(known, overlayDone, n));
    // How things entered (tapped, with counters): part of the same event (614.1c).
    const entered = first.happened.flatMap((e) => (e.kind === 'enters' && e.obj.iid ? [e.obj.iid] : []));
    const castOf = Object.fromEntries(replaced.flatMap((ev) => (ev.type === 'move' && ev.cast && ev.to === 'battlefield' ? ev.iids.map((iid) => [iid, ev.cast!]) : [])));
    // 707.10, 707.10f: the token a copy of a permanent spell became has the copy's X, and a copied Aura spell's token
    // enters attached to the copy's target (303.4a), not to a new choice.
    const attachTo: Record<string, string> = {};
    for (const m of options.copies ?? []) {
      if (!m.cast && !m.attachTo) continue;
      for (const e of first.happened) {
        if (e.kind !== 'enters' || !e.obj.iid || !e.obj.isToken || first.table.cards[e.obj.iid]?.defId !== m.defId || first.table.cards[e.obj.iid]?.controller !== m.seat) continue;
        if (m.cast) castOf[e.obj.iid] = m.cast;
        if (m.attachTo) attachTo[e.obj.iid] = m.attachTo;
      }
    }
    // 107.3m: a permanent that came back from a graveyard, exile or a library wasn't cast: its X is 0. A token neither.
    const notCast = first.happened.flatMap((e) => (e.kind === 'enters' && e.obj.iid && !castOf[e.obj.iid] && (e.from === 'graveyard' || e.from === 'exile' || e.from === 'library' || (e.from === null && e.obj.isToken)) ? [e.obj.iid] : []));
    // 110.2a, 614.12: put onto the battlefield under a player's control, it enters under that control: that player makes the choices,
    // and puts the counters on it ("whenever you put one or more +1/+1 counters on a creature"). The table says so once it has entered.
    const under = entered.reduce((t, iid) => { const c = overlay.effects?.findLast((e) => e.kind === 'control' && e.entered && e.iid === iid) as { controller: SeatId } | undefined; return c && t.cards[iid] && t.cards[iid].controller !== c.controller ? { ...t, cards: { ...t.cards, [iid]: { ...t.cards[iid], controller: c.controller } } } : t; }, first.table);
    const cameAt = new Map(first.happened.flatMap((e) => (e.kind === 'enters' && e.obj.iid ? [[e.obj.iid, stepOf(e)] as const] : [])));
    const steps = [...cameAt.values()], asEntering = asItEnters(overlay, overlayDone, steps.some((n) => n === undefined) || !steps.length ? undefined : Math.max(...(steps as number[])));
    const entry = entered.length ? [...entryEvents(entered, { ...rctx, view: { table: under, overlay: asEntering }, castOf, notCast, attachTo, extraLoyalty: replaced.flatMap((ev) => (ev.type === 'counter' && ev.kind === 'loyalty' && ev.delta > 0 && entered.includes(ev.iid) ? [ev.iid] : [])) })] : [];
    // 715.3a: as a Saga enters, its controller puts a lore counter on it.
    for (const iid of entered) if (worksAsSaga({ table: first.table, overlay }, behaviourOf, iid)) entry.push({ type: 'counter', seat: under.cards[iid].controller, iid, kind: 'lore', delta: 1 });
    for (const e of overlayOut) overlay = applyOverlay(overlay, e);
    const applied = overlayOut.length;
    // A delayed trigger about tokens this resolution made ("sacrifice it at the next end step").
    for (const dl of overlay.delayed ?? []) {
      if (!dl.bindCreated) continue;
      const made = first.happened.flatMap((e) => (e.kind === 'enters' && e.obj.iid && e.obj.isToken && e.obj.controller === dl.controller ? [e.obj.iid] : []));
      overlay = applyOverlay(overlay, { type: 'delayed_bind', id: dl.id, iids: made });
    }
    // Token copies (707.2): the copy's "except …" values, for tokens of that card this batch made.
    overlay = copiesExcept(first.table, first.happened, options.copies, overlay);
    // "Tokens created with this" / "cards exiled with this": noted on the token or card (it forgets when it moves on).
    const by = isFirstBatch && options.by && out.table.cards[options.by] ? options.by : null;
    const marks = by ? madeWith(first.table, by, first.happened, replaced, events, recordNow({ table: before, overlay: out.overlay }, behaviourOf, by)) : [];
    // 400.7, 607.2a: a permanent that enters with an id seen before is a new object: the cards its old self exiled aren't "exiled with" it.
    if (entered.length) for (const p of first.table.players) for (const iid of p.zones.exile) {
      const host = first.table.cards[iid]?.chosen?.exiledWith;
      if (host && entered.includes(host) && !marks.some((m) => m.type === 'choose' && m.iid === iid && m.key === 'exiledWith')) marks.push({ type: 'choose', seat: first.table.cards[iid].owner, iid, key: 'exiledWith', value: null });
    }
    // The tokens of a permanent that left stay its own ("destroy all tokens created with this", as it leaves): said with which object
    // it was, so one that comes back with its id doesn't take them for the ones it makes.
    const makers = new Map(first.happened.flatMap((e) => (e.kind === 'leaves' && e.obj.iid ? [[e.obj.iid, objectKey(e.obj.iid, e.obj)] as const] : [])));
    if (makers.size) for (const p of first.table.players) for (const iid of p.zones.battlefield) {
      const to = makers.get(first.table.cards[iid]?.chosen?.createdWith ?? '');
      if (to && !first.table.cards[iid].chosen?.makerLeft) marks.push({ type: 'choose', seat: first.table.cards[iid].controller, iid, key: 'makerLeft', value: to });
    }
    const second = entry.length || marks.length
      ? applyTableEvents(first.table, [...marks, ...(entry.length ? replaceEvents(entry, { ...rctx, view: { table: under, overlay: asItEnters(overlay, overlayDone, steps.some((n) => n === undefined) || !steps.length ? undefined : Math.max(...(steps as number[]))) }, entering: entered }) : [])], overlay, overlay.memory, behaviourOf)
      : { table: first.table, happened: [] };
    // (What replaced the counters and life of entering has more to do.)
    for (const e of overlayOut.slice(applied)) overlay = applyOverlay(overlay, e);
    out.notes.push(...wouldReplace([...first.happened, ...second.happened], { table: before, overlay }, behaviourOf));
    // 614.1d, 614.6: told to enter tapped, and something has it enter untapped: it never was tapped, so neither is said.
    for (const e of entry) if (e.type === 'tap' && !e.tapped) for (const iid of e.iids) neverTapped(iid);
    isFirstBatch = false;
    let table = second.table;
    // What entered is described as it is once it has entered (614.1c: tapped, with its counters). The counters it
    // enters with were put on it (122.6): "whenever counters are put on" abilities see them.
    const asEntered = (e: GameEvent): GameEvent => {
      // 708.2a: face down as what the effect said ("artifact creatures", "a Forest land"): that is what enters.
      const set = e.kind === 'enters' && e.obj.iid && e.obj.faceDown ? faceDownTypeLine(overlay.effects, e.obj.iid) : null;
      if (set && e.kind === 'enters') e = { ...e, obj: { ...e.obj, typeLine: set } };
      if (e.kind !== 'enters' || !e.obj.iid || !entry.length) return e;
      const c = table.cards[e.obj.iid];
      return c && table.players.some((p) => p.zones.battlefield.includes(e.obj.iid!)) ? { ...e, obj: { ...e.obj, tapped: c.tapped, counters: c.counters } } : e;
    };
    const happened = [...first.happened.map(asEntered), ...second.happened.filter((e) => e.kind === 'life' || e.kind === 'counter_placed'
      // 702.82a: what a permanent devoured as it entered was sacrificed (it left the battlefield, a creature died).
      || ((e.kind === 'leaves' || e.kind === 'sacrificed' || e.kind === 'dies' || e.kind === 'to_graveyard') && entry.some((x) => x.type === 'move' && !!x.sacrifice))), ...fishLife];
    const [on, fromExile, fromYard] = movedOn(before, table, replaced, overlay);
    overlay = pruneOverlay(newObjects(overlay, on, fromExile, out.overlay, fromYard), table);
    overlay = sourcesLeft(overlay, new Set(happened.flatMap((e) => (e.kind === 'leaves' && e.obj.iid ? [e.obj.iid] : []))), seqBefore);
    const arrived = happened.flatMap((e) => (e.kind === 'enters' && e.obj.iid ? [e.obj.iid] : []));
    // 400.7: on the battlefield before, moved off and back in this batch (a flicker): a new object. Forgotten
    // before controllers are put in line, so a control effect on the old object doesn't pull the new one back.
    const wasHere = new Set(before.players.flatMap((p) => p.zones.battlefield));
    const left = new Set(replaced.flatMap((e) => (e.type === 'move' && e.to !== 'battlefield' ? e.iids : [])));
    const flickered = new Set(arrived.filter((iid) => wasHere.has(iid) && left.has(iid)));
    if (flickered.size) {
      overlay = forgetObjects(overlay, flickered, seqBefore);
      // What the new object is a copy of was chosen as it entered (707.9), in this very batch: that stays.
      for (const e of overlayOut) if (e.type === 'copy_exceptions' && flickered.has(e.iid)) overlay = applyOverlay(overlay, e);
    }
    // What an effect said a face-down permanent is ends as it is turned face up (708.2, ruling on Yedora, Grave Gardener).
    const shown = (e: { whileFaceDown?: true; iid: string }) => !!e.whileFaceDown && table.cards[e.iid]?.faceDown === false;
    if (overlay.effects?.some(shown)) overlay = { ...overlay, effects: overlay.effects.filter((e) => !shown(e)) };
    // 611.2b, 707.2: a copy "until this Aura leaves the battlefield" whose source is gone: the permanent is what it was
    // before that effect (under a later copy effect that still lasts, only what comes back after it changes).
    for (const c of out.overlay.effects ?? []) {
      if (c.kind !== 'copy' || !lastsWithSource(c) || flickered.has(c.iid) || overlay.effects?.some((e) => e.kind === 'copy' && e.seq === c.seq && e.iid === c.iid) || !table.players.some((p) => p.zones.battlefield.includes(c.iid))) continue;
      const over = overlay.effects?.find((e) => e.kind === 'copy' && e.iid === c.iid && e.seq > c.seq);
      if (over) { overlay = { ...overlay, effects: overlay.effects!.map((e) => (e === over && e.kind === 'copy' ? { ...e, was: c.was, wasExceptions: c.wasExceptions ?? null } : e)) }; continue; }
      table = applyRecorded(table, { type: 'become_copy', seat: table.cards[c.iid].controller, iid: c.iid, of: c.was });
      overlay = applyOverlay(overlay, { type: 'copy_exceptions', iid: c.iid, exceptions: c.wasExceptions ?? null });
    }
    // Layer 2: put the table's controllers in line with control effects (613.1b).
    // One control effect can depend on another ("you control enchanted creature" works for whoever controls the Aura
    // now, 303.4e, 613.8): repeated from the table as it then is until nothing moves. (Bounded: effects that chase each other.)
    let synced = table;
    let chars = charsFor({ table, overlay }, behaviourOf);
    const moved: string[] = [];
    for (let pass = 0; pass < 6; pass++) {
      const from = synced;
      const now: string[] = [];
      for (const iid of from.players.flatMap((p) => p.zones.battlefield)) {
        const want = chars(iid)?.controller;
        if (want === undefined || want === from.cards[iid].controller) continue;
        // 800.4c: the effect that gave it to someone else ended and the player it would go back to has left: it is exiled.
        if (from.players[want]?.lost && from.players.filter((p) => !p.lost).length > 1) { synced = applyRecorded(synced, { type: 'move', seat: from.cards[iid].owner, iids: [iid], to: 'exile' }); continue; }
        synced = applyRecorded(synced, { type: 'control', seat: want, iid, controller: want });
        now.push(iid);
      }
      if (now.length) overlay = applyOverlay(overlay, { type: 'control_changed', iids: now, turn: from.turn, base: Object.fromEntries(now.map((iid) => [iid, from.cards[iid].controller])) });
      for (const iid of now) if (!moved.includes(iid)) moved.push(iid);
      if (synced === from) break;
      chars = charsFor({ table: synced, overlay }, behaviourOf);
    }
    // (What was exiled just now takes what the engine knew of it along: 400.7, whatever comes back is a new object.)
    const outNow = table.players.flatMap((p) => p.zones.battlefield).filter((iid) => !synced.players.some((p) => p.zones.battlefield.includes(iid)));
    if (outNow.length) overlay = pruneOverlay(forgetObjects(overlay, new Set(outNow), overlay.seq), synced);
    // 506.4: an attacker or blocker whose controller changed, or that stopped being a creature (or became a battle), is removed from combat.
    // (508.4: one an effect took and then made an attacker, all in this batch, joined under its new controller: it stays.)
    if (overlay.combat) {
      const fought = new Set(out.overlay.combat?.attackers.map((a) => a.iid)), side = overlay.combat.attackingSeat;
      const joined = new Set(overlay.combat.attackers.filter((a) => !fought.has(a.iid) && synced.cards[a.iid]?.controller === side).map((a) => a.iid));
      const leavers = [...overlay.combat.attackers.map((a) => a.iid), ...Object.keys(overlay.combat.blockers)].filter((iid) => {
        const front = chars(iid)?.typeLine.split(' — ')[0];
        return (moved.includes(iid) && !joined.has(iid)) || (front !== undefined && (!/\bcreature\b/i.test(front) || /\bbattle\b/i.test(front)));
      });
      // … and so is an attacked planeswalker or battle whose controller, or whose protector, changed.
      for (const a of overlay.combat.attackers) {
        const at = a.planeswalker;
        if (at && !a.lost && !leavers.includes(at) && (moved.includes(at) || (before.cards[at] && (before.cards[at].controller !== synced.cards[at]?.controller || before.cards[at].chosen?.protector !== synced.cards[at]?.chosen?.protector)))) leavers.push(at);
      }
      if (leavers.length) overlay = applyOverlay(overlay, { type: 'leave_combat', iids: leavers });
    }
    for (const ev of replaced) if (ev.type === 'move' && ev.cast && ev.to === 'battlefield') for (const iid of ev.iids) overlay = applyOverlay(overlay, { type: 'cast_info', iid, info: ev.cast });
    // 613.7m: permanents that enter at once get timestamps in APNAP order (the active player's first, then turn order;
    // each player's own in the order that player chooses, asked only when it can matter, rules/engine/entryOrder.ts).
    const order = apnap({ activeSeat: table.activeSeat, seats: table.players.map((p) => p.seat) });
    const rank = (iid: string) => { const k = order.indexOf(table.cards[iid]?.controller ?? -1); return k < 0 ? order.length : k; };
    let stamped = arrived.map((iid, k) => ({ iid, k })).sort((a, b) => rank(a.iid) - rank(b.iid) || a.k - b.k).map((x) => x.iid);
    if (options.choose && arrived.length > 1) for (const seat of order) {
      const mine = orderMatters(table, overlay, behaviourOf, stamped.filter((iid) => table.cards[iid]?.controller === seat));
      if (mine.length < 2) continue;
      const names = mine.map((iid) => publicName(table, iid));
      const listed = `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
      const a = options.choose({ kind: 'order_items', seat, items: mine.map((iid, k) => ({ id: iid, label: names[k] })), newest: true, text: `${table.players[seat]?.name}: ${listed} entered at the same time — in which order do they count? (where they disagree, the last one wins, 613.7m)`, ask: askKey('enteredOrder', { cards: { all: names } }) });
      const chosen = Array.isArray(a) ? (a as string[]).filter((x, k, all) => mine.includes(x) && all.indexOf(x) === k) : [];
      if (chosen.length === mine.length) stamped = inChosenOrder(stamped, chosen);
    }
    if (arrived.length) overlay = applyOverlay(overlay, { type: 'entered', iids: stamped, turn: table.turn });
    // 610.3: "exile … until this leaves the battlefield": the source left, so the cards it still holds return right
    // away (no stack, nobody gets priority first), all of them together (610.3d), under their owners' control (610.3c).
    const backNow: TableEvent[] = [];
    for (const dl of overlay.delayed ?? []) {
      if (!dl.atOnce || !happened.some((e) => e.kind === 'leaves' && e.obj.iid && e.obj.iid === dl.source)) continue;
      overlay = applyOverlay(overlay, { type: 'delayed_remove', id: dl.id });
      const back = dl.effects[0];
      const to = back?.kind === 'move' && typeof back.to === 'string' && back.to !== 'library_top' && back.to !== 'library_bottom' ? back.to : 'battlefield';
      for (const iid of dl.objects) if (synced.cards[iid] && synced.players.some((p) => p.zones.exile.includes(iid))) if (to === 'battlefield' && cantEnter(synced, iid)) out.notes.push(cantEnter(synced, iid)!); else backNow.push({ type: 'move', seat: synced.cards[iid].owner, iids: [iid], to: to as ZoneId, ...(to === 'battlefield' ? { put: true } : {}) });
    }
    const since = new Map(overlayEv.flatMap((e) => { const n = e.type === 'delayed_add' ? ageOf(e) : undefined; return n !== undefined && e.type === 'delayed_add' ? [[e.delayed.id, n] as [string, number]] : []; }));
    // 400.7: a permanent as it was before this batch (603.10a) counts its once-a-turn triggers as the object it then was.
    const enteredBefore = out.overlay.entered;
    const listening = (view: EngineView) => grantedListeners(view, behaviourOf, listenersOf(view.table, behaviourOf))
      .map((l) => (l.zone === 'battlefield' && enteredBefore?.[l.iid]?.seq !== overlay.entered?.[l.iid]?.seq ? { ...l, entered: enteredBefore?.[l.iid]?.seq ?? 0 } : l));
    const lookBack = listening({ table: before, overlay: out.overlay });
    // 608.2c, 603.10a: a resolution of several instructions: just before the third one the board is as the first two left it
    // ("all creatures lose all abilities", then "destroy all creatures": no "when this dies" is there any more to trigger).
    const boards = new Map<number, Listener[] | null>();
    const lookBackAt = (step: number): Listener[] | null => {
      if (boards.has(step)) return boards.get(step)!;
      const earlier = (e: object) => (stepOf(e) ?? step) < step;
      const evs = replaced.filter(earlier), notes = overlayDone.filter(earlier);
      let past: Listener[] | null = null;
      if (evs.length || notes.length) {
        let t = evs.reduce(apply, before);
        const o = pruneOverlay(notes.reduce(applyOverlay, out.overlay), t);
        const now = charsFor({ table: t, overlay: o }, behaviourOf);
        for (const iid of t.players.flatMap((p) => p.zones.battlefield)) {
          const c = now(iid)?.controller;
          if (c !== undefined && c !== t.cards[iid].controller) t = apply(t, { type: 'control', seat: c, iid, controller: c });
        }
        past = listening({ table: t, overlay: o });
      }
      boards.set(step, past);
      return past;
    };
    // 603.4: the board right after instruction `step`, for an "if" looked at as its event happens. (How things entered, and
    // what they were cast as or chosen to be, is with them from then on.)
    const later = new Map<number, EngineView | null>();
    const boardAfter = (step: number): EngineView | null => {
      if (!later.has(step)) {
        const soFar = (e: object) => (stepOf(e) ?? step) <= step;
        const evs = replaced.filter(soFar);
        let view: EngineView | null = null;
        if (evs.length < replaced.length) {
          let t = evs.reduce(apply, before);
          const here = new Set(t.players.flatMap((p) => p.zones.battlefield));
          t = { ...t, cards: Object.fromEntries(Object.entries(t.cards).map(([iid, c]) => [iid, here.has(iid) && entered.includes(iid) && synced.cards[iid] ? { ...synced.cards[iid], attachedTo: synced.cards[iid].attachedTo && here.has(synced.cards[iid].attachedTo!) ? synced.cards[iid].attachedTo : null } : c])) };
          const o = overlayDone.filter(soFar).reduce(applyOverlay, out.overlay);
          view = { table: t, overlay: pruneOverlay({ ...o, castOf: overlay.castOf, entered: overlay.entered }, t) };
        }
        later.set(step, view);
      }
      return later.get(step)!;
    };
    // 708.8, 603.6: a face-down permanent turned face up, by whatever route (its own cost, an effect, or by hand):
    // "when this is turned face up" sees it once, as the card it now is.
    for (const e of replaced) {
      if (e.type !== 'flip' || e.faceDown !== false || !out.table.cards[e.iid]?.faceDown || synced.cards[e.iid]?.faceDown !== false) continue;
      // (With everything that applies to it now: an artifact something makes a creature is a creature turned face up, 613.1d.)
      const obj = charsFor({ table: synced, overlay }, behaviourOf)(e.iid) ?? objInfo(synced, e.iid);
      if (!obj || !synced.players.some((p) => p.zones.battlefield.includes(e.iid))) continue;
      extra = [...extra.filter((x) => !(x.kind === 'turned_face_up' && x.obj.iid === e.iid)), { kind: 'turned_face_up', obj }];
    }
    // 603.6a, 614.12: what entered is looked at as it is on the battlefield: with what was chosen for it as it entered, the
    // counters it came with, or as the copy it entered as ("whenever a creature with defender enters").
    const shaped = new Set(entry.flatMap((x) => (x.type === 'choose' || x.type === 'counter' || x.type === 'become_copy' ? [x.iid] : [])));
    if (shaped.size) {
      const now = new Map<number | undefined, ReturnType<typeof charsFor>>();
      happened.forEach((e, k) => {
        if (e.kind !== 'enters' || !e.obj.iid || !shaped.has(e.obj.iid) || synced.cards[e.obj.iid]?.faceDown) return;
        const n = cameAt.get(e.obj.iid);
        if (!now.has(n)) now.set(n, charsFor({ table: synced, overlay: asItEnters(overlay, overlayDone, n) }, behaviourOf));
        const o = now.get(n)!(e.obj.iid);
        if (o) happened[k] = { ...e, obj: { ...e.obj, ...o } };
      });
    }
    const d = detectAndRemember({ table: synced, overlay }, [...extra, ...happened], 
      lookBack, grantedListeners({ table: synced, overlay }, behaviourOf, listenersOf(synced, behaviourOf)), behaviourOf, undefined, since, lookBackAt, boardAfter);
    out.table = synced;
    out.overlay = d.overlay;
    // 702.131b: ascend. "Any time you control ten or more permanents": no stack, checked like a state-based action.
    for (const seat of ascended({ table: out.table, overlay: out.overlay }, behaviourOf)) {
      out.overlay = applyOverlay(out.overlay, { type: 'city_blessing', seat });
      out.notes.push(`${out.table.players[seat]?.name} has the city's blessing for the rest of the game (ascend, 702.131b)`);
    }
    out.triggered.push(...d.triggered);
    out.unsure.push(...d.unsure);
    if (d.stopped) out.notes.push(...d.stopped);
    out.happened.push(...extra, ...happened);
    if (backNow.length) batch(backNow, []);
    // "Shuffle it into its owner's library instead" (614.6): the card is there now; each library once.
    const mix = [...new Set(rctx.shuffles)].map((seat) => shuffleEvent(out.table, seat, options.rng));
    if (mix.length) batch(mix, []);
  };

  // 715.3c: as the active player's precombat main phase begins, a lore counter goes on each Saga they control
  // that has a chapter ability (one that lost them, or is no Saga now, stays at its count).
  const main1 = (options.extraEvents ?? []).find((e) => e.kind === 'step' && e.step === 'main1');
  const lore: TableEvent[] = main1 && main1.kind === 'step'
    ? view.table.players.flatMap((p) => p.zones.battlefield).filter((iid) => view.table.cards[iid]?.controller === main1.activeSeat && isSaga(view.table, iid) && finalChapter(view, behaviourOf, iid) !== 0)
      .map((iid) => ({ type: 'counter' as const, seat: main1.activeSeat, iid, kind: 'lore', delta: 1, turnBased: true as const }))
    : [];
  batch([...tableEvents, ...lore], overlayEvents, options.extraEvents);
  // 726.4 / 727.4: a monarch (or the player with the initiative) who left in these very events (a concession) hands it over at the same time.
  const handedNow = handOverDesignations(view.table, out.table);
  if (handedNow.length) batch(handedNow, [], handedNow.flatMap((e) => (e.type === 'designation' ? [{ kind: 'keyword_action' as const, seat: e.seat, name: e.which }] : [])));
  // 800.4a: a player who left (conceded, or lost) takes their things along at once, before the next state-based
  // check (an Aura left on nothing goes in the same step). Not when that ends the game (104.2a: the board stays).
  const departed = new Set<SeatId>();
  const depart = () => {
    const now = out.table.players.filter((p) => p.lost && !view.table.players[p.seat].lost && !departed.has(p.seat)).map((p) => p.seat);
    if (!now.length || out.table.players.filter((p) => !p.lost).length <= 1) return;
    for (const seat of now) departed.add(seat);
    const before: EngineView = { table: out.table, overlay: out.overlay };
    const returns = leaveGame(out, now);
    const left = leftWith(before, out.table, behaviourOf);
    if (left.length) {
      const ears = (v: EngineView) => grantedListeners(v, behaviourOf, listenersOf(v.table, behaviourOf));
      const view = { table: out.table, overlay: out.overlay };
      const d = detectAndRemember(view, left, ears(before), ears(view), behaviourOf);
      out.overlay = d.overlay;
      out.triggered.push(...d.triggered);
      out.unsure.push(...d.unsure);
      if (d.stopped) out.notes.push(...d.stopped);
      out.happened.push(...left);
    }
    if (returns.length) batch(returns, []);
  };
  depart();
  // 303.4f: an Aura with "enchant player" on the battlefield attached to no player (it wasn't cast): its controller chooses one.
  enchantPlayers(out, behaviourOf, options.choose);
  // 704.3: check, perform all at once, repeat until none apply.
  const declined = new Set<string>();
  const previous: TableState = !options.unchecked?.length ? view.table : { ...view.table, players: view.table.players.map((p) => ({ ...p, ...(options.unchecked!.includes(`draw:${p.seat}`) ? { failedDraws: (p.failedDraws ?? 1) - 1 } : {}), zones: { ...p.zones, graveyard: p.zones.graveyard.filter((x) => !options.unchecked!.includes(x)), exile: p.zones.exile.filter((x) => !options.unchecked!.includes(x)) } })) };
  for (let guard = 0; guard < (options.midResolution || options.noSba ? 0 : 50); guard++) {
    tick('state-based actions');
    let chars = charsFor({ table: out.table, overlay: out.overlay }, behaviourOf);
    // 506.4: an attacking or blocking creature that stops being a creature is removed from combat.
    const fighting = out.overlay.combat ? [...out.overlay.combat.attackers.map((a) => a.iid), ...Object.keys(out.overlay.combat.blockers)] : [];
    const noLonger = fighting.filter((iid) => { const c = chars(iid); return !!c && !/\bcreature\b/i.test(c.typeLine.split(' — ')[0]); });
    // (So is an attacked planeswalker or battle that stops being one.)
    for (const a of out.overlay.combat?.attackers ?? []) {
      const c = a.planeswalker && !a.lost ? chars(a.planeswalker) : null;
      if (c && !/\b(planeswalker|battle)\b/i.test(c.typeLine.split(' — ')[0]) && !noLonger.includes(a.planeswalker!)) out.overlay = applyOverlay(out.overlay, { type: 'leave_combat', iids: [a.planeswalker!] });
    }
    if (noLonger.length) {
      out.overlay = applyOverlay(out.overlay, { type: 'leave_combat', iids: noLonger });
      for (const iid of noLonger) out.notes.push(`${publicName(out.table, iid)} is no longer a creature: removed from combat (506.4)`);
      chars = charsFor({ table: out.table, overlay: out.overlay }, behaviourOf);
    }
    const proposals = checkCommanderStateBasedActions(out.table, {
      overlay: out.overlay, keywordsOf: options.keywordsOf ?? ((iid) => chars(iid)?.keywords ?? []), eliminated: options.eliminated,
      toughnessOf: (iid) => chars(iid)?.toughness ?? null,
      typeLineOf: (iid) => chars(iid)?.typeLine ?? null,
      qualityOf: (iid) => { const o = chars(iid); return o && { colors: o.colors ?? [], ...(o.manaValue !== undefined ? { manaValue: o.manaValue } : {}) }; },
      nameOf: (iid) => chars(iid)?.name,
      auras: true,
      // The table keeps commander damage (a 'commander_damage' event per hit; it also marks 21 → lost).
      commanderDamage: Object.fromEntries(out.table.players.map((p) => [p.seat, p.commanderDamage ?? {}])) as never,
      // 704.6d: only commanders that got to a graveyard or exile in this step (asked once, not every step).
      previous,
      legendRuleOff: (iid) => legendRuleOff({ table: out.table, overlay: out.overlay }, behaviourOf, iid),
      offPlayer: (iid, seat) => {
        const me = chars(iid);
        // (An Aura on a permanent, or that never enchanted a player, only remembers the player it chose.)
        const kind = me && enchantsPlayer(out.table, iid, behaviourOf);
        return me && kind ? offPlayer({ table: out.table, overlay: out.overlay }, behaviourOf, me, seat, kind) : null;
      },
      attachmentIllegal: (iid, host) => {
        const c = out.table.cards[iid];
        const me = chars(iid), on = chars(host);
        if (!c || !me || !on || c.faceDown) return null;
        const sub = me.typeLine.split(' — ')[1] ?? '';
        // 704.5p: a creature attached to something becomes unattached (a bestowed Aura isn't a creature while attached).
        if (/\bcreature\b/i.test(me.typeLine.split(' — ')[0]) && !c.chosen?.bestowed) return /\bAura\b/.test(sub) ? "an Aura that's also a creature can't enchant anything (303.4d)" : "a creature can't be attached to anything (704.5p)";
        // 301.6: a Fortification stays only on a land.
        if (/\bFortification\b/.test(sub)) return /\bland\b/i.test(on.typeLine.split(' — ')[0]) ? null : `${on.name ?? 'that permanent'} isn't a land`;
        // 301.5c: Equipment stays only on a creature.
        if (/\bEquipment\b/.test(sub)) return /\bcreature\b/i.test(on.typeLine.split(' — ')[0]) ? null : `${on.name ?? 'that permanent'} isn't a creature`;
        if (!/\bAura\b/.test(sub)) return 'it is neither an Aura, an Equipment nor a Fortification now (704.5p)';
        // 303.4c: the Aura's "enchant …" no longer describes what it's on (as its own controller reads it).
        // (702.103b: a bestowed Aura has enchant creature; when that ends it is a creature again, 702.103f.)
        // (By the enchant ability it has now, 613.1f: with none, nothing makes what it is on illegal and it stays, 702.5a.)
        const spec = c.chosen?.bestowed ? BESTOW_TARGET : enchantSpec(recordNow({ table: out.table, overlay: out.overlay }, behaviourOf, iid), c.faceIndex);
        // ("Enchant creature card in a graveyard" describes what it took, not what it's on now.)
        if (!spec || (spec.zone && spec.zone !== 'battlefield') || spec.noun === 'card') return null;
        return fitsObject({ ...spec, quantifier: 'a', zone: undefined }, on, { controller: c.controller, sourceIid: iid }) === false ? `it enchants only ${describeEnchant(spec)}` : null;
      },
    });
    // 704.5h: deathtouch damage counts for this check only; a creature that stayed keeps the damage, not the mark.
    if (Object.keys(out.overlay.deathtouch).length) out.overlay = { ...out.overlay, deathtouch: {} };
    // The ones a player decides: which legend to keep (704.5j), the commander's zone (903.9a).
    const decided: TableEvent[] = [];
    const rest: SbaProposal[] = [];
    // 101.4: when several players choose at once, the active player chooses first, then the others in turn order.
    const turnOrder = (p: SbaProposal) => { const s = p.kind === 'legend_rule' ? p.controller : p.kind === 'commander_to_command_zone' ? p.owner : null; const n = out.table.players.length; return s === null ? -1 : (s - out.table.activeSeat + n) % n; };
    // (One made just now isn't on the table the phones show: the question brings its name.)
    const unseen = (iids: string[]) => { const fresh = iids.filter((x) => !view.table.cards[x]); return fresh.length ? { calls: Object.fromEntries(fresh.map((x) => [x, publicName(out.table, x)])) } : {}; };
    // 101.4b: a player asked after another one knows what that one chose.
    const said: { kind: string; seat: SeatId; yes?: boolean; chose?: string[] }[] = [];
    const before = (kind: string, seat: SeatId) => { const o = said.filter((x) => x.kind === kind && x.seat !== seat); return o.length ? { others: o.map(({ seat: s, yes, chose }) => ({ who: out.table.players[s]?.name ?? '', ...(chose ? { chose } : { yes }) })) } : {}; };
    for (const p of [...proposals].sort((a, b) => turnOrder(a) - turnOrder(b))) {
      // "You can't lose the game": the state-based action doesn't apply to them.
      if (p.kind === 'player_loses' && playerCant({ table: out.table, overlay: out.overlay }, behaviourOf, p.seat, ['lose'])) continue;
      if (p.kind === 'legend_rule' && options.choose) {
        const who = out.table.players[p.controller]?.name;
        const a = options.choose({ kind: 'choose_objects', seat: p.controller, among: p.iids, min: 1, max: 1, text: `${who}: the legend rule (704.5j). Keep which ${p.name}? The others go to the graveyard`, ask: askKey('legend', { card: p.name }), ...unseen(p.iids), ...before(p.kind, p.controller) }) as string[];
        const keep = (a ?? []).find((x) => p.iids.includes(x)) ?? p.iids[p.iids.length - 1];
        said.push({ kind: p.kind, seat: p.controller, chose: [p.name] });
        decided.push({ type: 'move', seat: p.controller, iids: p.iids.filter((x) => x !== keep), to: 'graveyard' });
        out.sba.push(p);
      } else if (p.kind === 'commander_to_command_zone' && options.choose) {
        if (declined.has(p.iid)) continue;
        const who = out.table.players[p.owner]?.name;
        const name = publicName(out.table, p.iid, 'your commander');
        const a = options.choose({ kind: 'may', seat: p.owner, text: `${who}: move ${name} from your ${p.from} to the command zone? (903.9a)`, ask: askKey('commandFrom', { card: name, zone: word(p.from) }), ...before(p.kind, p.owner) });
        said.push({ kind: p.kind, seat: p.owner, yes: a !== false });
        if (a === false) { declined.add(p.iid); continue; }
        decided.push(...(p.events ?? []));
        out.sba.push(p);
      } else rest.push(p);
    }
    // Losing is a state-based action too (704.5a-c, 704.6c): carried out at once; the table can undo it.
    const automatic = rest.filter((p) => p.events && !p.optional);
    out.pendingSba = rest.filter((p) => !automatic.includes(p));
    if (!automatic.length && !decided.length) break;
    out.sba.push(...automatic);
    const beforeLoss = out.table;
    // 704.3: all of it is one event: what two of them would put somewhere (the legend rule and toughness 0) goes there once.
    const going = new Set<string>();
    const once = [...automatic.flatMap((p) => p.events!), ...decided].flatMap((e): TableEvent[] => {
      if (e.type !== 'move') return [e];
      const iids = e.iids.filter((x) => !going.has(x));
      for (const x of iids) going.add(x);
      return iids.length === e.iids.length ? [e] : iids.length ? [{ ...e, iids }] : [];
    });
    batch(once, [], [], true);
    // 726.4 / 727.4: a monarch who left hands it to the active player (or the next one).
    const handed = handOverDesignations(beforeLoss, out.table);
    if (handed.length) batch(handed, [], handed.flatMap((e) => (e.type === 'designation' ? [{ kind: 'keyword_action' as const, seat: e.seat, name: e.which }] : [])));
    depart();
  }
  out.unsure = [...new Set(out.unsure)];
  out.lost = out.table.players.filter((p) => p.lost && !view.table.players[p.seat].lost).map((p) => p.seat);
  // (When that ends the game, 104.2a, the board stays as it was.)
  depart();
  // 800.4a: a player who left takes no more part; their triggers don't go on the stack.
  out.triggered = out.triggered.filter((t) => !out.table.players[t.controller]?.lost);
  // 104.2a: one player left means the game is over; nothing more goes on the stack.
  // (A solo goldfish table has one player from the start and goes on.)
  if (out.table.players.length > 1 && out.table.players.filter((p) => !p.lost).length <= 1) out.triggered = [];
  // … and the table is told who won (104.2a), or that nobody did (104.4a: everyone lost at once).
  if (out.lost.length && out.table.players.length > 1) {
    const left = out.table.players.filter((p) => !p.lost);
    // (104.2b: "you win the game" says so itself.)
    if (left.length === 1) out.notes.push(`${left[0].name} wins the game (${out.table.players.some((p) => p.lost === 'other_won') ? '104.2b' : '104.2a'})`);
    else if (!left.length) out.notes.push('The game is a draw: everyone lost at once (104.4a)');
  }
  return out;
}
