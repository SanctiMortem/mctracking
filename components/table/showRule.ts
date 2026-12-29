/**
 * What the board shows, and when (Gabo, 2026-12-26: "nice but not clear… show the one it's causing you to hold priority…
 * if you have pass all then show a recap of the whole turn"). One rule for every pass setting:
 *
 *   The board shows what the game stops you for, before it happens and as it happens;
 *   everything that goes by without you is summed up once, when the turn ends.
 *
 * So "Hold every priority" sees each thing one by one, the standing settings (until something targets me, when I could
 * answer, hold next) see the one that stopped them, and "Pass this turn" or a player who is out sees one recap a turn.
 * 'all' is the older show: everything acted out as it happens, no recap.
 *
 * Pure, from this seat's own view (seat 0 is this phone): a stack item and its targets are public.
 */
import type { TableState } from '@/game';
import type { Effect } from '@/rules/behaviour/types';
import { passLevelOf, snapshotOf } from '@/rules/engine/live';
import type { StackItem } from '@/rules/stack/stack';
import { shownDef } from '@/game/faceDown';

import type { Moment } from './moments';
import { passTurnStop } from './usePassTurn';

const SEAT = 0;

export type ShowMode = 'off' | 'stops' | 'all';

/** Why the game waits for this player here. */
export type Why = 'you' | 'card' | 'spell' | 'could' | 'next' | 'all' | 'priority';
export interface Stop { item: StackItem; why: Why; /** 'card': the one of yours it is aimed at. */ iid?: string }

/** The thing on the stack the game stopped this player for; null: no stop, their own item, or a question (that is asked, not shown). */
export function stopOf(state: TableState, passing = false): Stop | null {
  const snap = snapshotOf(state);
  if (!snap || passing || state.phase !== 'playing' || state.players[SEAT]?.lost || snap.pending || snap.stack.priority !== SEAT) return null;
  const item = snap.stack.items[snap.stack.items.length - 1];
  if (!item || item.controller === SEAT) return null;
  if (passTurnStop(state, snap as never) === 'targeted') {
    const all = Object.values(item.targets).flat();
    if (all.some((t) => 'seat' in t && t.seat === SEAT)) return { item, why: 'you' };
    const mine = all.find((t) => 'iid' in t && !!t.iid && state.cards[t.iid]?.controller === SEAT) as { iid: string } | undefined;
    return mine ? { item, why: 'card', iid: mine.iid } : { item, why: 'spell' };
  }
  const next = snap.handStop === SEAT || snap.holds?.includes(SEAT);
  // (Hold next goes on top of a standing hold: the stop is its own.)
  const why: Why = next && (snap.holdCould?.includes(SEAT) || snap.holdAll?.includes(SEAT)) ? 'next'
    : snap.holdCould?.includes(SEAT) || passLevelOf(snap, SEAT) === 'respond' ? 'could'
    : next ? 'next'
    : snap.holdAll?.includes(SEAT) ? 'all' : 'priority';
  return { item, why };
}

/** What it is about to do, in one or two words for the arrow's end. `word`: a key under table.show.will; `n`: its number. */
export interface Will { word: string; n?: number; tone: 'bad' | 'good' | 'aim'; /** No target: "each creature", "each opponent"… a key under table.show.each. */ each?: string; /** …and nothing else is asked of them ("each creature", not "each creature with flying"): the board can mark them. */ whole?: boolean; /** It makes them smaller ('−3/−3'; '': by a number not known yet), and by how much of their toughness (0: not known, or none). */ shrinks?: { what: string; toughness: number } }

const HARM = ['exile', 'destroy', 'damage', 'counter_spell', 'bounce', 'return_to_hand', 'tap', 'sacrifice', 'gain_control', 'fight', 'discard', 'mill', 'lose_life', 'phase_out', 'remove_counters'];
const HELP = ['pump', 'add_counters', 'put_counters', 'gain_life', 'untap', 'regenerate', 'draw'];
/** Kinds with a word of their own (locales: table.show.will.<kind>). */
const WORDS = [...HARM, ...HELP, 'attach', 'transform', 'copy_spell', 'change_targets', 'create_token', 'search_library', 'scry', 'surveil'];
const EACH: Record<string, string> = { creature: 'creature', permanent: 'permanent', artifact: 'artifact', enchantment: 'enchantment', land: 'land' };

/** A change with a negative number in it (−3/−3, −1/−0, a −1/−1 counter) is harm. */
function shrinksBy(e: Effect): Will['shrinks'] {
  const X = (a: unknown) => { const by = (a as { by?: number })?.by; return typeof by === 'number' && by < 0 ? ((a as { multiply?: unknown }).multiply === 'X' ? '−X' : '?') : null; };
  if (e.kind === 'pump' && (X(e.power) || X(e.toughness))) { const p = X(e.power) ?? '−0', t = X(e.toughness) ?? '−0'; return { what: `${p}${t}`.includes('?') ? '' : `${p}/${t}`, toughness: 0 }; }
  const signed = (n: number, like: number) => `${n < 0 || (n === 0 && like < 0) ? '−' : '+'}${Math.abs(n)}`;
  if (e.kind === 'pump' && typeof e.power === 'number' && typeof e.toughness === 'number' && (e.power < 0 || e.toughness < 0)) return { what: `${signed(e.power, e.toughness)}/${signed(e.toughness, e.power)}`, toughness: Math.max(0, -e.toughness) };
  const m = e.kind === 'add_counters' ? /^-(\d+)\/-(\d+)$/.exec(e.counter) : null;
  if (!m || e.kind !== 'add_counters') return undefined;
  const n = typeof e.amount === 'number' ? e.amount : 1;
  return { what: `−${+m[1] * n}/−${+m[2] * n}`, toughness: +m[2] * n };
}

