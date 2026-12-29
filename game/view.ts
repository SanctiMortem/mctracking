/**
 * Virtual table — what each seat may see (docs/VIRTUAL_TABLE_PLAN.md §3.4).
 *
 * `viewFor` is the ONLY way table state leaves the server: every message a
 * phone gets is built from a view (or a patch between two views) and from
 * `redact`ed events. A view has the same shape as `TableState`, so the phone
 * runs the same reducer and board on it, but:
 *
 *  - another seat's hand and every library hold placeholder ids (`?<seat>h3`,
 *    `?<seat>l12`) that say nothing about the card, and those cards are not
 *    in `cards` (unless that hand is shown to the viewer: `handViewers`);
 *  - a face-down card shows as `HIDDEN_DEF_ID` to everyone but its owner and
 *    controller;
 *  - `defs` holds only the cards the viewer can see right now;
 *  - a seat sees its own library cards only while it peeks (look at top N,
 *    search), and everyone sees the top card when "top revealed" is on.
 */
import { publicName } from './faceDown';
import type { CardDef, CardInstance, PlayerState, SeatId, TableEvent, TableState, ZoneId } from './types';
import { hideawayLookers } from './linkedLook';

/** `defId` of a face-down card seen by someone who may not see its face. */
export const HIDDEN_DEF_ID = 'hidden';

export const HIDDEN_DEF: CardDef = {
  id: HIDDEN_DEF_ID,
  name: 'Face-down card',
  typeLine: null,
  oracleText: null,
  imageNormal: null,
  imageSmall: null,
  faces: null,
  colors: [],
};

/** A seat (0…5) or a spectator (null). */
export type Viewer = SeatId | null;

/** Library cards a seat is allowed to see right now (its own, while it peeks). */
export type Peek = ReadonlySet<string> | undefined;

export function isPlaceholder(iid: string): boolean {
  return iid.startsWith('?');
}

function placeholder(seat: SeatId, zone: 'h' | 'l', index: number): string {
  return `?${seat}${zone}${index}`;
}

type Visibility = 'full' | 'facedown' | 'none';

/** The seats the rules engine lets play this card from where it is ("you may play that card"), from its snapshot. */
function playersAllowedToPlay(state: TableState, iid: string): SeatId[] {
  const grants = (state.rules as { overlay?: { mayPlay?: { iids?: string[]; seat?: SeatId }[] } } | undefined)?.overlay?.mayPlay;
  if (!Array.isArray(grants)) return [];
  return grants.filter((g) => Array.isArray(g.iids) && g.iids.includes(iid) && typeof g.seat === 'number').map((g) => g.seat as SeatId);
}

/** Whether the rules engine lets `seat` look at the top card of its own library any time (RulesSnapshot `lookTop`). */
export function looksAtOwnTop(state: TableState, seat: SeatId): boolean {
  const seats = (state.rules as { lookTop?: unknown } | undefined)?.lookTop;
  return Array.isArray(seats) && seats.includes(seat);
}

/**
 * The seats, besides its owner, that see `seat`'s hand right now: the owner showed it to them by hand
 * (`PlayerState.handShownTo`), or a lasting effect the rules engine keeps says so (RulesSnapshot `handsShown`:
 * "your opponents play with their hands revealed" shows it to every player, 701.20; "you may look at that
 * player's hand any time" to the looker only). A one-time look is not here: it is the looker's own question.
 */
export function handViewers(state: TableState, seat: SeatId): SeatId[] {
  const out = new Set<SeatId>(state.players[seat]?.handShownTo ?? []);
  const shown = (state.rules as { handsShown?: unknown } | undefined)?.handsShown;
  if (Array.isArray(shown)) {
    for (const h of shown as { seat?: unknown; to?: unknown }[]) {
      if (h?.seat !== seat || !Array.isArray(h.to)) continue;
      for (const s of h.to) if (typeof s === 'number') out.add(s);
    }
  }
  out.delete(seat);
  return [...out].sort((a, b) => a - b);
}

