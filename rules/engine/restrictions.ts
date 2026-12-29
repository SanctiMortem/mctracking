/**
 * "Can't" rules and standing permissions (static abilities, and effects that last a while): "your
 * life total can't change", "your opponents can't cast spells during your turn", "this spell can't be
 * countered", "creatures with power 3 or greater don't untap", "you have hexproof", "you may play
 * lands from your graveyard". One place to ask, so every part of the engine gives the same answer.
 *
 * Every function here is a pure question over `activeStatics`; the places that enforce them (casting,
 * activating, countering, untapping, sacrificing, targeting, searching, drawing) call in with one line.
 * A refusal always says why, in plain words, and names the card responsible.
 */
import { whoseName } from '../stack/secondPerson';
import { publicName } from '@/game/faceDown';
import type { SeatId, TableEvent, ZoneId } from '@/game/types';
import type { Ability, ObjectSpec, StaticEffect, Who } from '../behaviour/types';
import type { MayPlay } from '../state/overlay';
import type { StackItem } from '../stack/stack';
import { blockAllRestriction } from './combat';
import { cardPT, charsFor, printedKeywords } from './characteristics';
import { evalCondition } from './conditions';
import { spellAbilities } from './abilitiesNow';
import { landForms, partInfo, type SpellPart } from './halves';
import { defIdOf, fitsObject, objInfo, type ObjInfo } from './objects';
import { playerUntargetable as playerProtected, type QualitySource } from './protection';
import type { BehaviourOf, EngineView } from './run';
import { eventsOfObject, onceKey } from '../state/lastKnown';
import { anyStatic, covers, liveReplacements, liveStatics, type ActiveStatic } from './statics';

type Cant = Extract<StaticEffect, { kind: 'cant' }>;
type CantAction = Cant['action'];
type CantStatic = ActiveStatic & { effect: Cant };

/** Does a static's `who` (from its controller's point of view) cover this seat? */
export function whoCoversSeat(who: Who | undefined, seat: SeatId, controller: SeatId): boolean {
  switch (who) {
    case 'you': return seat === controller;
    case 'each_opponent': case 'any_opponent': case 'target_opponent': return seat !== controller;
    case 'each_player': return true;
    case 'each_other_player': return seat !== controller;
    default: return false;
  }
}

/** The statics that count right now (613.1f): rules/engine/statics.ts. */
export { liveStatics };

const COMBAT_STEPS = new Set(['beginning_of_combat', 'declare_attackers', 'declare_blockers', 'combat_damage', 'end_of_combat']);

/** Is it the time a "during your turn / during combat" rule talks about? */
function inForce(view: EngineView, s: CantStatic): boolean {
  const d = s.effect.during;
  if (d === 'your_turn') return view.table.activeSeat === s.controller;
  if (d === 'opponents_turns') return view.table.activeSeat !== s.controller;
  if (d === 'combat') return COMBAT_STEPS.has(view.table.step ?? '');
  return true;
}

/** The "can't" rules about `action` in force now, oldest first. */
function cants(view: EngineView, behaviourOf: BehaviourOf, actions: CantAction[]): CantStatic[] {
  return liveStatics(view, behaviourOf).filter((s): s is CantStatic => s.effect.kind === 'cant' && actions.includes(s.effect.action) && s.certain && inForce(view, s as CantStatic));
}

/** The rule that stops `seat` from doing `action` right now (the first one), or null. Rules about players only. */
export function playerCant(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, actions: CantAction[]): ActiveStatic | null {
  for (const s of cants(view, behaviourOf, actions)) {
    if (s.effect.what || !s.effect.who) continue;
    if (whoCoversSeat(s.effect.who, seat, s.controller)) return s;
  }
  return null;
}

/**
 * Why `seat` can't pay `n` life, or null: a life total that can't change or go down (119.8), or less life
 * than the payment (119.4). A cost that can't be paid isn't offered or taken (118.3, 614.17b).
 */
export function cantPayLife(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, n: number): string | null {
  if (n <= 0) return null;
  const rule = playerCant(view, behaviourOf, seat, ['life_change', 'lose_life']);
  if (rule) return `${ruleSource(view, rule)}: that life total can't go down, so life can't be paid (119.8)`;
  const has = view.table.players[seat]?.life ?? 0;
  return has < n ? `only ${has} life (119.4)` : null;
}

/** What made the rule, in words, for a note. */
export function ruleSource(view: EngineView, s: ActiveStatic): string {
  if (s.sourceName) return s.sourceName;
  const c = s.sourceIid ? view.table.cards[s.sourceIid] : undefined;
  return (c && publicName(view.table, s.sourceIid)) || 'an effect';
}

// ─── Casting spells and activating abilities ──────────────────────────────────

const zoneOfCard = (view: EngineView, iid: string): ZoneId | null => {
  for (const p of view.table.players) for (const z of Object.keys(p.zones) as ZoneId[]) if ((p.zones[z] ?? []).includes(iid)) return z;
  return null;
};

/**
 * Does a spell (a card being cast by `caster` from `from`) fit a rule's description of spells
 * ("noncreature spells", "green spells you control", "spells cast from anywhere but a hand")?
 * null: the description uses something the engine can't check.
 */
