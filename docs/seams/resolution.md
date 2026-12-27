# resolution: repaired

Branch claude/seams-resolution. Test file: __tests__/unit/rules/seamResolution.test.ts.

Commits (newest first)

5619c3b0 Each player's own target stays that player's after a control change in the same resolution (608.2b); the last unsure sites played
de88365a Counters on tokens of the same resolution: the board they are judged on is carried on, not worked out from the start for each
a54c3c1d The board of a resolution goes on from the last instruction; a milled card is found in the exile it went to; new ids of cards put into a hidden zone don't move the tokens'
4514c2de One board for the whole resolution: each instruction reads the table, the overlay, the turn and 'it' as the ones before it really left them

## The repair

Before each instruction of a resolution, `catchUp()` in rules/stack/resolve.ts moves the board on: `table` and `ctx` (overlay, turn memory, characteristics, rules) are what the events so far really left, after replacement effects. rules/engine/soFar.ts works that board out, on from the last one, only when events were added. "It" is `itNow()`, "those" `theseNow()`, a controller `controllerNow`, a life total `lifeNow`, a permanent that left `lastKnown`. The numbers "this way" are corrected from what really happened (`asReallyMoved`, `asReallyDrawn`). A loop over players keeps its own totals per pass.

Four lint-like tests ("one board for the whole resolution") keep the old readings out of resolve.ts and keywordActions.ts.

## Faults

1. **repaired** (4514c2de): "Each other …" after an object was targeted or chosen also hits that object: the exclusion is accepted as known but never checked.
2. **repaired** (4514c2de): "Choose up to N" is asked as "choose exactly N", and isn't asked at all when there are N or fewer.
3. **repaired** (4514c2de): A "this way" number inside a loop over players is the total of everybody so far, not that player's own.
4. **repaired** (4514c2de): Cards a draw would have brought are taken as in the hand although the draw was limited, doubled, or given to somebody else.
5. **repaired** (4514c2de, milled cards completed in a54c3c1d): Cards that a replacement exiles instead of putting them into a graveyard are still found in, and returned from, the graveyard later in the same resolution. For "one of the cards milled this way" the expected result of the sweep (Six finds nothing) was wrong: 701.17c finds the card in the exile it went to. Lumra, which speaks of all land cards in the graveyard, does not find them.
6. **repaired** (4514c2de): A permanent whose destruction was replaced is counted as destroyed, and is taken from the "graveyard" by a later instruction though it stayed.
7. **repaired** (4514c2de): "If you control …" is judged on the board before this resolution's moves, counters, taps, attachments, control changes and token doubling.
8. **repaired** (4514c2de): "If it is / has … then" about the object just changed reads it as it was before.
9. **repaired** (4514c2de): A life total is read as before the life this resolution already gained or lost.
10. **repaired** (4514c2de): "Life lost / gained this turn" leaves out what this resolution did before.
11. **repaired** (4514c2de): Counts of different names, devotion and party size ignore what this resolution moved or made.
12. **repaired** (4514c2de): Creatures "that entered this turn" leaves out the tokens this resolution just made.
13. **repaired** (4514c2de): A player's counters are read with the planned number, not the doubled one.
14. **repaired** (4514c2de): The size of an object that left in this resolution is the size before the resolution, without the counters or bonus it got just before leaving.
15. **repaired** (4514c2de): Keywords gained or lost earlier in the resolution through anything but a direct grant are missed.
16. **repaired** (4514c2de): A permanent that became a creature in this resolution takes no damage.
17. **repaired** (4514c2de): Prevention set up earlier in the same resolution does not stop its later damage.
18. **repaired** (4514c2de): A filter whose limit is a computed number uses the number from before the resolution.
19. **repaired** (4514c2de): A card just put into the graveyard by surveil can't be chosen by a later instruction.
20. **repaired** (4514c2de): Tokens made by this resolution are not there for most later instructions. A token a doubler added follows the one it was added to in a choice of one (see Open).
21. **repaired** (4514c2de): An Equipment or Aura this resolution just put onto the battlefield is not attached.
22. **repaired** (4514c2de): After a control change in the same resolution, later instructions still use the old controller.
23. **repaired** (4514c2de): Permanents that can't get counters are counted as having got them.
24. **repaired** (4514c2de): Life not gained from lifelink still counts as gained this way.
25. **repaired** (4514c2de): In a loop over the objects of a trigger, "it" is every one of them on each pass, and its numbers are the first one's.
26. **repaired** (4514c2de): When a pass of a loop does nothing, "it" is still the object of the pass before.
27. **repaired** (4514c2de): A number of an object this resolution picked itself (returned, found, put, discarded, milled, counters on a chosen one, token) is left to the players.
28. **repaired** (4514c2de): After discover, the number of the card discovered is asked of the player instead of read.
29. **repaired** (4514c2de): "A copy of it" after sacrificing something in the same resolution is left to the players.
30. **repaired** (4514c2de): A "when you do" trigger loses the object when it only was targeted or tapped, or is a new token.
31. **repaired** (4514c2de): Counts of cards exiled with, or tokens made with, the source leave out those of the same resolution.
32. **repaired** (4514c2de): Bolster compares toughness from before the resolution.
33. **repaired** (4514c2de): An exchange of life with toughness uses the toughness from before the resolution.
34. **repaired** (4514c2de): Whether something was tapped / untapped ("if you do") is judged on the old state, and a stun counter removed counts as untapped.
35. **repaired** (4514c2de): "Equipped / enchanted creature" after the Equipment moved in the same resolution is the old one.
36. **repaired** (4514c2de): "Remove all counters" does not see a kind of counter put just before.

