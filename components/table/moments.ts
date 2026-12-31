/**
 * The live show (docs/design/table-recap/BUILD_PLAN.md): one step of the game as moments, what BoardShow.tsx plays on
 * the board. A moment is one cause and all it did: the same card triggering sixteen times at once is one, with ×16.
 * Pure, and written only from what this seat was sent (seat 0 is this phone), so it can't tell a hidden card.
 *
 * It never guesses. Damage names its source, a target names what hit it; life and deaths carry no cause, so a card is
 * named for them only when nothing else in the step could have done it. Casts and arrivals are the event line's.
 */
import type { TableState } from '@/game';
import { viewerName } from '@/game/faceDown';
import { snapshotOf } from '@/rules/engine/live';
import type { GameEvent } from '@/rules/stack/triggers';
import type { StackItem } from '@/rules/stack/stack';

const ME = 0;

export interface Moment {
  id: string;
  /** 'away': all that changed while this player was away (awayRecap.ts). */
  kind: 'triggered' | 'spell' | 'activated' | 'combat' | 'deaths' | 'life' | 'away' | 'turn';
  /** The stack items it is the result of (their ids). */
  items: string[];
  /** 'turn' only: whose turn is summed up (showRule.ts turnChanges). */
  turnOf?: number;
  /** The cards that did it (none: nobody can say). `gone`: not on the battlefield any more, its trigger still counted. */
  sources: { iid: string; gone: boolean }[];
  /** Its name for this seat, and who controls it. */
  name: string;
  by: number | null;
  times: number;
  life: { seat: number; n: number }[];
  /** Combat: which creature hit whom, and the life it cost. */
  hits: { iid: string; seat: number; n?: number }[];
  /** Damage a card dealt to a creature (combat, a spell, an ability): from which card to which, how much. */
  strikes?: { from: string; to: string; n: number }[];
  /** Creatures that died of it. */
  dies: string[];
  /** Other permanents of its targets that left the battlefield. */
  leaves: string[];
  /** What it was aimed at and is still there. */
  aims: string[];
  aimsAt: number[];
  /** 'away' only: new on the other players' boards, and who is out of the game. */
  arrives?: string[];
  out?: number[];
}

type Group = Omit<Moment, 'items'> & { items: StackItem[] };

const LIFE = ['gain_life', 'lose_life', 'exchange_life', 'set_life', 'pay_life'];
/** Effects that can kill a creature nobody targeted. */
const KILLS = ['destroy', 'damage', 'pump', 'pump_all', 'sacrifice', 'sacrifice_rest', 'counters', 'put_counters', 'fight', 'damage_by_toughness', 'set_pt'];
const does = (i: StackItem, kinds: string[]) => { const s = JSON.stringify(i.effects ?? []); return kinds.some((k) => s.includes(`"kind":"${k}"`)); };

const field = (t: TableState) => new Set(t.players.flatMap((p) => p.zones.battlefield));

/** What happened since `before`, this turn or the one just begun. */
function eventsSince(before: TableState, after: TableState): GameEvent[] {
  const a = snapshotOf(after)?.overlay.memory, b = snapshotOf(before)?.overlay.memory;
  if (!a) return [];
  return b && b.turn === a.turn ? a.events.slice(b.events.length) : a.events;
}

/** What each player's life does when a simple effect resolves as printed; null: can't be told from here. */
function printed(g: Group, seats: number[]): Map<number, number> | null {
  const out = new Map<number, number>();
  const add = (seat: number, n: number) => out.set(seat, (out.get(seat) ?? 0) + n);
  for (const i of g.items) {
    const aimed = Object.values(i.targets ?? {}).flat().flatMap((x) => ('seat' in x ? [x.seat] : []));
    for (const e of i.effects ?? []) {
      if (e.kind !== 'gain_life' && e.kind !== 'lose_life') { if (does({ ...i, effects: [e] }, LIFE)) return null; continue; }
      if (typeof e.amount !== 'number') return null;
      const who = e.who === 'you' ? [i.controller]
        : e.who === 'each_opponent' ? seats.filter((s) => s !== i.controller)
        : e.who === 'each_player' ? seats
        : (e.who === 'target_player' || e.who === 'target_opponent') && aimed.length === 1 ? aimed
        : e.who === 'that_player' && i.context?.player !== undefined ? [i.context.player] : null;
      if (!who) return null;
      for (const s of who) add(s, e.kind === 'gain_life' ? e.amount : -e.amount);
    }
  }
  return out;
}

/** Effects that take a permanent off the battlefield without killing it. */
const REMOVES = ['exile', 'bounce', 'return_to_hand', 'destroy', 'sacrifice', 'sacrifice_rest', 'shuffle'];
/** As many resolved things as the engine keeps (rules/engine/live.ts MAX_HISTORY). */
const KEPT = 40;