function spellFits(view: EngineView, what: ObjectSpec | undefined, iid: string, caster: SeatId, s: ActiveStatic, from: ZoneId | null, byWho: boolean, part?: SpellPart, x?: number): boolean | null {
  if (!what) return true;
  if (what.quantifier === 'this') return iid === s.sourceIid;
  const card = objInfo(view.table, iid);
  if (!card) return null;
  // 709.3b, 712.8c: the half or face cast, and how it is cast, is what the spell is.
  const o = part ? { ...card, ...partInfo(part) } : card;
  if (what.castFrom && (!from || !what.castFrom.includes(from as never))) return false;
  if (what.notCastFrom && from && what.notCastFrom.includes(from as never)) return false;
  if ((what.castFrom || what.notCastFrom) && !from) return null;
  // With `who`, the rule already says whose spells; otherwise "spells you control" is the caster.
  const spec: ObjectSpec = { ...what, quantifier: 'a', noun: undefined, zone: undefined, count: undefined, castFrom: undefined, notCastFrom: undefined, ...(byWho ? { controller: undefined } : {}) };
  for (const k of Object.keys(spec) as (keyof ObjectSpec)[]) if (spec[k] === undefined) delete spec[k];
  const fits = (manaValue: number | undefined) => fitsObject(spec, { ...o, manaValue, controller: caster }, { controller: s.controller, sourceIid: s.sourceIid });
  // 202.3e: on the stack each {X} counts as the X chosen. Before it is chosen the spell may be begun when some X keeps it
  // clear of the rule (601.3a); it is asked again once X is known.
  const xs = (o.manaCost?.match(/\{X\}/g) ?? []).length;
  if (!xs || o.manaValue === undefined || !(spec.manaValueParity || [spec.stat, ...(spec.stats ?? [])].some((q) => q?.stat === 'mana_value'))) return fits(o.manaValue);
  if (x !== undefined) return fits(o.manaValue + xs * x);
  const ways = Array.from({ length: 21 }, (_, k) => fits(o.manaValue! + xs * k));
  return ways.includes(false) ? false : ways.includes(null) ? null : true;
}

/** "noncreature spells", "green spells", "spells from anywhere but your hand": a rule's spells in words. */
function spellWords(what: ObjectSpec | undefined): string {
  if (!what) return 'spells';
  const kinds = [...(what.colors ?? []), ...(what.notTypes ?? []).map((t) => `non${t}`), ...(what.types ?? []), (what.anyTypes ?? []).join(' or '), (what.subtypes ?? []).join(' or ')].filter(Boolean).join(' ');
  const from = what.notCastFrom?.length ? ` from anywhere but your ${what.notCastFrom.join(' or ')}` : what.castFrom?.length ? ` from your ${what.castFrom.join(' or ')}` : '';
  const which = [what.named?.length ? ` named ${what.named.join(' or ')}` : '', what.manaValueParity ? ` with ${what.manaValueParity} mana values` : ''].join('');
  return `${kinds ? `${kinds} ` : ''}spells${which}${from}`;
}

const whenWords = (view: EngineView, s: CantStatic): string => {
  const d = s.effect.during;
  if (d === 'your_turn') return ` during ${whoseName(view.table.players[s.controller]?.name ?? 'that player')} turn`;
  if (d === 'opponents_turns') return " during other players' turns";
  if (d === 'combat') return ' during combat';
  return '';
};

export interface Verdict {
  /** The action is refused, and why. */
  refuse?: string;
  /** Nothing is refused, but a rule the engine couldn't check (or one with a price) may apply: said to the table. */
  check?: string;
}

/**
 * May `seat` cast this card now ("your opponents can't cast spells during your turn", "target player
 * can't cast spells this turn", "can't cast noncreature spells", "can't cast spells from anywhere
 * other than their hands")? 101.2: a "can't" beats every permission.
 */
export function castVerdict(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, from?: ZoneId | null, /** What is cast of the card, when it isn't the card as printed (rules/engine/halves.ts). */ part?: SpellPart, /** The X chosen for it; none chosen yet: it may be begun when some X would be allowed (601.3a). */ x?: number): Verdict {
  const zone = from ?? zoneOfCard(view, iid);
  let check: string | undefined;
  // 205.4e: a legendary instant or sorcery can be cast only by a player who controls a legendary creature or planeswalker.
  const mine = view.table.cards[iid];
  const tl = (part?.typeLine ?? (mine ? objInfo(view.table, iid)?.typeLine : '') ?? '').split(' — ')[0];
  if (/\bLegendary\b/.test(tl) && /\b(Instant|Sorcery)\b/.test(tl)) {
    const chars = charsFor(view, behaviourOf);
    const ok = view.table.players.flatMap((p) => p.zones.battlefield).some((x) => { const c = chars(x); return !!c && c.controller === seat && /\bLegendary\b/.test(c.typeLine.split(' — ')[0]) && /\b(Creature|Planeswalker)\b/.test(c.typeLine.split(' — ')[0]); });
    if (!ok) return { refuse: 'A legendary sorcery or instant can be cast only if you control a legendary creature or planeswalker (205.4e)' };
  }
  for (const s of cants(view, behaviourOf, ['cast_spells'])) {
    const e = s.effect;
    if (e.who ? !whoCoversSeat(e.who, seat, s.controller) : false) continue;
    const fit = spellFits(view, e.what, iid, seat, s, zone, !!e.who, part, x);
    if (fit === false) continue;
    const words = `${spellWords(e.what)}${whenWords(view, s)}`;
    if (fit === null) { check ??= `${ruleSource(view, s)} may stop this: check whether it's one of the ${words} it forbids`; continue; }
    if (e.unless) { check ??= `${ruleSource(view, s)}: you can't cast ${words} unless you pay its price — pay it by hand`; continue; }
    // A card's own "cast this spell only …" (a rule about itself, working from the hand).
    if (e.what?.quantifier === 'this') return { refuse: `${ruleSource(view, s)} can't be cast now: its own timing rule isn't met (601.3)` };
    return { refuse: `You can't cast ${words} (${ruleSource(view, s)})` };
  }
  return check ? { check } : {};
}

/**
 * May `seat` activate this ability of this card now ("your opponents can't activate abilities of
 * artifacts, creatures or enchantments during your turn", "its activated abilities can't be activated")?
 * Mana abilities are abilities too (605.1a): they're stopped unless the rule's own words leave them out.
 */
