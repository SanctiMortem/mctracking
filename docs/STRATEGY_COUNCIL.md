# Strategy council, 24-25 December 2026

Question: is the computer actually trying to win, or just paying mana and playing cards? Three decks from the app were studied as a strong player would (Yedora "Forest, all forests", Atla Palani "Bedats", "Goro Goro"), the computer was measured against that, taught in general terms (nothing about single cards; what a deck wants comes from its Smart AI plan), and measured again.

Branch `claude/strategy-council-013ea2`, built on the play council's `claude/play-council-d7bf99` at 2f83877 (which holds develop up to a9d91a6). The old computer in every comparison is the one of commit f75b933. Not pushed.

## Part 1. Results

### In short

- Decision tests: 90 of 171 before, 151 now, 156 with the deck's plan. On the 56 positions nobody tuned on: 25, 40 and 43.
- Against the old computer, same decks and shuffles: 71% of 240 games without a plan, 68% with one (each ±6).
- Against an expert it still loses most games: 8 of 30, where the old one won 5. That difference is within luck.
- With the app's other decks nothing stalled or crashed in 240 simulated games. The audit there flags **more** questionable plays than before, mostly bolder attacks and abilities used before spells; see below.
- It thinks longer: about 16 to 20 ms a move on this Mac instead of 10 to 11. The slowest move took 1.8 s. Not measured on a phone.

### Decision tests

171 positions with the real cards (`rules/scripts/strategy/positions/`), each with the play an expert would make and why. Every third one was held out: nobody working on the computer looked at those while tuning. (Five were seen by accident, A-06, A-39, A-42, G-39 and G-42; none was tuned on.) "Plan" is the Smart AI plan of the deck; without one the computer uses only what the cards do.

| Topic | Positions | Before | After | After, with plan |
|---|---|---|---|---|
| Mulligan | 19 | 10 | 17 | 18 |
| Land | 10 | 8 | 9 | 9 |
| Sequencing | 20 | 8 | 15 | 16 |
| Hold | 11 | 6 | 9 | 9 |
| Removal | 19 | 11 | 16 | 18 |
| Attack | 20 | 16 | 20 | 20 |
| Block | 15 | 11 | 15 | 15 |
| Commander | 10 | 5 | 10 | 9 |
| Combo | 20 | 6 | 14 | 15 |
| Response | 17 | 2 | 17 | 17 |
| Resources | 10 | 7 | 9 | 10 |
| **All** | 171 | 90 | 151 | 156 |
| Seen while working | 115 | 65 | 111 | 113 |
| **Held out** | 56 | 25 | 40 | 43 |

Before, the old computer with its own plan got 91 of 171. The gain on the held-out positions (25 to 40, 43 with the plan) is the honest measure; the others were worked on until they passed. Three topics hardly depend on the plan any more (attack, block, response). The table is one run of the final code; two or three positions flip between commits.

Still wrong with the plan: A-07, A-09, A-12, A-15, A-30, A-35, A-36, A-39, G-09, G-15, G-42, Y-03, Y-09, Y-39 and one opening hand (Y-H6).

### Old computer against new

Each seed is played twice with the sides swapped, same decks, same shuffles. Range: 95%.

Final code, seeds 161 to 180, not used while tuning: 80 games a pairing, all played to the end.

| Pairing | No plan: new – old | Both with a plan: new – old |
|---|---|---|
| Yedora and Atla | 54 – 26 | 53 – 27 |
| Atla and Goro-Goro | 61 – 19 | 60 – 20 |
| Yedora and Goro-Goro | 55 – 25 | 50 – 30 |
| **All** | **170 – 70 (71% ±6)** | **163 – 77 (68% ±6)** |

By deck, wins out of 40 (no plan): Yedora 17 with the new computer and 3 with the old against Atla, 19 and 4 against Goro-Goro; Atla 37 and 23 against Yedora, 32 and 11 against Goro-Goro; Goro-Goro 29 and 8 against Atla, 36 and 21 against Yedora.

Earlier runs on other fresh seeds, on slightly older code, gave 71% and 68% (seeds 91 to 110), then 65% and 70% (seeds 141 to 160). The decks are not equally strong, so the share won with one deck says little by itself.

### Against an expert

An Opus agent played each deck with the guide of Part 2 against the computer with its plan, five games per seat, ten per pairing, the same seeds before and after. Thirty games are few: read them for the mistakes (Part 3), not for the percentage.

| The computer plays | against | before | after |
|---|---|---|---|
| Atla | Yedora | 2 of 5 | 3 of 5 |
| Atla | Goro-Goro | 0 of 5 | 0 of 5 |
| Yedora | Atla | 0 of 5 | 0 of 5 |
| Yedora | Goro-Goro | 1 of 5 | 1 of 5 |
| Goro-Goro | Atla | 1 of 5 | 1 of 5 |
| Goro-Goro | Yedora | 1 of 5 | 3 of 5 |
| **All** | | **5 of 30** | **8 of 30** |

8 against 5 is within luck. The "after" games were played on commit 2649cfe; their most repeated mistakes were then fixed (last block of "What changed"), and those fixes have not been tried against an expert.

### The app's other decks

`ai-sim.ts`: 120 two-player games on the final code (seeds 900 to 1019, 31 decks) and 120 on the commit before (seeds 700 to 819): 240 finished, no stall, no stuck engine, no exception; 7 plays refused by the engine in all.

`ai-audit.ts` counts plays that look pointless. Same new seeds for both, final code against the play council's (2f83877):

| Flag | 175 two-player games: before | after | 36 four-player games: before | after |
|---|---|---|---|---|
| Games with any flag (not counting haste creatures held and mana left over) | 27 | 59 | 5 | 16 |
| Ability used, a castable spell not cast that turn | 2 | 37 | 1 | 4 |
| Attacker lost for nothing | 7 | 15 | 0 | 4 |
| Haste creature held in hand | 36 | 34 | 12 | 5 |
| Haste creature that didn't attack | 3 | 2 | 0 | 4 |
| No attack while well ahead | 0 | 5 | 0 | 6 |
| Turn with nothing done | 2 | 6 | 0 | 5 |
| Slow to develop | 1 | 10 | 0 | 2 |
| Land not played | 9 | 9 | 0 | 1 |
| Ability that did nothing | 12 | 9 | 9 | 1 |
| Play refused by the engine | 1 | 2 | 0 | 0 |
| Mana left over | 103 | 103 | 35 | 41 |

This is not a clean result. Seven of the 37 "ability before a spell" were read: most were sound (Skullclamp drawing cards, Sword of the Animist put on before combat, a token and another spell in the same turn), one was doubtful (equipping instead of casting Sol Ring). Turns with nothing done were, in the games read, creatures with flash held and cast on the opponent's turn. Missed lands were, in the games read, a card that forbids playing them (Aggressive Mining) or a land that needs a Forest to bounce. Most attackers lost were 1/1 tokens in a wide attack; that is a price, not always a good one. The rest of the flags were not read one by one. The things the owner saw did not come back in the two-player games: haste creatures that stay home went from 3 to 2. With four players that flag rose from 0 to 4.

### Time to decide

CPU time on this Mac, two-player games, final code: 15.7 to 19.9 ms a move on average, against 10.1 to 11.4 for the old computer; the slowest single move took 1.8 s. On the test positions, decision and engine step together: median 7 ms, 95% under 46 ms, worst 183 ms. The machine was busy with other work during these runs. A phone is slower; that was not measured.

### What changed in how it plays

