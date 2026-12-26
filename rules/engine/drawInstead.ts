/**
 * "If you would draw a card, you may instead [choose a kind and] reveal cards from the top of your library until you
 * reveal one of that kind, put it into your hand and the rest on the bottom" (614.11). Cards are drawn one at a time
 * (121.2), so it is asked for each draw, and the replacement is done before the next draw (614.11a). A resolution that
 * draws asks through its own questions (rules/stack/resolve.ts); every other draw through `replaceEvents`.
 */
import type { SeatId, TableEvent, TableState } from '@/game/types';
import type { Effect, ObjectSpec } from '../behaviour/types';
import type { Question } from '../stack/resolve';
import { askKey, type Ask } from '../stack/ask';
import { specWords } from '../stack/words';
import { searchCandidates } from './search';

type Until = Extract<Effect, { kind: 'reveal_until' }>;
export interface DrawInstead { source: string; optional: boolean; ways: { until: ObjectSpec; rest: 'bottom_random' | 'bottom_any_order' }[] }

/** What these replacing effects are, when they are of this shape (null: something else). */
export function drawInsteadOf(source: string, effects: Effect[], optional: boolean): DrawInstead | null {
  const only = effects.length === 1 ? effects[0] : null;
  const lists = only?.kind === 'choose_one' && (only.who ?? 'you') === 'you' ? only.options : only ? [effects] : [];
  const ways = lists.map((l) => (l.length === 1 && l[0].kind === 'reveal_until' ? l[0] as Until : null));
  if (!ways.length || ways.some((w) => !w || w.who !== 'you' || w.to !== 'hand' || w.count !== undefined || w.optional || (w.rest !== 'bottom_random' && w.rest !== 'bottom_any_order'))) return null;
  return { source, optional, ways: ways.map((w) => ({ until: w!.until, rest: w!.rest as 'bottom_random' | 'bottom_any_order' })) };
}

/** The question for the next of `left` draws, and what each answer means: a draw, all the draws left, or one of the ways. */
export function drawQuestion(d: DrawInstead, seat: SeatId, who: string, left: number): { q: Question; means: ('draw' | 'all' | number)[] } {
  const options: { text: string; ask: Ask; means: 'draw' | 'all' | number }[] = [
    ...(d.optional ? [{ text: 'Draw a card', ask: askKey('opt.drawCard'), means: 'draw' as const }] : []),
    ...d.ways.map((w, k) => { const en = specWords(w.until); return { text: `Reveal until ${en}`, ask: askKey('opt.revealUntil', { what: { en, spec: w.until } }), means: k }; }),
    ...(d.optional && left > 1 ? [{ text: `Draw all ${left}`, ask: askKey('opt.drawAll', { n: left }), means: 'all' as const }] : []),
  ];
  return {
    q: {
      kind: 'choose_option', seat, options: options.map((o) => o.text), optionAsks: options.map((o) => o.ask),
      text: `${who}: ${d.source} — you would draw a card${left > 1 ? ` (${left} still to draw)` : ''}: draw it, or replace it? (614.11)`, ask: askKey(left > 1 ? 'drawInsteadOf' : 'drawInstead', { n: left }, { src: d.source }),
    },
    means: options.map((o) => o.means),
  };
}

/** The cards revealed off the top of `library` until one fits, and that one; `unsure`: a card the engine can't judge. */
export function revealTo(table: TableState, seat: SeatId, library: string[], until: ObjectSpec): { revealed: string[]; hit?: string; unsure?: true } {
  for (let k = 0; k < library.length; k++) {
    const one = searchCandidates({ ...table, players: table.players.map((p) => (p.seat === seat ? { ...p, zones: { ...p.zones, library: [library[k]] } } : p)) }, seat, until);
    if (one.unsure.length) return { revealed: library.slice(0, k + 1), unsure: true };
    if (one.fit.length) return { revealed: library.slice(0, k + 1), hit: library[k] };
  }
  return { revealed: [...library] };
}

/** The events of one replaced draw. `rest`: the other cards, in the order they go to the bottom. */
export const insteadEvents = (seat: SeatId, revealed: string[], hit: string | undefined, rest: string[], random: boolean, to: 'hand' | 'command' = 'hand'): TableEvent[] => [
  ...(revealed.length ? [{ type: 'reveal' as const, seat, iids: revealed }] : []),
  ...(hit ? [{ type: 'move' as const, seat, iids: [hit], to }] : []),
  ...(rest.length ? [{ type: 'move' as const, seat, iids: rest, to: 'library' as const, where: 'bottom' as const, ...(random ? { random: true as const } : {}) }] : []),
];
