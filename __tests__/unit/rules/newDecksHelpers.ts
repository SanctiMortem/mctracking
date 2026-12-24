/**
 * Shared idioms for the "new decks" live-table tests (liveNewDecks*.test.ts): made-up cards whose
 * records are given directly, driven through the phone path (LiveTable).
 */
import { apply } from '@/game';
import type { TableEvent } from '@/game';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec, orPlain } from './liveTable';

export const rec = (name: string, abilities: Ability[], more: { name: string; abilities: Ability[]; manaCost?: string; loyalty?: number }[] = []): CardBehaviour =>
  ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }, ...more] }) as unknown as CardBehaviour;
export const spell = (name: string, effects: Effect[], more: Ability[] = []) => rec(name, [...more, { kind: 'spell', effects }]);
export const THIS = { quantifier: 'this' } as const;
export const THAT = { quantifier: 'that' } as const;

export const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Mountain: ['Basic Land — Mountain', '({T}: Add {R}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4, '{3}{R}'],
  Elf: ['Creature — Elf Druid', '', ['1', '1'], 1, '{G}'],
  Wolf: ['Creature — Wolf', '', ['3', '3'], 3, '{2}{G}'],
  Hero: ['Legendary Creature — Human Soldier', '', ['3', '3'], 3, '{2}{W}'],
};

export type Q = NonNullable<LiveTable['question']>;
/** Answer the question being asked, or pass priority, until the stack is empty and nothing is asked. */
export function settle(g: LiveTable, answer: (q: Q) => unknown = () => true) {
  for (let i = 0; i < 80; i++) {
    const s = g.snap;
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: orPlain(g.question!, answer(g.question!)) }); continue; }
    if (!s.stack.items.length) return g;
    g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  throw new Error('did not settle');
}
/** Everyone passes until something is asked (or `max` passes). */
export function toQuestion(g: LiveTable, max = 40) {
  for (let i = 0; i < max && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  return g;
}
/** Pass / answer until the table reaches `step` of turn-player `seat` (answers come from `answer`). */
export function until(g: LiveTable, stop: (g: LiveTable) => boolean, answer: (q: Q) => unknown = () => [], max = 200) {
  for (let i = 0; i < max && !stop(g); i++) {
    const s = g.snap;
    if (s.pending) g.act({ kind: 'answer', seat: s.pending.seat, answer: orPlain(g.question!, answer(g.question!)) });
    else g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  if (!stop(g)) throw new Error(`did not get there (step ${g.t.step}, turn ${g.t.turn}, active ${g.t.activeSeat})`);
  return g;
}
export const cast = (g: LiveTable, name: string, seat = 0) => g.act({ kind: 'cast', seat, iid: g.hand(name, seat), pay: { self: true } });
export const names = (g: LiveTable, zone: 'battlefield' | 'graveyard' | 'hand' | 'exile' | 'command' | 'library', seat = 0) => g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].defId].name);
/** The choices of the question being asked (none when it isn't a choice among objects). */
export const among = (g: LiveTable): string[] => (g.question as { among?: string[] } | undefined)?.among ?? [];
export const notes = (g: LiveTable) => g.snap.notes.join('\n');
export const nameOf = (g: LiveTable, iid: string) => g.t.defs[g.t.cards[iid].defId].name;
/** Apply a table event outside the engine (setup). */
export function setup(g: LiveTable, ...events: TableEvent[]) {
  for (const e of events) { g.t = apply(g.t, e); g.log.push(e); }
  return g;
}
export { LiveTable, type CardSpec };
