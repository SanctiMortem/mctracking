/**
 * What tapping a permanent for mana really makes, once the cards that care have had their say:
 *  - replacement effects (106.12b, 616): Mana Reflection ("twice as much"), Nyxbloom Ancient
 *    ("three times as much") multiply the mana a permanent you tap for mana produces;
 *  - triggered mana abilities (605.1b): Mirari's Wake, Zendikar Resurgent ("whenever you tap a land
 *    for mana, add one mana of any type that land produced"), Heartbeat of Spring, Mana Flare and
 *    Dictate of Karametra (any player), Wild Growth ("its controller adds an additional {G}"). They
 *    don't use the stack (605.4a): the mana is added at once, as the ability that triggered them resolves.
 * "A land" means lands only (a Treasure isn't one); "a permanent" includes Treasures.
 */
import { watch } from '../stack/watch';
import { publicName } from '@/game/faceDown';
import type { SeatId } from '@/game/types';
import type { Effect } from '../behaviour/types';
import { charsFor } from './characteristics';
import { evalAmount, evalCondition } from './conditions';
import { addPool, FIVE, MANA_KEYS, poolTotal, settledYield, symbolsPool, type ManaKey, type ManaPool, type ManaYield, type TiedMana } from './mana';
import type { ObjectSpec } from '../behaviour/types';
import { commanderColours, hasCommander } from './identity';
import { objInfo } from './objects';
import { fitsObject } from './objects';
import type { BehaviourOf, EngineView } from './run';
import { liveReplacements } from './statics';

/** Mana whose type its player chooses as the ability that adds it resolves (106.1b, 605.4a, 608.2d): `n` of it among these, or as `made` says. */
interface OpenMana { among: ManaKey[]; n: number; made?: ManaYield }

export interface ManaMade {
  /** Mana per seat: the one who tapped gets the boosted mana; a trigger may give it to someone else. */
  pools: Record<string, ManaPool>;
  /** "Mirari's Wake: +1 G" lines, for the log. */
  why: string[];
  /** How many times over the mana was made (Mana Reflection ×2, two of them ×4): 1 when nothing multiplies it. */
  factor: number;
  /** What triggered mana abilities added on top, per seat (it is plain mana: no strings of the source's attached). */
  extra: Record<string, ManaPool>;
  /** Of what they added, the mana whose type its player still chooses (in `pools` as "any", not in `extra`). */
  choose: ({ seat: SeatId; name: string } & OpenMana)[];
  /** The same by the ability that added it: that mana is its source's (106.3, 113.7), not the permanent's that was tapped. */
  from: { seat: SeatId; iid: string; face: number; index: number; n: number }[];
}

const scale = (p: ManaPool, k: number): ManaPool => Object.fromEntries(Object.entries(p).map(([key, n]) => [key, (n ?? 0) * k])) as ManaPool;

/** Mana a triggered mana ability adds, from its effects ("an additional {G}", "one mana of any type that land produced"). */
function extraMana(effects: Effect[], made: ManaPool, yieldsOf: (e: Effect) => { made: ManaYield }[] | null): { pool: ManaPool; choose: OpenMana[] } | null {
  let out: ManaPool = {};
  const choose: OpenMana[] = [];
  let any = false;
  for (const e of effects) {
    if (e.kind !== 'add_mana') return null;
    any = true;
    const n = typeof e.amount === 'number' ? e.amount : 1;
    if (e.choice === 'that_land_produced') {
      // 106.12a: a type the land produced this time: its only one, or the player's choice among them (R or G off a Gruul Turf).
      const kinds = (Object.keys(made) as ManaKey[]).filter((k) => (made[k] ?? 0) > 0);
      if (kinds.length === 1) out = addPool(out, { [kinds[0]]: n } as ManaPool);
      else if (kinds.includes('any')) out = addPool(out, { any: n });
      else if (kinds.length) choose.push({ among: kinds, n });
      continue;
    }
    if (e.choice) {
      // "One mana of any color", "of the chosen color", "in any combination of colors": what a mana ability with those words leaves to choose.
      for (const y of yieldsOf(e) ?? [{ made: { fixed: { any: n } } as ManaYield }]) {
        if ('fixed' in y.made) { out = addPool(out, y.made.fixed); continue; }
        const pools = 'oneOf' in y.made ? y.made.oneOf : [Object.fromEntries(y.made.split.among.map((k) => [k, 1])) as ManaPool];
        const among = MANA_KEYS.filter((k) => pools.some((p) => p[k]));
        const many = 'split' in y.made ? y.made.split.n : Math.max(0, ...pools.map(poolTotal));
        if ('oneOf' in y.made && pools.length === 1) out = addPool(out, pools[0]);
        else if (many && among.length) choose.push({ among, n: many, made: y.made });
      }
      continue;
    }
    for (const sym of e.produces) {
      const s = sym.replace(/[{}]/g, '');
      if (/^\d+$/.test(s)) out = addPool(out, { C: Number(s) * n });
      else if ((MANA_KEYS as readonly string[]).includes(s)) out = addPool(out, { [s]: n } as ManaPool);
      else out = addPool(out, { any: n });
    }
  }
  return any ? { pool: out, choose } : null;
}