export function activateVerdict(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, ability?: Ability): Verdict {
  const rules = cants(view, behaviourOf, ['activate_abilities']);
  if (!rules.length) return {};
  const onBattlefield = zoneOfCard(view, iid) === 'battlefield';
  const me = onBattlefield ? charsFor(view, behaviourOf)(iid) : objInfo(view.table, iid);
  if (!me) return {};
  const isMana = ability?.kind === 'activated' && !!ability.isManaAbility;
  let check: string | undefined;
  for (const s of rules) {
    const e = s.effect;
    if (e.who && !whoCoversSeat(e.who, seat, s.controller)) continue;
    if (isMana && /mana abilit/i.test(e.detail ?? '')) continue;
    if (e.what) {
      // "Abilities of permanents": a card in a hand or graveyard isn't one.
      if (!onBattlefield && (e.what.zone ?? 'battlefield') === 'battlefield') continue;
      const fit = covers({ ...e.what, zone: undefined }, me, s);
      if (fit === false) continue;
      if (fit === null) { check ??= `${ruleSource(view, s)} may stop this ability: check it`; continue; }
    }
    if (e.unless) { check ??= `${ruleSource(view, s)}: this ability can't be activated unless its price is paid — pay it by hand`; continue; }
    const name = publicName(view.table, iid) || 'that permanent';
    return { refuse: `You can't activate abilities of ${name}${whenWords(view, s)} (${ruleSource(view, s)})` };
  }
  return check ? { check } : {};
}

/**
 * "You may activate abilities of creatures you control as though those creatures had haste": the
 * permanent's {T} and {Q} abilities aren't held back by summoning sickness (302.6).
 */
export function activatesAsThoughHaste(view: EngineView, behaviourOf: BehaviourOf, iid: string): boolean {
  const me = charsFor(view, behaviourOf)(iid);
  if (!me) return false;
  return liveStatics(view, behaviourOf).some((s) => s.effect.kind === 'activate_as_though_haste' && s.certain && s.controller === me.controller && covers(s.effect.what, me, s) === true);
}

// ─── Things that can't happen to a spell or a permanent ───────────────────────

/**
 * Why this spell or ability can't be countered (101.2), or null: its own "can't be countered", a permanent's
 * "creature spells you control can't be countered", or an effect ("spells you control can't be
 * countered this turn"). The card that says so is named.
 */
export function uncounterable(view: EngineView, behaviourOf: BehaviourOf, item: Pick<StackItem, 'kind' | 'controller' | 'source'> & { cast?: StackItem['cast'] }): string | null {
  if (item.kind !== 'spell') {
    // 101.2, 701.6a: "abilities can't be countered" is about activated and triggered ones on the stack, whatever their source.
    const s = cants(view, behaviourOf, ['be_countered']).find(({ effect: e, controller }) => e.what?.noun === 'ability' && e.what.quantifier !== 'this'
      && (!e.who || !!whoCoversSeat(e.who, item.controller, controller)) && (!e.what.controller || e.what.controller === 'any' || (e.what.controller === 'you') === (item.controller === controller)));
    return s ? ruleSource(view, s) : null;
  }
  if (!item.source.iid) return null;
  // 106.6: mana spent on it said so ("that spell can't be countered").
  if (item.cast?.cantBeCountered) return 'the mana spent on it';
  const card = view.table.cards[item.source.iid];
  if (!card) return null;
  // Its own words work while it's a spell (a static ability that works on the stack).
  // (Of the half or face it was cast as, 709.3b, 715.3b; "… as long as …" only while that is so.)
  const env = { table: view.table, overlay: view.overlay, controller: item.controller, sourceIid: item.source.iid, get memory() { return view.overlay.memory; }, ...(item.cast ? { cast: item.cast } : {}) };
  if (spellAbilities(view.table, behaviourOf, card, item.cast).some((a) => a.kind === 'static' && a.effect.kind === 'cant' && a.effect.action === 'be_countered' && (a.zone === 'stack' || a.effect.what?.quantifier === 'this') && (a.condition === undefined || evalCondition(a.condition, env) !== false))) return item.source.name;
  for (const s of cants(view, behaviourOf, ['be_countered'])) {
    const e = s.effect;
    if (!e.what || e.what.quantifier === 'this' || e.what.noun === 'ability') continue;
    if (e.who && !whoCoversSeat(e.who, item.controller, s.controller)) continue;
    if (spellFits(view, e.what, item.source.iid, item.controller, s, null, !!e.who) === true) return ruleSource(view, s);
  }
  return null;
}

/** The rule that stops something happening to this permanent ("can't be sacrificed", "can't be regenerated"), or null. */
export function permanentCant(view: EngineView, behaviourOf: BehaviourOf, iid: string, actions: CantAction[], /** Whose spell or ability would do it, when a rule is about only some players' (`by`). */ whose?: SeatId): ActiveStatic | null {
  const rules = cants(view, behaviourOf, actions).filter((s) => !(s.effect.action === 'be_sacrificed' && s.effect.by) || (whose !== undefined && whose !== s.controller));
  if (!rules.length) return null;
  const me = charsFor(view, behaviourOf)(iid);
  if (!me) return null;
  return rules.find((s) => s.effect.what && covers(s.effect.what, me, s) === true) ?? null;
}

/**
 * "Can't have -1/-1 counters put on it", "counters can't be put on artifacts, creatures, …": the rule that stops this
 * kind of counter going on this permanent, or null. Not on a card off the battlefield (`covers` is about permanents).
 *
 * 614.17d: for one that is entering, `as` is what it will be on the battlefield, and `entering` everything entering at
 * the same time: a rule of one of those doesn't exist yet (614.17a), except one a permanent has about itself.
 */
export function countersBarred(view: EngineView, behaviourOf: BehaviourOf, iid: string, counter: string, o: { as?: () => ObjInfo | null; entering?: string[] } = {}): ActiveStatic | null {
  const rules = cants(view, behaviourOf, ['have_counters_put']).filter((s) => !s.sourceIid || !o.entering?.includes(s.sourceIid) || (s.sourceIid === iid && s.effect.what?.quantifier === 'this'));
  if (!rules.length) return null;
  const me = o.as ? o.as() : charsFor(view, behaviourOf)(iid);
  if (!me) return null;
  return rules.find((s) => (!s.effect.counter || s.effect.counter === counter) && s.effect.what && covers(s.effect.what, me, s) === true) ?? null;
}

