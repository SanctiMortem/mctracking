/**
 * The monarch (724), the initiative (725) and dungeons (309, 701.49).
 *
 * These designations have triggered abilities of their own, which no card on the
 * battlefield carries; `inherentTriggers` finds them among the game events, the way
 * delayed triggers are found. Dungeon rooms are triggered abilities too (309.4c): moving
 * into a room (a `room` game event) triggers its ability.
 */
import type { SeatId, TableEvent, TableState } from '@/game/types';
import { readEffects } from '../behaviour/read';
import type { CardBehaviour, Effect } from '../behaviour/types';
import type { GameEvent, Triggered } from '../stack/triggers';
import DUNGEONS from '../data/dungeons.json';

export interface DungeonRoom { name: string; text: string; leadsTo: string[] }
export interface Dungeon { name: string; rooms: DungeonRoom[]; undercityOnly?: boolean }

export const dungeons = DUNGEONS as Dungeon[];
export const dungeonNamed = (name: string) => dungeons.find((d) => d.name === name) ?? null;
export const roomOf = (dungeon: string, room: string) => dungeonNamed(dungeon)?.rooms.find((r) => r.name === room) ?? null;
/** The bottommost room: it leads nowhere (309.7). */
export const isLastRoom = (dungeon: string, room: string) => roomOf(dungeon, room)?.leadsTo.length === 0;

/** A made-up card behaviour holding one triggered ability, for triggers no card carries. */
function pseudo(name: string, effects: Effect[]): CardBehaviour {
  return {
    oracleId: `inherent:${name}`, name, source: 'reader', version: 1, schema: 1,
    faces: [{ name, abilities: [{ kind: 'triggered', event: { on: 'unparsed', text: name }, effects }] }],
  } as unknown as CardBehaviour;
}

function trigger(name: string, controller: SeatId, effects: Effect[], event: GameEvent): Triggered {
  return { sourceIid: '', controller, behaviour: pseudo(name, effects), face: 0, index: 0, event, copy: 0, context: { player: controller }, caveats: [] };
}

/** Rooms whose text the reader doesn't handle yet, written out by hand. */
const ROOM_RECORDS: Record<string, Effect[]> = {
  'Fungi Cavern': [{ kind: 'pump', what: { quantifier: 'target', types: ['creature'] }, power: -4, toughness: 0, duration: 'until_your_next_turn' }],
  'Twisted Caverns': [{ kind: 'rule', rule: { kind: 'cant', what: { quantifier: 'target', types: ['creature'] }, action: 'attack' }, duration: 'until_your_next_turn' }],
  Oubliette: [
    { kind: 'discard', who: 'you', amount: 1 },
    { kind: 'sacrifice', who: 'you', what: { quantifier: 'a', types: ['creature'] } },
    { kind: 'sacrifice', who: 'you', what: { quantifier: 'a', types: ['artifact'] } },
    { kind: 'sacrifice', who: 'you', what: { quantifier: 'a', types: ['land'] } },
  ],
};

/** The ability of a dungeon room; the last room also completes the dungeon once it has resolved (704.5t). */
export function roomEffects(dungeon: string, room: string): Effect[] {
  const r = roomOf(dungeon, room);
  if (!r) return [{ kind: 'unparsed', text: `${dungeon}: ${room}` }];
  const effects = ROOM_RECORDS[r.name] ?? readEffects(r.text).effects;
  return [...effects, ...(r.leadsTo.length === 0 ? [{ kind: 'keyword_action', name: 'complete_dungeon', who: 'you' } as Effect] : [])];
}

/** Triggers of the monarch, the initiative and dungeon rooms set off by these events. */
export function inherentTriggers(table: TableState, events: GameEvent[]): Triggered[] {
  const out: Triggered[] = [];
  const venture: Effect[] = [{ kind: 'keyword_action', name: 'venture', param: 'Undercity', who: 'you' }];
  const initiativeHitBy = new Set<SeatId>();
  for (const ev of events) {
    // 724.2: "At the beginning of the monarch's end step, that player draws a card."
    if (ev.kind === 'step' && ev.step === 'end' && table.monarch === ev.activeSeat) {
      out.push(trigger('The Monarch', ev.activeSeat, [{ kind: 'draw', who: 'you', amount: 1 }], ev));
    }
    // 725.2: "At the beginning of your upkeep, venture into Undercity."
    if (ev.kind === 'step' && ev.step === 'upkeep' && table.initiative === ev.activeSeat) out.push(trigger('The Initiative', ev.activeSeat, venture, ev));
    // 725.2: "Whenever you take the initiative, venture into Undercity."
    if (ev.kind === 'keyword_action' && ev.name === 'initiative') out.push(trigger('The Initiative', ev.seat, venture, ev));
    if (ev.kind === 'damage' && ev.combat && ev.amount > 0 && ev.toSeat !== undefined) {
      // 724.2: "Whenever a creature deals combat damage to the monarch, its controller becomes the monarch."
      if (table.monarch === ev.toSeat && ev.source.controller !== ev.toSeat) {
        out.push(trigger('The Monarch', ev.source.controller, [{ kind: 'keyword_action', name: 'monarch', who: 'you' }], ev));
      }
      // 725.2: "Whenever one or more creatures a player controls deal combat damage to you, that player takes the initiative."
      if (table.initiative === ev.toSeat && ev.source.controller !== ev.toSeat && !initiativeHitBy.has(ev.source.controller)) {
        initiativeHitBy.add(ev.source.controller);
        out.push(trigger('The Initiative', ev.source.controller, [{ kind: 'keyword_action', name: 'initiative', who: 'you' }], ev));
      }
    }
    // 309.4c: a room's ability triggers when the player's marker moves into it.
    if (ev.kind === 'room') out.push(trigger(`${ev.dungeon}: ${ev.room}`, ev.seat, roomEffects(ev.dungeon, ev.room), ev));
  }
  return out;
}

/**
 * 724.4 / 725.4: if the monarch (or the player with the initiative) leaves the game, the
 * active player gets it, or the next player in turn order when the active player left too.
 */
export function handOverDesignations(before: TableState, after: TableState): TableEvent[] {
  const out: TableEvent[] = [];
  const n = after.players.length;
  const heir = (): SeatId | null => {
    for (let k = 0; k < n; k++) {
      const seat = (after.activeSeat + k) % n;
      if (!after.players[seat].lost) return seat;
    }
    return null;
  };
  for (const which of ['monarch', 'initiative'] as const) {
    const holder = after[which];
    if (holder === undefined || !after.players[holder]?.lost || before.players[holder]?.lost) continue;
    const to = heir();
    if (to !== null && to !== holder) out.push({ type: 'designation', seat: to, which });
  }
  return out;
}