/**
 * What a mana ability of `iid` adds as `seat` activates it now (605: it doesn't use the stack, so the
 * count is taken on the table as it is): "{G} for each Elf you control" counts every Elf `seat`
 * controls, the source too (it says each Elf, not other Elves) and creatures that are every creature
 * type (Maskwood Nexus, changeling); Gaea's Cradle counts creatures; Karametra's Acolyte and
 * Nykthos count devotion (700.5; Nykthos to `color`, the colour chosen). `color` also says which
 * colour an "any colour" / "{B} or {G}" ability makes. Before replacements and triggered mana
 * abilities (`manaFromTapping`). null when the engine can't count it: the player adds it by hand.
 */
export function abilityMana(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, effects: Effect[], color?: ManaKey): ManaPool | null {
  const yields = manaYields(view, behaviourOf, seat, iid, effects, color);
  if (!yields) return null;
  // A summary for the sheets: a choice still open counts as that much mana "of a colour to name".
  let out: ManaPool = {};
  for (const y of yields) {
    const done = settledYield(y.made, color);
    if (done) out = addPool(out, done);
    else if ('oneOf' in y.made) out = addPool(out, { any: Math.max(0, ...y.made.oneOf.map((p) => poolTotal(p))) });
    else if ('split' in y.made) out = addPool(out, { any: y.made.split.n });
  }
  for (const k of MANA_KEYS) if (!out[k]) delete out[k];
  return out;
}

const COLOR_KEY: Record<string, ManaKey> = { w: 'W', u: 'U', b: 'B', r: 'R', g: 'G', white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };

/** Does this mana ability's amount depend on a colour chosen as it resolves (Nykthos: "choose a color … devotion to that color")? */
export const needsChosenColor = (effects: Effect[]) => effects.some((e) => e.kind === 'add_mana' && e.choice === 'chosen_color' && !e.produces.length);

/** Is this triggered ability a mana ability (605.1b): it triggers on tapping for mana and only adds mana. */
export function isManaTrigger(a: { kind: string; event?: { on: string }; effects?: Effect[] }): boolean {
  return a.kind === 'triggered' && a.event?.on === 'tapped_for_mana' && !!a.effects?.length && a.effects.every((e) => e.kind === 'add_mana');
}

/**
 * The mana `seat` gets from tapping `iid` for a mana ability that makes `made`, with every
 * replacement and triggered mana ability applied.
 */
