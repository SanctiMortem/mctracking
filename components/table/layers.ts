/**
 * The table's layers, bottom to top, in one place (Gabo, 2026-12-12: the combat notice covered a card's
 * details and their close button). Everything here lives inside the table area; sheets and pickers are
 * Modals and sit above all of it, with the card peek (CardPeek) rendered last so it comes up over them.
 *
 *   battlefield (the camera's world) · the split table's line and the small boards beside the large one
 *   the light of your turn (TurnSignal.tsx) lies over the boards, under the hand
 *   rails and the turn label · a reveal's notice and the closed hand · the open hand
 *   the event line, over the table's foot (the hand and the card's details go up with it)
 *   the combat notice · small pop-ups (zones, pass setting) · the game-over combat card
 *   the live show (BoardShow.tsx): over the whole screen, touches go through it, never while something else is open
 *   card details (FocusPanel) — always the top layer on the table
 *   the dragged card's ghost (only while a finger holds it)
 */
export const Z = {
  glance: 18,
  /** The combat lane, over their board and under the gold line; and within it: the line drawn from a blocker, the lines of the blow. */
  lane: 19,
  laneAim: 23,
  laneShared: 24,
  laneBlow: 50,
  splitLine: 20,
  rail: 22,
  turnLabel: 22,
  turnSay: 24,
  feed: 25,
  handStrip: 25,
  handFan: 30,
  eventLine: 31,
  combat: 32,
  pop: 40,
  combatOver: 45,
  show: 50,
  details: 60,
  ghost: 1000,
} as const;
