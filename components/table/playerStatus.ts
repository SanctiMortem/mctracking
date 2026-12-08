/**
 * What the rules engine knows about a player or a permanent that isn't a card on the board, as
 * short badges with the words behind them:
 *
 *   a player    counters (energy, experience, rad…), the monarch, the initiative, the city's
 *               blessing, their dungeon, emblems, steps they skip, effects on them ("your life
 *               total can't change"), extra turns and extra combat phases still to come;
 *   a permanent choices it remembers (a creature type, a colour, a Class level), goaded,
 *               monstrous, regeneration shields, one-shot rules ("can't block this turn"),
 *               phased out, "you may play it" grants.
 *
 * Pure functions of the table (any seat's view of it): nothing here throws on an old saved game
 * that lacks the newer fields.
 */
import type { SeatId, TableState } from '@/game';
import type { StaticEffect } from '@/rules/behaviour/types';
import type { Continuous, MayPlay, PlayerEffect, RulesOverlay } from '@/rules/state/overlay';

import type { TypeChip } from './cardIcons';

export interface PlayerBadge {
  key: string;
  /** A few characters for the chip: "⚡ 3", "👑". */
  chip: string;
  /** The words: "3 energy counters", "The monarch". */
  line: string;
  /** A card to open when the badge is tapped (an emblem). */
  iid?: string;
  /** A player counter kind, for the steppers. */
  counter?: string;
}

const COUNTER_CHIP: Record<string, string> = { energy: '⚡', experience: '★', rad: '☢', ticket: '🎟', poison: '☣' };
const SKIP_WORDS: Record<string, string> = { untap: 'untap step', upkeep: 'upkeep', draw: 'draw step', combat: 'combat phase', main: 'main phase', turn: 'turn' };
const UNTIL_WORDS: Record<string, string> = { end_of_turn: 'until end of turn', until_your_next_turn: 'until your next turn', this_combat: 'this combat', permanent: '' };

const overlayOf = (state: TableState): Partial<RulesOverlay> => ((state.rules as { overlay?: Partial<RulesOverlay> } | undefined)?.overlay ?? {});
const title = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const untilWords = (u: unknown) => (typeof u === 'string' ? UNTIL_WORDS[u] ?? u.replace(/_/g, ' ') : '');

/** An emblem (114): a token-like object in the command zone whose type line is "Emblem". Not a commander, not a card. */
export function isEmblem(state: TableState, iid: string): boolean {
  const c = state.cards[iid];
  return !!c && /^Emblem\b/.test(state.defs[c.defId]?.typeLine ?? '');
}

/** A rule in a few plain words: "can't block", "life total can't change". */
export function ruleWords(rule: StaticEffect | undefined, about: 'player' | 'permanent'): string {
  if (!rule) return 'a rule';
  if (rule.kind === 'cant') {
    const a = rule.action;
    if (about === 'player') {
      if (a === 'life_change') return "Life total can't change";
      if (a === 'gain_life') return "Can't gain life";
      if (a === 'lose_life') return "Can't lose life";
      if (a === 'cast_spells') return "Can't cast spells";
      if (a === 'activate_abilities') return "Can't activate abilities";
      if (a === 'lose') return "Can't lose the game";
      if (a === 'win') return "Can't win the game";
      if (a === 'be_targeted') return "Can't be targeted";
      if (a === 'search_libraries') return "Can't search libraries";
      if (a === 'draw_extra') return "Can't draw more than one card each turn";
    }
    return `Can't ${String(a).replace(/_/g, ' ')}`;
  }
  return title(String(rule.kind).replace(/_/g, ' '));
}