export function manaFromTapping(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, made: ManaPool): ManaMade {
  const chars = charsFor(view, behaviourOf);
  const obj = chars(iid);
  const why: string[] = [];
  const name = (x: string) => publicName(view.table, x);
  let mine = made;
  let factor = 1;
  const extras: Record<string, ManaPool> = {};
  const from: ManaMade['from'] = [];
  if (!obj) return { pools: { [String(seat)]: made }, why, factor, extra: extras, choose: [], from };
  // Replacements first (616): "it produces twice / three times as much of that mana instead".
  for (const r of liveReplacements(view, behaviourOf)) {
    const e = r.effect;
    if (e.kind !== 'multiply' || e.what !== 'mana') continue;
    if ((e.who ?? 'you') === 'you' && r.controller !== seat) continue;
    if (e.who === 'opponent' && r.controller === seat) continue;
    const spec = (typeof e.filter === 'object' ? e.filter : undefined) ?? e.source;
    if (spec && fitsObject({ ...spec, quantifier: 'a', controller: undefined }, obj, { controller: r.controller, sourceIid: r.sourceIid }) === false) continue;
    const k = e.factor ?? 2;
    mine = scale(mine, k);
    factor *= k;
    why.push(`${name(r.sourceIid)} makes it ${k === 2 ? 'twice' : k === 3 ? 'three times' : `${k} times`} as much`);
  }
  const choose: ManaMade['choose'] = [];
  const pools: Record<string, ManaPool> = { [String(seat)]: mine };
  // Triggered mana abilities (605.1b, 605.4a): resolved at once, no stack.
  for (const p of view.table.players) {
    for (const src of p.zones.battlefield) {
      const card = view.table.cards[src];
      const b = card ? behaviourOf(card.copyOf ?? card.defId) : null;
      const face = b?.faces[card.faceIndex] ? card.faceIndex : 0;
      for (const [index, a] of (b?.faces[face]?.abilities ?? []).entries()) {
        if (!isManaTrigger(a) || a.kind !== 'triggered' || a.event.on !== 'tapped_for_mana') continue;
        const what = a.event.what;
        // "Whenever you tap a land for {C}": only when that mana is part of what it made.
        if (a.event.forMana && !((made as Record<string, number | undefined>)[a.event.forMana.replace(/[{}]/g, '')] ?? 0)) continue;
        const fits = fitsObject(what, obj, { controller: card.controller, sourceIid: src, attachedTo: card.attachedTo ?? null });
        if (fits === false || fits === null) continue;
        // "Its controller / that player adds": the one who tapped; "add" alone: the trigger's controller.
        const who = a.effects.some((e) => e.kind === 'add_mana' && (e.who === 'that_player' || e.who === 'its_controller')) ? seat : card.controller;
        const extra = extraMana(a.effects, made, (e) => manaYields(view, behaviourOf, who, src, [{ ...e, who: undefined } as Effect]));
        const open = extra?.choose.reduce((n, x) => n + x.n, 0) ?? 0;
        if (!extra || !(poolTotal(extra.pool) + open)) continue;
        pools[String(who)] = addPool(addPool(pools[String(who)], extra.pool), open ? { any: open } : {});
        for (const x of extra.choose) choose.push({ seat: who, name: name(src), ...x });
        extras[String(who)] = addPool(extras[String(who)], extra.pool);
        from.push({ seat: who, iid: src, face, index, n: poolTotal(extra.pool) + open });
        watch.mana?.(src, face, index);
        why.push(`${name(src)} adds ${poolTotal(extra.pool) + open} more`);
      }
    }
  }
  return { pools, why, factor, extra: extras, choose, from };
}

// ─── A mana ability's choices (106.1, 106.4, 605.3) ──────────────────────────

type AddMana = Extract<Effect, { kind: 'add_mana' }>;

/** 903.4: the colours in the colour identity of `seat`'s commanders. */
export const commanderIdentity = (view: EngineView, seat: SeatId): ManaKey[] => commanderColours(view.table, seat);

/**
 * The types of mana lands `whose` controls could produce (106.7): every type any of their mana
 * abilities could make, whether or not it can be activated now. A land that itself says "any type a
 * land … could produce" is followed once (two Exotic Orchards facing each other make nothing).
 */
