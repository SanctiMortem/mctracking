# Play council: real matches, two judges each

Night of 2026-12-09. Simulated Commander games on the real table and rules engine (the same driver the phones use), each read in full by two independent judges, reconciled against the Comprehensive Rules. This file is the ledger: the games, every finding with its rule and status, and the rulings.

## How it works

1. **Play.** `NODE_OPTIONS=--max-old-space-size=1536 npx tsx rules/scripts/judge-sim.ts --seed N --decks "A,B,C,D"` (two to four decks; a deck whose name has a comma is named by part of its commander's name). Games run one at a time. The starting seat is `seed mod seats`.
2. **Judge.** Two judges per game, who do not see each other's report. Judge A: the stack, costs, targets, triggers. Judge B: combat, zone changes, state-based actions, turn structure, what each phone was shown. Both report anything they see. Each finding: game and step, what the engine did, what the rules say (rule number, looked up), severity, how sure. Reports are beside the game record (`rules/data/generated/judge-sim/seed-N/judge-A.md`, `judge-B.md`; git-ignored, like the records).
3. **Reconcile.** A finding both judges made is accepted. A finding one judge made is reproduced (a real-card `Scene`, or the record plus the engine code when the record already proves it) before it is accepted or dismissed. Where the judges disagree, the Comprehensive Rules decide and the ruling is written here.
4. **Fix.** A general fix in the engine and a phone-path test with made-up cards (`__tests__/unit/rules/livePlayCouncil*.test.ts`), then the game is replayed. The automatic referee (`rules/scripts/judge-sim/referee.ts`) learns each class of mistake it could have caught.

Severity: **state** (wrong game state) · **option** (wrong option offered or refused) · **question** (missing question) · **hand** (left by hand) · **hidden** (hidden information shown) · **wording**.

Status: **fixed** (test name) · **dismissed** (reason) · **open** (why).

## The simulated players and the record (what changed tonight)

Before: about one cast a turn, no abilities with a sacrifice in their cost (fetch lands never used), no combat tricks, first mode and first option always, one target only, and a record that hid combat damage behind folded passes.

Now (`rules/scripts/judge-sim/player.ts`):
- Mana first: fetch lands and other "sacrifice this" abilities, mana rocks and ramp before the big spell.
- Abilities of lands, artifacts, enchantments and planeswalkers in the first main phase; creatures' abilities in the second; abilities and flash at an opponent's end step; abilities used from the hand (cycling, channel).
- Costs that give something up (sacrifice, discard, exile, life) are used now and then, and the engine's question is answered.
- Alternative costs (flashback, escape, retrace, disturb from the graveyard; overload, dash and the like from the hand) and cards an effect lets the player play from exile.
- Combat: tricks on a creature in the fight after blocks, removal on a creature attacking the player, gang blocks (so the attacker divides damage), two blockers for menace, attacks split between opponents, small utility creatures kept home.
- Choices: modes picked among the possible ones (sometimes one more than the minimum), "up to N targets" used, colours and creature types chosen from the player's own cards, other options varied, "you may" sometimes declined, searches pick a land when short of lands.

The record (`rules/scripts/judge-sim.ts`): two to four seats; the whole table (every zone of every player, power and toughness, counters, keywords, damage) at the start of each turn and at each attack; every step line (combat damage, life changes) shown; whose tokens, draws and counters; a `cards.md` with the Oracle text of every card named (local, git-ignored).

## Games

| Seed | Decks (seat order) | Seats | Turns | Winner | Judged |
|---|---|---|---|---|---|
| 1001 | Toph, Hardheaded Teacher · Raph & Mikey · Aerid · Goldwaker | 4 | n/a | n/a | no: calibration of the simulated players only (new-card decks, many "by hand" notes) |
| 1002 | Goad them (Marisi) · Wolves and Elves (Voja) · Gods (Esika) · Angels (Kaalia) | 4 | 39 | Dani (Angels) | A + B |
| 1003 | Cascade and lands (Averna) · Defenders (Arcades) · Goro Goro · Elves (Tyvar) | 4 | 38 | Cara (Goro Goro) | A + B |
| 1004 | Forest all forests (Yedora) · Facedown (Yarus) · Tokens (Kambal) · Captain Howler | 4 | 36 | Cara (Tokens) | A + B |
| 1005 | Skullbriar · Landing Party (Kirk) · Dragons (Scion) · Beorn | 4 | 44 | Ana (Landing Party) | A + B |
| 1006 | Errant and Giada · Kitt · Deck1 | 3 | 25 | Gabo (Errant and Giada) | A + B |
| 1005 again | same four decks, after batch 1 | 4 | 39 | Ana (Landing Party) | referee only: the top-card trigger now casts the revealed card; no crash |
| 1007 | Toph, Hardheaded Teacher · Raph & Mikey · Toph, Greatest Earthbender · Aerid Konstrari | 4 | 32 | Dani (Aerid) | A + B |
| 1008 | Goldwaker · Tuvasa · Ingris Stingerquill · Tannuk | 4 | 34 | Ana (Tuvasa) | A + B |
| 1009 | Ozai · Kolodin · Toph, the First Metalbender · Hearthhull | 4 | 39 | Ana (Kolodin) | A + B |
| 1010 | Goad them · Toph, Hardheaded Teacher · Tuvasa · Ozai | 4 | 41 | Cara (Tuvasa) | A + B |
| 1011 | Raph & Mikey · Goldwaker · Kolodin · Wolves and Elves | 4 | 30 | Dani (Wolves and Elves) | A + B |
| 1012 | Toph, Greatest Earthbender · Aerid Konstrari | 2 | 14 | Ana (Aerid) | A + B |
| 1013 | Ingris Stingerquill · Tannuk · Toph, the First Metalbender | 3 | 25 | Cara (Toph) | A + B |
| 1014 | Hearthhull · Gods · Angels, Demons and Dragons · Cascade and lands | 4 | 36 | Cara (Angels) | A + B (no cascade spell was cast) |
| 1015 | Defenders · Goro Goro · Elves · Forest, all forests | 4 | 34 | Gabo (Defenders) | A + B: no wrong game state from either judge |
| 1016 | Facedown · Tokens · Captain Howler · Skullbriar | 4 | 32 | Cara (Captain Howler) | A + B (no card was ever played face down) |
| 1017 | Landing Party · Dragons · Beorn · Errant and Giada | 4 | 37 | Dani (Errant and Giada) | A + B |
| 1018 | Kitt · Deck1 | 2 | 17 | Gabo (Kitt) | A + B (asked for 40 rounds; it ended on turn 17) |

Reports: `rules/data/generated/judge-sim/seed-N/judge-A.md` and `judge-B.md` (local, git-ignored, like the records).

## Findings

"A+B" = both judges made it independently (accepted). "A" or "B" = one judge; the last column says how it was reproduced. Tests are in `__tests__/unit/rules/livePlayCouncil*.test.ts` unless another file is named.

| ID | Sev. | Finding | Rule | Found by | Status |
|---|---|---|---|---|---|
| PC-01 | option | A mana source sacrificed for its mana was also offered (and then refused) as the sacrifice of the spell's additional cost | 601.2g-h | simulated player's refusal, 1001 | fixed: "PC-01 …" (3 tests) |
| PC-02 | option | The pay sheet proposed a mana source whose ability can't be activated now ("only if you control five or more lands") | 602.5b | 1003 A | fixed: `__tests__/unit/hooks/playCouncilPhone.test.tsx` |
| PC-03 | state | "Creatures attacking your opponents have double strike" was applied to nobody | 613.1f, 702.4 | 1002 A+B | fixed: "PC-03 …" (3 tests) |
| PC-04 | option | "Choose a creature type" offered card types and other non-creature types and lacked most real ones | 205.3m | 1002 A+B, 1003 A | fixed: "PC-04 …" (3 tests) |
| PC-05 | state | "Enters with counters equal to this creature's toughness" counted the entering lord's own bonus | 614.12 | 1002 A+B | fixed: "PC-05 …" |
| PC-06 | option | A goaded creature was offered its goader as a defender, refused three times, then the engine set the attack itself | 701.15b, 508.1d | 1002 A+B | fixed: "PC-06 …" (3 tests); the first question now says "other than <goader>" |
| PC-07 | state | "You may play that card until your next end step" never ended: seven cards played turns late | 611.2b, 513.1 | 1004 A+B | fixed: "PC-07 …" (2 tests); new overlay event `end_step` |
| PC-08 | state | A reflexive "when you do" trigger put its counter but dropped "it gains trample until end of turn" | 603.12, 608.2c | 1004 A+B | fixed: "PC-08 …" (`livePlayCouncilB`); "it" in a reflexive trigger is that trigger's own target; a grant that finds nothing now leaves a by-hand note, never silence |
| PC-09 | state | "Draw a card for each card you've discarded this turn" missed the cards discarded earlier in the same resolution | 608.2c, 608.2h | 1004 A+B | fixed: "PC-09 …" (3 tests, `livePlayCouncilB`). Open: "if you've discarded a card this turn" as a condition still reads the turn as it was before the resolution; the sandbox driver (`rules/engine/sandbox.ts`) does not have this fix |
| PC-10 | question | The reflexive trigger was left out of "order your triggers" and always put on top | 603.3b | 1004 A+B | fixed: "PC-10 …" (4 tests, `livePlayCouncilB`); not in the sandbox driver |
| PC-11 | option | A transforming double-faced card with a land on the back passed the "is a land" test for a land play | 712.8a, 305.1 | 1004 B; reproduced by the test (the play went through before the fix) | fixed: "PC-11 …" |
| PC-12 | wording | A player who loses: each of their permanents logged as "Put … on the bottom of the library" | 800.4a | 1002 A+B, 1003 A+B, 1004 A+B, 1006 A+B | fixed: "PC-12 …" (2 tests, `livePlayCouncilC`): "<card> left the game" |
| PC-13 | wording | Search question reads "search for one a land / a card" | n/a | every game, A+B | fixed: "PC-13 …" (2 tests, `livePlayCouncilC`): "search for a land card", "up to two basic land cards" |
| PC-14 | wording | Raw internal id on the phones ("Chose c395 for …") | n/a | 1002 A+B, 1004 B | fixed: "PC-14 …" (2 tests, `livePlayCouncilC`): "X is exiled with Y". Open: a chosen player still reads "Chose 1 for X" (1004 B); the proliferate question still says "(players are p0, p1, …)" (1006 A+B) |
| PC-15 | wording | A search that reveals what it found shows "a card" to the other phones | 701.23 (reveal), 400.2 | 1005 A+B, 1006 A+B | fixed: "PC-15 …" (2 tests, `livePlayCouncilC`); a search that doesn't reveal stays unnamed for the other seats and the spectator |
| PC-16 | wording / state | The game does not say who won, and steps go on after the last opponent has lost (a second damage step, end of combat, main 2) | 104.2a, 104.1 | 1002 B, 1003 B, 1004 B, 1006 A+B | fixed: "PC-16 …" (3 tests, `livePlayCouncilC`): "<Name> wins the game (104.2a)" or a draw (104.4a); the turn stops and actions are refused with "The game is over". Open: "Lost the game (…)" names nobody in the line itself, and a loss to 21 commander damage has no loss line (1006 B) |
| PC-17 | option | Two commanders die at once: the command-zone question went to the non-active player first | 101.4, 903.9a | 1003 B; reproduced by the test (fails without the fix) | fixed: "PC-17 …" |
| PC-18 | state | A land "played without paying its mana cost" (hideaway) went on the stack as a spell, and as a second land that turn | 305.1, 305.2b | 1005 A+B | fixed: "PC-18 …" (2 tests, `livePlayCouncilD`) |
| PC-19 | state | Triggers made during a resolution were put on the stack under a spell cast during the same resolution | 603.3b, 608.2g | 1005 A+B | fixed: "PC-19 …" (`livePlayCouncilD`). Not asked: the order between those triggers and the cast's own "when you cast" triggers (the resolution's triggers go on top) |
| PC-20 | state | The second combat damage step still dealt damage to a player who lost in the first-strike step | 800.4e | 1006 A+B | fixed: "PC-20 …" |
| PC-21 | state | "Reveal the top card of your library. You may cast that card without paying" offered the nonland cards in the player's hand (four free spells, decided game 1005) | 608.2c, 608.2g | 1005 A+B | fixed: "PC-21 …" (3 tests, `livePlayCouncilE`) |
| PC-22 | state / question | Same trigger: "you may put it onto the battlefield" happened unasked; "if that card is still on top" was asked of the player as "is it true that it is a permanent you control?" and a card was drawn although the revealed card had left | 608.2c, 608.2d | 1005 A+B | fixed: "PC-22 …" (2 tests, `livePlayCouncilE`). Open: if the card cast from the library turns out not castable afterwards, the draw has already been skipped |
| PC-23 | state / question | "Look at the top three, put them back in any order. You may shuffle. Draw a card": the draw came before the shuffle, and the order was never asked | 608.2c, 701.24a | 1005 A+B | fixed: "PC-23 …" (4 tests, `livePlayCouncilE`): the shuffle happens where the text puts it; the order is asked. Open: when the same resolution put cards from another zone into that library first ("shuffle your graveyard into your library, then draw") the shuffle stays last and a by-hand note says so; putting cards on the bottom "in any order" and scry's top order still can't be ordered on the phone; the sandbox driver keeps the old order |
| PC-24 | hidden | Cascade's rest: the log line named the first three cards in the order they went under the library | 702.85a, 401.4 | 1003 A; confirmed in the code (the shuffled list was the list logged) | fixed: "PC-24 …" (`livePlayCouncilD`): alphabetical, "in a random order" |
| PC-25 | wording | Questions "is it true that it is a card / a permanent you control?" when the engine can't judge a condition (kinship: four questions) | n/a | 1002 A+B, 1005 A+B | open: by design the engine asks instead of guessing; the two conditions seen in 1005 are now judged by the engine (PC-22); kinship's wording is not fixed |
| PC-26 | wording | A player who "can't lose" plays on at −50 life with no note why; "Drew N cards" logged from an empty library | 104.3b, 121.4 | 1002 A+B | open: not started |
| PC-27 | wording | A resolved instant or sorcery is logged "hand → graveyard" on the caster's phone | 608.2n | 1003 A+B, 1006 A+B | open: not started (the state is right) |
| PC-28 | wording | An extra-turn spell with "at the beginning of that turn's end step, you lose the game" resolves without a word | n/a | 1003 A+B | open: not started; whether the loss itself is tracked was not checked |
| PC-29 | wording | A hideaway land's ability resolves doing nothing (condition not met) and says nothing | n/a | 1003 A+B | open: not started |
| PC-30 | wording | The combat damage confirmation shows damage before doubling or prevention (the result is right) | 510.1, 614 | 1002 B, 1005 A+B | open: not started |
| PC-31 | question | A "begin the game with this on the battlefield" card in the opening hand is never asked about | 103.6a | 1003 B; confirmed in the code: the record's `opening_hand` ability is read by nothing | open: not built |
| PC-32 | hidden | A question on Gabo's phone, as scrubbed for the others ("reveal a a card or Forest card"), tells them a card type he holds | 400.2 | 1005 B | open: not reproduced, not fixed |
| PC-33 | wording | Engine-made log lines carry the name of the player who pressed the button, not the player they are about ("Lost the game" names nobody) | n/a | 1002 A+B, 1003 B, 1006 B | open: cause known (`game/engine.ts` uses the sender as the line's actor); not fixed |
| PC-34 | wording | "Shuffle it into the library, then reveal the top card" is told as "put on top … revealed … shuffled" | 701.24a | 1004 A+B | open: the order of the events themselves should be right after PC-23; the wording was not rechecked |
| PC-35 | question | "Search your library and/or graveyard": one unlabelled list, the library always searched and shuffled | 701.23 | 1005 A | open: not reproduced |
| PC-36 | option | A land with "activate only if you control five or more lands" stays refused while another permanent gives it a second mana ability | 602.5b | 1003 A | open: the pay sheet now skips the restricted ability (PC-02); whether the granted one is then offered was not checked |
| PC-37 | option | A spell's "sacrifice a creature" cost was asked before its target | 601.2c, 601.2h | 1006 A | open: not reproduced (no wrong state) |
| PC-38 | wording | A Saga's sacrifice note cites 714.4 | 715.4 | 1006 A | fixed with PC-73 (the note now cites 715.4) |
| PC-39 | option | Cards in the graveyard of a player who left the game were still there to be targeted (one was exiled) | 800.4a | 1007 A+B | fixed: "PC-39 …" (`livePlayCouncilC`): their graveyard, exile and command zone leave with them |
| PC-40 | option | A snow cost {S} was paid with mana from a non-snow land | 107.4h | 1007 A+B | fixed in part: "PC-40 …" (2 tests, `livePlayCouncilD`): refused when the player controls no snow permanent; otherwise a note asks the player to check, because the pool doesn't remember which mana is snow |
| PC-41 | option | "Up to X targets" with X=4 offered one target | 601.2b-c | 1007 A+B | fixed: "PC-41 …" (3 tests, `livePlayCouncilF`), on the phone path; the sandbox still reads 1 |
| PC-42 | state | "Create a token, then +X/+0 where X is the number of artifacts you control" counted before the token existed | 608.2c, 608.2h | 1007 A+B | fixed: "PC-42 …" (`livePlayCouncilF`). Open: an "if you control …" condition still doesn't see tokens made in the same resolution |
| PC-43 | state | "When this dies, manifest a card for each counter on it" did nothing and said nothing | 603.10a, 701.40a | 1007 A+B | fixed: "PC-43 …" (2 tests, `livePlayCouncilF`): "counters on it" of any kind were looked up as a counter named "any" |
| PC-44 | state | Triggers from Treasures sacrificed while paying went on the stack under the ability being paid for | 603.3b, 601.2h | 1007 A+B | fixed: "PC-44 …" (3 tests, `livePlayCouncilF`). Not asked: the order between those triggers and the cast's own triggers |
| PC-45 | state | A land earthbent twice: the second "return it" trigger moved and tapped the land the first had already returned | 603.7c, 400.7 | 1007 A+B | fixed: "PC-45 …" (`livePlayCouncilF`). Open: if the land dies again between the two triggers the second still returns it |
| PC-46 | state | A permanent entering as a copy of a Saga got no lore counter; its first chapter came a turn late | 707.2, 714.3a | 1008 A+B | fixed: the rules council shipped the same fix the same hour (614.12 with 707.5, `councilB09`); ours was dropped at the merge (two fixes gave two counters), our test "PC-46 …" (`livePlayCouncilD`) stays |
| PC-47 | option | A permanent that is not a creature right now (a static makes it "not a creature") was offered as "any target" | 115.4, 613.1d | 1008 A+B | fixed: "PC-47 …" (`livePlayCouncilG`) |
| PC-48 | option | "Any player may pay; if a player does, they may copy this spell": the copy went on the stack under the original caster, who chose its target | 707.10, 707.10c | 1009 A+B | fixed: "PC-48 …" (`livePlayCouncilG`) |
| PC-49 | option | "Cast a spell from your hand without paying" listed the spell that was resolving | 601.2a, 608.2n | 1009 A+B | fixed: "PC-49 …" (`livePlayCouncilG`) |
| PC-50 | wording | A search that put the card on top of the library logged "found nothing"; the revealed card was not named for the others | 701.23 | 1008 A+B | fixed: "PC-50 …" (`livePlayCouncilG`) |
| PC-51 | wording | The search question for "a basic Swamp, Mountain, or Forest card" read "a basic card" | n/a | 1009 A+B | fixed: "PC-51 …" (`livePlayCouncilG`); the list offered was already right |
| PC-52 | hand | A spell was cast with part of its cost "pay it by hand" while lands that could pay stood untapped | 601.2h | 1008 A+B; referee `mana-unpaid` | open, by design: the pool is "a helper beside the table, not a gate" (`rules/engine/mana.ts`); the simulated player named sources that could not make the colours. "PC-52 …" pins the present behaviour. Gabo's call whether a short payment should refuse |
| PC-53 | question | Miracle was never offered on the first card drawn in a turn | 702.94a | 1008 A+B (both unsure of the draw order) | open: the engine has no miracle; not built |
| PC-54 | wording | A copy is called by its printed name in attack and damage lines | 707.2 | 1008 A+B | open: not started |
| PC-55 | option | A player was asked to order next turn's triggers during another player's end step | 603.3b | 1008 B | open: not reproduced |
| PC-56 | wording | Refusals "nothing to sacrifice for it" (with three of the five needed) and "it hasn't 1 charge counters" | n/a | 1009 A+B | open: not started |
| PC-57 | option | The non-active player got priority first after choosing targets for triggers in the damage step | 117.3b | 1007 A | open: not reproduced |
| PC-58 | wording | "Turned Face-down creature 2 face up" for a hideaway card being played; "Created a Elemental token"; "X — becomes?" | n/a | 1007 A+B, 1008 A+B | open: not started |
| PC-59 | state | Modes "it gains indestructible" then "destroy all creatures": the creature just protected was destroyed | 608.2c, 702.12b | 1010 A+B | fixed: "PC-59 …" (`livePlayCouncilH`): a keyword granted earlier in the same resolution is seen by the steps after it |
| PC-60 | state | "Discard two cards unless you discard an artifact card": yes discarded nothing | 608.2c, 118.3 | 1010 A+B | fixed: "PC-60 …" (4 tests, `livePlayCouncilH`): offered only when payable, the player picks the card. The question still reads "pay discard?" |
| PC-61 | state | With "lands you control enter untapped", a land put onto the battlefield "tapped" by an effect entered tapped | 614.1d, 614.12, 110.5b | 1010 A+B (both "likely") | fixed on the rules text: "PC-61 …" (4 tests, `livePlayCouncilH`). The card's published ruling could not be checked offline. The log can still show "Tapped X" before the untap |
| PC-62 | state | A permanent cast with X=4: its enters trigger asked "what was X?" and took 1 | 107.3m | 1011 A+B | no longer happens after tonight's merges (the same seed replayed asks nothing and deals 4); "PC-62 …" (2 tests) holds it; a permanent that was not cast now has X=0 without a question |
| PC-63 | option | A payment left short "by hand": the mana that was tapped stayed floating and paid for a second spell | 601.2h, 106.4 | 1010 A+B | fixed: "PC-63 …" (`livePlayCouncilH`): what is there is spent on it; still not refused (see PC-52) |
| PC-64 | state | "A triggered ability of a legendary creature you control triggers an additional time" doubled every trigger of that player's permanents (a player was recorded as lost to commander damage instead of life) | 603.2d | 1013 A+B | fixed: "PC-64 …" (2 tests, `livePlayCouncilI`): the effect's filter is checked against the permanent whose ability triggers |
| PC-65 | hidden | "Look at the top card. If it's a land, you may reveal it and put it into your hand; otherwise you may put it into your graveyard": "it" was the artifact that entered; nothing moved, and once a card from the hand was revealed to the opponent | 608.2c, 701.20a, 402.3 | 1012 A+B | fixed: "PC-65 …" (8 tests, `livePlayCouncilJ`): the card looked at is "it"; "reveal it" never becomes a pick from the hand |
| PC-66 | wording | "search your library for a basic land you control?" | 108.4 | 1013 A+B | fixed: "PC-66 …" (`livePlayCouncilJ`) |
| PC-67 | hidden | A card chosen from the hand for a free cast that could not be cast (no legal target) was named in a note on every phone, and stayed in the hand | 400.2, 601.2c | 1014 referee (`hidden-info`) | fixed: "PC-67 …" (`livePlayCouncilI`): the note says "<player>'s card". Open: a card with no legal target is still offered in the list |
| PC-68 | question | The order of several replacement effects was asked once and "remembered for the rest of the game" | 616.1 | 1013 B | open: not reproduced; the remembering was a deliberate choice of the rules council (fewer questions), Gabo's call |
| PC-69 | wording | Identical triggers in "order your triggers" don't say which creature each is about; "Chose yes for <card>" / "Chose 1 for <Room>"; "a Insect token"; a copy and its original share a name in lists | n/a | 1010, 1011, 1012 A+B | open: not started |
| PC-70 | hand | A trigger "whenever a permanent you control is destroyed by an opponent's spell" said nothing when it should have triggered | 603.2 | 1010 A | open: the card is marked not understood; a reminder at that moment is not built |
| PC-71 | option | "Draw cards, then you may cast a spell from your hand": the cards just drawn were not offered | 608.2c | 1014 A+B | fixed: "PC-71 …" (`livePlayCouncilI`) |
| PC-72 | option | "4 damage to any target and 3 to each of up to two other targets": the source itself was left out of the other targets | 115.1 | 1014 A+B | open: the record's "another target" means "not this permanent" on other cards and "not the first target" here; the records need a way to say which, not a small change |
| PC-73 | wording | The Saga sacrifice note cited 714.4; the rule is 715.4 | 715.4 | 1014 A+B | fixed (note text) |
| PC-74 | question | Two different delayed triggers of one spell went on the stack with no order question, both named "<card> (delayed)"; one was asked as "choose one?" | 603.3b | 1014 A (B: wording only) | open: not reproduced |
| PC-75 | option | A creature that can only attack alone: after three refused declarations the engine sets the attack itself and does not say which creature it left out | 508.1 | 1014 B; referee `offered-then-refused` | fixed: the fallback stays (Gabo's call), and a second note now says what the engine changed (who doesn't attack, who was added, who attacks somebody else); the same for blocks |
| PC-76 | wording | A countered spell's log line doesn't say it was countered; lands and enchantments whose condition is false resolve to nothing without a note | n/a | 1014 A | open: not started |
| PC-77 | wording | A face-down land is called "Face-down creature N"; its tap refusal says "turn it face up first"; the question that returns it reads "then becomes?"; a bounced token's line doesn't say it ceased to exist | 708.2, 111.7 | 1015 A+B | open: the table's public name doesn't know what a face-down permanent is; renaming touches every face-down line. The simulated player no longer tries to tap a face-down permanent's printed ability |
| PC-78 | state | "Whenever you discard one or more cards for the first time each turn, draw that many": drew one after four were discarded | 603.2c, 608.2h | 1016 A+B | fixed: "PC-78 …" (3 tests, `livePlayCouncilK`): the "first time each turn" check ran before the cards of one discard were counted together |
| PC-79 | state | "Create a token. Then, with the city's blessing, for each token you control that entered this turn, create a copy": the token was made, no copies | 608.2c | 1016 A+B | fixed: "PC-79 …" (3 tests, `livePlayCouncilK`). Open: a copy that must enter attacking is still by hand; whether a "tokens enter" trigger then fires once or twice was not checked |
| PC-80 | option | "Each player may …" asked in seat order, not active player first | 101.4, 608.2e | 1016 A+B | fixed: "PC-80 …" (2 tests, `livePlayCouncilK`): every "each player / each opponent" walk starts from the active player |
| PC-81 | wording | "that player: discard your hand, then that player: draw 5 cards?"; two target questions of two modes with the same words; "<card> — tap it?" | n/a | 1016 A+B (first), A (others) | fixed in part: "PC-81 …" (3 tests, `livePlayCouncilK`): the asked player is addressed plainly; two modes' target questions say what each is for. Open: "<card> — tap it?" |
| PC-82 | state | "Creature spells with flying you cast cost {1} less": never applied (three spells paid in full) | 601.2f | 1017 A+B | fixed: "PC-82 …" (10 tests, `livePlayCouncilL`): a spell has the keywords printed on its card, for cost changes and for "cast spells with flying from the top of your library"; a cost change the engine can't judge now leaves a note. Open: can't-cast rules about spells with a keyword; keywords a static gives to spells |
| PC-83 | question | A trigger that adds a counter and then asks "if there are four or more": the fourth counter did not count; no free cast was offered and no note | 608.2c | 1017 A+B | fixed: "PC-83 …" (`livePlayCouncilI`) |
| PC-84 | option | Lands that make coloured mana only for some spells (Dragon spells, a chosen creature type) are offered as colourless sources only | 106.6 | 1017 A | open: not reproduced; the simulated player and the phone's pay sheet share the rule |
| PC-85 | wording | A land's paid ability whose condition is false resolves with no word on any phone; a hideaway card is "Face-down creature N"; a Saga chapter with nothing exiled still makes an empty delayed trigger | n/a | 1017 A+B | open: not started |
| PC-86 | option | Ward {2} "paid by hand" by a player with one mana: the spell should have been countered | 702.21a | 1016 B | open: same design question as PC-52 (the pool is a helper, not a gate) |
| PC-87 | wording | A question that asks for two creatures says "tap an untapped creature you control?"; "X — becomes?"; "that player: create X …" with X not filled in; a 0-99 target question that doesn't say why | n/a | 1018 A+B | open: not started |
| PC-88 | option | The non-active player gets no priority on an empty stack in the main phases; nobody gets it in upkeep, draw or end of combat when nothing triggered | 117.3, 500.2 | 1018 A | open, by design: the table skips empty windows so a phone game moves; a player who wants to act there has no button for it. Gabo's call |
| PC-89 | note | The Kitt deck in the app has 101 cards beside its commander | 903.5a | 1018 A+B | not the engine: the deck list itself (`app-decks.json`) has 101 cards; the engine doesn't check deck size |
| PC-90 | option | A convoke question came after the mana sources named already covered the whole cost; all were tapped | 702.51 | 1018 B | open: not reproduced |

## Rulings (where the judges disagreed, or one judge was overruled)

- **"The other phones are never told about casts, targets, attacks and blocks"** (1002 A-11/B-05, 1003 A-08/B-04/B-05, 1004 B-08, 1005 A-10/B-09). Dismissed as stated: the judges read `seat-K.md`, which holds the log lines only. On the phone the stack card, the play feed ("Ana cast X", activations, triggers) and the attack marks on the table show these. What stays true is PC-33 (who a log line is about).
- **Two triggers of the same ability, no order question** (1002 A-05, 603.3b). Dismissed: the two triggers were two instances of one ability of one source; the engine asks each one's target as it goes on the stack, so the player decides which target resolves first; an order question between identical triggers would add nothing.
- **Hidden-information flags in game 1003** (six, automatic referee). Dismissed: cascade's exiled cards are public (702.85a); the engine asks its question before it moves them, and the name matched another player's hidden copy. The referee now knows (below).
- **Goad** (PC-06): 701.15b with 508.1d: a goaded creature attacks a player other than the goader "if able"; a cost to attack that player (508.1d: nobody must pay) makes it not able, so the goader stays a legal defender only then or when it is the only one. The engine offers exactly those.
- **A land "played" by an effect** (PC-18): 305.2b: an effect that lets a player play a land does not let them exceed their land plays, and 305.3: not on another player's turn. The engine asked "play it?" and the player said yes; it now keeps the card where it is and says why. (Better: not to offer it at all; not done.)
- **Triggers and a spell cast in the same resolution** (PC-19): 603.3b: triggers wait until a player would receive priority; the spell was cast during the resolution (608.2g), so it is under them.

## Referee improvements

`rules/scripts/judge-sim/referee.ts`:
- Hidden information: names the engine speaks in a cascade, discover or explore question are public for the rest of the turn (no more false alarms from game 1003).
- New checks, one per class of mistake the judges found that a machine can see: `offered-then-refused` (a question that starts "Not allowed:", or the note that the engine set the attack itself: PC-06); `land-on-stack` (PC-18); `departed-player` (life, poison or commander damage of a player who left still changing: PC-20); `game-over` (a step taken with one player left: PC-16); `stale-permission` ("until end of turn" / "until your next end step" permissions older than a full round: PC-07); `raw-id` and `garbled-words` (ids like c395, "(players are p0", "one a", "a a", "is it true that": PC-13, PC-14, PC-25); `left-game-words` (a loss and "on the bottom of the library" in the same step: PC-12).
- Two-player games: the first player's skipped draw (103.8a) is no longer flagged (a false alarm in game 1012).
- The `hidden-info` check caught PC-67 by itself in game 1014 (a hand card named in a public note).
- A face-down card named by the engine's own 708.9 line (revealed as it leaves or its owner leaves) is no longer flagged as a leak; tapped permanents at upkeep while a "doesn't untap" card is out are flagged `untap-check` (for a judge) instead of `untap-step` (both false alarms in game 1015).
- Not caught by a machine yet: a static ability that is simply not applied (PC-03), a wrong count (PC-05, PC-09), a missing trigger order question (PC-10), stack order (PC-19). Those need a judge.

## Left by hand (cards the engine says to do by hand, seen in these games)

- Games 1002 to 1006 (first play): no "by hand" note in any record.
- Game 1001 (three of the newest decks, before the "new cards" session shipped them): many unknown-card notes; not judged.
- Game 1005 replayed after the fixes: "replace the draw by hand" for a "the first time you would draw each turn" replacement (two notes).

## Shipped

| Batch | develop | Table server version | OTA update group | What |
|---|---|---|---|---|
| 1 | `a51d5ee` | `77e0f958-8a30-4a97-8939-b10e241b9003` | `4140d409-0085-476a-9a56-98cc8bb11756` | PC-01..PC-24 (21 fixed) |
| 2 | `aeb01c7` | `556d6157-1270-41f7-a853-e27cb99d3ea1` | `6c89dee9-2e60-4902-a4d0-cc05e4a07855` | PC-39..PC-51 |
| 3 | `700211f` | `f5313f04-4f88-4426-8ba8-d5b0d2f9e852` | `b8b18553-8dc1-4909-b423-9e0f4aa2dd4b` | PC-59..PC-67 |
| 4 | `5178024` | `1bd8e64d-26a4-456e-95d4-fcf13e30e8ff` | `345b80d1-d655-4ae3-9516-a31029869a50` | PC-71, PC-73, PC-78..PC-83 |

## Not done

Where the night stopped (2026-12-10), exactly:

- **The judges' reports are not clean yet.** The last five games (1014 to 1018) still brought 2, 0, 2, 2 and 0 new wrong-game-state findings. Game 1015 was the only one where neither judge found a wrong state, a wrong option or a missing question. More games would find more.
- **Totals.** 17 games judged by two judges each (1002 to 1018; 1001 was calibration only), every one of the 31 decks in two judged games, two two-player games, two three-player games. 90 ledger entries: 52 fixed, 2 fixed in part, 34 open, 1 that stopped happening after other sessions' merges (PC-62), 1 that is the deck list and not the engine (PC-89). By kind: wrong game state 25 found, all fixed but PC-62; hidden information 4 found, 3 fixed, 1 open (PC-32, seen once by one judge and not reproduced); wrong option 25 found, 14 fixed, 1 in part, 10 open; missing question 7 found, 2 fixed, 5 open; wording 26 found, 9 fixed, 1 in part, 16 open; left by hand 2, open.
- **Open because they are Gabo's call, not bugs to fix alone:** a payment that falls short is accepted with a "pay it by hand" note, even when the player could not have paid (PC-52, PC-86); empty priority windows are skipped (PC-88); a replacement order is asked once and remembered (PC-68); the engine sets the attack itself after three refused tries (PC-75).
- **Open because they are not small:** "other targets" that mean "other than the first target" (PC-72); miracle (PC-53); a face-down permanent that is not a creature is still called "Face-down creature N" (PC-77); most of the wording list.
- **Single-judge findings not reproduced in a scene:** PC-55, PC-57, PC-74, PC-84, PC-90 are open and unproven either way. The fixes of this night were for findings both judges made, or that the record plus the code already proved.
- **Never exercised by the simulated players, so never judged:** face-down play (morph, manifest, disguise, cloak: game 1016 had the deck and never played a card face down), cascade in the second cascade game, a goaded creature with a choice of players in a two-player game, a commander that keeps its counters between zones, casting from the top of the library, ninjutsu, "may play until your next end step" being used. The simulated player does not cast from the library top and no longer taps a face-down permanent for mana.
- **No long game.** Game 1018 was asked for 40 rounds and ended on turn 17; the longest game was 44 turns (1005).
- **Not replayed after its fixes:** only game 1005 was replayed (after batch 1). The other fixes are held by their tests, not by a replay of the game that found them.
- **Tests that could not be shown to fail without the fix:** PC-41 to PC-45 (the fix agent did not revert shared files); PC-62 passes without any edit.
- **Timing test.** `__tests__/unit/hooks/allWillBeOne.test.tsx` failed twice on its time limit while other sessions loaded the machine (load average above 40) and passes alone; it was not changed.
- **Not tried on real phones.** Everything here was checked through the phone path in tests and by the table server's smoke test, not on two devices.
