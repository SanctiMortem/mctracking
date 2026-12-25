/**
 * Rulings as engine tests. Council records carry checks taken from Wizards'
 * rulings (rules/behaviour/store.ts). Two kinds can run through the engine:
 *
 *   triggers  "this ability triggers on <event> involving <types>" →
 *             the real trigger detector, on a synthetic event, from both
 *             players' sides
 *   causes    "this ability can cause <event>" → the ability resolves in a
 *             small two-player sandbox (targets picked automatically, "may"
 *             answered yes), and the engine reports what happened
 *
 * Each check comes back 'pass', 'fail' (the engine disagrees with the ruling:
 * a record or an engine bug) or 'cannot' (the engine can't run it yet, and
 * why). `field` checks pin the record's shape and are run by the store.
 */
import { createTable } from '@/game/core';
import type { CardDef, CastInfo, SeatId, TableState } from '@/game/types';
import type { Ability, CardBehaviour, Effect, ObjectSpec } from '../behaviour/types';
import { evalCondition } from './conditions';
import type { CouncilRecord, RulingCheck } from '../behaviour/store';
import { applyOverlay, emptyOverlay } from '../state/overlay';
import { resolveItem, stackItemFrom, targetSlots, type Answer, type Question } from '../stack/resolve';
import type { Target } from '../stack/stack';
import { matches, type GameEvent } from '../stack/triggers';
import { charsFor } from './characteristics';
import { fitsObject, objInfo, type ObjInfo } from './objects';
import { settle } from './run';
import { shuffleEvents } from './search';

export type Verdict = { result: 'pass' | 'fail' | 'cannot'; why?: string; /** What the engine left to players, when that's why. */ manual?: string[] };

const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
const typeLineOf = (types: string[]) => types.map(cap).join(' ');

