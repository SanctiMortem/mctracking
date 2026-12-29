/**
 * There is always a way on: no table exists in which every answer to what is asked, or the pass of the player with priority, is refused.
 * Looked at as the table is, and as it would be had the player asked moved a card by hand, with something watching for it: the games
 * and scenes themselves make few moves by hand, and the dead end of 28 December 2026 (blocks being asked, a creature sacrificed by hand,
 * a trigger under the question) needs one. Those are tried beside the game, and nothing of them stays in it.
 */
import { apply } from '@/game/core';
import type { SeatId, TableEvent, TableState } from '@/game/types';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { rngOf } from '@/rules/ai/types';
import { rulesStep, type RulesAction } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';
import { defaultAnswer } from '@/rules/engine/sandbox';
import type { Question } from '@/rules/stack/resolve';
import { offered } from './questions';
import { snap, type Check } from './types';

const step = (t: TableState, a: RulesAction, b: BehaviourOf) => { try { return rulesStep(t, a, b, rngOf(3)); } catch (e) { return { events: [] as TableEvent[], error: `threw: ${(e as Error).message}` }; } };

/** The first thing that is accepted now and the table after it, or why nothing is. Null: nobody is waited for. */
export function wayOnFrom(t: TableState, b: BehaviourOf): { next: TableState } | { why: string } | null {
  const s = snap(t), p = s?.pending;
  if (!s || s.stuck || t.phase !== 'playing' || t.step === undefined || t.players.filter((x) => !x.lost).length < Math.min(2, t.players.length)) return null;
  if (!p) {
    const seat = s.stack.priority;
    if (seat === null) return null;
    const r = step(t, { kind: 'pass', seat }, b);
    return r.error ? { why: `the pass of the player with priority is refused: ${r.error}` } : { next: r.events.reduce(apply, t) };
  }
  const q: Question | undefined = s.private[String(p.seat)]?.question;
  if (!q) return { why: `"${p.text}" is open and nobody is asked it` };
  const said = new Set<string>();
  for (const answer of [defaultAnswer(q, rngOf(3)), ...offered(q)]) {
    const r = step(t, { kind: 'answer', seat: p.seat, answer }, b);
    if (!r.error) return { next: r.events.reduce(apply, t) };
    said.add(r.error);
  }
  // (601.2, 602.2b: what is being announced can be taken back. A declaration, a discard or a resolution's choice can't: that is no way on.)
  if (!(p.kind === 'targets' ? p.back : p.kind === 'replay' && ['cast', 'activate', 'turn_face_up', 'unlock'].includes(p.action.kind))) return { why: `"${p.text}": every answer is refused: ${[...said].join(' / ')}` };
  const r = step(t, { kind: 'cancel', seat: p.seat }, b), next = r.error ? t : r.events.reduce(apply, t);
  return !r.error && JSON.stringify(snap(next)?.pending) !== JSON.stringify(p) ? { next } : { why: `"${p.text}": every answer is refused: ${[...said].join(' / ')}` };
}

const WATCHER = 'way-on-watcher', FODDER = 'way-on-fodder';
const plain = (id: string, power: string) => ({ id, name: id, typeLine: 'Creature — Spirit', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], manaCost: '', manaValue: 0, power, toughness: '3' });
/** "Whenever a creature dies, you gain 1 life", which no player of the game has: anything that dies puts something on the stack. */
const known = (name: string, abilities: unknown[]) => ({ oracleId: name, name, layout: 'normal', faces: [{ name, abilities }], coverage: 'full' }) as unknown as CardBehaviour;
const WATCHING = known(WATCHER, [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'a', types: ['creature'] } }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]);
const PLAIN = known(FODDER, []);

/** The table with the watcher beside the seat's own cards and a creature to move, on the battlefield or in hand, and the behaviours that know them. */
function watched(t: TableState, seat: SeatId, b: BehaviourOf, held = false): { table: TableState; behaviourOf: BehaviourOf } | null {
  const like = Object.values(t.cards)[0];
  if (!like) return null;
  const card = (iid: string) => ({ iid, defId: iid, owner: seat, controller: seat, tapped: true, faceDown: false, counters: {}, faceIndex: 0, enteredTurn: 0 }) as unknown as typeof like;
  return {
    table: { ...t, defs: { ...t.defs, [WATCHER]: plain(WATCHER, '0') as never, [FODDER]: plain(FODDER, '0') as never }, cards: { ...t.cards, [WATCHER]: card(WATCHER), [FODDER]: card(FODDER) },
      players: t.players.map((p) => (p.seat === seat ? { ...p, zones: { ...p.zones, battlefield: [...p.zones.battlefield, WATCHER, ...(held ? [] : [FODDER])], ...(held ? { hand: [...p.zones.hand, FODDER] } : {}) } } : p)) },
    behaviourOf: (id) => (id === WATCHER ? WATCHING : id === FODDER ? PLAIN : b(id)),
  };
}

/**
 * What nobody can go on from once the player who is asked has moved a creature by hand: into the graveyard one they are not offered, then
 * one they are; and onto the battlefield one more, which makes a real choice of what was none ("sacrifice a creature" with a single one),
 * so that what was answered since answers another question (found by R7b-220, 28 December 2026).
 */
export function afterByHand(t: TableState, b: BehaviourOf): string[] {
  const s = snap(t), p = s?.pending, q = p && s.private[String(p.seat)]?.question, w = q ? watched(t, p.seat, b) : null;
  if (!p || !q || !w) return [];
  const own = 'among' in q ? (q.among as string[]).find((x) => w.table.players[p.seat].zones.battlefield.includes(x)) : undefined;
  const more = watched(t, p.seat, b, true)!;
  const tries = [[w, FODDER, 'graveyard', 'a creature not offered was put into the graveyard'], ...(own ? [[w, own, 'graveyard', 'a card it offers was put into the graveyard'] as const] : []), [more, FODDER, 'battlefield', 'one more creature was put onto the battlefield']] as const;
  return tries.flatMap(([on0, iid, to, what]) => {
    const r = step(on0.table, { kind: 'manual', seat: p.seat, events: [{ type: 'move', seat: p.seat, iids: [iid], to }] }, on0.behaviourOf);
    // (Refused, the table is as it was, and that has its way on.)
    if (r.error) return [];
    let now = r.events.reduce(apply, on0.table);
    for (let i = 0; i < 6; i++) {
      const on = wayOnFrom(now, w.behaviourOf);
      if (!on) break;
      if ('why' in on) return [`${on.why.slice(-160)} · "${q.text}" was open, ${what} by hand, and ${i} later`];
      now = on.next;
    }
    return [];
  });
}

export const wayOn: Check = {
  name: 'there is always a way on', deep: true, rules: '117.3, 117.5, 603.3, 608.2',
  asserts: 'some answer to what is asked, or the pass of the player with priority, is accepted: as the table is, and after a move by hand while a question is open: of a card, offered or not, that sets something off, and of one more creature onto the battlefield, which can make an earlier choice a real one',
  run: (s, say) => {
    const now = wayOnFrom(s.after, s.behaviourOf), kind = s.now?.pending?.kind ?? 'priority';
    if (now && 'why' in now) say(`no way on: ${kind}`, now.why);
    else if (now) for (const w of afterByHand(s.after, s.behaviourOf)) say(`no way on after a move by hand: asked ${kind}`, w);
  },
};