function landsCouldProduce(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, whose: 'opponent' | 'you', depth: number): Set<ManaKey> {
  const out = new Set<ManaKey>();
  const chars = charsFor(view, behaviourOf);
  for (const p of view.table.players) for (const x of p.zones.battlefield) {
    const c = view.table.cards[x];
    const o = chars(x);
    if (!c || !o || !/\bland\b/i.test(o.typeLine) || (whose === 'you' ? c.controller !== seat : c.controller === seat)) continue;
    const b = behaviourOf(c.copyOf ?? c.defId);
    for (const a of b?.faces[c.faceIndex]?.abilities ?? b?.faces[0]?.abilities ?? []) {
      if (a.kind !== 'activated' || !a.isManaAbility) continue;
      for (const y of manaYields(view, behaviourOf, c.controller, x, a.effects, undefined, depth + 1) ?? []) {
        const pools = 'fixed' in y.made ? [y.made.fixed] : 'oneOf' in y.made ? y.made.oneOf : [Object.fromEntries(y.made.split.among.map((k) => [k, 1])) as ManaPool];
        for (const pool of pools) for (const k of MANA_KEYS) if (pool[k]) { if (k === 'any') FIVE.forEach((f) => out.add(f)); else out.add(k); }
      }
    }
  }
  return out;
}

/**
 * The "add mana" instructions of a mana ability, in order: "choose a color" before them is the
 * choice the instruction itself leaves; "if you control a creature with power 4 or greater, add two
 * instead" is judged on the table as it is (605.3b: it resolves at once). Null when something else is
 * in there, or a condition can't be judged.
 */
function addManaOf(effects: Effect[], env: Parameters<typeof evalCondition>[1]): AddMana[] | null {
  const out: AddMana[] = [];
  for (const e of effects) {
    if (e.kind === 'add_mana') { out.push(e); continue; }
    if (e.kind === 'choose' && e.choice === 'color') continue;
    if (e.kind === 'if' && manaOnly([...e.then, ...(e.else ?? [])])) {
      const holds = evalCondition(e.condition, env);
      if (holds === null) return null;
      const inner = addManaOf(holds ? e.then : e.else ?? [], env);
      if (!inner) return null;
      out.push(...inner);
      continue;
    }
    // Anything else ("this land deals 1 damage to you") isn't mana: the table does it (restOfManaAbility).
  }
  return out;
}

const manaOnly = (effects: Effect[]): boolean => effects.every((e) => e.kind === 'add_mana' || (e.kind === 'choose' && e.choice === 'color') || (e.kind === 'if' && manaOnly([...e.then, ...(e.else ?? [])])));

/**
 * What a mana ability does besides adding mana: a painland's damage, "you gain 2 life". ("When that
 * mana is spent …" is left out: the pool doesn't follow mana to what it pays for.)
 */
export function restOfManaAbility(effects: Effect[]): Effect[] {
  if (effects.length === 1 && effects[0].kind === 'choose_one' && effects[0].options.every((o) => o.length === 1 && o[0].kind === 'add_mana')) return [];
  return effects.filter((e) => !manaOnly([e]) && !(e.kind === 'delayed' && (e.event as { on?: string }).on === 'mana_spent'));
}

/**
 * What a mana ability of `iid` makes as `seat` activates it now, one entry per "add" instruction,
 * each with the choice it leaves (see ManaYield). Counted on the table as it is. `color`: the colour
 * named for "choose a color" (Nykthos); without it, each colour's amount is an option. Null when
 * the engine can't count it (the player adds it by hand).
 */