## Disputed

- Bare "it" when a target was named and a later instruction picked another object without a target (tap target creature, sacrifice a creature, then a number of "it"). Left as it was. Reading A (608.2c, plain English order): the last object named. Reading B: the card would say "the sacrificed creature", so a bare "it" is the target (what the engine does). No deck card needs it.

## Judged differently from the sweep

- Fault 5, Six with a Rest in Peace effect: the sweep wanted nothing to be found. 701.17c says an ability that refers to a milled card can find it in the public zone it went to, so the land may be put into the hand from exile.

## Open

- In a choice of one creature, a token added by a token doubler is not offered on its own: it follows the token it was added to. No deck card found; needs a choice by real ids before the tokens exist.
- 903.9b: a commander bounced or tucked earlier in the resolution counts as in the hand or library for later instructions until its owner is asked at the end. (A shuffle in the same resolution does ask first.)
- A number read from "equipped creature" or "enchanted creature" is left to the players in some records. Not this class.
- rules/engine/keywordAbilities.ts:865 (noted by the sweep, outside its count) was not changed.

## Checks

- `npx jest rules` at the tip: 4150 passed, 15 failed. 14 are the failures of the base commit, same names (clauseWords, playCouncilWords, replayLibrary, seamScenes 01-09). The other, rulesBoard.test.tsx "Pay 2 life", waited too long for the screen in that run; it passed in the two full runs before and passes alone.
- tsc: 24 errors, none in a file of this branch. 23 are the known ones; the other is rules/scripts/matrix/sources.ts:141, in the base commit already.
- Replay games: none changed. two-5002, two-5031 and two-5038 fail on the base commit in the same way.
- One old test changed: dec22Playtest PA-08 expects the creatures of a log line in board order (same creatures and numbers).
- Speed: a loop of two instructions over 100 creatures 0.8 s against 0.36 s on the base commit, over 100 tokens made by the same spell 1.7 s (the base commit read that loop wrongly, so there is no like for like). Machine shared with other jobs.


## Sites (line numbers are those of the sweep)

