/**
 * Player-level information the phone shows at a glance (council audit 2026-12-22, S-10, S-13, S-14, S-15):
 *
 *   effectWords   a player effect in words and a short chip ("Next spell: cascade", "Takes double damage",
 *                 "Lands enter tapped", "Next creature spell costs {1} less"), never "An effect";
 *   chipBadges    the few badges an opponent's chip carries (the crown first), "+N" for the rest;
 *   landsFor      lands still to play this turn of those allowed (305.2), and the maximum hand size (402.2);
 *   thisTurn      the turn's trackers cards ask about: spells cast (storm), life gained and lost, creatures
 *                 that died, whether they attacked.
 *
 * Pure functions of any seat's view: they read only public things (the overlay and the turn's memory).
 */
import type { SeatId, TableState } from '@/game';
import type { BehaviourOf } from '@/rules/engine/run';
import { landsLeft } from '@/rules/engine/timing';
import { maxHandSize, MAX_HAND_SIZE } from '@/rules/engine/turn';
import type { PlayerEffect, RulesOverlay } from '@/rules/state/overlay';
import { specWords } from '@/rules/stack/words';
import { keywordGlyph } from './cardIcons';
import type { PlayerBadge } from './playerStatus';
import { tw } from './words';

const overlayOf = (state: TableState): RulesOverlay | undefined => (state.rules as { overlay?: RulesOverlay } | undefined)?.overlay;

/** "-{1}" → "{1} less", "+{2}" → "{2} more". */
const deltaWords = (d: string) => {
  const m = /^([+-])\s*(.*)$/.exec(d.trim());
  if (!m || !m[2]) return '';
  return m[1] === '-' ? tw('playerInfo.less', { n: m[2] }) : tw('playerInfo.more', { n: m[2] });
};

/** The words for the parts of a player effect `ruleWords` doesn't cover; null when there are none. */
export function effectWords(e: PlayerEffect): { chip: string; line: string } | null {
  const parts: { chip: string; line: string }[] = [];
  if (e.nextSpell?.length) {
    const kws = e.nextSpell.join(', ');
    parts.push({ chip: `${keywordGlyph(e.nextSpell[0])} ${tw('playerInfo.nextChip')}`, line: tw('playerInfo.nextSpell', { kws }) });
  }
  if (e.damageFactor && e.damageFactor !== 1) {
    const line = e.damageFactor === 2 ? tw(e.damagePermanentsToo ? 'playerInfo.doubleToo' : 'playerInfo.double') : tw(e.damagePermanentsToo ? 'playerInfo.timesToo' : 'playerInfo.times', { n: e.damageFactor });
    parts.push({ chip: `×${e.damageFactor}`, line });
  }
  if (e.entersTapped) {
    let what = '';
    try { what = specWords(e.entersTapped, true); } catch { what = ''; }
    parts.push({ chip: tw('playerInfo.tappedChip'), line: tw('playerInfo.entersTapped', { what: what || tw('playerInfo.permanents') }) });
  }
  if (e.exiledInstead) parts.push({ chip: tw('playerInfo.exiledChip'), line: tw('playerInfo.exiledInstead') });
  const r = e.rule as { kind?: string; what?: Parameters<typeof specWords>[0]; delta?: string } | undefined;
  if (r?.kind === 'cost_change') {
    let what = '';
    try { what = r.what ? specWords({ ...r.what, quantifier: 'a' } as Parameters<typeof specWords>[0]) : ''; } catch { what = ''; }
    what = what.replace(/^an? /, '') || tw('playerInfo.spell');
    const d = deltaWords(r.delta ?? '');
    const line = e.next ? tw('playerInfo.nextCosts', { what, d }) : tw('playerInfo.costs', { what, d });
    parts.push({ chip: `¤ ${d}`.trim(), line: d ? line : tw('playerInfo.costChange', { what }) });
  }
  if (!parts.length) return null;
  return { chip: parts.map((p) => p.chip).join(' '), line: parts.map((p) => p.line).join(' · ') };
}

/** The badges an opponent's chip shows (S-10): the crown and the initiative first, up to `max`, and how many more. */
export function chipBadges(badges: PlayerBadge[], max = 3): { shown: PlayerBadge[]; more: number } {
  const rank = (b: PlayerBadge) => (b.key === 'monarch' ? 0 : b.key === 'initiative' ? 1 : b.key.startsWith('c:') ? 2 : 3);
  const sorted = [...badges].sort((a, b) => rank(a) - rank(b));
  return { shown: sorted.slice(0, max), more: Math.max(0, sorted.length - max) };
}

/** A badge's chip, short enough for a player chip: the glyph and a number, no long words. */
export const shortChip = (b: PlayerBadge) => (b.chip.includes('{') ? b.chip.replace(/\}\{|[{}]/g, '') : b.chip.length > 6 ? `${b.chip.slice(0, 5)}…` : b.chip);

export interface LandsInfo {
  /** Lands still to play this turn. */
  left: number;
  /** Lands allowed this turn (one plus "an additional land"). */
  total: number;
  /** The maximum hand size; null: no maximum. */
  maxHand: number | null;
  /** Why it isn't seven ("Reliquary Tower: no maximum"). */
  handWhy: string[];
}

/** Lands left to play this turn and the maximum hand size (S-14). Null with the engine off. */
export function landsFor(state: TableState, behaviourOf: BehaviourOf | undefined, seat: SeatId): LandsInfo | null {
  const overlay = overlayOf(state);
  if (!overlay || !behaviourOf) return null;
  try {
    const view = { table: state, overlay };
    const left = landsLeft(view, behaviourOf, seat);
    const mem = overlay.memory?.turn === state.turn ? overlay.memory : undefined;
    const played = (mem?.events ?? []).filter((e) => e.kind === 'land_played' && e.seat === seat).length;
    const hand = maxHandSize(view, behaviourOf, seat);
    return { left: Math.max(0, left), total: left + played, maxHand: hand.max, handWhy: hand.why.map((w) => { const m = /^(.+): no maximum$/.exec(w); return m ? tw('sp.noMax', { name: m[1] }) : w; }) };
  } catch {
    return null;
  }
}

export interface TurnTally {
  /** Spells this player cast this turn, and at the whole table (storm counts every player's, 702.40a). */
  spells: number;
  spellsAll: number;
  gained: number;
  lost: number;
  /** Creatures that died this turn: this player's, and at the whole table. */
  died: number;
  diedAll: number;
  attacked: boolean;
}

/** What this turn held for `seat`, from the engine's turn memory (S-15). Null with the engine off. */
export function thisTurn(state: TableState, seat: SeatId): TurnTally | null {
  const overlay = overlayOf(state);
  if (!overlay) return null;
  const events = overlay.memory?.turn === state.turn ? overlay.memory.events : [];
  const t: TurnTally = { spells: 0, spellsAll: 0, gained: 0, lost: 0, died: 0, diedAll: 0, attacked: false };
  for (const e of events) {
    if (e.kind === 'cast') { t.spellsAll++; if (e.seat === seat) t.spells++; }
    if (e.kind === 'life' && e.seat === seat) { if (e.delta > 0) t.gained += e.delta; else t.lost -= e.delta; }
    if (e.kind === 'dies' && /\bCreature\b/.test(e.obj.typeLine)) { t.diedAll++; if (e.obj.controller === seat) t.died++; }
    if (e.kind === 'attack_declared' && e.seat === seat && e.count > 0) t.attacked = true;
  }
  return t;
}

export { MAX_HAND_SIZE };
