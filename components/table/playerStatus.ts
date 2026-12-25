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
import { modesUsedThisTurn, type Continuous, type MayPlay, type PlayerEffect, type RulesOverlay } from '@/rules/state/overlay';

import { viewerName } from '@/game/faceDown';
import { halvesOf, layoutOf } from '@/rules/engine/halves';

import type { TypeChip } from './cardIcons';
import { effectWords } from './playerInfo';
import { hostName, linkedName, linkHolder } from './linked';
import { aurasOnPlayers } from './attachments';
import { pendingFor } from './pending';
import { tw } from './words';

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
      if (a === 'cast_spells') { const named = (rule as { what?: { named?: string[] } }).what?.named; return named?.length ? `Can't cast spells named ${named.join(' or ')}` : "Can't cast spells"; }
      if (a === 'activate_abilities') return "Can't activate abilities";
      if (a === 'lose') return "Can't lose the game";
      if (a === 'win') return "Can't win the game";
      if (a === 'be_targeted') return "Can't be targeted";
      if (a === 'search_libraries') return "Can't search libraries";
      if (a === 'draw_extra') return "Can't draw more than one card each turn";
    }
    return `Can't ${String(a).replace(/_/g, ' ')}`;
  }
  // Words of its own for every other rule: the bare name of a kind ("Control", "Set Pt") says nothing, or something wrong.
  if (rule.kind === 'must') return tw(rule.action === 'be_blocked' ? 'status.rule.mustBeBlocked' : 'status.rule.mustAttack');
  if (about === 'player') return title(String(rule.kind).replace(/_/g, ' '));
  const key = RULE_KEYS[rule.kind];
  return key ? tw(key) : tw('status.rule.other');
}
/** A one-shot rule on a permanent, by kind (`status.rule`). A test walks the records: each one an app card can make has its own words. */
const RULE_KEYS: Partial<Record<StaticEffect['kind'], string>> = {
  add_types: 'status.rule.addTypes', set_pt: 'status.rule.setPt', damage_by_toughness: 'status.rule.damageByToughness',
  attack_despite_defender: 'status.rule.attackDefender',
};
export const ruleHasWords = (rule: StaticEffect): boolean => rule.kind === 'cant' || rule.kind === 'must' || rule.kind in RULE_KEYS;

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
    // S-13: the next spell's keywords, double damage, entering tapped and cost changes in words (playerInfo.ts).
    const more = effectWords(e);
    const own = [
      e.keywords?.length ? e.keywords.map(title).join(', ') : '',
      e.rule && e.rule.kind !== 'cost_change' ? ruleWords(e.rule, 'player') : '',
      e.extraLands ? `May play ${e.extraLands} more land${e.extraLands === 1 ? '' : 's'}` : '',
    ].filter(Boolean);
    const what = [...own, more?.line ?? ''].filter(Boolean).join(' · ') || 'An effect';
    const chip = more && !own.length ? more.chip : what;
    out.push({ key: `p:${e.seq}`, chip: chip.length > 22 ? `${chip.slice(0, 21)}…` : chip, line: [what, e.source ? `from ${e.source}` : '', untilWords(e.until)].filter(Boolean).join(' · ') });
  }
  // 615: damage that would be dealt to this player is prevented (a shield from a resolved spell or ability).
  for (const e of (o.effects ?? []) as Continuous[]) {
    if (e.kind !== 'prevent' || e.toSeat !== seat) continue;
    const what = preventWords(state, e);
    out.push({ key: `v:${e.seq}`, chip: '🛡', line: [what, e.sourceName ? tw('status.from', { name: e.sourceName }) : '', untilWords(e.until)].filter(Boolean).join(' · ') });
  }
  // 303.4: an Aura on this player (a Curse): shown on the player it enchants; a tap opens the Aura.
  for (const a of aurasOnPlayers(state)) {
    if (a.seat !== seat) continue;
    const c = state.cards[a.iid];
    const name = state.defs[c.copyOf ?? c.defId]?.name ?? tw('status.aCard');
    out.push({ key: `aura:${a.iid}`, chip: `✧ ${name.length > 14 ? `${name.slice(0, 13)}…` : name}`, line: tw('attach.onPlayer', { name, whose: c.controller === seat ? tw('attach.theirOwn') : state.players[c.controller]?.name ?? tw('status.aPlayer') }), iid: a.iid });
  }
  const turns = (o.extraTurns ?? []).filter((s) => s === seat).length;
  if (turns) out.push({ key: 'turns', chip: `↻ ${turns}`, line: `${turns} extra turn${turns === 1 ? '' : 's'} to come (500.7)` });
  const combats = state.activeSeat === seat ? (o.extraCombats ?? 0) + (o.extraCombatsAfterMain ?? 0) : 0;
  if (combats) out.push({ key: 'combats', chip: `⚔ +${combats}`, line: `${combats} more combat phase${combats === 1 ? '' : 's'} this turn (500.8)` });
  return out;
}

