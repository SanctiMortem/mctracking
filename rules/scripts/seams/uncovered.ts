/**
 * Seam scenes that a card's record can't be written for yet: the schema has no words for that part of the card, and the engine tells the
 * players to do it by hand when the card comes into play. Not covered: neither right nor a fault of what the engine does do.
 * A scene listed here that comes out as expected fails seamScenes.test.ts: take it off.
 */
export const UNCOVERED: Record<string, string> = {
  'S-RZ-21': 'creatures enter under another player’s control for a turn (614.1, 616.1b)',
  'S-RZ-24': 'a replacement of a discard by what caused it',
  'S-RZ-28': 'a replacement of one instruction to draw two or more cards (121.2a)',
  'S-RZ-33': 'damage replaced by counters, by whose source and whose creature',
  'S-RZ-34': 'damage redirected to another object (614.9)',
  'S-DM-12': 'damage redirected to another object (614.9)',
  'S-DM-13': 'damage redirected to another player for a turn (614.9)',
  'S-DM-15': 'the event "you lose control of it" (603.7a, 603.10d)',
  'S-DM-23': 'excess damage dealt to another recipient instead (120.4a)',
  'S-CZ-29': 'the event "you lose control of it" (603.7a, 603.10d)',
  'S-LY-02': 'switching power and toughness (613.4d)',
  'S-CP-36': '"as this enters", something done to other permanents (614.1c)',
  'S-PL-14': 'the event "a player loses the game"',
  'S-PL-15': 'the event "a player loses the game"',
  'S-PL-19': 'the event "enchanted player loses the game"',
  'S-PL-28': 'a permanent that shares a card type with a given one',
  'S-PL-32': 'voting (701.38)',
  'S-CC-13': 'costs nobody may pay (life, sacrificing) for spells and abilities',
  'S-CC-24': 'controlling a player who searches (724.5)',
  'S-CC-35': 'no lands from the hand, while the library stays allowed',
  'S-CC-36': 'a card allowed to be cast later that is exiled instead of going to a graveyard',
  'S-CC-39': 'an effect that foretells a card at a cost of its own (702.143d)',
  'S-ND8-21': 'two blockers trading the attackers they block (the engine says so as it resolves)',
  'S-CC-40': 'a limit on spells per player per turn',
};
