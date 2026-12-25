/**
 * A permanent that is a creature right now, whatever is printed on it: a land that earthbend or Life and Limb made a
 * creature is told apart from a plain copy wherever lands are piled, listed or paid with, and its chip says which card
 * did it. Read from the layered characteristics (613), never from the printed type.
 */
import type { SeatId, TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import { computeChars, summoningSick } from '@/rules/engine/characteristics';

import type { TypeChip } from './cardIcons';
import { layeredLines } from './layered';
import type { PtEngine } from './pt';
import { tw } from './words';

export interface CreatureNow {
  /** "4/4". */
  pt: string;
  counters: [kind: string, n: number][];
  attacking: boolean;
  /** Its controller's turn, attackers not declared yet, and nothing about it stops it. */
  canAttack: boolean;
  /** Two with the same key are alike: they may share a pile or a row. */
  key: string;
}

const BEFORE_ATTACKS = new Set(['untap', 'upkeep', 'draw', 'main1', 'beginning_of_combat']);
const isCreature = (typeLine: string) => /\bcreature\b/i.test(typeLine.split(' — ')[0]);
const onField = (state: TableState, iid: string) => state.players.some((p) => p.zones.battlefield.includes(iid));

export function creatureNow(state: TableState, iid: string, engine?: PtEngine): CreatureNow | null {
  const card = state.cards[iid];
  if (!engine?.behaviourOf || !card || !onField(state, iid)) return null;
  const view = { table: state, overlay: engine.overlay };
  const of = computeChars(view, engine.behaviourOf).of;
  const now = of(iid);
  if (!now || !isCreature(now.typeLine)) return null;
  const pt = `${now.power ?? 0}/${now.toughness ?? 0}`;
  const counters = Object.entries(card.counters).filter(([, n]) => n).sort(([a], [b]) => a.localeCompare(b));
  const attacking = !!engine.overlay.combat?.attackers.some((a) => a.iid === iid);
  const canAttack = !attacking && !card.tapped && state.activeSeat === card.controller && !!state.step && BEFORE_ATTACKS.has(state.step)
    && !engine.overlay.combat && !now.keywords.includes('defender') && !summoningSick(view, of, iid);
  return { pt, counters, attacking, canAttack, key: [pt, counters.map((c) => c.join(':')).join(','), attacking ? 'a' : '', canAttack ? 'c' : ''].join('|') };
}

/** "creature 4/4 · 4 +1/+1 counters · can still attack". */
export function creatureWords(c: CreatureNow): string {
  return [
    tw('creatureNow.creature', { pt: c.pt }),
    ...c.counters.map(([kind, n]) => tw('list.counters', { n, kind })),
    c.attacking ? tw('creatureNow.attacking') : c.canAttack ? tw('creatureNow.canAttack') : null,
  ].filter(Boolean).join(' · ');
}

/** What a list of permanents says under a card's name: tapped, and for a land that is a creature too, what it is. */
export function stateWords(state: TableState, iid: string, engine?: PtEngine): string {
  const card = state.cards[iid];
  if (!card || !onField(state, iid)) return '';
  const now = isLandNow(state, iid, engine) ? creatureNow(state, iid, engine) : null;
  return [card.tapped ? tw('creatureNow.tapped') : null, now ? creatureWords(now) : null].filter(Boolean).join(' · ');
}

export function isLandNow(state: TableState, iid: string, engine?: PtEngine): boolean {
  const card = state.cards[iid];
  if (!card || card.faceDown) return false;
  const def = shownDef(state, card);
  const line = (engine?.behaviourOf && computeChars({ table: state, overlay: engine.overlay }, engine.behaviourOf).of(iid)?.typeLine) || (def?.faces?.[card.faceIndex]?.typeLine ?? def?.typeLine ?? '');
  return /\bland\b/i.test(line.split(' — ')[0]);
}

/**
 * The chip of a permanent another card turned into a creature, or whose size another card sets: "1/1 creature: Life and
 * Limb (yours)". On the card itself, where the size is already in its corner, "Creature: Life and Limb".
 */
export function causeChip(state: TableState, iid: string, engine?: PtEngine, viewer: SeatId = 0): TypeChip | null {
  const card = state.cards[iid];
  const def = card && shownDef(state, card);
  if (!engine?.behaviourOf || !card || !def || card.faceDown || !onField(state, iid)) return null;
  const chars = computeChars({ table: state, overlay: engine.overlay }, engine.behaviourOf);
  const now = chars.of(iid);
  if (!now || !isCreature(now.typeLine)) return null;
  const pt = `${now.power ?? 0}/${now.toughness ?? 0}`;
  if (!isCreature(def.faces?.[card.faceIndex]?.typeLine ?? def.typeLine ?? '')) {
    const by = (layeredLines(state, iid, engine, viewer).find((l) => l.key === 'types')?.sources ?? []).filter((s) => s.iid !== iid);
    if (!by.length) return null;
    const cause = by.map((s) => {
      const from = s.iid && onField(state, s.iid) ? state.cards[s.iid].controller : card.controller;
      return from === card.controller ? s.name : from === viewer ? tw('creatureNow.yours', { name: s.name }) : tw('creatureNow.theirs', { name: s.name, who: state.players[from]?.name ?? '' });
    }).join(', ');
    return { name: tw('creatureNow.chip', { pt, cause }), short: tw('creatureNow.chipShort', { cause: by.length > 1 ? `${by[0].name} +${by.length - 1}` : by[0].name }), source: by.map((s) => s.name).join(', ') };
  }
  const set = chars.ptSteps(iid).filter((s) => s.kind === 'set' && s.source).pop();
  return set?.source && set.source !== now.name && set.source !== def.name ? { name: tw('creatureNow.sizeChip', { pt: `${set.power}/${set.toughness}`, cause: set.source }), source: set.source } : null;
}