/** "Prevents the next 3 damage", "Prevents all combat damage": a prevention shield in words (615). */
export function preventWords(state: TableState, e: Extract<Continuous, { kind: 'prevent' }>): string {
  const kind = e.combatOnly ? tw('status.combatDamage') : e.noncombatOnly ? tw('status.noncombatDamage') : tw('status.damage');
  const base = e.once ? tw('status.preventOnce', { kind }) : typeof e.amount === 'number' ? tw('status.preventNext', { n: e.amount, kind }) : tw('status.preventAll', { kind });
  const from = e.fromIid && state.cards[e.fromIid] ? ` ${tw('status.from', { name: viewerName(state, e.fromIid) })}` : '';
  return `${base}${from}`;
}

/** Keys of `CardInstance.chosen` that are the engine's own notes, each shown its own way (not "chosen …"). */
const NOTE_KEYS = new Set(['level', 'suspected', 'saddled', 'exerted', 'exertedBy', 'exiledWith', 'createdWith', 'option', 'player', 'opponent', 'players', 'bestowed', 'foretoldTurn', 'castBy', 'prepared', 'renowned']);
/** Engine notes written with a number in the key: a Room's doors (709.5), power-up and exhaust abilities used (702.177a). */
const NOTE_PATTERNS = [/^door\d$/, /^powerup:\d+:\d+$/, /^exhaust:\d+:\d+$/];
/** The player's own choices "as it enters" / "choose a …" (607.2d), shown as "chosen …". */
export const CHOICE_KEYS = ['creature_type', 'color', 'card_type', 'card_name', 'name', 'number', 'basic_land_type', 'object'];
/** The card menu's subtitle words for what a card remembers: " · level 2 · chose Ana · chose Elf" (engine notes left out). */
export function chosenSubtitle(state: TableState, card: { chosen?: Record<string, string> }): string {
  return Object.entries(card.chosen ?? {}).map(([k, v]) => {
    if (k === 'level') return ` · level ${v}`;
    if (k === 'suspected') return ' · suspected';
    if (k === 'player' || k === 'opponent') return ` · chose ${state.players[Number(v)]?.name ?? 'a player'}`;
    if (k === 'players') return ` · chose ${v.split(',').map((x) => state.players[Number(x)]?.name ?? 'a player').join(' and ')}`;
    if (k === 'prepared') return v === '1' ? ' · prepared' : '';
    if (k === 'bestowed') return v === '1' ? ' · bestowed' : '';
    if (k === 'renowned') return v ? ' · renowned' : '';
    if (k === 'option' || CHOICE_KEYS.includes(k)) return ` · chose ${v}`;
    return '';
  }).join('');
}

/** Whether the table knows how to show `chosen[key]` (a test fails on an engine note it would print raw). */
export const chosenKeyShown = (key: string): boolean => NOTE_KEYS.has(key) || CHOICE_KEYS.includes(key) || NOTE_PATTERNS.some((r) => r.test(key));

const CHOSEN_WORDS: Record<string, string> = { creature_type: 'chosen type', color: 'chosen colour', card_type: 'chosen card type', card_name: 'chosen name', name: 'chosen name', player: 'chosen player', number: 'chosen number', basic_land_type: 'chosen land type' };

