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

export type FormattedEvent = {
  id: string;
  description: string;
  isUndone: boolean;
  createdAt: Date;
};

// ── Random death messages — only triggered by the Dead button ──
// Pool includes both log-native variants and the badge phrases shown on the
// PlayerDashboard dead badge, so the log and the badge share voice.
const DEATH_MESSAGES = [
  (name: string) => `☠ ${name} has died`,
  (name: string) => `☠ ${name} has perished`,
  (name: string) => `☠ ${name} will be missed`,
  (name: string) => `☠ ${name} won't really be missed`,
  (name: string) => `☠ ${name} tripped and is no longer with us`,
  (name: string) => `☠ ${name} has been vanquished`,
  (name: string) => `☠ ${name} met their untimely end`,
  (name: string) => `☠ ${name} has shuffled off this mortal coil`,
  (name: string) => `☠ ${name} forgot to pay their life insurance`,
  (name: string) => `☠ ${name} has left the battlefield... permanently`,
  (name: string) => `☠ ${name} was sent to the shadow realm`,
  (name: string) => `☠ Rest in pieces, ${name}`,
  (name: string) => `☠ ${name} has been exiled from existence`,
  (name: string) => `☠ ${name} took a dirt nap`,
  (name: string) => `☠ ${name} just got wrecked`,
  // Badge phrases mirrored from PlayerDashboard.
  (name: string) => `☠ ${name} has fallen`,
  (name: string) => `☠ ${name} is no more`,
  (name: string) => `☠ ${name} was no more`,
  (name: string) => `☠ ${name} conceded to the void`,
  (name: string) => `☠ ${name} returned to the command zone`,
  (name: string) => `☠ ${name} lost the will to fight`,
  (name: string) => `☠ ${name} faded into legend`,
  (name: string) => `☠ ${name} was consumed by shadow`,
  (name: string) => `☠ ${name} shuffled into oblivion`,
  (name: string) => `☠ ${name} took a permanent mulligan`,
  (name: string) => `☠ ${name} left the battlefield`,
  (name: string) => `☠ ${name} ascended beyond this plane`,
  (name: string) => `☠ ${name} met their end here`,
  (name: string) => `☠ ${name} perished gloriously`,
  (name: string) => `☠ ${name} was outpaced`,
  (name: string) => `☠ ${name} fell to the last sword`,
  (name: string) => `☠ ${name} answered the final call`,
  (name: string) => `☠ ${name} passed into history`,
  (name: string) => `☠ ${name} couldn't withstand the storm`,
  (name: string) => `☠ ${name} exited stage left, permanently`,
  (name: string) => `☠ ${name} became part of the lore`,
  (name: string) => `☠ ${name} was outplayed`,
  (name: string) => `☠ ${name} rested… forever`,
  (name: string) => `☠ ${name} ran out of resources`,
  (name: string) => `☠ ${name} got bolted to zero`,
  (name: string) => `☠ ${name} could not weather the tide`,
  (name: string) => `☠ ${name} left for Phyrexia`,
  (name: string) => `☠ ${name} was compleated`,
  (name: string) => `☠ ${name} suffered lethal damage`,
  (name: string) => `☠ ${name} walked into the blind eternities`,
  (name: string) => `☠ ${name} conceded like a champ`,
  (name: string) => `☠ ${name} couldn't stop the combo`,
  (name: string) => `☠ ${name} was answered by the game state`,
  (name: string) => `☠ ${name} is now merely a memory`,
];

// Use event ID as a stable seed so the message doesn't change on re-render
function pickDeathMessage(name: string, eventId: string): string {
  let hash = 0;
  for (let i = 0; i < eventId.length; i++) {
    hash = ((hash << 5) - hash + eventId.charCodeAt(i)) | 0;
  }
  const idx = Math.abs(hash) % DEATH_MESSAGES.length;
  return DEATH_MESSAGES[idx](name);
}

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
    return pickDeathMessage(playerName, event.id);
  }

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
