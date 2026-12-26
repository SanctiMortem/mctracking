# Interactions council, 25 December 2026

Branch `claude/interactions-council-8d31de`. The second pass on engine interactions: twelve decks the earlier councils covered least, each played for what it is built to do, compared with the Comprehensive Rules; then the open questions of the earlier councils.

**How.** Four players (a smaller model) wrote each deck's plan and its signature interactions, said what the rules require, ran them with the real cards through the live engine (`rules/scripts/judge-sim/scene.ts`), and played ten full games against the computer. Six auditors (a larger model) then derived every suspected fault again from the rules, reran it, checked about 100 of the rows called "right", and fixed the class of each confirmed fault with tests. The players' scripts print the table and were read by eye; what is asserted lives in the tests.

Nothing here was tried on a real phone.

## In short

| Deck | Played | Right | Wrong | By hand |
|---|---|---|---|---|
| Kolodin | 18 | 17 | 0 | 1 |
| Tuvasa | 18 | 13 | 2 | 3 |
| Gods | 20 | 19 | 1 | 0 |
| Hearthhull, the Worldseed | 15 | 12 | 1 | 2 |
| Goldwaker (Vihaan) | 19 | 15 | 4 | 0 |
| Elves (Tyvar the Bellicose) | 21 | 18 | 2 | 1 |
| Errant and Giada | 17 | 16 | 1 | 0 |
| Defenders (Arcades, the Strategist) | 18 | 17 | 1 | 0 |
| Captain Howler, Sea Scourge | 16 | 15 | 1 | 0 |
| Ingris Stingerquill | 15 | 14 | 0 | 1 |
| Cascade and lands (Averna) | 19 | 17 | 2 | 0 |
| Landing Party (Kirk) | 17 | 14 | 2 | 1 |
| **All** | **213** | **187** | **17** | **9** |

- **Every fault confirmed is fixed**, except the ones under "Left open". The auditors overturned none of the results called right, but one (C13) hid a fault, and three scripts (G8, L13, Goldwaker 13) had not shown what they claimed; G8 and L13 were proved again, Goldwaker 13 only in part.
- **Worst for a real game:** Goreclaw's discount never applied; "exile it" on a dies trigger did nothing; "that creature" pointed at the card that set the trigger off, not at the one the ability had just moved or targeted; a commander kept a cheap cast after an exile effect; "Take it back" on a trigger jammed the engine.

- **Stability:** 160 seeded games between decks played by the computer (124 with two seats, 36 with four; 3,112 turns, 38,610 steps): no stall, no stuck engine, no exception. One more game (seed 5056) was stopped unfinished: a Scute Swarm board past 500 permanents, still advancing. See "Stability and speed".

## Faults found and fixed

Tests: `interactionsPlay1.test.ts` to `interactionsPlay4.test.ts`, `interactionsOpen.test.ts`, `interactionsStrategy.test.ts` in `__tests__/unit/rules/`; phone: `castingCostsPhone`, `targetsMust` in `__tests__/unit/hooks/`.

