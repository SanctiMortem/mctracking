/**
 * What the others did since your last turn, for the line above the buttons as the turn comes to you (EventLine.tsx,
 * docs/SPLIT_TABLE.md). Written down from the states this phone sees go by, so it knows no more than the player:
 * a face-down card is "a face-down card", a hand is never named.
 *
 * A turn joined halfway (the app opened during it, a table that jumped several turns) has no recap: half of one reads
 * like all of it, which is what was wrong with leaving the last notice up.
 */
import { useRef } from 'react';

import type { SeatId, TableState } from '@/game';
import { shownDef, viewerName } from '@/game/faceDown';
import { snapshotOf } from '@/rules/engine/live';
import type { StackItem } from '@/rules/stack/stack';

import { tw } from './words';

const SEAT = 0;

interface Did { seq: number; what: 'cast' | 'land' | 'other' | 'lost' | 'attack'; name: string; key: string; seat?: SeatId }

/** One turn of another player, as seen from this phone. */
export interface TurnNote {
  turn: number;
  seat: SeatId;
  did: Did[];
  /** Your life and poison as it began, and now. */
  life: [number, number];
  poison: [number, number];
}

export interface Recap {
  /** The turns it covers, for the log. */
  from: number;
  key: string;
  title: string;
  /** What changed for you first, then what each of them played. */
  detail: string;
  /** Players in it. */
  players: number;
}

const itemsOf = (s: TableState): StackItem[] => {
  const stack = snapshotOf(s)?.stack;
  return stack ? [...stack.history.map((h) => h.item), ...stack.items] : [];
};
const nameIn = (s: TableState, iid: string) => (s.cards[iid]?.faceDown ? tw('recap.faceDown') : shownDef(s, s.cards[iid])?.name ?? viewerName(s, iid));
const fieldOf = (s: TableState) => new Set(s.players.flatMap((p) => p.zones.battlefield));

/** What happened between two states, added to the notes. Pure. */
export function noteTurn(notes: TurnNote[], before: TableState, after: TableState): TurnNote[] {
  if (before === after || after.players.length < 2) return notes;
  if (after.phase !== 'playing' || before.players.length !== after.players.length) return [];
  let out = notes;
  // Undone: what it did is gone too.
  if (after.seq < before.seq) out = out.filter((n) => n.turn <= after.turn).map((n) => ({ ...n, did: n.did.filter((d) => d.seq <= after.seq) }));
  // Turns went by unseen: nothing whole can be said of them.
  if (after.turn > before.turn + 1) return [];
  const mine = after.activeSeat === SEAT;
  if (after.turn > before.turn && !mine) {
    // My turn is over: what came before it is old.
    if (before.activeSeat === SEAT) out = [];
    const me = after.players[SEAT];
    out = [...out, { turn: after.turn, seat: after.activeSeat, did: [], life: [me.life, me.life], poison: [me.poison, me.poison] }];
  }
  // (The step that passes the turn to me is still the end of theirs.)
  const open = out[out.length - 1];
  if (!open || (mine && before.activeSeat === SEAT)) return out;
  if (after.seq < before.seq) return [...out.slice(0, -1), { ...open, life: [open.life[0], after.players[SEAT].life], poison: [open.poison[0], after.players[SEAT].poison] }];

  const fresh: Did[] = [];
  const add = (what: Did['what'], key: string, name: string, seat?: SeatId) => {
    if (!open.did.some((d) => d.key === key) && !fresh.some((d) => d.key === key)) fresh.push({ seq: after.seq, what, key, name, ...(seat !== undefined ? { seat } : {}) });
  };
  const known = new Set(itemsOf(before).map((i) => i.id));
  // (A spell that resolves was told when it was cast: on the stack a moment ago, or cast in this very step.)
  const castNow = new Set((snapshotOf(before)?.stack.items ?? []).flatMap((i) => (i.kind === 'spell' && i.source.iid ? [i.source.iid] : [])));
  for (const it of itemsOf(after)) {
    if (it.kind !== 'spell' || !it.source.iid) continue;
    if (known.has(it.id)) continue;
    castNow.add(it.source.iid);
    if (it.copy || it.controller !== open.seat) continue;
    add('cast', `s:${it.id}`, after.cards[it.source.iid]?.faceDown ? tw('recap.faceDown') : it.source.name);
  }
  const was = fieldOf(before);
  const now = fieldOf(after);
  for (const iid of now) {
    const c = after.cards[iid];
    if (was.has(iid) || !c || c.controller !== open.seat || castNow.has(iid)) continue;
    const land = !c.faceDown && !c.isToken && /\bLand\b/.test((shownDef(after, c)?.typeLine ?? '').split(' — ')[0]);
    add(land ? 'land' : 'other', `b:${iid}`, nameIn(after, iid));
  }
  for (const iid of was) {
    if (before.cards[iid]?.controller === SEAT && !now.has(iid)) add('lost', `x:${iid}:${after.seq}`, viewerName(before, iid));
  }
  const combat = snapshotOf(after)?.overlay.combat;
  if (combat?.attackingSeat === open.seat) for (const a of combat.attackers) if (after.players[a.defender]) add('attack', `a:${a.defender}`, after.players[a.defender].name, a.defender);
  const me = after.players[SEAT];
  if (!fresh.length && open.life[1] === me.life && open.poison[1] === me.poison) return out;
  return [...out.slice(0, -1), { ...open, did: [...open.did, ...fresh], life: [open.life[0], me.life], poison: [open.poison[0], me.poison] }];
}