/** How much of a card `viewer` sees, given where it is. */
function visibility(
  state: TableState,
  card: CardInstance,
  holder: PlayerState,
  zone: ZoneId,
  index: number,
  viewer: Viewer,
  peek: Peek,
): Visibility {
  switch (zone) {
    case 'hand':
      if (viewer === holder.seat) return 'full';
      // Shown to this seat (by its owner, or by a lasting effect): this seat alone, not a spectator, not a third player.
      return viewer !== null && handViewers(state, holder.seat).includes(viewer) ? 'full' : 'none';
    case 'library':
      if (holder.topRevealed && index === 0) return 'full';
      // "You may look at the top card of your library any time" (the engine's `lookTop`): that seat alone, whatever the top is now.
      if (index === 0 && viewer === holder.seat && looksAtOwnTop(state, holder.seat)) return 'full';
      return viewer === holder.seat && peek?.has(card.iid) ? 'full' : 'none';
    default:
      if (!card.faceDown) return 'full';
      // "Look at the top card of that player's library, then exile it face down; you may play it" (Gonti):
      // the player allowed to play it looks at it, and only they (406.3) — not its owner.
      if (zone === 'exile') {
        const allowed = playersAllowedToPlay(state, card.iid);
        if (allowed.length) return viewer !== null && allowed.includes(viewer) ? 'full' : 'facedown';
      }
      // 406.3: exiled face down with nobody allowed to look: hidden from its owner too.
      if (zone === 'exile' && card.unseen) return 'facedown';
      // 708.5: a face-down permanent is seen by its controller only (an owner whose face-down creature was
      // stolen, or whose card another player manifested, doesn't see it).
      if (zone === 'battlefield' || (zone as string) === 'phased') return viewer !== null && viewer === card.controller ? 'full' : 'facedown';
      // 702.75a: hidden under a permanent (hideaway): whoever controls that permanent now may look at it.
      if (zone === 'exile' && viewer !== null && hideawayLookers(state, card.iid).includes(viewer)) return 'full';
      return viewer !== null && (viewer === card.owner || viewer === card.controller) ? 'full' : 'facedown';
  }
}

/** Whether `viewer` can see which card `iid` is (not just that it exists). */
export function canSee(state: TableState, iid: string, viewer: Viewer, peek?: Peek): boolean {
  const card = state.cards[iid];
  if (!card) return false;
  for (const p of state.players) {
    for (const zone of Object.keys(p.zones) as ZoneId[]) {
      const index = p.zones[zone].indexOf(iid);
      if (index >= 0) return visibility(state, card, p, zone, index, viewer, peek) === 'full';
    }
  }
  return false;
}

/** Whether `viewer` knows card `iid` exists under that id (face-down cards count). */
export function canTrack(state: TableState, iid: string, viewer: Viewer, peek?: Peek): boolean {
  const card = state.cards[iid];
  if (!card) return false;
  for (const p of state.players) {
    for (const zone of Object.keys(p.zones) as ZoneId[]) {
      const index = p.zones[zone].indexOf(iid);
      if (index >= 0) return visibility(state, card, p, zone, index, viewer, peek) !== 'none';
    }
  }
  return false;
}