/**
 * A long time's moments as they came. What resolved is in the stack's own order; the fight and what has no stack item of
 * its own go where the turn's events put them: each moment by the first event that is surely its own. One that left no
 * trace stays on the side it always had (after the fight), never moved by a guess. `waiting`: on the stack already as it began.
 */
function inOrder(groups: Group[], fight: Group[], loose: Group[], all: GameEvent[], waiting: ReadonlySet<string>): Group[] {
  const events = all.filter((e) => e.kind === 'damage' || e.kind === 'dies' || e.kind === 'leaves' || e.kind === 'life' || e.kind === 'cast');
  const struck = events.findIndex((e) => e.kind === 'damage' && e.combat);
  const at = (g: Group): number => {
    // (Deaths nobody explains are told together: once the last of them has happened.)
    if (g.kind === 'deaths') return events.reduce((n, e, k) => (e.kind === 'dies' && !!e.obj.iid && g.dies.includes(e.obj.iid) ? k : n), -1);
    const own = events.findIndex((e) => (e.kind === 'damage' && !e.combat && g.sources.some((s) => s.iid === e.source.iid) && (e.toObj?.iid ? !!g.strikes?.some((x) => x.to === e.toObj!.iid) || g.dies.includes(e.toObj.iid) : g.life.some((l) => l.seat === e.toSeat)))
      || (e.kind === 'dies' && !!e.obj.iid && g.dies.includes(e.obj.iid)) || (e.kind === 'leaves' && !!e.obj.iid && g.leaves.includes(e.obj.iid)));
    if (own >= 0) return own;
    // Life says no cause: only when every such change came before the fight was one of them surely its.
    const lives = events.flatMap((e, k) => (e.kind === 'life' && g.life.some((l) => l.seat === e.seat && l.n * e.delta > 0) ? [k] : []));
    return lives.length && lives[lives.length - 1] < struck ? lives[0] : -1;
  };
  // The stack is empty before damage is dealt: a spell cast before it, or what already waited there, had resolved.
  // (A spell of an earlier turn has no cast written down; a copy never has.)
  const before = (g: Group) => {
    const k = at(g), i = g.items[0];
    return (k >= 0 && k < struck) || waiting.has(i.id) || (g.kind === 'spell' && !i.copy && events.findIndex((e) => e.kind === 'cast' && !!e.iid && e.iid === i.source.iid) < struck);
  };
  const first = fight.length ? groups.reduce((n, g, k) => (before(g) ? k + 1 : n), 0) : 0;
  const out = [...groups.slice(0, first), ...fight, ...groups.slice(first)];
  const when = new Map(out.map((g) => [g, fight.includes(g) ? struck : at(g)]));
  for (const g of loose) {
    const mine = at(g), k = mine < 0 ? -1 : out.findIndex((x) => when.get(x)! > mine);
    when.set(g, mine);
    out.splice(k < 0 ? out.length : k, 0, g);
  }
  return out;
}

/**
 * `long`: the two states are minutes apart (a player came back), not one step. Then much of what happened between them
 * is not written down, so "nothing else could have done it" proves nothing: only what is said outright, or adds up
 * exactly, gets a cause.
 */