export function willDo(item: StackItem): Will | null {
  const aimed = Object.values(item.targets).flat().length > 0;
  const flat = (es: Effect[]): Effect[] => es.flatMap((e) => { const inner = (e as { effects?: Effect[] }).effects; return e.kind === 'may' || e.kind === 'if' || e.kind === 'target' ? (Array.isArray(inner) ? flat(inner) : [e]) : [e]; });
  const e = flat(item.effects ?? []).find((x) => WORDS.includes(x.kind) || x.kind === 'keyword_action');
  if (!e) return aimed ? { word: 'targets', tone: 'aim' } : null;
  const shrinks = shrinksBy(e), tone = shrinks || HARM.includes(e.kind) ? 'bad' as const : HELP.includes(e.kind) ? 'good' as const : 'aim' as const;
  const amount = (e as { amount?: unknown }).amount;
  const n = (e.kind === 'damage' || e.kind === 'lose_life' || e.kind === 'gain_life' || e.kind === 'draw' || e.kind === 'mill') && typeof amount === 'number' ? amount : undefined;
  const spec = ((e as { to?: unknown; what?: unknown; who?: unknown }).to ?? (e as { what?: unknown }).what ?? (e as { who?: unknown }).who) as { quantifier?: string; types?: string[] } | string | undefined;
  const each = aimed ? undefined
    : typeof spec === 'string' ? (spec === 'each_opponent' ? 'opponent' : spec === 'each_player' ? 'player' : undefined)
    : spec?.quantifier === 'each' || spec?.quantifier === 'all' ? EACH[spec.types?.[0] ?? 'permanent'] : undefined;
  const whole = !!each && typeof spec === 'object' && Object.keys(spec).every((k) => k === 'quantifier' || k === 'types') && (spec.types?.length ?? 0) <= 1;
  if (e.kind === 'keyword_action') return { word: `kw:${String((e as { name?: string }).name ?? '')}`, tone: 'aim', each };
  const kind: string = e.kind;
  return { word: kind === 'bounce' ? 'return_to_hand' : kind === 'put_counters' ? 'add_counters' : kind, ...(n !== undefined ? { n } : {}), tone, each, ...(whole ? { whole } : {}), ...(shrinks ? { shrinks } : {}) };
}

/** Is this moment acted out as it happens? Otherwise it goes by, into the turn's recap. `seen`: the stack items this player was stopped for. */
export function livesNow(m: Moment, before: TableState, { mode, seen }: { mode: ShowMode; seen: ReadonlySet<string> }): boolean {
  if (mode === 'off') return false;
  if (mode === 'all' || m.kind === 'away' || m.kind === 'turn') return true;
  if (m.by === SEAT || m.items.some((id) => seen.has(id))) return true;
  const mine = (iid: string) => before.cards[iid]?.controller === SEAT;
  // A fight you were in: you were asked about it (attacked, blocks), or it is your own.
  if (m.kind === 'combat') return m.life.some((l) => l.seat === SEAT) || m.sources.some((s) => mine(s.iid)) || m.dies.some(mine) || !!m.strikes?.some((x) => mine(x.from) || mine(x.to));
  return false;
}

/** A whole turn as one picture: each life, what died or left on every board, what is new on the others'; less what was acted out already (`shown`). null: nothing left to tell. */
export function turnChanges(start: TableState, end: TableState, shown: { life?: ReadonlyMap<number, number>; gone?: ReadonlySet<string> } = {}): Moment | null {
  if (start.players.length !== end.players.length || end.phase !== 'playing' || start.phase !== 'playing') return null;
  const on = new Set(end.players.flatMap((p) => p.zones.battlefield));
  const had = new Set(start.players.flatMap((p) => p.zones.battlefield));
  const buried = new Set(end.players.flatMap((p) => p.zones.graveyard));
  // (A player who went out: everything of theirs went, and that is said in two words.)
  const lost = start.players.flatMap((p) => (end.players[p.seat].lost ? [] : p.zones.battlefield)).filter((i) => !on.has(i) && !shown.gone?.has(i));
  const m: Moment = {
    id: `${end.seq}:turn`, kind: 'turn', turnOf: start.activeSeat, sources: [], items: [], name: '', by: null, times: 1, hits: [], aims: [], aimsAt: [],
    life: end.players.map((p) => ({ seat: p.seat, n: p.life - start.players[p.seat].life - (shown.life?.get(p.seat) ?? 0) })).filter((l) => l.n),
    // (A token that is gone left no trace: never called a death.)
    dies: lost.filter((i) => buried.has(i)), leaves: lost.filter((i) => !buried.has(i)),
    arrives: [...on].filter((i) => {
      const c = end.cards[i];
      return !had.has(i) && !!c && c.controller !== SEAT && (c.faceDown || !/\bLand\b/.test((shownDef(end, c)?.typeLine ?? '').split(' — ')[0]));
    }),
    out: end.players.filter((p) => p.lost && !start.players[p.seat].lost).map((p) => p.seat),
  };
  // My own turn: I did it, and saw it. Only what was done to me in it is worth a picture (Gabo, 2026-12-27: "Your turn:" with nothing under it is pointless).
  if (start.activeSeat === SEAT && !m.out!.length && !m.life.some((l) => l.seat === SEAT && l.n < 0) && !lost.some((i) => start.cards[i]?.controller === SEAT)) return null;
  return m.life.length || lost.length || m.arrives!.length || m.out!.length ? m : null;
}
