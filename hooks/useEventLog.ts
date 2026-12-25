/**
 * useEventLog — formats local session events for display in EventLogPanel.
 *
 * The event log in EPIC-03 covers the current tracker session only.
 * Historical events (loaded from DB) are connected in EPIC-04 (HIST-003).
 *
 * TRACK-007 (EPIC-03)
 */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import type { LocalEvent } from '@/hooks/useTracker';
import type { TrackerParticipation } from '@/hooks/useTracker';
import { isComeback } from '@/services/comeback';
import { seededLine } from '@/services/deathLines';

export type FormattedEvent = {
  id: string;
  description: string;
  isUndone: boolean;
  createdAt: Date;
};

/** Generates a human-readable description of a tracker event. */
function formatEvent(
  event: LocalEvent,
  participations: TrackerParticipation[],
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  const part = participations.find((p) => p.id === event.participationId);
  const playerName = part?.player.name ?? '?';

  // Death — only from the Dead button, never automatic
  if ((event.eventType as string) === 'player_died') {
    return `☠ ${playerName} ${seededLine(t, 'deathLines', event.id)}`;
  }
  if (isComeback(event)) return `👻 ${playerName} ${seededLine(t, 'comebackLines', event.id)}`;

  const amount = event.delta > 0 ? `+${event.delta}` : `−${Math.abs(event.delta)}`;

  if (event.eventType === 'life_change') return t('trackerPlus.logLife', { name: playerName, amount });

  if (event.eventType === 'poison_change') return t('trackerPlus.logPoison', { name: playerName, amount });

  if (event.eventType === 'turn_passed') return t('trackerPlus.logTurn', { name: playerName });

  if (event.eventType === 'commander_damage' && event.commanderIdSource) {
    // Find the commander name from any participation
    const source = participations
      .flatMap((p) => {
        const cmds = [p.commander];
        if (p.commander2) cmds.push(p.commander2);
        return cmds;
      })
      .find((c) => c.id === event.commanderIdSource);
    return t('trackerPlus.logCommander', { name: playerName, amount, commander: source?.name ?? '?' });
  }

  return playerName;
}

export function useEventLog(events: LocalEvent[], participations: TrackerParticipation[]) {
  const { t } = useTranslation();
  const formatted = useMemo<FormattedEvent[]>(
    () => {
      // Show newest first
      return [...events]
        .reverse()
        .map((e) => ({
          id: e.id,
          description: formatEvent(e, participations, t),
          isUndone: e.isUndone,
          createdAt: new Date(e.createdAt),
        }));
    },
    [events, participations, t],
  );

  return { formatted };
}