/** "Players can't get counters": the rule that stops this player getting this kind of counter, or null. */
export function playerCountersBarred(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, counter: string): ActiveStatic | null {
  return cants(view, behaviourOf, ['get_counters']).find((s) => (!s.effect.counter || s.effect.counter === counter) && whoCoversSeat(s.effect.who, seat, s.controller)) ?? null;
}

// ─── The untap step (502.3) ───────────────────────────────────────────────────

/**
 * What the untap step does when something doesn't untap: "doesn't untap during its controller's
 * untap step" (Meekstone, Mana Vault), and 122.1d: a permanent with a stun counter has one removed
 * instead of untapping. null when everything simply untaps (the usual `untap_all`).
 */
/** 701.43a: is this the untap step the permanent's exert note waits for: the exerting player's (the controller's when the note has no player). */
export function exertEndsFor(card: { controller: SeatId; chosen?: Record<string, string> }, seat: SeatId): boolean {
  if (card.chosen?.exerted === undefined) return false;
  return card.chosen.exertedBy !== undefined ? card.chosen.exertedBy === String(seat) : card.controller === seat;
}

export function untapStep(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId): { untap: string[]; stays: { iid: string; why: string }[] } | null {
  const { table } = view;
  const mine = table.players.flatMap((p) => p.zones.battlefield).filter((iid) => table.cards[iid]?.controller === seat && table.cards[iid].tapped);
  const rules = cants(view, behaviourOf, ['untap']).filter((s) => !!s.effect.what);
  const stunned = (iid: string) => (table.cards[iid].counters.stun ?? 0) > 0;
  // 701.43a: an exerted permanent doesn't untap during its controller's next untap step (the note comes off then).
  // "Your next untap step" is the exerting player's: under another controller it untaps as usual.
  const exerted = (iid: string) => exertEndsFor(table.cards[iid], seat);
  if (!rules.length && !mine.some(stunned) && !table.players.some((p) => [...p.zones.battlefield, ...(p.zones.phased ?? [])].some((iid) => !!table.cards[iid] && exerted(iid)))) return null;
  const chars = charsFor(view, behaviourOf);
  const untap: string[] = [];
  const stays: { iid: string; why: string }[] = [];
  for (const iid of mine) {
    const me = chars(iid);
    const rule = me ? rules.find((s) => covers(s.effect.what, me, s) === true) : undefined;
    if (rule) stays.push({ iid, why: ruleSource(view, rule) });
    else if (exerted(iid) && table.cards[iid].controller === seat) stays.push({ iid, why: 'it was exerted, 701.43a' });
    else untap.push(iid);
  }
  return { untap, stays };
}

/**
 * "Untap all permanents you control during each other player's untap step" (Seedborn Muse): the
 * permanents other players untap in `active`'s untap step, per controller.
 */
export function untapDuring(view: EngineView, behaviourOf: BehaviourOf, active: SeatId): TableEvent[] {
  const { table } = view;
  const chars = charsFor(view, behaviourOf);
  const bySeat = new Map<SeatId, Set<string>>();
  for (const s of liveStatics(view, behaviourOf)) {
    if (s.effect.kind !== 'untap_during' || !s.certain || s.controller === active) continue;
    for (const iid of table.players.flatMap((p) => p.zones.battlefield)) {
      const me = chars(iid);
      if (!me || !table.cards[iid].tapped || me.controller !== s.controller || covers(s.effect.what, me, s) !== true) continue;
      bySeat.set(s.controller, (bySeat.get(s.controller) ?? new Set()).add(iid));
    }
  }
  return [...bySeat].map(([seat, iids]): TableEvent => ({ type: 'tap', seat, iids: [...iids], tapped: false }));
}

// ─── Players: hexproof, shroud, what they can't be made to do ─────────────────

/**
 * Keywords a player has now ("you have hexproof", "you have shroud", "you gain protection from
 * everything until your next turn"), each with the card that gives it: static abilities
 * (`grant_player`) and effects on the player (`overlay.playerEffects[].keywords`).
 */
export function playerKeywordsFrom(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId): { keyword: string; source: string }[] {
  const out: { keyword: string; source: string }[] = [];
  for (const s of liveStatics(view, behaviourOf)) {
    if (s.effect.kind !== 'grant_player' || !s.certain || !whoCoversSeat(s.effect.who, seat, s.controller)) continue;
    for (const k of s.effect.keywords) out.push({ keyword: k.toLowerCase(), source: ruleSource(view, s) });
  }
  for (const e of view.overlay.playerEffects ?? []) {
    if (e.seat !== seat) continue;
    for (const k of e.keywords ?? []) out.push({ keyword: k.toLowerCase(), source: e.source ?? 'an effect' });
  }
  return out;
}

/**
 * Why `by`'s spells and abilities can't target this player, or null: shroud (702.18a: nobody's),
 * hexproof (702.11c: not an opponent's), or a "can't be the target" rule about the player.
 */
export function playerUntargetable(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, by: SeatId): string | null {
  for (const k of playerKeywordsFrom(view, behaviourOf, seat)) {
    if (k.keyword === 'shroud') return `${view.table.players[seat]?.name ?? 'That player'} has shroud (${k.source})`;
    if (k.keyword === 'hexproof' && by !== seat) return `${view.table.players[seat]?.name ?? 'That player'} has hexproof (${k.source})`;
  }
  for (const s of cants(view, behaviourOf, ['be_targeted'])) {
    if (s.effect.what || !whoCoversSeat(s.effect.who, seat, s.controller)) continue;
    if (/opponent/i.test(s.effect.detail ?? '') && by === seat) continue;
    return `${view.table.players[seat]?.name ?? 'That player'} can't be targeted (${ruleSource(view, s)})`;
  }
  return null;
}

/**
 * A "can't be the target of spells or abilities" rule about this permanent (beside its own shroud
 * and hexproof, which `shielded` reads from its keywords). With `who` (or "opponents" in its
 * words) only those players can't target it.
 */