/** The table as `viewer` may see it. */
export function viewFor(state: TableState, viewer: Viewer, peek?: Peek): TableState {
  const cards: Record<string, CardInstance> = {};
  const defs: Record<string, CardDef> = {};
  const players = state.players.map((p) => {
    const zones = { ...p.zones };
    for (const zone of Object.keys(p.zones) as ZoneId[]) {
      zones[zone] = p.zones[zone].map((iid, index) => {
        const card = state.cards[iid];
        const vis = visibility(state, card, p, zone, index, viewer, peek);
        if (vis === 'none') return placeholder(p.seat, zone === 'hand' ? 'h' : 'l', index);
        if (vis === 'facedown') {
          cards[iid] = { ...card, defId: HIDDEN_DEF_ID, faceIndex: 0 };
          defs[HIDDEN_DEF_ID] = HIDDEN_DEF;
        } else {
          cards[iid] = card;
          const def = state.defs[card.defId];
          if (def) defs[def.id] = def;
          // A permanent that is a copy (707.2) shows the copied card: its def is as public as the permanent.
          const copied = card.copyOf && !card.faceDown ? state.defs[card.copyOf] : undefined;
          if (copied) defs[copied.id] = copied;
        }
        return iid;
      });
    }
    return { ...p, zones };
  });
  // A spell on the stack is public (601.2a): its card waits in its owner's hand while it's there,
  // so it's sent to everyone by id (the hand still shows a placeholder in its place). Not face down.
  // A ninjutsu ability's card stays revealed in its hand while the ability is on the stack (702.49b): public the same way.
  // So does one revealed for its miracle, until that trigger has left the stack (702.94b).
  const stack = (state.rules as { stack?: { items?: { kind: string; source: { iid: string | null }; ninjutsu?: unknown; effects?: { kind?: string; name?: string }[] }[] } } | undefined)?.stack?.items ?? [];
  for (const it of stack) {
    const iid = it.kind === 'spell' || (it.kind === 'activated' && it.ninjutsu) || (it.kind === 'triggered' && it.effects?.[0]?.kind === 'keyword_action' && it.effects[0].name === 'miracle') ? it.source.iid : null;
    const card = iid ? state.cards[iid] : undefined;
    if (!iid || !card || cards[iid] || card.faceDown) continue;
    cards[iid] = card;
    const def = state.defs[card.defId];
    if (def) defs[def.id] = def;
  }
  // A card the rules engine just revealed (701.20, "reveal a Forest card from your hand") is public
  // for that moment: sent by id so every phone can name and show it (its hand still shows a placeholder).
  // So is one exiled face up or milled in that moment, wherever it went after (`shownBy`: the same cards by owner).
  const told = state.rules as { revealed?: { iids?: string[] }; shownBy?: { groups?: { iids: string[] }[] } } | undefined;
  const shown = [...(told?.revealed?.iids ?? []), ...(told?.shownBy?.groups ?? []).flatMap((g) => g.iids)];
  for (const iid of shown) {
    const card = state.cards[iid];
    if (!card || cards[iid] || card.faceDown) continue;
    cards[iid] = card;
    const def = state.defs[card.defId];
    if (def) defs[def.id] = def;
  }
  // The cards of the question the rules engine is asking THIS viewer (look at a player's hand, the
  // top card of someone's library, a search): the asked seat alone gets them by id, to name and show
  // them; where they are still shows a placeholder. Gone from the view once the question is answered.
  if (viewer !== null) {
    for (const iid of questionCardIds((state.rules as { private?: Record<string, { question?: unknown }> } | undefined)?.private?.[String(viewer)]?.question)) {
      const card = state.cards[iid];
      if (!card || cards[iid]) continue;
      cards[iid] = card;
      const def = state.defs[card.defId];
      if (def) defs[def.id] = def;
    }
  }
  // Commander tax is keyed by card: keep only cards the viewer can see, or a
  // commander cast face down would be named here.
  for (const p of players) {
    const keys = Object.keys(p.commanderCasts);
    if (keys.some((k) => !defs[k])) {
      p.commanderCasts = Object.fromEntries(Object.entries(p.commanderCasts).filter(([k]) => defs[k]));
    }
  }
  return { ...state, defs, cards, players, ...(state.rules ? { rules: rulesFor(state.rules, viewer, cards, state.cards) } : {}) };
}

/**
 * One viewer's table around one event, for its log line: the view before it, with the cards seen only after it too
 * (a card played from a hand). `cards` and `defs` are put together when first read: most lines name one card or none.
 */
export function bothViews(before: TableState, after: TableState): TableState {
  const out = { ...before };
  for (const key of ['cards', 'defs'] as const) {
    const put = (value: unknown) => Object.defineProperty(out, key, { value, writable: true, enumerable: true, configurable: true });
    Object.defineProperty(out, key, {
      enumerable: true,
      configurable: true,
      get: () => { const both = { ...after[key], ...before[key] }; put(both); return both; },
      set: put,
    });
  }
  return out;
}

