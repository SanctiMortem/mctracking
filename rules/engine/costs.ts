/**
 * A spell's total cost as cast (601.2f): its mana cost, plus additional costs the engine knows
 * (commander tax, 903.8), minus reductions it understands (cost_change statics: "instant and
 * sorcery spells you cast cost {1} less", affinity-style "costs {1} less for each artifact you
 * control" on the card itself). The arithmetic comes back in words for the pay sheet:
 * "{3}", "− 1 (Goblin Electromancer)", "= {2}". What the engine can't count stays out (the player
 * can still pay less: a shortfall is noted, never blocked).
 */
import { grantedSpellKeywords, keywordCost } from './keywordAbilities';
import { commanderTax } from '@/game/core';
import type { CardDef, CastInfo, SeatId } from '@/game/types';
import type { Cost } from '../behaviour/types';
import { describeCost, prototypeOf } from './altCosts';
import { evalAmount, evalCondition } from './conditions';
import { costTotal, parseCost, type CostParts } from './mana';
import { defIdOf, fitsObject, hasType, objInfo, type SpellTarget } from './objects';
import { costColors, halfManaValue, halvesOf, layoutOf, ownManaCost } from './halves';
import { cardPT, charsFor, printedKeywords, type CharsOf } from './characteristics';
import type { BehaviourOf, EngineView } from './run';
import { liveStatics } from './statics';

export interface TargetTax { iid: string; /** What makes it cost more, or the permanent itself. */ name: string; mana: string; other: string[] }

export interface SpellCost {
  parts: CostParts;
  total: number;
  /** "{2}{G}{G}", "+ 2 (commander tax)", "− 1 (Goblin Electromancer)", "= 5". Only the first line when nothing changes it. */
  lines: string[];
  /** As printed, or "{n}" when only the mana value is known. */
  printed: string;
  /** One-shot effects that changed it ("the next creature spell you cast this turn costs {3} less"): used up when the spell is cast. */
  usedEffects?: number[];
  /** 601.2f: costs besides mana that others add to it ("spells that target this cost an additional 3 life"), to pay with the additional costs. */
  otherCosts?: { cost: Cost; from: string }[];
  /** Before its targets are known: what it costs more if it targets the permanent named (the pay sheet offers each to be counted). */
  ifTargets?: TargetTax[];
  /** Changes of the card's own the engine couldn't judge ("costs {7} less if it targets …"), in words for the players. */
  unsure?: string[];
}

/** "-{1}", "+{2}", "-{W}{U}{B}{R}{G}": the sign and the mana, as written. */
const deltaOf = (d: string): { sign: 1 | -1; mana: string } | null => {
  const m = d.match(/^([+-])((?:\{[^}]+\})+)$/);
  return m && !/\{X\}/i.test(m[2]) ? { sign: m[1] === '-' ? -1 : 1, mana: m[2] } : null;
};

/** A cost added as the spell is cast (kicker, escalate, a spree mode), or taken off it (offering: the sacrificed permanent's mana cost). */
export interface ExtraCost { mana: string; label: string; reduce?: boolean; /** Chosen on a question asked while casting, after the mana sources were named (they paid for the total without it). */ asked?: boolean }

/**
 * 601.2b: the optional additional costs a player announces as they cast this card, for the pay sheet: kicker
 * (702.33a), multikicker (702.33c), offspring (702.175a), replicate (702.56a), squad (702.157a). `mana`: what
 * each payment adds to the total; `other`: the rest of it in words ("sacrifice a creature"), paid as the spell
 * is cast; `max`: 1 for a cost paid once at most.
 */
export interface OptionalCost { key: 'kicker' | 'multikicker' | 'offspring' | 'replicate' | 'squad'; label: string; mana: string; other: string[]; max: number }

export function optionalCosts(view: EngineView, behaviourOf: BehaviourOf, iid: string): OptionalCost[] {
  const card = view.table.cards[iid];
  const b = card ? behaviourOf(card.copyOf ?? card.defId) : null;
  const out: OptionalCost[] = [];
  for (const a of b?.faces[0]?.abilities ?? []) {
    if (a.kind !== 'keyword') continue;
    const k = a.name.toLowerCase() as OptionalCost['key'];
    if (!['kicker', 'multikicker', 'offspring', 'replicate', 'squad'].includes(k) || out.some((o) => o.key === k)) continue;
    const costs = keywordCost(a);
    if (!costs) continue;
    const mana = costs.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('');
    // (Offspring and replicate are charged by the engine only when they are plain mana.)
    if ((k === 'offspring' || k === 'replicate') && costs.some((c) => c.kind !== 'mana')) continue;
    const other = costs.filter((c) => c.kind !== 'mana').map(describeCost);
    const name = k === 'multikicker' ? 'Multikicker' : `${k[0].toUpperCase()}${k.slice(1)}`;
    out.push({ key: k, label: `${name} ${[mana, ...other].filter(Boolean).join(', ')}`.trim(), mana, other, max: k === 'kicker' || k === 'offspring' ? 1 : 20 });
  }
  return out;
}