export function permanentUntargetable(view: EngineView, behaviourOf: BehaviourOf, iid: string, by: SeatId): boolean {
  const rules = cants(view, behaviourOf, ['be_targeted']).filter((s) => !!s.effect.what);
  if (!rules.length) return false;
  const me = charsFor(view, behaviourOf)(iid);
  if (!me) return false;
  return rules.some((s) => {
    if (s.effect.who && !whoCoversSeat(s.effect.who, by, s.controller)) return false;
    if (!s.effect.who && /opponent/i.test(s.effect.detail ?? '') && by === me.controller) return false;
    return covers(s.effect.what, me, s) === true;
  });
}

// ─── Searching and drawing ────────────────────────────────────────────────────

/**
 * How `seat` searches a library now: not at all ("players can't search libraries"), or only its top
 * N cards (Aven Mindcensor's "an opponent searching a library searches the top four cards instead").
 */
export function searchRule(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId): { top: number; source: string } | null {
  const no = playerCant(view, behaviourOf, seat, ['search_libraries']);
  if (no) return { top: 0, source: ruleSource(view, no) };
  let best: { top: number; source: string } | null = null;
  for (const r of liveReplacements(view, behaviourOf)) {
    const e = r.effect;
    if (e.kind !== 'search_limit') continue;
    if (e.who === 'you' ? seat !== r.controller : e.who === 'opponent' ? seat === r.controller : false) continue;
    if (!best || e.top < best.top) best = { top: e.top, source: publicName(view.table, r.sourceIid) || 'an effect' };
  }
  return best;
}

/** "Can't draw more than one card each turn": the rule that caps `seat`'s draws, or null. */
export function drawCap(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId): ActiveStatic | null {
  return playerCant(view, behaviourOf, seat, ['draw_extra']);
}

// ─── Attacks the combat rules don't know about ────────────────────────────────

/**
 * Attack declarations a "can't" rule forbids that aren't about blocking or goading: "can't attack
 * its owner" and "can't attack a player it has already attacked this turn". One line per problem.
 */
export function attackProblems(view: EngineView, behaviourOf: BehaviourOf, attackers: { iid: string; defender: SeatId; planeswalker?: string }[]): string[] {
  const rules = cants(view, behaviourOf, ['attack_owner', 'attack_same_player_again']).filter((s) => !!s.effect.what);
  if (!rules.length) return [];
  const chars = charsFor(view, behaviourOf);
  const out: string[] = [];
  const mem = view.overlay.memory?.turn === view.table.turn ? view.overlay.memory : undefined;
  for (const a of attackers) {
    const me = chars(a.iid);
    if (!me) continue;
    for (const s of rules) {
      if (covers(s.effect.what, me, s) !== true) continue;
      const name = publicName(view.table, a.iid);
      const who = view.table.players[a.defender]?.name ?? 'that player';
      if (s.effect.action === 'attack_owner' && view.table.cards[a.iid]?.owner === a.defender) out.push(`${name} can't attack its owner (${ruleSource(view, s)})`);
      if (s.effect.action === 'attack_same_player_again' && !a.planeswalker
        && eventsOfObject(mem?.events ?? [], a.iid).some((ev) => ev.kind === 'attacks' && ev.obj.iid === a.iid && ev.defender === a.defender && !ev.planeswalker)) out.push(`${name} can't attack ${who} again this turn (${ruleSource(view, s)})`);
    }
  }
  return out;
}

// ─── Standing permissions ─────────────────────────────────────────────────────

/** "The legend rule doesn't apply to permanents you control": is this permanent outside 704.5j? */
export function legendRuleOff(view: EngineView, behaviourOf: BehaviourOf, iid: string): boolean {
  const statics = liveStatics(view, behaviourOf).filter((s) => s.effect.kind === 'legend_rule_off' && s.certain);
  if (!statics.length) return false;
  const me = charsFor(view, behaviourOf)(iid);
  return !!me && statics.some((s) => s.effect.kind === 'legend_rule_off' && covers(s.effect.what, me, s) === true);
}

export interface PlayFrom {
  /** "Once each turn", and this turn's was used: the engine refuses it (601.3). */
  used?: true;
  /** The card that gives the permission. */
  source: string;
  sourceIid: string;
  zone: 'graveyard' | 'exile' | 'library';
  effect: Extract<StaticEffect, { kind: 'play_from' }>;
}

/** Can this card be played from where it is right now (`playFrom`, its once-a-turn use not spent)? */
export const mayPlayFrom = (view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, as: 'land' | 'cast'): boolean => {
  const by = playFrom(view, behaviourOf, seat, iid, as);
  return !!by && !by.used;
};


/**
 * The permission that lets `seat` play this land / cast this card from where it is ("you may play
 * lands from your graveyard", "you may cast creature spells from the top of your library"), or
 * null. `as`: playing it as a land or casting it. A card in the library must be the top one.
 */
export function playFrom(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, as: 'land' | 'cast'): PlayFrom | null {
  const { table } = view;
  const p = table.players[seat];
  const card = table.cards[iid];
  if (!p || !card) return null;
  const zone: PlayFrom['zone'] | null = p.zones.graveyard.includes(iid) ? 'graveyard' : p.zones.exile.includes(iid) ? 'exile' : p.zones.library[0] === iid ? 'library' : null;
  if (!zone) return null;
  // (712.9: a card with a land on either face is played as the face that is one.)
  const landFace = as === 'land' ? landForms(table.defs[card.defId]).find((k) => k.face !== card.faceIndex)?.face : undefined;
  const front = castInfo(view, behaviourOf, iid);
  const o = landFace !== undefined && front && !/\bland\b/i.test(front.typeLine.split(' — ')[0]) ? castInfo(view, behaviourOf, iid, landFace) : front;
  if (!o) return null;
  const isLand = /\bland\b/i.test(o.typeLine.split(' — ')[0]);
  if (as === 'land' ? !isLand : isLand) return null;
  const memory = view.overlay.memory;
  let used: PlayFrom | null = null;
  for (const s of liveStatics(view, behaviourOf)) {
    const e = s.effect;
    if (e.kind !== 'play_from' || !s.certain || !whoCoversSeat(e.who, seat, s.controller)) continue;
    if ((e.zone === 'library_top' ? 'library' : e.zone) !== zone) continue;
    // "Cast" permissions never cover a land; "play" covers both (305.1, 601.1).
    if (as === 'land' && e.mode !== 'play') continue;
    if (e.ownTurnOnly && table.activeSeat !== seat) continue;
    if (!playFromFits(e.what, o, s)) continue;
    const found: PlayFrom = { source: ruleSource(view, s), sourceIid: s.sourceIid, zone, effect: e };
    // (Another permission may still be there.)
    if (e.oncePerTurn && memory?.turn === table.turn && memory.fired[onceKey('playfrom', view.overlay, s.sourceIid)]) { used ??= { ...found, used: true }; continue; }
    return found;
  }
  return used;
}