/** Card ids a question shows its seat (rules/stack/resolve.ts `Question`: the cards looked at, searched, ordered or chosen among). */
function questionCardIds(q: unknown): string[] {
  if (!q || typeof q !== 'object') return [];
  const x = q as { kind?: string; cards?: unknown; among?: unknown; unsure?: unknown; items?: unknown };
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((i): i is string => typeof i === 'string') : []);
  switch (x.kind) {
    case 'dig': case 'order_library': return list(x.cards);
    case 'search': return [...list(x.among), ...list(x.unsure)];
    case 'choose_objects': return list(x.among);
    // (Cards put in order; or the cards the triggers to order are from: one that has just entered is still in the library on the table.)
    case 'order_items': return Array.isArray(x.items) ? list((x.items as { id?: unknown; iid?: unknown }[]).flatMap((i) => [i.id, i.iid])) : [];
    default: return [];
  }
}

/** Every id of a card in `x` this viewer's table doesn't show (another hand, a library) becomes `?`. Same shape. */
function withoutHidden<T>(x: T, shown: Record<string, unknown>): T {
  if (typeof x === 'string') return (/^c\d+$/.test(x) && !shown[x] ? '?' : x) as T;
  if (Array.isArray(x)) return x.map((v) => withoutHidden(v, shown)) as T;
  if (!x || typeof x !== 'object') return x;
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [/^c\d+$/.test(k) && !shown[k] ? '?' : k, withoutHidden(v, shown)])) as T;
}

/**
 * What the engine is waiting for, as `viewer` may see it (rules/engine/live.ts `Pending`). The engine keeps the
 * whole action and every answer so far, to run it again: a card just found in a library, those put on the bottom,
 * the card in a hand being cast. Everyone sees that a question is open, whose, and its public words. The seat being asked is
 * told how many answers came before, an answer or a move by hand goes to the seat that made it, and never the id of a card
 * that seat's table doesn't show. The engine and the server read the whole state, never a view.
 */
function pendingFor(pending: unknown, viewer: Viewer, shown: Record<string, unknown>): unknown {
  if (!pending || typeof pending !== 'object') return pending;
  const p = pending as { seat?: SeatId; answers?: unknown[]; action?: { kind?: string; seat?: SeatId }; under?: unknown; back?: { id?: string }; held?: unknown; pay?: unknown; unchecked?: unknown };
  const action = () => {
    const a = p.action!;
    if (viewer === null || a.seat !== viewer) {
      if (a.kind === 'answer') return { kind: a.kind, seat: a.seat, answer: null };
      if (a.kind === 'manual' || a.kind === 'by_hand') return { kind: a.kind, seat: a.seat, events: [] };
    }
    return withoutHidden(a, shown);
  };
  return {
    ...p,
    // How many answers there were, never what they said: another player's may be a secret number, or the order they put cards into a
    // library in (401.4), and a phone needs only to tell one question from the next.
    ...(p.answers ? { answers: viewer !== null && p.seat === viewer ? p.answers.map(() => null) : [] } : {}),
    // (The random numbers of a shuffle would give away the library's order: the engine's alone.)
    ...('rolls' in p ? { rolls: undefined } : {}),
    // (Which question is which, for the engine's own answers: made from its cards, one that lies hidden included.)
    ...('id' in p ? { id: undefined } : {}), ...('ids' in p ? { ids: undefined } : {}),
    ...(p.action ? { action: action() } : {}),
    ...(p.held ? { held: withoutHidden(p.held, shown) } : {}),
    // Mana asked for in the middle of a resolution is the payer's: for a card in a hand it would give away the cost.
    // (One just turned over is still in the library on the table until the resolution is over.)
    ...(p.pay ? { pay: viewer !== null && p.seat === viewer ? withoutHidden(p.pay, shown) : undefined } : {}),
    ...(p.unchecked ? { unchecked: withoutHidden(p.unchecked, shown) } : {}),
    ...(p.under ? { under: pendingFor(p.under, viewer, shown) } : {}),
    // Taking the cast back is the engine's: the table as it was before it stays there. (Set: it can be taken back.)
    ...(p.back ? { back: { id: p.back.id, state: {}, undo: [] } } : {}),
  };
}

