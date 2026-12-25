/**
 * undoLabel — what the next press of Undo takes back, in a few words: "Ana −7", "Ana: turn".
 * Pure; the words come from the caller's `t`.
 */
import { isComeback } from '@/services/comeback';

export type UndoPreviewEvent = {
  participationId: string;
  eventType: string;
  delta: number;
  commanderIdSource?: string | null;
};

const signed = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);

export function undoLabel(
  events: readonly UndoPreviewEvent[],
  names: {
    player: (participationId: string) => string | undefined;
    commander: (commanderId: string) => string | undefined;
    t: (key: string, options?: Record<string, unknown>) => string;
  },
): string | null {
  if (events.length === 0) return null;
  const { t } = names;
  const name = names.player(events[0].participationId) ?? '?';
  if (events.some((e) => e.eventType === 'player_died')) return t('trackerPlus.undoDeath', { name });
  if (events.every(isComeback)) return t('trackerPlus.undoComeback', { name });
  if (events.some((e) => e.eventType === 'turn_passed')) return t('trackerPlus.undoTurn', { name });

  // Commander damage already lowers life, so the life figure holds both.
  let life = 0;
  let poison = 0;
  const sources = new Set<string>();
  for (const e of events) {
    if (e.eventType === 'life_change') life += e.delta;
    else if (e.eventType === 'poison_change') poison += e.delta;
    else if (e.eventType === 'commander_damage') {
      life -= e.delta;
      if (e.commanderIdSource) sources.add(e.commanderIdSource);
    }
  }
  const parts: string[] = [];
  if (life !== 0 || (poison === 0 && sources.size === 0)) parts.push(signed(life));
  if (poison !== 0) parts.push(`☣ ${signed(poison)}`);
  const from = sources.size === 1 ? names.commander([...sources][0]) : undefined;
  const short = from?.split(/[,/]/)[0].trim();
  return `${name} ${parts.join(', ')}${sources.size > 0 ? ` ⚔${short ? ` ${short}` : ''}` : ''}`.trim();
}
