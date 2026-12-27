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
import { modesEver, modesUsedThisTurn, type Continuous, type MayPlay, type PlayerEffect, type RulesOverlay } from '@/rules/state/overlay';

import { evalAmount } from '@/rules/engine/conditions';
import { roomOf } from '@/rules/engine/designations';
import { halvesOf, layoutOf } from '@/rules/engine/halves';
import { liveStatics, ruleSource, whoCoversSeat } from '@/rules/engine/restrictions';
import { bearerOf, ringOf } from '@/rules/engine/ring';
import type { BehaviourOf } from '@/rules/engine/run';

import type { TypeChip } from './cardIcons';
import { effectWords } from './playerInfo';
import { hostName, linkedName, linkHolder, seenName } from './linked';
import { theirWords } from './layered';
import { termsText } from './mayPlay';
import { aurasOnPlayers } from './attachments';
import { pendingFor } from './pending';
import { choiceValue, counterWords, fromWords, twn, untilWords } from './stateWords';
import { tw, twHas } from './words';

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

const overlayOf = (state: TableState): Partial<RulesOverlay> => ((state.rules as { overlay?: Partial<RulesOverlay> } | undefined)?.overlay ?? {});
const title = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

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
    const named = about === 'player' && a === 'cast_spells' ? (rule as { what?: { named?: string[] } }).what?.named : undefined;
    if (named?.length) return tw('st.cantPlayer.cast_named', { names: named.join(' / ') });
    const key = about === 'player' && twHas(`st.cantPlayer.${a}`) ? `st.cantPlayer.${a}` : `st.cant.${a}`;
    if (twHas(key)) return tw(key);
    return `Can't ${String(a).replace(/_/g, ' ')}`;
  }
  if (rule.kind === 'extra_block') return rule.amount === 'any' ? tw('sc.extraBlockAny') : twn('sc.extraBlock', rule.amount);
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

/** "in Ana's turns": when a rule of a permanent `by` controls applies ('' : always). */
function duringWords(state: TableState, during: string | undefined, by: SeatId): string {
  const name = state.players[by]?.name ?? tw('status.aPlayer');
  if (during === 'your_turn') return by === 0 ? tw('sp.duringYours') : tw('sp.during', { name });
  if (during === 'opponents_turns') return tw('sp.duringOthers', { name });
  return during === 'combat' ? tw('sp.duringCombat') : '';
}

/**
 * The rules permanents on the battlefield put on `seat` (Platinum Angel, Grand Abolisher, Narset, Shalai, Ghostly Prison,
 * Necropotence), each with its card and when it applies. They used to be known only from a refusal.
 */