1. **It attacks to win** (`combat.ts`). It used to ask of each creature "can something kill it?". Now it weighs whole attacks: the best blocks the other side has, what each attack trigger, hit and death brings, a team boost, a second combat, and what the swing back then does. A creature with haste is cast before combat, a spell that makes this attack lethal comes before a bigger one, and the log says why each creature stayed home.
2. **It plans the turn's mana** (`turn.ts`). It weighs sets of plays and their order with next turn in mind: ramp first when that buys more, two small spells or one big one, mana kept for a counterspell when that is worth more than the spell it would cast.
3. **It plays at instant speed** (`respond.ts`, `tricks.ts`). Counterspells at what matters, protection in answer to removal, a doomed creature cashed in, free spells, fogs only when dying, tricks after blocks, ninjutsu, and the opponent's end step. The engine now stops for the computer's seat wherever it could act; people's own stops are as they were.
4. **It works its engines** (`engines.ts`, `workshop.ts`). Sacrifices when the death is worth more than the creature, loops for as long as they gain, Equipment on whoever makes most of it, copies, cards turned face up, a land tapped before it is given up.
5. **It aims at what wins the game** (`threats.ts`). Removal goes to the permanent that does most each turn, not the biggest body; the cheapest answer that does it; no big card into a permanent that kills it on arrival; no second wave into a likely sweeper when already winning.
6. **Opening hands and lands** (`hand.ts`, `lands.ts`). Hands are judged by what they cast in the first turns, with colours; the land played is the one that lets the hand do most this turn and next.
7. **The Smart AI plan says more** (format 2, `plan.ts`, `planUse.ts`). It now holds the deck's role, combos, what to look for, what to answer, when the commander comes down and what likes to die. It leans on a choice and never overrules the board. It is still made once per deck and kept; an old saved plan goes on working until it is made again.
8. **After the last expert games:** no spell is held for a card whose colour nothing gives (the mistake seen most, in almost every match-up); a kicker isn't counted before it is paid; giving up permanents starts with trinkets, not lands; a creature that is an engine isn't risked for a few points; a land that would attack is tapped for a much better spell.
9. **After checking all the app's decks:** dying, it takes pairs of blockers apart so that everybody blocks something; a plan never starts with a card it can't pay for; a spell comes before an ability that is still there next turn; it fears the swing back less while it has life to spare; it no longer activates things that would do nothing (untapping what is untapped, moving counters that aren't there, tapping a creature that came this turn).

Decisions that throw an error are counted now (`faults` in `driver.ts`); a test keeps that count at zero.

### Engine faults found

| | What | Rule | State |
|---|---|---|---|
| S-01 | A card Yedora returned stayed a land when turned face up | 708.2, 708.8 | fixed on the judges' branch, now merged |
| S-02 | A morph cost that isn't mana couldn't be paid (Temur Charger) | 702.37a | fixed on the judges' branch, now merged |
| S-03 | "Shuffle into its owner's library instead" only worked from some zones | 614.6 | fixed |
| S-04 | Mana that may only be spent on some spells paid for anything (also on the player's payment sheet) | 106.6 | fixed |
| S-05 | The land side of a two-faced card set off landfall wrongly | 712.12 | fixed |
| S-06 | Trample went to the land that entered instead of the chosen creature | 603.12 | fixed |
| S-07 | "Costs less for each creature" left out lands that are creatures | 601.2f | fixed |
| S-08 | Automatic payment left out Gold tokens and lands that are Forests by an effect | 305.6 | fixed |
| S-09 | The computer underpaid spells with spree | 702.172a | fixed |
| S-10 | "You don't control" was read from whoever changed the target of a spell, not from its controller | 109.5, 115.7d | fixed |
| S-11 | "The greatest power among creatures target player controls" counted as 0 | 608.2h | fixed |

Tests: `__tests__/unit/rules/strategyFaults.test.ts`; S-10 in `councilB02a.test.ts`; S-11 in `aiStrategyTurn.test.ts`. The expert games were played before S-01 and S-02 arrived, so Yedora's combos were weaker there than they are now.

For the judges, not checked here (all six checked on 2026-12-25: `docs/INTERACTIONS_COUNCIL.md`, "The open items, replayed"):
- Ilharg, the Raze-Boar costs {3}{R}{R} in the card data; an expert remembers {3}{R}{G}.
- Insidious Fungus, third mode: the land is chosen before the card is drawn (608.2c).
- Nashi, Moon Sage's Scion: the note offers casting by paying life, the cast asks for mana.
- Cards in the graveyard (Deadly Rollick, Deflecting Swat, Ragavan) are listed as castable for free by the test play server with nothing allowing it (601.3); may be the play server only.
- Blasting Station's untap question came with no chance to respond first.
- Boards with dozens of Scute Swarm copies are slow in the engine itself.

### What it still can't do, and what that would take

- **Prepare a turn ahead of its opponent.** It looks one turn forward in mana and one swing back in combat. Baiting a counterspell, or holding a sweeper until the other side has committed, needs a small search over both players' turns. The engine takes about 10 ms a step, so this has to be a simplified model, not real play-outs.
- **Two cards that only work together** (protect the team, then sweep) unless the plan names them as a combo. The held-out combo, holding and sequencing positions are where it still fails most.
- **Keep instant removal for the opponent's turn** instead of using it in its own.
- **Take apart an engine piece by piece.** It kills the commander but often leaves the sacrifice outlet beside it (seen in most Atla games). It would need to value a permanent by what it does with the others.
- **Several sacrifices for one spell**, spells with X or several modes as answers, taking reconfigure Equipment off.
- **Mulligans** still keep two colourless lands with coloured spells now and then.
- Plans in the new format were written here by hand from the guides. The new prompt was checked by its tests, not against the real model.

### Decisions taken

1. Whole-attack and whole-turn arithmetic instead of trying plays out in the real engine: play-outs were too slow for a phone.
2. Nothing about single cards in the code. What a deck wants lives in its plan, and the computer has to be sensible without one.
3. The computer decides only from what its seat could know: its own hand, public zones, counted cards. Never the player's hand or anyone's library order.
4. Where the play council and this one had both rewritten attacks, this one's arithmetic stayed and theirs was carried over: creatures that untap in time, haste before combat, reasons in the log. Three of their tests were restated: a lone indestructible 4/4 now holds off a 9/9 instead of attacking into it, a creature facing fifteen 1/1s may stay home (it attacks into eight), and the plan's aim is tested on a closer race.
5. With 60 permanents the computer stops growing its board and attacks with what it has, so a doubling loop can't take minutes. Permanents that make a token for each land count three times, and then it plays, fetches and gives up no more lands.
6. When its own life is at least twice what the swing back would deal, that swing counts half as much. In 180 games against the version without it the result was even (89 to 91), but fewer safe attackers stayed home.
7. A player no block can save blocks anyway. The play council's rule was not to bother; a dead player loses nothing by it, and the damage counted is sometimes too high. Their test was restated.
8. An answer the opponent makes on the player's turn is no longer paced: it passes at once. Not tried on a phone.

### Running it again

`rules/scripts/strategy/`: `run.ts` (positions), `versus.ts` (old against new; `old-bot.sh` fetches the old computer), `play-server.ts` with `PLAY.md` (play a deck against it from the command line), `plans.json` (the three plans).

## Part 2. The three guides

Written by one expert per deck, then attacked by a rival expert (the changes are listed at the end of each guide). They hold the matchups too: sections 11 and 12 of each.

## Forest, all forests (Yedora, Grave Gardener): pilot's guide

Numbers in brackets like (603.4) are Comprehensive Rules. "Outlet" = something that sacrifices a creature. "Loop piece" = Proteus Machine, Temur Charger, Life and Limb or Ambush Commander. Turn numbers are worked out by hand from the mana, not from test games.

### 1 Plan

You are a ramp deck with a combo finish. Yedora turns every nontoken creature that dies into an untapped Forest, which is mana, a landfall trigger, and sometimes a creature again. You win when a creature can die and come back for free.

**Fastest line: Yedora + Proteus Machine + Altar of Dementia.**
- Turn 1 Forest, Elvish Mystic. Turn 2 Forest (3 mana): Altar of Dementia and Fyndhorn Elves. Turn 3 land (5 mana): Yedora. Turn 4 land (6 mana): Proteus Machine for 3, sacrifice it (mill 2), Yedora returns it as a face-down Forest, turn it up for {0}, repeat until their library is empty. They lose on their next draw (704.5b).
- With Sol Ring: turn 1 Forest, Sol Ring, Altar of Dementia; turn 2 Proteus Machine and Elvish Mystic (4 mana); turn 3 exactly 6 mana, Yedora, loop. Turns 5-6 are normal.
- Milling is a clean kill against Goro-Goro. Atla's deck reshuffles, see section 11.

**Most resilient line.** Ramp on turns 1-3, a landfall engine on 3-4 (Tireless Tracker, Tireless Provisioner), Yedora on 4-5, then trade creatures freely, since each death is a land. Finish on turns 7-9 with Finale of Devastation. X=10 costs 12 mana: fetch Multani, Yavimaya's Avatar, and with 10 lands it is a 20/20 trampler with haste, beside Yedora at 15/15. That is 35 damage, with no artifact needed.

Commander damage is the third route: Yedora needs 5 clean hits (5 x 5 = 25). Use Rogue's Passage for the last one or two.

### 2 Mulligans

Your 36 lands plus 2 spell-lands include 14 lands that make only colourless. Most early plays need {G}.

- **Keep** 2-4 lands with a green source and a mana play by turn 2, plus one of: engine, loop piece, tutor, outlet.
- **Two-landers** need a one-mana accelerant and a green land.
- **Five lands** is a keep only if the other two cards are both strong, or one land is Tranquil Thicket or War Room.
- **Six or seven lands, one or none, or no green source: ship.**
- The first mulligan is free at this table (the rules give it only in multiplayer, 103.5c), so ship any seven without a play before turn 3. After that, keep any 3 lands with green and two castable spells. Bottom six-drops and up first, then second outlets.
- Yedora is always available, so an outlet plus a loop piece is a combo hand.

**Five keeps**
1. Forest, Forest, Jungle Basin, Elvish Mystic, Altar of Dementia, Temur Charger, Tireless Tracker. Acceleration, outlet and loop piece.
2. Forest, Command Beacon, Sol Ring, Fyndhorn Elves, Skullclamp, Lotus Cobra, Beast Within. Two lands, but turn 1 Sol Ring and Skullclamp, and the clamp finds the rest.
3. Forest, Forest, Forest, Arbor Elf, Worldly Tutor, Phyrexian Altar, Eternal Witness. The tutor is Proteus Machine.
4. Forest, Forest, Tranquil Thicket, Yavimaya, Cradle of Growth, Exploration, Tireless Provisioner, Khalni Ambush. Exploration turns extra lands into Treasures; the Thicket replaces itself.
5. Forest, Forest, High Market, Insidious Fungus, Caustic Caterpillar, Arcane Signet, Rampaging Baloths. Slow, but both creatures answer things and later become lands.

**Five ships**
1. Strip Mine, Wasteland, War Room, Llanowar Druid, Lotus Cobra, Eternal Witness, Regrowth. Three lands, no green.
2. Forest, Forest, Avenger of Zendikar, Ulvenwald Hydra, Badgermole, Multani, Solid Ground. First play on turn 4 at best.
3. Forest, Ashnod's Altar, Phyrexian Altar, Blasting Station, Culling Dais, Proteus Machine, Skullclamp. Five outlets or equipment and one land.
4. Forest x4, Arid Archway, Guildless Commons, Life and Limb. All land, and the one spell is dangerous without Yedora.
5. Forest, Rogue's Passage, Lotus Field, Concordant Crossroads, Heroic Intervention, Finale of Devastation, Zuran Orb. Nothing happens before turn 5, and Lotus Field eats both other lands.

### 3 Curve and sequencing

**Lands**
- Turn 1: basic Forest if you have a one-drop. Only without one, lead with a tapped land (Tranquil Thicket, Khalni Territory). Arbor Elf needs a Forest in play.
- Jungle Basin must return an *untapped* Forest or it dies. Do not tap your Forest first. Arid Archway and Guildless Commons can return a tapped land, so tap it, then play them. Best on turn 2 or 3 after a dork.
- Lotus Field costs two lands. Play it from 5 lands up, feeding it tapped or weak lands. Never on turns 2-3.
- Ba Sing Se wants a basic first.
- Green sources until you can make {G}{G}, then utility lands. High Market first: it is an outlet.
- Nykthos beats an ordinary land only at green devotion 4 or more (you pay 2 and lose its own mana).

**Turns**
- Turn 1 order of preference: Sol Ring, mana elf, Exploration (only with 4 or more lands in hand), Quirion Ranger with an elf coming, Skullclamp.
- Turn 2: Cobra, a rock, or elf plus one-drop.
- Turn 3: Yedora with 5 mana, otherwise Tracker or Provisioner, held for the turn a land follows if you have 4 mana.
- Turn 4-5: Yedora. Cast her ahead of other five-drops unless one of them wins this turn.

**Within a turn:** (1) landfall creature first, (2) then the land, (3) then sacrifices, (4) then sorceries with the fresh cards. Earthbend before combat, because the land has haste. Toph's trigger is the exception: it happens after attackers are declared, so that land cannot join this attack. Cast Yedora before combat if creatures might trade. Other permanents wait until after combat.

**Holding mana:** hold 2 for Heroic Intervention or 3 for Khalni Ambush or Beast Within when the opponent's next turn matters more than your next permanent. That is normally from turn 5 with Yedora in play; before that, spend everything. Wilderness Reclamation lets you do both.

### 4 Engines and combos card by card

**What a returned card is.** It enters face down and is only a Forest land: no name, creature type or text (708.2). It enters untapped and taps for {G} (305.6). Its own "enters" ability does not trigger (708.3); landfall does. It is not a creature, so sweepers miss it and it can tap at once.

**Turning it up.** A face-down permanent may be turned up only for a morph or disguise cost the card really has (702.37e, 702.168d). Only five can: Proteus Machine {0}, Temur Charger (reveal a green card), Den Protector {1}{G}, Ainok Survivalist {1}{G}, Flourishing Bloom-Kin {4}{G}. Flipping is a special action nobody can respond to (116.2b); the "turned face up" trigger does use the stack. Flipping is not entering: no landfall, no Blasting Station untap. **Always tap the Forest for {G} before you flip it.**

**A. Free flippers.** Yedora + Proteus Machine + outlet. Each cycle gives a landfall, a {G}, and:
- Ashnod's Altar: {C}{C}. Phyrexian Altar: one of any colour. Both are infinite mana.
- Altar of Dementia: mill 2 (Charger 3).
- Evolutionary Leap: the {G} pays for the next activation, so you take every creature from your library. Start with one {G}.
- Claws of Gix: the {G} pays its {1}, for endless life.
- **Blasting Station with Rampaging Baloths or Scute Swarm:** each returning Forest makes a creature token, which untaps the Station. Infinite damage and an army.
- High Market, Culling Dais, Miren and a Station with no token maker tap, so they go once only. Zuran Orb does **not** loop it: a face-down Forest that is not a creature does not die.
Temur Charger does all this while a green card stays in your hand.
- **Elesh Norn on their side is the outlet:** with Yedora (now 3/3) alive, a flipped Proteus or Charger dies at once and returns. Infinite {G} and landfall with no altar.
- **Proteus is also a free blocker every turn:** block, die, return as a Forest, flip it for {0} and block again.

**B. Temur Charger + Skullclamp + Yedora.** Equip {1}: Charger becomes 4/0, dies, draw two, returns as a Forest; tap it, flip it, and that {G} pays the next equip. This draws your deck for one starting mana. Sorcery speed only. Lotus Cobra adds one mana a cycle. Stop with two cards in the library. Proteus, a 2/2, survives the clamp.

**C. Den Protector or Ainok Survivalist + altar + Yedora.** Each cycle costs {1}{G}. Phyrexian Altar plus the Forest pays exactly. Ashnod's Altar plus the Forest leaves {C} over, so infinite colourless. Den Protector returns a card each time; Ainok destroys all their artifacts and enchantments.

**D. Life and Limb or Ambush Commander + Yedora.** Every Forest is a 1/1 nontoken creature that dies, returns and is a creature again, so any Forest is endless fodder:
- Ashnod's or Phyrexian Altar: infinite mana. Altar of Dementia: mill 1 a cycle. Zuran Orb: infinite life, as here the land does die.
- **Blasting Station: infinite damage.** The Forest enters as a creature (603.6b), which untaps the Station.
- Skullclamp: {1} for two cards each time; free with Cobra.
- The returned Forest is summoning sick and cannot tap (302.6), unless Concordant Crossroads is out.
- **Yavimaya, Cradle of Growth widens both:** with Life and Limb every land on both sides is a 1/1, theirs too; with Ambush Commander, every land of yours.
- Life and Limb is symmetrical: Atla's Forests and dual lands with the Forest type also become 1/1s. Ambush Commander affects only yours.

**E. Embodiment of Insight + Yedora + free outlet.** The returning Forest triggers landfall, Embodiment makes it a hasty 3/3, sacrifice it again. Works with both mana altars, Dementia and Zuran Orb, not Blasting Station (the Forest was no creature as it entered).

**F. Ashaya + Quirion Ranger + a mana elf that is not summoning sick.** Ashaya makes the Ranger a Forest. Tap the elf for {G}, cast the Ranger (landfall), return *the Ranger itself* to untap the elf. Each cast is a new object, so "once each turn" does not stop it (400.7). Net cost zero, infinite landfall: Cobra gives mana, Provisioner Treasures, Baloths 4/4s. No Yedora needed. Scryb Ranger also needs Cobra or Emerald Medallion.

**Ashaya notes.** Your nontoken creatures are lands: Cyclonic Rift cannot touch them, each entry is landfall, and Yedora taps for {G}. Order matters with Life and Limb (613.8b, timestamps): **Life and Limb first, then Ashaya** keeps your creatures full size. Ashaya first makes them all 1/1, Yedora and Ashaya included.

**Earthbend.** The land returns tapped if it dies or is exiled (701.66a). With Yedora you get two triggers and choose the order: for a basic, let Yedora's resolve first, so it returns untapped. For High Market let earthbend's resolve first, or it loses its text.

**Small engines.** Skullclamp on any one-toughness creature with Yedora: {1} for two cards and a land. Life's Legacy on an earthbent land with 6 counters draws 6 and the land comes back. A Ranger or Arid Archway can pick up a face-down Eternal Witness to cast again. Yedora's return is "may": leave Multani in the graveyard if you can pay {1}{G} and two lands to rebuy him.

**Where the loop is weak.** While Yedora's trigger is on the stack the flipper is in the graveyard, and an instant on Yedora or the outlet then ends the loop. Removal cast earlier is too slow: you loop above it. Type D survives while you have a second Forest to sacrifice. Heroic Intervention first closes the window against spot removal and destruction; it does not stop an overloaded Cyclonic Rift or Perplexing Test, which target nothing. Split second (Legolas's Quick Reflexes) stops Dementia, Leap and Claws but not the mana altars or flips (702.61b).

### 5 Bait vs must-resolve

- **Must resolve:** the last combo piece, Yedora, Finale for the kill, Heroic Intervention.
- **Good bait:** Tireless Tracker, Provisioner, Rampaging Baloths, Solid Ground, Wilderness Reclamation.
- Lead with bait when they have mana up and you can still cast the real card next turn. If you can win now, do not bait: go.
- Order the combo so the last card played is the most removable one. When it resolves you have priority (117.3b) and can start before they can remove it. Proteus and Charger early, altars late (reversed against Goro-Goro, section 12).

### 6 The commander

- **Cast** her when you reach 5 mana. Delay one turn only at life above 25, to have Heroic Intervention mana or to win the same turn.
- **Tax:** 5, then 7, then 9 (903.8). The second cast is fine; pay 9 only for an immediate win or three creatures about to die.
- **She is not "another" creature**, so her own death returns nothing. If she dies with others in a sweeper, the others still return (603.10a).
- **If she would go to your hand** (Cyclonic Rift, Otawara, Moonsnare Specialist, Mistblade Shinobi), let her. You recast for 5 with no new tax.
- **Command Beacon** saves the tax but costs a land: use it at tax 4 or more, or when it makes the winning turn castable.
- **When she is targeted by removal** and you have an outlet, first sacrifice, in response, the creatures you would rather have as Forests: tapped elves, chump blockers, a used Eternal Witness. Keep loop pieces unless you win now.
- **Attack** with her only if nothing they have can profitably block 5/5 and the swing back is not lethal. Life's Legacy on her (5 cards) is right only when she is dying anyway.

### 7 Resource discipline

- **Without Yedora in play:** at most two real threats plus elves on the board. **With her:** nontoken creatures are nearly free to commit, tokens are not.
- Never cast Life and Limb or Ambush Commander without Yedora, except to win that turn: a sweeper then destroys your lands.
- Real answers are few. Assign them:
  - Beast Within: a permanent that beats you alone. With their commander out it can be turned on Yedora for free (Deflecting Swat; Goro-Goro pays 2 for Untimely Malfunction): fire it before the commander lands.
  - Khalni Ambush and Earth Rumble: creatures of toughness 5 or less with Yedora, 3-4 otherwise.
  - A face-down Ainok ({1}{G}, only the trigger can be answered) is a hidden Disenchant, and a face-down Den Protector a hidden Regrowth.
  - Boseiju (costs only {G} with Yedora out, and is no spell), Caustic Caterpillar, Insidious Fungus, Ainok: engines and enchantments. Keep one until the opponent's key enchantment has appeared.
  - Strip Mine and Wasteland: mana sources first. Fire at High Market, Izzet Boilerworks as it arrives, or their only source of a colour by turn 3.
- Eternal Witness and Regrowth: from turn 5, hold for a combo piece or Beast Within.
- Worldly Tutor: Proteus if you have an outlet; Charger if you have Skullclamp; Ashaya if you have Quirion Ranger, an elf and a payoff; otherwise Tracker early, Baloths late. Cast it at the end of the opponent's turn. Finale at X=3 (5 mana) puts Proteus straight into play.
- Crop Rotation: Nykthos for a big turn, Scavenger Grounds with Dementia, Strip Mine for a key land. Sacrifice a tapped land, and beware Swan Song.
- Concordant Crossroads helps both players. Cast it only on the turn you win.

### 8 Combat maths

- **Block by default with nontoken creatures when Yedora is out.** An elf blocking a 7/7 without trample costs nothing: it becomes a Forest.
- **Without her,** chump with an elf only if the hit would take you below 12, or it would trigger something worth a card.
- **Race** if you win at least one turn before they do. Example: they are at 24 and you swing with Yedora (5), an 8/8 earthbent land and Baloths (6): 19 a turn, so two attacks, and you take one hit between them. If they show 14, race at 22 or more life (14 plus about 8 for a new haste attacker). Below that, keep Baloths home: 13 a turn still kills in two.
- **Alpha strike** when damage after their best blocks is lethal, or leaves them unable to kill you back. Example: Finale X=10 with Multani (20 trample), Yedora (15) and Tracker (13) against 30 life. One blocker of toughness 4 on Yedora: 33, attack. Two, on Yedora and Tracker: 20, not lethal, so do not spend Finale yet.
- **Spore Frog** is worth a whole turn. Declare it as a blocker first, then sacrifice it after blocks, once ninjutsu mana is spent and extra attackers are in. (In this app that window needs Hold; without it, use it before blocks.) Use it on an attack of 12 or more or on the last turn before you win.
- **Tramplers:** toughness soaks damage. Blightsteel Colossus gives 11 poison and kills at 10 (704.5c), so blockers with total toughness 2 keep you alive.

### 9 Threat assessment

**Atla: must answer, in order**
1. Atla Palani while an Egg and a sacrifice outlet are available.
2. Elesh Norn (kills your elves and any Life and Limb board).
3. Defense of the Heart when you have 3 or more creatures.
4. Vorinclex: every land you tap stays tapped a turn.
5. It That Betrays (takes your sacrificed cards, section 11).
6. Terror of the Peaks, Gisela, Aurelia, Dragonlord Dromoka.
7. Aura Shards, if you are not winning next turn: each Egg destroys an altar.
8. Elvish Piper or Monster Manual with cards in hand.

You cannot destroy Avacyn, Zetalpa, Galactus, Ulamog or Blightsteel. Chump, fog, or win.

*Ignore:* Mirri's Guile, Fellwar Stone, Homeward Path, ramp spells.
*They must answer:* Yedora; an altar beside a loop piece; Ashaya; Baloths; Avatar Kyoshi, Earthbender.

**Goro-Goro: must answer, in order**
1. Dauthi Voidwalker: your cards are exiled instead of dying, so Yedora does nothing. First only if Yedora is out or coming next turn; before that, Goro-Goro comes first.
2. Goro-Goro and Satoru, before the first or second Dragon.
3. Yuriko, Fallen Shinobi and Ingenious Infiltrator if you cannot block their carriers.
4. Terror of the Peaks, Goldspan Dragon, Karlach.
5. Elturel Survivors: its power is *your* land count.
6. Professional Face-Breaker, Grazilaxx and Gix, once they are connecting.

*Ignore:* Curse of Opulence, Cursed Mirror, Reinforced Ronin; with no Goro-Goro, any lone 1/1.
*They must answer:* Yedora; Altar of Dementia or Blasting Station; Baloths; Ulvenwald Hydra; Spore Frog on the turn they go for it.

### 10 Ahead, at parity, behind

- **Ahead** (more mana, your threat unanswered, life within 10): stop adding threats, hold 2-3 mana for Heroic Intervention or Beast Within, and use Strip Mine on a colour.
- **At parity:** card engines before size: Tracker, Skullclamp, Leap, War Room. Build toward an uninterruptible combo turn (outlet, loop piece, Heroic mana).
- **Behind:** if you die in two turns or fewer, take any combo line that wins through no answer, even if one instant beats it. With three or more, cast Yedora and chump. Zuran Orb turns lands into 2 life each: use it only at lethal, tapped lands first.

### 11 Matchup: Atla

They are far bigger from turn 5. Win on turns 5-7 or keep Atla off the table.

- **Atla:** she makes an Egg for {2} and a tap, normally the turn after she lands, or at once with Lightning Greaves or Rhythm of the Wild. Kill her in that gap. Khalni Ambush or Earth Rumble needs power 3. Use Beast Within only if they already have an outlet. Recasting costs them 6.
- **Never kill an Egg while Atla is there.**
- **Outlets:** High Market (Strip Mine, Wasteland or Boseiju), Goblin Bombardment, Ashnod's Altar, Skullclamp. Do it before the first Egg, or they sacrifice in response.
- **Defense of the Heart** checks as it triggers and again as it resolves (603.4). With an outlet, go down to two creatures in response in their upkeep. Destroying it in response is too late, since the search still happens: Boseiju or Ainok must hit it before that upkeep. Life and Limb makes your lands count.
- **What kills Yedora:** Path, Swords, Annie Joins Up (exactly 5 damage), Ulamog cast, Apex Altisaur, Galactus. Boros Charm, Volcanic Spite and Bombardment do not alone.
- **Teferi's Protection** makes them untargetable and their life fixed for a turn: against {2}{W} open, prefer a loop that also leaves you cards or a board. **Dromoka** stops your spells on their turn, not your flips, altars or Boseiju.
- **Sweepers:** Wrath of God and Blasphemous Act. Respect them at 4 open mana, with Act costing {1} less per creature: a Life and Limb board of eight creatures makes it {R}. With Yedora out, both are mostly ramp for you.
- **Milling is not a clean kill.** Ulamog and Kozilek shuffle the graveyard back, and Worldspine Wurm and Blightsteel shuffle themselves in. Keep milling with those triggers on the stack, then use Scavenger Grounds before they resolve. They are left with Blightsteel alone and lose one draw later. Prefer infinite damage or Finale.
- **It That Betrays:** on your turn their trigger resolves first and they keep what you sacrifice. On their turn yours resolves first (603.3b). Loop only in their turn, or kill it.
- **Annihilator with Yedora out:** sacrifice nontoken creatures first; they come back as Forests.
- **Void Winnower** stops even costs, and zero is even: no morph casts, no Life and Limb. Yedora and Beast Within still work.
- **Lurking Predators:** each spell you cast is a free look for them. Prefer lands, abilities and flips.
- **Life total:** from their turn 5 stay above 21, which is Ilharg bringing in Worldspine Wurm; at 7 mana above 22, since Raph & Mikey have haste and can flip the same Wurm.

### 12 Matchup: Goro-Goro

They are faster for five turns but weak to a resolved combo. Blockers on turns 1-3, stability on 4, a win on 5-7.

- **The one thing to stop** is a creature that entered this turn dealing combat damage while the commander is out: a 5/5 flying Dragon each time. Chump a hasty 1/1 with an elf from the turn Goro-Goro is in play; before that, take the 1 or 2 damage and keep the elf for mana. Many cannot be blocked, so killing Goro-Goro (toughness 4) matters most.
- **Ninjutsu:** an unblocked 1/1 means a swap. Block it if they have even one mana and cards in hand: Moon-Circuit Hacker and Mistblade Shinobi cost {U}, Yuriko two.
- **Counterspells:** Swan Song and Fierce Guardianship hit no creature spells, and Siren Stormtamer only things that target them or their creatures. Artifacts are stopped only by Guardianship, free when their commander is out. So get your altar down before Goro-Goro if you can, and finish with a creature. Once their commander is out, do not leave an altar in play for a turn: Vandalblast, Abrade and Untimely Malfunction kill it. Same turn, altar first.
- **Dementia is the ideal win.** Loop it any time before their draw step. Stormtamer can counter the mill ability because it targets them; simply loop again.
- **Their removal:** Fatal Push, Bolt, Vendetta, Abrade, Volcanic Spite, Deadly Rollick. Only Vendetta and Rollick kill Yedora alone.
- **Perplexing Test** (5 mana) returns all nontoken creatures to hand. Under Life and Limb or Ambush Commander that is all your Forests, so cast those only when winning this turn.
- **Crux of Fate** is fine with Yedora out. **Cyclonic Rift** overloaded at 7 mana takes everything but lands: win before it, or have Ashaya.
- **Elturel Survivors** with your 8 lands is an 8/4 trampler. Block with Yedora: she kills it, 3 tramples over, and she dies too. At 4 lands she survives.
- **Voidwalker** has shadow. Kill it with Khalni Ambush, Earth Rumble or Beast Within.
- **Final Fortune** means they must win next turn: save Spore Frog and chumps for it.
- **Life:** under 15, stop attacking and stop paying life to War Room.

### 13 Twelve decisions a weak pilot gets wrong with this deck

1. **Board:** Yedora, Proteus Machine, Ashnod's Altar. **Wrong:** sacrifice, return, flip at once. **Right:** tap the Forest for {G} before each flip. **Why:** without it you have only colourless and cannot cast Finale.
2. **Board:** Yedora bounced by Moonsnare Specialist, 5 lands. **Wrong:** move her to the command zone. **Right:** take her to hand. **Why:** 5 mana next turn, not 7.
3. **Board:** Atla with one Egg, you have Blasting Station and an elf. **Wrong:** ping the Egg. **Right:** save pings for Atla or face. **Why:** the Egg's death gives them a fatty.
4. **Board:** turn 4, no Yedora, Life and Limb in hand, Atla player on 4 mana. **Wrong:** cast it for five attackers. **Right:** cast Tracker or hold for Yedora. **Why:** Wrath of God would destroy your Forests.
5. **Board:** turn 2, one Forest, elf in play, Jungle Basin in hand. **Wrong:** tap the Forest, then play Basin. **Right:** leave it untapped, use the elf's mana. **Why:** Basin is sacrificed unless an untapped Forest returns.
6. **Board:** Yedora, Eternal Witness and an elf, a 7/7 Raph & Mikey attacks. **Wrong:** no block, to save the Witness. **Right:** block with the Witness. **Why:** she soaks 1 trample damage and becomes a Forest.
7. **Board:** Tracker in hand, 4 lands, a fifth to play. **Wrong:** land, then Tracker. **Right:** Tracker from four lands, then the land. **Why:** the Clue is free.
8. **Board:** Path to Exile on your Tracker, Yedora and Ashnod's Altar out. **Wrong:** let it resolve for the basic. **Right:** sacrifice Tracker in response. **Why:** an untapped Forest, {C}{C}, a landfall, and the card stays in play.
9. **Board:** Goro-Goro in play with {U} up, you hold Altar of Dementia and Proteus, Yedora out, 6 mana. **Wrong:** wait for a turn they are tapped out. **Right:** cast the Altar now, Proteus next. **Why:** Guardianship is free, so waiting gains nothing.
10. **Board:** infinite landfall with Life and Limb in hand and Ashaya in play. **Wrong:** cast Life and Limb after Ashaya before attacking. **Right:** attack without it, or have it down first. **Why:** cast second, it makes your creatures 1/1.
11. **Board:** Defense of the Heart in play, you have two creatures and a third in hand. **Wrong:** cast it and hope. **Right:** remove the enchantment now (in their upkeep is too late), stay at two, or have an outlet for their upkeep. **Why:** two free fatties decide the game.
12. **Board:** Yedora, Proteus and Dementia ready, Heroic Intervention in hand, 2 spare mana, Atla player with {W} open. **Wrong:** start the loop bare. **Right:** cast Heroic Intervention first, then loop, unless you die this turn without the mana. **Why:** Path on Yedora with her trigger on the stack ends it, and Proteus is left as a plain card.

### Rival's review: what changed

1. Blasting Station does loop with a free flipper when Baloths or Scute Swarm is out.
2. Added: Elesh Norn acts as a free outlet for Proteus and Charger; Proteus blocks for free every turn.
3. Heroic Intervention does not protect the combo from overloaded Rift or Perplexing Test.
4. Defense of the Heart must go before their upkeep: destroying it in response does not stop the search.
5. Vorinclex moved up to fourth against Atla.
6. Voidwalker is first only when Yedora matters; otherwise Goro-Goro.
7. Ninjutsu starts at one mana, not two.
8. An early altar is right only before Goro-Goro lands; later it is exposed to their artifact removal.
9. Spore Frog: block first, sacrifice after blocks and ninjutsu, not at attackers.
10. Added free redirection (Deflecting Swat), Annie Joins Up's exact 5 damage, Teferi's Protection and Dromoka.
11. Worldspine Wurm also reshuffles; Raph & Mikey threaten 22 with haste.
12. Yavimaya with Life and Limb or Ambush Commander turns every land into a creature.

## Bedats: Atla Palani, Nest Tender (two-player Commander)

Numbers to remember: 38 lands (one is Valakut Awakening's back face), 9 dedicated mana cards, 26 creatures in the 99 with average power about 7.1. An Egg dying puts a random one of those 26 straight into play. Only Mirror Entity and Elvish Piper are small. **"Break an Egg" means: an Egg I control dies while Atla is on the battlefield.** "Outlet" means a way to kill it.

### 1 Plan

**Normal win, turn 7.** T2 ramp, T3 Atla, T4 make an Egg ({2}, tap) and break it, then one more each turn. Attacks deal about 7 on T5, 14 on T6, 21 on T7: 42 against an empty board.

**Fastest wins.**
- *Sol Ring start:* T1 land, Sol Ring, Arcane Signet. T2 Atla plus Skullclamp (5 mana). T3 Egg + equip (3 mana): the Egg becomes 1/0, dies, draws two and puts a bomb in. It attacks T4; the 42 damage is done around T6. Blightsteel (1 in 26 per break) ends it a turn after it lands: 11 trample infect, ten poison kills.
- *Defense of the Heart:* T2 ramp, T3 Defense. If they have three creatures at my T4 upkeep, take **Urabrask + Blightsteel** when their possible blockers total 1 toughness or less, or up to 11 if I hold {R}{W} for Boros Charm (double strike). Otherwise see section 4.
- *Ilharg with Blightsteel in hand:* Ilharg given haste (Rhythm, Greaves, Urabrask) attacks and Blightsteel arrives attacking. T4-T5 with ramp.

**Most resilient win, T7-T9.** Atla + a free outlet that is hard to remove (Goblin Bombardment, High Market, suspended Greater Gargadon) + one protection spell held up. One Egg a turn, never more than I need. Removal on Atla is answered by breaking the Egg first.

### 2 Mulligans

The app gives the first mulligan free (strict two-player rules, 103.5c, do not), so ship anything mediocre once. After that each one costs a card (put the 9+ drops on the bottom).

Keep a seven that has all of:
1. 3-4 lands, or 2 lands plus at least two cheap mana cards.
2. Atla by T4. She needs **three separate coloured sources** for {R}{G}{W}; Sol Ring and Ancient Tomb only ever pay the {1}.
3. At most two creatures costing 7 or more, unless Ilharg, Piper or Manual is there.
4. At least one of: ramp, outlet, Defense, cheap removal.

From six cards down keep any three lands with green: Atla in the command zone is the threat. On the draw, Gemstone Caverns is a coloured source; exile the most expensive creature.

**Keeps**
1. Forest, Plains, Taiga, Three Visits, Arcane Signet, Skullclamp, Etali. T3 Atla, T4 Egg + clamp.
2. Command Tower, Wooded Foothills, Forest, High Market, Farseek, Path, Terror of the Peaks. T3 Atla; Market is the T4 land and the outlet.
3. Sol Ring, Savannah, Mountain, Plains, Lightning Greaves, Goblin Bombardment, Worldspine Wurm. T1 Sol Ring *and* Greaves (the Ring pays for them), T2 Bombardment, T3 Atla under shroud, T4 first break.
4. Savannah, Rockfall Vale, Mountain, Nature's Lore, Defense of the Heart, Swords, Volcanic Spite. T3 Defense; both opponents flood the board with small creatures.
5. Temple Garden, Command Tower, Sol Ring, Arcane Signet, Rampant Growth, Ilharg, Heroic Intervention. Two lands, but T2 Atla.

**Ships**
1. Ancient Tomb, Homeward Path, High Market, Sol Ring, Avacyn, Kozilek, Path. No coloured mana at all.
2. Forest, Mountain, Zacama, Void Winnower, Elesh Norn, Ulamog, Boros Charm. Two lands, four uncastable cards.
3. Forest, Forest, Plains, Mountain, Spectator Seating, Galactus, Worldspine Wurm. Atla on T4 and then nothing.
4. Plains, Sol Ring, Skullclamp, Swords, Path, Greaves, Nature's Lore. One land. Sol Ring does not make green.
5. Plains, Plateau, Mountain, Wrath, Blasphemous Act, Teferi's Protection, It That Betrays. No green, no ramp, no early play.

### 3 Curve and sequencing

**Lands.** T1 is for tapped lands: Bountiful Promenade and Spectator Seating always enter tapped with one opponent. Rockfall Vale, Sundown Pass and Overgrown Farmland are free from T3. Canopy Vista needs two basics. Fetch the colour Atla is missing, green first. Farseek cannot take a basic Forest but can take any of the duals with basic types. Fellwar Stone usually makes only green against Yedora and only red against Goro, never the white. Pay 2 life for a shock land only if that mana is used this turn. Colourless lands (High Market, Homeward Path, Beacon, Mutavault, Tomb) come down only after R, G and W are covered; High Market is ideally land four or five. Cavern of Souls: name Shaman (Atla and Piper).

**Turns.**
- T1: Sol Ring, else Gargadon suspended ({R}), else tapped land, else Mirri's Guile.
- T2: ramp first.
- T3: Atla with four mana. With only three: Rhythm (gives Atla haste), Cultivate, or an outlet.
- T4: Egg and break first; spend what is left. Do not tap out for a 4-drop if Atla and an outlet are ready.
- T5+: {2} for the Egg is always the first mana reserved.

**When to make the Egg.** Atla works once per untap, at instant speed. With a *free* outlet (Bombardment, High Market, Ashnod's Altar, Gargadon) and no haste source: pass with {2} open, make the Egg on their turn, break it by their end step. The creature attacks on my turn anyway, and sorceries like Crux of Fate miss it. If I need a blocker, make the Egg before combat. With Rhythm or Urabrask, make and break it in my first main phase so it attacks now. Clamp, Ravenous Amulet and Primal Growth work only at sorcery speed, so those turns are main-phase turns.

**Order within my turn:** upkeep Guile; removal on blockers or must-answers; land; Egg and break (information first, since the bomb changes the rest); then equip; attack; spells that do not change combat after combat. Vaultborn or Terror on the battlefield go *before* the break so they trigger.

**Attack triggers.** Ilharg, Aurelia, Raph & Mikey, Kozilek and Pathbreaker must be *declared* as attackers. A creature put in attacking by Ilharg or Raph never "attacked" (508.4): no annihilator, no Aurelia combat, no Ibex pump. So with Ilharg choose big power, or enters triggers (Galactus exiles a permanent, Apex fights, Etali casts, Vaultborn draws) that repeat every turn as the card returns to hand. Riot: haste on my turn, counter on theirs.

### 4 Engines and combos card by card

**Atla's trigger** counts any Egg I control, not only tokens, and leaves-the-battlefield triggers look back (603.10a). If Atla dies *at the same moment* as Eggs, every trigger still happens. If she leaves first, the Egg is only a 0/1 wall. The reveal gives no cast triggers: Kozilek draws nothing, Ulamog destroys nothing, Zacama untaps nothing. Enters triggers (Etali, Galactus, Apex) do work, and Etali's free spells *are* cast.

**Outlets, best first**

| Outlet | Cost per break | Note |
|---|---|---|
| Skullclamp | {1} | Draws two as well. Best card with Atla. Fails if Elesh Norn makes the Egg 2/3. |
| Bombardment | free, instant | 1 damage each. Goro's deck cannot destroy it. |
| Suspended Gargadon | free, instant | No removal in either deck reaches it in exile. Stops working when the last counter goes; then it is a free 9/7 with haste. |
| Ashnod's Altar | gains {C}{C} | The Egg pays for itself. |
| High Market | the land's own tap | Needs three mana sources in total. |
| Primal Growth, kicked | {2}{G} | Two untapped basics plus a bomb: net cost 1. |
| Ravenous Amulet | {1}, sorcery | Draws one. |

**Every-type creatures as Eggs**
- *Mirror Entity, X=0:* costs nothing. All my creatures become 0/0 Eggs and die together (704.5f), Atla included. N creatures give N reveals. Atla + Entity + one Egg = three bombs for zero mana. New arrivals are not affected (611.2c). A creature with a +1/+1 counter survives. Elesh Norn saves nobody: she is a 0/0 herself, dies in the first check, and the rest follow in the next (704.3). Blightsteel is shuffled away instead of dying, so it gives no reveal. Do it when the board is mostly small or when Atla is about to be killed. Do not do it with a bomb out: it dies too, Avacyn included, since zero toughness is not destruction.
- *Mirror Entity, X=1:* everything is an Egg until end of turn; now a free outlet lets me choose which ones to cash.
- *Mirror Entity, big X:* four attackers with X=7 is 28. Eggs have defender and cannot join.
- *Shields of Velis Vel* ({W}): the same type change for one mana. With Wrath (five mana in all), my whole board is replaced after the sweep.
- *Mutavault:* {1} makes it an Egg creature; sacrifice it to a free outlet for a reveal without tapping Atla. Costs a land; use it in response to Atla being removed.

**My own sweeper as an engine.** Wrath kills Atla and the Eggs together; reveals resolve afterwards, onto an empty board. **Never break Eggs in response to a destroying sweeper**: the new creatures arrive first and are swept too. Mass *bounce* is the opposite: an Egg token returned to hand is simply lost, so against Rift overload or Perplexing Test break every Egg in response (after Test on tokens the new creature even stays).

**Defense of the Heart pairs.** Win now: Urabrask + Blightsteel. Terror + Worldspine Wurm: they enter together and see each other (603.6a), 15 damage; with a free outlet sacrifice the Wurm for three more triggers, **30 in all, no combat needed**. So that pair kills from 15, or from 30 with Bombardment, Market, Altar or Gargadon. Need control: Elesh Norn + Blightsteel (their small creatures die, then a 13-power trample infect attack). Facing exile or bounce spells: Vorinclex + Elesh Norn.

**Other pieces.** *Annie Joins Up* doubles Atla's trigger: two bombs per Egg; also two creatures from Raph or Ilharg, and two extra combats from Aurelia. *Terror* turns each reveal into about 7 damage; six reveals is a kill from 40. *Aurelia* untaps Atla: Egg, attack, second Egg for {2}. *Legolas* ({G}) also untaps her for an extra Egg; her 2 damage from tapping can kill an *older* Egg or a small creature. *Zoological Study* finds a creature 79% of the time, then Monster Manual drops one for {1}{G}, the turn it lands. *Sundering Growth* also copies an Egg token (or a Vaultborn token): never fire it with no token out unless the target must die. *Greaves:* equip Atla for immediate use, but her shroud also blocks my own Legolas; move Greaves off first. *Worldspine Wurm* brought in by Ilharg: sacrifice it before the end step for three 5/5s. *Vorinclex + Etali:* nine mana and 2 life flips Etali; 11 trample poison is one hit.

### 5 Bait vs must-resolve

Goro's counters hit only noncreature spells: Fierce Guardianship any of them, Swan Song not artifacts, so Skullclamp and Altar pass under it. Siren Stormtamer stops things that target, and Untimely Malfunction turns my Path or Swords on my own best creature: aim removal when they are tapped down, or when I can afford that.

**Must resolve:** Defense, Annie, Rhythm, Wrath when behind. **Bait, in this order:** Lurking Predators, Monster Manual, Aura Shards, Cultivate. Against two open Goro mana including blue, or with their commander out (Guardianship free), cast bait first if I can cast both; otherwise prefer Atla and creatures, which they cannot counter.

### 6 The commander

- **Cast her** as soon as four mana is there, unless both hold: they show instant removal mana *and* I can have an answer (Greaves, Swat, Intervention) next turn.
- **Her value is the reply.** With an untapped, unsick Atla, {2} and a free outlet: in response to removal, activate, let the Egg arrive, break it with Atla still there.
- **She does not attack or block.** Two damage is worth less than an Egg. Exception: a Mirror Entity or Ibex kill; 21 from her also wins.
- **Protection order:** Legolas's Quick Reflexes ({G}) first: hexproof makes any targeted removal fail, nobody can respond, and she untaps for another Egg. Deflecting Swat (free while she is out) on single-target removal. Shields ({W}) beats Bolt, Abrade and Spite only. Heroic Intervention for anything that targets, exile included, and for destroy sweepers, but not for Rift overload or Perplexing Test; Boros Charm only against destroy or damage; Gambit against Crux and Perplexing Test. Spend them for Atla only with an engine running; for a bare Atla, recast.
- **Tax:** 4, 6, 8 mana (903.8). At 6, recast if I still keep {2} within a turn. At 8, hard-cast a 6-8 drop instead if I hold one. Command Beacon: save it for the third cast (saves 4); on the second only if it lets me cast her this turn rather than next.
- Keep leftover Eggs: a recast Atla turns them on at once.

### 7 Resource discipline

**How many threats.** Versus Goro (Crux, Rift overload, Perplexing Test): two bombs plus Atla is enough. Keep the third Egg unbroken. Versus Yedora (no sweeper in the list): put everything out.

**Removal is budgeted.** Path: early on versus Goro; versus Yedora the basic is a landfall trigger, so late only. Swords: Yedora, Goro-Goro, Terror, Karlach. Volcanic Spite: three toughness or less (Lotus Cobra, Tireless Tracker, Dauthi Voidwalker). Annie's 5 damage: exactly kills Yedora, Goro-Goro or a Dragon Spirit. Nature's Claim and Sundering Growth: Life and Limb, Urabrask's Forge, sacrifice altars, never a mana rock after T3.

**Fire Wrath** when their creatures are worth two more real cards than mine, or when I would die within two turns, or when I hold Atla + at least one Egg (then it is one-sided). **Blasphemous Act** costs {R} from eight creatures; use it at total mana of four or less when it kills three or more. With Avacyn, Intervention or Boros Charm both are one-sided. Exile Yedora before sweeping if possible: otherwise each nontoken creature returns as a land.

**Hold** Teferi's Protection for a lethal attack, an overloaded Rift, Perplexing Test, or Final Fortune: they then lose at the end of the extra turn. Valakut Awakening: a land on T1-T3 if I have two lands, else a spell from five mana to swap uncastable giants.

### 8 Combat maths

**Race rule.** Count turns to kill for each side. Attack with everything if my number is *smaller or equal* and I attack first; hold back if it is larger, and only with creatures that can block what is coming: a ground body held against flyers, shadow or Changeling Outcast saves nothing. Goro's clock grows: commander 3 plus one new 5/5 flyer a turn is about 8, 13, 18, total 39 in three attacks. So once a Dragon exists I have three turns, not five.

**Eggs as walls.** Keep an untapped Egg with Atla out: a 1/1 attacker that is blocked cannot be swapped for a Ninja (702.49a needs an unblocked one), and the Egg's death gives me a bomb. Eggs block ground attackers only; one Egg cannot block menace, but Tin Street Dodger's evasion does not get past defenders.

**Chump** only if the attack leaves me under 10, or carries Fallen Shinobi, Yuriko or commander damage reaching 21. **Trade** a bomb only for their commander or a creature that wins alone; an Egg replaces it but a turn costs 7 damage.

**Alpha strike** if (damage after blocks) is at least their life, or their return attack leaves me at 10 or more. Leave one Egg and one large untapped body when below 20.

**Examples**
1. Pathbreaker 3/3 + Etali 7/7: X is 7, so 10 + 14 = 24 trample, less total blocker toughness.
2. Aurelia + Terror: 3 + 5, twice = 16 flying.
3. Raph & Mikey alone into an empty board: 7 plus an average 7 = about 14 on the turn they arrive.
4. Blightsteel into a 1/1 and a 2/2: 11 minus 3 = 8 poison, not a kill. With Boros Charm the second strike adds 11: kill.

### 9 Threat assessment

**Yedora: must answer, ranked**
1. Yedora with Life and Limb or Ambush Commander *and* a free outlet (Ashnod's or Phyrexian Altar, Blasting Station, Zuran Orb). Forests are creatures, die, and return as Forests: endless. Station then kills me; altars give endless mana. Break it before the third piece.
2. Finale of Devastation for X of 10+: keep blockers when they reach twelve mana.
3. Avatar Kyoshi, Earthbender (an 8/8 haste land every turn; hexproof on their turn, so remove her on mine).
4. Avenger of Zendikar, Rampaging Baloths, Scute Swarm at six lands.
5. Toph, Ashaya, Tireless Tracker.

**Ignore:** mana elves after T3, Exploration, Medallion, Culling Dais, single small earthbent lands (removing one just returns the land). Leave Concordant Crossroads: it gives *my* creatures haste. **They must answer:** Elesh Norn, Void Winnower, Atla, Vorinclex, Terror.

**Goro: must answer, ranked**
1. Goro-Goro and Satoru (each connecting fresh creature is a 5/5 flyer).
2. Dauthi Voidwalker: my cards are exiled instead of dying, so nontoken Eggs (Entity, Mutavault, Shields) give nothing, and they may cast one exiled card free. Egg *tokens* are not cards (111.6) and still work.
3. Terror of the Peaks, Karlach, Raphael with two or more attackers.
4. Yuriko, Fallen Shinobi, Gix, Goldspan Dragon.
5. Urabrask's Forge (grows each turn), Professional Face-Breaker.

**Ignore:** Gingerbrute, Phoenix Chick, Reinforced Ronin, Ragavan once an Egg can block, Loyal Apprentice without the commander. **They must answer:** Elesh Norn (most of their deck has toughness 2 or less), Avacyn, Atla, Gisela, Void Winnower.

### 10 Ahead, at parity, behind

**Ahead** (a bomb more, or clock two turns faster): stop adding, keep {2} and one protection spell, attack each turn, spend removal on blockers only for lethal.

**Parity:** the engine wins long games, so an Egg every turn comes before hard-casting.

**Behind** (dead within two turns): take variance. Entity X=0, Wrath with Eggs, Mutavault sacrifice, tap out. Break Eggs on their turn before blocks so the new body blocks. Below 10 life stop using Ancient Tomb and Mana Confluence unless it wins or saves the turn.

### 11 How I'd play the matchup vs Yedora

They have more mana and no sweeper, no counterspell and few answers to Atla. Their threatening boards come about T5-T7 and loops need three pieces, so I am the beatdown.

T1-T3: fetch **basics** where colours allow (Strip Mine, Wasteland, Boseiju). Spend Volcanic Spite on Lotus Cobra or Tracker, before Yedora arrives. T3 Atla without waiting. T4 on: one break every turn with the section 3 timing, spend all other mana on more threats, attack. Defense of the Heart is live very early, as elves count.

Swords is reserved for Yedora or Ambush Commander, a Claim effect for Life and Limb. When an outlet is hit (Caterpillar, Fungus, Survivalist, Beast Within), break the Egg in response. Life and Limb also makes *my* Forests, duals included, 1/1 creatures: no Wrath or Act of mine then.

Best hits: Avacyn (no exile, sacrifice or bounce: nothing removes her), Elesh Norn (kills elves and 1/1 Forests), Void Winnower (lands, tokens and face-down creatures have mana value 0, so they cannot block, and face-down casts stop), Vorinclex (their lands stay tapped, though Wilderness Reclamation softens it). Spore Frog cancels one attack: never strip my defence for an alpha into an active Frog. Altar of Dementia milling me is not fatal while Kozilek or Ulamog is in the library.

### 12 How I'd play the matchup vs Goro-Goro

They are the beatdown until about T5; I am after it.

**They copy my bombs.** Cursed Mirror (three mana, haste) or Sakashima's Student (two mana, swapped in after blocks) becomes my best creature. Blightsteel is the disaster: one copy connecting is ten poison. With Blightsteel out keep at least two toughness of untapped blockers, and block every ground attacker.

**Vandalblast overloaded** takes every artifact at five mana: do not lay down spare ones for no immediate use.

T1-T3: ramp, but on the draw facing a one-drop, Spite, Path or Bombardment before Cultivate. Path or Swords on Goro-Goro is right whenever I cannot block the hasty attackers, before damage, not after the Dragon.

Atla: assume Bolt. Cast her T3 if I am not facing 8+ damage; best with Swat in hand (sending Deadly Rollick at Goro-Goro). Make the Egg on their turn before attacks and keep it untapped as a wall.

Against Crux: hold Gambit with the gift (Crux returns to hand and nobody casts spells this turn), Intervention, Boros Charm, or make my team Dragons with Shields or an Entity activation of any size that keeps them alive. Shields only saves creatures from the *non-Dragon* mode, which is what they choose; under the other mode they die as Eggs and I get reveals.

Bounce hurts more than death: a bounced Worldspine is uncastable. Prefer breaking a second Egg over protecting one bomb. Homeward Path takes back my permanents they stole with Shinobi, Voidwalker, Gix or Ragavan.

Best hits: Elesh Norn, Urabrask (their creatures enter tapped, so haste is gone; ninjutsu still works), Gisela, Dromoka, Avacyn.

### 13 Twelve decisions a weak pilot gets wrong with this deck

1. **Bolt on Atla.** Atla, one Egg, Bombardment; Bolt targets Atla. *Wrong:* let it resolve and keep the Egg as a blocker. *Right:* sacrifice the Egg in response. *Why:* without her it is a 0/1.
2. **Crux on the stack.** Atla, two Eggs, High Market. *Wrong:* sacrifice an Egg in response. *Right:* let Crux kill all three together. *Why:* reveals then land after the sweep: two bombs instead of one.
3. **T4, Atla and Skullclamp in play, Cultivate in hand, four mana.** *Wrong:* Cultivate. *Right:* Egg, equip: two cards and a bomb for three mana.
4. **Entity with X=0.** Board Atla, Entity, Avacyn, High Market, one Egg, nothing threatening me. *Wrong:* X=0 for "four free creatures". *Right:* sacrifice only the Egg. *Why:* Avacyn dies for an average hit.
5. **T2: Three Visits or Lightning Greaves**, three lands in hand. *Wrong:* Greaves first. *Right:* Three Visits. *Why:* T3 Atla beats a T4 Atla with haste, which still needs {2} more for her Egg.
6. **Path versus a T2 Lotus Cobra** (Yedora). *Wrong:* Path: their basic triggers other landfall and speeds them up. *Right:* Spite, and save exile for the late game.
7. **Ilharg attack, hand Kozilek and Galactus**; they have a Dragon Spirit and lethal next turn. *Wrong:* Kozilek for annihilator. *Right:* Galactus. *Why:* no annihilator trigger when put in attacking; Galactus exiles the Dragon and has the same 12 power, flying.
8. **Free outlet, {2} open, no haste, my main phase versus Goro.** *Wrong:* Egg and break now. *Right:* wait for their turn. *Why:* same attack date, a wall during their combat, and Crux misses it.
9. **Two bombs and Atla out versus Goro, who has six lands and five cards; I can hard-cast Terror of the Peaks.** *Wrong:* cast it. *Right:* attack, hold {2} and Intervention. *Why:* the third body rarely changes the clock, and Intervention beats Crux and spot removal; Test and Rift would still take everything, one more reason to keep Terror in hand.
10. **Defense triggers, they have a 1/1, a 2/2 and a 3/3 untapped; no Charm.** *Wrong:* Urabrask + Blightsteel (11 minus 6 = 5 poison). *Right:* Elesh Norn + Blightsteel. *Why:* the first two die, the 3/3 becomes 1/1, next attack is 13 minus 1 = 12 poison.
11. **Yedora and Ashnod's Altar in play, Life and Limb cast; I have Nature's Claim and lethal in two turns.** *Wrong:* save Claim and race. *Right:* Claim Life and Limb at my first priority after it resolves, at the latest with the first Yedora trigger on the stack. *Why:* that board is endless mana this turn, so two turns is too slow.
12. **Goro has two Dragon Spirits, their commander, I am at 24 with Etali and Vaultborn, they are at 30.** *Wrong:* attack for 13. *Right:* hold both, break an Egg, look for a flyer, Wrath or Elesh Norn. *Why:* my kill needs three attacks. Racing, theirs needs two (13 then 18); held back, only the flyers hit (10 then 10) and no fresh creature connects for a third Dragon, which buys the turn I need. At 20 or less holding buys nothing: break, sweep, or throw everything in.

### Rival's review: what changed

1. Entity X=0 with Elesh Norn: she does not save the others; the whole board still dies (704.3).
2. Blightsteel under X=0 is shuffled in, never dies, gives no reveal.
3. Terror + Worldspine with a free outlet is 30 damage, not 15.
4. Decision 2 compared two bombs with zero; the wrong line really gives one.
5. Mass bounce is not mass destruction: break Eggs in response to Rift or Test.
6. Legolas's Quick Reflexes was missing as protection; it is the cheapest and cannot be answered.
7. Intervention stops targeted exile too, but not overloaded Rift or Test.
8. Copies (Cursed Mirror, Sakashima's Student) of my Blightsteel were ignored.
9. Swan Song cannot hit artifacts; Untimely Malfunction can turn my removal around.
10. Decision 12 was wrong at 20 life (two Dragons kill in two attacks either way); corrected to 24 and to what blockers can stop.
11. Keep 3: Greaves come down on T1, not T2. The free mulligan is the app's rule.
12. Avacyn against Yedora: they have no way to remove her.

## Goro-Goro and Satoru: two-player strategy guide

"GG" = the commander. "Fresh" = entered this turn. "Connects" = deals combat damage to the player. "Dragon" = GG's 5/5 flying token. The deck is GG plus 99: 37 lands, one spell that can be a land (Sanguine Morass), 2 mana rocks, 9 one-mana creatures, 8 creatures with ninjutsu, plus Raphael's sneak.

### 1 Plan

**One sentence:** every turn from turn 3 on, make one fresh creature connect while GG is in play, because that makes a 5/5 flyer.

**Fastest normal line (turn 5, undisturbed, few blockers):**
- T1: Phoenix Chick, attack. 40→39.
- T2: attack with Chick, unblocked. Pay {U}, return Chick, Moon-Circuit Hacker enters: 2 damage, loot without discarding. Recast Chick with the other land. 37.
- T3: GG. Attack Chick + Hacker. 34.
- T4: Rabbit Battery ({R}), dash Reckless Imp ({1}{B}). Attack Chick 1, Hacker 2, Imp 2, Battery 1, GG 3 = 9. 25, and a Dragon.
- T5: attack Dragon 5, GG 3, Hacker 2, Battery 1, Chick 1. After blocks, sneak Raphael ({1}{R}{R}), returning Chick: 13 power with double strike = 26. Dead.

Against real blockers expect turn 6-8.

**Best opening:** T1 land, Sol Ring, Arcane Signet. T2: GG from two coloured lands plus Signet, then Sol Ring pays for Gingerbrute and its evasion. Dragon on turn 2.

**Most resilient line (kill turn 7-9):** GG plus one *repeatable* fresh attacker, only one or two other creatures, and Fierce Guardianship or Swan Song held. Repeatable sources, best first:
1. Loyal Apprentice: a hasty flying Thopter every turn, no mana, and Thopters stay.
2. Daring Piracy: a menace Pirate every turn. Survives creature sweepers.
3. Reckless Imp dashed each turn (2 mana): flying, and in hand on their turn.
4. Urabrask's Forge: 1/1, 2/1, 3/1... trample.
5. Lightning Greaves (equip is free): each turn's new creature attacks at once. Strix with Greaves is a card and a Dragon for {U}{B}.
6. Ragavan dashed, or Ronin recast: easily blocked.

**Cheapest fresh hit with GG out:** Chick 1 mana; Gingerbrute, Nether Traitor, dashed Imp 2; Dodger 2 (not past Eggs); Sokenzan 3; or {U} for a ninja behind any unblocked old attacker.

A Dragon per turn from turn 4 deals 5 + 10 + 15 = 30 by turn 7.

### 2 Mulligans

By house rule the first mulligan is free; after that, bottom one card per extra mulligan (103.5). On the play you skip the first draw (103.8a). Counting Sanguine Morass as a land, 7 cards hold 2-4 lands 75% of the time, 0-1 lands 17%. A two-lander finds its third land by turn 3 about 63% on the play, 78% on the draw.

**Keep if all three hold:**
- 3-4 lands (2 with a rock or two one-drops; 5 with two real plays).
- Two of the three colours now, including the colour of your first play.
- A play by turn 2 that attacks, ramps or draws.

With the free mulligan, ship any seven that does nothing before turn 3. At six keep any working hand; at five, two lands and a play.

**Keeps**
1. Mountain, Volcanic Island, Swamp, Phoenix Chick, Moon-Circuit Hacker, Loyal Apprentice, Fierce Guardianship. Curve, colours, free counter.
2. Island, Command Tower, Sol Ring, Arcane Signet, Gingerbrute, Baleful Strix, Crux of Fate. Turn-2 Dragon.
3. Badlands, Underground Sea, Crumbling Necropolis, Dauthi Voidwalker, Mistblade Shinobi, Vendetta, Karlach. {B}{B} on turn 2, an unblockable clock, cheap removal.
4. Volcanic Island, Badlands, Ragavan, Siren Stormtamer, Arcane Signet, Lightning Bolt, Ingenious Infiltrator. Two lands, but all colours, cheap plays and a rock.
5. Mountain, Watery Grave, Sulfur Falls, Swamp, Otawara, Reckless Imp, Ingenious Infiltrator. Five lands, but Otawara is also a bounce spell and both spells work together.

**Ships**
1. Mountain, Phoenix Chick, Tin Street Dodger, Ragavan, Rabbit Battery, Lightning Bolt, Abrade. One land.
2. Swamp, Crumbling Necropolis, Karlach, Goldspan Dragon, Terror of the Peaks, Crux of Fate, Fallen Shinobi. No play before turn 5.
3. Island, Island, Drowned Catacomb, Swan Song, Fierce Guardianship, Cyclonic Rift, Perplexing Test. All answers, no clock.
4. Mountain, Mountain, Sokenzan, Nashi, Gix, Nether Traitor, Fierce Guardianship. Three red lands, no castable card.
5. Island, Swamp, Mountain, Shadowblood Ridge, Path of Ancestry, Xander's Lounge, Swan Song. Six lands and a reactive spell.

### 3 Curve and sequencing

**Lands**
- T1: an untapped source for the one-drop, normally red. No one-drop: play a tapped land now (Path of Ancestry, Crumbling Necropolis, Xander's Lounge).
- T2: add blue. {R}+{U} enables one-drop + Hacker or Mistblade ninjutsu.
- T3: have {U}{B}{R}. If black is missing, that decides the T2 land.
- Play Choked Estuary, Foreboding Ruins and Frostboil Snarl while you still hold a land to reveal.
- Darkwater Catacombs and Shadowblood Ridge make nothing alone.
- Izzet Boilerworks: turn 2 against Atla; avoid against Yedora (Strip Mine, Wasteland).
- Exotic Orchard gives **nothing useful against Yedora** (only green, unless Lotus Field is out), usually only red against Atla (every colour once Mana Confluence or Cavern of Souls is out).
- Hold Otawara and Sokenzan once you have five lands. With GG their channel costs 3, and Sokenzan is two fresh hasty attackers that no counterspell stops.

**Ramp before threats:** Sol Ring always first. Signet T2 beats a two-drop creature, because T3 is then GG + one-drop = Dragon on turn 3. Exception: a one-drop already attacking and a one-mana ninjutsu available. Curse of Opulence T1 needs an attacker next turn: one Gold per combat.

**Order inside a turn**
1. Land, then rocks.
2. Removal on a blocker or on Atla.
3. Fresh hasty attackers and engines that trigger at beginning of combat (Loyal Apprentice, Daring Piracy, Urabrask's Forge, Determined Iteration). Cast these **before** combat; they pay off at once.
4. GG's haste ability only after the creatures it should affect are in play.
5. Attack. Wait for blocks. Ninjutsu or sneak.
6. After combat: recast the returned one-drop, cast non-hasty creatures and Bloodsoaked Insight. (Strix goes before combat if the drawn card could still matter this turn.)

**Which mana to hold:** {U} for Hacker/Mistblade beats a second one-drop if the attacker will be unblocked. With GG out, Fierce Guardianship and Deadly Rollick are free, so tap out. Without GG, from the turn Atla has four mana, hold {U} for Swan Song unless tapping out kills within a turn.

### 4 Engines and combos

**Ninjutsu (702.49).** Activate after blockers are declared, returning an *unblocked* attacker. The ninja is already attacking and unblocked (508.4d), and it is fresh, so GG triggers without haste. It never "attacked", so "whenever attacks" abilities do not happen (508.3a). It is not cast: Lurking Predators does not see it, and it works under Void Winnower and Dromoka. **Raphael's sneak is the opposite:** a cast spell (702.190a), only in the declare blockers step, never in a later damage step; Predators sees it, Winnower and Dromoka stop it.

Return, in this order:
1. Reinforced Ronin or a dashed creature: it was coming back anyway.
2. A haste one-drop you can recast.
3. Baleful Strix, only if you can replay it for a card.
4. Never a Dragon: a token returned to hand is gone (111.7).

**Two damage steps, two Dragons.** GG triggers per damage event. If a fresh creature has double strike (Raphael), it makes a Dragon in each step. With first strike from Great Train Heist or Karlach's first combat, let a fresh first attacker deal damage, *then* ninjutsu it out in the first-strike step. The ninja did not have first strike as that step began, so it hits in the regular step (510.4): two hits, two Dragons.

**Best partners**
- **Baleful Strix + Saheeli** ({U}{R}, tap): hasty flying Strix copy, draw a card, connects, Dragon.
- **Lightning Greaves** gives shroud, also against you: Saheeli, Orthion and Battery cannot target the wearer. Move it before you need to target; between fights park it on GG or Terror.
- **Saheeli + Dragon token:** the copy is fresh and flying: 5 damage and a new Dragon.
- **Determined Iteration + Dragon token:** the same every turn for free. With Loyal Apprentice, resolve the Thopter first, then populate.
- **Dour Port-Mage** draws whenever others leave without dying: ninjutsu, dash, Ronin, even the exiled Pirate.
- **Satoru, the Infiltrator** draws for each ninjutsu entry; not for tokens, dash or Raphael's paid sneak.
- **Yuriko** counts each Ninja separately. Changeling Outcast is an unblockable Ninja, the best carrier for her and Ingenious Infiltrator. The average reveal is only 1.7: a card engine, not a burn plan. She is in the 99, so her ninjutsu works from hand.
- **Phoenix Chick:** attack with three creatures, pay {R}{R}, it returns from the graveyard attacking in the air, fresh. **Flamewake Phoenix** returns for {R} once you have a 4-power creature; a Dragon counts.
- **Nether Traitor:** returns for {B} when another creature hits your graveyard, sacrificed tokens included. Shadow + haste = Dragon if it returns before attacks.

**Terror of the Peaks:** each Dragon token entering is 5 damage anywhere. Copies multiply: Sakashima's Student by ninjutsu or Cursed Mirror as Terror gives 5 at once plus a 5/4 flyer.

**Extra combats**
- **Great Train Heist** ({2}{R}{R} for untap and extra combat): cast after the first combat's damage, still in combat. Two more mana for GG's haste first lets the new Dragon join.
- **Karlach** works the turn she lands, even though she cannot attack. The Dragon made in the first combat joins the second only with {1}{R} more (7 mana).
- **Combat Celebrant** needs haste (GG, Arena of Glory, Battery, Greaves). Exert as it attacks.
- **Saheeli + Celebrant:** copy Celebrant; the token exerts, untaps Saheeli and gives another combat; repeat for {U}{R}. Each {U}{R} is one combat, so 4 mana means three combats. With Goldspan Dragon and Curse of Opulence each combat makes a Treasure worth two red and a Gold for blue: endless. Saheeli must be able to use her tap ability. Orthion is sorcery speed: one copy only.

**Copying their fatty.** Cursed Mirror (3 mana, haste) and Sakashima's Student ({1}{U}, already unblocked) copy anything on the battlefield. **Blightsteel Colossus copied and unblocked is 11 poison: a win (704.5c).** The original can block a Mirror copy unless it is tapped; the Student arrives after blocks. Mirror can also be Worldspine Wurm (15 trample) or Galactus (exile a permanent).

**Do not**
- Copy legends with Saheeli or Orthion except for value on entering: the legend rule (704.5j) keeps one.
- Expect myriad to work: with one opponent Goldlust Triad and Elturel Survivors make no tokens (702.116a).
- Look for reanimation: only the Phoenixes and Traitor return.

**Final Fortune** adds a turn, then you lose at its end. Cast it after combat, when the next attack is lethal through every blocker **and** through a fog: Spore Frog (Yedora), Teferi's Protection (Atla). Without a counterspell for Atla's three open mana it is a coin flip you do not need when ahead. Never on their turn.

### 5 Bait vs must-resolve

**Bait** for Path, Swords or Beast Within: Ragavan, a second evasive one-drop, a surplus ninja.

**Must resolve:** Loyal Apprentice with GG, Daring Piracy, Terror of the Peaks, Saheeli, and the finishing Karlach/Raphael/Heist. If waiting one turn costs less than 5 damage, wait until Swan Song, Siren Stormtamer or free Fierce Guardianship can back them.

**Counterspells.** You own two, and **neither stops a creature spell**:
- Fierce Guardianship: Wrath of God, Blasphemous Act, Lurking Predators, Defense of the Heart, Life and Limb, an altar.
- Swan Song: the same, except artifacts. It leaves them a 2/2 flying blocker, so on a lethal turn in the air spend Guardianship first.
- Siren Stormtamer: one-target removal on GG or Terror, and abilities aimed at *you* (Blasting Station, Altar of Dementia); keep {U} up.
- Untimely Malfunction: redirect Path, Swords or Beast Within to *their* creature. Its other use wins games: two blockers cannot block on the lethal turn.
- On the lethal turn against open mana, one counter must be ready for Teferi's Protection. Heroic Intervention does not save them from damage; ignore it then.

Never counter ramp or draw. With both in hand and no race in the air, spend Swan Song first and keep the free one for the turn you tap out.

### 6 The commander

**When:** turn 3 in most games. Few of their cards kill a 3/4 (Path, Swords, Annie Joins Up; Beast Within, Khalni Ambush, Earth Rumble), and GG turns on Fierce Guardianship and Deadly Rollick. Delay only if (a) a card-drawing ninja can hit now but not next turn, (b) you can kill Atla instead, or (c) waiting gives GG + a connecting creature and they can sweep now.

**Tax:** 3, 5, 7 (903.8), counted by casts from the command zone.
- First recast at 5: do it if you have 6+ mana with a fresh attacker, or if a free Rollick or Guardianship matters now. Otherwise two cheap threats are better.
- Recast at 7: only if GG wins within two turns.
- If GG is *returned to hand* (Grazilaxx after a block, your Perplexing Test, Moonsnare), leave GG in hand: the next cast costs 3.

**Trigger:** "one or more" means one Dragon per damage event, not per creature. One fresh evasive creature is enough; spend spare mana elsewhere. GG's own damage counts only if GG is fresh and hasty: with 5 mana and an empty enemy board, cast GG, give haste, hit for 3, get a Dragon.

**Attack with GG** when no blocker or pair of blockers deals 4, or on the lethal turn. Otherwise GG is your best ground blocker.

### 7 Resource discipline

- **Cards:** ninjas are your draw. An early Hacker, Infiltrator or Grazilaxx hit is worth more than 2-3 extra damage. Gix draws per creature for 1 life each: pay freely above 15 life, only for two cards below 10.
- **Overextension vs Atla:** two true sweepers (Wrath, Blasphemous Act), plus Elesh Norn. After about 12 cards they hold a sweeper roughly 23% of the time. If the board kills in three turns or fewer, add nothing but dashers and token engines. If it is slower, add one threat per turn.
- **Overextension vs Yedora:** no sweeper. Commit everything except one removal spell and one counter.
- **Removal is kept for:**
  - Bolt, Abrade, Volcanic Spite: Atla (2/3), Lotus Cobra, Tireless Tracker, early mana elves.
  - Fatal Push: elves, or anything of value 4 or less after revolt. Ninjutsu, a dash return or a spent Treasure turns revolt on. **{U}+{B}: swap in Hacker, then Push kills Atla.**
  - Vendetta: all their creatures are nonblack. The life cost is toughness: Atla 3, Yedora 5.
  - Deadly Rollick: the one exile spell. Save it for what destruction cannot handle.
  - Bounce: cheated fatties, Eggs, earthbent lands.
  - Cyclonic Rift: hold for 7 mana if stable; use at 2 if it saves 5+ life or completes a kill.
- **Crux of Fate:** non-Dragon mode leaves your Dragons and Changeling Outcast, but also their Terror, Dromoka and Mirror Entity, and one Shields of Velis Vel saves their whole team. With Voidwalker in play it exiles their cards, so Yedora returns nothing.
- Cards from Ragavan, Face-Breaker, Nashi and Shinobi last one turn: attack before spending mana.

### 8 Combat maths

**Your real blockers** are GG, Dragons, Strix, Port-Mage (1/3) and Satoru (2/3). Outcast, Chick, Imp and a suspected Goat cannot block; shadow creatures block only shadow.

**Race rule.** Your clock = their life ÷ evasive damage, counting +5 for each expected Dragon. Theirs = your life ÷ their unblocked damage. If yours is equal or shorter and you attack next, attack with everything evasive and never chump.
*Example:* you 22, they 19 with no flyer, facing GG and two Dragons; they have Etali (7/7 trample). Attack 10 + Tin Street Dodger 1: 8 left, third Dragon. You drop to 15. Next attack is 15 in the air.

**Finisher table** (D = unblocked power):

| Card | Mana | Total this turn |
|---|---|---|
| Heist +1/+0 | 3 | D + attackers |
| Raphael sneak | 3 | 2 × (D − returned power + 2) |
| Celebrant, hasted | 3 + 2 | 2D + 4 |
| Heist, extra combat | 4 | 2D (6 mana with haste: +5) |
| Karlach | 5 | 2D |
| Final Fortune | 2 | D now, then D + 5 if a Dragon was made |

Check for lethal from the moment D is half their life.

**Trades.** Trade a used one-drop for any elf. Trade GG only for Yedora, or a 5-power creature when behind. A Dragon beats a 4/4 alone; do not send it into a 5-power reach blocker or a 4/4 plus helper unless a 6-drop dies with it. Strix blocks the biggest non-indestructible attacker.

**Chump** only when the hit leaves you at or below the *following* hit. At 22 facing 7: take, take, and chump at 8. Against trample a chump only subtracts its toughness.

**Holding back.** With lethal in two turns, keep just enough blockers to survive one attack. Against Yedora, assume two extra hasty attackers from earthbend, 6-8 damage in total once they have 6+ lands. Below 12 life hold GG or one Dragon. An earthbent Secret Tunnel cannot be blocked at all, and Rogue's Passage does it for four mana: count them as damage, not as attackers you can stop.

**Poison.** Blightsteel is 11 trample infect. Blockers with total toughness 2 leave you on 9 poison; no block is a loss.

### 9 Threat assessment

**Yedora: must answer, ranked**
1. **Life and Limb** or **Ambush Commander** with Yedora and a sacrifice outlet: the face-down Forest is again a creature, so it dies and returns forever. Blasting Station kills you; Altar of Dementia mills you. Counter Life and Limb; kill Ambush Commander at once.
2. **Yedora** when an outlet or Skullclamp is in play.
3. **Ashaya** (with Quirion or Scryb Ranger, repeated untaps and mana).
4. **Avatar Kyoshi, Earthbender:** 8/8 every turn. Hexproof on their turn: use Rollick on yours.
5. **Avenger of Zendikar, Rampaging Baloths, Scute Swarm at six lands:** token mode of Perplexing Test, or race.
6. **Spore Frog** on your lethal turn.

*Ignore:* Exploration, Medallion, small earthbends. **Concordant Crossroads helps you**: your creatures and Dragons gain haste too.
*They must answer:* Dauthi Voidwalker (their cards are exiled instead of dying, so Yedora never triggers), GG, any Dragon, Loyal Apprentice, Terror. Their only flying or reach blockers are Scryb Ranger, Multani and Ulvenwald Hydra.

**Atla: must answer, ranked**
1. **Atla herself**, before her first untap. Dead Atla makes every Egg a blank.
2. **Blightsteel, Avacyn, Elesh Norn, Dromoka**, whichever is in play: exile or bounce.
3. **Wrath, Blasphemous Act:** counter.
4. **Defense of the Heart:** active at *three* creatures on their upkeep. Counter it, or finish your turn with two; dashers, Ronin and the Pirate are gone by then, but GG + Apprentice + Thopter is already three.
5. **Aura Shards, Annie Joins Up:** counter. Shards turns every Egg into a Naturalize for your rocks, Strix, Piracy, Iteration; Annie shoots GG and doubles each Egg.
6. **Lurking Predators:** counter. If it resolves, play ninjutsu, channel and equipment moves, not spells.
7. **Urabrask the Hidden** (your creatures enter tapped; ninjas still work), Void Winnower (no even-cost spells, and your value-0 tokens cannot block).
8. **Terror of the Peaks, Gisela, Aurelia.** Bolt cannot kill them; Vendetta can, but on Terror it costs 7 life in all, and Rollick 3.

*Ignore:* ramp, Mirri's Guile, Eggs without Atla.
*They must answer:* GG, Dragons, a repeatable token engine, a connecting Mistblade.

### 10 Ahead, at parity, behind

**Ahead** (their clock is 3+ turns slower): stop adding cards a sweeper kills; hold counters and Rollick; attack only where a block costs nothing; use removal on blockers only if it saves a full turn.

**Parity:** a repeatable fresh attacker or a card-drawing ninja beats a bigger body; spend removal so the *first* Dragon happens.

**Behind:** 
- On board: Crux with a Dragon, Rift, Strix. Perplexing Test on nontoken creatures keeps your Dragons and returns GG at no tax.
- On life: two blockers at home, only flyers attack.
- Dead next turn: take any line that can win now: Final Fortune, a Mirror copy, or Bloodsoaked Insight ({B/R}{B/R} after they lose 5 life).

### 11 Playing against Yedora

They kill slowly and never run out. You are the attacker; aim for turn 6-7.
- **T1-3:** Bolt or Push the first mana elf if they have two lands or fewer and you still have a play. Lead with flyers and shadow.
- **Best T2 play: Dauthi Voidwalker.** Keep it attacking for 3. It exiles cards that would die, but an earthbent land still returns (exile counts too). Do not return it to a ninja, and sacrifice it only for a card that wins, such as Avenger.
- **T5, when Yedora lands:** without an outlet, race. With one, answer at once. Kill Yedora *before* using Crux: if all die together, Yedora's trigger looks back and returns the rest (603.10a).
- **Earthbent lands:** killing one just returns it tapped. Bounce instead: Mistblade, Moonsnare, Otawara or Perplexing Test costs them a land drop. Rift cannot target lands. If you must kill, Push always works (value 0).
- **Artifacts:** aim Vandalblast or Abrade at Skullclamp, Blasting Station, Altar of Dementia; overload at two or more.
- **Zuran Orb:** add 2 life per land before calling an attack lethal. At 12 life with 8 lands they are effectively at 28.
- **Spore Frog:** Bolt it in their end step, so the fog is spent on their turn, then swing.
- Elturel Survivors against 9 lands: 9 power with trample.

### 12 Playing against Atla

One Egg can decide the game from turn 4-5. Your window is turns 2-6.
- **T1-3:** develop, and keep one Atla answer from the start (section 7).
- **When Atla lands:** kill her at once, or in response to Lightning Greaves being equipped. That turn they are usually tapped out, so only a free Swat can save her; a turn later it is also Reflexes, Intervention and Boros Charm. Her recast costs 6, then 8.
- **Atla alive with an Egg:** *do not kill the Egg.* Attack only with flyers, shadow, Outcast, Gingerbrute (paid) or menace against a lone Egg. Tin Street Dodger is **not** safe: Eggs are defenders and may block it. If an Egg blocks, a Grazilaxx return saves you.
- **Remove Eggs by bounce:** Mistblade, Moonsnare or token-mode Perplexing Test. The token leaves without dying. Voidwalker does not help: tokens are not cards.
- **Atla with a sacrifice outlet** (Goblin Bombardment, High Market, Ashnod's Altar): they crack Eggs in response to anything. Kill her before the first Egg, or now rather than at two.
- **When a fatty arrives:** Rollick or bounce; bounced, it is stuck behind 7-12 mana unless Ilharg, Piper or Monster Manual is there. Otherwise race in the air.
- **Homeward Path** gives back creatures you stole with Shinobi or Voidwalker.
- Deflecting Swat is free while Atla is in play. Use removal that cannot be turned on GG: Bolt does only 3 to a 3/4, and Vendetta cannot target GG, who is black. Rollick can be turned, and so can Push once revolt is on (GG is value 3).

### 13 Twelve decisions a weak pilot gets wrong with this deck

1. **Turn 4, GG in play, four lands, hand: Phoenix Chick and Ingenious Infiltrator.** *Wrong:* hard-cast Infiltrator before combat for all four mana; it cannot attack. *Right:* Chick ({R}), attack, after no block {U}{B} to swap in Infiltrator, recast Chick. *Why:* same four mana gives 2 damage, a card and a Dragon.
2. **Atla and an untapped Egg; you have GG, Hacker and a Thopter.** *Wrong:* attack with all. *Right:* Thopter only. *Why:* an Egg that blocks Hacker dies and puts a free fatty into play.
3. **They cast Atla on turn 4; you have four lands, Bolt and Daring Piracy.** *Wrong:* Piracy, with Bolt aimed at the face. *Right:* Bolt Atla, then Piracy. *Why:* one untap means an Egg; 3 damage is not a tenth of their life.
4. **Atla and two Eggs in play, you hold Crux.** *Wrong:* Crux. *Right:* token-mode Perplexing Test, or kill Atla alone, then Crux. *Why:* Atla sees both Eggs die with her (603.10a): two free fatties.
5. **Unblocked Ronin, {U} open, Hacker in hand.** *Wrong:* let Ronin hit for 2. *Right:* return Ronin, Hacker hits for 2 and draws. *Why:* same damage, plus a card, and Ronin was leaving anyway.
6. **Defense of the Heart in play; you have GG and one Dragon, and hold Reckless Imp.** *Wrong:* dash Imp and connect, making a second Dragon. *Right:* attack with what you have and hold Imp, or remove Defense on your own turn. *Why:* the new Dragon is your third creature at their upkeep: two free fatties. At two, nothing happens (603.4).
7. **GG has died once; five lands, hand: Daring Piracy, Ragavan.** *Wrong:* GG for 5 with nothing connecting. *Right:* Piracy + dashed Ragavan, GG next turn. *Why:* 3 damage and a Treasure now; the Dragon comes next turn either way, and GG is not exposed at tax 7 for a turn.
8. **Atla player casts Cultivate on turn 3; you have Swan Song.** *Wrong:* counter it. *Right:* let it go. *Why:* your two counters are for Wrath, Defense and Predators.
9. **Yedora's player made a land a 5/5 with Rockalanche; Mistblade connects and you hold Vendetta.** *Wrong:* bounce an elf and Vendetta the land for 5 life. *Right:* bounce the land. *Why:* killed, it comes back tapped; bounced, the counters and a land drop are gone.
10. **You have three Dragons; they are at 28 with Avenger and eight Plants, no flyer or reach; you hold Perplexing Test.** *Wrong:* token mode by reflex. *Right:* attack for 15 in the air twice. *Why:* token mode erases your own Dragons (111.7), and bouncing Avenger only lets them make new Plants.
11. **They are at 14 with Spore Frog; you have 12 in the air and Final Fortune.** *Wrong:* attack, see 12 land, then cast Final Fortune with the Frog still there. *Right:* cast it only once the Frog is gone and the rest is lethal. *Why:* one free fog in the extra turn and you lose the game.
12. **Blightsteel hit you last turn (you blocked and sit on 9 poison), so it is tapped; they have one untapped Egg, you have Cursed Mirror.** *Wrong:* Mirror for mana and chump again. *Right:* Mirror as Blightsteel, attack: 11 trample infect into an 0/1 leaves exactly 10 poison. *Why:* that wins now. Two Eggs, or an untapped Blightsteel, would stop it: count toughness first.

### Rival's review: what changed

- Raphael's sneak was treated like ninjutsu; it is a cast spell and only works in the declare blockers step.
- Final Fortune now also asks about Teferi's Protection, not only Spore Frog.
- A counter is held for Teferi's Protection on the lethal turn; Swan Song's Bird can block a flyer.
- Lightning Greaves was missing: a repeatable free haste source, and its shroud blocks your own Saheeli.
- Added the list of cheapest fresh hits; the old one skipped Nether Traitor, Gingerbrute and Sokenzan.
- Aura Shards and Annie Joins Up were missing from the Atla threats.
- Defense of the Heart: Apprentice and her Thopter count towards three.
- Crux spares their Dragons and changelings too; with Voidwalker it also stops Yedora's returns.
- Removal on their Terror costs 3 more life; Push with revolt can be turned on GG.
- A Dragon beats a 4/4, it does not trade with it.
- Unblockable earthbent lands (Secret Tunnel, Rogue's Passage) added to the life you must keep.
- Exotic Orchard makes colours once they show an any-colour land.

## Part 3. The games against the expert, one by one

### Before: the computer of commit f75b933 with its Smart AI plan

#### B-AG-131: Atla v Goro-Goro, seed 131: expert wins, turn 13 (life 31–-6)
Turn-3 Greaves + Skullclamp, turn-4 Atla with shroud; the first Egg gave Avacyn (8 hasty in the air), the second Apex Altisaur, which fought away the whole board.
- T10: Volcanic Spite on an INDESTRUCTIBLE Atla (Avacyn in play), and rummaged a land away → 3 damage cannot kill her; keep it. A card and two mana for nothing. [removal]
- T8: Moonsnare Specialist was "held for ninjutsu" all game (turns 4-12) with Dodger unblocked four times, but mana for it was never kept: T8 it spent 3 of 4 lands on Phoenix (right), T10 two on Spite instead of Specialist. T10 right play: Dodger attack, swap in Specialist, a fresh ninja connects = second Dragon + bounce. [sequencing]
Played well: turns 6-8 (commander, then a fresh hasty flyer = Dragon on turn 4 of its own).

#### B-AG-132: Atla v Goro-Goro, seed 132: expert wins, turn 12 (life 20–-15)
A mulligan to six; Egg + kicked Primal Growth gave Etali (free Rhythm and Nashi), Rift bounced it and it came back with haste; then Terror + Galactus.
- T7, T9: held Raphael all game. With the commander out, 3 lands ({R}, Bluffs) and unblocked attackers, sneak him in for {1}{R}{R} after no block: double strike, he is fresh, so TWO Dragons on T7. The log never mentions sneak in any of the five games, and it spent the mana before combat. Cost the game. [combo]
- T7: Changeling Outcast (unblockable) + {1} on Dodger's evasion while I had one creature that never wanted to block → Outcast + commander's {1}{R} haste = a Dragon the turn it lands. [sequencing]
- T11: Great Train Heist cast in main phase 2 (untap mode, all four mana) → in combat after damage: a second combat for 5 more, and creatures untapped. A card wasted. [sequencing]

#### B-AG-133: Atla v Goro-Goro, seed 133: computer wins, turn 16 (life -21–38)
I mulliganed to six and found no white source until turn 13; the commander made a Dragon on T10, T12 and T14 and I was dead before a second Egg.
- T14: I am at 20, it holds Reckless Imp and Raphael with 5 lands, two Dragons and the commander → dash Imp, attack, sneak Raphael for Imp: double strike on 13+ evasive power is lethal that turn. It cast Goldspan (17, left me at 3 with an Atla activation to come). [combo]
- T14 main 2: dashed Reckless Imp after combat with the Treasure's two mana; it only went back to hand → keep the Treasure (two red with Goldspan) or cast Phoenix Chick. [resources]
- T8: discarded Determined Iteration (a free Dragon copy every turn with a Dragon out) to Hacker while short of nothing better → discard Cursed Mirror or Celebrant with three lands in play. [resources]
Played well: dashed Imp as the fresh attacker each turn, everything flying, never exposed itself to a sweep it knew of.

#### B-AG-134: Atla v Goro-Goro, seed 134: expert wins, turn 16 (life 30–-2)
Ilharg brought Elesh Norn, then Vaultborn; an Egg block gave It That Betrays; the computer finished itself off.
- T16: at 11 life cast Vendetta on It That Betrays, 13 toughness under Elesh Norn → lose life equal to toughness = suicide. Never pay more life than you have; Ilharg (8) or Atla (5) were legal and survivable. [removal]
- T10: swapped Goldspan Dragon (unblocked, 4 damage, 5 mana) out for Sakashima's Student and copied its OWN legendary commander: legend rule, Student dies, zero damage, Dragon in hand. Copy Ilharg/Celebrant or let 4 connect for a fresh-creature Dragon token. Whole turn and a card lost. [combo]
- T14: commander attacked into an untapped Egg with Atla alive; I blocked and got It That Betrays → send only the flyer. [attack]
- T12: held Vendetta with Atla in play (3 life, one mana) and chose the 5-mana recast alone; T14 Goldspan instead again → kill Atla the first turn it can. [removal]

#### B-AG-135: Atla v Goro-Goro, seed 135: expert wins, turn 18 (life 38–-10)
It found no blue until turn 13. Monster Manual dropped Gisela on T11, who won almost alone.
- T0: kept a hand whose first play was on T7 (Terror, Port-Mage, Hacker, no blue source) → free mulligan. [mulligan]
- T7: Volcanic Spite on Atla at once was right, but it rummaged away Vendetta, a one-mana kill for any nonblack creature; it had uncastable blue cards to give up. Gisela (toughness 5) then lived all game. [resources]
- T14, T16: blocked Gisela (first strike, damage doubled) with a Dragon Spirit, then with Terror of the Peaks; both died without dealing damage, at 28 life with only 12 and 10 incoming → take it and race in the air. Its two best cards. [block]
- T15: tapped out for Terror and attacked with the commander alone into untapped Atla: Gisela halves what I take and doubles what I deal, so Atla ate it. The commander stays home. [attack]

#### B-AY-111: Atla v Yedora, seed 111: expert wins, turn 15 (life 40–8, poison 11)
Decided by turn 4: the computer threw away its first two lands; T9 Egg gave Elesh Norn, T13 Monster Manual gave Blightsteel.
- T0: kept a seven whose only lands were Lotus Field and Jungle Basin (no Forest, no green source it can keep) → ship it, the mulligan is free. Lost the game here. [mulligan]
- T2: Lotus Field as first land; it must sacrifice two lands and had only itself → never before 5 lands; play nothing instead. A whole land drop gone. [land]
- T4: Jungle Basin with no untapped Forest: sacrificed at once → hold it one turn for the Forest. Two turns behind with 0 lands on T4. [land]
- T10: Tireless Tracker (3/2) into my Elesh Norn, died on arrival, no land left to drop → cast Earthbender Ascension, or play the land after Tracker for at least one Clue. A card for nothing. [sequencing]
- T14: at 20 facing Blightsteel 13/13, tapped out for Bumi, no chump plan → Arbor Elf dies too; the board was lost already. Minor. [block]
#### B-AY-112: Atla v Yedora, seed 112: expert wins, turn 14 (life 38 to -13)
Decided by Ilharg with Greaves on T12: Kozilek attacking (20 damage), again on T14 with Annie. I also wasted my T10 by mistake; the computer was too slow to use it.
- T1: Lotus Field as the first land again, sacrificed for nothing (second game running) → hold it until five lands. Without it: 4 lands on T7, Yedora on T9 or T11, not T13. [land]
- T5: Bumi's Feast Lecture on War Room, a third of its mana, with an empty board → keep for a real earthbend; the 2/2 dealt 2 damage all game. [sequencing]
- T11: played Jungle Basin, returning its only Forest, then spent the mana on nothing: three lands and three cards uncastable → fine only with a spell to follow. [land]
- T11: sacrificed the Food to Claws for 1 life (Food gives 3, and it is a free block-time sacrifice) → keep it. [resources]
- T11: War Room 2/2 attacked into an untapped Beast 4/2 and Mirror Entity with six mana open → stay home; my clamp drew two (one was Ilharg, which won). [attack]
- Good: Beast Within on Atla in the gap before her first Egg, and the mulligan. [removal]
#### B-AY-113: Atla v Yedora, seed 113: expert wins, turn 9 (life 37 to -8)
Decided by speed: T7 first Egg gave Raph & Mikey (haste), who flipped Terror; T9 Manual put in Blightsteel, 11 from Terror. No Yedora hand wins this one, but the computer's creature count was zero all game.
- T0: kept a hand with no play before turn 4: Skullclamp and Altar of Dementia, no creature to use either on, and five-drops → free mulligan. [mulligan]
- T8: three lands, no land drop, 27 life, facing 7/7 trample and a 5/4 flyer: cast Ashnod's Altar (11) over Tireless Tracker (10.3). An altar with no creature makes no mana → Tracker, or Caustic Caterpillar with Skullclamp on it: a blocker and cards. It passed with an empty board and died next turn. [sequencing]
- T4: same with Altar of Dementia: outlets first, fodder never. Playing the second altar "mana first" counts it as ramp, which it is not without creatures. [sequencing]
- T8: Caterpillar (one mana) could also have answered my Goblin Bombardment later; never considered seriously (1.5). [response]
#### B-AY-114: Atla v Yedora, seed 114: expert wins, turn 18 (life 22 to -13)
I was stuck without white until T12; the computer had eleven turns to punish it and dealt 13. Decided T14 (Swords, Aura Shards, Egg), then Ibex into an empty defence: 27 on T16, lethal T18.
- T1: Lotus Field on turn 1 for the third game in four → hold it. Yedora arrived T13 instead of T11. [land]
- T3: Concordant Crossroads early with no creature: it gave Atla, Urabrask and Ibex nothing to wait for → keep it for a turn it wins. [sequencing]
- T13: attacked with Yedora and every 1/1, leaving no untapped blocker against my open board (5 mana, Atla ready to make an Egg) → keep the insects back. [attack]
- T17: at 14 life, facing 27 trample from Ibex, attacked with both insects for 2 and tapped them → hold everything as chump blockers; it died with no blockers. [attack]
- T11-T17: Caustic Caterpillar in hand for four turns with mana to spare, scored 1.5; it kills Goblin Bombardment, Aura Shards or Rhythm → cast it, answer the engine piece. [removal]
#### B-AY-115: Atla v Yedora, seed 115: expert wins, turn 13 (life 31 to -2)
Its best start (Sol Ring, Yedora T8). Decided by Skullclamp on two Eggs (Zacama, Ibex) and Boros Charm for 22 on T11; Gisela with Greaves ended it.
- T12: at 8 life, Khalni Ambush on Ibex (it wore Skullclamp, I drew two), then Regrowth for Beast Within, then Beast Within on a vanilla 3/3 Beast token: I got the same token back → aim at Skullclamp or Greaves, or keep it for the next bomb. Two cards and most of its mana for nothing. [removal]
- T12: then attacked with Yedora carrying 4 damage into that fresh, untapped 3/3: I blocked and she died → stay home; at 8 life she was a blocker. Left only Proteus. [attack]
- T10: attacked with Yedora (5 damage), so she was tapped for my 23-damage attack → keep her back against Atla with an engine running. [attack]
- T12: turned removal on creatures while holding Heroic Intervention and Life's Legacy; Life's Legacy on Yedora in reply was never considered. Minor. [resources]
- Good: Proteus face down then free flip, Archway on T6, Yedora at once.


#### B-GA-121: Goro-Goro v Atla, seed 121: expert wins, turn 12 (life 40–-3)
Atla was Abraded the turn after she landed, dashed Ragavan and Saheeli made a Dragon a turn, and the computer did nothing at all on T9. Mostly a heavy hand (Blightsteel, Vaultborn Tyrant, Terror, Lurking Predators) with 4 lands.
- T11: at 15 life, facing two flying Dragons + Saheeli (19 power), recast Atla for 6 (tapping out, 2 life to Ancient Tomb) → nothing it had was sure to save it, but Atla (summoning sick, no Egg) could not matter; Terror of the Peaks was castable and at least a flying 5/4 blocker. It scored Atla 21 v Terror 13 with no look at the incoming lethal. [commander]
- T11: Aura Shards took Sol Ring with the game ending next turn; the untapped Treasure was my only extra mana. Trivial. [removal]
- T5: Atla cast tapped out with Legolas's Quick Reflexes in hand; correct on the clock, unlucky.
Otherwise no real choices: played acceptably.

#### B-GA-122: Goro-Goro v Atla, seed 122: expert wins, turn 9 (life 40–-13)
Decided by one-drop → ninjutsu → commander → Raphael sneaked in on T7 (16 damage, two Dragons) against an empty board. The computer's first creature came on T8, at 17 life.
- T0: kept a seven whose first plays were a T6 Signet and a T8 Atla, on the draw with a free mulligan → ship a hand with nothing before the third land against the deck that kills by turn 6-8; it took 23 damage without one blocker. [mulligan]
- T6: paid 2 life to untap Stomping Ground, then cast only Arcane Signet, which the other two lands already paid for → let it enter tapped. Cost 2 life for nothing (cause: it cannot tap Mana Confluence, see B-GA-125). [land|resources]
- T8: at 17 life facing 22 double-striking power (two Dragons, Raphael in play), tapped out for a bare Atla with no Egg possible → no visible out in what its log lists (Aura Shards, Primal Growth, Greaves), but it never compared the board with its life. [commander]
- T9: with 36 incoming at 17 life, chump-blocked the commander with Atla; the block saves nothing. Harmless. [block]

#### B-GA-123: Goro-Goro v Atla, seed 123: expert wins, turn 12 (life 24–-3)
I was stuck on two lands but Yuriko + sneaked Raphael drew seven cards; Atla died to Abrade the turn after she landed. The computer still had a real way back on T11 and missed it.
- T11: at 14 life facing two Dragons, commander and small creatures (20+ power next turn), Ilharg's attack put in Ulamog, although Elesh Norn was in hand → Elesh Norn: it kills the Goat, makes Dragons 3/3 and stops every new small attacker. Lost the game a turn later. [resources]
- T11: Piper then put Worldspine Wurm in (the most power, one ground body against flyers) → Elesh Norn again, the second chance to survive. [resources]
- T9: five lands, Piper unsick, hand full of Ulamog, Kozilek, Worldspine: tapped all five for Ilharg and never used Piper ({G}); the option was not in its list → keep {G} for a fatty at my declare attackers. The log scores Piper at 0.5, below a Greaves equip at 5. [resources|sequencing]
- T3: paid 2 life for an untapped Temple Garden, then passed with nothing to cast. [land]
- T0: kept a hand with Ulamog, Kozilek and Worldspine and one early play. [mulligan]

#### B-GA-124: Goro-Goro v Atla, seed 124: expert wins, turn 14 (life 38–-12)
Dashed Reckless Imp made a Dragon three turns running; one Bolt on Atla ended the computer's game although it had Atla, an Egg and Ashnod's Altar all on the table.
- T9-T10: made an Egg with a free outlet in play and passed; when Bolt was aimed at Atla it again did nothing ("nothing worth doing") → sacrifice the Egg at once, at the latest in response: a free fatty plus {C}{C}. Its log never lists the Altar as an option. Lost the game. [combo|response]
- T9 (also T3-T13): Mirri's Guile always "in the order offered": saw Zacama, Deflecting Swat, Zetalpa with Atla in play and drew Zacama (nine mana, four lands) → put Swat on top: free while Atla is out, it turns the Bolt. [resources]
- T11: five untapped lands, 20 life facing 14 power, passed the whole turn; Egg + Altar + lands were seven mana, enough to recast Atla for 6 → do so, or cash the Egg while she lives a turn earlier. [resources|commander]
- T13: at 7 life facing 15 in the air, Guile showed Terror of the Peaks (castable from its five lands); it drew Rhythm of the Wild and then used Homeward Path for nothing. [resources]

#### B-GA-125: Goro-Goro v Atla, seed 125: expert wins, turn 10 (life 40–0)
Ragavan's Treasure gave me the commander on my second turn; Daring Piracy and Urabrask's Forge then made a fresh attacker every turn. Free Deadly Rollick exiled Atla.
- T3: Mana Confluence + Forest untapped, Arcane Signet in hand, "can't pay", passed → Signet T3, Atla T5 instead of T7. It never tapped Confluence in the whole game: in `rules/ai/player.ts` `manaSources` drops every mana ability whose cost is more than {T} (or sacrificing itself), so lands that cost life are not mana for it. A lost turn against a turn-10 kill. [resources]
- T9: at 20 life facing 16+ power, five lands + Signet = six mana with Confluence, exactly Atla's recast; it cast Primal Growth for a land instead and left Confluence, Signet and a Plains unused. [resources|commander]
- T9: Rhythm of the Wild also called unpayable after Growth, for the same reason. [resources]
- T7: Atla tapped out into my free Rollick: right at the clock it faced.

#### B-GY-151: Goro-Goro v Yedora, seed 151: computer wins, turn 17 (life 7–39, conceded)
Decided by my mana: stuck on three U/R lands from turn 5 while the computer curved Provisioner, Toph, Yedora, Baloths and attacked every turn.
- T4: passed with Provisioner and Witness in hand ("can't pay") → Forest, untap it with Arbor Elf: three mana, Provisioner a turn earlier. The elf's untap is never counted as mana. [resources]
- T8–T16: Provisioner made Food four times ("option 0") → Treasure each time: Yedora on T10 instead of T12, Baloths a turn sooner. [resources]
- T16: Beast Within on Dour Port-Mage (1/3), giving a 3/3 that blocked just the same → hold it for Goro-Goro; it was the only real answer. [removal]
- T10–T14: Toph's counters always went on the already tapped Forest → on an untapped land that joins the next attack; 5 damage late. [sequencing]
- Attacks were good: it sent everything as soon as I had one blocker.

#### B-GY-152: Goro-Goro v Yedora, seed 152: expert wins, turn 14 (life 40–-14)
Goro-Goro on turn 3, Sokenzan's two hasty Spirits on turn 4 for the first Dragon, 6, 11, then 15 damage; the computer never had green mana and never blocked.
- Opening: kept Strip Mine, Guildless Commons and Bala Ged as its only lands, no green until T7 → free mulligan. It cost the game: Yedora on T13 at 6 life. [mulligan]
- T8, T10, T12: chose the right block (face-down Bloom-Kin on a Spirit), then named the wrong attacker, a menace creature, so no block happened. Cost about 5 damage and a creature. [block]
- T7: turned Proteus Machine up at once with no outlet and no Yedora → leave it face down behind ward {2}; I exiled it free with Deadly Rollick. [combo]
- T9–T13: never used Strip Mine, though I have few black sources and needed five mana for haste. Minor. [resources]
- T13: Yedora at 6 life facing two Dragons is just a ground body; it was lost by then.

#### B-GY-153: Goro-Goro v Yedora, seed 153: expert wins, turn 14 (life 40–-12)
Ronin and Hacker picked up 6 early points, Goro-Goro on turn 4 made a Dragon each turn; Cursed Mirror and Saheeli copied Dragons for 12, then 15. The computer had four lands at the end.
- T1: played Lotus Field as its first land and sacrificed it to itself: a turn and a land gone → Strip Mine first, Field from five lands up. Decided the race. [land]
- T13: at 3 life facing three Dragons, cast Toph (9.5) with Spore Frog (1.5) in hand → Frog, sacrifice it in my combat: one more turn at least, and with Yedora out it returns as a land. [response]
- T5: Arid Archway returned Strip Mine, its only other land, so with T1 it had one land on T5 → forced once Field was gone; the true cost of T1. [sequencing]
- T10: Yedora blocked and killed Hacker: right.
- T11: Scute Swarm at 18 life against flyers it could not stop; Heroic Intervention stayed in hand all game. Racing was no use either. [commander]

#### B-GY-154: Goro-Goro v Yedora, seed 154: expert wins, turn 16 (life 20–-2)
Urabrask's Forge gave a new trampler each turn: first Dragon on T12, a Mirror copy for 13 on T14, exact lethal on T16 through ten untapped blockers. The closest game; Scute Swarm with Ashaya was one turn from winning.
- T11: Yedora attacked, leaving one Scute at home → stay home: tapped, she let the trample through for the first Dragon. Cost 15+ damage later. [attack]
- T15: Badgermole's earthbend on Yedora (score 23): 5/5 commander became 0/0 with two counters → Secret Tunnel (unblockable) or an untapped Forest. [sequencing]
- T7: Earth Rumble with Scryb Ranger fighting Nether Traitor, a 1/1 that comes back for {B} → keep both; the fight needed the 2/2 land or a later Yedora against Goro-Goro. [removal]
- T9: Yedora with Charger in hand; Badgermole and Charger waited until T15 → good order, but no outlet was ever looked for. [combo]
- T15: only Ashaya attacked; right, given my flyers. The two landfall turns were played well.

#### B-GY-155: Goro-Goro v Yedora, seed 155: expert wins, turn 11 (life 40–-11)
Goro-Goro turn 3, Signet and Daring Piracy turn 4 for the first Dragon, Yuriko, then Mirror as a third Dragon and Raphael's sneak: 37 in one turn. The computer had three lands and four spells all game.
- T2: Jungle Basin as its first land: no Forest to return, so it was sacrificed; same fault as Lotus Field in 153 → any other land, or no land at all, since Basin next turn is still a land. Cost a turn and a card. [land]
- T8: Arid Archway returned an untapped Forest with only Cobra's mana floating → tap both Forests first; one mana and a land drop lost. [resources]
- T10: Yedora into two Dragons and a Pirate at 26 life with nothing that blocks flyers profitably; any card was late by then. [commander]
- T11: Ranger and Cobra double-blocked Yuriko, a 1-power attacker, with 21 incoming at 26 life and me with three open mana → Ranger blocks a Dragon (−5, −10 with double strike). It cost nothing: my line was exactly lethal against that too. [block]
- T9: Scryb Ranger (protection from blue) blocked and killed Baleful Strix for free: a very good block.

#### B-YA-101: Yedora v Atla, seed 101: expert wins, turn 18 (life 40–-3, 25 commander damage)
Yedora on T6 attacked almost unopposed; Atla was killed twice before she could make an Egg.
- T7: Volcanic Spite on a tapped-for-value Arbor Elf with Yedora already in play → shoot it on T5 (before her) or keep the spell; the elf came back as a land. [removal]
- T9, T13: last mana on Skullclamp onto Atla herself (toughness 2) → the clamp belongs on an Egg; on her it only makes her easier to kill. [resources]
- T11: Cultivate with 6 mana available; Atla (cost 6) was payable, but Mana Confluence is not counted. An Atla ready on T13 with Bombardment and clamp out was the game. [commander]
- T15: Raph & Mikey (haste, 7/7) cast, then "no attack", facing 7/7 Hydra. Dromoka (flying, lifelink) blocks and races better there. [sequencing]
- T13-T17: Greater Gargadon in hand, never suspended for {R}; "can't pay" is all it sees. [resources]

#### B-YA-102: Yedora v Atla, seed 102: expert wins, turn 11 (life 40–-2)
Seven cards in hand, first spell on T8; small creatures and an 8/8 Bloom-Kin ran it over.
- T0: kept a hand whose only early cards were Greaves, Gambit and Quick Reflexes, no ramp → ship it, the first mulligan is free. [mulligan]
- T9: summoning-sick Atla blocks Lotus Cobra at 27 life → take 2; she is the engine and has an Egg next turn. The trade also gave Yedora a land. [block]
- T10: at 15 life facing 18 power on the table: Greaves, Quick Reflexes and an Egg → Dragonlord Dromoka was castable (scored 9 against 11): a 5/7 body. [sequencing]
- T10: Quick Reflexes fired in its own main phase on an untapped Atla with nothing to dodge, then Greaves on her too → hold it for removal, or use it after the first Egg to untap her for a second. [response]

#### B-YA-103: Yedora v Atla, seed 103: computer wins, turn 11 (life 29–45, conceded)
Atla T5, Dromoka T7, Elesh Norn T9 (killed all three of my creatures), then Defense of the Heart and Path on Yedora. My hand was slow. The computer played this well: land each turn, whole mana spent, attacked at once behind Norn.
- T3: paid 2 life for Temple Garden with nothing castable → let it enter tapped. [land]
- T9: Atla attacked with the team → harmless here because nothing could block, but she had no reason to risk it. [attack]
- T11: Defense of the Heart cast when I had one creature and Norn kills the rest → it will rarely trigger; Egg + High Market (3 mana) or holding Teferi's Protection does more. [sequencing]

#### B-YA-104: Yedora v Atla, seed 104: computer wins, turn 16 (life 24–11, conceded)
I got it to 1 life on T13. Its double block was exact (Kozilek on Multani, Egg on Yedora); the Egg, doubled by Annie, gave Void Winnower and Dromoka.
- T14: missed lethal. All my creatures were tapped, Gisela doubles damage: Kozilek 24 + Winnower 22 + Dromoka 10 = 56 against 38. It attacked with Dromoka and Atla; the giants were "kept home against the swing back". With no untapped blocker, count lethal first. [attack]
- T8: Annie's 5 damage at a 6/6 Yedora, her only target → cast Annie before the counter lands, or wait a turn and make an Egg now. [removal]
- T8, T10: tapped out for Annie, then Monster Manual, so no Egg until T12 → {2} for the Egg is the first mana reserved; an Egg blocks and pays double under Annie. [resources]
- T10: Atla attacks for 2 and is tapped on my turn: no block, no Egg. [attack]

#### B-YA-105: Yedora v Atla, seed 105: expert wins, turn 15 (life 34–-10)
Sol Ring, Cobra, Yedora on T5; it did nothing until Atla on T8.
- T0: kept Deflecting Swat, Quick Reflexes, Galactus, Avacyn and lands → no play before Atla, two uncastable giants: ship. [mulligan]
- T12: at 8 life, all six mana on Lurking Predators with Atla untapped and High Market just played → Egg ({2}), sacrifice it to Market: a giant that blocks. Aurelia's attack also untaps Atla for a second Egg. It died with one blocker too few. [combo]
- T10: Quick Reflexes in its own main phase on an untapped Atla, with nothing on the stack → make the Egg first, then use it to untap her, or save it. [response]
- T9: a summoning-sick Atla blocks Lotus Cobra at 29 life, as in game 102. [block]
- T11: Egg blocked Yedora and died with Atla out: correct, and it got Aurelia. [block]

#### B-YG-141: Yedora v Goro-Goro, seed 141: expert wins, turn 12 (life 34–0)
Blasting Station + Life and Limb + Yedora, uncontested, on my sixth turn.
- T12: held Swan Song and an untapped Treasure (its blue mana), let Life and Limb resolve and never even weighed a response → counter it (the first "must answer" of the pairing); it only lost to this. Cost the game. [response]
- T11: Strix + dashed Imp tapped all four lands before combat with Mistblade, Hacker and Moonsnare in hand "held for ninjutsu"; at blocks all three "can't pay" → dash Imp, keep {U}+: swap Imp for Mistblade after no block: bounce Yedora, still a Dragon. [sequencing/hold]
- T9: spent the Treasure on Determined Iteration with no token in play instead of Strix (blocker + card, it had just missed a land drop). [sequencing]
- T0: kept a seven with nothing to cast before turn 4 of its own (Karlach, Iteration, Swan Song, no blue land) → free mulligan; I got three turns undisturbed. [mulligan]
- T11: made no use of Yedora being the only blocker: GG stayed home though a lone 5/5 blocker faces three attackers. [attack]

#### B-YG-142: Yedora v Goro-Goro, seed 142: expert wins, turn 13 (life 141–-337)
Yedora stuck for one turn cycle: Cobra, Nykthos, Life and Limb, Evolutionary Leap and Zuran Orb gave endless mana and life, then Finale.
- T10: GG in play, a free hasty menace Pirate (exiled that evening anyway) stayed home, "a block would kill it"; my blockers were a 1/1 and a 2/2 → attack: either no block and a Dragon, or two blockers used on a token. Same on T12. [attack]
- T10: spent the last mana on Moon-Circuit Hacker cast by hand in main 2 → attack with the Pirate, {U}: ninjutsu Hacker for it: card and Dragon. [sequencing]
- T8→T12: after Vendetta no removal or bounce was kept or found for the second Yedora, and it tapped out into the open Life-and-Limb deck; Yuriko stayed uncastable by one mana because Flamewake was cast at full price first. [resources]
- T12: attacked with the Phoenix only, although Yedora was the sole good blocker and Hacker/Pirate were expendable. [attack]
- Good: Fatal Push on the turn-2 Cobra, Vendetta on Yedora at once, and Sakashima's Student by ninjutsu copying Yedora (5 damage and a Dragon).

#### B-YG-143: Yedora v Goro-Goro, seed 143: expert wins, turn 16 (life 18–-2)
Hydra held the ground, then Ashaya + Quirion Ranger + Lotus Cobra gave endless mana; an unblockable land team did 35. The computer made no Dragon all game with GG in play from T7.
- T13 (again T15): Saheeli copied Dauthi Voidwalker with haste in main 2, after both Karlach combats, then sacrificed it → copy before combat: 3 more shadow damage in each combat and a Dragon in each: +6 damage and two 5/5 flyers a turn. Same mana. Cost the game. [sequencing]
- T13: Great Train Heist in main 2 for "Treasure when you connect" with no combat left → never; keep it for an attack, or cast it before combat. [sequencing]
- T9: held Vendetta and Volcanic Spite against a fresh Yedora; Spite on Lotus Cobra (a free Forest for me) and Vendetta thrown away to the loot → Vendetta on Yedora first. [removal]
- T5: Cyclonic Rift on a 2-mana Cobra on its own turn; Volcanic Spite in hand kills it → Spite, keep Rift. [removal]
- T9: Voidwalker after the Cobra's death instead of before (it would have been exiled). [sequencing]

#### B-YG-144: Yedora v Goro-Goro, seed 144: expert wins, turn 19 (life 38–-3)
Two Wastelands (the second by Eternal Witness) on a one-land hand; Bumi and Badgermole finished. (My own slip: Guildless Commons on turn 1 returned itself.)
- T0: after the free mulligan kept a seven with a single land (Underground Sea; the rest Raphael, Guardianship, Mistblade, Abrade, Curse, Vandalblast) → a one-lander is a ship even at six cards. It had one land until T6 and discarded three times. Cost the game. [mulligan]
- T8: discarded Fierce Guardianship with three red cards it could not cast in hand → keep the free counter, throw away the dearest off-colour card. [resources]
- T18: at 9 life facing 17+ power, cast Signet and Ragavan, both of no use as defence → nothing really saves it here; minor. [resources]
- Good: blocked Eternal Witness with Satoru (T15); attacked with menace Satoru into one blocker (T16).

#### B-YG-145: Yedora v Goro-Goro, seed 145: computer wins, turn 14 (life -6–31)
Played well: Phoenix Chick, GG on its third land, then a dashed Reckless Imp every turn = a Dragon every turn (T8, T10, T12), Vendetta on Badgermole, Goldspan as four hasty power for exactly the 20 it needed. I went to six cards, had no flyer and no removal.
- T8: also sent Reinforced Ronin into an untapped Temur Charger: a trade it did not need, with Imp and Chick already connecting → keep Ronin for later. [attack]
- T10: Vendetta (4 life) on Badgermole with no other kill spell in hand and Yedora due next turn → attack in the air anyway, keep it for Yedora. Small. [removal]
- T12: two mana unused after Imp, with Cyclonic Rift in hand. Small. [resources]

### After: the computer of this branch with its new plan

#### N-AG-131: Atla v Goro-Goro, seed 131: expert wins, turn 13 (life 34–-12)
Decided by two Egg + Skullclamp breaks (Avacyn, then Apex Altisaur, which killed Goldspan and the commander); the computer made no Dragon.
- T8: cast Volcanic Spite when my only creature, Atla, had shroud (Greaves), then had to aim it at its own Tin Street Dodger → never cast removal whose only legal targets are your own. It was valued as "removal on their best permanent"; at T6 it had held the card correctly. Cost: two cards and two mana. [removal]
- T8: commander out, four lands, Flamewake Phoenix in hand (scored 4.3, "develop") → cast it and attack: hasty and flying against no flyers, it connects and makes a Dragon before Atla ever works. The winning window. [combo]
- Fine: commander on curve; T10 Goldspan kept home against an untapped 8/8 flyer.

#### N-AG-132: Atla v Goro-Goro, seed 132: expert wins, turn 14 (life 17–-23)
Decided by a kicked Primal Growth on an Egg (Etali, free Rhythm), then Terror's damage undoing the T11 swing.
- T0: kept two lands with Karlach, Raphael and Gix → take the free mulligan; it sat on three lands T5-T9. [mulligan]
- T7: attacked with the commander alone and spent none of three mana (Outcast: "its mana does more in an ability", which was never used) → attack with Dodger too: if Atla blocks the commander or nothing, Raphael sneaks in for Dodger and makes two Dragons, two turns early; else cast Outcast. [sequencing]
- T8: Great Train Heist in my end step for its Treasure mode, with no attack possible → keep it; the card was thrown away. [resources]
- T9: Rift on Atla (recast from hand without tax) with Etali untapping next turn → bounce Etali, a seven-drop. Cost: 7 damage a turn and the T12 blocks. [removal]
- Well played: T11 sneak, 12 damage and two Dragons.

#### N-AG-133: Atla v Goro-Goro, seed 133: expert wins, turn 13 (life 27–0)
Decided by an Egg broken in its end step (Ulamog) and by what it then sacrificed.
- T10: commander and Determined Iteration out, three lands, no flyer on my side. It scored a dashed Reckless Imp 10 and Cursed Mirror 7, yet cast Mirror ("mana first") as a copy of Atla, which did not even attack → dash the Imp: 2 in the air, a Dragon now, and Iteration copies it every turn. [combo]
- T11: to annihilator 4 it gave up all three lands and Iteration, keeping Scapegoat, Mirror and a commander who only returns to the command zone → give Scapegoat, Mirror, Iteration and one land. It never cast another spell, with five cards in hand. [resources]
- T0: kept two lands with Goldspan, Raphael, Mirror and Celebrant; missed land drops at T8 and T10. [mulligan]
- T12: attacked with the commander for 3 while far behind, and lay tapped on my lethal turn. [attack]

#### N-AG-134: Atla v Goro-Goro, seed 134: computer wins, turn 14 (life -2–40)
Decided by Voidwalker given haste (T8), two counterspells and three Dragons; I had up to four Eggs and never an outlet. It played well.
- Good: T9 free Fierce Guardianship kept Voidwalker alive. T11 Swan Song on my one-mana Blasphemous Act, which would have cleared its board and given me five creatures: the winning decision. T13 blocked Mutavault with its own Egg for a free creature. T14 found exact lethal, 22 through the best blocks.
- T4: Baleful Strix castable, passed with both lands up ("its mana does more in an ability"; there was none) → cast it: a card and a flying body. Same false reason as 132 T7. [sequencing]
- T10: Sakashima's Student copied Atla with its own 5/5 Dragon Spirit on the table → copy the Dragon: 3 more damage at once and a flyer that attacks every turn; its Atla only ever gave a Shinobi. [combo]

#### N-AG-135: Atla v Goro-Goro, seed 135: expert wins, turn 11 (life 35–-12)
Decided by two Egg + Skullclamp breaks: Ulamog (T7), Elesh Norn (T9). The commander never left the command zone.
- T6: cast Curse of Opulence (scored 2.2) with the commander castable (15.2) and Atla just landed → commander first, on curve; Outcast and Ronin then make Dragons from T8. [commander]
- T9: to annihilator 4 it gave up Gold and three of its four lands and kept Curse of Opulence → give Curse and Gold, keep two lands. Same mistake as 133; it cast nothing for the rest of the game. [resources]
- T8: Rift on Ulamog was the right target (my free Deflecting Swat stopped it), but the Ronin cast after it stayed home and went back to hand: a wasted mana. [sequencing]
- The mulligan at T0 was right.

#### N-AY-111: Atla v Yedora, seed 111: expert wins, turn 15 (life 39–-1)
Decided by the first Egg: Elesh Norn on T11 shut off every small creature, Void Winnower followed, and the computer never came back.
- T10: with an Egg and Goblin Bombardment beside Atla it cast Yedora and kept Earth Rumble until T12 → fight Atla now: I get one Egg in reply, not one every turn. Cost two more large creatures. [removal]
- T12: answering Swords on Yedora it sacrificed her to Claws of Gix for 1 life → she reaches the command zone either way; letting Swords resolve gives 5. Cost 4 life. [response]
- Otherwise reasonable: Tireless Tracker before the land on T8, Yedora on curve. No early mana creature or sacrifice loop in hand.

#### N-AY-112: Atla v Yedora, seed 112: expert wins, turn 10 (life 40–-10)
Decided on T8: Sol Ring, Egg and Skullclamp found Ilharg, Lightning Greaves gave it haste, and it brought Kozilek for 18; Annie doubled everything on T10. A six-card hand without a mana creature had no real chance.
- T9: it put Skullclamp on Toph (toughness 4 becomes 3) and then cast Temur Charger bare → for the same mana cast Charger first and clamp that: two cards at once. [sequencing]
- T5: feeding Ainok Survivalist to Skullclamp was good play. [resources]
- Both mulligans (no lands; then no coloured source) were right. [mulligan]

#### N-AY-113: Atla v Yedora, seed 113: expert wins, turn 13 (life 61–-2)
Decided by three Eggs through Goblin Bombardment (Vaultborn Tyrant, Dromoka, Gargadon) against one creature; Altisaur then fought away both blockers.
- T10: Caustic Caterpillar sat in hand while Bombardment ate an Egg every turn → its three mana are Caterpillar plus the ability: the outlet dies, I get one last Egg. It chose equipping Skullclamp and Emerald Medallion. Cost at least one large creature. [removal]
- T10: missed its land drop with Skullclamp on Tireless Tracker and Altar of Dementia in play → sacrifice Tracker at once: two cards to find a land. It did that two turns later. [resources]
- T11: Tracker wearing Skullclamp did not block the 6/6 → the block draws two and saves six; it took 11. [block]

#### N-AY-114: Atla v Yedora, seed 114: expert wins, turn 16 (life 32–0)
Decided by the computer's T13. I had no white mana until T12, and it did not use the time.
- T13: with Caustic Caterpillar in play and two mana left it cast Concordant Crossroads, though its own numbers preferred the Caterpillar → destroy Goblin Bombardment. Crossroads gives the bigger deck haste. Cost: Atla kept her outlet. [removal]
- T13: attacked with everything, Yedora included, for 8 → keep blockers home; my reply met one untapped 1/1. [attack]
- T13: sacrificed an unblocked Caterpillar for one damage, calling its fight lost → unblocked, it deals that damage anyway and survives to destroy something. [resources]
- T9: Lotus Field on four lands with Scute Swarm out → Scute wants six lands; play another land first or wait. [land]
- T11: let earthbend's return resolve before Yedora's, so the Forest came back tapped. [sequencing]

#### N-AY-115: Atla v Yedora, seed 115: expert wins, turn 17 (life 40–-6)
Decided by Lurking Predators putting Kozilek in on the computer's next spell, then Elesh Norn and annihilator. The computer's start was good (Sol Ring, Yedora on T8 beside Proteus Machine); its outlet came on T14.
- T4: Beast Within on an unattached Skullclamp → the token it gave me dealt 6, and the spell had to be bought back later for Kozilek. Cast Proteus Machine; keep Beast Within for a finished threat. [removal]
- T12: Khalni Ambush on that token, with Predators watching → every spell is a free look for me; spend one only if it changes the board. [hold]
- T13: gave four lands to annihilator with Yedora out → give Ulvenwald Hydra first, it returns as a Forest. Left it on three lands. [resources]

#### N-GA-121: Goro-Goro v Atla, seed 121: expert wins, turn 12 (life 37–(-3))
Decided by tempo: dashed Ragavan (exiling Blightsteel), Atla shot on arrival, two Dragons, then a copied Dragon while the one flying blocker was switched off.
- T5: tapped out for Atla into my open Sol Ring + three-colour mana → right to try at 34 life, but nothing protected her; she died before ever making an Egg. Cost two tax and a turn. [commander]
- T7: tapped out for her again; with no red mana for its dragon, forgivable. [resources]
- T9: Egg first, then copying it with the enchantment-removal spell while keeping two mana for its protection: well sequenced, but only ground walls against flyers. [sequencing, fine]
- T8–T10: no answer to a 5/5 flyer a turn; its hand of expensive creatures and tricks had no removal. [removal]
- T11: Terror as a flying blocker was the right last stand. [combo]
#### N-GA-122: Goro-Goro v Atla, seed 122: expert wins, turn 9 (life 40–(-2))
Decided on turn 7: four attackers into an empty board, Raphael sneaked in, 16 damage and two Dragons.
- T6: had exactly four mana for Atla, facing Goro-Goro and two attackers with nobody at home → it cast a three-mana land search (nothing to sacrifice for the bonus) "with Atla to follow" next turn. A strong player casts Atla: a blocker now, and an Egg on my next attack. The ramp bought no better T8 play; it cost a whole turn cycle and all the damage. [sequencing]
- T2–T6: kept four lands with one early play and no early blocker or removal; fine for its own plan, poor against a one-drop deck, but not a clear mulligan. [mulligan]
- T8: at 15 life facing two Dragons under double strike it played Atla + Greaves, no flying blocker, an Egg impossible until later. Nothing better was visible. [hold]
#### N-GA-123: Goro-Goro v Atla, seed 123: expert wins, turn 9 (life 40–0)
Decided by Yuriko on turn 3 against an empty board; Raphael's double strike turned three Ninjas into six reveals. The computer's first spell came on turn 8.
- T0: two mulligans to six, and the hand kept (forced) had only expensive cards; bad luck more than judgement. [mulligan]
- T6: cracked a fetchland for a tapped green-white land with nothing red in play → a strong player takes an untapped red dual and suspends Greater Gargadon for one red mana, a removal-proof way to break Eggs. It only saw a ten-mana spell. Cost: Atla's engine. [land]
- T2: Cavern of Souls named "Alien" → name Human or Shaman (Atla's types) or the type of a fatty in hand; as chosen it was a colourless land all game. [land]
- T8: Atla at 4 life was right; the free redirect of Abrade at Raphael on T9 was also right, and only a counterspell beat it. [response, good]
#### N-GA-124: Goro-Goro v Atla, seed 124: expert wins, turn 14 (life 24–(-13))
Its best start (Altar, Atla, Etali by T9). It gave the race away on T11.
- T11: an Egg gave it Pathbreaker Ibex with haste on offer; it took a counter, then sacrificed Ibex as the bonus cost of Primal Growth for two basics → take haste, attack with Ibex and Etali: about 27 trample damage. Wanting land, sacrifice the *Egg*. Cost: the game. [combat/resources]
- T11: Etali stayed home "against the swing back" though my damage was mostly in the air. [attack]
- T3–T13: Mirri's Guile always answered "in the order offered" → put the best creature first under the draw, since Atla reveals from the top. [resources]
- T9: Valakut Awakening returned no cards while holding Worldspine Wurm and other uncastables → swap those. [resources]
- T13: at 13 life facing three Dragons, tapped both fatties to attack for non-lethal; Gisela (castable: flying blocker, halves damage) was in hand. [hold]
#### N-GA-125: Goro-Goro v Atla, seed 125: expert wins, turn 12 (life 40–(-6))
Decided by a turn-4 Goro-Goro and a Pirate token every turn: three Dragons, while the computer never put a creature bigger than Atla into play.
- T5: four mana, empty board, Goro-Goro and Ragavan across from it → again cast the unboosted land search "with Atla to follow" instead of Atla. Same mistake as N-GA-122. Cost: a blocker and an Egg on T7. [sequencing]
- T8: turned my free exile spell onto Goro-Goro: excellent, the best play of the five games. [response, good]
- T9: paid 2 life for an untapped dual with one mana already spare for all it could cast → fetch it tapped. [land]
- T9, T11: made Eggs in its main phase with mana idle, no way to break them, rather than on my turn before attacks. [sequencing]
- T11: at 9 life facing three Dragons, eight mana but only a nine-drop and an Egg; no out visible. [resources]

#### N-GY-151: Goro-Goro v Yedora, seed 151: computer wins, turn 12 (life 15–38, conceded facing a lethal attack)
Decided by mana: Arbor Elf + Tireless Provisioner put Yedora out on its third turn and Baloths on its fourth, while I sat on three lands without black and never cast the commander. The computer played this well: Toph before the land drop, a land given to Zuran Orb for a second landfall, and a counted all-in on T12.
- T10: cast Eternal Witness with an empty graveyard while its own log kept Quirion Ranger back "against a sweeper" → keep the Witness (the value card) and expose the elf; the better body was wasted for a 2/1. [hold]
- T2: Zuran Orb down on turn 1 with nothing to feed it → keep a free artifact in hand until lands need cashing; it only showed me the 2-life-per-land reserve. Cost nothing here. [sequencing]
#### N-GY-152: Goro-Goro v Yedora, seed 152: expert wins, turn 14 (life 40–-19)
Decided at the mulligan: the computer never made a fourth land and I had a Dragon a turn from turn 8.
- T0: kept Strip Mine + Guildless Commons (plus Bala Ged Recovery) with green cards as "2 lands, 5 early plays" → no untapped green source, so those early plays were not castable; the first mulligan is free, ship it. Lost the game. [mulligan]
- T11: paid Skullclamp with Bala Ged Sanctuary, its only green source, with Strip Mine and Commons untapped → pay generic costs with colourless lands; Evolutionary Leap, its own announced follow-up, was then uncastable. [resources]
- T11: put Skullclamp on its only elf with the Leap stranded → keep the equip mana for turns when the elf can die at once; I exiled it in response. [sequencing]
- T7, T9: sat on Culling Dais with 3 colourless mana idle → an outlet on the table costs nothing here. [resources]
#### N-GY-153: Goro-Goro v Yedora, seed 153: expert wins, turn 12 (life 36–-4)
Decided on T9: the computer broke its own Yedora turn, and Gix plus two Dragons finished a board with no creature on it. Its mulligans (one land, no lands) were right.
- T9: sacrificed the untapped, earthbent 4/4 Forest to Phyrexian Altar "for the mana of Yedora" → tap it for {G} first, then sacrifice: 4 lands + 1 = Yedora on the table. It got 4 mana, could not cast her, lost four counters and never cast her. Cost the game. [sequencing]
- T7: all four mana on Earthbending Lesson, a tapped 4/4 land that neither attacked nor blocked → Finale of Devastation was in hand with two Forests: X=2 for a mana elf blocks once and makes Yedora certain next turn. [resources]
- T11: played Arid Archway tapped with 3 lands up, returning Wasteland untapped → tap Wasteland first; four mana was thrown away. [land]
#### N-GY-154: Goro-Goro v Yedora, seed 154: expert wins, turn 16 (life 29–-4)
Decided by Urabrask's Forge: a fresh trampler every turn plus the commander made a Dragon each turn from T12, and Yedora came two turns late.
- T9 and T11: had five mana both times (Commons gives two), and cast Khalni Ambush on a 1/1 Stormtamer, then Scute Swarm, attacking with the Commons for 2 → cast Yedora; it did so on T13 from the very same lands. [commander]
- T7: animated Guildless Commons, its two-mana land, and kept attacking with it for 2 a turn → animate a one-mana land; this one attacks or makes two mana, not both. [resources]
- T5: Commons returned the only Forest instead of Secret Tunnel, untapped, with Scryb Ranger attacking for 1 → bounce the colourless land and keep green. [land]
#### N-GY-155: Goro-Goro v Yedora, seed 155: expert wins, turn 12 (life 29–-8)
Decided by Daring Piracy with the commander, then Raphael sneaked in for two Dragons in one combat. Yedora on its fourth turn and the double block on the menace Pirate were good play.
- T9: used Wasteland on my Darkwater Catacombs, then Llanowar Druid, with five mana for Ulvenwald Hydra (rated 6.3 in its own log, above the Druid) → cast the Hydra: its reach body stops the Dragon and it fetches a land. After the Wasteland it could never pay for the Hydra again. Cost the game. [sequencing]
- T9, T11: kept sending the earthbent Forest at 36, then 22 life, for 3 and 6 → fair at 36; at 22 against three Dragons it was not a race. [attack]
- T11: with three 5/5 flyers and Raphael across the table, added Embodiment of Insight → ground bodies no longer matter; T9 was the turn to answer. [response]

#### N-YA-101: Yedora v Atla, seed 101: expert wins, turn 16 (life 32–-14)
Atla was removed twice (T8, T12) before making an Egg; Finale for 10 finished it.
- T3, T5: with four mana it passed both turns holding Skullclamp, Ashnod's Altar and Rhythm ("its mana does more in an ability"; it had no ability to use) → play Rhythm or the Altar on T3 and the rest on T5, Atla next. Two empty turns; every piece came down late, one by one. [sequencing]
- T0: kept one land on the play → free mulligan: ship it. Sol Ring and Fellwar hid it, but it sat on two lands until T9. [mulligan]
- T9: with five usable mana (Fellwar was dead: my lands made only colourless) it cast Rhythm and Ravenous Amulet; Atla for 6 was out of reach. Fine, but both could have been down since T5, leaving T9 free for something bigger. [sequencing]

#### N-YA-105: Yedora v Atla, seed 105: computer wins, turn 15 (life 14–15, 10 poison)
Decided on T11: the first Egg became Blightsteel Colossus; 13 poison in two attacks.
- T11, T13, T15: Egg, Skullclamp on it, reveal, two cards, each turn, then attack. Played well.
- T5, T7: held Skullclamp with 3 mana and nothing else to do ("its mana does more in an ability") → cast it; that leaves mana free on T11, when Egg, Skullclamp and equip took everything it had. [sequencing]
- T10: at 30 life it blocked a Lotus Cobra with untapped Atla, its engine, against 14 attacking → take 2; any trick kills her and she makes the Egg next turn. It cost nothing by luck. [block]
- T15: Volcanic Spite on a tapped Llanowar Druid with Yedora out (it comes back as a land) → keep it for a creature whose text matters; harmless here. [removal]

#### N-YA-102: Yedora v Atla, seed 102: computer wins, turn 13 (life -2–39)
Decided on T7: Egg into Ashnod's Altar gave Mirror Entity, which it sacrificed as an Egg for Gisela; Elesh Norn on T9 swept my small creatures.
- T7: Egg, Altar, break, then Mirror Entity as a second Egg, all in one turn. Expert play.
- T9: attacked with Atla into an untapped 6/6 → leave her home. She lived only because Gisela halved the damage, and any pump kills her. [attack]
- T9: tapped out for Elesh Norn, so no Egg; correct, as she killed four creatures. [sequencing, good]
No real mistake besides the Atla attack.

#### N-YA-103: Yedora v Atla, seed 103: expert wins, turn 14 (life 25–-320)
Decided on T12: Embodiment of Insight, Yedora, Provisioner and an altar made endless mana; Finale for 25, then for 55 two turns later.
- T11: held Elesh Norn with 8 mana to keep Teferi's Protection up, facing Provisioner, Yedora, Altar of Dementia and Evolutionary Leap → cast her: she kills Provisioner, the mana half of the engine. It probably cost the game. [hold]
- T13: again Egg and High Market before Elesh Norn (9 mana), though it scored her higher; one random fatty instead of a sweep. [sequencing]
- T9: Defense of the Heart was a strong play; I went down to two creatures before each upkeep, so it never triggered. No fault of its own.
- T12: Teferi's Protection after blocks against lethal: perfect. It bought a full turn. [response, good]

#### N-YA-104: Yedora v Atla, seed 104: computer wins, turn 14 (life -71–17)
Decided on T10-T13: Elvish Piper dropped Worldspine Wurm and Kozilek, then two chump-blocking Eggs became Void Winnower and Etali.
- T1: Gemstone Caverns exiled a land from a hand with Kozilek, Zetalpa and Gisela → exile one of the uncastable giants. It then missed every land drop from T6 on. [resources]
- T12: Path on Yedora with 9/9 and Toph in play: right target, cast at sorcery speed in its own turn after I could no longer use her. [removal, good]
- T13: blocked the trampler with both Eggs for two reveals: the best play of the five games. [block, good]
- T6-T12: made an Egg nearly every turn without an outlet while Atla stayed tapped; acceptable, as they paid off as blockers. [resources, minor]

#### N-YG-141: Yedora v Goro-Goro, seed 141: computer wins, turn 21 (life 3–30, conceded)
Decided by Combat Celebrant's double attack with Gix (T14), then an overloaded Rift clearing my blockers (T18). I was on six cards and short of green.
- T12: cast Gingerbrute (haste) with its commander out and kept it home ("worth more at home"), as on every later turn → pay its evasion and connect: a fresh creature's hit is a Dragon, two turns before the first one it got. [attack]
- T10: left Strix uncast with two mana open for Swan Song → play it; a card and a flying body beat guarding against nothing in particular. [hold]
- T14-T18: discarded to hand size three turns running while still reserving Swan Song mana → spend everything. [resources]
- T20: all-in attack into an untapped Spore Frog → bait or kill the Frog first; harmless only because I had no swing back. [attack]

Good: Mirror copying Multani, hasty Strix for a Dragon, Rift before the full attack.

#### N-YG-142: Yedora v Goro-Goro, seed 142: expert wins, turn 13 (life 339–-122)
Decided by Yedora + Life and Limb + Zuran Orb + Earthbender Ascension: unlimited counters with trample. The computer wasted turns 6 and 8 despite a turn-2 Sol Ring.
- T8: passed with four mana while Gix, Daring Piracy and Hacker were castable; log: "its mana does more in an ability", with no such ability in play → cast Gix or Piracy. A whole turn lost, the game's worst error. The same phrase stopped Piracy on T6. [hold]
- T6: Vendetta (and 2 life) on an earthbent 2/2 Forest, which came straight back and gave me a landfall → play Piracy or Gix and keep Vendetta for Yedora, who arrived on T11 and was never answered. [removal]
- T12: tapped out for Piracy, Chick and Hacker with Yedora beside two sacrifice outlets → a fair race, but only because the answer was already gone. [response]

Good: Push on Cobra in combat; ninjutsu for a fresh hit.

#### N-YG-143: Yedora v Goro-Goro, seed 143: expert wins, turn 21 (life 8–31)
Decided on T14, when I killed its commander, only red land and only rock; then Embodiment + Yedora + Altar of Dementia milled it out in one turn. It had me at 8.
- T6: cast Great Train Heist in my end step with no creature in play → hold it for a double-hit turn; a finisher thrown away. [hold]
- T7: Vendetta on a 1/1 Quirion Ranger → keep it for Yedora; I cashed the Ranger in response. [removal]
- T9: Saheeli + Voidwalker → Voidwalker plus the commander's haste (four mana): a fresh shadow hit is a Dragon that turn. [sequencing]
- T19: returned Voidwalker to hand for Fallen Shinobi, knowing Yedora was in my hand with eight mana to come → Voidwalker in play stops every Yedora loop; the swap let me win on T20 for 5 non-lethal damage and a stolen Multani. [response]

Good: Saheeli copying Voidwalker for two Dragons; Rift on Yedora before attacking.

#### N-YG-144: Yedora v Goro-Goro, seed 144: computer wins, turn 18 (life -14–40)
Decided on T13: I assembled Yedora + Temur Charger + Ashnod's Altar, but the engine refused to turn Charger up (fault filed), so the turn was spent for little. The computer still earned it with Shinobi, Celebrant and Yuriko.
- T6-T10: Tin Street Dodger stayed home three turns, and the commander on T10 against an elf and a 3/1 → attack; I was still at 41 on T11. [attack]
- T16, second combat: ninjutsu returned a Dragon token for Mistblade Shinobi → a returned token is gone; return a real card. A 5/5 lost to make a new one. [combo]
- T16, second combat: sent only the Dragon after exerting Celebrant untapped everything; I had two blockers and 16 life → send the rest. [attack]
- T14: Treasure spent in main 2 on a Ronin that bounced itself → cast Dodger, which stays. [resources]

Good: Vandalblast on the Altar; Determined Iteration's third Dragon was lethal in the air.

#### N-YG-145: Yedora v Goro-Goro, seed 145: computer wins, turn 15 (life 2–29, conceded facing lethal)
Decided by Reckless Imp dashed every turn from T8: a fresh evasive hit and a Dragon each time, while Rift (T10) and Vendetta (T12) both hit Yedora. Its best game of the five.
- T8: two mana unused with Phoenix Chick, Rabbit Battery and Ronin in hand; again "its mana does more in an ability", with nothing to activate → play the Chick, a hasty flyer. [hold]
- T13: blocked a 5/5 earthbent land with an untapped Dragon at 29 life → take 5; the land comes back, the Dragon doesn't. [block]
- T11: blocked a 3/1 Charger with Yedora in play → that hands me a land; at 35 life take 3. [block]
- T14: 14 in the air against 16 life, commander and Rabbit Battery kept home against two small blockers → send them to force the blocks. [attack]

Good: removal kept for Yedora; Rift before the attack.