/** Everything about `seat` that isn't on a card: counters, designations, emblems, effects on them, what's coming. */
export function playerBadges(state: TableState, seat: SeatId): PlayerBadge[] {
  const p = state.players[seat];
  if (!p) return [];
  const o = overlayOf(state);
  const out: PlayerBadge[] = [];
  for (const [kind, n] of Object.entries(p.counters ?? {})) {
    if (!n) continue;
    out.push({ key: `c:${kind}`, chip: `${COUNTER_CHIP[kind] ?? title(kind.slice(0, 3))} ${n}`, line: `${n} ${kind} counter${n === 1 ? '' : 's'}`, counter: kind });
  }
  if (state.monarch === seat) out.push({ key: 'monarch', chip: '👑', line: 'The monarch: draws a card at the beginning of their end step (724)' });
  if (state.initiative === seat) out.push({ key: 'initiative', chip: '🏰', line: 'Has the initiative: ventures into Undercity at their upkeep (725)' });
  if (o.cityBlessing?.[String(seat)]) out.push({ key: 'city', chip: '🏛', line: "Has the city's blessing (ascend), for the rest of the game" });
  if (p.dungeon) out.push({ key: 'dungeon', chip: '🗝', line: `In ${p.dungeon.name}: ${p.dungeon.room}` });
  for (const iid of p.zones.command ?? []) {
    if (!isEmblem(state, iid)) continue;
    const def = state.defs[state.cards[iid].defId];
    out.push({ key: `e:${iid}`, chip: '✦', line: `${def?.name ?? 'Emblem'}${def?.oracleText ? `: ${def.oracleText}` : ''}`, iid });
  }
  for (const s of o.skips ?? []) {
    if (s.seat !== seat) continue;
    out.push({ key: `s:${s.what}:${out.length}`, chip: '⏭', line: `Skips their next ${SKIP_WORDS[s.what] ?? s.what}` });
  }
  for (const e of (o.playerEffects ?? []) as PlayerEffect[]) {
    if (e.seat !== seat) continue;
    const what = [
      e.keywords?.length ? e.keywords.map(title).join(', ') : '',
      e.rule ? ruleWords(e.rule, 'player') : '',
      e.extraLands ? `May play ${e.extraLands} more land${e.extraLands === 1 ? '' : 's'}` : '',
    ].filter(Boolean).join(' · ') || 'An effect';
    out.push({ key: `p:${e.seq}`, chip: what.length > 22 ? `${what.slice(0, 21)}…` : what, line: [what, e.source ? `from ${e.source}` : '', untilWords(e.until)].filter(Boolean).join(' · ') });
  }
  const turns = (o.extraTurns ?? []).filter((s) => s === seat).length;
  if (turns) out.push({ key: 'turns', chip: `↻ ${turns}`, line: `${turns} extra turn${turns === 1 ? '' : 's'} to come (500.7)` });
  const combats = state.activeSeat === seat ? (o.extraCombats ?? 0) + (o.extraCombatsAfterMain ?? 0) : 0;
  if (combats) out.push({ key: 'combats', chip: `⚔ +${combats}`, line: `${combats} more combat phase${combats === 1 ? '' : 's'} this turn (500.8)` });
  return out;
}

const CHOSEN_WORDS: Record<string, string> = { creature_type: 'chosen type', color: 'chosen colour', card_type: 'chosen card type', card_name: 'chosen name', name: 'chosen name', player: 'chosen player', number: 'chosen number', basic_land_type: 'chosen land type' };

/**
 * What a permanent remembers or has on it for a while, as chips for the card and lines for its
 * sheet: its choices (607), goaded, monstrous, regeneration shields, one-shot rules, phased out,
 * and for a card someone may play from where it is, the grant.
 */
export function permanentStatus(state: TableState, iid: string, viewer: SeatId = 0): TypeChip[] {
  const card = state.cards[iid];
  if (!card) return [];
  const o = overlayOf(state);
  const out: TypeChip[] = [];
  for (const [k, v] of Object.entries(card.chosen ?? {})) {
    if (k === 'level') out.push({ name: `Level ${v}`, source: 'its Class level' });
    else if (k === 'suspected') out.push({ name: 'Suspected', source: "menace, can't block" });
    else if (/^door/.test(k)) out.push({ name: `${title(v)} door`, source: 'unlocked' });
    else if (k === 'player') out.push({ name: state.players[Number(v)]?.name ?? v, source: CHOSEN_WORDS[k] });
    else out.push({ name: title(v), source: CHOSEN_WORDS[k] ?? `chosen ${k.replace(/_/g, ' ')}` });
  }
  if (card.goadedBy?.length) out.push({ name: 'Goaded', source: `by ${card.goadedBy.map((s) => state.players[s]?.name ?? 'a player').join(', ')}`, until: 'until their next turn' });
  if (card.monstrous) out.push({ name: 'Monstrous', source: 'monstrosity' });
  const effects = ((o.effects ?? []) as Continuous[]).filter((e) => e.iid === iid);
  const shields = effects.filter((e) => e.kind === 'regen').length;
  if (shields) out.push({ name: shields > 1 ? `Regenerates ×${shields}` : 'Regenerates', source: 'a regeneration shield', until: 'until end of turn' });
  for (const e of effects) {
    if (e.kind !== 'rule') continue;
    const src = (e.source && state.defs[state.cards[e.source]?.defId]?.name) || 'an effect';
    out.push({ name: ruleWords(e.rule, 'permanent'), source: src, ...(untilWords(e.until) ? { until: untilWords(e.until) } : {}) });
  }
  if (state.players.some((p) => p.zones.phased?.includes(iid))) out.push({ name: 'Phased out', source: "treated as though it doesn't exist", until: "until its controller's next untap step" });
  for (const g of (o.mayPlay ?? []) as MayPlay[]) {
    if (!g.iids?.includes(iid)) continue;
    const who = g.seat === viewer ? 'You' : state.players[g.seat]?.name ?? 'A player';
    out.push({ name: `${who} may ${g.mode === 'play' ? 'play' : 'cast'} it`, source: g.free ? 'without paying its mana cost' : g.cost ? `for ${g.cost}` : 'from where it is', ...(untilWords(g.until) ? { until: untilWords(g.until) } : {}) });
  }
  return out;
}