function standingRules(state: TableState, seat: SeatId, behaviourOf: BehaviourOf): PlayerBadge[] {
  const overlay = (state.rules as { overlay?: RulesOverlay } | undefined)?.overlay;
  if (!overlay) return [];
  const view = { table: state, overlay };
  const out: PlayerBadge[] = [];
  const say = (key: string, icon: string, what: string, source: string, iid: string, when = '', chip = what) => {
    const line = [what, fromWords(source), when].filter(Boolean).join(' · ');
    if (!out.some((b) => b.line === line)) out.push({ key: `r:${key}:${iid}:${out.length}`, chip: `${icon} ${chip.length > 20 ? `${chip.slice(0, 19)}…` : chip}`, line, ...(iid && state.cards[iid] ? { iid } : {}) });
  };
  try {
    for (const s of liveStatics(view, behaviourOf)) {
      // (One from a resolved effect is among `playerEffects` already.)
      if (!s.certain || !s.sourceIid) continue;
      const e = s.effect;
      const src = ruleSource(view, s);
      if (e.kind === 'grant_player' && whoCoversSeat(e.who, seat, s.controller)) say('kw', '🛡', e.keywords.map(title).join(', '), src, s.sourceIid);
      else if (e.kind === 'damage_life_floor' && whoCoversSeat(e.who, seat, s.controller)) say('floor', '🛡', tw('sp.lifeFloor', { n: e.floor }), src, s.sourceIid);
      else if (e.kind === 'skip' && whoCoversSeat(e.who, seat, s.controller)) say('skip', '⏭', tw('sp.skipsAlways', { what: twHas(`st.skip.${e.step}`) ? tw(`st.skip.${e.step}`) : e.step }), src, s.sourceIid);
      else if (e.kind === 'cant' && e.action === 'attack_you' && s.controller === seat) {
        const when = duringWords(state, e.during, s.controller);
        if (e.limit !== undefined) { say('cap', '⚔', tw(e.limit === 1 ? 'sp.capThemOne' : 'sp.capThem', { n: e.limit }), src, s.sourceIid, when, `≤${e.limit}`); continue; }
        if (!e.unless) { say('noattack', '⚔', tw('sp.cantAttackThem'), src, s.sourceIid, when); continue; }
        const costs = e.unless.costs;
        const x = costs.length === 1 && costs[0].kind === 'mana_amount' ? evalAmount(costs[0].amount, { table: state, overlay, controller: s.controller, sourceIid: s.sourceIid, memory: overlay.memory }) : null;
        const cost = x !== null && x !== undefined ? `{${x}}` : costs.length && costs.every((c) => c.kind === 'mana') ? costs.map((c) => (c.kind === 'mana' ? c.mana : '')).join('') : tw('sp.aCost');
        say('tax', '⚔', tw(seat === 0 ? 'sp.costsToAttackYou' : 'sp.costsToAttack', { cost }), src, s.sourceIid, when, cost);
      } else if (e.kind === 'cant' && e.action === 'attack' && e.limit !== undefined) {
        // "No more than one creature can attack each combat": it binds whoever's turn it is, so everybody's row says it.
        say('capAll', '⚔', tw(e.limit === 1 ? 'sp.capAllOne' : 'sp.capAll', { n: e.limit }), src, s.sourceIid, duringWords(state, e.during, s.controller), `≤${e.limit}`);
      } else if (e.kind === 'cant' && e.action === 'block' && e.limit !== undefined && (e.who === undefined || whoCoversSeat(e.who, seat, s.controller))) {
        say('capBlocks', '🛡', tw(e.limit === 1 ? 'sp.capBlocksOne' : 'sp.capBlocks', { n: e.limit }), src, s.sourceIid, duringWords(state, e.during, s.controller), `≤${e.limit}`);
      } else if (e.kind === 'cant' && e.who && whoCoversSeat(e.who, seat, s.controller) && twHas(`st.cantPlayer.${e.action}`)) {
        const named = (e.what as { named?: string[] } | undefined)?.named?.length;
        const what = e.what && !named && e.action === 'cast_spells' ? tw('sp.someSpells') : e.what && e.action === 'activate_abilities' ? tw('sp.someAbilities') : ruleWords(e, 'player');
        say(e.action, '⛔', what, src, s.sourceIid, duringWords(state, e.during, s.controller));
      }
    }
  } catch { return out; } // an old saved game: the rest of the badges still show
  return out;
}

/** " · from Time Warp": the cards that gave extra turns or combats, when the engine kept them. */
const givenBy = (from: (string | null | undefined)[]) => { const names = [...new Set(from.filter((x): x is string => !!x))]; return names.length ? ` · ${fromWords(names.join(', '))}` : ''; };

/**
 * Everything about `seat` that isn't on a card: counters, designations, emblems, effects on them, what's coming.
 * With `behaviourOf` (rules engine on) also the rules permanents in play put on them.
 */