export function manaYields(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, effects: Effect[], color?: ManaKey, depth = 0): { effect: AddMana; made: ManaYield }[] | null {
  // "{T}: Add {U} or one mana of the chosen color" written as a choice between two instructions.
  if (effects.length === 1 && effects[0].kind === 'choose_one' && effects[0].options.every((o) => o.length === 1 && o[0].kind === 'add_mana')) {
    const each = effects[0].options.map((o) => manaYields(view, behaviourOf, seat, iid, o, color, depth));
    if (each.some((y) => !y || y.length !== 1)) return null;
    const pools = each.flatMap((y) => { const m = y![0].made; return 'fixed' in m ? [m.fixed] : 'oneOf' in m ? m.oneOf : []; });
    const seen = new Set<string>();
    return [{ effect: effects[0].options[0][0] as AddMana, made: { oneOf: pools.filter((p) => { const k = JSON.stringify(p); if (seen.has(k) || !poolTotal(p)) return false; seen.add(k); return true; }) } }];
  }
  const chars = charsFor(view, behaviourOf);
  const card = view.table.cards[iid];
  const envFor = (c?: ManaKey) => ({ table: view.table, overlay: view.overlay, controller: seat, sourceIid: iid, memory: view.overlay.memory, infoOf: chars, ...(c ? { chosenColor: c } : {}) });
  const list = addManaOf(effects, envFor());
  if (!list) return null;
  const count = (e: AddMana, c?: ManaKey): number | null => (typeof e.amount === 'number' ? e.amount : e.amount === undefined ? 1 : evalAmount(e.amount, envFor(c)));
  const listed = (e: AddMana): ManaKey[] => [...new Set(e.produces.flatMap((p) => Object.keys(symbolsPool(p)) as ManaKey[]))].filter((k) => k !== 'any');
  const out: { effect: AddMana; made: ManaYield }[] = [];
  for (const e of list) {
    if (e.who && e.who !== 'you') continue;
    const named = color && color !== 'any' && color !== 'C' ? color : undefined;
    const n0 = count(e, named);
    const push = (made: ManaYield) => out.push({ effect: e, made });
    const same = (among: readonly ManaKey[], n: number) => push({ oneOf: among.map((k) => ({ [k]: n }) as ManaPool) });
    switch (e.choice) {
      case undefined: {
        if (n0 === null) return null;
        const n = Math.max(0, n0);
        push({ fixed: e.produces.reduce((p, sym) => addPool(p, symbolsPool(sym, n)), {} as ManaPool) });
        break;
      }
      case 'chosen_color': {
        if (e.produces.length) { if (n0 === null) return null; push({ fixed: e.produces.reduce((p, sym) => addPool(p, symbolsPool(sym, Math.max(0, n0))), {} as ManaPool) }); break; }
        // The colour chosen as the permanent entered (a Thriving land, Utopia Sprawl), else one named now (Nykthos).
        const was = COLOR_KEY[(card?.chosen?.color ?? '').toLowerCase()];
        const one = was ?? named;
        if (one) { const n = count(e, one); if (n === null) return null; push({ fixed: n > 0 ? { [one]: n } as ManaPool : {} }); break; }
        const each = FIVE.map((k) => [k, count(e, k)] as const);
        if (each.some(([, n]) => n === null)) return null;
        push({ oneOf: each.map(([k, n]) => ((n ?? 0) > 0 ? { [k]: n } : {}) as ManaPool), labels: ['White', 'Blue', 'Black', 'Red', 'Green'] });
        break;
      }
      case 'each_color_among': {
        const spec = e.among ?? { quantifier: 'each' as const, noun: 'permanent', controller: 'you' as const };
        const found = new Set<string>();
        for (const x of view.table.players.flatMap((p) => p.zones.battlefield)) {
          const o = chars(x);
          if (!o || fitsObject({ ...spec, quantifier: 'a' }, o, { controller: seat, sourceIid: iid }) !== true) continue;
          for (const c of o.colors ?? []) { const k = COLOR_KEY[c.toLowerCase()]; if (k) found.add(k); }
        }
        push({ fixed: Object.fromEntries(FIVE.filter((k) => found.has(k)).map((k) => [k, Math.max(0, n0 ?? 1)])) as ManaPool });
        break;
      }
      default: {
        if (n0 === null) return null;
        const n = Math.max(0, n0);
        if (!n) { push({ fixed: {} }); break; }
        const from = listed(e);
        if (e.choice === 'one_of') { push({ oneOf: e.produces.map((sym) => symbolsPool(sym, n)) }); break; }
        if (e.choice === 'any_one_color') { same(from.length ? from : FIVE, n); break; }
        if (e.choice === 'any_combination') { push({ split: { n, among: from.length ? from : [...FIVE] } }); break; }
        if (e.choice === 'any_color') { if (n === 1) same(from.length ? from : FIVE, 1); else push({ split: { n, among: from.length ? from : [...FIVE] } }); break; }
        if (e.choice === 'any_type') { const six = [...FIVE, 'C' as ManaKey]; if (n === 1) same(six, 1); else push({ split: { n, among: six } }); break; }
        // 903.9 (Command Tower, Arcane Signet): only the colours of your commanders' identity; none: no mana.
        // (A table with no commanders, a deck being goldfished without one: any colour, as before.)
        if (e.choice === 'commander_identity') {
          const has = hasCommander(view.table, seat);
          const id = has ? commanderIdentity(view, seat) : [...FIVE];
          if (!id.length) push({ fixed: {} }); else if (n === 1) same(id, 1); else push({ split: { n, among: id } });
          break;
        }
        if (e.choice === 'opponent_lands_could_produce' || e.choice === 'your_lands_could_produce') {
          if (depth > 1) { push({ fixed: {} }); break; }
          const types = landsCouldProduce(view, behaviourOf, seat, e.choice === 'your_lands_could_produce' ? 'you' : 'opponent', depth);
          // "Any color that a land an opponent controls could produce" names colours; "any type" (your own lands) counts colourless too.
          const among = MANA_KEYS.filter((k) => k !== 'any' && types.has(k) && (e.choice === 'your_lands_could_produce' || k !== 'C'));
          if (!among.length) push({ fixed: {} }); else same(among, n);
          break;
        }
        if (e.choice === 'colors_among') {
          const spec = e.among;
          if (!spec) return null;
          const found = new Set<ManaKey>();
          for (const x of view.table.players.flatMap((p) => p.zones.battlefield)) {
            const o = chars(x);
            if (!o || fitsObject({ ...spec, quantifier: 'a' }, o, { controller: seat, sourceIid: iid }) !== true) continue;
            for (const c of o.colors ?? []) { const k = COLOR_KEY[c.toLowerCase()]; if (k) found.add(k); }
          }
          const among = FIVE.filter((k) => found.has(k));
          if (!among.length) push({ fixed: {} }); else same(among, n);
          break;
        }
        // "That land produced" and anything newer: its colour is named as it's spent.
        push({ fixed: { any: n } });
      }
    }
  }
  return out.length ? out : null;
}