/** "Forest, Bear ×2 and 1 more". */
function list(names: string[], max: number): string {
  const count = new Map<string, number>();
  for (const n of names) count.set(n, (count.get(n) ?? 0) + 1);
  const all = [...count].map(([n, k]) => (k > 1 ? `${n} ×${k}` : n));
  const shown = all.slice(0, max).join(', ');
  return all.length > max ? tw('event.andMore', { names: shown, n: all.length - max }) : shown;
}

/** The notes in words; null when there is no whole turn to tell. */
export function recapOf(state: TableState, notes: TurnNote[]): Recap | null {
  if (!notes.length) return null;
  const who = (n: TurnNote) => state.players[n.seat]?.name ?? '';
  const of = (n: TurnNote, ...what: Did['what'][]) => n.did.filter((d) => what.includes(d.what)).map((d) => d.name);
  const one = notes.length === 1;
  const hitMe = notes.filter((n) => n.did.some((d) => d.what === 'attack' && d.seat === SEAT));
  const life: [number, number] = [notes[0].life[0], notes[notes.length - 1].life[1]];
  const poison = notes[notes.length - 1].poison[1] - notes[0].poison[0];
  const lost = notes.flatMap((n) => of(n, 'lost'));
  const bits = [
    hitMe.length ? (one ? tw('recap.attackedYou') : tw('recap.attackedYouBy', { names: [...new Set(hitMe.map(who))].join(', ') })) : '',
    life[0] !== life[1] ? tw('recap.life', { from: life[0], to: life[1] }) : '',
    poison > 0 ? tw('sq.poison', { n: poison }) : '',
    lost.length ? tw('recap.lost', { names: list(lost, 2) }) : '',
  ];
  if (one) {
    const n = notes[0];
    const cast = of(n, 'cast'), land = of(n, 'land'), other = of(n, 'other');
    const others = n.did.filter((d) => d.what === 'attack' && d.seat !== SEAT).map((d) => d.name);
    bits.push(
      others.length ? tw('recap.attacked', { names: others.join(', ') }) : '',
      cast.length ? tw('recap.cast', { names: list(cast, 3) }) : '',
      land.length ? tw('recap.land', { names: list(land, 2) }) : '',
      other.length ? tw('recap.other', { names: list(other, 2) }) : '',
    );
  } else {
    for (const n of notes) {
      const all = of(n, 'cast', 'other', 'land');
      if (all.length) bits.push(`${who(n)}: ${list(all, 2)}`);
    }
    // Those with nothing to tell, together and last.
    const idle = notes.filter((n) => !of(n, 'cast', 'other', 'land').length).map(who);
    if (idle.length) bits.push(`${[...new Set(idle)].join(', ')}: ${tw('recap.nothing')}`);
  }
  // Nobody did anything and nothing happened to me: no recap at all, not "played nothing" (Gabo, 2026-12-27).
  if (!notes.some((n) => n.did.length) && !bits.slice(0, 4).some(Boolean)) return null;
  const words = bits.filter(Boolean).join(' · ') || tw('recap.nothing');
  return {
    from: notes[0].turn,
    key: `${notes[0].turn}-${notes[notes.length - 1].turn}`,
    title: one ? tw('recap.title', { name: who(notes[0]) }) : tw('recap.titleAll'),
    detail: words.charAt(0).toUpperCase() + words.slice(1),
    players: notes.length,
  };
}

/** The recap, on this phone's own turn only. */
export function useTurnRecap(state: TableState): Recap | null {
  const ref = useRef<{ prev: TableState; notes: TurnNote[] }>({ prev: state, notes: [] });
  // Kept in step with the state as it is drawn: drawing the same state twice changes nothing.
  if (ref.current.prev !== state) ref.current = { prev: state, notes: noteTurn(ref.current.notes, ref.current.prev, state) };
  return state.phase === 'playing' && state.activeSeat === SEAT ? recapOf(state, ref.current.notes) : null;
}