export function playerBadges(state: TableState, seat: SeatId, behaviourOf?: BehaviourOf): PlayerBadge[] {
  const p = state.players[seat];
  if (!p) return [];
  const o = overlayOf(state);
  const out: PlayerBadge[] = [];
  for (const [kind, n] of Object.entries(p.counters ?? {})) {
    if (!n) continue;
    out.push({ key: `c:${kind}`, chip: `${COUNTER_CHIP[kind] ?? title(kind.slice(0, 3))} ${n}`, line: counterWords(n, kind), counter: kind });
  }
  if (state.monarch === seat) out.push({ key: 'monarch', chip: '👑', line: tw('st.monarch') });
  if (state.initiative === seat) out.push({ key: 'initiative', chip: '🏰', line: tw('st.initiative') });
  if (o.cityBlessing?.[String(seat)]) out.push({ key: 'city', chip: '🏛', line: tw('st.city') });
  // 701.54: how many times the Ring has tempted them, who their Ring-bearer is, and what the emblem does by now.
  const tempted = o.ringTempted?.[String(seat)] ?? 0;
  if (tempted) {
    const bearer = bearerOf(state, seat), ring = ringOf(state, seat);
    out.push({ key: 'ring', chip: `💍 ${tempted}`, ...(ring ? { iid: ring } : {}), line: [twn('st.ringTempted', tempted), bearer ? tw('st.ringBearerIs', { name: seenName(state, bearer, 0) }) : tw('st.ringNoBearer'), ...[1, 2, 3, 4].filter((n) => n <= tempted).map((n) => tw(`st.ringLevel.${n}`))].join(' · ') });
  }
  if (p.dungeon) out.push({ key: 'dungeon', chip: '🗝', line: dungeonWords(p.dungeon) });
  for (const iid of p.zones.command ?? []) {
    if (!isEmblem(state, iid) || iid === ringOf(state, seat)) continue;
    const def = state.defs[state.cards[iid].defId];
    out.push({ key: `e:${iid}`, chip: '✦', line: `${def?.name ?? tw('st.emblem')}${def?.oracleText ? `: ${def.oracleText}` : ''}`, iid });
  }
  for (const s of o.skips ?? []) {
    if (s.seat !== seat) continue;
    out.push({ key: `s:${s.what}:${out.length}`, chip: '⏭', line: tw('st.skips', { what: twHas(`st.skip.${s.what}`) ? tw(`st.skip.${s.what}`) : s.what }) + givenBy([s.source]) });
  }
  for (const e of (o.playerEffects ?? []) as PlayerEffect[]) {
    if (e.seat !== seat) continue;
    // S-13: the next spell's keywords, double damage, entering tapped and cost changes in words (playerInfo.ts).
    const more = effectWords(e);
    const own = [
      e.keywords?.length ? e.keywords.map(title).join(', ') : '',
      e.rule?.kind === 'must' && typeof e.rule.whom === 'object' ? tw('sp.mustAttackSeat', { name: state.players[e.rule.whom.seat]?.name ?? tw('status.aPlayer') })
        : e.rule && e.rule.kind !== 'cost_change' ? ruleWords(e.rule, 'player') : '',
      e.extraLands ? twn('st.moreLands', e.extraLands) : '',
    ].filter(Boolean);
    const what = [...own, more?.line ?? ''].filter(Boolean).join(' · ') || tw('st.anEffect');
    const chip = more && !own.length ? more.chip : what;
    out.push({ key: `p:${e.seq}`, chip: chip.length > 22 ? `${chip.slice(0, 21)}…` : chip, line: [what, e.source ? fromWords(e.source) : '', untilWords(e.until)].filter(Boolean).join(' · ') });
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
    out.push({ key: `aura:${a.iid}`, chip: `✧ ${name.length > 14 ? `${name.slice(0, 13)}…` : name}`, line: c.controller === seat ? tw(seat === 0 ? 'sr.curseMine' : 'sr.curseOwn', { name }) : c.controller === 0 ? tw('sr.curseYours', { name }) : tw('sr.curseOf', { name, who: state.players[c.controller]?.name ?? tw('status.aPlayer') }), iid: a.iid });
  }
  const turns = (o.extraTurns ?? []).filter((s) => s === seat).length;
  if (turns) out.push({ key: 'turns', chip: `↻ ${turns}`, line: twn('st.extraTurns', turns) + givenBy((o.extraTurns ?? []).map((s, k) => (s === seat ? o.extraTurnFrom?.[k] : null))) });
  const combats = state.activeSeat === seat ? o.extraCombats ?? 0 : 0;
  if (combats) out.push({ key: 'combats', chip: `⚔ +${combats}`, line: twn('st.extraCombats', combats) + givenBy(o.extraCombatFrom ?? []) });
  // "Only land creatures can attack during that combat phase": now, or in the one to come.
  if (state.activeSeat === seat) for (const [k, r] of [...(o.combatOnly ? [['sp.onlyAttack', o.combatOnly] as const] : []), ...(o.extraCombatOnly ?? []).flatMap((x) => (x ? [['sp.onlyAttackNext', x] as const] : []))].entries()) {
    out.push({ key: `only:${k}`, chip: '⚔ !', line: [tw(r[0], { what: theirWords(state, { ...r[1].what, quantifier: 'each' }, r[1].by, 0, true) }), r[1].source ? fromWords(r[1].source) : ''].filter(Boolean).join(' · ') });
  }
  if (behaviourOf) out.push(...standingRules(state, seat, behaviourOf));
  return out;
}

