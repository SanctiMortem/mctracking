/**
 * Whose number it is, when an amount is about "that" object (the one the ability triggered for, or one chosen before)
 * and the sentence speaks of another one too. "Put X counters on target creature, where X is its power" would be the
 * target's power: the amount's object is named instead ("that creature's power", "the counters the creature that left
 * had"). Where nothing else can be "it", "its power" and "counters on it" stay.
 */
import type { TableState } from '../../game/types';
import type { Amount, Effect, ObjectSpec } from '../behaviour/types';
import { objInfo, type ObjInfo } from '../engine/objects';
import type { TriggerContext } from './stack';

/** What "that" object is while the words are said: `left` when it isn't on the battlefield any more; `target`: no other object than the one the effect is about, so "its" is right. */
export interface ThatOne { left: boolean; noun: string; target?: boolean }
/** How an amount's object is named: whose power, and who has (had) the counters. */
interface Named { whose: string; has: string }

/** Nobody said what it is: an amount about "that" object alone looks back at one that left (603.10a). */
const UNTOLD: ThatOne = { left: true, noun: 'creature' };

/**
 * What an ability triggered for, as the table is now (`chars`: what a permanent is now). A spell, and an ability that
 * triggered for its own source, have no such object: "that" is the one their effect takes ("target creature … its power").
 */
export function thatOne(table: TableState, context: Pick<TriggerContext, 'iid' | 'lki'> | undefined, source: string | null | undefined, chars?: (iid: string) => ObjInfo | null): ThatOne {
  const iid = context?.iid;
  if (!iid || iid === source) return { left: false, noun: 'creature', target: true };
  const left = !table.players.some((p) => p.zones.battlefield.includes(iid));
  const line = ((left ? context?.lki : chars?.(iid)) ?? objInfo(table, iid))?.typeLine;
  return { left, noun: !line || /\bCreature\b/.test(line) ? 'creature' : 'permanent' };
}

const SENDS_AWAY = new Set(['sacrifice', 'destroy', 'exile', 'bounce', 'move', 'discard']);
/** The one kind of object a description asks for ("target creature", "a card"). */
const nounOf = (s: unknown): string | undefined => { const x = s as ObjectSpec | undefined; return x?.noun === 'permanent' || x?.noun === 'card' ? x.noun : x?.types?.length === 1 ? x.types[0] : undefined; };
/** "That" object after an instruction that chose it: gone, when the instruction sent it away. */
export const chosenOne = (e: Effect): ThatOne => ({ left: SENDS_AWAY.has(e.kind) && !(e.kind === 'move' && e.to === 'battlefield'), noun: e.kind === 'create_token' ? 'token' : nounOf('what' in e ? e.what : undefined) ?? ('what' in e && typeof e.what === 'object' ? 'permanent' : 'card') });

const isThat = (s: unknown): boolean => !!s && typeof s === 'object' && (s as ObjectSpec).quantifier === 'that';
/** Another object than "that" one, which "it" would be read as. ("Any target" may be a creature.) */
const another = (s: unknown): boolean => s === 'any_target' || (!!s && typeof s === 'object' && !Array.isArray(s) && 'quantifier' in s && !isThat(s));
const OBJECTS = ['what', 'to', 'on', 'onto'] as const;
const AMOUNTS = ['amount', 'power', 'toughness', 'value', 'counters', 'withCounters'] as const;

/** Whether an effect speaks of an object that isn't "that" one. (With a source named, the source is "it": "it deals X damage to any target, where X is its power".) */
export function speaksOfAnother(e: Effect): boolean {
  const x = e as unknown as Record<string, unknown>;
  const source = x.source as ObjectSpec | undefined;
  return !(source && typeof source === 'object' && source.quantifier !== 'this') && OBJECTS.some((k) => another(x[k]));
}

/** The effect with the objects of its amounts named, when "it" would be somebody else. */
export function namesThat(e: Effect, one: ThatOne = UNTOLD): Effect {
  const x = e as unknown as Record<string, unknown>;
  const fields = AMOUNTS.filter((k) => x[k] && typeof x[k] === 'object');
  if (!fields.length || one.target) return e;
  const name = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(name);
    if (!v || typeof v !== 'object') return v;
    const o = v as Record<string, unknown>;
    const at = 'stat' in o && 'of' in o ? 'of' : 'counters' in o && 'on' in o ? 'on' : null;
    if (at && isThat(o[at]) && !(o[at] as ObjectSpec).paid && !['spell', 'card'].includes(String((o[at] as ObjectSpec).noun))) {
      // (Only creatures have a power; the mana value may be any permanent's.)
      const noun = o.stat === 'power' || o.stat === 'toughness' ? 'creature' : nounOf(o[at]) ?? one.noun;
      const named: Named = { whose: `that ${noun}'s`, has: one.left ? `the ${noun} that left had` : `that ${noun} has` };
      return { ...o, [at]: { ...(o[at] as object), named } };
    }
    return Object.fromEntries(Object.entries(o).map(([k, y]) => [k, name(y)]));
  };
  return { ...x, ...Object.fromEntries(fields.map((k) => [k, name(x[k])])) } as unknown as Effect;
}

/** The name `namesThat` gave an amount's object. */
export const namedThat = (a: Amount & object): Named | undefined => {
  const o = a as { of?: { named?: Named }; on?: { named?: Named } };
  return o.of?.named ?? o.on?.named;
};
