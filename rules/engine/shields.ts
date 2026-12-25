/**
 * One-shot prevention shields ("the next time a source of your choice would deal damage to you this
 * turn, prevent that damage", 615.6-7) once they have prevented something: the shield ends, and a
 * shield that deals the damage back ("… deals that much damage to that source's controller") does so.
 *
 * rules/engine/replace.ts `modifyDamage` reports each shield it used in `ReplaceCtx.used`; the caller
 * (combat damage, a resolving spell or ability) applies what this returns.
 */
import type { TableEvent } from '@/game/types';
import { GOLDFISH, type OverlayEvent } from '../state/overlay';
import type { GameEvent } from '../stack/triggers';
import type { UsedShield } from './replace';
import type { EngineView } from './run';
import type { ObjInfo } from './objects';

export interface ShieldResult { tableEvents: TableEvent[]; overlayEvents: OverlayEvent[]; gameEvents: GameEvent[]; notes: string[] }

export function shieldEvents(
  view: EngineView, used: UsedShield[],
  /** The damage dealt back after prevention and doubling (it is damage like any other, from the spell that set the shield up). */
  modify?: (source: ObjInfo, toSeat: number, amount: number) => number,
): ShieldResult {
  const out: ShieldResult = { tableEvents: [], overlayEvents: [], gameEvents: [], notes: [] };
  const name = (seat: number) => (seat === GOLDFISH ? 'the goldfish' : view.table.players[seat]?.name ?? 'that player');
  // (`modify` may add to `used` — damage dealt back that another one-shot shield prevents — those are done in turn.)
  for (const u of used) {
    out.overlayEvents.push({ type: 'effect_used', seq: u.seq });
    out.notes.push(`${u.reflect?.name ?? 'A prevention effect'}: ${u.amount} damage to ${name(u.by)} is prevented (615.6)`);
    if (!u.reflect || u.amount <= 0) continue;
    const to = u.reflect.toSeat;
    const source: ObjInfo = { name: u.reflect.name, controller: u.by, typeLine: 'Instant' };
    const dealt = to === GOLDFISH || !modify ? u.amount : modify(source, to, u.amount);
    if (dealt <= 0) continue;
    if (to === GOLDFISH || !view.table.players[to] || view.table.players[to].lost) { out.notes.push(`${u.reflect.name} deals ${u.amount} damage to ${name(to)}: take it off by hand`); continue; }
    // 120.3a: damage to a player is life lost; the source is the spell that set the shield up.
    out.tableEvents.push({ type: 'life', seat: to, delta: -dealt });
    if (to !== u.by) out.overlayEvents.push({ type: 'hurt', seat: to, by: u.by });
    out.gameEvents.push({ kind: 'damage', source, combat: false, amount: dealt, toSeat: to });
    out.notes.push(`${u.reflect.name} deals ${dealt} damage to ${name(to)}`);
  }
  return out;
}