/** "In Undercity: Forge. …what the room does… · next: Trap!, Arena". */
function dungeonWords(d: { name: string; room: string }): string {
  const room = roomOf(d.name, d.room);
  return [tw('st.dungeon', { name: d.name, room: d.room }) + (room?.text ? `. ${room.text}` : ''), room?.leadsTo.length ? tw('sp.nextRooms', { rooms: room.leadsTo.join(', ') }) : ''].filter(Boolean).join(' · ');
}

/** "Prevents the next 3 damage", "Prevents all combat damage": a prevention shield in words (615). */
export function preventWords(state: TableState, e: Extract<Continuous, { kind: 'prevent' }>, viewer: SeatId = 0): string {
  const kind = e.combatOnly ? tw('status.combatDamage') : e.noncombatOnly ? tw('status.noncombatDamage') : tw('status.damage');
  const base = e.once ? tw('status.preventOnce', { kind }) : typeof e.amount === 'number' ? tw('status.preventNext', { n: e.amount, kind }) : tw('status.preventAll', { kind });
  const from = e.fromIid && state.cards[e.fromIid] ? ` ${tw('status.from', { name: seenName(state, e.fromIid, viewer) })}` : e.fromSpec ? ` ${tw('sc.fromSources', { what: theirWords(state, e.fromSpec, e.by, viewer, true) })}` : '';
  return `${base}${from}`;
}

/** Keys of `CardInstance.chosen` that are the engine's own notes, each shown its own way (not "chosen …"). */
const NOTE_KEYS = new Set(['suspend', 'level', 'suspected', 'saddled', 'exerted', 'exertedBy', 'exiledWith', 'createdWith', 'makerLeft', 'option', 'player', 'opponent', 'players', 'bestowed', 'foretoldTurn', 'castBy', 'prepared', 'preparedBy', 'renowned', 'protector', 'solved', 'harnessed', 'ringBearer', 'unattached']);
/** Engine notes written with a number in the key: a Room's doors (709.5), power-up and exhaust abilities used (702.177a). */
const NOTE_PATTERNS = [/^door\d$/, /^powerup:\d+:\d+$/, /^exhaust:\d+:\d+$/];
/** The player's own choices "as it enters" / "choose a …" (607.2d), shown as "chosen …". */
export const CHOICE_KEYS = ['creature_type', 'color', 'card_type', 'card_name', 'name', 'number', 'basic_land_type', 'object'];
/** The card menu's subtitle words for what a card remembers: " · level 2 · chose Ana · chose Elf" (engine notes left out). */
export function chosenSubtitle(state: TableState, card: { chosen?: Record<string, string> }): string {
  const player = (x: string) => state.players[Number(x)]?.name ?? tw('status.aPlayer');
  return Object.entries(card.chosen ?? {}).map(([k, v]) => {
    if (k === 'level') return tw('st.sub.level', { v });
    if (k === 'suspected') return tw('st.sub.suspected');
    if (k === 'player' || k === 'opponent') return tw('st.sub.chose', { v: player(v) });
    if (k === 'players') return tw('st.sub.chose', { v: v.split(',').map(player).join(` ${tw('st.sub.and')} `) });
    if (k === 'prepared') return v === '1' ? tw('st.sub.prepared') : '';
    if (k === 'bestowed') return v === '1' ? tw('st.sub.bestowed') : '';
    if (k === 'unattached') return '';
    if (k === 'renowned' || k === 'solved' || k === 'harnessed' || k === 'ringBearer') return v ? tw(`st.sub.${k}`) : '';
    // (A colour or a card type in the app's language, in small letters inside the sentence; the rest are names.)
    if (k === 'color' || k === 'card_type') return tw('st.sub.chose', { v: choiceValue(k, v).toLowerCase() });
    if (k === 'option' || CHOICE_KEYS.includes(k)) return tw('st.sub.chose', { v: v });
    return '';
  }).join('');
}