type Told = { iid?: unknown; obj?: { iid?: unknown }; source?: { iid?: unknown }; castIid?: unknown };
/**
 * What the engine remembers of a card everyone saw that is hidden again without being a new card on the table: a spell
 * waits in its owner's hand while it's on the stack, and one shuffled into the library or countered back to the hand
 * keeps its id. That it was cast stays said; the id no longer points at the card. (Shallow, and the same list when
 * there is nothing to hide: a view is made for every event and seat.)
 */
function forget<T extends object>(x: T, shown: Record<string, unknown>, owned: Record<string, unknown>): T {
  const gone = (i: unknown) => typeof i === 'string' && !shown[i] && !!owned[i];
  const t = x as Told;
  if (!gone(t.iid) && !gone(t.castIid) && !gone(t.obj?.iid) && !gone(t.source?.iid)) return x;
  return {
    ...x, ...(gone(t.iid) ? { iid: '?' } : {}), ...(gone(t.castIid) ? { castIid: '?' } : {}),
    ...(gone(t.obj?.iid) ? { obj: { ...t.obj, iid: '?' } } : {}), ...(gone(t.source?.iid) ? { source: { ...t.source, iid: '?' } } : {}),
  };
}
function each<T>(list: T[], f: (x: T) => T): T[] {
  let out: T[] | null = null;
  list.forEach((x, k) => { const y = f(x); if (y !== x) (out ??= [...list])[k] = y; });
  return out ?? list;
}
type Remembering = {
  stack?: { items?: { context?: object }[]; history?: { item: object }[] };
  overlay?: { memory?: { events?: object[]; last?: { events: object[] } } };
};
function rememberedFor(rules: object, shown: Record<string, unknown>, owned: Record<string, unknown>, viewer: Viewer): object {
  const { stack, overlay } = rules as Remembering;
  const hide = <T extends object>(x: T): T => {
    // That a card was drawn is public; which one is not, even once it has been played.
    const d = x as { kind?: string; seat?: SeatId; iid?: string };
    if (d.kind === 'draws' && d.iid && d.seat !== viewer) { const { iid: _i, ...rest } = d; void _i; return rest as T; }
    return forget(x, shown, owned);
  };
  const history = stack?.history && each(stack.history, (h) => { const item = hide(h.item); return item === h.item ? h : { ...h, item }; });
  const items = stack?.items && each(stack.items, (i) => { const context = i.context && hide(i.context); return context === i.context ? i : { ...i, context }; });
  const m = overlay?.memory;
  const events = m?.events && each(m.events, hide);
  const last = m?.last && each(m.last.events, hide);
  return {
    ...(stack && (history !== stack.history || items !== stack.items) ? { stack: { ...stack, history, items } } : {}),
    ...(m && (events !== m.events || last !== m.last?.events) ? { overlay: { ...overlay, memory: { ...m, events, ...(m.last ? { last: { ...m.last, events: last } } : {}) } } } : {}),
  };
}

/**
 * The rules engine's state keeps anything only one seat may see (the cards of a search or a
 * "look at the top N" question) under `private`, by seat; everyone else gets none of it. What it
 * waits for (`pending`) goes without the hidden cards in it. `shown`: the cards of the viewer's table; `all`: every card.
 */
function rulesFor(rules: NonNullable<TableState['rules']>, viewer: Viewer, shown: Record<string, unknown>, all: Record<string, unknown>): NonNullable<TableState['rules']> {
  const priv = rules.private as Record<string, unknown> | undefined;
  const drawn = rules.drawn as { turn: number; iids: string[] } | undefined;
  const mine = viewer !== null ? (priv?.[String(viewer)] as { question?: unknown } | undefined) : undefined;
  // Triggers waiting for a spell to be complete are the engine's own: a phone sees them once they are on the stack.
  const { waiting: _w, drawn: _d, ...told } = rules as typeof rules & { waiting?: unknown; drawn?: unknown };
  void _w; void _d;
  const mineDrawn = drawn?.iids.filter((x) => (all[x] as { owner?: SeatId } | undefined)?.owner === viewer);
  return {
    ...told,
    ...rememberedFor(rules, shown, all, viewer),
    // Which cards of a hand were drawn this turn is that player's to know. (Nothing at all to the others, not even an empty list:
    // that it went away as a card was played would say that this was the one just drawn.)
    ...(mineDrawn?.length ? { drawn: { ...drawn!, iids: mineDrawn } } : {}),
    // (The question waiting under it is the engine's to ask again: its cards aren't being shown now.)
    ...(priv ? { private: mine?.question === undefined ? {} : { [String(viewer)]: { question: mine.question } } } : {}),
    ...(rules.pending ? { pending: pendingFor(rules.pending, viewer, shown) } : {}),
  };
}

