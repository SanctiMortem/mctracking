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
import { publicName } from '@/game/faceDown';
import type { SeatId } from '@/game/types';
import type { Effect } from '../behaviour/types';
import { charsFor } from './characteristics';
import { evalAmount } from './conditions';
import { addPool, manaFromEffects, MANA_KEYS, poolTotal, type ManaKey, type ManaPool } from './mana';
import { fitsObject } from './objects';
import type { BehaviourOf, EngineView } from './run';
import { activeReplacements } from './statics';

export interface ManaMade {
  /** Mana per seat: the one who tapped gets the boosted mana; a trigger may give it to someone else. */
  pools: Record<string, ManaPool>;
  /** "Mirari's Wake: +1 G" lines, for the log. */
  why: string[];
}

const scale = (p: ManaPool, k: number): ManaPool => Object.fromEntries(Object.entries(p).map(([key, n]) => [key, (n ?? 0) * k])) as ManaPool;

/** One mana "of any type that land produced": its own type when it made one kind, else any. */
function oneOfType(made: ManaPool): ManaPool {
  const kinds = (Object.keys(made) as ManaKey[]).filter((k) => (made[k] ?? 0) > 0);
  return kinds.length === 1 ? { [kinds[0]]: 1 } as ManaPool : { any: 1 };
}

/** Mana a triggered mana ability adds, from its effects ("an additional {G}", "one mana of any type that land produced"). */
function extraMana(effects: Effect[], made: ManaPool): ManaPool | null {
  let out: ManaPool = {};
  let any = false;
  for (const e of effects) {
    if (e.kind !== 'add_mana') return null;
    any = true;
    const n = typeof e.amount === 'number' ? e.amount : 1;
    if (e.choice === 'that_land_produced') { out = addPool(out, scale(oneOfType(made), n)); continue; }
    if (e.choice) { out = addPool(out, { any: n }); continue; }
    for (const sym of e.produces) {
      const s = sym.replace(/[{}]/g, '');
      if (/^\d+$/.test(s)) out = addPool(out, { C: Number(s) * n });
      else if ((MANA_KEYS as readonly string[]).includes(s)) out = addPool(out, { [s]: n } as ManaPool);
      else out = addPool(out, { any: n });
    }
  }
  return any ? out : null;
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
  const chars = charsFor(view, behaviourOf);
  const env = { table: view.table, overlay: view.overlay, controller: seat, sourceIid: iid, memory: view.overlay.memory, infoOf: chars, ...(color && color !== 'any' && color !== 'C' ? { chosenColor: color } : {}) };
  // "For each color among permanents you control, add one mana of that color" (Bloom Tender, Faeburrow
  // Elder): the distinct colours now (after layers; lands are colourless), one mana of each.
  const resolved = effects.map((e) => {
    if (e.kind !== 'add_mana' || e.choice !== 'each_color_among') return e;
    const spec = e.among ?? { quantifier: 'each' as const, noun: 'permanent', controller: 'you' as const };
    const found = new Set<string>();
    for (const x of view.table.players.flatMap((p) => p.zones.battlefield)) {
      const o = chars(x);
      if (!o || fitsObject({ ...spec, quantifier: 'a' }, o, { controller: seat, sourceIid: iid }) !== true) continue;
      for (const c of o.colors ?? []) { const k = COLOR_KEY[c.toLowerCase()]; if (k) found.add(k); }
    }
    return { ...e, choice: undefined, produces: ['W', 'U', 'B', 'R', 'G'].filter((k) => found.has(k)).map((k) => `{${k}}`) };
  });
  const made = manaFromEffects(resolved as Effect[], (a) => evalAmount(a, env));
  if (!made || !color || color === 'any' || !made.any) return made;
  // The colour chosen: the "any" it made is that colour (106.4).
  const { any, ...rest } = made;
  return addPool(rest, { [color]: any } as ManaPool);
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
  if (!obj) return { pools: { [String(seat)]: made }, why };
  // Replacements first (616): "it produces twice / three times as much of that mana instead".
  for (const r of activeReplacements(view, behaviourOf)) {
    const e = r.effect;
    if (e.kind !== 'multiply' || e.what !== 'mana') continue;
    if ((e.who ?? 'you') === 'you' && r.controller !== seat) continue;
    if (e.who === 'opponent' && r.controller === seat) continue;
    const spec = (typeof e.filter === 'object' ? e.filter : undefined) ?? e.source;
    if (spec && fitsObject({ ...spec, quantifier: 'a', controller: undefined }, obj, { controller: r.controller, sourceIid: r.sourceIid }) === false) continue;
    const k = e.factor ?? 2;
    mine = scale(mine, k);
    why.push(`${name(r.sourceIid)}: ×${k}`);
  }
  const pools: Record<string, ManaPool> = { [String(seat)]: mine };
  // Triggered mana abilities (605.1b, 605.4a): resolved at once, no stack.
  for (const p of view.table.players) {
    for (const src of p.zones.battlefield) {
      const card = view.table.cards[src];
      const b = card ? behaviourOf(card.copyOf ?? card.defId) : null;
      for (const a of b?.faces[card.faceIndex]?.abilities ?? b?.faces[0]?.abilities ?? []) {
        if (!isManaTrigger(a) || a.kind !== 'triggered' || a.event.on !== 'tapped_for_mana') continue;
        const what = a.event.what;
        // "Whenever you tap a land for {C}": only when that mana is part of what it made.
        if (a.event.forMana && !((made as Record<string, number | undefined>)[a.event.forMana.replace(/[{}]/g, '')] ?? 0)) continue;
        const fits = fitsObject(what, obj, { controller: card.controller, sourceIid: src, attachedTo: card.attachedTo ?? null });
        if (fits === false || fits === null) continue;
        const extra = extraMana(a.effects, made);
        if (!extra || !poolTotal(extra)) continue;
        // "Its controller / that player adds": the one who tapped; "add" alone: the trigger's controller.
        const who = a.effects.some((e) => e.kind === 'add_mana' && (e.who === 'that_player' || e.who === 'its_controller')) ? seat : card.controller;
        pools[String(who)] = addPool(pools[String(who)], extra);
        why.push(`${name(src)}: +${poolTotal(extra)}`);
      }
    }
  }
  return { pools, why };
}
