/**
 * A move by hand while a question is open (701.21a, 701.9a, 118.3).
 *
 * A player asked to discard, sacrifice, exile, return, put away or tap something of their own may do it on the table instead of on
 * the question. It is never one more on top of the answer: a move that does to what is offered just what choosing it would do IS
 * the answer, or is refused with how many are asked for. No question has to say so: the engine tries the choice and looks at what
 * became of the cards. Anything else goes by hand as always, and a card that left is offered no longer (`offeredChanged`).
 */
import { apply } from '@/game/core';
import type { TableEvent, TableState, ZoneId } from '@/game/types';
import type { Answer, Question } from '../stack/resolve';
import type { RulesAction, RulesSnapshot, RulesStepResult } from './live';
import { defaultAnswer } from './sandbox';

type Asking = NonNullable<RulesSnapshot['pending']>;
export interface Tries {
  step: (table: TableState, action: RulesAction) => RulesStepResult;
  problem: (q: Question, a: Answer, asked: Asking['kind']) => string | null;
  snapshotOf: (table: TableState) => RulesSnapshot | null;
}

/** The cards a question offers. */
export function offered(q: Question | undefined): string[] {
  switch (q?.kind) {
    case 'choose_objects': return q.among;
    case 'search': return [...new Set([...q.among, ...q.unsure])];
    case 'dig': case 'order_library': return q.cards;
    default: return [];
  }
}

/** One thing done by hand to some cards: all of them moved to the same place, or tapped, or untapped. */
type Done = { iids: string[]; to?: ZoneId; bottom?: boolean; tapped?: boolean };
function doneTo(events: readonly TableEvent[]): Done | null {
  const each = events.map((e): Done | null => (e.type === 'move' ? { iids: e.iids, to: e.to, bottom: e.to === 'library' && e.where === 'bottom' } : e.type === 'tap' ? { iids: e.iids, tapped: e.tapped } : null));
  const [first] = each;
  if (!first || each.some((d) => !d || d.to !== first.to || d.bottom !== first.bottom || d.tapped !== first.tapped)) return null;
  return { ...first, iids: [...new Set(each.flatMap((d) => d!.iids))] };
}
const happens = (e: TableEvent, d: Done): string[] =>
  e.type === 'move' && d.to === e.to && (d.to !== 'library' || !!d.bottom === (e.where === 'bottom')) ? e.iids : e.type === 'tap' && d.tapped === e.tapped ? e.iids : [];

/** Choosing these cards, as the question takes its answer. */
function choosing(q: Question, ids: string[]): Answer {
  const rest = (all: string[]) => all.filter((x) => !ids.includes(x));
  return q.kind === 'dig' ? { top: ids, away: rest(q.cards) } : q.kind === 'order_library' ? { top: rest(q.cards), away: ids } : ids;
}
/** Some legal choice of at least one card, when what was moved isn't one itself. */
function another(q: Question, first: string[]): string[] {
  if (q.kind !== 'choose_objects' && q.kind !== 'search' && q.kind !== 'dig') return first.slice(0, 1);
  const pool = q.kind === 'dig' ? q.fit : offered(q), n = Math.min(Math.max(1, q.min ?? 0, q.kind === 'choose_objects' && q.allOrNone ? q.max : 0), pool.length);
  const own = q.kind === 'dig' ? [] : (defaultAnswer(q, () => 0.5) as string[]);
  return own.length ? own : [...new Set([...first.filter((x) => pool.includes(x)), ...pool])].slice(0, n);
}

/** Would choosing `ids` do to every one of them what was done by hand? Tried on the table as it is; what else is asked on the way gets a plain answer. */
function wouldDo(table: TableState, p: Asking, q: Question, ids: string[], d: Done, on: Tries): boolean {
  if (!ids.length) return false;
  const left = new Set(ids);
  let t = table, action: RulesAction = { kind: 'answer', seat: p.seat, answer: choosing(q, ids) };
  for (let k = 0; k < 8; k++) {
    const r = on.step(t, action);
    if (r.error) return false;
    for (const e of r.events) { for (const x of happens(e, d)) left.delete(x); t = apply(t, e); }
    if (!left.size) return true;
    const now = on.snapshotOf(t), next = now?.pending, then = next && now!.private[String(next.seat)]?.question;
    // (Only as long as the same thing is being done: a later one may well move the same cards.)
    if (!next || !then || !(next.kind === 'replay' || (next.kind === p.kind && (next as { itemId?: string }).itemId === (p as { itemId?: string }).itemId))) return false;
    // (What it costs is paid without the mana being counted, so that a cost given up doesn't end it.)
    action = { kind: 'answer', seat: next.seat, answer: then.kind === 'pay' ? (then.mana ? { self: true } : true) : defaultAnswer(then, () => 0.5) };
  }
  return false;
}

/** What the move by hand is to the question open: its answer; refused, with why (nothing moves, and it stays open); or null, about something else. */
export function handAnswer(table: TableState, snap: RulesSnapshot, action: RulesAction, on: Tries): { answer: Answer } | { error: string } | null {
  const p = snap.pending;
  if (!p || (action.kind !== 'manual' && action.kind !== 'by_hand') || ('edit' in action && action.edit) || p.seat !== action.seat) return null;
  // (Attackers get tapped, targets are only pointed at: neither question asks to do it.)
  if (p.kind === 'combat' || p.kind === 'targets') return null;
  const q = snap.private[String(p.seat)]?.question, d = doneTo(action.events ?? []), offers = new Set(offered(q));
  if (!q || !d?.iids.length || !d.iids.every((x) => offers.has(x))) return null;
  const why = on.problem(q, choosing(q, d.iids), p.kind), verb = q.kind === 'choose_objects' ? q.gives : undefined;
  // (A sacrifice or a discard may end up elsewhere, 614.6; it is one all the same.)
  if (!(verb && d.to === 'graveyard') && !wouldDo(table, p, q, why ? another(q, d.iids) : d.iids, d, on)) return null;
  const n = d.iids.length;
  const [min, max] = q.kind === 'order_library' ? [q.cards.length, q.cards.length] : [('min' in q && q.min) || 0, ('max' in q ? q.max : undefined) ?? Infinity];
  const wrong = n > max ? max : n < min ? min : null;
  if (wrong !== null) return { error: `You are asked to ${verb ?? 'choose'} ${wrong}, not ${n}: nothing was moved` };
  return why ? { error: why } : { answer: choosing(q, d.iids) };
}

const lies = (t: TableState, iid: string) => { const c = t.cards[iid]; return c ? `${t.players.findIndex((p) => Object.values(p.zones).some((z) => z?.includes(iid)))} ${Object.entries(t.players[c.owner]?.zones ?? {}).find(([, z]) => z?.includes(iid))?.[0]} ${c.controller} ${c.tapped}` : ''; };
/** Is a card the open question offers somewhere else now, or somebody else's, or tapped? */
export function offeredChanged(before: TableState, after: TableState, q: Question | undefined): boolean {
  return offered(q).some((x) => lies(before, x) !== lies(after, x));
}