/** An engine snapshot as `viewer` may see it, for a phone that holds the whole game (solo against the computer). `state`: the whole table; `view`: that viewer's (`viewFor`). */
export function snapshotFor<T extends object>(snap: T, viewer: Viewer, state: Pick<TableState, 'cards'>, view: Pick<TableState, 'cards'>): T {
  return rulesFor(snap as unknown as NonNullable<TableState['rules']>, viewer, view.cards, state.cards) as unknown as T;
}

// ─── Events ───────────────────────────────────────────────────────────────────

/** 401.4: cards put into a library together lie in an order only the one who arranged them knows; in a random one, nobody does. */
const orderHidden = (e: Extract<TableEvent, { type: 'move' }>, viewer: Viewer) => e.to === 'library' && e.iids.length > 1 && (!!e.random || viewer !== e.seat);
/** The same cards by name, the unknown ones last: it says which, not how they lie. */
const inNoOrder = (t: TableState, iids: string[]) => {
  const name = (x: string) => (t.cards[x] ? publicName(t, x) : '');
  return [...iids].sort((a, b) => (a === '?' ? 1 : 0) - (b === '?' ? 1 : 0) || name(a).localeCompare(name(b)) || a.localeCompare(b));
};

/**
 * The event as `viewer` may see it, given the table just before it. Random
 * orders are dropped for everyone (even the actor: a shuffle's result is the
 * point of hiding it), and ids of cards the viewer could not see become `?`.
 */
export function redact(event: TableEvent, viewer: Viewer, before: TableState, peek?: Peek): TableEvent {
  const id = (iid: string) => (canTrack(before, iid, viewer, peek) ? iid : '?');
  switch (event.type) {
    case 'shuffle':
    case 'mulligan':
      return { ...event, order: [] };
    case 'move':
      return { ...event, iids: orderHidden(event, viewer) ? inNoOrder(before, event.iids.map(id)) : event.iids.map(id) };
    case 'tap':
      return { ...event, iids: event.iids.map(id) };
    case 'flip':
    case 'transform':
    case 'counter':
    case 'arrange':
    case 'copy':
      return { ...event, iid: id(event.iid) };
    case 'attach':
      return { ...event, iid: id(event.iid), to: event.to === null ? null : id(event.to) };
    // Rules engine events.
    case 'goad':
    case 'phase':
      return { ...event, iids: event.iids.map(id) };
    case 'choose':
      return { ...event, iid: id(event.iid) };
    case 'monstrous':
    case 'control':
    case 'become_copy':
      return { ...event, iid: id(event.iid) };
    case 'search_library':
      // Cards found stay hidden unless revealed or put somewhere everyone sees (701.19).
      return { ...event, found: event.found.map((f) => (event.reveal || (f.to !== 'hand' && f.to !== 'library') ? f : { ...f, iid: id(f.iid) })) };
    case 'reveal':
      return event; // shown to everyone (701.20)
    case 'rules':
      // The engine's state reaches a phone through its view only (`rulesFor`: its own question, nobody
      // else's). The event just says "the engine moved": it never carries the snapshot (other seats'
      // questions, and hundreds of KB sent twice on every step).
      return event.state === null ? event : { ...event, state: {} };
    default:
      return event;
  }
}

// ─── Patches ──────────────────────────────────────────────────────────────────

