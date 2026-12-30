# Damage as arrows in order, and the plate around a fight: the contract for the builder

2026-12-29. From the combat designer session. Picked by Gabo on the board.
Board: https://claude.ai/artifact/8zXn4w8RGpSuu7VxHBPJ1T (arrow "C · In order", frame "Plate", frame "Corners").
Board source: branch `claude/combat-play-board`, commit `09326418`, `docs/design/combat/src/arrows-run.js`
(`arrow()`, `draw()`, `play()`, `frames()`) and the styles in `arrows.mjs` (`.ar-s`, `.ar-h`, `.ar-n`, `.fr.tray`,
`.fr.corners`). To see the pick play: open `docs/design/combat/arrows.html`, then `__go('c','fight',1,'tray','final')`
(cases: `fight`, `pile`, `list`, `spell`, `full`, `narrow`; frames: `tray`, `corners`; stage: `pick`, `final`; third
value 2 = half speed).
The playing prototype is the contract for the look and the motion. Where this text adds a rule the prototype does not
have (section 4 and the cap), this text wins. Anything else that differs: tell me before building it.

Build on a fresh branch from develop `12272cba`. The lead merges forward. No change under `rules/`, `game/`,
`table-server/`.

## Gabo's words

- "Damage as arrows the C in Order is amazing. The frame, lets go with the plate (and maybe corners as an option?)"
- Before: "make the damage animation more persistant arrouw like and less like a shooting star style"; "I dont see the
  lines drawn to show the damage"; "a thin frame line encapsulating the attacking with it or its blocking creatures".
- Decided by the lead so nobody asks him again: corners are one switch in the table's options, plate the default.

## 1. One arrow

Sizes in points at a 375 wide phone; multiply by the table's own scale as the lane does.

| Part | What it is | Numbers |
|---|---|---|
| Shaft | a pre-made bar, stretched by scaleX from its start | 2.5 high, corners 1, the arrow's colour, a 1 point edge all round in the table's darkest colour at 72% |
| Head | a pre-made triangle, moved by translateX along the arrow | box 12 × 11, path `M1 1 L11.2 5.5 L1 10 L3.4 5.5 Z`, filled in the arrow's colour, 1 point outline in the darkest colour at 75%, round joins |
| Number | a small bead, only faded | 11/16 bold, at least 18 wide, padding 0 by 4, corners 9, the table's background, a 1 point border in the arrow's colour, the theme's text colour |

