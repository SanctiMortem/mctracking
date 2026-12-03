/**
 * Turning a stack item into what actually happens at the table.
 *
 *   targetSlots(effects)       which choices an item needs ("t0: target creature")
 *   stackItemFrom(...)         a StackItem from a card's behaviour record
 *   resolveItem(table, item)   the TableEvents its effects produce, after re-checking
 *                              targets (608.2b), plus anything left for players to do by hand
 *
 * Pure: reads `TableState`, returns events. Nothing is applied here.
 * Rule of the house: anything we can't do exactly goes to `manual`, with a
 * plain-language instruction, never a guess.
 */
import { customTokenDef } from '@/game/actions';
import type { SeatId, TableEvent, TableState, ZoneId } from '@/game/types';
import type { Ability, CardBehaviour, Effect, ObjectSpec, Who } from '../behaviour/types';
import type { NewItem, StackEvent, StackItem, StackItemKind, Target } from './stack';

// ─── Target slots ─────────────────────────────────────────────────────────────

export interface TargetSlot {
  slot: string;
  effectIndex: number;
  kind: 'object' | 'player' | 'any';
  spec?: ObjectSpec;
  min: number;
  max: number;
}

const TARGETED_OBJECT = new Set(['target', 'up_to_target', 'another_target']);

function objectOf(e: Effect): ObjectSpec | null {
  if ('what' in e && e.what && typeof e.what === 'object') return e.what as ObjectSpec;
  if (e.kind === 'damage' && typeof e.to === 'object') return e.to;
  return null;
}

function whoOf(e: Effect): Who | 'any_target' | null {
  if (e.kind === 'damage' && typeof e.to === 'string') return e.to;
  if ('who' in e) return e.who;
  return null;
}

/** The choices an item needs, one slot per targeted effect, in text order. */
export function targetSlots(effects: Effect[]): TargetSlot[] {
  const out: TargetSlot[] = [];
  effects.forEach((e, i) => {
    const o = objectOf(e);
    if (o && TARGETED_OBJECT.has(o.quantifier)) {
      const n = typeof o.count === 'number' ? o.count : 1;
      out.push({ slot: `t${i}`, effectIndex: i, kind: 'object', spec: o, min: o.quantifier === 'up_to_target' ? 0 : n, max: n });
    }
    const w = whoOf(e);
    if (w === 'target_player' || w === 'target_opponent') out.push({ slot: `p${i}`, effectIndex: i, kind: 'player', min: 1, max: 1 });
    if (w === 'any_target') out.push({ slot: `t${i}`, effectIndex: i, kind: 'any', min: 1, max: 1 });
  });
  return out;
}

/** A stack item from one ability of a card's behaviour record. */
export function stackItemFrom(input: {
  behaviour: CardBehaviour;
  face?: number;
  index: number;
  sourceIid: string | null;
  controller: SeatId;
  targets?: Record<string, Target[]>;
  /** For modal abilities: the chosen mode numbers. */
  modes?: number[];
  describeTargets?: (t: Target) => string;
}): NewItem {
  const face = input.face ?? 0;
  const ability: Ability | undefined = input.behaviour.faces[face]?.abilities[input.index];
  if (!ability) throw new Error(`${input.behaviour.name} has no ability ${face}:${input.index}`);
  const kind: StackItemKind =
    ability.kind === 'spell' ? 'spell' : ability.kind === 'activated' ? 'activated' : ability.kind === 'triggered' ? 'triggered' : 'manual';
  let effects: Effect[] =
    ability.kind === 'spell' || ability.kind === 'activated' || ability.kind === 'triggered'
      ? ability.effects
      : [{ kind: 'unparsed', text: JSON.stringify(ability) }];
  // Modes are chosen when the item is put on the stack (700.2a); keep only the chosen ones.
  effects = effects.flatMap((e) =>
    e.kind === 'choose_modes' ? (input.modes ?? []).flatMap((m) => e.modes[m] ?? []) : [e],
  );
  const targets = input.targets ?? {};
  const name = input.behaviour.faces[face]?.name ?? input.behaviour.name;
  const desc = input.describeTargets;
  const tText = desc ? Object.values(targets).flat().map(desc).join(', ') : '';
  return {
    kind,
    controller: input.controller,
    source: { iid: input.sourceIid, oracleId: input.behaviour.oracleId, name },
    ability: { face, index: input.index },
    effects,
    targets,
    text: `${name}${kind === 'triggered' ? ' (trigger)' : kind === 'activated' ? ' (ability)' : ''}${tText ? ` → ${tText}` : ''}`,
    origin: 'engine',
  };
}

// ─── Resolution ───────────────────────────────────────────────────────────────

export interface ResolveContext {
  /** Seats still in the game. Default: every seat. */
  live?: SeatId[];
  /** Keywords a permanent has right now (for indestructible). Without it, "destroy each…" stays manual. */
  keywordsOf?: (iid: string) => string[];
  /** Ids of items still on the stack, for counterspell targets. */
  onStack?: string[];
}