/** The colours the pay sheet and the Mana sheet offer for a source: when every result is mana of one colour (or type). Empty: nothing to pick there. */
export function yieldColours(yields: { made: ManaYield }[] | null): ManaKey[] {
  const out = new Set<ManaKey>();
  for (const y of yields ?? []) {
    if (!('oneOf' in y.made) || y.made.oneOf.length < 2) continue;
    const keys = y.made.oneOf.map((p) => { const ks = MANA_KEYS.filter((k) => p[k]); return ks.length === 1 ? ks[0] : null; });
    if (keys.some((k) => !k || k === 'any')) return [];
    for (const k of keys) out.add(k!);
  }
  return MANA_KEYS.filter((k) => out.has(k));
}

const FACE_UP_ONLY = /^turn (?:a |face-down )?permanents? face up$/i;

/** What a cost is paid for, for mana that may only be spent on certain things (106.6). */
export interface PayFor { kind: 'spell' | 'ability' | /** Turning a face-down permanent face up (a special action, 116.2b). */ 'face_up' | /** A cost paid while a spell or ability resolves (118.12): neither casting nor activating, so no "spend this mana only to …" allows it. */ 'resolution'; iid: string; /** The type line of the face being cast, when it isn't the card's front. */ typeLine?: string }

/** How long floating mana with these strings stays: 0 this step, 1 this combat, 2 longer (106.4, 500.5). */
const lasts = (t: Pick<TiedMana, 'persists'>) => (!t.persists ? 0 : t.persists === 'this_combat' ? 1 : 2);
/** The order it is spent in when the payer doesn't say: what is lost soonest first, so they keep what lasts. */
export const spendOrder = <T extends Pick<TiedMana, 'persists'>>(tied: readonly T[]): T[] => [...tied].sort((a, b) => lasts(a) - lasts(b));
/** Free to be spent on anything and still there after the plain pool has emptied: spent after it. */
export const outlasts = (t: TiedMana) => lasts(t) > 0 && !t.spendOn && !t.spendOnly && !t.notSpendOn && !t.faceUp && !t.grantsSpell && !t.onSpent;