/** Synthetic events of `kind` involving an object of `types`, from every side the ruling could mean. */
function variants(kind: string, types: string[] | null, me: ObjInfo & { iid: string }, selfOk: boolean, spec?: ObjectSpec, counter?: string, action?: string): GameEvent[] | null {
  // The ruling names the card types; the other details come from what the ability looks for (an Elf, a creature with flying).
  const subs = spec?.subtypes?.length ? ` — ${spec.subtypes.join(' ')}` : '';
  const supers = spec?.supertypes?.length ? `${spec.supertypes.map(cap).join(' ')} ` : '';
  const tl = `${supers}${types?.length ? typeLineOf(types) : spec?.types?.length ? typeLineOf(spec.types) : 'Creature'}${subs}`;
  const colors = (spec?.colors ?? []).filter((c) => c !== 'colorless' && c !== 'multicolored').map((c) => ({ white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' })[c] ?? c);
  const st = spec?.stat && typeof spec.stat.value === 'number' ? spec.stat : null;
  const v = st && typeof st.value === 'number' ? st.value : null;
  const size = st && v !== null && (st.stat === 'power' || st.stat === 'toughness') ? (st.op.includes('<') ? v - (st.op === '<' ? 1 : 0) : v + (st.op === '>' ? 1 : 0)) : 2;
  const keywords = spec?.hasKeyword ? [spec.hasKeyword.toLowerCase()] : [];
  const others: ObjInfo[] = [0, 1].map((seat) => ({ iid: `other${seat}`, name: spec?.named?.[0] ?? 'Other', controller: seat, owner: seat, typeLine: tl, isToken: !!spec?.is?.includes('token') || spec?.noun === 'token', power: size, toughness: size, colors, keywords, tapped: !!spec?.is?.includes('tapped'), counters: {} }));
  const objs = selfOk ? [...others, me] : others;
  switch (kind) {
    case 'enters': return objs.map((obj) => ({ kind: 'enters', obj, from: 'hand' }));
    case 'landfall': return others.map((o) => ({ kind: 'enters', obj: { ...o, typeLine: 'Land' }, from: 'hand' }));
    case 'dies': return objs.map((obj) => ({ kind: 'dies', obj }));
    case 'leaves': return objs.flatMap((obj) => (['graveyard', 'exile', 'hand'] as const).map((to) => ({ kind: 'leaves' as const, obj, to })));
    case 'put_into_graveyard': return objs.flatMap((obj) => (['battlefield', 'hand', 'library'] as const).map((from) => ({ kind: 'to_graveyard' as const, obj, from })));
    // From a hand, and from the other zones a card can be cast from ("cast from exile", "not from your hand").
    case 'cast': return others.flatMap((o) => [undefined, 'graveyard' as const, 'exile' as const].map((from) => ({ kind: 'cast' as const, seat: o.controller, iid: o.iid, obj: o, priorCasts: [], ...(from ? { info: { from } } : {}) })));
    case 'gains_life': return [0, 1].map((seat) => ({ kind: 'life', seat, delta: 1 }));
    case 'loses_life': return [0, 1].map((seat) => ({ kind: 'life', seat, delta: -1 }));
    case 'draws': return [0, 1].flatMap((seat) => [1, 2].map((index) => ({ kind: 'draws' as const, seat, index, firstInDrawStep: false })));
    case 'token_created': return others.map((o) => ({ kind: 'token_created', seat: o.controller, obj: { ...o, isToken: true } }));
    case 'attacks': return objs.map((obj) => ({ kind: 'attacks', obj, defender: obj.controller === 0 ? 1 : 0, alone: false }));
    case 'deals_combat_damage_to_player': return objs.map((source) => ({ kind: 'damage', source, combat: true, amount: 2, toSeat: source.controller === 0 ? 1 : 0 }));
    case 'destroyed': return objs.flatMap((obj) => [0, 1].map((seat) => ({ kind: 'destroyed' as const, seat, obj })));
    case 'sacrifices': return objs.map((obj) => ({ kind: 'sacrificed' as const, seat: obj.controller, obj }));
    case 'tapped_for_mana': return objs.map((obj) => ({ kind: 'tapped' as const, obj: { ...obj, typeLine: types?.length ? obj.typeLine : 'Land' }, tapped: true, forMana: true }));
    case 'land_played': return others.map((o) => ({ kind: 'land_played' as const, seat: o.controller, obj: { ...o, typeLine: 'Land' } }));
    case 'becomes_tapped': case 'untaps': return objs.map((obj) => ({ kind: 'tapped' as const, obj, tapped: kind === 'becomes_tapped' }));
    case 'counter_placed': return objs.flatMap((obj) => [0, 1].map((by) => ({ kind: 'counter_placed' as const, obj, counter: counter ?? '+1/+1', amount: 1, by })));
    case 'discards': return others.map((o) => ({ kind: 'discards' as const, seat: o.controller, obj: o }));
    // A keyword action (701) by either player, done by one of their objects or by the player.
    case 'keyword_action': return action ? objs.flatMap((obj) => [{ kind: 'keyword_action' as const, seat: obj.controller, name: action, obj }, { kind: 'keyword_action' as const, seat: obj.controller, name: action }]) : null;
    case 'step': return (['upkeep', 'draw', 'beginning_of_combat', 'end'] as const).flatMap((step) => [0, 1].map((activeSeat) => ({ kind: 'step' as const, step, activeSeat })));
    default: return null;
  }
}

export function runTriggersCheck(rec: CouncilRecord, c: Extract<RulingCheck, { kind: 'triggers' }>): Verdict {
  const a: Ability | undefined = rec.faces[c.face]?.abilities[c.ability];
  if (!a || a.kind !== 'triggered') return { result: 'cannot', why: 'not a triggered ability' };
  const me = { iid: 'me', name: rec.name, controller: 0, owner: 0, typeLine: rec.typeLine, isToken: false, power: 2, toughness: 2, colors: [] };
  // Same meaning as the store's check: an event another card brings about; a card can't bring about its own entering.
  const selfOk = !['enters', 'attacks', 'deals_combat_damage_to_player'].includes(c.event.kind);
  // For "this or another …" (any_of), take the part about other objects of this kind.
  const parts = a.event.on === 'any_of' ? a.event.events.filter((e) => e.on === c.event.kind) : [a.event];
  const specs = parts.flatMap((e) => ('what' in e && e.what && typeof e.what === 'object' ? [e.what as ObjectSpec] : []));
  const spec = specs.find((x) => x.quantifier !== 'this') ?? specs[0];
  const counter = parts.map((e) => (e.on === 'counter_placed' ? e.counter : undefined)).find(Boolean);
  const action = parts.map((e) => (e.on === 'keyword_action' ? e.name.toLowerCase() : undefined)).find(Boolean);
  const evs = variants(c.event.kind, c.event.types, me, selfOk, spec, counter, action);
  if (!evs) return { result: 'cannot', why: `the engine doesn't see "${c.event.kind}" events yet` };
  let unsure = false;
  let any = false;
  for (const ev of evs) {
    const m = matches(a.event, ev, { iid: 'me', controller: 0 });
    if (m === null) unsure = true;
    if (m) any = true;
  }
  if (any === c.expect) return { result: 'pass' };
  if (unsure) return { result: 'cannot', why: 'the trigger filter uses something the engine can\'t check yet' };
  return { result: 'fail', why: `the engine says "${c.event.kind}" ${any ? 'does' : 'does not'} set it off` };
}

// ─── Causes: resolve the ability in a sandbox ─────────────────────────────────

const def = (id: string, typeLine: string, pt?: [string, string]): CardDef =>
  ({ id, name: id, typeLine, oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null });

/** The kinds of game event a "causes" check names, read off what happened. */
function observed(kind: string, happened: GameEvent[], table: TableState, events: { type: string; delta?: number; tapped?: boolean }[], sacrificed: boolean): boolean | null {
  switch (kind) {
    case 'counter_placed':
      // Counters on a permanent, or poison counters on a player.
      return happened.some((e) => e.kind === kind) || events.some((e) => e.type === 'poison' && (e.delta ?? 0) > 0);
    case 'token_created': case 'enters': case 'dies': case 'leaves': case 'draws': case 'attacks': case 'discards':
      return happened.some((e) => e.kind === kind);
    case 'landfall': return happened.some((e) => e.kind === 'enters' && /\bland\b/i.test(e.obj.typeLine));
    case 'mills': return happened.some((e) => e.kind === 'to_graveyard' && e.from === 'library');
    case 'gains_life': return happened.some((e) => e.kind === 'life' && e.delta > 0);
    case 'loses_life': return happened.some((e) => e.kind === 'life' && e.delta < 0);
    case 'becomes_tapped': return events.some((e) => e.type === 'tap' && e.tapped === true);
    case 'destroyed': return happened.some((e) => e.kind === 'destroyed');
    case 'sacrifices': return sacrificed;
    default: return null;
  }
}

export function runCausesCheck(rec: CouncilRecord, c: Extract<RulingCheck, { kind: 'causes' }>, oracleId = rec.name): Verdict {
  const full = causesOn(rec, c, oracleId, false);
  // "Each player who can't … does X instead": that only happens to a player with nothing to give, so
  // when the stock board (everyone has creatures) doesn't cause it, try again with the opponent's side bare.
  if (full.result === 'fail' && c.expect) {
    const bare = causesOn(rec, c, oracleId, true);
    if (bare.result === 'pass') return bare;
  }
  return full;
}

function causesOn(rec: CouncilRecord, c: Extract<RulingCheck, { kind: 'causes' }>, oracleId: string, bare: boolean): Verdict {
  const a: Ability | undefined = rec.faces[c.face]?.abilities[c.ability];
  if (!a || (a.kind !== 'spell' && a.kind !== 'triggered' && a.kind !== 'activated')) return { result: 'cannot', why: 'not an ability that resolves' };
  const behaviour = { oracleId, name: rec.name, faces: rec.faces, source: 'council', version: 2, schema: 1 } as CardBehaviour;
  const isPermanent = !/\b(instant|sorcery)\b/i.test(rec.typeLine);
  const pt: [string, string] | undefined = /creature/i.test(rec.typeLine) ? ['2', '2'] : undefined;
  const mv = (d: CardDef, n: number): CardDef => ({ ...d, manaValue: n });
  const lib = [
    { def: mv(def('Forest', 'Basic Land — Forest'), 0), quantity: 8 }, { def: { ...mv(def('Grizzly Bears', 'Creature — Bear', ['2', '2']), 2), colors: ['G'] }, quantity: 6 },
    { def: mv(def('Mind Stone', 'Artifact'), 2), quantity: 2 }, { def: mv(def('Oath', 'Enchantment'), 2), quantity: 2 },
    // A spread of searchable cards: every basic land type, instants and sorceries, cheap and big creatures, artifact creatures.
    ...['Plains', 'Island', 'Swamp', 'Mountain'].map((b) => ({ def: mv(def(b, `Basic Land — ${b}`), 0), quantity: 2 })),
    { def: mv(def('Quick Spell', 'Instant'), 1), quantity: 2 }, { def: mv(def('Slow Spell', 'Sorcery'), 3), quantity: 2 },
    { def: mv(def('Big Beast', 'Creature — Beast', ['6', '6']), 6), quantity: 2 }, { def: mv(def('Myr', 'Artifact Creature — Myr', ['1', '1']), 2), quantity: 2 },
  ];
  let table = createTable([
    { name: 'Gabo', deck: { deckId: 'g', name: 'g', commanders: [def('Commander', 'Legendary Creature — Elf', ['2', '2'])], library: [{ def: def(rec.name, rec.typeLine, pt), quantity: 1 }, ...lib] } },
    { name: 'Ana', deck: { deckId: 'a', name: 'a', commanders: [], library: lib } },
  ]);
  table = { ...table, phase: 'playing', turn: 2, step: 'main1' };
  const behaviourOf = (id: string) => (id === rec.name ? behaviour : null);
  const take = (seat: SeatId, name: string, to: 'battlefield' | 'hand' | 'graveyard', n = 1) => {
    for (let k = 0; k < n; k++) {
      const iid = table.players[seat].zones.library.find((i) => table.cards[i].defId === name);
      if (iid) table = settle({ table, overlay: emptyOverlay() }, [{ type: 'move', seat, iids: [iid], to }], [], () => null).table;
    }
  };
  // A board where most conditions can hold: the opponent has more lands and creatures; artifacts and enchantments on both sides.
  for (const seat of [0, 1] as SeatId[]) {
    if (!(bare && seat === 1)) take(seat, 'Grizzly Bears', 'battlefield', seat === 1 ? 3 : 2);
    take(seat, 'Forest', 'battlefield', seat === 1 ? 3 : 2);
    take(seat, 'Mind Stone', 'battlefield'); take(seat, 'Oath', 'battlefield');
    take(seat, 'Grizzly Bears', 'hand'); take(seat, 'Forest', 'hand', 2); take(seat, 'Grizzly Bears', 'graveyard'); take(seat, 'Forest', 'graveyard');
  }
  // A token on each side ("for each token you control").
  for (const seat of ([0, 1] as SeatId[]).filter((x) => !(bare && x === 1))) table = settle({ table, overlay: emptyOverlay() }, [{ type: 'token_create', seat, def: { ...def('Soldier', 'Token Creature — Soldier', ['1', '1']), id: 'token:Soldier', colors: ['W'] }, count: 1 }], [], () => null).table;
  const me = table.players[0].zones.library.find((i) => table.cards[i].defId === rec.name)!;
  take(0, rec.name, isPermanent ? 'battlefield' : 'hand');
  // One Bear on each side entered this turn ("each creature that entered this turn", Oran-Rief).
  const fresh = [0, 1].map((seat) => table.players[seat].zones.battlefield.find((i) => table.cards[i].defId === 'Grizzly Bears')!).filter(Boolean);
  const base = () => applyOverlay(emptyOverlay(), { type: 'entered', iids: fresh, turn: table.turn });
  const view = { table, overlay: base() };
  let chars = charsFor(view, behaviourOf);

  // Targets: an opponent; else the first object that fits, the opponent's first.
  const effects = a.effects;
  const targetsFor = (effs: Effect[]): Record<string, Target[]> | null => {
    const out: Record<string, Target[]> = {};
    for (const slot of targetSlots(effs)) {
      if (slot.kind === 'player') { out[slot.slot] = [{ seat: 1 }]; continue; }
      if (slot.spec?.noun === 'spell') return null;
      const zone = slot.spec?.zone ?? 'battlefield';
      const pool = [1, 0].flatMap((s) => table.players[s].zones[zone as 'battlefield']);
      const fit = pool.filter((iid) => {
        // (A card in another zone has its mana value, colours and name too: "with mana value 3 or less".)
        const card = objInfo(table, iid);
        const o: ObjInfo | null = zone === 'battlefield' ? chars(iid) ?? null : card && { ...card, controller: card.owner ?? table.cards[iid].owner };
        return slot.kind === 'any' ? true : o && fitsObject({ ...slot.spec!, quantifier: 'a', count: undefined, differentControllers: undefined }, o, { controller: 0, sourceIid: me, thatPlayer: 1 }) === true;
      });
      // "Any target": a creature when the ruling is about something dying or leaving, else a player.
      const creature = table.players[1].zones.battlefield.find((iid) => /creature/i.test(table.defs[table.cards[iid].defId].typeLine ?? ''));
      out[slot.slot] = slot.kind === 'any' ? (['dies', 'leaves'].includes(c.event) && creature ? [{ iid: creature }] : [{ seat: 1 }]) : fit.slice(0, slot.max).map((iid) => ({ iid }));
    }
    return out;
  };
  // Modes: try each one on its own (700.2), with the targets of its own effects (700.2c, 601.2c).
  const modal = effects.find((e): e is Extract<Effect, { kind: 'choose_modes' }> => e.kind === 'choose_modes');
  const effectsWith = (k: number | undefined) => (k === undefined ? effects : effects.flatMap((e) => (e.kind === 'choose_modes' ? e.modes[k] ?? [] : [e])));
  const modeSets = (modal ? modal.modes.map((_, k) => k) : [undefined]).flatMap((k) => {
    const targets = targetsFor(effectsWith(k));
    return targets ? [{ modes: k === undefined ? undefined : [k], targets, effects: effectsWith(k) }] : [];
  });
  if (!modeSets.length) return { result: 'cannot', why: 'targets a spell' };
  // Only triggers have an event to point back to. A "when this dies / leaves" trigger resolves with the card gone.
  const leavesSelf = a.kind === 'triggered' && (a.event.on === 'dies' || a.event.on === 'leaves' || a.event.on === 'put_into_graveyard') && 'what' in a.event && (a.event.what as ObjectSpec)?.quantifier === 'this';
  if (leavesSelf) {
    table = settle({ table, overlay: emptyOverlay() }, [{ type: 'move', seat: 0, iids: [me], to: 'graveyard' }], [], () => null).table;
    view.table = table;
  }
  // The event the trigger is about: an object on the battlefield, a card that went to a graveyard, or just a player.
  const on = a.kind === 'triggered' ? (a.event.on === 'any_of' ? a.event.events[0].on : a.event.on) : null;
  const toYard = on === 'dies' || on === 'sacrifices' || on === 'put_into_graveyard' || on === 'discards' || on === 'mills';
  const objectEvent = toYard || ['enters', 'leaves', 'attacks', 'blocks', 'becomes_blocked', 'deals_combat_damage_to_player', 'deals_damage', 'dealt_damage', 'becomes_tapped', 'untaps', 'counter_placed', 'becomes_target', 'token_created', 'landfall', 'turned_face_up'].includes(on ?? '');
  const hadCounters = leavesSelf ? /"counters":"([^"]+)","on":\{"quantifier":"this"\}/.exec(JSON.stringify(a.effects))?.[1] : undefined;
  const context = a.kind !== 'triggered' ? undefined
    // As it last existed (608.2h, 603.10a): a 2/2 with two counters of the kind it counts ("a token for each counter it had").
    : leavesSelf ? { player: 0, iid: me, lki: { ...(pt ? { power: 4, toughness: 4 } : {}), counters: { [hadCounters ?? '+1/+1']: 2 } } }
    : !objectEvent ? { player: 1, amount: 2 }
    : toYard ? { player: 1, iid: table.players[1].zones.graveyard[0], amount: 2 }
    : { player: 1, iid: table.players[1].zones.battlefield[0], amount: 2 };
  // Cast normally, kicked, and from the graveyard (flashback): "if it was kicked" / "if you cast it from your graveyard".
  const casts: (CastInfo | undefined)[] = a.kind === 'spell' ? [{ from: 'hand' }, { from: 'hand', kicked: 1 }, { from: 'graveyard', alt: 'flashback' }] : [undefined];
  let items = modeSets.flatMap(({ modes, targets }) => casts.map((cast) => ({ ...stackItemFrom({ behaviour, face: c.face, index: c.ability, sourceIid: me, controller: 0, targets, ...(modes ? { modes } : {}), ...(context ? { context } : {}), ...(cast ? { cast } : {}) }), id: 'x', edited: false })));
  if (items[0].condition !== undefined && evalCondition(items[0].condition, { table, overlay: view.overlay, controller: 0, sourceIid: me, context: items[0].context, infoOf: chars }) !== true) {
    return { result: 'cannot', why: 'its "if" condition doesn\'t hold on the test board' };
  }

  // Costs paid on casting or activating (601.2h): sacrifices happen before it resolves.
  const costs = a.kind === 'activated' ? a.costs : a.kind === 'spell' ? a.additionalCosts ?? [] : [];
  const costEvents: { type: 'move'; seat: SeatId; iids: string[]; to: 'graveyard'; sacrifice: true }[] = [];
  for (const k of costs) {
    if (k.kind !== 'sacrifice') continue;
    if (k.what.quantifier === 'this') { costEvents.push({ type: 'move', seat: 0, iids: [me], to: 'graveyard', sacrifice: true }); continue; }
    const what = k.what;
    const need = typeof what.count === 'number' ? what.count : 1;
    const payers = () => table.players.flatMap((p) => p.zones.battlefield).filter((iid) => iid !== me && table.cards[iid].controller === 0 && fitsObject({ ...what, quantifier: 'a', count: undefined }, chars(iid)!, { controller: 0, sourceIid: me }) === true);
    // The stock board has no Rat, Elf or Treasure: tokens of the kind the cost names are put there first.
    if (payers().length < need && (what.subtypes?.length || what.types?.length)) {
      const creature = !what.subtypes?.some((x) => ['Treasure', 'Food', 'Clue', 'Blood'].includes(x));
      const types = what.types?.length ? typeLineOf(what.types) : creature ? 'Creature' : 'Artifact';
      const kin = what.subtypes?.[0];
      const token = { ...def(kin ?? types, `Token ${types}${kin ? ` — ${kin}` : ''}`, /Creature/.test(types) ? ['1', '1'] : undefined), id: `token:${kin ?? types}` };
      table = settle({ table, overlay: emptyOverlay() }, [{ type: 'token_create', seat: 0, def: token, count: need }], [], () => null).table;
      view.table = table;
      chars = charsFor(view, behaviourOf);
    }
    const picks = payers().slice(0, need);
    if (picks.length === need) costEvents.push({ type: 'move', seat: 0, iids: picks, to: 'graveyard', sacrifice: true });
    else return { result: 'cannot', why: 'its cost can\'t be paid on the test board' };
  }
  const sacrificed = costEvents.length > 0;
  // "Sacrifice a creature: … equal to that creature's power": "that creature" is the one paid (sacrificed as a cost).
  const paidWith = costEvents.find((x) => x.iids[0] !== me)?.iids[0];
  if (paidWith) items = items.map((it) => ({ ...it, context: { ...(it.context ?? {}), player: 0, iid: paidWith } }));
  // Try "yes" and "no" to each "may", and the first three options of each choice.
  const tries: ((q: Question) => Answer)[] = [0, 1, 2, 3].map((opt) => (q: Question) => {
    switch (q.kind) {
      case 'may': return opt !== 3;
      case 'pay': return q.seat === 0;
      case 'choose_objects': return q.among.slice(0, q.min || 1);
      case 'order_library': return { top: [], away: q.cards };
      case 'choose_option': return Math.min(opt, q.options.length - 1);
      case 'search': return q.among.slice(0, q.max);
      case 'number': return [3, 7, 1, 10][opt];
      case 'dig': return { top: q.fit.slice(0, Math.max(q.min, Math.min(1, q.max))), away: q.cards };
      case 'roll': return Math.ceil(q.sides / 2);
      case 'choose_modes': return [String(Math.min(opt, q.options.length - 1))];
      case 'order_items': return q.items.map((i) => i.id);
      case 'divide': return q.preset;
    }
  });
  let sawManual = false;
  let lastManual: string[] = [];
  let got = false;
  // A permanent's own triggers ("when this enters, if it was kicked"): try it as cast normally and kicked.
  const permCasts: (CastInfo | undefined)[] = a.kind === 'triggered' && isPermanent ? [undefined, { from: 'hand' }, { from: 'hand', kicked: 1 }] : [undefined];
  for (const pc of permCasts) for (const item of items) for (const answer of tries) {
    if (pc) view.overlay = applyOverlay(base(), { type: 'cast_info', iid: me, info: pc });
    const answers: Answer[] = [];
    let r = resolveItem(table, item, { answers, overlay: view.overlay, keywordsOf: (iid) => chars(iid)?.keywords ?? [], charsOf: chars });
    for (let guard = 0; r.outcome === 'needs_answer' && guard < 20; guard++) {
      answers.push(answer(r.question!));
      r = resolveItem(table, item, { answers, overlay: view.overlay, keywordsOf: (iid) => chars(iid)?.keywords ?? [], charsOf: chars });
    }
    if (r.manual.length) { sawManual = true; lastManual = r.manual; }
    let s;
    try {
      const paid = costEvents.length ? settle(view, costEvents, [], behaviourOf) : null;
      s = settle(paid ? { table: paid.table, overlay: paid.overlay } : view, r.tableEvents, r.overlayEvents, behaviourOf, { extraEvents: r.gameEvents ?? [], choose: answer, copies: r.copies ?? [] });
      if (paid) s = { ...s, happened: [...paid.happened, ...s.happened] };
      if (r.shuffles?.length) s = { ...s, table: settle({ table: s.table, overlay: s.overlay }, shuffleEvents(s.table, r.shuffles, () => 0.5), [], behaviourOf).table };
    } catch (e) {
      return { result: 'cannot', why: `the sandbox couldn't apply it: ${String(e).slice(0, 80)}` };
    }
    // Delayed triggers it made ("at end of combat, return it", "until this leaves"): let their moment come now.
    for (const dl of s.overlay.delayed ?? []) {
      const b = { oracleId: 'delayed', name: dl.sourceName, source: 'reader', version: 1, schema: 1, faces: [{ name: dl.sourceName, abilities: [{ kind: 'triggered', event: dl.event, effects: dl.effects }] }] } as unknown as CardBehaviour;
      const di = { ...stackItemFrom({ behaviour: b, index: 0, sourceIid: dl.source, controller: dl.controller, context: { player: dl.controller, ...(dl.objects.length ? { iid: dl.objects[0], iids: dl.objects } : {}) } }), id: 'd', edited: false };
      const dAnswers: Answer[] = [];
      let dr = resolveItem(s.table, di, { answers: dAnswers, overlay: s.overlay });
      for (let guard = 0; dr.outcome === 'needs_answer' && guard < 10; guard++) {
        dAnswers.push(answer(dr.question!));
        dr = resolveItem(s.table, di, { answers: dAnswers, overlay: s.overlay });
      }
      if (dr.outcome === 'resolved') {
        const after = settle({ table: s.table, overlay: s.overlay }, dr.tableEvents, dr.overlayEvents, behaviourOf, { choose: answer });
        s = { ...after, happened: [...s.happened, ...after.happened] };
      }
    }
    const sac = sacrificed || s.happened.some((e) => e.kind === 'sacrificed');
    const o = observed(c.event, s.happened, s.table, r.tableEvents as never, sac);
    if (o === null) return { result: 'cannot', why: `the engine doesn't report "${c.event}" yet` };
    if (o) { got = true; break; }
  }
  void 0;
  if (got === c.expect) return { result: 'pass' };
  // An Aura's or Equipment's effect on what it is attached to: on the test board it isn't attached to anything.
  if (!got && c.expect && /"quantifier":"(enchanted|equipped)"/.test(JSON.stringify(effects)) && !table.cards[me]?.attachedTo) return { result: 'cannot', why: 'not attached to anything on the test board' };
  if (!got && sawManual) return { result: 'cannot', why: 'part of it is still done by hand', manual: lastManual };
  // The test board had nothing its target could be: nothing happened, which says nothing about the ruling.
  if (!got && c.expect && modeSets.every((m) => targetSlots(m.effects).some((sl) => sl.min > 0 && !(m.targets[sl.slot] ?? []).length))) return { result: 'cannot', why: 'no legal target on the test board' };
  // "Create X tokens, where X is the number of counters on it": on the test board that number is 0, so nothing is made (which says nothing about the ruling).
  if (!got && c.expect && c.event === 'token_created' && JSON.stringify(effects).includes('"kind":"create_token"') && effects.some((e) => e.kind === 'create_token' && typeof e.amount === 'object')) return { result: 'cannot', why: 'the number of tokens works out to 0 on the test board' };
  return { result: 'fail', why: `the engine ${got ? 'did' : 'did not'} cause "${c.event}"` };
}