/** The extra mana of the optional costs chosen (count per key), for `spellCost`. */
export function optionalExtras(opts: OptionalCost[], counts: Partial<Record<OptionalCost['key'], number>>): ExtraCost[] {
  return opts.flatMap((o) => { const n = Math.min(o.max, counts[o.key] ?? 0); return n && o.mana ? [{ mana: o.mana.repeat(n), label: n > 1 ? `${o.key} ×${n}` : o.key }] : []; });
}

/** What the cast says about them (the engine then doesn't ask again): kicked, offspring, replicated, squad. */
export function optionalInfo(opts: OptionalCost[], counts: Partial<Record<OptionalCost['key'], number>>): Partial<CastInfo> {
  const out: Partial<CastInfo> = {};
  for (const o of opts) {
    const n = Math.min(o.max, counts[o.key] ?? 0);
    if (o.key === 'kicker' || o.key === 'multikicker') out.kicked = n;
    if (o.key === 'offspring') out.offspring = n > 0;
    if (o.key === 'replicate') out.replicated = n;
    if (o.key === 'squad') out.squad = n;
  }
  return out;
}

/**
 * 601.2b before 601.2f: a modal spell whose total depends on the modes chosen: escalate (702.120a, each mode beyond the
 * first), spree and tiered (702.172a, 702.183a: each chosen mode's own cost), entwine (702.42a: all modes for its cost).
 * The pay sheet asks the modes first, so its total includes them; null for any other card (its modes are asked after).
 */
export interface ModalCosts { modes: number; min: number; max: number; costs: (string | null)[]; escalate?: string; entwine?: string }

export function modalCostsOf(behaviourOf: BehaviourOf, defId: string, face = 0): ModalCosts | null {
  const abilities = behaviourOf(defId)?.faces[face]?.abilities ?? [];
  const spell = abilities.find((a) => a.kind === 'spell');
  const modal = spell?.kind === 'spell' ? spell.effects.find((e) => e.kind === 'choose_modes') : undefined;
  if (modal?.kind !== 'choose_modes' || modal.allIf) return null;
  const mana = (k: string) => { const a = abilities.find((x) => x.kind === 'keyword' && x.name.toLowerCase() === k); const p = a?.kind === 'keyword' ? (a.param ?? '').trim() : ''; return /^(\{[^}]+\})+$/.test(p) ? p : undefined; };
  const costs = modal.modes.map((_, k) => { const c = modal.modeCosts?.[k]; return c && /^(\{[^}]+\})+$/.test(c.trim()) ? c.trim() : null; });
  const escalate = mana('escalate');
  const entwine = mana('entwine');
  if (!escalate && !entwine && !costs.some(Boolean)) return null;
  return { modes: modal.modes.length, min: modal.min, max: modal.max, costs, ...(escalate ? { escalate } : {}), ...(entwine ? { entwine } : {}) };
}

/** What the chosen modes add to the total, as the engine charges it (rules/engine/live.ts cast). */
export function modeExtras(m: ModalCosts, picked: number[]): ExtraCost[] {
  const out: ExtraCost[] = [];
  if (m.escalate && picked.length > 1) out.push({ mana: m.escalate.repeat(picked.length - 1), label: `escalate, ${picked.length} modes` });
  if (m.entwine && picked.length === m.modes && picked.length > m.max) out.push({ mana: m.entwine, label: 'entwine' });
  for (const k of picked) { const c = m.costs[k]; if (c && c !== '{0}') out.push({ mana: c, label: `mode ${k + 1}` }); }
  return out;
}