/**
 * What a permanent remembers or has on it for a while, as chips for the card and lines for its
 * sheet: its choices (607), goaded, monstrous, regeneration shields, one-shot rules, phased out,
 * and for a card someone may play from where it is, the grant.
 */
/** `links: false`: leave out the linked-card lines (hidden under, exiled with, holds), for a panel that draws them as cards (LinkedCards.tsx). */
export function permanentStatus(state: TableState, iid: string, viewer: SeatId = 0, opts: { links?: boolean } = {}): TypeChip[] {
  const links = opts.links !== false;
  const card = state.cards[iid];
  if (!card) return [];
  const o = overlayOf(state);
  const out: TypeChip[] = [];
  const def = state.defs[card.copyOf ?? card.defId] ?? state.defs[card.defId];
  const onField = state.players.some((p) => p.zones.battlefield.includes(iid));
  const nameOf = (x: string) => (state.cards[x] ? viewerName(state, x) : tw('status.aCard'));
  // 709.5: a Room's doors, by name: unlocked ones work, locked ones wait to be paid for.
  const doors = onField && !card.faceDown && layoutOf(def) === 'room' ? halvesOf(def) : null;
  for (const [k, v] of Object.entries(card.chosen ?? {})) {
    if (/^door\d$/.test(k)) { if (!doors) out.push({ name: tw('status.unlocked', { name: `${tw('status.door')} ${Number(k.slice(4)) + 1}` }), source: tw('status.unlockedHint') }); continue; }
    if (k === 'level') out.push({ name: `Level ${v}`, source: 'its Class level' });
    else if (k === 'suspected') out.push({ name: 'Suspected', source: "menace, can't block" });
    // 702.171b: saddled only for the turn the engine noted.
    else if (k === 'saddled') { if (v === String(state.turn)) out.push({ name: tw('status.saddled'), source: tw('status.saddledHint'), until: UNTIL_WORDS.end_of_turn }); }
    // 701.43: exerted: it won't untap during its controller's next untap step (shown until that turn comes).
    else if (k === 'exerted') { if (state.turn - Number(v) < Math.max(1, state.players.length)) out.push({ name: tw('status.exerted'), source: tw('status.exertedHint') }); }
    // 607.2a: linked abilities: the card this one was exiled with, the permanent that made this token.
    else if (k === 'exiledWith') { if (!o.exiledWith?.[iid]) out.push({ name: tw('status.exiledWith', { name: nameOf(v) }), source: tw('status.linkedHint') }); }
    else if (k === 'createdWith') out.push({ name: tw('status.madeBy', { name: nameOf(v) }), source: tw('status.linkedHint') });
    else if (k === 'option') out.push({ name: title(v), source: tw('status.chosenOption') });
    else if (k === 'player' || k === 'opponent') out.push({ name: Number(v) === -1 ? tw('status.goldfish') : state.players[Number(v)]?.name ?? v, source: CHOSEN_WORDS.player });
    else if (k === 'players') out.push({ name: v.split(',').map((x) => state.players[Number(x)]?.name ?? tw('status.aPlayer')).join(', '), source: tw('notes.chosenPlayers') });
    // 702.103: a bestowed Aura (a creature again once it is unattached).
    else if (k === 'bestowed') { if (v === '1') out.push({ name: tw('notes.bestowed'), source: tw('notes.bestowedHint') }); }
    // 702.143: foretold on a turn; its foretell cost may be paid from a later turn on.
    else if (k === 'foretoldTurn') out.push({ name: tw('notes.foretold', { n: v }), source: Number(v) < state.turn ? tw('notes.foretoldReady') : tw('notes.foretoldWait') });
    // Cast by a player who doesn't own it (from another player's exile).
    else if (k === 'castBy') { if (state.players[Number(v)] && Number(v) !== card.owner) out.push({ name: tw('notes.castBy', { name: Number(v) === viewer ? tw('status.you') : state.players[Number(v)].name }), source: tw('notes.castByHint') }); }
    else if (k === 'prepared') { if (v === '1') out.push({ name: tw('notes.prepared'), source: tw('notes.preparedHint') }); }
    // 702.112b: renowned (by its renown ability, or marked by hand).
    else if (k === 'renowned') { if (v) out.push({ name: tw('notes.renowned'), source: tw('notes.renownedHint') }); }
    else if (/^exhaust:/.test(k)) { if (v === '1') out.push({ name: tw('notes.exhausted'), source: tw('notes.exhaustedHint') }); }
    else if (/^powerup:/.test(k)) { if (v === '1') out.push({ name: tw('notes.poweredUp'), source: tw('notes.poweredUpHint') }); }
    else if (CHOICE_KEYS.includes(k)) out.push({ name: title(v), source: CHOSEN_WORDS[k] ?? `chosen ${k.replace(/_/g, ' ')}` });
    // Anything else is an engine note with no words yet: kept off the card rather than shown raw.
  }
  // "Choose one that hasn't been chosen this turn" (Galadriel): the modes this permanent already used this turn.
  if (onField) for (const u of modesUsedThisTurn(o, state.turn, iid)) if (u.words.length) out.push({ name: tw('status.modesUsed', { modes: u.words.map((w) => w.replace(/\.$/, '')).join(' · ') }), source: tw('status.modesUsedHint'), until: UNTIL_WORDS.end_of_turn });
  doors?.forEach((h, door) => {
    const open = card.chosen?.[`door${door}`] === '1';
    out.push(open ? { name: tw('status.unlocked', { name: h.name }), source: tw('status.unlockedHint') } : { name: tw('status.locked', { name: h.name }), source: h.manaCost ? tw('status.lockedHint', { cost: h.manaCost }) : tw('status.lockedHintFree') });
  });
  // 708.2: a face-down permanent is a 2/2 with no name; only its controller may look at it (708.5).
  // (Only with the rules engine on: without it the board is exactly as it was.)
  // One an effect made something else (Yedora: "it's a Forest land") says that instead of "a 2/2".
  if (state.rules && onField && card.faceDown) {
    const now = ((o.effects ?? []) as Continuous[]).flatMap((e) => (e.iid === iid && e.kind === 'becomes' && e.setTypes?.some((x) => /^land$/i.test(x)) ? [e.setTypes.filter((x) => !/^land$/i.test(x)).join(' ')] : [])).pop();
    const mine = card.controller === viewer;
    out.push({ name: tw('status.faceDown'), source: now !== undefined ? tw(mine ? 'status.faceDownLandMine' : 'status.faceDownLandTheirs', { type: now }) : tw(mine ? 'status.faceDownMine' : 'status.faceDownTheirs') });
  }
  // 607.2a / 610.3: a card exiled by a permanent's ability ("until this leaves", "the exiled card"), and what a permanent holds.
  // 702.75a: hideaway. The permanent says it hides a card (public: everyone sees a card is there), the card where it is hidden.
  const under = o.hidden?.[iid];
  if (links && under && state.cards[under] && onField) out.push({ name: tw('linked.hidesChip'), source: card.controller === viewer ? tw('linked.hidesMine', { name: linkedName(state, under, viewer) }) : tw('linked.hidesTheirs') });
  const link = linkHolder(state, iid);
  if (links && link?.kind === 'hidden') out.push({ name: tw('linked.under', { name: hostName(state, link.host, viewer) }), source: tw('linked.underHint') });
  const holder = o.exiledWith?.[iid];
  if (links && holder) out.push({ name: tw('status.exiledWith', { name: state.cards[holder] ? hostName(state, holder, viewer) : nameOf(holder) }), source: tw('status.linkedHint') });
  const held = Object.entries(o.exiledWith ?? {}).filter(([x, by]) => by === iid && state.cards[x]).map(([x]) => x);
  if (links && held.length) out.push({ name: tw('status.holds', { n: held.length }), source: held.map((x) => linkedName(state, x, viewer)).join(', ') });
  if (card.goadedBy?.length) out.push({ name: 'Goaded', source: `by ${card.goadedBy.map((s) => state.players[s]?.name ?? 'a player').join(', ')}`, until: 'until their next turn' });
  if (card.monstrous) out.push({ name: tw('notes.monstrous'), source: tw('notes.monstrousHint') });
  const effects = ((o.effects ?? []) as Continuous[]).filter((e) => e.iid === iid);
  const shields = effects.filter((e) => e.kind === 'regen').length;
  if (shields) out.push({ name: shields > 1 ? `Regenerates ×${shields}` : 'Regenerates', source: 'a regeneration shield', until: 'until end of turn' });
  for (const e of ((o.effects ?? []) as Continuous[])) {
    // 615: a prevention shield on this permanent.
    if (e.kind === 'prevent' && (e.toIid === iid || (e.iid === iid && e.toSeat === undefined && !e.toIid))) out.push({ name: tw('status.shield'), source: [preventWords(state, e), e.sourceName ? tw('status.from', { name: e.sourceName }) : ''].filter(Boolean).join(' · '), ...(untilWords(e.until) ? { until: untilWords(e.until) } : {}) });
  }
  for (const e of effects) {
    // 614: "if it would die this turn, exile it instead".
    if (e.kind === 'exile_instead' || e.kind === 'exile_if_dies') out.push({ name: tw('status.exileIfDies'), source: tw('status.exileIfDiesHint'), ...(untilWords(e.until) ? { until: untilWords(e.until) } : {}) });
    // A control effect for a while (layer 2): who has it, by what, and until when. Only while it is news: not on its
    // owner's own side, nor one a later effect has overtaken. The chip on a narrow card is cut short, so its first
    // words are the player ("Ana's for now"), never "Control…" (Gabo 2026-12-24).
    if (e.kind === 'control' && e.until !== 'permanent' && e.controller === card.controller && card.owner !== card.controller) {
      const mine = e.controller === viewer;
      const who = state.players[e.controller]?.name ?? tw('status.aPlayer');
      const by = e.source && state.cards[e.source] ? viewerName(state, e.source) : undefined;
      out.push({ name: mine ? tw('status.yoursForNow') : tw('status.theirsForNow', { name: who }), source: [tw('status.controlledBy', { name: mine ? tw('status.you') : who }), by ? tw('status.from', { name: by }) : tw('status.controlHint')].join(' · '), ...(untilWords(e.until) ? { until: untilWords(e.until) } : {}) });
    }
    // 707.2: a copy of something for a while.
    if (e.kind === 'copy') out.push({ name: tw('status.copyForNow'), source: tw('status.copyHint'), ...(untilWords(e.until) ? { until: untilWords(e.until) } : {}) });
    // (A saved game may still hold Homeward Path's old marks, which changed nothing.)
    if (e.kind !== 'rule' || e.rule.kind === 'control') continue;
    const src = (e.source && state.defs[state.cards[e.source]?.defId]?.name) || 'an effect';
    const words = ruleWords(e.rule, 'permanent');
    if (out.some((x) => x.name === words && x.source === src)) continue; // the same rule twice: said once
    out.push({ name: words, source: src, ...(untilWords(e.until) ? { until: untilWords(e.until) } : {}) });
  }
  if (state.players.some((p) => p.zones.phased?.includes(iid))) out.push({ name: 'Phased out', source: "treated as though it doesn't exist", until: "until its controller's next untap step" });
  // 603.7: what is waiting to happen to it ("sacrificed at the next end step — blitz"), and unearth's exile instead.
  out.push(...pendingFor(state, iid, viewer));
  for (const g of (o.mayPlay ?? []) as MayPlay[]) {
    if (!g.iids?.includes(iid)) continue;
    const who = g.seat === viewer ? 'You' : state.players[g.seat]?.name ?? 'A player';
    out.push({ name: `${who} may ${g.mode === 'play' ? 'play' : 'cast'} it`, source: g.free ? 'without paying its mana cost' : g.cost ? `for ${g.cost}` : 'from where it is', ...(untilWords(g.until) ? { until: untilWords(g.until) } : {}) });
  }
  return out;
}
