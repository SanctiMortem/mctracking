/**
 * The Ring (701.54): the emblem a player gets the first time the Ring tempts them. How many times it has tempted
 * them is kept in the rules overlay (`ringTempted`), and their Ring-bearer is a designation on the permanent
 * (`chosen.ringBearer`, 701.54b), which ends when another player gains control of it (game/core.ts).
 */
import { customTokenDef } from '@/game/actions';
import type { CardDef, SeatId, TableState } from '@/game/types';
import type { Ability, Condition, ObjectSpec } from '../behaviour/types';

export const RING_ACTION = 'the ring tempts you';
const NAME = 'The Ring';
const BEARER: ObjectSpec = { quantifier: 'a', noun: 'permanent', is: ['ring_bearer'], controller: 'you' };
const BEARERS: ObjectSpec = { ...BEARER, quantifier: 'each' };
const from = (atLeast: number): Condition => ({ kind: 'ring_tempted', atLeast });

/** 701.54c: what the emblem has, each part from the second, third and fourth time on. */
const ABILITIES: Ability[] = [
  { kind: 'static', zone: 'command', effect: { kind: 'add_types', what: BEARERS, supertypes: ['legendary'], layer: '4' } },
  { kind: 'static', zone: 'command', effect: { kind: 'cant', what: BEARERS, action: 'be_blocked', by: { quantifier: 'each', types: ['creature'], stat: { stat: 'power', op: '>', value: { stat: 'power', of: { quantifier: 'that' } } } } } },
  { kind: 'triggered', zone: 'command', event: { on: 'attacks', what: BEARER }, condition: from(2), effects: [{ kind: 'draw', who: 'you', amount: 1 }, { kind: 'discard', who: 'you', amount: 1 }] },
  { kind: 'triggered', zone: 'command', event: { on: 'becomes_blocked', what: BEARER, by: { quantifier: 'a', types: ['creature'] } }, condition: from(3),
    effects: [{ kind: 'delayed', event: { on: 'step', step: 'end_combat', whose: 'next' }, effects: [{ kind: 'sacrifice', who: 'its_controller', what: { quantifier: 'that' } }] }] },
  { kind: 'triggered', zone: 'command', event: { on: 'deals_combat_damage_to_player', what: BEARER }, condition: from(4), effects: [{ kind: 'lose_life', who: 'each_opponent', amount: 3 }] },
];

export const ringEmblem = (): CardDef => ({ ...customTokenDef({ name: NAME, typeLine: 'Emblem', abilities: ABILITIES }), power: null, toughness: null });
/** This player's emblem named The Ring, if they have it. */
export const ringOf = (t: TableState, seat: SeatId): string | null =>
  t.players[seat]?.zones.command.find((iid) => { const d = t.defs[t.cards[iid]?.defId ?? '']; return !!d && d.name === NAME && d.typeLine === 'Emblem'; }) ?? null;
/** This player's Ring-bearer (701.54e), or null. */
export const bearerOf = (t: TableState, seat: SeatId): string | null =>
  t.players.flatMap((p) => p.zones.battlefield).find((iid) => t.cards[iid]?.controller === seat && !!t.cards[iid].chosen?.ringBearer) ?? null;