/** "for artifacts", "for Vulcans" (affinity, 702.41a): the permanents counted. */
function affinityCount(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, param: string): number | null {
  const word = param.trim().replace(/^for /i, '').replace(/\.$/, '');
  if (!/^[A-Za-z' -]+$/.test(word)) return null;
  const one = word.replace(/ies$/i, 'y').replace(/(ch|sh|x|s)es$/i, '$1').replace(/ves$/i, 'f').replace(/s$/i, '');
  const chars = charsFor(view, behaviourOf);
  let n = 0;
  for (const iid of view.table.players.flatMap((p) => p.zones.battlefield)) {
    const c = chars(iid);
    if (c && c.controller === seat && (hasType(c.typeLine, one) || hasType(c.typeLine, word) || (c.allCreatureTypes && /\bcreature\b/i.test(c.typeLine)))) n++;
  }
  return n;
}

/** The part of a card a spell is, when it isn't the card as printed: `face` is the part of its record with its own abilities. */
export interface SpellPart { name: string; typeLine: string; manaValue: number; manaCost?: string | null; colors?: string[]; face?: number }

/**
 * What is cast when only a part of the card is: the back face of a modal double-faced card (712.6e, 712.11b), one half
 * of a split card, adventurer card or Room (709.3b), or a disturbed card's back face (702.146a; its mana value stays
 * the front's). Undefined: the card as printed (a fused spell has both halves).
 */
export function spellPart(def: CardDef | undefined, how: { back?: boolean; half?: 0 | 1 | 'fuse'; alt?: string }): SpellPart | undefined {
  if (!def) return undefined;
  if (how.back || how.alt === 'disturb') {
    const f = def.faces?.[1];
    if (!f) return undefined;
    return { name: f.name, typeLine: f.typeLine ?? '', manaCost: how.back ? f.manaCost : def.manaCost, manaValue: how.back ? halfManaValue(f.manaCost ?? null) : def.manaValue ?? 0, colors: f.colors ?? (f.manaCost ? costColors(f.manaCost) : def.colors ?? []), face: 1 };
  }
  if (how.half !== 0 && how.half !== 1) return undefined;
  const h = halvesOf(def)?.[how.half];
  return h ? { name: h.name, typeLine: h.typeLine, manaCost: h.manaCost, manaValue: halfManaValue(h.manaCost), colors: costColors(h.manaCost), face: layoutOf(def) === 'room' ? 0 : how.half } : undefined;
}

/**
 * 601.2b: an additional cost that is one of several ("discard a card or pay {5}"), chosen before the total is worked
 * out: a mana option is part of the total cost (601.2f). `mana`: what that option adds; `other`: the rest, paid with the other costs.
 */
export interface CostChoice { options: { words: string; mana: string; other: Cost[] }[] }

export function costChoices(costs: Cost[] | undefined): CostChoice[] {
  return (costs ?? []).flatMap((c) => (c.kind !== 'one_of' ? [] : [{ options: c.options.map((o) => ({
    words: o.map((x) => (x.kind === 'mana' ? `pay ${x.mana}` : x.kind === 'unparsed' ? x.text : describeCost(x))).join(', '),
    mana: o.flatMap((x) => (x.kind === 'mana' ? [x.mana] : [])).join(''),
    other: o.filter((x) => x.kind !== 'mana'),
  })) }]));
}

/** The choice the pay sheet asks first: the spell's "one of" additional cost whose options change the mana total, or null. */
export function costChoiceOf(behaviourOf: BehaviourOf, defId: string, face = 0): CostChoice | null {
  const spell = behaviourOf(defId)?.faces[face]?.abilities.find((a) => a.kind === 'spell');
  const all = spell?.kind === 'spell' ? costChoices(spell.additionalCosts) : [];
  return all.length === 1 && all[0].options.length > 1 && all[0].options.some((o) => o.mana) ? all[0] : null;
}

/** 118.7c: take a mana cost off the parts: each colour from that colour, the excess (and generic) from the generic part. */
export function reduceBy(parts: CostParts, mana: string): number {
  const off = parseCost(mana);
  let generic = off.generic + off.hybrid.length;
  for (const [k, n] of Object.entries(off.colored) as ['W', number][]) {
    const have = parts.colored[k] ?? 0;
    const take = Math.min(have, n);
    if (take) parts.colored[k] = have - take;
    if (!parts.colored[k]) delete parts.colored[k];
    generic += n - take;
  }
  // ({S} is no generic mana: nothing takes it off, 107.4h.)
  const g = Math.min(parts.generic - (parts.snow ?? 0), generic);
  parts.generic -= g;
  return costTotal(off) - (generic - g);
}

export function spellCost(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, x = 0, alt?: { mana: string; label: string; /** Which alternative cost (blitz, dash, …): for changes that apply only to it. */ alt?: string } | null, extras: ExtraCost[] = [], as: { /** Cast face down (702.37c): a 2/2 creature spell with no name, colour or abilities, for {3}. */ faceDown?: boolean; /** Only a part of the card is cast (a back face, a half, a prepare spell): what it is, for the cost changes that look at it. */ spell?: SpellPart; /** Its targets, chosen before the total is worked out (601.2c before 601.2f). Absent: not known. */ targets?: SpellTarget[] } = {}): SpellCost | null {
  const { table } = view;
  // (What it counts is judged as it is now: a land that is a creature now is a creature on the battlefield.)
  const chars = charsFor(view, behaviourOf);
  // 601.2a: the card is on the stack while its cost is worked out: not one of the cards in the zone it is cast from.
  const overlay = view.overlay.spells?.includes(iid) ? view.overlay : { ...view.overlay, spells: [...(view.overlay.spells ?? []), iid] };
  const card = table.cards[iid];
  const def = card ? table.defs[card.defId] : undefined;
  if (!card || !def) return null;
  // 118.9: an alternative cost replaces the mana cost (commander tax and changes still apply, 118.9d, 903.8).
  // A card with two halves and no half named is cast as its first (an adventurer card's permanent half).
  const printed = as.faceDown ? '{3}' : alt ? alt.mana : ownManaCost(def) ?? (def.manaValue ? `{${def.manaValue}}` : '{0}');
  const parts = parseCost(printed, x);
  const lines = [printed];
  // 903.8: commander tax.
  if (table.players[seat]?.zones.command.includes(iid)) {
    const tax = commanderTax(table, seat, card.defId);
    if (tax) { parts.generic += tax; lines.push(`+ ${tax} (commander tax)`); }
  }
  // 601.2f: additional costs chosen as it's cast (kicker 702.33, escalate 702.120, spree 702.172).
  for (const e of extras.filter((x) => !x.reduce)) {
    const more = parseCost(e.mana, x);
    parts.generic += more.generic;
    for (const [k, n] of Object.entries(more.colored) as ['W', number][]) parts.colored[k] = (parts.colored[k] ?? 0) + n;
    parts.hybrid.push(...more.hybrid);
    lines.push(`+ ${e.mana} (${e.label})`);
  }
  // "A spell cast this way costs {2} more": the permission it is cast with says so (a card waiting in exile).
  if (!table.players[seat]?.zones.hand.includes(iid) && !table.players[seat]?.zones.command.includes(iid)) {
    const grant = (overlay.mayPlay ?? []).find((m) => m.seat === seat && m.iids.includes(iid) && m.extra);
    if (grant?.extra) {
      const more = parseCost(grant.extra);
      parts.generic += more.generic;
      for (const [k, n] of Object.entries(more.colored) as ['W', number][]) parts.colored[k] = (parts.colored[k] ?? 0) + n;
      parts.hybrid.push(...more.hybrid);
      lines.push(`+ ${grant.extra} (cast this way)`);
    }
  }
  // Reductions and increases the catalog understands.
  // 601.2f, 113.6: a spell has the keyword abilities printed on the card being cast ("creature spells with flying
  // cost {1} less"); with no record of the card they stay unknown, and a change that needs them is said below.
  const real = objInfo(table, iid, !card.faceDown && behaviourOf(defIdOf(card)) ? { keywords: printedKeywords(table, behaviourOf, iid, as.spell?.face) } : {});
  const seen = real && as.spell ? { ...real, ...(as.spell.face === undefined ? { keywords: undefined } : {}), name: as.spell.name, typeLine: as.spell.typeLine, manaValue: as.spell.manaValue, manaCost: as.spell.manaCost ?? '', hasXInCost: /\{X\}/.test(as.spell.manaCost ?? ''), ...(as.spell.colors ? { colors: as.spell.colors } : {}), power: undefined, toughness: undefined, ...(as.spell.face !== undefined && /\bCreature\b/.test(as.spell.typeLine) ? cardPT({ table, overlay }, behaviourOf, seat, iid, as.spell.face) : {}), tapped: undefined, counters: {} } : real && as.faceDown ? { ...real, name: '', typeLine: 'Creature', faceDown: true, keywords: [], manaValue: 0, colors: [], power: 2, toughness: 2, hasXInCost: false, manaCost: '' }
    // 702.103b: cast bestowed, it is an Aura spell, not a creature spell.
    : real && alt?.alt === 'bestow' ? { ...real, typeLine: `${real.typeLine.split(' — ')[0].replace(/\s*\bCreature\b/i, '').trim()} — Aura` }
    // 604.3, 718.3b: its power and toughness as a spell: printed, worked out by its own ability, or the prototype's.
    : real && !card.faceDown ? { ...real, ...cardPT({ table, overlay }, behaviourOf, seat, iid), ...(alt?.alt === 'prototype' ? (({ power, toughness }) => ({ power, toughness }))(prototypeOf(behaviourOf, defIdOf(card)) ?? { power: undefined, toughness: undefined }) : {}) } : real;
  // 601.2f: "spells cast from graveyards or from exile cost {2} more": it is being cast from the zone the card is in now.
  const fromZone = table.players.flatMap((p) => Object.entries(p.zones).filter(([, ids]) => (ids as string[]).includes(iid)).map(([z]) => z))[0];
  // 202.3e: on the stack {X} in its MANA cost is the number chosen (an alternative cost doesn't change its mana value).
  const xs = x ? ((seen?.manaCost ?? '').split(' // ')[0].match(/\{X\}/g)?.length ?? 0) : 0;
  const spellNow = seen && xs && typeof seen.manaValue === 'number' ? { ...seen, manaValue: seen.manaValue + x * xs } : seen;
  const zoned = spellNow && fromZone && !spellNow.castFrom ? { ...spellNow, castFrom: fromZone } : spellNow;
  const me = zoned && as.targets ? { ...zoned, targets: as.targets } : zoned;
  const otherCosts: NonNullable<SpellCost['otherCosts']> = [];
  const ifTargets: TargetTax[] = [];
  const changes: { sign: 1 | -1; mana: string; times: number; from: string; coloredOnly?: boolean }[] = [];
  const unsure: string[] = [];
  let minimum = 0;
  let minimumFrom = '';
  const consider = (e: { what: unknown; delta: string; per?: unknown; condition?: unknown; who?: string; coloredOnly?: boolean; minimum?: number; onlyAlt?: string; extraCosts?: Cost[] }, sourceIid: string, controller: SeatId, self: boolean) => {
    if (e.who === 'opponent' ? controller === seat : e.who !== 'any' && controller !== seat) return;
    // "Blitz costs you pay cost {1} less": only a spell cast for that alternative cost (601.2f, 118.9).
    if (e.onlyAlt && e.onlyAlt !== alt?.alt) return;
    const d = deltaOf(e.delta);
    const more = self ? [] : e.extraCosts ?? [];
    if ((d === null && !e.minimum && !more.length) || !me) return;
    const fits = self ? true : fitsObject({ ...(e.what as object), quantifier: 'a', zone: undefined, noun: undefined } as never, me, { controller, sourceIid });
    // Its targets aren't chosen yet (the pay sheet): what it would cost more, for the player to count in.
    if (fits === null && !as.targets && (e.what as { targets?: unknown }).targets && (!d || d.sign > 0)) {
      if (fitsObject({ ...(e.what as object), targets: undefined, quantifier: 'a', zone: undefined, noun: undefined } as never, me, { controller, sourceIid }) !== false) ifTargets.push({ iid: sourceIid, name: table.defs[table.cards[sourceIid]?.defId]?.name ?? 'An effect', mana: d?.mana ?? '', other: more.map(describeCost) });
      return;
    }
    // 601.2f: a change the engine can't tell applies to this spell isn't dropped without a word.
    if (fits === null && d && sourceIid) unsure.push(`${table.defs[table.cards[sourceIid]?.defId]?.name ?? 'An effect'}: the engine can't tell whether ${def.name} is a spell it makes cost ${d.mana} ${d.sign < 0 ? 'less' : 'more'} — if it is, pay ${d.mana} ${d.sign < 0 ? 'less' : 'more'} by hand (601.2f)`);
    if (fits !== true) return;
    // "… if it targets a spell or ability that targets …" (the spell's own words): judged by its targets once they are chosen.
    const own = e.condition as { kind?: string; what?: { quantifier?: string; targets?: unknown } } | undefined;
    const holds = e.condition === undefined ? true : self && as.targets && own?.kind === 'that_is' && own.what?.quantifier === 'this' && own.what.targets ? fitsObject({ ...own.what, quantifier: 'a', noun: undefined } as never, me, { controller, sourceIid }) : evalCondition(e.condition as never, { table, overlay, controller, sourceIid, memory: overlay.memory, infoOf: chars });
    // 601.2f: the card's own "costs less if …" the engine can't judge (it looks at this spell's targets, chosen
    // after the cost at this table): not applied, and said so — the player pays less by hand when it holds.
    if (holds === null && self && d) unsure.push(`${def.name}: it costs ${d.mana} ${d.sign < 0 ? 'less' : 'more'} if its own condition holds — the engine can't check that here${JSON.stringify(e.condition).includes('"targets"') ? ' (it depends on what the spell targets)' : ''}: if it does, pay ${d.mana} ${d.sign < 0 ? 'less' : 'more'} by hand (601.2f)`);
    if (holds !== true) return;
    const from = table.defs[table.cards[sourceIid]?.defId]?.name ?? 'an effect';
    if (e.minimum && e.minimum > minimum) { minimum = e.minimum; minimumFrom = from; }
    for (const cost of more) otherCosts.push({ cost, from });
    if (d === null) return;
    const per = e.per === undefined ? 1 : evalAmount(e.per as never, { table, overlay, controller, sourceIid, memory: overlay.memory, infoOf: chars, context: { iid, player: seat } });
    if (per === null || per <= 0) return;
    changes.push({ ...d, times: per, from, ...(e.coloredOnly ? { coloredOnly: true } : {}) });
  };
  // (A change to what abilities cost to activate isn't about spells: rules/engine/timing.ts applies it, 602.2b.)
  // (A cost change on a player from a resolved effect is counted once, just below, not here as a static too.)
  for (const s of liveStatics(view, behaviourOf)) if (s.effect.kind === 'cost_change' && s.sourceIid !== iid && s.effect.what.noun !== 'ability' && !(s.fromEffect && !s.sourceIid)) consider(s.effect, s.sourceIid, s.controller, false);
  // "The next face-down creature spell you cast this turn costs {3} less": an effect on the player, used up by this spell.
  const usedEffects: number[] = [];
  for (const pe of overlay.playerEffects ?? []) {
    if (pe.seat !== seat || pe.rule?.kind !== 'cost_change') continue;
    const before = changes.length;
    consider({ ...pe.rule, who: 'any' }, '', seat, false);
    if (changes.length > before) { changes[changes.length - 1].from = pe.source ?? 'an effect'; if (pe.next) usedEffects.push(pe.seq); }
  }
  // The card's own "costs {1} less for each …" (it works while the spell is being cast).
  const ownFace = as.spell ? as.spell.face : card.faceIndex;
  const own = as.faceDown || ownFace === undefined ? null : behaviourOf(card.copyOf ?? card.defId);
  for (const a of own?.faces[ownFace!]?.abilities ?? []) {
    if (a.kind === 'static' && a.effect.kind === 'cost_change' && (a.zone === 'stack' || (a.effect.what as { quantifier?: string }).quantifier === 'this')) consider(a.effect, iid, seat, true);
  }
  // 702.41a: affinity for [type]: {1} less for each one you control.
  for (const a of own?.faces[ownFace!]?.abilities ?? []) {
    if (a.kind !== 'keyword' || a.name.toLowerCase() !== 'affinity' || !a.param) continue;
    const n = affinityCount(view, behaviourOf, seat, a.param);
    if (n) changes.push({ sign: -1, mana: '{1}', times: n, from: `affinity ${a.param}` });
  }
  // 702.125a-c: undaunted: {1} less for each opponent still in the game; each instance counts.
  for (const a of own?.faces[ownFace!]?.abilities ?? []) {
    if (a.kind !== 'keyword' || a.name.toLowerCase() !== 'undaunted') continue;
    // (The goldfish of a solo table is one opponent.)
    const n = table.players.length === 1 ? 1 : table.players.filter((p) => p.seat !== seat && !p.lost).length;
    if (n) changes.push({ sign: -1, mana: '{1}', times: n, from: 'undaunted' });
  }
  // 601.2f: the total cost is the mana cost (or alternative cost), plus every increase, minus every
  // reduction — in that order, so a reduction can take off what an increase put on (commander tax too).
  for (const c of changes.filter((x) => x.sign > 0)) {
    const more = parseCost(c.mana.repeat(c.times));
    parts.generic += more.generic;
    for (const [k, n] of Object.entries(more.colored) as ['W', number][]) parts.colored[k] = (parts.colored[k] ?? 0) + n;
    parts.hybrid.push(...more.hybrid);
    lines.push(`+ ${costTotal(more)} (${c.from})`);
  }
  for (const c of changes.filter((x) => x.sign < 0)) {
    // Generic reductions take only generic mana, never below zero; a coloured one takes that colour, and
    // what is left of it comes off the generic part (118.7c) unless the card says it reduces only coloured mana.
    const off = parseCost(c.mana.repeat(c.times));
    let applied = 0;
    if (c.coloredOnly) {
      for (const [k, n] of Object.entries(off.colored) as ['W', number][]) { const take = Math.min(parts.colored[k] ?? 0, n); if (take) { parts.colored[k] = (parts.colored[k] ?? 0) - take; applied += take; } if (!parts.colored[k]) delete parts.colored[k]; }
    } else applied = reduceBy(parts, c.mana.repeat(c.times));
    if (applied) lines.push(`− ${applied} (${c.from})`);
  }
  // 702.48a: offering: the sacrificed permanent's mana cost comes off the total (118.7c).
  for (const e of extras.filter((x) => x.reduce)) {
    const off = reduceBy(parts, e.mana);
    if (off) lines.push(`− ${off} (${e.label})`);
  }
  // 601.2f: "each spell that would cost less than three mana to cast costs three" is applied last: the rest is generic.
  if (minimum && costTotal(parts) < minimum) { const add = minimum - costTotal(parts); parts.generic += add; lines.push(`+ ${add} (${minimumFrom}: at least ${minimum})`); }
  const total = costTotal(parts);
  if (lines.length > 1) lines.push(`= ${total}`);
  return { parts, total, lines, printed, ...(usedEffects.length ? { usedEffects } : {}), ...(unsure.length ? { unsure } : {}), ...(otherCosts.length ? { otherCosts } : {}), ...(ifTargets.length ? { ifTargets } : {}) };
}

// ─── Paying part of a cost another way (702.51 convoke, 702.126 improvise, 702.66 delve) ──────────

export interface PayHelp {
  keyword: 'convoke' | 'improvise' | 'delve';
  /** What may be tapped (or exiled, for delve) to pay. */
  among: string[];
  /** The most that can help: one per mana it can pay. */
  max: number;
  /** The question's words. */
  text: string;
}

const COLOR_OF: Record<string, 'W' | 'U' | 'B' | 'R' | 'G'> = { W: 'W', U: 'U', B: 'B', R: 'R', G: 'G' };

/**
 * The ways this spell's cost can be paid without mana, in the order the phone asks them:
 * convoke (tap untapped creatures you control: each pays one generic mana, or one coloured mana of
 * its colour), improvise (tap untapped artifacts: one generic each), delve (exile cards from your
 * graveyard: one generic each). They apply after the total cost is worked out (702.51b).
 */
export function payHelps(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, parts: CostParts, chars: CharsOf, /** The part of the card being cast (a back face, a half). */ part?: SpellPart): PayHelp[] {
  const card = view.table.cards[iid];
  const whole = card ? behaviourOf(card.copyOf ?? card.defId) : null;
  const b = whole && part?.face ? { ...whole, faces: [whole.faces[part.face] ?? { name: part.name, abilities: [] }] } : whole;
  // Printed on the card, or given to the spell as it's cast ("creature spells you cast have convoke").
  const given = card ? grantedSpellKeywords(view, behaviourOf, seat, iid, b, 0, part ? { info: { name: part.name, typeLine: part.typeLine, manaValue: part.manaValue, ...(part.colors ? { colors: part.colors } : {}) } } : {}).keywords : [];
  const has = (k: string) => !!b?.faces[part?.face ? 0 : card!.faceIndex]?.abilities.some((a) => a.kind === 'keyword' && a.name.toLowerCase() === k) || given.includes(k);
  const mine = view.table.players.flatMap((p) => p.zones.battlefield).filter((x) => view.table.cards[x]?.controller === seat && !view.table.cards[x].tapped && x !== iid);
  const out: PayHelp[] = [];
  const coloured = Object.values(parts.colored).reduce((n, v) => n + (v ?? 0), 0);
  if (has('convoke') && parts.generic + coloured > 0) {
    const among = mine.filter((x) => /\bcreature\b/i.test(chars(x)?.typeLine ?? ''));
    if (among.length) out.push({ keyword: 'convoke', among, max: Math.min(among.length, parts.generic + coloured), text: 'convoke: tap which creatures to help pay? (each pays {1}, or one mana of its colour, 702.51a)' });
  }
  if (has('improvise') && parts.generic > 0) {
    const among = mine.filter((x) => /\bartifact\b/i.test(chars(x)?.typeLine ?? ''));
    if (among.length) out.push({ keyword: 'improvise', among, max: Math.min(among.length, parts.generic), text: 'improvise: tap which artifacts to help pay? (each pays {1}, 702.126a)' });
  }
  if (has('delve') && parts.generic > 0) {
    const among = (view.table.players[seat]?.zones.graveyard ?? []).filter((x) => x !== iid);
    if (among.length) out.push({ keyword: 'delve', among, max: Math.min(among.length, parts.generic), text: 'delve: exile which cards from your graveyard to help pay? (each pays {1}, 702.66a)' });
  }
  return out;
}

/**
 * Take what the chosen permanents (or cards) pay off the cost. Convoke: a creature pays a coloured
 * mana of one of its colours when one is left, else a generic one; the ones that have nothing left
 * to pay are returned in `unused` (they aren't tapped).
 */
export function applyPayHelp(help: PayHelp, chosen: string[], parts: CostParts, chars: CharsOf): { parts: CostParts; used: string[]; paid: string } {
  const next: CostParts = { ...parts, colored: { ...parts.colored } };
  const used: string[] = [];
  const paid: Record<string, number> = {};
  // Creatures with fewer colours first, so a two-coloured one is left for whichever pip remains.
  const order = help.keyword === 'convoke' ? [...chosen].sort((a, b) => (chars(a)?.colors.length ?? 0) - (chars(b)?.colors.length ?? 0)) : chosen;
  const later: string[] = [];
  for (const x of order) {
    const colour = help.keyword === 'convoke' ? (chars(x)?.colors ?? []).map((c) => COLOR_OF[c]).find((c) => c && (next.colored[c] ?? 0) > 0) : undefined;
    if (colour) { next.colored[colour] = (next.colored[colour] ?? 0) - 1; paid[colour] = (paid[colour] ?? 0) + 1; used.push(x); }
    else later.push(x);
  }
  for (const x of later) {
    if (next.generic <= 0) continue;
    next.generic -= 1;
    paid.generic = (paid.generic ?? 0) + 1;
    used.push(x);
  }
  const words = `${paid.generic ? `{${paid.generic}}` : ''}${Object.entries(paid).filter(([k]) => k !== 'generic').map(([k, n]) => `{${k}}`.repeat(n)).join('')}`;
  return { parts: next, used, paid: words };
}

/** 702.48a: what "[quality] offering" lets you sacrifice: your permanents of that quality. */
export function offeringChoices(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, chars: CharsOf): string[] {
  const card = view.table.cards[iid];
  const b = card ? behaviourOf(card.copyOf ?? card.defId) : null;
  const k = b?.faces[0].abilities.find((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'offering');
  const quality = k && k.kind === 'keyword' ? (k.param ?? '').trim() : '';
  if (!quality || !/^[A-Za-z-]+$/.test(quality)) return [];
  return view.table.players.flatMap((p) => p.zones.battlefield).filter((x) => {
    const c = chars(x);
    return !!c && c.controller === seat && (hasType(c.typeLine, quality) || (!!c.allCreatureTypes && /\bcreature\b/i.test(c.typeLine)));
  });
}

/**
 * A Room's unlock cost (709.5e: the locked door's mana cost, paid as a special action) after "unlock
 * costs you pay cost {1} less": increases first, then reductions (118.7), generic mana only, never
 * below zero. `from`: the permanents that changed it; `unknown`: the ones whose change isn't generic mana.
 */
export function unlockCost(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, printed: string): { cost: string; from: string[]; unknown: string[] } {
  let more = 0, less = 0;
  const from: string[] = [], unknown: string[] = [];
  for (const s of liveStatics(view, behaviourOf)) {
    if (s.effect.kind !== 'unlock_cost_change' || (s.effect.who === 'opponent' ? s.controller === seat : s.effect.who !== 'any' && s.controller !== seat)) continue;
    const d = s.effect.delta.match(/^([+-])\{(\d+)\}$/);
    if (!d) { unknown.push(s.sourceIid); continue; }
    if (d[1] === '-') less += Number(d[2]); else more += Number(d[2]);
    from.push(s.sourceIid);
  }
  if (!more && !less) return { cost: printed, from, unknown };
  const symbols = [...printed.matchAll(/\{([^}]+)\}/g)].map((x) => x[1]);
  const rest = symbols.filter((x) => !/^\d+$/.test(x)).map((x) => `{${x}}`).join('');
  const generic = Math.max(0, symbols.reduce((n, x) => n + (/^\d+$/.test(x) ? Number(x) : 0), 0) + more - less);
  return { cost: `${generic || !rest ? `{${generic}}` : ''}${rest}`, from, unknown };
}