/**
 * Casting this card from a graveyard or exile: does its own "you may cast this card from …" cover it now,
 * and which other cards' permissions do too (the counter of "if you do" belongs to its own only).
 */
export function ownPlayFrom(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string): { own: boolean; others: string[] } {
  const p = view.table.players[seat];
  const zone = p?.zones.graveyard.includes(iid) ? 'graveyard' : p?.zones.exile.includes(iid) ? 'exile' : null;
  const o = zone ? castInfo(view, behaviourOf, iid) : null;
  const out = { own: false, others: [] as string[] };
  if (!zone || !o) return out;
  for (const s of liveStatics(view, behaviourOf)) {
    const e = s.effect;
    if (e.kind !== 'play_from' || !s.certain || e.zone !== zone || e.using || !whoCoversSeat(e.who, seat, s.controller)) continue;
    if (e.ownTurnOnly && view.table.activeSeat !== seat) continue;
    if (!playFromFits(e.what, o, s)) continue;
    if (s.sourceIid === iid && e.what.quantifier === 'this') out.own = true;
    else out.others.push(ruleSource(view, s));
  }
  return out;
}

/**
 * The permissions to play a card from elsewhere that hold right now: one with a condition ("during any turn you attacked
 * with a token") only while it does (601.3). A condition the engine can't tell is left to the player.
 */
export function mayPlayNow(view: EngineView, behaviourOf: BehaviourOf): MayPlay[] {
  const all = view.overlay.mayPlay ?? [];
  if (!all.some((m) => m.when !== undefined)) return all;
  const memory = view.overlay.memory?.turn === view.table.turn ? view.overlay.memory : { turn: view.table.turn, events: [], fired: {}, seen: {} };
  const infoOf = charsFor(view, behaviourOf);
  return all.filter((m) => m.when === undefined || evalCondition(m.when, { table: view.table, overlay: view.overlay, controller: m.seat, sourceIid: null, memory, infoOf }) !== false);
}

/**
 * "You may play cards exiled with this" (a permanent's static ability, 607.2a): the permission it gives
 * `seat` for this card now, in the shape of an effect's "you may play that card" (the card may sit in
 * another player's exile). null when no such ability covers it.
 */
export function exiledWithGrant(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string): { iids: string[]; seat: SeatId; mode: 'play' | 'cast'; until: 'permanent'; lifeForCost?: boolean } | null {
  const { table, overlay } = view;
  const card = table.cards[iid];
  const link = card?.chosen?.exiledWith ?? overlay.exiledWith?.[iid];
  if (!card || !link || !table.players.some((p) => p.zones.exile.includes(iid))) return null;
  const o = castInfo(view, behaviourOf, iid);
  if (!o) return null;
  for (const s of liveStatics(view, behaviourOf)) {
    const e = s.effect;
    if (e.kind !== 'play_from' || e.zone !== 'exile' || e.what.exiledWith !== 'this' || s.sourceIid !== link || !s.certain || !whoCoversSeat(e.who, seat, s.controller)) continue;
    if (e.ownTurnOnly && table.activeSeat !== seat) continue;
    if (!playFromFits({ ...e.what, exiledWith: undefined }, o, s)) continue;
    return { iids: [iid], seat, mode: e.mode, until: 'permanent', ...(e.lifeForCost ? { lifeForCost: true } : {}) };
  }
  return null;
}

/** A card to be cast from somewhere, with the keyword abilities printed on it ("spells with flying", 113.6); unknown with no record of it. */
export function castInfo(view: EngineView, behaviourOf: BehaviourOf, iid: string, /** The back face, of a modal double-faced card (712.9). */ face?: number): ObjInfo | null {
  if (face !== undefined && view.table.cards[iid] && face !== view.table.cards[iid].faceIndex) return castInfo({ ...view, table: { ...view.table, cards: { ...view.table.cards, [iid]: { ...view.table.cards[iid], faceIndex: face } } } }, behaviourOf, iid);
  const c = view.table.cards[iid];
  const o = objInfo(view.table, iid, c && !c.faceDown && behaviourOf(defIdOf(c)) ? { keywords: printedKeywords(view.table, behaviourOf, iid) } : {});
  // ("Creature spells with power 2 or less": 604.3, 208.)
  return o && { ...o, ...cardPT(view, behaviourOf, c.controller, iid, c.faceIndex) };
}

function playFromFits(what: ObjectSpec, o: ObjInfo, s: ActiveStatic): boolean {
  if (what.quantifier === 'this') return o.iid === s.sourceIid;
  const spec: ObjectSpec = { ...what, quantifier: 'a', noun: undefined, zone: undefined, controller: undefined, owner: undefined, count: undefined };
  for (const k of Object.keys(spec) as (keyof ObjectSpec)[]) if (spec[k] === undefined) delete spec[k];
  return fitsObject(spec, o, { controller: s.controller, sourceIid: s.sourceIid }) === true;
}