- **Colours, from the theme only.** Gold = the accent the blow's line uses today (`T.accent`, #e9c400 in Justice of the
  Light). Red = the approved harm red (`T.danger`, #d96070). No new colour, no gradient, no glow.
- **Which colour.** Red when the target is you or something you control. Gold for everything else. So: you attack, your
  hits are gold and the blockers' answers are red; you defend, what comes at you is red and your answers are gold.
- **Where it runs.** Along the line between the two cards' centres. It starts 3 inside the edge of the source and its
  tip ends 7 inside the edge of the target. Length L: the shaft runs from 0 to L − 8, the head's tip ends at L.
- **Two creatures that hit each other.** Two arrows, each moved 5 to its own right, so they lie 10 apart and never on
  top of each other.
- **To a player.** The tip ends 1 under that player's box in the top row, at the source's own x, kept 12 inside the
  box's ends. At yourself: the edge of your own life box, on the side the arrow comes from. The shaft of an arrow from
  the lane to a player passes UNDER the lane's cards; its head and its number are above them.
- **The number.** Shown at 56% of the way when: the target is a player or a planeswalker; one attacker's damage is
  divided among several blockers (one on each part); the target is a pile drawn as a list. Otherwise no number: the
  card itself says what happened.
- **Drawing it.** 200 ms, curve cubic-bezier(0, 0, .58, 1), the curve of today's line. The shaft stretches from .001
  to 1; the head goes from the start to L − 11 and reaches full opacity at 30% of the way; the number fades in over
  120 ms, linear, starting 160 ms after the arrow starts.
- **Staying.** Once drawn it does not move, pulse or fade until the end of its beat. Nothing loops.
- **Leaving.** The layers the arrows live in fade as one: 200 ms, linear. Never arrow by arrow.

## 2. The order (this is option C)

Counted from the moment the lane holds for the blow (today's clock in `blowClock.ts`, `blowTimes`).

| Moment | ms from the start | Today |
|---|---|---|
| Pause | 0 to 350 | the same (`blowIn`) |
| Arrow number i (first is 0) starts | 350 + 120 × i | all lines at 350 |
| Arrow i has landed: head at the target, its result shows | 550 + 120 × i | all results at 845 |
| The eighth arrow lands, **the latest a result may show** | **1,390** | 845 |
| The hold ends: arrow layers and the frame layer fade 200 ms, the lane closes | 2,195 | the same |

- **The length does not change**: 2,195 ms to the close, as on develop. C spends the hold, it adds no time. With eight
  arrows the first stands 1,645 ms and the last 805 ms before the fade.
- **The order.** First the attacking side's hits: attackers left to right as they stand in the lane; for one attacker,
  its blockers left to right, then its hit on the player or planeswalker. Then the blocking side's answers, left to
  right. (On the board you attack, so this reads "yours first, then the answers".)
- **A result shows when its arrow lands**: a card dims with its skull, or shows its red numbers, when the last arrow
  aimed at it has landed; a player's life counts down by each arrow's amount as that arrow lands and holds the true
  number after the last. Whatever happens, every result of the beat is on screen at the landing of its last arrow.
  The picture after that is exactly today's.
- **Today's planning merges a fight into one line** (`combatBlow.ts`: "One line per fight, from the attacker"). C needs
  each direction as its own stroke, with which side dealt it. That is a change in `components/table/combatBlow.ts`
  only; what the engine wrote down (`dealt`) already has both.
- **A tap** ends the moment at once, as today: everything lands, the lane closes.
- **Less motion.** Nothing stretches or travels. Each arrow fades in whole over 120 ms at its own time, in the same
  order; results the same.

## 3. Many at once

- **Eight arrows at most in one beat** (`BLOW_LINES`, unchanged). More hits than eight: keep the eight with the most
  damage; ties go to the attacking side, then left to right. The kept eight play in the order of section 2, with no
  gap for the dropped ones. A hit with no arrow still has its result: it shows with the last arrow of the beat.
- **More than three attackers hitting one player** (four or more, counting what tramples through): they share ONE
  arrow with the sum on its number. It rises from that player's name on the lane ("at Ana"), from the lane's top edge
  at the middle of the name, entirely above the cards. It counts as one of the eight and goes first. Merged before the
  cap is counted. Three or fewer keep their own arrows.
- **Tokens standing apart** (divided damage): each token is a card. One arrow to each token that is dealt damage,
  with its part as the number; each token's answer its own arrow. The cap applies (three tokens: six arrows; eight
  tokens: the eight largest).
- **A pile as a list** (one card, "×8"): one arrow to the pile with the total as its number, one answer back with the
  pile's total, the two 10 apart. The pile's own result is whatever is approved for the hurt pile; not changed here.
- **Damage from a spell or an ability** (`BoardShow`, where today's result line is drawn): the same arrow. It starts
  at the spell's foot (at the source card for an ability), red at you and yours, gold at anything else. Starts at the
  moment today's line starts (the result begins); arrow i starts at step × i and lands 200 ms later. **Up to five
  arrows: step 120 ms** (the fifth lands at 680 ms). **Six, today's limit: step 90 ms** (the sixth lands at 650 ms).
  Latest result: 680 ms after the result begins (today 330). The arrows fade over 200 ms when the leave begins. The
  hold is not lengthened: **the whole show stays within the 2,700 ms measured on develop** for an opponent's spell
  nobody was stopped for, on the harness's stepped clock. If it does not, take the difference off the hold, never
  under `leastHold` (700).
- **Every other place that draws today's damage line** (a combat shown without the lane, the recap) becomes the same
  arrow with the same rules. List those places in your plan first; if one cannot follow these rules, tell me before
  building it.

## 4. Cases that were not drawn for Gabo (decided by the designer; say so in the hand-over)

Each reuses the approved parts. None is a new look.

1. **First strike.** Two beats, today's lengths (350 pause; 450 + 750; then 495 + 1,350; 3,395 ms in all, unchanged).
   Beat one: its arrows in the order of section 2, starting at 350. Step 120 ms up to six arrows, 100 ms for seven,
   85 ms for eight, so the last lands no later than 800 ms into the beat (1,150 from the start). Results as each
   lands. Beat one's arrows fade over 150 ms, linear, from 1,400 to 1,550. Beat two starts at 1,550: arrows at
   1,550 + 120 × i, landing 200 ms later, the eighth at 2,590. Hold ends at 3,395. What fell in beat one sends no
   arrow in beat two. The plate does not change between the beats.
2. **A planeswalker as target.** Its card is a target like a creature: the arrow ends 7 inside its edge, above the
   cards, always with its number. Its loyalty changes, or it dims with the skull, when the arrow lands. Red if it is
   yours.
3. **A watcher** (neither side is yours): every arrow is gold, same order, same cap, pairs 10 apart. Red stays "this
   is at you". Arrows are drawn only from damage already dealt, which is public: nothing hidden is shown.
4. **You defend.** Same order (the attacker's hits first). Those are red, your answers gold.
5. **Spanish.** Arrows carry numbers, no words. The only new words are the option in section 7.
6. **While blocks are being chosen and a blocker is dragged.** The frame does not follow the finger. It changes only
   when the blocker has settled in or out (one layout, then a 200 ms fade if the frame is new or goes).
7. **A second combat's blow arriving while the first is held** (`so` in `combatBlow.ts`): the first one's arrows fade
   150 ms as in case 1, then the new beat plays.

## 5. The plate (the default frame)

- **What.** One filled shape per BLOCKED fight, under the cards: the smallest rectangle around the attacker and
  everything that blocks it, plus padding. No line, no shadow, no blur, no gradient.
- **Colour.** The theme's secondary text colour (`colors.text.secondary`, #b6c7e8 in Justice of the Light) at 10%.
  Not gold: the arrows are the only gold and red on the lane.
- **Shape.** Corners 7. Padding 4 on every side. Where two fights stand so close that their plates would be less than
  2 apart, both take a padding of (the gap between their cards − 2) ÷ 2, never under 1. Plates never touch or overlap;
  if the real lane cannot keep that at 320 wide, tell me.
- **Being chosen or final.** The same plate at half strength (5%) while blocks are being chosen, full (10%) once they
  are final. Only opacity changes, 200 ms.
- **Several blockers.** One plate around all of them and the attacker. Three blockers: one wide plate.
- **Piles.** Standing apart: the plate holds each token. As a list: it holds the one pile card; the "×8" badge may
  stand out over its corner.
- **An unblocked attacker has no frame.** Its absence is how you see who got through.
- **A creature in it dies.** Nothing happens to the plate. It keeps holding the dimmed card until the lane closes.
- **Coming and going.** Fades in 200 ms when the first blocker has settled; laid out again once, without animation,
  when a blocker steps in or out; fades out 200 ms when its last blocker leaves. At the end it leaves with the arrows.
- **It shows only what the lane already shows.** Never a block the lane itself does not show to this player.
- **Kept cheap.** One plain view per blocked fight with a background colour and a corner radius, drawn once. All
  plates live in one layer under the lane's cards; half-to-full strength and the leave are that ONE layer's opacity.
  The size is set by layout once per blocker change, never animated. No card is drawn again because a plate came,
  changed strength or went.

## 6. Corners (the option)

Same rectangle, padding, rules, timing and layer as the plate. Instead of the fill: four marks, one in each corner,
each 9 × 9, a 1 point line on its two outer sides with the corner rounded at 7, in gold (`T.accent`) at 60% when
final and 28% while chosen. No fill. Four plain views per fight (two borders and one corner radius each), 32 at eight
fights, all static.

## 7. The switch

- In the table's existing options, next to "Show what happens": **"Frame around a fight"** with two values,
  **"Plate"** (default) and **"Corners"**. Spanish: **"Marco de cada combate"**, **"Placa"**, **"Esquinas"**.
- Remembered on the device, the way `services/labs/boardShow.ts` remembers the show. No server, no migration.
- A change shows at once, the lane open or not. Exactly one of the two is ever drawn. There is no "none".

## 8. How the arrows and the plate sit together

Layers of the lane, bottom to top:

1. the lane's surface;
2. the shafts of arrows going to a player;
3. the frame layer (plates or corners);
4. the lane's cards;
5. every other shaft, all heads, all numbers (`Z.laneBlow`).

What keeps a framed fight readable with C: the plate is steel blue at 10%, under the cards, and never changes during
the blow, so nothing but the arrows moves or is gold or red. In a one-blocker fight there are at most two arrows, 10
apart, and they arrive one after the other, never together. A fight with three blockers holds up to six arrows in one
plate; that is the crowded case, it must be filmed (list below), and if it does not read I will say what gives.

## 9. Cost

- Per arrow: 3 views at most (shaft, head, number). At the cap: 24 views in a beat, all made ready beforehand as
  today's eight lines are, placed when the beat starts, then only transform and opacity on one UI-thread clock.
- Up to two arrows are in motion at the same instant (step 120, draw 200); at the 85 ms step, three.
- The results now arrive one by one. That must not redraw the lane: per landing, only the card or the life that
  changed may draw again. Count the drawings in a test and state the number. If a landing redraws the lane, stop and
  tell me: the fallback is two landings per beat (all the attacking side's results with its last arrow, all the
  answers' with theirs), which I would need to see before it is taken.
- The plate: one blended layer over part of the lane for as long as the lane is open. Corners: nothing filled.
- Nothing loops. No blur, no shadow, no new dependency, no native change, no request.
- State the measured or estimated cost in the hand-over, as for the lane.

## 10. What the preview session films and measures

375 × 812 and 375 × 667, English, plate unless said. Motion on frames every 50 ms through the blow, not the resting
frame. "Lands" = the first frame the head is at the target.

| # | Case | Must measure |
|---|---|---|
| 1 | You attack, three fights and two hits on a player (the board's "fight") | arrow i starts at 350 + 120 i and lands at 550 + 120 i (± one frame); order as section 2; each result on the frame its arrow lands; fade begins at 2,195; total 2,195 |
| 2 | Eight arrows | the eighth lands at 1,390, stands at least 800 ms |
| 3 | More than eight hits | exactly eight arrows, the largest; every result on screen by the last landing |
| 4 | Five attackers through on one player, three blocked (the board's "full") | one shared arrow with the sum, from the name on the lane, first; eight or fewer in all |
| 5 | Three tokens blocking, damage divided | three arrows with 2, 1, 3; three answers; one plate around all four cards |
| 6 | A pile as a list | one arrow with the total, one back; plate around the pile card |
| 7 | First strike | beat one's last landing no later than 1,150; its arrows gone by 1,550; beat two from 1,550; total 3,395 |
| 8 | You defend | attacker's arrows red and first, yours gold |
| 9 | A watcher | all gold |
| 10 | A planeswalker attacked | arrow to its card with a number; loyalty changes on landing |
| 11 | A spell dealing damage to five, then to six | steps 120 and 90; last landing 680 and 650; total no longer than 2,700 on the stepped clock |
| 12 | An ability dealing damage | arrow from the source card |
| 13 | Plate: one blocker; two; three blockers at 375 and at 320 | padding 4, corners 7, colour and 10%; with three blockers, six arrows readable or not (frames to me) |
| 14 | Plate while blocks are chosen, then final | 5% then 10%, a 200 ms fade, no card drawn again |
| 15 | A blocker dragged out and back | plate still during the drag, one layout on the drop |
| 16 | Five fights side by side at 320 | plates at least 2 apart, none overlapping |
| 17 | A creature dies in a plate | plate unchanged to the close; leaves with the arrows |
| 18 | Unblocked attacker | no frame |
| 19 | Corners: cases 13, 14 and 16 again | 9 × 9, 60% and 28% |
| 20 | The switch, English and Spanish, at 320 | words fit; change shows at once; survives a reload |
| 21 | Less motion | nothing travels; same order |
| 22 | A tap during the blow | ends at once |
| 23 | Full board: eight plates, eight arrows | number of views; drawings per landing; no card drawn again by a plate |
| 24 | iPad once, case 1 | sizes times the table's scale |

## 11. What only a phone can prove

- Dropped frames: eight arrows drawing over a full lane, and the plates' blended layer while the lane opens and
  closes, on an old phone. The browser cannot show either.
- The native driver itself: the web build animates differently.
- A 2.5 point shaft with a 1 point dark edge, and the corners' 1 point line, on a real screen at 2x and 3x.
- Whether 10% steel blue is visible in daylight, and 5% at all.
- The stretched shaft's ends (if it is drawn at one length and scaled, its end caps scale too): one look on a phone.
- "Reduce motion" as the system reports it, and two phones for a real opponent's timing.

## Not in this build

- Arrow A or B, the thin line, a frame around an unblocked attacker.
- Any change to what the hurt pile or the tokens show (still waiting for Gabo).
- A longer blow. If C feels rushed with eight arrows, that is a question for Gabo, not a number to raise.

## Seven answers to the builder's plan (2026-12-29), decided by the designer

Where these differ from the sections above, these win. Answers 1 and 6 differ from what Gabo saw on the board; say so
in the hand-over.

1. **Where an arrow to a player ends.** Not the box in the top row (the table clips there, the boxes scroll, and the
   arrows would slant across other players' parts). It ends 1 under that player's name and life at the top of their
   part of the lane, where today's line goes, x kept 12 inside that part. When you defend: the tip ends at the gold
   line, at the attacker's x. Both lives (lane and top row) count down on landing. The shaft still passes under the
   lane's cards. **The shared arrow** (four or more on one player) is then a straight arrow at the name's x, from the
   top edge of the attackers' row to 1 under the name (to the gold line when you defend), shaft under the cards, head
   and sum above. Send me one frame of the shared arrow as soon as it draws: it is the part least like the prototype.
2. **A pile that attacks.** Hits from one drawn card to one target are one arrow with the sum. "More than three
   attackers" counts creatures, not cards.
3. **The lane moves for another reason** ("Whole table", a part made wide, a pile splitting): frames hide at once, are
   laid out once when the cards have settled, and fade in 200 ms. A blocker stepping in or out: one layout at the
   settle for every plate whose cards moved.
4. **Planeswalkers.** Arrow to the card when it is in sight, otherwise to its owner's name. Always with its number.
   Dim and skull if it dies. No loyalty number is added to the lane.
5. **The show's effects that deal no damage** (destroy, bounce, life gain): the same arrow, one style. Red when the
   target is you or yours and it is harm; gold for everything else, life gain included. A number only for damage to a
   player. The "−3" beside the box stays. The life in the top row changes when the table does, as today.
6. **The older show** (a combat without the lane, the recaps): damage there uses the same arrows, order, colours and
   shared arrow, the spell's steps (120 up to five, 90 for six) and its limit of six, on the UI thread. Life gain in
   the recap keeps its green spark. Make this a separate commit after the lane and the story, so it is filmed and
   signed on its own.
7. **Where a spell's arrow starts.** As the prototype: arrows to cards from the foot of the words' plate, arrows to
   players from the spell itself.

## After the first real frames (523681ac, 2026-12-29), decided by the designer

Seen on `arrows-plate/375x812-shared-at500.png`, `-full-at1200.png`, `-fight-at1200.png`. The real lane carries words
the prototype did not: its own total ("14 at Ana"), a number over each attacker that gets through, and "5 lands up"
under the name. An arrow that stands 1.6 s may not lie on words. These differ from what Gabo saw; say so.

1. **The lane's plan gives way to the blow.** The lane's totals ("14 at Ana") and the numbers and small arrows over
   attackers fade out during the pause, from 150 to 350 ms, opacity only, and do not come back (the lane closes
   after). From then on the arrows, their numbers and the lives say it. One opacity on parts that exist; no card
   drawn again. With less motion: the same fade in 120 ms.
2. **The tip of an arrow to a player** ends 1 under the whole name block, the "lands up" line included, not under the
   name. Nothing of that block is covered or faded.
3. **The shared arrow** starts where the lane's total stood, not at the attackers' row (at the name's x it ran up
   through a blocked fight and read as that fight's arrow). Its sum sits at its foot, in the place of the total: the
   total becomes the arrow. Shaft from just above the sum to the tip; all of it above the cards.

## After the frames of 04f41e12 (2026-12-30), decided by the designer

4. **An ability's arrow and the words' plate.** The arrow passes UNDER the plate; the words are never crossed.
5. **A hit on a player whose name is not above the attacker** (you defend and another player is hit too; the lane
   puts that attacker under a third player's part). No slanted arrow across another part. Rule for every arrow to an
   opponent: if the tip under the name would be more than 24 to the side of the attacker's x, the arrow goes straight
   up from the attacker and ends at the lane's top line, with its number. The life at that player's name still counts
   down on landing.
6. **The older show's skull at the end of the line** is gone with the line; the card's own skull says it. Accepted.
7. **Views.** About 7 per arrow (9 with a number), 56 to 72 at eight, instead of the 24 written above. Accepted as
   long as they are made once, stand still, and only three per arrow are ever animated. State when they are made
   (lane opening or blow) and what that costs; a phone decides.

## After the frames of 3c3c6ceb (2026-12-30), decided by the designer

8. **The step track.** The shaft of an arrow to a player passes UNDER the step track ("Attackers › Blockers ›
   Damage"); its words are never crossed. The number of every arrow to a player, single or shared, sits inside the
   lane, centred in the gap between the step track and the lane's top row, at least 2 clear of both, never on the
   track. If that gap cannot hold it, tell me.
9. **Plates stay inside the lane**: at least 2 from its left and right edges (the iPad's first plate went 3 past).
10. **The plan fading**: the dashed place with its number, when you defend, fades with it. The plan comes back, by a
    200 ms fade, in one case only: the game stopped between first strike and the rest, so more damage is to come.
11. **The older show is NOT part of this build.** With arrows that stand, a fight shown without the lane is a tangle
    across the cards and its line of words (`oldfull`, `olddefend`). Keep e850ca1e out; the older show stays as on
    develop until it has a design of its own. This withdraws answer 6.

## After the frames of 85f487ed (2026-12-30): signed, with one small fix

12. **Numbers of arrows to a planeswalker** sit at 25% of the way from the attacker, not 56%: the shafts meet at the
    card, so at 56% the numbers pile up (`planeswalker-at1200`).
13. Accepted as filmed: a spell's arrows start under the spell's own card, so those to cards the spell covers are
    mostly hidden (the cards' own skull and light say it); the number about 1 clear at 320; the smaller number on iPad.

## After the preview session's measurement of 5f6e0613 (2026-12-30)

14. **The damage-division labels** ("3☠", "2☠", the "3" and "0" under a fight) are part of the lane's plan: they fade
    with the totals, 150 to 350 ms, and come back only in the one case of point 10.
15. **A spell's survivors wait for their arrow**: their red numbers show on the frame their arrow lands, as the dead
    already do, not from the first drawing. If that would hold back the table's rows, tell me and leave it.

## The lead's ruling on a survivor's number (2026-12-30): it changes once and never goes back

16. Point 15 is narrowed. Seen on 1a375c93 with nobody stopped: the small card on the table shows the new number at
    resolve, the show then covers it with the old one, and the new one comes again on landing (3/3, 3/1, 3/3, 3/1).
    - Where the show is already up when the spell resolves (the game stopped for it): the lit card holds the old
      number and shows the new one when its arrow lands. One change.
    - Where the show starts after the resolve (nobody was stopped): the lit card never shows the old number. It shows
      the new number from its first drawing; the arrow lands on a number that is already right. One change, at
      resolve.
    - The dead are unchanged. No render of the table added, no drawing limit raised, the table's rows not held.
