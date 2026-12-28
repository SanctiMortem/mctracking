/** The board's own words: the order of the directions, the critic's verdict on each, the lock, the recommendation. */
export const ORDER = ['lane', 'marks', 'free'];
export const LETTER = { lane: 'A', marks: 'B', free: 'C' };
export const PICK = 'lane';
/** What the critic found playing thirteen combats against each (after the designers fixed the wrong numbers it found). */
export const CRITIC = {
  lane: [
    '<b>Touches:</b> 13 to 14 for the big attack, 10 to 12 for the blocks with both mistakes (16 by taps only). About the same as today: it is not faster, it is clearer.',
    '<b>Best at:</b> the only one that shows the fight and the whole table together. After blocks the creatures face each other, so the damage arrows are short and each player gets one total.',
    '<b>Weak at:</b> more than about eight different attackers do not fit side by side on a phone: they shrink, then the lane slides sideways (not drawn).',
    '<b>Weak at:</b> while you attack, half of the lane stands empty; for a single attacker the opening and closing is ceremony (a slimmer lane for small fights is described, not drawn).',
    '<b>Fixed after the critic:</b> how a creature is taken back, a “−” for the pile, a lane that keeps one height, blockers that step under their attacker instead of long threads, and a lock that no longer holds players who are not in the combat.',
  ],
  marks: [
    '<b>Touches:</b> 11 to 14 for the big attack, 9 to 11 for the blocks (15 by taps only). A single attacker is two touches and nothing on screen changes.',
    '<b>Best at:</b> the cheapest and the calmest; your board is never disturbed; the narrowest lock.',
    '<b>Weak at:</b> reading what attacks you. The attackers stay small on the other board, and you choose blocks from small numbers far from your creatures.',
    '<b>Weak at:</b> long lines. From a back row, or across to a small board, the threads and the damage arrows cross other cards.',
    '<b>Fixed after the critic:</b> a drag never means two things once you are attacked, and a blocker can be given a second attacker by taps.',
  ],
  free: [
    '<b>Touches:</b> 12 to 14 for the big attack, 9 to 11 for the blocks (15 by taps only).',
    '<b>Best at:</b> blocking. Large attackers, the damage written in the empty place under each, no lines to follow, and “Flying” said the moment you pick the creature up.',
    '<b>Weak at:</b> it hides what decides an attack: the opponents’ lands, artifacts, enchantments and planeswalkers are gone while the fight is up (one tap brings them back).',
    '<b>Weak at:</b> the heaviest for a small turn: half the table changes for one attacker. The attack view for three opponents does not fit a small phone.',
    '<b>Weak at:</b> a creature that may block two attackers has one card and two places (answered in words only).',
  ],
};
export const LOCK = [
  '<b>Locked means one thing:</b> a drag on a card does not move it. Nothing else is taken away.',
  '<b>Who and when:</b> only the players in the combat (who attacks and whoever is attacked), from the moment attackers are being chosen until the combat ends. Also while a question is open that you answer by tapping cards on the board, because there a slipped tap moves a card today.',
  '<b>Free, as you suggested:</b> your main phases, other players’ turns when you are not attacked, anyone watching or knocked out. Something waiting on the stack does not lock by itself.',
  '<b>Always works, locked or not:</b> moving and zooming the table (start on empty table, or two fingers), a tap to read a card, a hold to tap it for mana or use it, casting from your hand, the pass button.',
  '<b>One gesture, one meaning:</b> during a combat a drag from a creature that may attack or block draws its line; from any other card nothing moves; from empty table the table pans. A tap that slips a little still counts as a tap.',
  '<b>How you know:</b> a small padlock on the handle of the gold line (and beside the step’s name), there from the first attacker to the last damage and gone with it. No banner, no message.',
  '<b>What it needs:</b> nothing from the rules engine. The table already has the switch on every card.',
];
export const OPEN = [
  'Attacking a planeswalker instead of its player (it would stand as its own name in A, its own mark in B, its own column in C).',
  'How “must attack” and “just arrived, can’t attack yet” look on the card.',
  'An attacker destroyed by an instant after blocks: its blockers stay “blocked with nothing to hit”.',
  'Double strike with trample into two blockers: two beats, and the division asked once for each.',
  'Ten tokens spread over four attackers, and a division of twenty damage (one tap per point is slow: a hold should repeat).',
  'What a screen reader says for a thread, a mark or a group.',
];
export const REC = 'Build A, the line that opens: it is what you described, and it is the only direction that shows the fight and the whole table at once. Take two things from the others: from C, a blocker steps up under its attacker with the damage written in the empty place, so a thread only exists while your finger draws it; from B, a lock that holds only the players in the combat, and a lane that stays one slim row for a lone attacker. Start with the four things all three share, because they repair today’s worst faults at little risk: the lock, taps on the attackers on the board, the running “gets through” count, and a refusal in one word at the moment of the gesture.';
export const NOT = [
  '<b>Both defenders blocking at the same moment.</b> The rules have them block one after the other, and the second may see the first’s blocks. It would be a change to the engine for a few seconds saved.',
  '<b>Replacing half the table with the fight (C as drawn).</b> It hides lands and planeswalkers at the moment you count them.',
  '<b>B alone on a phone.</b> It is the cheapest, and it is the one where you cannot read what attacks you.',
  '<b>A lock for everybody.</b> People not in the combat keep tidying their board.',
  '<b>Any drag without a tap way,</b> the damage sheet over the board, and the one-button “Deal combat damage” sheet.',
];

/** The damage moment on the lane (28 Dec): which option the council would pick, and why. */
export const BEAT_PICK = 'beattotals';
export const BEAT_REC = 'Option 2, totals only, with the one sentence of option 3 added under it. It is over in about a second, it keeps the spark you picked (one per player, not one per creature), and it shows the two things you cannot see today: who blocked whom, and who died. Option 1 is the most complete picture of the fight but takes two to three seconds every combat and is the heaviest for the phone; option 3 is the fastest but gives up the spark.';