export function momentsBetween(before: TableState, after: TableState, { long = false, stopped }: { long?: boolean; /** What this player was stopped for: told to its end, whatever came of it. */ stopped?: ReadonlySet<string> } = {}): Moment[] {
  // Undone, another game, or away for more than a turn: nothing here to act out.
  if (before === after || after.seq <= before.seq || after.phase !== 'playing' || before.phase !== 'playing') return [];
  if (after.turn < before.turn || after.turn - before.turn > 1 || after.players.length < 2 || before.players.length !== after.players.length) return [];
  const now = snapshotOf(after), was = snapshotOf(before);
  if (!now || !was) return [];

  // (More resolved than the engine keeps: what is left can't be counted.)
  if (long && now.stack.history.length >= KEPT && !now.stack.history.some((h) => was.stack.history.some((w) => w.item.id === h.item.id))) return [];

  const on = field(after), had = field(before);
  const events = eventsSince(before, after);
  // (A card with two faces by the one it shows: "Fire", not "Fire // Ice".)
  const nameOf = (iid: string, fallback: string) => { const t = after.cards[iid] ? after : before, c = t.cards[iid], n = c ? viewerName(t, iid, fallback) : fallback; return n.split(' // ')[c?.faceIndex ?? 0] ?? n; };
  const blank = (id: string, kind: Moment['kind'], name: string, by: number | null): Group => ({ id, kind, sources: [], name, by, times: 1, life: [], hits: [], dies: [], leaves: [], aims: [], aimsAt: [], items: [] });
  const addSource = (g: Group, iid: string | null | undefined) => { if (iid && !g.sources.some((s) => s.iid === iid) && (after.cards[iid] ?? before.cards[iid])) g.sources.push({ iid, gone: !on.has(iid) }); };

  // ── What resolved, the same card's same ability together ──
  const known = new Set(was.stack.history.map((h) => h.item.id));
  const groups: Group[] = [];
  const byKey = new Map<string, Group>();
  for (const { item, outcome } of now.stack.history) {
    if (known.has(item.id) || outcome !== 'resolved') continue;
    // (Aimed as this seat saw it on the stack: a card that went to a hand has another id by now, and nobody may know which.)
    const i = was.stack.items.find((x) => x.id === item.id) ?? item;
    const key = i.kind === 'triggered' ? `t|${i.controller}|${i.source.name}|${i.ability?.face ?? ''}:${i.ability?.index ?? i.text}` : i.id;
    let g = byKey.get(key);
    if (g) g.times++;
    else {
      g = blank(`${after.seq}:${i.id}`, i.kind === 'spell' ? 'spell' : i.kind === 'triggered' ? 'triggered' : 'activated', i.source.iid ? nameOf(i.source.iid, i.source.name) : i.source.name, i.controller);
      byKey.set(key, g);
      groups.push(g);
    }
    g.items.push(i);
    addSource(g, i.source.iid);
  }

  // ── Life: damage says where it came from; the rest only when one thing can explain it ──
  const seats = after.players.filter((p) => !before.players[p.seat]?.lost).map((p) => p.seat);
  const left = new Map(seats.map((s) => [s, after.players[s].life - before.players[s].life]));
  const hit = (g: Group, seat: number, n: number) => {
    if (!n) return;
    const l = g.life.find((x) => x.seat === seat);
    if (l) l.n += n; else g.life.push({ seat, n });
    left.set(seat, (left.get(seat) ?? 0) - n);
  };
  const combat = blank(`${after.seq}:combat`, 'combat', '', null);
  const others: Group[] = [];
  const dealer = (source: { iid?: string; name?: string; controller: number }): Group => {
    const g = groups.find((x) => x.sources.some((s) => s.iid === source.iid)) ?? others.find((x) => x.sources.some((s) => s.iid === source.iid));
    if (g) return g;
    const o = blank(`${after.seq}:d:${source.iid ?? source.name}`, 'activated', source.iid ? nameOf(source.iid, source.name ?? '') : source.name ?? '', source.controller);
    addSource(o, source.iid);
    others.push(o);
    return o;
  };
  const fought = new Set<string>();
  const burnt = new Map<string, Group>();
  let links = 0;
  for (const e of events) {
    if (e.kind !== 'damage' || e.amount <= 0) continue;
    const g = e.combat ? combat : dealer(e.source);
    if (e.toSeat !== undefined) {
      // (Damage that didn't cost life: infect, or life that can't change.)
      const room = left.get(e.toSeat) ?? 0;
      if (room <= -e.amount || room < 0) { const n = Math.min(-room, e.amount); hit(g, e.toSeat, -n); if (e.combat) { addSource(g, e.source.iid); if (e.source.iid) g.hits.push({ iid: e.source.iid, seat: e.toSeat, n }); } }
    }
    if (e.toObj?.iid) { if (e.combat) fought.add(e.toObj.iid); else burnt.set(e.toObj.iid, g); }
    if (e.toObj?.iid && e.source.iid && e.source.iid !== e.toObj.iid) (g.strikes ??= []).push({ from: e.source.iid, to: e.toObj.iid, n: e.amount });
    if (e.combat && e.source.keywords?.some((k) => k.toLowerCase() === 'lifelink')) links += e.amount;
  }
  const attacker = now.overlay.combat?.attackingSeat ?? now.overlay.lastCombat?.attackingSeat;
  if (combat.sources.length) {
    combat.by = attacker ?? null;
    combat.name = combat.sources.length === 1 ? nameOf(combat.sources[0].iid, '') : '';
    if (links && attacker !== undefined && left.get(attacker) === links) hit(combat, attacker, links);
  }
  const rest = () => seats.filter((s) => left.get(s));
  if (rest().length) {
    const able = groups.filter((g) => g.items.some((i) => does(i, LIFE)));
    const said = able.map((g) => printed(g, seats));
    const sum = (s: number) => said.reduce((n, m) => n + (m?.get(s) ?? 0), 0);
    if (long) { if (said.every(Boolean)) for (const s of rest()) if (sum(s) === left.get(s)) able.forEach((g, k) => hit(g, s, said[k]!.get(s) ?? 0)); }
    else if (able.length === 1) for (const s of rest()) hit(able[0], s, left.get(s)!);
    else if (able.length > 1 && said.every(Boolean) && seats.every((s) => sum(s) === (left.get(s) ?? 0))) able.forEach((g, k) => said[k]!.forEach((n, s) => hit(g, s, n)));
    else if (able.length > 1) {
      // Several at once and no telling who did how much: together, once, with every card that had a part.
      const all = blank(`${after.seq}:life`, 'life', able.map((g) => g.name).join(', '), null);
      able.forEach((g) => g.sources.forEach((s) => addSource(all, s.iid)));
      rest().forEach((s) => hit(all, s, left.get(s)!));
      others.push(all);
    }
    // (None: a life paid, an effect done by hand. The number by the name says it already.)
  }

  // ── Cards: what it was aimed at, what died ──
  const died = new Set(events.flatMap((e) => (e.kind === 'dies' && e.obj.iid && had.has(e.obj.iid) && !on.has(e.obj.iid) ? [e.obj.iid] : [])));
  for (const g of groups) {
    for (const x of g.items.flatMap((i) => Object.values(i.targets ?? {}).flat())) {
      if ('seat' in x) { if (!g.life.some((l) => l.seat === x.seat) && !g.aimsAt.includes(x.seat)) g.aimsAt.push(x.seat); continue; }
      if (!('iid' in x) || g.sources.some((s) => s.iid === x.iid)) continue;
      if (on.has(x.iid)) { if (!g.aims.includes(x.iid)) g.aims.push(x.iid); }
      else if (long && !g.items.some((i) => does(i, died.has(x.iid) ? KILLS : REMOVES))) continue;
      else if (had.has(x.iid) && !groups.some((o) => o.dies.includes(x.iid) || o.leaves.includes(x.iid))) (died.has(x.iid) ? g.dies : g.leaves).push(x.iid);
    }
  }
  const alone = [...died].filter((d) => !groups.some((g) => g.dies.includes(d)));
  const sweepers = groups.filter((g) => g.items.some((i) => does(i, KILLS)));
  // (Over a long time: only what was destroyed, by the one thing that destroys without a target.)
  const wiped = (d: string) => sweepers.length === 1 && !Object.values(sweepers[0].items[0].targets ?? {}).flat().length && does(sweepers[0].items[0], ['destroy'])
    && events.some((e) => e.kind === 'destroyed' && e.obj.iid === d && e.seat === sweepers[0].by);
  const nobody = blank(`${after.seq}:deaths`, 'deaths', '', null);
  for (const d of alone) (burnt.get(d) ?? (fought.has(d) ? combat : (long ? wiped(d) : sweepers.length === 1 && !fought.size) ? sweepers[0] : nobody)).dies.push(d);

  const fight = combat.life.length || combat.dies.length || combat.strikes?.length ? [combat] : [];
  const dead = nobody.dies.length ? [nobody] : [];
  const out = (long ? inOrder(groups, fight, [...others, ...dead], events, new Set(was.stack.items.map((i) => i.id))) : [...fight, ...dead, ...groups, ...others])
    .filter((g) => (g.aims.length > 0 && g.items.some((i) => stopped?.has(i.id))) || g.life.some((l) => l.n) || g.dies.length || g.leaves.length || (g.kind === 'combat' && g.strikes?.length) || (g.kind !== 'spell' && (g.aims.length || g.aimsAt.length))
      // A trigger with nothing to point at is still told, unless it is yours on your own turn: you did it.
      || (g.kind === 'triggered' && !(g.by === ME && after.activeSeat === ME)));
  return out.map(({ items, ...m }) => ({ ...m, items: items.map((i) => i.id), life: m.life.filter((l) => l.n) }));
}

/** Nothing to point at: "it triggered". The first to go when the show falls behind. */
export const plain = (m: Moment) => !m.life.length && !m.dies.length && !m.leaves.length && !m.aims.length && !m.aimsAt.length && !m.strikes?.length;
/** Waiting behind the one on the board. Older ones are dropped: the show is about now, and the log has everything. */
export const MAX_WAITING = 3;
export function enqueue<T extends { moment: Moment }>(queue: T[], fresh: T[]): T[] {
  const [first, ...rest] = [...queue, ...fresh];
  if (!first) return queue;
  let wait = rest;
  if (wait.length > MAX_WAITING) wait = wait.filter((x) => !plain(x.moment));
  return [first, ...wait.slice(-MAX_WAITING)];
}
/** How long it stays, in ms. */
export const staysFor = (m: Moment) => (m.kind === 'away' || m.kind === 'turn' ? 4200 : plain(m) ? 1500 : m.life.length + m.dies.length > 3 ? 2600 : 2200);
