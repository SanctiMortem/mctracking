/** Shared helpers for the round-3 "cards A" live-table tests. */
import { apply } from '@/game';
import { charsFor } from '@/rules/engine/characteristics';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec, orPlain } from './liveTable';

export const rec = (name: string, abilities: Ability[], more: { name: string; abilities: Ability[] }[] = []): CardBehaviour =>
  ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }, ...more] }) as unknown as CardBehaviour;
export const spell = (name: string, effects: Effect[]) => rec(name, [{ kind: 'spell', effects }]);

export const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4],
  Elf: ['Creature — Elf Druid', '', ['1', '1'], 1],
  Relic: ['Artifact', '', undefined, 2],
  Shrine: ['Enchantment', '', undefined, 2],
};

/** Answer the question being asked, or pass priority, until the stack is empty and nothing is asked. */
export function settle(g: LiveTable, answer: (q: NonNullable<LiveTable['question']>) => unknown = () => true) {
  for (let i = 0; i < 80; i++) {
    const s = g.snap;
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: orPlain(g.question!, answer(g.question!)) }); continue; }
    if (!s.stack.items.length) return g;
    g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  throw new Error('did not settle');
}
export const cast = (g: LiveTable, name: string, seat = 0, more: object = {}) => g.act({ kind: 'cast', seat, iid: g.hand(name, seat), pay: { self: true }, ...more });
export const names = (g: LiveTable, zone: 'battlefield' | 'graveyard' | 'hand' | 'exile' | 'command' | 'library', seat = 0) => g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].defId].name);
export const notes = (g: LiveTable) => g.snap.notes.join('\n');
export const chars = (g: LiveTable, iid: string) => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(iid)!;
export const setup = (g: LiveTable, ...events: Parameters<typeof apply>[1][]) => { for (const e of events) { g.t = apply(g.t, e); g.log.push(e); } return g; };
/** Pass priority until something is asked (or the stack is empty). */
export const toQuestion = (g: LiveTable) => { for (let i = 0; i < 12 && !g.snap.pending && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); return g; };