/** Whether the table knows how to show `chosen[key]` (a test fails on an engine note it would print raw). */
export const chosenKeyShown = (key: string): boolean => NOTE_KEYS.has(key) || CHOICE_KEYS.includes(key) || NOTE_PATTERNS.some((r) => r.test(key));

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
  const nameOf = (x: string) => seenName(state, x, viewer);
  /** The card an effect came from, when it is still at the table. */
  const madeBy = (e: { source?: string | null }) => (e.source && state.cards[e.source] ? nameOf(e.source) : undefined);
  // 709.5: a Room's doors, by name: unlocked ones work, locked ones wait to be paid for.
  const doors = onField && !card.faceDown && layoutOf(def) === 'room' ? halvesOf(def) : null;
  for (const [k, v] of Object.entries(card.chosen ?? {})) {
    if (/^door\d$/.test(k)) { if (!doors) out.push({ name: tw('status.unlocked', { name: `${tw('status.door')} ${Number(k.slice(4)) + 1}` }), source: tw('status.unlockedHint') }); continue; }
    if (k === 'makerLeft') continue; // (the engine's own: which object made this token)
    if (k === 'level') out.push({ name: tw('st.level', { n: v }), source: tw('st.levelHint') });
    else if (k === 'ringBearer') { if (v) out.push({ name: tw('st.ringBearer'), source: tw('st.ringLevel.1') }); }
    else if (k === 'suspected') out.push({ name: tw('st.suspected'), source: tw('st.suspectedHint') });
    // 702.171b: saddled only for the turn the engine noted.
    else if (k === 'saddled') { if (v === String(state.turn)) out.push({ name: tw('status.saddled'), source: tw('status.saddledHint'), until: untilWords('end_of_turn') }); }
    // 701.43: exerted: it won't untap during its controller's next untap step (shown until that turn comes).
    else if (k === 'exerted') { if (state.turn - Number(v) < Math.max(1, state.players.length)) out.push({ name: tw('status.exerted'), source: tw('status.exertedHint') }); }
    // 607.2a: linked abilities: the card this one was exiled with, the permanent that made this token.
    else if (k === 'exiledWith') { if (!o.exiledWith?.[iid]) out.push({ name: tw('status.exiledWith', { name: nameOf(v) }), source: tw('status.linkedHint') }); }
    else if (k === 'createdWith') out.push({ name: tw('status.madeBy', { name: nameOf(v) }), source: tw('status.linkedHint') });
    else if (k === 'option') out.push({ name: title(v), source: tw('status.chosenOption') });
    else if (k === 'player' || k === 'opponent') out.push({ name: Number(v) === -1 ? tw('status.goldfish') : state.players[Number(v)]?.name ?? v, source: tw('st.chosen.player') });
    // 310.9: who protects this battle.
    else if (k === 'protector') out.push({ name: tw('notes.protector', { name: Number(v) === -1 ? tw('status.goldfish') : Number(v) === viewer ? tw('status.you') : state.players[Number(v)]?.name ?? v }), source: tw('notes.protectorHint') });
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
    // 720.3b, 701.64b: solved / harnessed: from now on what the card has "Solved —" or "∞ —" before works.
    else if (k === 'solved' || k === 'harnessed') { if (v) out.push({ name: tw(`notes.${k}`), source: tw(`notes.${k}Hint`) }); }
    else if (/^exhaust:/.test(k)) { if (v === '1') out.push({ name: tw('notes.exhausted'), source: tw('notes.exhaustedHint') }); }
    else if (/^powerup:/.test(k)) { if (v === '1') out.push({ name: tw('notes.poweredUp'), source: tw('notes.poweredUpHint') }); }
    else if (CHOICE_KEYS.includes(k)) out.push({ name: choiceValue(k, v), source: tw(`st.chosen.${k}`) });
    // Anything else is an engine note with no words yet: kept off the card rather than shown raw.
  }
  // "Choose one that hasn't been chosen this turn" (Galadriel): the modes this permanent already used this turn.
  if (onField) for (const u of modesUsedThisTurn(o, state.turn, iid)) if (u.words.length) out.push({ name: tw('status.modesUsed', { modes: u.words.map((w) => w.replace(/\.$/, '')).join(' · ') }), source: tw('status.modesUsedHint'), until: untilWords('end_of_turn') });
  // "Choose one that hasn't been chosen": gone for as long as it stays the same permanent.
  if (onField) for (const u of Object.values(modesEver(o, iid))) if (u.words.length) out.push({ name: tw('status.modesEver', { modes: u.words.map((w) => w.replace(/\.$/, '')).join(' · ') }), source: tw('status.modesEverHint') });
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
  if (card.goadedBy?.length) out.push({ name: tw('st.goaded'), source: tw('st.goadedBy', { names: card.goadedBy.map((s) => (s === viewer ? tw('status.you') : state.players[s]?.name ?? tw('status.aPlayer'))).join(', ') }), until: untilWords('their_next_turn') });
  if (card.monstrous) out.push({ name: tw('notes.monstrous'), source: tw('notes.monstrousHint') });
  const effects = ((o.effects ?? []) as Continuous[]).filter((e) => e.iid === iid);
  const regens = effects.filter((e) => e.kind === 'regen');
  const shields = regens.length;
  const shieldsFrom = [...new Set(regens.flatMap((e) => madeBy(e) ?? []))].join(', ');
  if (shields) out.push({ name: shields > 1 ? tw('st.regenN', { n: shields }) : tw('st.regen'), source: shieldsFrom ? tw('sc.regenFrom', { name: shieldsFrom }) : tw('st.regenHint'), until: untilWords('end_of_turn') });
  for (const e of ((o.effects ?? []) as Continuous[])) {
    // 615: a prevention shield on this permanent.
    if (e.kind === 'prevent' && (e.toIid === iid || (e.iid === iid && e.toSeat === undefined && !e.toIid))) out.push({ name: tw('status.shield'), source: [preventWords(state, e, viewer), e.sourceName ? tw('status.from', { name: e.sourceName }) : ''].filter(Boolean).join(' · '), ...(untilWords(e.until) ? { until: untilWords(e.until) } : {}) });
  }
  for (const e of effects) {
    // 614: "if it would die this turn, exile it instead".
    if (e.kind === 'exile_instead' || e.kind === 'exile_if_dies') out.push({ name: tw('status.exileIfDies'), source: [tw('status.exileIfDiesHint'), madeBy(e) ? fromWords(madeBy(e)!) : ''].filter(Boolean).join(' · '), ...(untilWords(e.until) ? { until: untilWords(e.until) } : {}) });
    // A control effect for a while (layer 2): who has it, by what, and until when. Only while it is news: not on its
    // owner's own side, nor one a later effect has overtaken. The chip on a narrow card is cut short, so its first
    // words are the player ("Ana's for now"), never "Control…" (Gabo 2026-12-24).
    if (e.kind === 'control' && e.until !== 'permanent' && e.controller === card.controller && card.owner !== card.controller) {
      const mine = e.controller === viewer;
      const who = state.players[e.controller]?.name ?? tw('status.aPlayer');
      const by = madeBy(e);
      out.push({ name: mine ? tw('status.yoursForNow') : tw('status.theirsForNow', { name: who }), source: [tw('status.controlledBy', { name: mine ? tw('status.you') : who }), by ? tw('status.from', { name: by }) : tw('status.controlHint')].join(' · '), ...(untilWords(e.until) ? { until: untilWords(e.until) } : {}) });
    }
    // 707.2: a copy of something for a while.
    if (e.kind === 'copy') out.push({ name: tw('status.copyForNow'), source: tw('status.copyHint'), ...(untilWords(e.until) ? { until: untilWords(e.until) } : {}) });
    // (A saved game may still hold Homeward Path's old marks, which changed nothing.)
    if (e.kind !== 'rule' || e.rule.kind === 'control') continue;
    const src = madeBy(e) || tw('layered.anEffect');
    const words = ruleWords(e.rule, 'permanent');
    if (out.some((x) => x.name === words && x.source === src)) continue; // the same rule twice: said once
    out.push({ name: words, source: src, ...(untilWords(e.until) ? { until: untilWords(e.until) } : {}) });
  }
  if (state.players.some((p) => p.zones.phased?.includes(iid))) out.push({ name: tw('st.phased'), source: tw('st.phasedHint'), until: untilWords('next_untap') });
  // 603.7: what is waiting to happen to it ("sacrificed at the next end step — blitz"), and unearth's exile instead.
  out.push(...pendingFor(state, iid, viewer));
  for (const g of (o.mayPlay ?? []) as MayPlay[]) {
    if (!g.iids?.includes(iid)) continue;
    const verb = g.mode === 'play' ? 'Play' : 'Cast';
    const name = g.seat === viewer ? tw(`st.may${verb}You`) : tw(`st.may${verb}They`, { name: state.players[g.seat]?.name ?? tw('status.aPlayer') });
    // (What it costs besides, how many of them, and a card its warp ability exiled this turn: castable only later, 702.185a.)
    const terms = termsText(g);
    const later = g.warped && (g.turn ?? 0) >= state.turn ? tw('sc.laterTurn') : '';
    out.push({ name, source: [g.free ? tw('st.free') : g.cost ? tw('st.forCost', { cost: g.cost }) : terms ? '' : tw('st.fromThere'), terms, later].filter(Boolean).join(' · '), ...(untilWords(g.until) ? { until: untilWords(g.until) } : {}) });
  }
  return out;
}