| file:line | function | what it does | verdict | why | sites |
|---|---|---|---|---|---|
| rules/stack/resolve.ts:862, 852, 863 | fitsSpec | env and thatIid of the matcher | fixed (FAULT-1, FAULT-18) | played, see the faults file | 3 |
| rules/stack/resolve.ts:1237, 1399-1414 | resolveItem | targets still legal, intervening if | safe | read at the start of the resolution, before any instruction | 4 |
| rules/stack/resolve.ts:1264 (3 readers: 2388, 3307, 3374) | kw | keywords now | fixed (FAULT-15) | played, see the faults file | 4 |
| rules/stack/resolve.ts:1462 | knownAmounts | numbers for question words | fixed, played ("a question says the number as it is by then") | words of a question, stale board; not seen | 1 |
| rules/stack/resolve.ts:1476, 1508, 1484-1490 | amount | counters on this / that | safe | adds eventsNow; 1508 was repaired by somebody while I swept | 3 |
| rules/stack/resolve.ts:1514-1532 | amount | target player's permanents | safe | boardSoFar up to the current instruction; not played with control changes | 2 |
| rules/stack/resolve.ts:1545 | amount | counters on a player | fixed (FAULT-13) | played, see the faults file | 1 |
| rules/stack/resolve.ts:1558 | amount countPlayers.where | condition per player | fixed (FAULT-9) | played: resolution-8 "7" | 1 |
| rules/stack/resolve.ts:1566-1573 | amount | that_much, manifested, secret numbers, greatest discarded | safe | counted from what was done | 4 |
| rules/stack/resolve.ts:1569 | amount | permanents countered | fixed (FAULT-23) | played, see the faults file | 1 |
| rules/stack/resolve.ts:1576-1583 | amount | excess damage, discarded that fit | safe | own lists | 1 |
| rules/stack/resolve.ts:1587 | amount | tally numbers | fixed (FAULT-3) | right outside player loops | 1 |
| rules/stack/resolve.ts:1595 | amount | cards in hand | fixed (FAULT-4) | the count itself uses cardsIn; wrong through the planned draw | 1 |
| rules/stack/resolve.ts:1600-1629 | amount | mana value of exiled / that / spell | safe | a mana value does not change with counters or control | 3 |
| rules/stack/resolve.ts:1632 | amount | source as it last was | safe | srcLki | 1 |
| rules/stack/resolve.ts:1633 | amount | power / toughness of | fixed (FAULT-14, FAULT-27) | played, see the faults file | 1 |
| rules/stack/resolve.ts:1646 | amount | those cards | safe | lastCards | 1 |
| rules/stack/resolve.ts:1658 | amount | entered this turn | safe | moved cards added; tokens are FAULT-12 | 1 |
| rules/stack/resolve.ts:1666 | amount | mana spent | safe | fixed as it was cast | 1 |
| rules/stack/resolve.ts:1679-1689 | amount | everything else | fixed (FAULT-9, 10, 11, 12, 31) | played, see the faults file | 5 |
| rules/stack/resolve.ts:1761 | playersAll | its controller | fixed (FAULT-22) | played, see the faults file | 1 |
| rules/stack/resolve.ts:1781, 1808 | playersAll | combat and trigger players | safe | no instruction changes who attacked whom | 2 |
| rules/stack/resolve.ts:1810 | playersAll | controllers of attackers | safe, not played: a creature whose controller changes is removed from combat (506.4), so it no longer attacks that player | same shape as FAULT-22; not played | 1 |
| rules/stack/resolve.ts:1889 | registerDelayed | objects of a delayed ability | safe | matrix column delayed: 14 of 14; r14 | 1 |
| rules/stack/resolve.ts:1929, 1935 | zoneNow, cardsIn | zones now (108 and 11 readers) | fixed (FAULT-4, 5, 6) | the readers are right, `moved` is what is wrong | 2 |
| rules/stack/resolve.ts:1944 | charsNow | characteristics now (12 readers) | fixed (FAULT-14) | right while it is on the battlefield | 1 |
| rules/stack/resolve.ts:1989 | oneOfThose | one of those | safe | r5; wrong only through moved (FAULT-5) | 1 |
| rules/stack/resolve.ts:2016, 2023 | objects | each player's own targets by controller | safe, played ("each player own target is still that player after a control change"): the controller as the resolution began decides (608.2b), aimedUnder | same shape as FAULT-22; not played | 2 |
| rules/stack/resolve.ts:2041-2094 | objects that | which object "it" is | dispute | see dispute 1; the matrix is right for battlefield and card moves | 1 |
| rules/stack/resolve.ts:2058 | objects that | the group of a trigger | fixed (FAULT-25) | played, see the faults file | 1 |
| rules/stack/resolve.ts:2105 | objects equipped / enchanted | host | fixed (FAULT-35) | played, see the faults file | 1 |
| rules/stack/resolve.ts:2111 | objects source_of_that | source of a countered ability | safe | own list | 1 |
| rules/stack/resolve.ts:2114 | objects chosen_this_way | chosen earlier | safe | own list; used right after choose | 1 |
| rules/stack/resolve.ts:2154 | objects each / another_each | pool | fixed (FAULT-20) | tokens | 1 |
| rules/stack/resolve.ts:2160-2193 | objects a, chosen, another, up_to, one_or_more, any_number | pool, limits | fixed (FAULT-20) | played, see the faults file | 6 |
| rules/stack/resolve.ts:2017, target quantifiers | objects target, up_to_target, another_target, any_number_target | the legal targets | safe | r9 and every scene with a target | 4 |
| rules/stack/resolve.ts:2219 | moveEach | records the zone | fixed (FAULT-5, FAULT-6) | played, see the faults file | 1 |
| rules/stack/resolve.ts:2233, 2236, 2251, 2333 | walkersOf, attackWhom, tokensEnterAttacking | planeswalkers to attack | fixed, played ("a token enters attacking: a planeswalker that is yours by now is not offered"); 2251 and 2333 read the same list | ctx.charsOf; same shape as FAULT-16 and 22; not played | 4 |
| rules/stack/resolve.ts:2291, 2309 | toBattlefield, tokensEnterAttacking | overlay for entering | safe | entry is settled again as it is applied | 2 |
| rules/stack/resolve.ts:2337 | life | real change of life | safe | i6; replaced and forbidden changes | 1 |
| rules/stack/resolve.ts:2404, 2414 | damageTo | prevention, doubling | fixed (FAULT-17) | played, see the faults file | 1 |
| rules/stack/resolve.ts:2432 | damageTo | what is damaged | fixed (FAULT-16) | played, see the faults file | 1 |
| rules/stack/resolve.ts:2442 | damageTo | lifelink tally | fixed (FAULT-24) | played, see the faults file | 1 |
| rules/stack/resolve.ts:2496, 2498, 2663-2665 | eventsNow, countersNow, lifeNow, energyNow, tappedNow | accessors | safe | read | 5 |
| rules/stack/resolve.ts:2527-2533 | conditionNow | conditions about the board | fixed (FAULT-8) | played, see the faults file | 1 |
| rules/stack/resolve.ts:2571-2620 | localCondition did, this way, that_is justMoved |  | safe | r3, r12; justMoved read, not played with a stale type | 4 |
| rules/stack/resolve.ts:2642-2649 | localCondition controls |  | fixed (FAULT-7) | played, see the faults file | 1 |
| rules/stack/resolve.ts:2648 | localCondition controls, host |  | fixed (FAULT-35) | read; same line of cause as 2105 | 1 |
| rules/stack/resolve.ts:2685, 2973 | payWith, impossible | sacrifice as a payment | fixed (FAULT-20) | control changes: i3 right | 2 |
| rules/stack/resolve.ts:2694 | payWith | controlNow | safe | read | 1 |
| rules/stack/resolve.ts:3087, 3083 | newTargetsFor | targets for a copy | safe | board as it is, chosen when the copy is made | 2 |
| rules/stack/resolve.ts:3130-3138 | speaksOf | what "it" becomes | fixed (FAULT-26) | played, see the faults file | 1 |
| rules/stack/resolve.ts:3202-3231 | draw, with a player's own replacement |  | safe | counts what was really drawn | 1 |
| rules/stack/resolve.ts:3232-3237 | draw, mill |  | fixed (FAULT-4, FAULT-5) | played, see the faults file | 2 |
| rules/stack/resolve.ts:3250-3277 | discard | hand | safe | cardsIn; wrong only through FAULT-4 | 1 |
| rules/stack/resolve.ts:3306 | damage | source that left | fixed, played ("the source of damage that left") | same shape as FAULT-14; not played | 1 |
| rules/stack/resolve.ts:3323 | damage to each other |  | safe | Chandra-type scene d6: compares with the source | 1 |
| rules/stack/resolve.ts:3374-3377 | destroy |  | fixed (FAULT-6) | played, see the faults file | 1 |
| rules/stack/resolve.ts:3393 | sacrifice each |  | fixed (FAULT-20, FAULT-22) | played, see the faults file | 1 |
| rules/stack/resolve.ts:3397-3405 | sacrifice, tally |  | safe | controlNow and cantSacrifice checked | 1 |
| rules/stack/resolve.ts:3418 | sacrifice_rest |  | fixed (FAULT-20) | played, see the faults file | 1 |
| rules/stack/resolve.ts:3427 | sacrifice_rest, limits | ctx.overlay for total power | safe, played ("keep creatures with total power 3 or less") | not played | 1 |
| rules/stack/resolve.ts:3450-3518 | exile, bounce | count, links | safe | r14; the exiled-spell count not played | 2 |
| rules/stack/resolve.ts:3530 | turn_face_up | controller for the log | safe | only whose action it is | 1 |
| rules/stack/resolve.ts:3541 | tap, untap | did | fixed (FAULT-34) | played, see the faults file | 1 |
| rules/stack/resolve.ts:3560 | add_counters | stat of a paid object | safe | paid before the resolution | 1 |
| rules/stack/resolve.ts:3588 | attach |  | fixed (FAULT-21) | played, see the faults file | 1 |
| rules/stack/resolve.ts:3612, 3617 | create_token | copy of that / of the host | fixed (FAULT-29, FAULT-35) | played, see the faults file | 2 |
| rules/stack/resolve.ts:3652, 3653 | create_token | overlay for the copy | safe | copiable values only | 2 |
| rules/stack/resolve.ts:3743 | double |  | safe | charsNow / countersNow | 1 |
| rules/stack/resolve.ts:3799-3810 | becomes |  | safe | writes an effect, layers read it later | 3 |
| rules/stack/resolve.ts:3956 | search_library | limit of the search | safe | limit from amount(); wrong only through its faults | 1 |
| rules/stack/resolve.ts:4093 | surveil |  | fixed (FAULT-19) | played, see the faults file | 1 |
| rules/stack/resolve.ts:4279, 4304 | for_each objects | filter, loop | fixed (FAULT-25) | the filter at 4279 reads ctx.charsOf: unsure on its own | 2 |
| rules/stack/resolve.ts:4320, 4910 | for_each players, repeat |  | fixed (FAULT-26, FAULT-3) | played, see the faults file | 2 |
| rules/stack/resolve.ts:4363, 4163 | choose_one, may |  | safe | matrix: same as without them; r3 | 2 |
| rules/stack/resolve.ts:4386-4550 | dig, reveal_until |  | safe | r18 | 2 |
| rules/stack/resolve.ts:4604-4622, 4169 | cast_free, may | overlay for permissions | safe | a cast is checked again as it is made | 4 |
| rules/stack/resolve.ts:4881 | fight |  | safe | power by charsNow; damage is FAULT-16 | 1 |
| rules/stack/resolve.ts:4944 | rule control |  | fixed, played ("a rule about a stolen creature") | table controller; not played | 1 |
| rules/stack/resolve.ts:4989 | rule | whose untap step | fixed, played ("a rule about a stolen creature") | table controller; not played | 1 |
| rules/stack/resolve.ts:4997 | spells in general |  | safe | stack is not projected but does not change inside a resolution | 1 |
| rules/stack/resolve.ts:5065, 5066 | join_attack |  | fixed, played ("a land that became a creature joins the attack") | type from ctx.charsOf; not played | 2 |
| rules/stack/resolve.ts:5118-5136 | reflexive |  | fixed (FAULT-30) | played, see the faults file | 1 |
| rules/stack/resolve.ts:5133 | reflexive lki |  | fixed, played ("when you do after a sacrifice: the size the creature last had") | same shape as FAULT-14; not played | 1 |
| rules/stack/resolve.ts:5149, 5164, 5210 | remove_counters, move_counters | kinds | fixed (FAULT-36) | 5164 played; the other two read, same expression | 3 |
| rules/stack/resolve.ts:5322, 5585 | set_life, exchange_life |  | safe | lifeNow | 2 |
| rules/stack/resolve.ts:5412 | search_player |  | safe | hidden zones, front faces | 1 |
| rules/stack/resolve.ts:5494 | choose an object |  | fixed (FAULT-2) | played, see the faults file | 1 |
| rules/stack/resolve.ts:5604, 5606 | exchange_life | toughness | fixed (FAULT-33) | played, see the faults file | 2 |
| rules/stack/resolve.ts:5640 | exchange_control | controllers | fixed, played ("an exchange of control after another control change") | not played after an earlier control change | 1 |
| rules/stack/resolve.ts:5659-5725 | end_turn, reselect_attack_target |  | safe | combat as it is | 4 |
| rules/engine/keywordActions.ts:28 | isLandCard | card front | safe | printed face | 1 |
| rules/engine/keywordActions.ts:36 | hasSubtype (amass) |  | fixed, played ("amass finds the Army a creature became") | ctx.charsOf; a type gained in this resolution not seen; not played | 1 |
| rules/engine/keywordActions.ts:58 | inChosenOrder | controller | fixed, played ("explore: whoever controls them by now says the order") | order only; FAULT-22 shape | 1 |
| rules/engine/keywordActions.ts:88-230 | cascade, exile_until_cast, hideaway, investigate |  | safe | library[] and moveEach | 4 |
| rules/engine/keywordActions.ts:197 | populate |  | fixed (FAULT-20) | played, see the faults file | 1 |
| rules/engine/keywordActions.ts:218-256 | adapt, renown, monstrosity |  | safe | countersNow and own events; times planned as said | 3 |
| rules/engine/keywordActions.ts:257 | amass |  | safe | keeps its own list of Armies made; doubling is settled as counters are put | 1 |
| rules/engine/keywordActions.ts:407 | blight |  | fixed (FAULT-20) | played, see the faults file | 1 |
| rules/engine/keywordActions.ts:426 | discover |  | fixed (FAULT-28) | the card is not recorded as "it" | 1 |
| rules/engine/keywordActions.ts:457 | recruit |  | fixed (FAULT-4) | read; same lines as connive, not played | 1 |
| rules/engine/keywordActions.ts:482-487 | bolster |  | fixed (FAULT-20, FAULT-32) | played, see the faults file | 1 |
| rules/engine/keywordActions.ts:526 | Ring-bearer |  | safe | uses boardSoFar: the pattern the others lack | 1 |
| rules/engine/keywordActions.ts:300-634, others | suspect, exert, plot, saddle, solve, goad, earthbend, manifest, venture, airbend, monarch, firebend |  | safe | zoneNow and own events; plot falls back to everything moved to exile (not played) | 12 |
| rules/engine/keywordActions.ts:635 | proliferate |  | fixed (FAULT-20) | kinds already include this resolution's counters; raw numbers, only > 0 matters | 1 |
| rules/engine/keywordActions.ts:668 | connive |  | fixed (FAULT-4, FAULT-22) | played, see the faults file | 1 |
| rules/engine/keywordActions.ts:692 | explore |  | fixed (FAULT-22) | played, see the faults file | 1 |