| Id | What was wrong | Rule | Sev. |
|---|---|---|---|
| P1-01 | A copy effect with no creature chosen turned the enchanted creature into a copy of the Aura, and it died (Secret Invasion). "That" is now nothing when nothing was chosen; what follows an unread choice is left by hand | 608.2c, 707.2 | 1 |
| P1-01b | A copy that lasts while its source stays never turned back | 611.2b | 1 |
| P1-02 | "Lose all abilities" then "destroy all" in one spell: dies abilities still triggered (Final Showdown). Each instruction looks back at the board the one before it left | 608.2c, 603.10a | 1 |
| P1-03 | The computer paid any spell with a filter land's legendary-only mana | 106.6 | 1 |
| P1-04 | "Any number of" in a search found one (The World Tree) | 701.23b | 2 |
| P1-05 | Question words: Dance of the Manse, Weaver of Harmony, Ilharg | | 5 |
| P1-06 to 08 | By hand before, exact now: Calix's −3 (610.3), Karmic Justice (701.8), Midnight Crusader Shuttle (508.4) | | 4 |
| P2-01 | "Whenever … dies, exile it" (or return it to hand) did nothing (Serpent's Soul-Jar, Mari) | 400.7e, 603.6c | 1 |
| P2-02 | "Remove a counter. If you do …" paid out with nothing to remove (Mari) | 118.12, 608.2d | 1 |
| P2-03 | A doubler destroyed by a spell still doubled what the same spell then made (Blood Money). Tokens, counters, life, damage, draws, mill, moves | 608.2c, 614.4 | 1 |
| P2-04 | Automatic payment saw one colour per land with Dryad, Yavimaya or Urborg | 305.6 | 2 |
| P2-05 | Retrace given to graveyard cards was not offered, and the fallback cast for free (Six) | 702.81a | 2 |
| P2-06 | Extra mana from a triggered mana ability counted as the tapped creature's (Tyvar with Leyline of Abundance). A creature whose colour is settled during payment never set Tyvar off | 106.3, 605.1b | 1 |
| P2-07 | "Was Treasure mana spent?" was asked of the player, in broken words (Alchemist's Talent) | 603.4, 601.2h | 3 |
| P2-08 | Forgotten Cellar's exile instead of graveyard: by hand before, exact now | 614.1a | 4 |
| P3-01 | A permission to cast followed the card to another zone (a commander after airbend or plot); also after leaving exile and coming back, for adventures and "until" exiles | 400.7, 716.3d, 903.9a | 1 |
| P3-02 | A choice over a stated total was accepted and then wiped (Slaughter the Strong); "different names", crew and targets with a total or a shared type too. Now refused and asked again | 608.2d, 601.2c | 1 |
| P3-03 | "Take it back" on a trigger's target jammed the engine and lost the trigger; another seat could cancel a question that wasn't its own | 603.3d | 2 |
| P3-04 | "Partner with" gave the target player no way to decline | 702.124j | 4 |
| P3-05 | An empty copy question (Mockingbird) | 608.2d | 5 |
| P4-01 | A copy exception that sets power and toughness by a count was skipped (Colossal Clone Master) | 707.9a, 707.9d | 1 |
| P4-02, P4-04 | "It / that creature" was the object that set the trigger off, though the ability had moved, targeted, chosen or made one itself. Six app-deck cards: Farragut, Retreat to Coralhelm, Noxious Gearhulk, Phyrexian Delver, Disciple of Freyalise, The Wondrous Wasp | 608.2c, 608.2h | 1 |
| P4-03 | "One mana of any type that land produced" gave any colour from a two-colour land (Zendikar Resurgent, Mirari's Wake); and a dual land was offered as both colours at once | 106.12a, 106.1b | 1 |
| P4-05 | Rashmi asked twice, and a card that couldn't be cast stayed on the library | 608.2c, 608.2d | 1 |
| P4-06 | "A spell was warped this turn": by hand before, exact now (Elegy Acolyte) | 702.185 | 4 |

## The open items, replayed

| Item | Verdict | What happened |
|---|---|---|
| J-22, "one or more" triggers (603.2c, 608.2c) | was wrong, fixed | Instructions followed one after another are separate events. A new event starts at a different verb, a chosen mode, a fused half, a cost paid during the resolution, the spell's own card leaving. The same verb twice in a row stays one event unless the record says `newEvent`: a missed trigger was judged better than a double one. Cracked Earth Technique and Call of the Death-Dweller are marked |
| J-66, order of your own permanents entering together (613.7m) | was incomplete, fixed | Asked only when two of them have static effects that contradict each other in one layer and the order changes the board, or later could. Not asked for two that both take control of the same thing |
| J-75, a permanent that isn't a creature has no power (208.3) | was wrong, fixed | The rules no longer count a Vehicle's printed numbers ("greatest power", "power 4 or greater", "damage equal to its power", last-known information). The board still shows them, as decided before |
| Goreclaw's discount with Beast Whisperer (601.2f, 604.3) | was wrong, fixed | The discount applied to no creature spell. Now power 4 or more costs {2} less, after increases, generic mana only; not for X creatures, Adventure halves, face-down casts or bestowed Auras. Beast Whisperer draws on the cast. Gwenna had the same fault |
| Inscription of Abundance without enough mana (601.2g-h, 734.1) | was wrong, fixed | A kicked cast with too little mana went on the stack with the mana gone. Now it is taken back, with a message. A kicker chosen after the lands were named takes the rest from other lands and says so |
| Ilharg's mana cost | right | {3}{R}{R} in all our card data; nothing alters it. Checked against local data only |
| Insidious Fungus, third mode (608.2c) | right | Draws first; the drawn land can be chosen |
| Nashi's casting cost (118.9a, 202.3) | partly wrong, fixed | Dash was accepted in place of paying life, the life was the whole card's value and not the cast half's, and the phone asked for the mana |
| Graveyard cards castable for free (601.3) | wrong on the phone menu, fixed | The engine always asked first and the computer never did it, but the phone's menu offered free, dash and overload casts from the graveyard and exile |
| Blasting Station's untap (603.3b, 117.3b) | right | It waits on the stack and both players get priority; the default pass level passes for you by design |
| Many Scute Swarms | faster, not solved | See "Stability and speed" |

## Stability and speed

`rules/scripts/ai-audit.ts`, engine time limits raised as that script does. Two seats, 40 turns: seeds 5001 to 5125. Four seats, 30 turns: seeds 6001 to 6036.

| | Games | Finished by a win | Reached the turn limit | Stalls, stuck, exceptions |
|---|---|---|---|---|
| Two seats | 124 | 124 | 0 | 0 |
| Four seats | 36 | 12 | 24 | 0 |

- **Not finished: seed 5056** (Skullbriar against Toph, Hardheaded Teacher). On turn 26 the board had 146, then 273, then 524 permanents as Scute Swarm doubled with each land. It was still answering, more slowly each time. I stopped it.
- **Slow steps** (over 8 s on a Mac at load 80 to 600, so clock times say little): the longest others were 26 to 29 s in seed 6035, four seats, turn 23.
- **Scute Swarm, processor time for one landfall** (one run each, about ±20%): 32 swarms 550 to 375 ms, 128 swarms 5,400 to 3,500 ms, 512 swarms 40 to 33 s. Attacks are not faster at 128 or 512. On a phone the engine pauses between resolutions ("N more on the stack"); these games run without that pause. A real fix treats identical tokens as one pile.
- **The computer's refused plays.** Fourteen tries in these games (the play council's runs had none); no game stopped on one. One kind came from this council's stricter payments: the computer kicked with the mana for the kicker but not for both, so the spell came back and its turn was lost. Two kinds were older: it tried to cast again, in answer to the opponent, a spell of its own already on the stack, and it tried retrace with no land to discard. Fixed: `aiKicker.test.ts`. Left for the computer-play session: with offspring and squad it still says yes first, is refused, then casts without it. That loses nothing.
- **Once more with those fixes:** 24 new games (seeds 5201 to 5220 with two seats, 6101 to 6104 with four): no stall, no exception, no refused play.

## Left open

- **For the owner: a plain cost left short.** By 601.2h a spell whose cost isn't fully paid goes back. Only casts with a kicker or another chosen extra cost do that now. Without one it is still cast with "pay it by hand", because an earlier council chose that (PC-52, PC-63) and the phone asks before paying short. Refusing it too is a small change plus eight tests. I kept it.
- ~~By hand, with a note: miracle, behold, Worldsoul's Rage, Neyali, Pavel Chekov.~~ Done by the coverage work the same day, with a test each (`coverageB.test.ts`); so are the other by-hand interactions of this council. What is still by hand in the app's decks: `docs/ENGINE_COVERAGE.md`.
- **"Destroy A. Destroy B."** in one resolution counts as one event unless the record marks it. Inside one pass of "for each", different verbs aren't split.
- A cascade that finds a card with no legal target still offers the cast, then refuses it with a note (601.2c). ~~The same with Rashmi leaves the card on the library.~~ Rashmi puts it in the hand (`coverageC.test.ts`).
- A doubler made as a token copy, then more tokens in the same resolution with no card moving: read from the board before.
- "Counter target creature spell with power N or less" isn't checked on the stack. No card in the decks has it.
- Creatures whose power the engine can't count (Tarmogoyf, Malignus, Lord of Extinction) get Goreclaw's "can't tell" note.
- Two effects that both take control of one permanent entering together: no question about their order.
- Arcane Denial asks yes or no, then one or two; the result is right. Vihaan asks at combat with no Treasure. Nalfeshnee's label repeats itself. Astonishing Spider-Man's question says "times discards happened" and counts cards.
- For the "computer play" session: its casts are not strict (a payment that falls short still goes "by hand"); it keeps the order offered in the J-66 question; it names lands for a card it casts for life and may skip that cast without them.

The other points of this list were looked at again by the coverage work and stay as they are: each is a rare case that no card in the app's
decks gets wrong today, a wording, or (the plain cost left short) the owner's decision.

## What the table must show (for the see-and-use session)

Done here, small, not looked at on a phone:
- Total power or mana value so far, Confirm off while over the limit, cards that don't fit greyed with the reason (P3-02).
- No "Take it back" on a trigger's target, with a line saying it must be chosen (P3-03).
- The order question for permanents entering together (#1 oldest, last is newest and wins) (J-66).
- "Exile, not graveyard" among a player's effects (P2-08); a menu row that says a cast is for life (Nashi; it doesn't show the number).
- The colour of extra mana, through the normal option question (P4-03).

To check or build:
- Every permission to cast: which card, what it costs, from where, and that it ends when the card moves.
- A Retrace row on graveyard cards under Six, and the land to discard.
- Counters on cards in exile (Mari's hit counters) and the Soul-Jar's cards as castable.
- The World Tree and searches like it: several picks. Secret Invasion: an optional target. Calix: two target questions with the same text.
- What a restricted source's mana may pay for (Great Hall, Mech Hangar), and mana kept past its step (Colossal Plow, Mana Drain).
- Who has haste, on the permanent; a copy's real size.
- For replacement effects in an order you choose, the number each order gives. For many identical triggers, one "any order" button (Tempt with Vengeance made 18). Several Treasures sacrificed in one pick.
- With Errant and Giada out, the top card in plain view even when it can't be cast.
- "Total mana value: …" and the refusal for a kicker left short are still in English only.

## Decisions taken

- A half-read ability never guesses: once an unread instruction picks an object, what speaks of "it" is by hand.
- "It" is the last object the ability itself named; if it named none, it is nothing. Written down for record writers in `rules/COUNCIL.md` 18q.
- Triggers that say "one or more" may be missed in a rare unmarked case rather than fire twice.
- A plain cost left short stays "by hand" until the owner says otherwise.

## Running it again

Scenes: `rules/scripts/judge-sim/scene.ts`. Its stock basics have no text and make no mana; put real basics in when payment matters. A full game against the computer: `rules/scripts/strategy/PLAY.md`. The scripts of this council stayed out of git (`rules/scripts/scratch/ic/`).

## Decks and interactions

"As first played" is on the starting commit (`87a88cbf`); "Now" is this branch.

### Kolodin

**Plan.** Kolodin on turn 2 makes every Vehicle and Mount that enters a creature with haste, so a Vehicle attacks or uses its enter trigger the turn it lands. The deck snowballs with attack triggers (Skysovereign, Reaver Titan, Parhelion II, RMS Titanic into Treasures into bigger Vehicles) and wins on turns 8-11 by flying damage and Cannon/Gatling damage to every opponent. It protects Kolodin and keeps enough crew; uncrewed Vehicles survive wraths.

| # | Interaction | Seats | CR | As first played | Now |
|---|---|---|---|---|---|
| K1 | Knight Paladin enters with Kolodin: two triggers, order chosen, 4 damage to each opponent (5 real lands) | 4 | 603.3b | OK: order asked; 36/36/36; Paladin 6/6 creature with haste | right |
| K2 | Skysovereign enters and attacks the same turn, 3 damage each time | 2 | 702.122, 603.2 | OK: Dragon 5/5 took 3+3 and died | right |
| K3 | Prydwen + Sol Ring: Knight 4/4 this turn, 2/2 next turn; Prydwen itself makes none | 2 | 603.6, 613.4c | OK | right |
| K4 | Vertibird under Depala + Tempered Steel + Salvation Engine | 2 | 613.4a-c | OK: 8/9; the uncrewed Engine gets nothing | right |
| K5 | Crew, opponent Swords the crewer in response | 2 | 602.2b, 608 | OK: cost stays paid; Copter animates; +2 life | right |
| K7 | Kolodin exiled with its Vehicle trigger on the stack; to command zone | 2 | 113.7a, 903.9a, 903.8 | OK: trigger still resolved; tax applied on recast | right |
| K8 | Opponent's turn: Eiganjo channel on an attacker, {1} less for Kolodin | 2 | 602.2b, 601.2f | OK: paid {1}{W}; 4 damage on 5/5 | right |
| K9 | Full Throttle + Reaver Titan: three combats, 5 to each opponent per attack; a player leaves | 4 | 505.1a, 800.4a | OK: Cara/Dani 25, Opp dead | right |
| K10 | Interface Ace crews by toughness, untaps once, crews again (Astor's crew 1) | 2 | 603.2, 702.122 | OK | right |
| K11 | Titanic 7 damage, 8 Treasures (Magda's crew trigger too), Magda sacrifices 5 for Parhelion II, Oswald Treasure to mana value 1 | 2 | 603.2, 701.23 | OK: exact zones | right |
| K12 | Midnight Crusader Shuttle villainous choice, both options | 3 | 701.55, 508.4 | BY HAND: control and tap done; "attacking that player" by hand (known B12b-08) | fixed: exact now (`join_attack`) |
| K13 | Nautiloid Ship exiles the third player's graveyard, hits the second, takes a creature | 3 | 607.2 | OK: Dragon entered under my control | right |
| K14 | Unidentified Hovership: leaves, owner manifests dread; commander that went to command zone gets nothing | 2 | 607.2a, 701.62 | OK: both cases | right |
| K15 | Valor's Flagship cycled with X=3 (6 lands): tokens resolve before the draw | 2 | 702.29c | OK: 3 Pilots, then 1 card | right |
| K16 | Mech Hangar restricted mana vs Sol Ring | 2 | 106.6 | OK: restricted mana not spent (see note 1) | right |
| K17 | Armed and Armored attaches Aetherspark to Depala, she connects | 2 | 301.5, 606 | OK: 3 loyalty added | right |
| K18 | Cloudspire Coordinator after two Vehicles entered, one died | 2 | 608.2h | OK: X=2 | right |
| K19 | Colossal Plow mana kept to main phase 2 and spent | 2 | 106.4, 500.5 | OK: paid Lita after combat | right |

### Tuvasa

**Plan.** Cheap enchantment creatures and cost reducers into draw engines (Sythis, Enchantress, Eidolon, Satyr, Archon). Tuvasa grows with every enchantment and wins by commander damage around turns 7-9; otherwise Sigil, Archon or Hallowed Haunting flood the board. It protects the enchantments (Sterling Grove, Lecture Hall, Destiny Spinner) and taxes or exiles the attackers.

| # | Interaction | Seats | CR | As first played | Now |
|---|---|---|---|---|---|
| T1 | Journey to Nowhere destroyed with its trigger on the stack | 2 | 603.6c, 607.2a | OK: creature exiled forever | right |
| T2 | Banishing Light destroyed with its trigger on the stack | 2 | 610.3a | OK: creature never leaves | right |
| T3 | Hold priority: Weaver of Harmony copies Eidolon's trigger | 2 | 707.10, 117 | OK: 2 cards (question wording | right |
| T4 | Dance of the Manse X=6, 8 lands | 2 | 613.4b, 601.2c | OK: 4/4s, 5/5 with Wake; Auras and mv 9 not offered | right |
| T5a | Final Showdown "destroy all" alone: Enduring Vitality returns as an enchantment | 2 | 603.6c | OK | right |
| T5b | Final Showdown "lose all abilities" + "destroy all" in one spell | 2 | 608.2c, 603.10a | WRONG: dies triggers still fire | fixed (IC-P1-02) |
| T5c | Three modes, one creature chosen for indestructible | 2 | 702.172, 613.1f | OK: it survives | right |
| T6 | Opponent's Ondu Inversion vs Karmic Justice | 2 | 603.10a | BY HAND: known; nothing at all is said at the moment it matters | fixed: exact now |
| T7 | Secret Invasion on Tuvasa / a Bear | 2 | 608.2, 707.2 | WRONG: the enchanted creature dies | fixed (IC-P1-01) |
| T8 | Calix -3, then the protected enchantment destroyed | 2 | 610.3 | BY HAND: loyalty paid, nothing exiled, note says so | fixed: exact now |
| T9 | Elspeth Conquers Death I and II, opponent casts on their turn | 2 | 714, 601.2f | OK: exile; {2}{R} asked for Lab Bolt | right |
| T10 | Redress Fate drawn first in the turn | 2 | 702.94a | BY HAND: known B13b-07 | open: miracle by hand |
| T11 | Grasp of Fate with three opponents; one leaves, then the controller leaves | 4 | 800.4a, 610.3 | OK: exiled cards return when Grasp's owner leaves | right |
| T12 | Estrid copies Mirari's Wake | 2 | 707.2, 613 | OK: Bear 4/4; Plains gives 3 | right |
| T13 | Yuna returns Enduring Vitality with finality, it is destroyed | 2 | 122.1h, 603.6 | OK: exiled, no return | right |
| T14 | Sanctum Weaver pays the rest of Sigil with Wake | 2 | 106, 605 | OK: 3 from Weaver + 2 from Plains | right |
| T15 | Rite of Harmony + Omen (flash) + Companion, then flashback | 2 | 603.2, 702.34 | OK: 4 cards, order asked, Rite exiled | right |
| T16 | Sandwurm Convergence with a flyer and three seats | 3 | 508.1c | OK: refused at me, legal at Cara | right |

### Gods

**Plan.** Ramp and fix colours to five, then Jodah, Sisay or The Prismatic Bridge to put legends and Gods out for free. Devotion turns the Gods into indestructible attackers around turns 7-10; Klothys, Mogis and Axonil drain the table. It protects with counters and wipes that its indestructible Gods survive.

| # | Interaction | Seats | CR | As first played | Now |
|---|---|---|---|---|---|
| G1 | Bridge killed, recast with tax 2, killed again, Esika face with tax 4 (7 lands each) | 2 | 903.8, 903.9a, 712 | OK: tax shared across faces | right |
| G2 | Valki ETB with 3 opponents, then X=2 copy | 4 | 607, 707 | OK: one creature per opponent; 2/2 copy | right |
| G3 | The World Tree: "any number of God cards" | 2 | 701.23 | WRONG: only one may be picked | fixed (IC-P1-04) |
| G4 | Mana Drain on opponent's turn, mana at my main | 2 | 603.7 | OK: 6 colourless | right |
| G5 | Arcane Denial delayed draws | 2 | 603.7 | OK: exact (wording | right |
| G6 | Supreme Verdict: indestructible stays, both Ojers come back as tapped lands | 2 | 702.12, 603.6c | OK: order asked | right |
| G7 | Axonil turns Klothys and Mogis 2 damage into 4 | 4 | 614.1a | OK: 32/32/32, me 42 | right |
| G8 | Devotion falls in combat: Iroas stops being a creature and leaves combat; Bear still protected, menace enforced | 2 | 506.4, 613.1d | OK | right |
| G9 | Athreos: choose which opponent may pay 3 life | 4 | 603, 118.12 | OK: card returned | right |
| G10 | Sisay power 9 (Jodah), search below it | 2 | 613.4c, 701.23 | OK: mv 10 not offered | right |
| G11 | Anzrag blocked: untap and extra combat | 3 | 505.1a | OK: second attack made | right |
| G12 | Capitoline Triad emblem, Jodah on top | 2 | 613.4b-c | OK: Bear 9/9, Jodah 11/11 | right |
| G13 | Ephara draws on the opponent's upkeep only after a creature entered | 3 | 603.4 | OK | right |
| G14 | Ilharg puts a creature attacking a third player; returns; Ilharg dies | 3 | 508.4 | OK: third from top (wording | right |
| G15 | Djeru and Hazoret dig and free cast | 2 | 608.2g | OK: Iroas cast free | right |
| G16 | Primevals' Glorious Rebirth with two Jodahs; refused without a legend | 2 | 704.5j, 205.4e | OK: keep-which asked | right |
| G17 | Counter war: Farewell, their Negate, my Veto holding priority; commander exiled | 2 | 117, 608.2b, 903.9a | OK: Negate countered, command zone offered | right |
| G18 | Swan Song on their Farewell, on their turn | 2 | 701.6 | OK: Bird for them | right |
| G19 | Tibalt cast from hand, +2, cast their card with any mana | 2 | 712, 609.4b | OK | right |
| G20 | Ojer Kaslem combat damage: reveal 6, creature and land | 2 | 510, 701.20 | OK: question states the limits | right |

### Hearthhull, the Worldseed

**Plan.** Lands are the engine: extra land drops, lands from the graveyard, fetches and Scapeshift/Harrow feed landfall (Tannuk, Lotus Cobra, Scute Swarm, Mossborn Hydra, Ancient Greenwarden doubling). Station Hearthhull to 8 with one big creature (Gitrog), then every land sacrificed drains 2 from each opponent. It usually takes over around turns 7-10 by drain plus a huge Ashaya/Scute board. It protects the station piece and graveyard access (Greenwarden, Conduit, Excavator, Walk-In Closet).

| # | Interaction | Seats | CR | As first played | Now |
|---|---|---|---|---|---|
| 1 | Ashaya: creature entering is landfall (Tannuk) | 3 | 613.1d, 305.7 | OK: 1 damage to each opponent; Forest really paid | right |
| 2 | Safekeeper sacrifices a Bird (a land under Ashaya) with Hearthhull 8+ and Gitrog | 3 | 701.21, 400.7 | OK: drain 2 each, no Gitrog draw (not a land card in graveyard) | right |
| 3 | Springheart on Lotus Cobra: order triggers, pay {1}{G} with Cobra's mana | 2 | 603.3b, 707.2 | OK: order asked, token Cobra 2/1 without the Aura bonus | right |
| 4 | Greenwarden + Traveling Chocobo, Tannuk + Nissa, one land | 2 | 603.2d | OK: three of each; 3 damage, one draw, one Nissa reveal | right |
| 5 | Hearthhull from command (Dryad mana), Assassin's Trophy, 903.9a, recast with tax | 2 | 903.8, 903.9a, 305.6 | OK: command zone asked, tax {2} right; works only with sources picked by hand | OK; automatic payment fixed (IC-P2-04) |
| 6 | Harrow: sacrifice cost, Gitrog + drain ordered, two Scute copies | 4 | 601.2h, 603.3b | OK: drain before Harrow resolves; 3 Scute Swarms | right |
| 7 | Six: retrace a permanent from the graveyard | 2 | 702.81a, 613.1f | WRONG | fixed (IC-P2-05) |
| 8 | Draw ability, Trophy kills Hearthhull in response | 2 | 113.7a | OK: ability still resolves, Gitrog draws | right |
| 9 | Boseiju channel on opponent's turn, two legends | 2 | 602.2, 601.2f | OK: cost {G}; opponent searches any basic land type | right |
| 10 | Forgotten Cellar unlocked, land sacrificed | 2 | 614.1a | BY HAND: note "graveyard-bound cards exiled instead, do it by hand"; Gitrog then draws | fixed: exact now (IC-P2-08) |
| 11 | Worldsoul's Rage X=3, lands from hand and graveyard | 2 | 608.2 | BY HAND: damage right, lands "do it by hand" (with note) | open: lands by hand |
| 12 | Scythecat Cub + Mossborn Hydra, order chosen | 2 | 603.3b | OK: Cub first gives 4 counters | right |
| 13 | Shifting Woodland copies Greenwarden (delirium) | 2 | 707.2, 613.1a | OK: 5/7 non-land until cleanup | right |
| 14 | Opponent dies to a Tannuk ping, then Burgeoning | 4 | 800.4a | OK: player leaves; Burgeoning asked on the next opponent's land | right |
| 15 | Entish Restoration with a power 5 creature | 2 | 608.2 | OK: up to three basics | right |

### Goldwaker (Vihaan)

**Plan.** Make Treasures in bulk (Xorn, Mondrak, Exalted Sunborn, Elspeth multiply them), then Vihaan turns them into 3/3 hasty Constructs at combat, or Revel in Riches / Knuckles win at upkeep. Aristocrat payoffs (Marionette, Zulaport, Mahadi, Meathook) make deaths and sacrifices damage. It wins around turns 8-10 with one big animated swing or a drain loop. It protects the doublers and Vihaan.

| # | Interaction | Seats | CR | As first played | Now |
|---|---|---|---|---|---|
| 1 | Xorn + Mondrak + Sunborn, one Treasure | 2 | 616.1 | OK: order asked; 8 (Xorn first) | right |
| 2 | Alchemist L3 + Rain of Riches + Smaug, spell paid with Treasures | 3 | 603.3b, 702.85 | WRONG: cascade and Smaug right; L3 asks a broken question | fixed (IC-P2-07) |
| 3 | Swords on Goldspan: Treasure trigger above, Deadly Dispute sacrifices Goldspan | 2 | 608.2b | OK: Swords fizzles, draw 2 | right |
| 4 | Shadow: split second when artifact mana spent | 2 | 702.61a | OK: opponent's Swords refused | right |
| 5 | Vihaan animate + Tempered Steel + Olivia + Mari attack | 2 | 613, 510 | WRONG: sizes, haste, deathtouch right; Mari draw and Treasures wrong | fixed (IC-P2-02) |
| 6 | Jan Jansen sacrifices an animated Treasure, Xorn | 2 | 616 | OK: 3 new Treasures | right |
| 7 | Great Train Heist, all modes, extra combat | 3 | 702.172, 500.8 | OK: untap, first strike, tapped Treasures, second combat | right |
| 8 | Blood Money with doublers + Zulaport/Marionette | 4 | 608.2c, 603.10a | WRONG: drain right; Treasure count wrong | fixed (IC-P2-03) |
| 9 | Vihaan exiled: a Treasure made this turn is a sick creature | 2 | 302.6 | OK: no mana from it | right |
| 10 | Hell to Pay X=5 on a 2/2 with Xorn | 2 | 120.4a | OK: 3+1 tapped Treasures | right |
| 11 | Kalain: Vihaan cast with 3 Treasure mana | 2 | 614.1c | OK: 3 counters | right |
| 12 | Face-Breaker sacrifices a Treasure on opponent's turn, casts the card | 2 | 601.2 | OK: wrong-colour payment accepted with a "pay by hand" note (by design) | right |
| 13 | Jasper Flint exiles X of an opponent's library; that player leaves | 3 | 800.4a | OK | right |
| 14 | Meathook X=2 + Mahadi end step | 4 | 704.5f, 603.4 | OK: 3 Treasures, +3 life | right |
| 15 | Neyali + Vihaan + Caretaker's Talent | 3 | 702.4 | OK: double strike, one draw; playing the exiled card by hand (note) | open: playing the exiled card by hand |
| 16 | Fireweaver + Elspeth + Xorn, Big Score | 3 | 616.1 | OK: order asked, 6 Treasures, 6 damage each | right |
| 17 | Knuckles at 30 artifacts | 3 | 104.2a | OK | right |
| 18 | Phyrexian Tower sacrifices a creature with Pitiless Plunderer | 2 | 605.3b, 603.3 | OK: {B}{B}, triggers ordered | right |
| 19 | Mari: opponent's creature dies | 2 | 603.6c, 400.7e | WRONG: not exiled, no hit counter | fixed (IC-P2-01) |

### Elves (Tyvar the Bellicose)

**Plan.** Flood the board with mana elves; Priest of Titania, Archdruid and Circle make huge mana, Tyvar turns mana use into +1/+1 counters. Finishers: Craterhoof, Ezuri overrun, Lathril's ten-elf drain, Finale at X=10; Staff of Domination + a big mana elf goes infinite. It can kill from turns 6-8. It protects the board with Heroic Intervention, Ezuri regeneration and Eladamri's shroud.

| # | Interaction | Seats | CR | As first played | Now |
|---|---|---|---|---|---|
| 1 | Priest + Tyvar + Leyline + Ozolith + Branching | 2 | 106.12a, 605.1b, 616.1 | WRONG: order asked and right; Leyline's mana counted | fixed (IC-P2-06) |
| 2 | Yavimaya: Quirion Ranger returns a Swamp, untaps Priest; once a turn | 2 | 305.7, 602.5b | OK | right |
| 3 | Staff of Domination + Circle of Dreams loop, 3 times, draw | 2 | 605, 602 | OK: +2 mana per loop | right |
| 4 | Yavimaya + Eladamri, Lord: forestwalk and shroud | 2 | 702.14, 702.18 | OK: elves not targetable, not blockable | right |
| 5 | Ezuri regenerates in response to Fatal Push | 2 | 701.19 | OK | right |
| 6 | Lathril taps ten summoning-sick Elves | 4 | 302.6 | OK: each opponent -10, +10 | right |
| 7 | Morcant: Promenade + Warmaster, blight | 4 | 603.2, 101.4 | OK: each opponent chooses; deaths right | right |
| 8 | Elderfang Venom + Poison-Tip Archer, all die at once | 3 | 603.10a | OK: -7 each, +3 | right |
| 9 | Ruthless Winnower on both upkeeps | 2 | 503.1 | OK: that player chooses | right |
| 10 | Crippling Fear naming Elf | 2 | 613 | OK | right |
| 11 | Korvecdal puts Craterhoof from top; refused on opponent's turn | 2 | 602.5b | OK | right |
| 12 | Champions of the Perfect behold | 2 | 701.4 | BY HAND: already documented | open: behold by hand |
| 13 | Serpent's Soul-Jar: my Elf dies | 2 | 603.6c, 400.7e | WRONG | fixed (IC-P2-01) |
| 14 | Tyvar destroyed, command zone, recast (tax seen 2, 4, 6 in games) | 2 | 903.8, 903.9a | OK | right |
| 15 | Magistrate + Branching/Ozolith, other order | 2 | 616.1 | OK: 8/8 | right |
| 16 | Tyvar Kell mana; Jubilant -2, reanimated Priest taps at once | 2 | 606 | OK | right |
| 17 | Kindred Summons | 2 | 701.20 | OK | right |
| 18 | Heroic Intervention in response to Blasphemous Act | 2 | 702.12 | OK | right |
| 19 | Great Henge cost with power 5, ETB counter and draw | 2 | 601.2f | OK | right |
| 20 | Finale X=10 paid from Circle+Priest mana, Craterhoof | 2 | 106, 613.4 | OK: sizes exact | right |
| 21 | Tyvar + Dwynen attacking two players | 3 | 802, 603.3b | OK | right |

### Errant and Giada

**Plan.** Put cheap flyers and flash creatures on the table (Errant also casts them off the top of the library), stack anthems and cost cuts (Favorable Winds, Eagle, Watcher, Warden, Sephara, Vulture), and attack in the air from about turn 5. Hold mana on the opponent's turn: Spell Queller, Aven Interrupter, Fear of Impostors, Tidebinder, Aang, Guardian of Faith. Protect Errant and the air force. Close around turns 9-11 with Sephara, The Lord of the Eagles or card advantage (Vulture, Enduring Curiosity, T'Challa).

| # | Interaction | Seats | CR | As first played | Now |
|---|---|---|---|---|---|
| 1 | Aang airbends the opponent's spell; recast costs {2}, plus {2} from Aven Interrupter | 2 | 701.65, 601.2f, 118.9 | OK: Exiled, not countered. Cost {4} (a short payment is accepted with a note: known PC-52) | right |
| 2 | Aang airbends an opposing commander, owner moves it to the command zone, recasts | 2 | 903.9a, 400.7 | WRONG: Charged {2} instead of mana cost + tax | fixed (IC-P3-01) |
| 3 | Tidebinder counters Dorothea's end-of-combat sacrifice | 2 | 603.7, 701.6 | OK: Dorothea stays 4/4, loses flying while Tidebinder stays | right |
| 4 | Tidebinder counters one of two Soul Warden triggers | 2 | 113.7a, 603 | OK: Warden loses abilities; the other trigger still resolves (41 life) | right |
| 5 | Guardian of Faith in response to Wrath of God | 2 | 702.26 | OK: Guardian dies; others phase out, return next untap with counters | right |
| 6 | Swords on Errant, command zone, recast at {3}{W}{U} | 2 | 903.8, 903.9a | OK: +2 life; tax charged | right |
| 7 | Mockingbird copies Empyrean Eagle, X=1 then X=2 | 2 | 707.2, 613 (7c) | OK: X=1: Eagle not offered (empty question,. X=2: both Eagles 3/4 | right |
| 8 | Mockingbird (X=3) as Magus of the Moat | 2 | 707.9 | OK: Flying Magus 0/3; ground Bear can't attack | right |
| 9 | Sephara for {W} + tap four flyers, off the top; then Wrath | 2 | 118.9, 601.2, 702.12 | OK: Vega draws; the other flyers survive, Sephara dies | right |
| 10 | The Lord of the Eagles reduced by total flying power 6 | 2 | 601.2f | OK: {1}{U}{U}; enters 10/10 | right |
| 11 | Watcher + Warden reductions on Aerial Extortionist, two ETB triggers ordered | 2 | 601.2f, 603.3b | OK: {1}{W}{W}; order asked | right |
| 12 | Kitesail Larcenist, one permanent per player; then ward paid and Larcenist dies | 4 and 2 | 613, 611.2a | OK: Treasured Magus stops restricting attacks; all revert | right |
| 13 | Falcon + Sailor + Vulture + Reconnaissance Mission attacking two players | 4 | 603.2c, 510 | OK: 2 Birds, one Vulture trigger per damaged player, hand +5, life 35/38 | right |
| 14 | King T'Challa + Faerie Mastermind on second draws, including my own | 4 | 603.2 | OK: +2 per opponent's second draw, plus T'Challa on mine | right |
| 15 | Wandering Emperor flashed in at declare attackers, -2 | 2 | 606.3 and her own exception | OK: Attacker exiled, +2 life | right |
| 16 | Enduring Curiosity dies and returns as an enchantment | 2 | 603.10, 613 (4) | OK: Not a creature; still draws | right |
| 17 | Invasion of Gobakhan exile costs its owner {2} more | 2 | 601.2f | OK: {4}{U} asked for Divination | right |

### Defenders (Arcades, the Strategist)

**Plan.** Cast defenders early and draw from Arcades on each one. Ramp with Axebane and Overgrown Battlement. Attack with walls by toughness from turns 6-8, with Gavony Township, Triumph of the Hordes or Titan trample to finish. Protect Arcades with Heroic Intervention, Flawless Maneuver and Fierce Guardianship, and use one-sided sweepers (Wave of Reckoning, Slaughter the Strong, Dusk // Dawn, Cyclonic Rift).

| # | Interaction | Seats | CR | As first played | Now |
|---|---|---|---|---|---|
| 1 | Triumph of the Hordes on walls, split between two players | 4 | 510.1c, 702.90, 800.4a | OK: 10 poison, that player leaves; 5 poison on the other | right |
| 2 | Slaughter the Strong, each player chooses | 4 | 101.4, 608.2d | WRONG: Over-limit choice accepted; keeps nothing | fixed (IC-P3-02) |
| 3 | Wave of Reckoning with Crystal Barricade and Stalwart | 2 | 120, 615 | OK: Walls unhurt, Arcades protected, opponent's creatures die | right |
| 4 | Restricted Office unlocks, Arcades to command zone, recast with tax | 2 | 709.5, 903.8 | OK: {3}{G}{W}{U} asked | right |
| 5 | Dusk, then Dawn from the graveyard | 2 | 702.127 | OK: Walls back to hand; card exiled | right |
| 6 | Fierce Guardianship free with and without commander on the battlefield | 2 | 118.9 | OK: Free and counters Wrath; refused without | right |
| 7 | Flawless Maneuver free in response to Wrath | 2 | 118.9, 702.12 | OK: Board survives | right |
| 8 | Cyclonic Rift overload | 4 | 702.96, 903.9b | OK: Others' nonland permanents returned; commander question asked | right |
| 9 | Pride of Hull Clade reduction, then its draw ability on a wall | 2 | 601.2f, 702.18 | OK: {G}; shrouded wall not offered; drew 4 | right |
| 10 | Meekstone vs a 5-power and a 1-power creature | 2 | 502.3 | OK: Only the big one stays tapped | right |
| 11 | Weathered Sentinels attacks only who attacked you | 4 | 508.1c, 609.4b | OK: Refused on seat 1, allowed on seat 2, 5/8 indestructible | right |
| 12 | Wall of Tears returns an attacking commander | 2 | 511, 903.9b | OK: Command zone question asked | right |
| 13 | Corrupted Shapeshifter 0/12, then Towering Titan's X | 2 | 614.1c, 613 | OK: 0/14 with Stalwart; Titan 22/22 | right |
| 14 | Arcades exiled after walls are attacking | 2 | 510.1a | OK: Walls stay attacking, deal 0 | right |
| 15 | High Alert + Assault Formation + Stalwart | 2 | 613 | OK: Toughness counted once (14 damage) | right |
| 16 | Smothering Tithe against an opponent's Windfall | 4 | 603.3b | OK: One payment question per draw, 10 Treasures | right |
| 17 | Wall of Frost vs attacker | 2 | 502.3 | OK: Skips that untap | right |
| 18 | Axebane counts defenders; sick Battlement refused | 2 | 302.6 | OK: 4 mana | right |

### Captain Howler, Sea Scourge

**Plan.** Loot and wheel early. Every discard pumps a creature (+2/+0 each) and feeds Glint-Horn, Magmakin, Monument and Skyray. Unblockable and infect creatures turn one pump into a kill, around turns 6-9. Protect with ward, Swan Song and Untimely Malfunction; use goad and Blasphemous Act against wide boards.

| # | Interaction | Seats | CR | As first played | Now |
|---|---|---|---|---|---|
| 1 | Windfall with Howler, Skyray, Glint-Horn, Badgersaur, Magmakin | 4 | 603.3b | OK: All draw 5; Howler 11/4; each opponent -6 | right |
| 2 | Lightning Axe discarding Fiery Temper | 2 | 702.35, 601.2h | OK: Temper resolves first | right |
| 3 | Disrupt Decorum; goaded player answers "no attack" | 4 | 701.15b | OK: Refused and asked again; caster not offered | right |
| 4 | Fast Forward after attacking three opponents | 4 | 601.2f | OK: {1}{R} | right |
| 5 | Murder on Howler: ward, command zone, recast | 2 | 702.21, 903.8 | OK: {2} + 2 life asked; {4}{U}{R} | right |
| 6 | Unctus loot on attack, then Howler trigger | 2 | 603.2 | OK: 7 damage, draw | right |
| 7 | Monument to Endurance, three modes over four discards; Rielle once a turn | 4 | 700.2b, 603.3c | OK: Fourth trigger removed with a note | right |
| 8 | Full Throttle | 2 | 500.8 | OK: Three combats, attackers untap | right |
| 9 | Untimely Malfunction moves Murder, ward still owed | 2 | 115.7, 702.21 | OK: Dragon destroyed | right |
| 10 | Detective's Phoenix bestow from graveyard, creature dies | 2 | 702.103f, 701.59 | OK: Stays as a 2/2 creature | right |
| 11 | Wonder + Anger in graveyard; Blasphemous Act | 2 | 113.6, 601.2f | OK: Flying, haste; {2}{R} | right |
| 12 | Howler pump on Inkmoth Nexus | 2 | 702.90 | OK: 5 poison | right |
| 13 | Seasoned Cryomancer stun | 2 | 122.1d | OK: Counter replaces the untap | right |
| 14 | Astonishing Spider-Man counts earlier discards | 2 | 608.2h | OK: Draws 5 | right |
| 15 | Key to the City untap trigger; Fear of Missing Out delirium | 2 | 603.2, 500.8 | OK: Asked {2}; extra combat | right |
| 16 | "Take it back" on a trigger's target question | 2 | 603.3d | WRONG: Engine stuck | fixed (IC-P3-03) |

### Ingris Stingerquill

**Plan.** Go wide with goblins and tokens and attack several players, so Ingris turns each attacker into pings. Torbran, Mechanized Warfare, Ojer Axonil, Tomik and Torture Pit multiply the pings; Purphoros, Impact Tremors and Agate Instigator ping on entry; Chandra's Incinerator mirrors the damage. Wins around turns 7-10. Protects Ingris and the multipliers with Redirect Lightning and My Precious, and turns small bodies into cards with Skullclamp and sacrifice.

| # | Interaction | Seats | CR | As first played | Now |
|---|---|---|---|---|---|
| I1 | Torbran + Ojer Axonil + Mechanized Warfare on one ping | 3 | 616.1 | OK: each victim asked its order; Torbran then Warfare = 4 (Ojer no longer applies); 40/36/36 | right |
| I2 | Tempt with Vengeance X=3 (yes/no/yes) + Impact Tremors + Purphoros | 4 | 101.4, 603.2 | OK: 9 Elementals for me, 3/0/3 for them, 13 damage each; 18 identical triggers ordered by hand | right |
| I3 | attack two players, one dies to pings with pings still stacked | 4 | 800.4a | OK: player left, other pings landed; 40/0/36/37 after combat | right |
| I4 | Village Rites sacrificing an attacker with its ping on the stack; Garna + Torbran | 2 | 608.2h | OK: ping still 3 (last known red), Garna draw counted it; 40/37 | right |
| I5 | Skullclamp on 1/1 tokens + Garna | 2 | 704.5f, 603.6 | OK: 5 cards (Morbid once), one Garna ping | right |
| I6 | Infernal Grasp on Ingris in response to her {4} ability; recast | 2 | 903.9a, 903.8, 113.7a | OK: {4} still resolved; command zone asked. Recast with 3 lands was accepted with a "pay it by hand" note (accepted design) | right |
| I7 | Warboss, Forge, Lagomos, Daring Piracy, Goblin Assault at combat | 2 | 603.3b, 508.1d | OK: order asked, must-attack enforced, tokens gone at end step | right |
| I8 | Chandra's Incinerator discount and mirrored damage (real) | 3 | 601.2f, 603.2 | OK: cost {1}{R} after 4 noncombat damage; Bear died | right |
| I9 | Krenko tokens + Impact Tremors, Spitfire, Wildfire, Master of Barbs | 4 | 603.2c | OK: 27 / 11 / 10 / 9 damage as counted | right |
| I10 | Multiply by Zero on a creature with counters + Skullclamp | 2 | 613.4 | OK: 3/1 | right |
| I11 | Redirect Lightning on their turn: their Grasp on Ingris moved to their Dragon | 2 | 115.7 | OK: life/{2} cost asked; 38/35 | right |
| I12 | Grim Hireling + Face-Breaker, two players hit; sacrifice X (real {B}) | 3 | 603.2c, 602.5 | OK: 6 Treasures, X asked, -2/-2; Treasures picked one at a time | right |
| I13 | tokens entering attacking; city's blessing | 2 | 508.3a, 702.131 | OK: no extra ping for a token that entered attacking | right |
| I14 | Ojer Axonil dies, returns as Temple; transform gate | 2 | 712, 602.5 | OK: refused before 4 red noncombat damage, allowed after | right |
| I15 | warp Weftstalker {R} (real) + Elegy Acolyte | 2 | 702.185a | BY HAND: warp exile and Robot right; Elegy's "a spell was warped" clause is the known by-hand note | fixed: exact now (IC-P4-06) |

### Cascade and lands (Averna)

**Plan.** Ramp with Lotus Cobra, Zendikar Resurgent and bounce lands, then chain cascades (Maelstrom Wanderer, Apex Devastator, Imoti, Sunbird's Invocation, Rain of Riches). Averna turns each cascade into an extra land and so into landfall tokens (Omnath, Scute Swarm, Zendikar's Roil). Wins around turns 8-11 with a huge hasty board. Protects Averna and keeps instant-speed lines with Forceful Denial and Alchemist's Refuge.

| # | Interaction | Seats | CR | As first played | Now |
|---|---|---|---|---|---|
| C1 | counter Shardless Agent with its cascade trigger on the stack | 2 | 702.85a, 113.7a | OK: cascade still resolved | right |
| C2 | Averna killed with cascade on the stack | 2 | 603.2, 608.2h | OK: no land offer | right |
| C3 | Averna land + MDFC; Faldorn + Lost and Damned + Tannuk | 2 | 712.8a, 305.1 | OK: Bala Ged not offered as a land; tokens and ping right. It was offered as a cast with no legal target (see table notes) | right |
| C4 | Nalfeshnee + Wild-Magic Sorcerer + Archaeologist on a cascaded spell | 2 | 707.10, 702.85 | OK: copies, extra cascade; copied creature sacrificed at end step | right |
| C5 | Call Forth the Tempest, exact damage | 3 | 202.3 | OK: 5 and 3 exactly; 6/6 survived 5 | right |
| C6 | Volcanic Torrent X | 2 | 608.2h | OK: X=2 | right |
| C7 | Sakashima's Protege cascades, then copies what was cascaded | 2 | 603.3, 707.2 | OK: copied Cobra | right |
| C8 | Alchemist's Refuge Wanderer on their turn (real) | 2 | 702.8, 702.85 | OK: double cascade, no own-turn discount | right |
| C9 | Castle Garenbrig restricted mana; Resurgent + Gruul Turf (real) | 2 | 106.6, 106.12a | WRONG: restriction right; Resurgent added "any" mana | fixed (IC-P4-03) |
| C10 | one land: Omnath + Scute + Warstorm Surge, then Wrath | 3 | 603.3b, 603.10a | OK: 40/39/35; three Omnath death triggers, 31 | right |
| C11 | Etali attack, cast all three | 3 | 608.2g | OK: 3 Wolves and 3 Spawn | right |
| C12 | Rain of Riches with real Treasure mana | 2 | 106, 702.85 | OK: cascade both from sources and floated mana | right |
| C13 | Rashmi + cascade on one spell | 2 | 603.3b | OK: order asked; Rashmi asks twice | the row hid a fault, fixed (IC-P4-05) |
| C14 | Bigger on the Inside | 2 | 605, 611.2 | OK: two G, next spell had cascade | right |
| C17 | Sunbird's + cascade | 2 | 603.3b | OK: both resolved | right |
| C18 | Temur Battlecrier discount, own turn | 2 | 601.2f | OK: {3}{R}{R} | right |
| C19 | Passionate Archaeologist with Averna | 3 | 601.2 | OK: opponent asked, 38 | right |
| C20 | Averna dies, command zone, recast with tax (real, 5 lands) | 2 | 903.8, 903.9a | OK: asked; all 5 used, no shortfall (j4-v8) | right |
| C21 | Retreat to Coralhelm landfall from an Averna land | 2 | 608.2c, 115.1 | WRONG: "untap" offered for the land, not the creature | fixed (IC-P4-04) |

### Landing Party (Kirk)

**Plan.** Play many differently named lands, use Kirk to fetch lands or the Enterprise, and station the Spacecraft, which Kirk and others enlarge. Landfall (Enterprise, Shuttlecraft, Greenwarden) and flicker (Chief Kyle) give value, as do the "strange new worlds" cards (Spock, Uhura, Clone Master). Wins around turns 9-12 with flying Spacecraft and commander damage. Protects with Heroic Intervention, the Defiant's phasing and Merciful Mandate.

| # | Interaction | Seats | CR | As first played | Now |
|---|---|---|---|---|---|
| L1 | Chief Kyle flickers Kirk | 2 | 903.9a, 400.7 | OK: declined, Kirk returned at end step and searched again | right |
| L2 | Merciful Mandate during their attack | 2 | 724 | OK: combat ended, 40/40, only my creatures untapped | right |
| L3 | Colossal Clone Master copies Kirk / Bear / Dragon | 2 | 707.9a, 707.9d, 613.4a | WRONG: not legendary, searches; P/T is the original's | fixed (IC-P4-01) |
| L4 | Tribble with 3 counters + McCoy, Wrath | 2 | 608.2h, 603.10a | OK: 4 Tribbles | right |
| L5 | Christine + McCoy | 2 | 614, 603.6a | OK: 3 life, 5/5 | right |
| L6 | Echo of Eons flashback (real {2}{U}) with Chekov | 2 | 702.34, 121.2, 614 | BY HAND: exile and 7 cards right; Chekov replacement is all-or-nothing and by hand (known) | open: the draw replacement by hand |
| L7 | Spock reveals and casts free | 2 | 608.2g | OK: checked against differently named lands | right |
| L8 | Shore Leave Planet as a copy, then reverts | 2 | 613.1, 707.2 | OK: types right both ways | right |
| L9 | Heroic Intervention vs Wrath | 2 | 702.12, 702.11 | OK: all survived | right |
| L10 | Greenwarden doubles Cobra + Shuttlecraft, Fabled Passage (real) | 2 | 603.2d | OK: 4 officers, 4 mana | right |
| L11 | S.S. Botany Bay returns own Elf on combat damage | 2 | 607, 510 | OK: returned | right |
| L12 | T'Pring fight and draw | 2 | 701.14 | OK: Bear died, 1 card | right |
| L13 | Starfleet Communicator copy, equip both, attack | 2 | 707.2, 702.6 | OK: X=1, draw and tapped land | right |
| L14 | U.S.S. Farragut puts a creature on landfall | 2 | 608.2c, 702.10b | WRONG: the land gets haste, not the creature; end-step bottom of the creature and draw are right | fixed (IC-P4-02) |
| L15 | Planet Killer | 2 | 122, 613.4c | OK: 13/13, 31 | right |
| L16 | Kirk and Enterprise attack different players; 21st commander damage | 3 | 903.10a, 800.4a | OK: 7 cards for 7 damage; player at 21 lost and their permanents left (j4-v8) | right |
| L17 | Kirk dies, command zone, recast with tax (real, 6 lands) | 2 | 903.8 | OK: all 6 used (j4-v8) | right |

### Three more scenes with four seats (Landing Party, added by the auditor)

1. Kirk, Enterprise and Botany Bay hit three opponents; one leaves. Its Control Magic goes and my creature comes back; my copy of its Dragon stays; Botany Bay returns only my card (800.4a, 607.2a). Right.
2. Chief Kyle exiles a creature whose owner then loses: it does not return at the end step (800.4a). Right.
3. One Wrath, death triggers of four players: stacked in turn order, resolved in reverse, with last-known power (603.3b, 603.10a). Right.