/**
 * May mana with these strings be spent on that (106.6)? Mana with no restriction pays for anything;
 * restricted mana pays only for a spell or ability its filter fits ("only to cast creature spells",
 * "… of the chosen type", "… or activate abilities of Dragons"). null when only the card's words
 * say (the player is asked).
 */
export function tiedMayPay(view: EngineView, behaviourOf: BehaviourOf, t: Pick<TiedMana, 'spendOn' | 'spendOnly' | 'sourceIid' | 'chosen' | 'faceUp' | 'notSpendOn'>, seat: SeatId, what: PayFor | undefined): boolean | null {
  // "Can't be spent to cast a nonartifact spell" (Powerstone, 111.10h): it pays for everything except a spell that fits.
  if (t.notSpendOn && !t.spendOn && !t.spendOnly && !t.faceUp) {
    if (!what || what.kind !== 'spell') return true;
    const o = objInfo(view.table, what.iid);
    if (!o) return null;
    const seen = what.typeLine ? { ...o, typeLine: what.typeLine } : o;
    const zone = view.table.players.flatMap((p) => (['hand', 'graveyard', 'exile', 'library', 'command'] as const).filter((z) => p.zones[z].includes(what.iid)))[0];
    let unsure = false;
    for (const spec of t.notSpendOn as ObjectSpec[]) {
      const { noun: _n, zone: _z, castFrom, ...rest } = spec;
      void _n; void _z;
      // "… to cast spells from your hand": the zone the card is cast from (still there, or noted on the spell).
      if (castFrom) { if (!zone) { unsure = true; continue; } if (!castFrom.includes(zone)) continue; }
      const fit = fitsObject({ ...rest, quantifier: 'a', controller: undefined }, seen, { controller: seat, sourceIid: t.sourceIid ?? null, ...(t.chosen ? { chosen: t.chosen } : {}) });
      if (fit === true) return false;
      if (fit === null) unsure = true;
    }
    return unsure ? null : true;
  }
  if (!t.spendOn && !t.spendOnly && !t.faceUp) return true;
  if (!what) return false;
  // 106.6: "only to cast …", "only to activate …": paying while something resolves is neither (only words the engine can't read are asked).
  if (what.kind === 'resolution') return t.spendOn || t.faceUp || /\b(cast|activate|turn)\b/i.test(t.spendOnly ?? '') ? false : null;
  // "Spend this mana only to turn permanents face up": that special action, and nothing else it doesn't also name.
  const faceUpOnly = !!t.faceUp || (!t.spendOn && FACE_UP_ONLY.test(t.spendOnly ?? ''));
  if (what.kind === 'face_up') return faceUpOnly ? true : t.spendOn ? false : t.spendOnly ? null : false;
  if (!t.spendOn) return faceUpOnly ? false : t.spendOnly ? null : false;
  const onField = view.table.players.some((p) => p.zones.battlefield.includes(what.iid));
  const obj = (onField ? charsFor(view, behaviourOf)(what.iid) : null) ?? objInfo(view.table, what.iid);
  if (!obj) return false;
  let unsure = false;
  for (const spec of t.spendOn as ObjectSpec[]) {
    if ((spec.noun === 'ability') !== (what.kind === 'ability')) continue;
    if (what.kind === 'ability' && spec.zone === 'battlefield' && !onField) continue;
    const { noun: _n, zone: _z, abilityKind: _k, ...rest } = spec as ObjectSpec & { abilityKind?: string };
    void _n; void _z; void _k;
    // A spell's type is the face being cast (an adventure is an instant or sorcery, not the creature).
    const seen = what.typeLine ? { ...obj, typeLine: what.typeLine } : obj;
    const fit = fitsObject({ ...rest, quantifier: 'a', controller: undefined }, seen, { controller: seat, sourceIid: t.sourceIid ?? null, ...(t.chosen ? { chosen: t.chosen } : {}) });
    if (fit === true) return true;
    if (fit === null) unsure = true;
  }
  return unsure ? null : false;
}