/**
 * "You may cast spells from your hand without paying their mana costs", "you may cast Dragon spells
 * without paying …": the card that lets `seat` cast this one for free now, or null. (118.9: an
 * alternative cost, chosen as it's cast. One that is once each turn and was used isn't there any more: `key`, written as it
 * is used, live.ts.)
 */
export function freeCast(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string): { source: string; oncePerTurn: boolean; key: string } | null {
  const zone = zoneOfCard(view, iid);
  const memory = view.overlay.memory;
  let once: { source: string; oncePerTurn: boolean; key: string } | null = null;
  for (const s of liveStatics(view, behaviourOf)) {
    const e = s.effect;
    if (e.kind !== 'free_cast' || !s.certain || !whoCoversSeat(e.who, seat, s.controller)) continue;
    if (e.what.zone && e.what.zone !== zone) continue;
    if (spellFits(view, e.what, iid, seat, s, zone, true) !== true) continue;
    const found = { source: ruleSource(view, s), oncePerTurn: !!e.oncePerTurn, key: `freecast:${s.sourceIid}` };
    // (One without the limit first: the other stays for another spell.)
    if (!e.oncePerTurn) return found;
    if (!(memory?.turn === view.table.turn && memory.fired[found.key])) once ??= found;
  }
  return once;
}

/** 118.9: "you may pay … rather than pay the mana cost for spells you cast": the alternative costs permanents give this spell of `seat`'s. */
export function grantedAltCosts(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string): { costs: Extract<StaticEffect, { kind: 'alt_cost' }>['costs']; source: string }[] {
  const zone = zoneOfCard(view, iid);
  const out: { costs: Extract<StaticEffect, { kind: 'alt_cost' }>['costs']; source: string }[] = [];
  for (const s of liveStatics(view, behaviourOf)) {
    const e = s.effect;
    if (e.kind !== 'alt_cost' || !e.what || e.what.quantifier === 'this' || e.condition !== undefined || !s.certain || s.controller !== seat || s.sourceIid === iid) continue;
    if (e.what.zone && e.what.zone !== zone) continue;
    if (spellFits(view, { ...e.what, zone: undefined }, iid, seat, s, zone, true) !== true) continue;
    out.push({ costs: e.costs, source: ruleSource(view, s) });
  }
  return out;
}

/**
 * 118.9: "The next creature spell you cast this turn can be cast without paying its mana cost": the
 * one-shot permissions (by `seq`) this spell is "the next" one for. Casting it uses them up, free or paid.
 */
export function nextFreeCasts(view: EngineView, seat: SeatId, iid: string, /** What is cast of the card, when it isn't the card as printed. */ part?: SpellPart): number[] {
  const zone = zoneOfCard(view, iid);
  return (view.overlay.playerEffects ?? []).filter((pe) => !!pe.next && pe.seat === seat && pe.rule?.kind === 'free_cast'
    && spellFits(view, pe.rule.what, iid, seat, { sourceIid: '', controller: seat } as ActiveStatic, zone, true, part) === true).map((pe) => pe.seq);
}

/** "You may look at the top card of your library any time": the card that lets `seat` do so, or null. */
export function looksAtTop(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId): string | null {
  if (!anyStatic(view, behaviourOf, 'look_at_top')) return null;
  const s = liveStatics(view, behaviourOf).find((x) => x.effect.kind === 'look_at_top' && x.certain && whoCoversSeat(x.effect.who, seat, x.controller));
  return s ? ruleSource(view, s) : null;
}

/**
 * Hands shown for as long as a static ability applies ("your opponents play with their hands revealed": every
 * player sees them, 701.20a; "you may look at each opponent's hand any time": its controller only). Per hand:
 * the seats besides its owner that see it now. game/view.ts sends those seats the hand's cards, nobody else.
 */
export function handsShown(view: EngineView, behaviourOf: BehaviourOf, seats: SeatId[]): { seat: SeatId; to: SeatId[] }[] {
  if (!anyStatic(view, behaviourOf, 'hand_revealed')) return [];
  const out = new Map<SeatId, Set<SeatId>>();
  for (const x of liveStatics(view, behaviourOf)) {
    if (x.effect.kind !== 'hand_revealed' || !x.certain) continue;
    const e = x.effect;
    for (const seat of seats) {
      if (!whoCoversSeat(e.who, seat, x.controller)) continue;
      const to = e.lookers === 'you' ? [x.controller] : seats;
      const set = out.get(seat) ?? new Set<SeatId>();
      for (const s of to) if (s !== seat) set.add(s);
      if (set.size) out.set(seat, set);
    }
  }
  return [...out].sort(([a], [b]) => a - b).map(([seat, to]) => ({ seat, to: [...to].sort((a, b) => a - b) }));
}

// ─── For the resolver ─────────────────────────────────────────────────────────

/**
 * The questions rules/stack/resolve.ts asks while a spell or ability resolves or picks targets. Built
 * from the table as it is (rules/engine/live.ts passes it in), so the resolver stays free of statics.
 */