/** What changed between two views of the same seat. Applying it to the first gives the second. */
export interface ViewPatch {
  phase: TableState['phase'];
  turn: number;
  activeSeat: SeatId;
  nextIid: number;
  seq: number;
  /** Rules engine: the step, the monarch, the initiative (absent when nobody has it / the engine is off). */
  step?: TableState['step'];
  monarch?: SeatId;
  /** How many cards were put face down so far (their public names count on from it). */
  faceDownCount?: TableState['faceDownCount'];
  initiative?: SeatId;
  /** The rules engine's state as this viewer may see it (rules/engine/live.ts `rulesViewFor`). */
  rules?: TableState['rules'];
  /** Defs the viewer did not have in the previous view, or that changed. Defs are never taken away. */
  defs?: Record<string, CardDef>;
  /** Changed or new cards; `null` = gone from view. */
  cards?: Record<string, CardInstance | null>;
  /** Whole players that changed, by seat. */
  players?: Record<number, PlayerState>;
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

export function diffView(prev: TableState, next: TableState): ViewPatch {
  const patch: ViewPatch = {
    phase: next.phase,
    turn: next.turn,
    activeSeat: next.activeSeat,
    nextIid: next.nextIid,
    seq: next.seq,
    ...(next.step !== undefined ? { step: next.step } : {}),
    ...(next.monarch !== undefined ? { monarch: next.monarch } : {}),
    ...(next.faceDownCount !== undefined ? { faceDownCount: next.faceDownCount } : {}),
    ...(next.initiative !== undefined ? { initiative: next.initiative } : {}),
    ...(next.rules !== undefined ? { rules: next.rules } : {}),
  };
  // New defs, and defs that changed (a token's picture, `token_art`): states are immutable, so a changed def is a new object.
  for (const [id, def] of Object.entries(next.defs)) {
    if (prev.defs[id] !== def) (patch.defs ??= {})[id] = def;
  }
  for (const [iid, card] of Object.entries(next.cards)) {
    if (!same(prev.cards[iid], card)) (patch.cards ??= {})[iid] = card;
  }
  for (const iid of Object.keys(prev.cards)) {
    if (!next.cards[iid]) (patch.cards ??= {})[iid] = null;
  }
  next.players.forEach((p, seat) => {
    if (!same(prev.players[seat], p)) (patch.players ??= {})[seat] = p;
  });
  return patch;
}

export function applyPatch(view: TableState, patch: ViewPatch): TableState {
  const cards = patch.cards ? { ...view.cards } : view.cards;
  for (const [iid, card] of Object.entries(patch.cards ?? {})) {
    if (card) cards[iid] = card;
    else delete cards[iid];
  }
  const players = patch.players
    ? view.players.map((p, seat) => patch.players![seat] ?? p)
    : view.players;
  const out: TableState = {
    ...view,
    phase: patch.phase,
    turn: patch.turn,
    activeSeat: patch.activeSeat,
    nextIid: patch.nextIid,
    seq: patch.seq,
    defs: patch.defs ? { ...view.defs, ...patch.defs } : view.defs,
    cards,
    players,
  };
  // Rules engine fields: present in the patch or gone (never left as `undefined`, so a patched view equals a fresh one).
  for (const k of ['step', 'monarch', 'initiative', 'rules', 'faceDownCount'] as const) {
    if (patch[k] === undefined) delete out[k];
    else (out as unknown as Record<string, unknown>)[k] = patch[k];
  }
  return out;
}

// ─── Seat swap (phone side) ───────────────────────────────────────────────────

/**
 * Swap two seats everywhere in a table. The phone shows its own seat as seat
 * 0, so the Phase 1 board (which draws seat 0) works unchanged; it swaps
 * back before sending anything. Swapping is its own inverse.
 */
export function swapSeats(state: TableState, a: SeatId, b: SeatId): TableState {
  if (a === b) return state;
  const map = (s: SeatId) => (s === a ? b : s === b ? a : s);
  const cards: Record<string, CardInstance> = {};
  for (const [iid, c] of Object.entries(state.cards)) {
    // Seats a card remembers: who goaded it (701.15), the player chosen for it.
    const goaded = c.goadedBy?.some((s) => s === a || s === b);
    // Who keeps looking at a card hidden under a hideaway permanent they no longer control (406.3).
    const lookers = c.lookers?.some((s) => s === a || s === b);
    const chosenSeat = (c.chosen?.player !== undefined && (Number(c.chosen.player) === a || Number(c.chosen.player) === b))
      // ("choose two players" as it entered; who is casting a card they don't own.)
      || c.chosen?.players !== undefined || c.chosen?.castBy !== undefined || c.chosen?.protector !== undefined;
    cards[iid] =
      c.owner === a || c.owner === b || c.controller === a || c.controller === b || goaded || lookers || chosenSeat
        ? {
            ...c, owner: map(c.owner), controller: map(c.controller),
            ...(goaded ? { goadedBy: c.goadedBy!.map(map) } : {}),
            ...(lookers ? { lookers: c.lookers!.map(map) } : {}),
            ...(chosenSeat ? { chosen: {
              ...c.chosen,
              ...(c.chosen!.player !== undefined ? { player: String(map(Number(c.chosen!.player))) } : {}),
              ...(c.chosen!.players !== undefined ? { players: c.chosen!.players.split(',').map((s) => String(map(Number(s)))).join(',') } : {}),
              ...(c.chosen!.castBy !== undefined ? { castBy: String(map(Number(c.chosen!.castBy))) } : {}),
              // The player who protects a battle (310.9).
              ...(c.chosen!.protector !== undefined ? { protector: String(map(Number(c.chosen!.protector))) } : {}),
            } } : {}),
          }
        : c;
  }
  const players = [...state.players];
  [players[a], players[b]] = [players[b], players[a]];
  // Commander damage is keyed by the commander's owner seat: renumber those too.
  const keys = (cd: Record<string, number> | undefined) => (cd ? Object.fromEntries(Object.entries(cd).map(([k, n]) => [swapKey(k, a, b), n])) : cd);
  return {
    ...state,
    cards,
    players: players.map((p, i) => {
      if (!p) return p;
      const q0 = p.seat !== i ? { ...p, seat: i } : p;
      // The seats a hand is shown to are seats too.
      const q = q0.handShownTo ? { ...q0, handShownTo: q0.handShownTo.map(map).sort((x, y) => x - y) } : q0;
      return q.commanderDamage ? { ...q, commanderDamage: keys(q.commanderDamage) } : q;
    }),
    activeSeat: map(state.activeSeat),
    // The monarch and the initiative are seats too.
    ...(state.monarch !== undefined ? { monarch: map(state.monarch) } : {}),
    ...(state.initiative !== undefined ? { initiative: map(state.initiative) } : {}),
  };
}

/** `${ownerSeat}:${defId}` with two seats swapped. */
function swapKey(key: string, a: SeatId, b: SeatId): string {
  const i = key.indexOf(':');
  const s = Number(key.slice(0, i));
  return s === a ? `${b}${key.slice(i)}` : s === b ? `${a}${key.slice(i)}` : key;
}

export function swapEventSeats(event: TableEvent, a: SeatId, b: SeatId): TableEvent {
  if (a === b) return event;
  if (event.type === 'commander_damage') {
    const m = (x: SeatId) => (x === a ? b : x === b ? a : x);
    return { ...event, seat: m(event.seat), to: m(event.to), commander: swapKey(event.commander, a, b) };
  }
  const s = event.seat === a ? b : event.seat === b ? a : event.seat;
  if (event.type === 'hand_shown') {
    const m = (x: SeatId) => (x === a ? b : x === b ? a : x);
    return { ...event, seat: s, to: event.to.map(m) };
  }
  if (event.type === 'starting_player') {
    const m = (x: SeatId) => (x === a ? b : x === b ? a : x);
    return { ...event, seat: s, rounds: event.rounds.map((r) => r.map(([seat, n]): [SeatId, number] => [m(seat), n])) };
  }
  if (event.type === 'put_back') {
    const m = (x: SeatId) => (x === a ? b : x === b ? a : x);
    return { ...event, seat: s, cards: event.cards.map((c) => ({ ...c, seat: m(c.seat), card: { ...c.card, owner: m(c.card.owner), controller: m(c.card.controller) } })) };
  }
  return s === event.seat ? event : { ...event, seat: s };
}