type Strings = Pick<AddMana, 'spendOn' | 'spendOnly' | 'spendOnFaceUp' | 'notSpendOn'>;
/** What mana with strings attached is only for, in words ("creature spells or Dragon abilities"); `not`: "anything but …" (106.6). */
export function onlyForWords(e: Strings): { only: string; not: boolean } {
  const kind = (x: ObjectSpec) => `${[...(x.supertypes ?? []), ...(x.colors ?? []), (x.subtypes ?? []).join(' or '), ...(x.types ?? [])].filter(Boolean).join(' ')} ${x.noun === 'ability' ? 'abilities' : 'spells'}${x.ofChosen ? ` of the chosen ${x.ofChosen === 'creature_type' ? 'type' : x.ofChosen.replace(/_/g, ' ')}` : ''}`.trim();
  const only = e.spendOn || e.spendOnly || e.spendOnFaceUp ? e.spendOnly ?? [...new Set([...(e.spendOn ?? []).map(kind), ...(e.spendOnFaceUp ? ['turning permanents face up'] : [])])].join(' or ') : '';
  if (only || !e.notSpendOn) return { only, not: false };
  return { only: `anything but ${e.notSpendOn.map((x) => `${(x.notTypes ?? []).map((t) => `non${t}`).join(' ')} ${kind({ ...x, notTypes: undefined })}${x.castFrom ? ` cast from your ${x.castFrom.join(' or ')}` : ''}`.trim()).join(' or ')}`, not: true };
}

/** What is special about the mana this ability makes, before it is tapped: all of it carries the same strings (else null: some of it is free). */
export function manaStrings(effects: Effect[]): Pick<TiedMana, 'only' | 'spendOn' | 'spendOnly' | 'faceUp' | 'grantsSpell' | 'persists'> | null {
  const adds = effects.filter((e): e is AddMana => e.kind === 'add_mana');
  const [e] = adds;
  if (!e || !(e.spendOn || e.spendOnly || e.spendOnFaceUp || e.notSpendOn || e.grantsSpell || e.persists)) return null;
  const strings = (x: AddMana) => JSON.stringify([x.spendOn, x.spendOnly, x.spendOnFaceUp, x.notSpendOn, x.grantsSpell, x.persists]);
  if (adds.some((x) => strings(x) !== strings(e))) return null;
  const { only } = onlyForWords(e);
  return { ...(only ? { only } : {}), ...(e.spendOn ? { spendOn: e.spendOn } : {}), ...(e.spendOnly ? { spendOnly: e.spendOnly } : {}), ...(e.spendOnFaceUp ? { faceUp: true } : {}), ...(e.grantsSpell ? { grantsSpell: e.grantsSpell } : {}), ...(e.persists ? { persists: e.persists } : {}) };
}

/** Could the mana this ability makes pay for that? False only when every "add" in it is tied to something else. */
export function manaUsableFor(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, effects: Effect[], what: PayFor | undefined): boolean {
  const adds = /"(notS|s)pendOn/.test(JSON.stringify(effects)) ? effects.flatMap((e) => (e.kind === 'add_mana' ? [e] : e.kind === 'if' ? [...e.then, ...(e.else ?? [])].filter((x): x is AddMana => x.kind === 'add_mana') : [])) : [];
  if (!adds.length) return true;
  const chosen = view.table.cards[iid]?.chosen;
  return adds.some((e) => tiedMayPay(view, behaviourOf, { spendOn: e.spendOn, spendOnly: e.spendOnly, ...(e.spendOnFaceUp ? { faceUp: true } : {}), ...(e.notSpendOn ? { notSpendOn: e.notSpendOn } : {}), sourceIid: iid, ...(chosen ? { chosen } : {}) }, seat, what) !== false);
}