export interface TableRules {
  /** Why the spell with this stack id can't be countered, or null. */
  uncounterable(stackId: string): string | null;
  /** Why this permanent can't be sacrificed, or null. */
  /** `by`: who controls the spell or ability telling its controller to ("spells and abilities your opponents control can't cause you to sacrifice"); without it, a cost. */
  cantSacrifice(iid: string, by?: SeatId): string | null;
  /** Why this creature couldn't block all of these attackers together (509.1b), or null. */
  cantBlockAll?(blocker: string, attackers: string[]): string | null;
  /** How this seat searches a library: only the top N cards (0: not at all), or null for the whole library. */
  search(seat: SeatId): { top: number; source: string } | null;
  /** What says this permanent can't be turned face up, or null. */
  cantTurnFaceUp?(iid: string): string | null;
  /** Why this seat can't win the game, or null. */
  cantWin(seat: SeatId): string | null;
  /** Why this player can't pay that much life (119.4, 119.8), or null. */
  cantPayLife?(seat: SeatId, n: number): string | null;
  /** What stops this player's life total from going up (delta > 0) or down (119.7–8), or null. */
  cantChangeLife?(seat: SeatId, delta: number): string | null;
  /** What this much damage takes off a player's life total ("damage that would reduce your life total to less than 1 reduces it to 1 instead"). */
  lifeOffDamage?(seat: SeatId, life: () => number, damage: number): number;
  /** A target `by` can't choose: a player with hexproof or shroud, a permanent under a "can't be the target" rule. */
  untargetable(t: { seat: SeatId } | { iid: string } | { stackId: string }, by: SeatId): boolean;
  /** Why a spell or ability with these qualities can't target this player (protection, "hexproof from": 702.16b), or null. Asked again as it resolves (608.2b). */
  playerShield?(seat: SeatId, by: SeatId, src: QualitySource | null): string | null;
  /** What stops this kind of counter from being put on this permanent (122.5: then it can't be moved there either), or null. */
  countersBarred?(iid: string, counter: string): string | null;
  /** What stops this player from getting this kind of counter (614.17), or null. */
  playerCountersBarred?(seat: SeatId, counter: string): string | null;
  /** "As you cascade, you may put a land card from among the exiled cards onto the battlefield": one entry per permanent of this seat that says so. */
  cascadePuts?(seat: SeatId): { put: ObjectSpec; tapped: boolean; source: string }[];
  /** Why this seat can't play a land now (305.2b no land play left, 305.3 not their turn, "you can't play lands"), or null. */
  cantPlayLand?(seat: SeatId): string | null;
  /**
   * "If you would proliferate, proliferate twice instead" (614.1a): the first replacement that applies to this seat doing
   * this keyword action, not counting the permanents in `except` (614.5: one already applied to this event), or null.
   */
  actionInstead?(seat: SeatId, name: string, except: string[]): { effects: import('../behaviour/types').Effect[]; sourceIid: string; source: string } | null;
}

/** The least life damage can leave `seat` with, from what is in play (the highest of several), or null. */
export function damageLifeFloor(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId): number | null {
  const floors = liveStatics(view, behaviourOf).flatMap((s) => (s.effect.kind === 'damage_life_floor' && s.certain && whoCoversSeat(s.effect.who, seat, s.controller) ? [s.effect.floor] : []));
  return floors.length ? Math.max(...floors) : null;
}
/** What damage takes off a life total under such a floor (all of it is dealt all the same): never past the floor, and nothing once the total is at or under it. */
export const lifeOffWithFloor = (life: number, damage: number, floor: number | null | undefined): number => (floor === null || floor === undefined || life - damage >= floor ? damage : Math.max(0, life - floor));

/** What says this face-down permanent can't be turned face up (by its controller, 116.2b, or by an effect), or null. */
export function cantTurnFaceUp(view: EngineView, behaviourOf: BehaviourOf, iid: string): string | null {
  const s = permanentCant(view, behaviourOf, iid, ['be_turned_face_up']);
  return s ? ruleSource(view, s) : null;
}

export function tableRules(view: EngineView, behaviourOf: BehaviourOf, stackItems: StackItem[] = []): TableRules {
  return {
    uncounterable: (id) => { const it = stackItems.find((x) => x.id === id); return it ? uncounterable(view, behaviourOf, it) : null; },
    cantSacrifice: (iid, by) => { const s = permanentCant(view, behaviourOf, iid, ['be_sacrificed'], by); return s ? ruleSource(view, s) : null; },
    cantBlockAll: (blocker, attackers) => blockAllRestriction(view, behaviourOf, blocker, attackers),
    search: (seat) => searchRule(view, behaviourOf, seat),
    cantTurnFaceUp: (iid) => cantTurnFaceUp(view, behaviourOf, iid),
    cantWin: (seat) => { const s = playerCant(view, behaviourOf, seat, ['win']); return s ? ruleSource(view, s) : null; },
    cantPayLife: (seat, n) => cantPayLife(view, behaviourOf, seat, n),
    cantChangeLife: (seat, delta) => { const s = delta ? playerCant(view, behaviourOf, seat, ['life_change', delta > 0 ? 'gain_life' : 'lose_life']) : null; return s ? ruleSource(view, s) : null; },
    lifeOffDamage: (seat, life, damage) => { const floor = damageLifeFloor(view, behaviourOf, seat); return floor === null ? damage : lifeOffWithFloor(life(), damage, floor); },
    playerShield: (seat, by, src) => (view.table.players[seat] ? playerProtected(view, behaviourOf, seat, by, src) : null),
    countersBarred: (iid, counter) => { const s = countersBarred(view, behaviourOf, iid, counter); return s ? ruleSource(view, s) : null; },
    playerCountersBarred: (seat, counter) => { const s = playerCountersBarred(view, behaviourOf, seat, counter); return s ? ruleSource(view, s) : null; },
    untargetable: (t, by) => ('seat' in t ? playerUntargetable(view, behaviourOf, t.seat, by) !== null : 'iid' in t ? permanentUntargetable(view, behaviourOf, t.iid, by) : false),
    actionInstead: (seat, name, except) => {
      for (const r of liveReplacements(view, behaviourOf)) {
        const x = r.effect;
        if (x.kind !== 'instead' || !('on' in x.event) || x.event.on !== 'keyword_action' || except.includes(r.sourceIid)) continue;
        if (x.event.name.toLowerCase() !== name.toLowerCase() || x.event.what) continue;
        const who = x.event.who;
        if (who === 'you' ? seat !== r.controller : who === 'opponent' ? seat === r.controller : false) continue;
        return { effects: x.effects, sourceIid: r.sourceIid, source: publicName(view.table, r.sourceIid) };
      }
      return null;
    },
    cascadePuts: (seat) => liveStatics(view, behaviourOf).flatMap((s) => (s.effect.kind === 'as_you_cascade' && s.certain && s.controller === seat ? [{ put: s.effect.put, tapped: !!s.effect.tapped, source: ruleSource(view, s) }] : [])),
  };
}
