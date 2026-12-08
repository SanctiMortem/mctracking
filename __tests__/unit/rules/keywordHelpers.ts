/** Shared helpers for the keyword-ability phone-path tests. */
import { charsFor } from '@/rules/engine/characteristics';
import type { LiveTable } from './liveTable';

export const chars = (g: LiveTable, iid: string) => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(iid);
export const pt = (g: LiveTable, iid: string) => { const c = chars(g, iid); return c ? `${c.power}/${c.toughness}` : null; };
export const names = (g: LiveTable, zone: 'hand' | 'graveyard' | 'library' | 'battlefield' | 'exile', seat = 0) =>
  g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].defId].name);
export const fish = (g: LiveTable) => g.snap.overlay.goldfish?.life;
/** The index of a card's expanded keyword ability (activated). */
export const ability = (g: LiveTable, name: string, keyword: string) =>
  g.behaviours[name]!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.keyword === keyword);

/** From the first main phase: go to combat and declare these attackers (all at `defender` when there are several opponents). */
export function attack(g: LiveTable, attackers: string[], defender?: number) {
  const seat = g.t.activeSeat;
  // (A player who could act gets a stop at the beginning of combat: pass that too.)
  for (let i = 0; i < 8 && !g.snap.pending && g.t.step !== 'declare_attackers'; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? seat });
  if (g.question?.kind !== 'choose_objects') throw new Error(`not asked for attackers: ${JSON.stringify(g.question)} at ${g.t.step}`);
  g.act({ kind: 'answer', seat, answer: attackers });
  const whom = g.snap.pending ? g.snap.private[String(seat)]?.question : undefined;
  if (whom?.kind === 'choose_option' && /attacks? whom/.test(whom.text)) {
    const opps = g.t.players.filter((p) => p.seat !== seat).map((p) => p.seat);
    g.act({ kind: 'answer', seat, answer: opps.indexOf(defender ?? opps[0]) });
  }
  return orderTriggers(g);
}

/** Simultaneous triggers: put them on the stack in the order offered (603.3b). */
export function orderTriggers(g: LiveTable) {
  for (let i = 0; i < 4 && g.question?.kind === 'order_items'; i++) g.act({ kind: 'answer', seat: g.question.seat, answer: g.question.items.map((x) => x.id) });
  return g;
}

/** Everyone passes until the stack is empty or a question is asked. */
export function resolveStack(g: LiveTable) {
  for (let i = 0; i < 40 && g.snap.stack.items.length && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? g.t.activeSeat });
  return g;
}

/** Pass priority until the table reaches `step` (or a question is asked). */
export function passUntil(g: LiveTable, step: string) {
  for (let i = 0; i < 40 && g.t.step !== step && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? g.t.activeSeat });
  return g;
}