export interface Resolution {
  outcome: 'resolved' | 'fizzled';
  /** Apply these with game/core, in order. */
  tableEvents: TableEvent[];
  /** Stack events the effects cause (countering another item). */
  stackEvents: StackEvent[];
  /** What players must do by hand, in plain language. */
  manual: string[];
}

function zoneOf(table: TableState, iid: string): { seat: SeatId; zone: ZoneId } | null {
  for (const p of table.players) {
    for (const z of Object.keys(p.zones) as ZoneId[]) if (p.zones[z].includes(iid)) return { seat: p.seat, zone: z };
  }
  return null;
}

function typeLineOf(table: TableState, iid: string): string {
  const c = table.cards[iid];
  const d = c && table.defs[c.defId];
  if (!c || !d || c.faceDown) return '';
  return d.faces?.[c.faceIndex]?.typeLine ?? d.typeLine ?? '';
}

function fitsSpec(table: TableState, iid: string, spec: ObjectSpec, controller: SeatId): boolean {
  const where = zoneOf(table, iid);
  if (!where || where.zone !== (spec.zone ?? 'battlefield')) return false;
  const front = typeLineOf(table, iid).split(' — ')[0].toLowerCase();
  const has = (t: string) => new RegExp(`\\b${t}\\b`).test(front);
  if (spec.types && !spec.types.every(has)) return false;
  if (spec.anyTypes && !spec.anyTypes.some(has)) return false;
  if (spec.notTypes && spec.notTypes.some(has)) return false;
  const cardController = table.cards[iid].controller;
  if (spec.controller === 'you' && cardController !== controller) return false;
  if (spec.controller === 'opponent' && cardController === controller) return false;
  return true;
}

/**
 * Is a chosen target still legal (608.2b)? An object must still be in the
 * zone and still fit the description (a card that changed zones has a new
 * identity in Phase 2, and here it's simply not where it was). A player must
 * still be in the game.
 */
export function targetLegal(
  table: TableState, item: StackItem, slot: TargetSlot, t: Target, live: SeatId[], onStack: string[] = [],
): boolean {
  if ('stackId' in t) return slot.kind === 'object' && slot.spec?.noun === 'spell' && onStack.includes(t.stackId);
  if (slot.spec?.noun === 'spell') return false;
  if ('seat' in t) {
    if (!live.includes(t.seat)) return false;
    if (slot.kind === 'object') return false;
    const e = item.effects[slot.effectIndex];
    return !(whoOf(e) === 'target_opponent' && t.seat === item.controller);
  }
  if (slot.kind === 'player') return false;
  if (slot.kind === 'any') {
    if (!('iid' in t)) return false;
    const tl = typeLineOf(table, t.iid).toLowerCase();
    return zoneOf(table, t.iid)?.zone === 'battlefield' && /\b(creature|planeswalker|battle)\b/.test(tl);
  }
  return 'iid' in t && fitsSpec(table, t.iid, slot.spec!, item.controller);
}

function signed(a: unknown): string {
  return typeof a === 'number' ? (a >= 0 ? `+${a}` : `${a}`) : `+${String(a)}`;
}

function amountOf(a: unknown): number | null {
  return typeof a === 'number' ? a : null;
}

export function resolveItem(table: TableState, item: StackItem, ctx: ResolveContext = {}): Resolution {
  const live = ctx.live ?? table.players.map((p) => p.seat);
  const slots = targetSlots(item.effects);
  const legal: Record<string, Target[]> = {};
  for (const s of slots) legal[s.slot] = (item.targets[s.slot] ?? []).filter((t) => targetLegal(table, item, s, t, live, ctx.onStack ?? []));

  // 608.2b: if every target is illegal, the whole thing doesn't resolve ("fizzles").
  const chosen = slots.flatMap((s) => item.targets[s.slot] ?? []);
  if (chosen.length > 0 && slots.every((s) => legal[s.slot].length === 0)) {
    return { outcome: 'fizzled', tableEvents: [], stackEvents: [], manual: [] };
  }

  const out: Resolution = { outcome: 'resolved', tableEvents: [], stackEvents: [], manual: [] };
  const me = item.controller;
  const opponents = live.filter((x) => x !== me);
  const manual = (why: string) => out.manual.push(`${item.source.name}: ${why}`);

  const players = (w: Who, i: number): SeatId[] | null => {
    switch (w) {
      case 'you': return [me];
      case 'each_opponent': return opponents;
      case 'each_player': return live;
      case 'target_player':
      case 'target_opponent': return (legal[`p${i}`] ?? []).flatMap((t) => ('seat' in t ? [t.seat] : []));
      case 'controller_of_target': {
        const firstObject = slots.find((s) => s.kind !== 'player');
        const t = firstObject && (item.targets[firstObject.slot] ?? [])[0];
        return t && 'iid' in t && table.cards[t.iid] ? [table.cards[t.iid].controller] : null;
      }
      default: return null;
    }
  };
  /** Objects an effect acts on: chosen targets, "this", or every matching permanent. */
  const objects = (spec: ObjectSpec, i: number): string[] | null => {
    if (TARGETED_OBJECT.has(spec.quantifier)) {
      return (legal[`t${i}`] ?? []).flatMap((t) => ('iid' in t && table.cards[t.iid] ? [t.iid] : []));
    }
    if (spec.quantifier === 'this') return item.source.iid && zoneOf(table, item.source.iid)?.zone === 'battlefield' ? [item.source.iid] : [];
    if (spec.quantifier === 'each' || spec.quantifier === 'another_each') {
      return table.players.flatMap((p) => p.zones.battlefield).filter(
        (iid) => fitsSpec(table, iid, spec, me) && !(spec.quantifier === 'another_each' && iid === item.source.iid),
      );
    }
    return null; // "a creature" etc. needs a choice at resolution
  };
  const moveEach = (iids: string[], to: ZoneId) => {
    // One move per card, as its owner's action, so each lands in its owner's zone.
    for (const iid of iids) out.tableEvents.push({ type: 'move', seat: table.cards[iid].owner, iids: [iid], to });
  };

  item.effects.forEach((e, i) => {
    switch (e.kind) {
      case 'draw':
      case 'mill': {
        const who = players(e.who, i);
        const n = amountOf(e.amount);
        if (!who || n === null) return manual(`${e.kind} ${String(e.amount)} (choose who / how many)`);
        for (const seat of who) out.tableEvents.push({ type: e.kind, seat, count: n });
        return;
      }
      case 'gain_life':
      case 'lose_life': {
        const who = players(e.who, i);
        const n = amountOf(e.amount);
        if (!who || n === null) return manual(`${e.kind.replace('_', ' ')} ${String(e.amount)}`);
        for (const seat of who) out.tableEvents.push({ type: 'life', seat, delta: e.kind === 'gain_life' ? n : -n });
        return;
      }
      case 'damage': {
        const n = amountOf(e.amount);
        if (n === null) return manual(`deal ${String(e.amount)} damage`);
        const targets: Target[] =
          typeof e.to === 'string' && e.to !== 'any_target'
            ? (players(e.to, i) ?? []).map((seat) => ({ seat }))
            : legal[`t${i}`] ?? [];
        for (const t of targets) {
          if ('stackId' in t) continue;
          if ('seat' in t) out.tableEvents.push({ type: 'life', seat: t.seat, delta: -n });
          // Damage on permanents isn't tracked by the table yet.
          else manual(`deal ${n} damage to ${table.defs[table.cards[t.iid]?.defId]?.name ?? 'the target'}`);
        }
        return;
      }
      case 'destroy': {
        const iids = objects(e.what, i);
        if (iids === null) return manual('destroy (choose which)');
        if (e.what.quantifier !== 'target' && !ctx.keywordsOf) return manual('destroy each matching permanent (check indestructible)');
        const dying = iids.filter((iid) => !(ctx.keywordsOf?.(iid) ?? []).includes('indestructible'));
        moveEach(dying, 'graveyard');
        return;
      }
      case 'exile':
      case 'bounce': {
        const iids = objects(e.what, i);
        if (iids === null) return manual(`${e.kind} (choose which)`);
        if (e.kind === 'bounce' && e.to !== 'hand') return manual(`put on ${e.to.replace('_', ' ')} of library`);
        moveEach(iids, e.kind === 'exile' ? 'exile' : 'hand');
        return;
      }
      case 'tap':
      case 'untap': {
        const iids = objects(e.what, i);
        if (iids === null) return manual(`${e.kind} (choose which)`);
        if (iids.length) out.tableEvents.push({ type: 'tap', seat: me, iids, tapped: e.kind === 'tap' });
        return;
      }
      case 'add_counters': {
        const iids = objects(e.what, i);
        const n = amountOf(e.amount);
        if (iids === null || n === null) return manual(`put ${String(e.amount)} ${e.counter} counter(s)`);
        for (const iid of iids) out.tableEvents.push({ type: 'counter', seat: me, iid, kind: e.counter, delta: n });
        return;
      }
      case 'create_token': {
        const who = players(e.who, i);
        const n = amountOf(e.amount);
        if (!who || n === null) return manual(`create ${String(e.amount)} ${e.token.name} token(s)`);
        const types = e.token.types.filter((t) => t !== e.token.name);
        const def = customTokenDef({
          name: e.token.name,
          power: e.token.power ?? null,
          toughness: e.token.toughness ?? null,
          colors: (e.token.colors ?? []).map((c) => ({ white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' })[c] ?? '').filter(Boolean),
          typeLine: `Token ${types.map((t) => t[0].toUpperCase() + t.slice(1)).join(' ')} — ${e.token.name}`,
        });
        for (const seat of who) out.tableEvents.push({ type: 'token_create', seat, def, count: n });
        return;
      }
      case 'counter_spell': {
        for (const t of legal[`t${i}`] ?? []) if ('stackId' in t) out.stackEvents.push({ type: 'counter', id: t.stackId, by: me });
        return;
      }
      case 'pump':
      case 'grant':
        return manual(e.kind === 'pump' ? `${signed(e.power)}/${signed(e.toughness)} until end of turn` : `gains ${e.keywords.join(', ')} until end of turn`);
      default:
        return manual(e.kind === 'unparsed' ? e.text : e.kind.replace(/_/g, ' '));
    }
  });
  return out;
}
