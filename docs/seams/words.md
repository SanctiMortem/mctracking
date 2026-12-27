# Class "words": repaired

Branch claude/seams-words. Commits: 1d038f37 (repairs), 7077c0b5 (four checks), 59f34bfc (the seams branch at 49e34265 merged in), 501c11a8 and 1500a31b (whose number it is; tests).
Tests are in `__tests__/unit/rules/seamWords.test.ts` unless another file is named.

## The constructions

- `rules/stack/follows.ts`: what later instructions depend on an answer; every question of a resolving spell or ability goes through it ("… Then: …"). `matters.ts` does it for "as it enters, choose", `costGives.ts` for kicker and bargain.
- `rules/stack/durations.ts`: one full table of duration words.
- Face-down objects: `called` in the resolver; `faceDownNames.test.ts` forbids `objInfo(…)?.name || …` in rules/stack and rules/engine.
- `rules/engine/overlayWords.ts`: a line for every lasting change, an exhaustive switch over the overlay events (a new event doesn't compile without its line).
- `rules/engine/toldOnce.ts`: a permanent that enters tapped is told once.
- `rules/stack/thatOne.ts` (asked for later): the object of an amount is named where "it" would be another.
- Checks in `rules/scripts/invariants/sentences.ts`: "the question says what follows", "what lasts is said", "a face-down object is named by what it is", "a line only for a change"; each has a planted-fault test in invariants.test.ts. `wordsRecords.test.ts` goes over the deck records.

## The 20 faults: all repaired (1d038f37)

| Fault | Where now | Test |
|---|---|---|
| 1 choose a number, colour, type, player | follows.ts, matters.ts | "a number…", "an opponent…", "a creature type…"; wordsRecords |
| 2 sacrifice, discard, put: what depends on it | follows.ts | "a sacrifice, a discard, a card put onto the battlefield…" |
| 3 target question beginning "if you do" | live.ts targetsFor | seamWords, first group |
| 4 "next time" shield | resolve.ts prevent_damage | seamWords, first group |
| 5 piles | resolve.ts piles | seamWords; Spanish scene |
| 6 "cast one of them now?" | resolve.ts impulse, cast_free | seamWords; liveRound3Combat |
| 7 effect and duration in the question which object | follows.ts, durations.ts | "an object: what happens to it…" |
| 8 explore | keywordActions.ts | seamWords |
| 9 collect evidence | resolve.ts may, follows.ts | seamWords |
| 10 kicker | costGives.ts | seamWords |
| 11 face-down permanent called "it" | `called` | faceDownNames.test |
| 12 "until your next turn" read by all | durations.ts lastsNamed | seamWords |
| 13 whose creatures must attack | overlayWords.ts | seamWords |
| 14 `becomes` without a line | overlayWords.ts | seamWords; invariants.test |
| 15 waiting one-shot effects without a line | overlayWords.ts | seamWords; invariants.test |
| 16 "its mana value" when the number is known | resolve.ts reveal_until | "found no nonlegendary creature cards with mana value less than …" |
| 17 "put it onto the battlefield?" | resolve.ts reveal_until | seamWords, last group but two |
| 18 taken cards enter face down | words.ts dig | "cards taken from the top that enter face down" |
| 19 a search that reveals | words.ts search_library | "a search that reveals what it finds says so" |
| 20 what happens to the target player | live.ts playerTargets | seamWords (the piles' player; the other shape has no scene of its own) |

## From the scenes

| Item | State |
|---|---|
| S-ST-12 | Repaired: no "by hand" at the resolution when the countered spell is exiled. Open: the clause itself (a countered spell to its owner's hand) is still not read for an ordinary spell; that is an engine gap, not wording. Test: "a countered spell that is exiled" |
| S-ST-13, S-DM-26, S-PL-17, S-CZ-08, S-RZ-06, S-LY-22, S-CP-04, S-CP-05 | Repaired in 1d038f37, tests in seamWords |
| S-CZ-06 | Wording repaired; its script entry was already repaired by others |
| S-TR-20 | Repaired: a delayed trigger that finds its object phased out says so |
| S-TR-31 | Not a fault on the phone: the line above the question already names what set the trigger off (`question.trig`); the scene printed only the text. A test holds it |
| S-TR-37 | Repaired by the same note as S-TR-20; no scene test of its own |
| S-RZ-23 | "exile → exile" repaired ("stays in exile"), tested. Its other entry (616.1, who chooses between madness and the replacement) is not wording: skipped |
| "Turned Face-down creature 1 face up" | Repaired: names the card, to everyone |

## Rulings (a), (b), (c)

(a) toldOnce.ts, describe.ts; (b) `saysCast` in live.ts at the three places a spell goes on the stack; (c) describe.ts `keptWords`. Tests in seamWords.

## Whose number it is (asked for later)

"On it" and "its" stay only when nothing else in the sentence can be "it". Otherwise: "that creature's power", "that permanent's mana value", "the counters that creature has", or "… the creature that left had". The object's state now is passed in by the engine (`WordsEnv.that`) at every place a question or a stack label is built. When an ability's only object is its own target, "its" stays, because the number is the target's. A caller that passes nothing gets the look-back wording for counters, which the two older tests ask for: only the test and dossier tools do that.

## Found on the way

- The computer player recognised four questions by `ask.key` and no longer did once "Then: …" was put around them. It now reads the question inside (`askedFirst` in ask.ts).

## Merges

2cd63c6e and 853de71a merge claude/engine-seams-dd5212 at 44727727 and 7b4a1764; the coordinator's 34f96d42 then took the branch in. A last small commit follows it (two names in resolve.ts that skipped the face-down name).
In resolve.ts and run.ts the engine-seams side stands for boards, controllers and last-known information.

- The audit scripts (rules/scripts/audit/stage.ts) match a rule on the question's own words (`ownWords` in ask.ts), not on its "Then: ..." part. One script pattern in r2-h.ts was narrowed.
- Answer key: six facts changed because they quoted old wording or an old "Tapped X" line: R2-119.2, R2-194.0, R2-199.1 and .2, R3-172, R5-155.0, R5-186.1. R3-172 and R5-186.1 were made narrower.
- The "log truth" check knows that a countered spell's card has left the stack once the same step has moved it.

## Existing tests with the old wording updated

liveEffects3b, playCouncilEngine PC-02, playCouncilEngine2 PC-47, clausePass (3 records), auditR1b, councilB07, livePlayCouncilJ PC-65, coverageAudit2, liveRound3Combat, aiRound2Ans.

## Results

- tsc 23 (baseline). Answer key: 7144 hold, 0 known faults, 8 manual, 0 FAIL; general 3960 of 3960.
- Unit tests: 572 of 574 files reported (the full run was stopped on soloWayForward). Failing, and failing the same way on 5360b0b1 (without this branch): countedMana, grantedTriggerPrompt, manaSheet, manaTriggers, pass3Phone, seeUse2Phone, chosenNotes, services/commanders, services/matches, services/matchEvents. Also replayLibrary (below).
- soloWayForward was stopped after about 7 minutes without finishing, here and on 5360b0b1. Not looked into further; the cause is not established. StatsComponents is a file whose tests are all skipped.

## Replay library

Measured at 853de71a against 7b4a1764: games that differ here, there, and only here; then the names of the last.
305 279 26 []
castingCostsDec22-10 judgesCasting-16 judgesCasting-18 judgesCasting-31 judgesCasting-32 judgesKeywords-5 judgesLayers-17 judgesLayers-20 judgesLayers-21 judgesLayers-6 judgesLayers-7 judgesPay-46 judgesReplace-17 judgesSba-1 judgesTriggers-27 judgesTriggers-28 judgesTriggers-29 judgesTriggers-30 judgesTriggers-31 keywordGranted-3 liveEffects3b-1 liveNight2Rooms-6 liveTriggersCast-4 liveTriggersCast-5 liveTriggersCast-9 liveZonesCopies-2

Kinds that came from this branch, counted before the last merges (1500a31b against 49e34265; not counted again): `seq` in 249 games (the cast line is an event of its own; fewer tap events), `rules.notes` 68 (4 of them on the base too), `rules.recent` 11, `context.lki.name` 3. No recorded game went another way. Nothing re-recorded.

## Disputed

None.

## Open

S-ST-12's clause for ordinary spells (engine gap); choosing X without the effect said; gift; exert; a draw replacement done by hand; what amass, the Ring, connive and venture did; grant and becomes choices; which card a reveal shows; castPayment. The 282 `manual(` instructions were not read one by one. Collect evidence X says the exile twice ("choose X, then exile ... Then: exile ...").

## Sites

Line numbers are those of the sweep (commit 7fe29988). {'safe': 149, 'fixed': 42, 'guarded': 4, 'open': 20, 'settled': 3}

| site | in | verdict now |
|---|---|---|
| rules/stack/resolve.ts:1361 | shuffleNow | safe |
| rules/stack/resolve.ts:1410 | shuffleNow | safe |
| rules/stack/resolve.ts:1423 | shuffleNow | safe |
| rules/stack/resolve.ts:1498 | amount | safe |
| rules/stack/resolve.ts:1663 | amount | safe |
| rules/stack/resolve.ts:1699 | chosenQuestion | safe |
| rules/stack/resolve.ts:2117 | objects | fixed (fault 2: follows.ts, fault 7: follows.ts (own effect with its duration)) |
| rules/stack/resolve.ts:2143 | objects | fixed (fault 2: follows.ts, fault 7: follows.ts (own effect with its duration)) |
| rules/stack/resolve.ts:2177 | objects | fixed (fault 2: follows.ts, fault 7: follows.ts (own effect with its duration)) |
| rules/stack/resolve.ts:2240 | attackWhom | guarded by faceDownNames.test |
| rules/stack/resolve.ts:2315 | tokensEnterAttacking | safe |
| rules/stack/resolve.ts:2320 | tokensEnterAttacking | safe |
| rules/stack/resolve.ts:2353 | divideAmong | safe |
| rules/stack/resolve.ts:2535 | condition | safe |
| rules/stack/resolve.ts:2723 | payRest | safe |
| rules/stack/resolve.ts:2740 | payRest | safe |
| rules/stack/resolve.ts:2750 | payRest | safe |
| rules/stack/resolve.ts:2793 | payment | open, not a fault shown by play: text built elsewhere (variable), not followed |
| rules/stack/resolve.ts:2836 | payment | safe |
| rules/stack/resolve.ts:2854 | formFor | safe |
| rules/stack/resolve.ts:2877 | castPayment | open, not a fault shown by play: castPayment throws without known(): cards drawn or revealed before may not be shown, not played |
| rules/stack/resolve.ts:2878 | castPayment | open, not a fault shown by play: castPayment throws without known(): cards drawn or revealed before may not be shown, not played |
| rules/stack/resolve.ts:3100 | newTargetsFor | safe: a button keeps the target it has |
| rules/stack/resolve.ts:3215 | case 'mill' | safe |
| rules/stack/resolve.ts:3256 | case 'discard' | safe |
| rules/stack/resolve.ts:3266 | case 'discard' | fixed (fault 2: follows.ts) |
| rules/stack/resolve.ts:3359 | case 'destroy' | safe |
| rules/stack/resolve.ts:3426 | case 'sacrifice_rest' | safe |
| rules/stack/resolve.ts:3761 | case 'grant' | open, not a fault shown by play: choice inside grant/becomes: use not in the text, not played |
| rules/stack/resolve.ts:3816 | case 'becomes' | open, not a fault shown by play: choice inside grant/becomes: use not in the text, not played |
| rules/stack/resolve.ts:3857 | case 'prevent_damage' | fixed (fault 4: "then" said with the shield) |
| rules/stack/resolve.ts:3926 | case 'search_library' | safe |
| rules/stack/resolve.ts:3945 | case 'search_library' | safe |
| rules/stack/resolve.ts:3975 | case 'search_library' | fixed (fault 19: "reveal it") |
| rules/stack/resolve.ts:4043 | case 'move' | safe |
| rules/stack/resolve.ts:4060 | case 'move' | safe |
| rules/stack/resolve.ts:4095 | case 'surveil' | safe |
| rules/stack/resolve.ts:4232 | case 'may' | fixed (fault 9: follows.ts) |
| rules/stack/resolve.ts:4289 | case 'for_each' | guarded by "the question says what follows" |
| rules/stack/resolve.ts:4341 | case 'piles' | fixed (fault 5: fate of both piles, the player named) |
| rules/stack/resolve.ts:4345 | case 'piles' | fixed (fault 5: fate of both piles, the player named) |
| rules/stack/resolve.ts:4369 | case 'choose_one' | safe |
| rules/stack/resolve.ts:4401 | case 'dig' | safe |
| rules/stack/resolve.ts:4435 | case 'dig' | fixed (fault 18: face down, may be cast) |
| rules/stack/resolve.ts:4450 | case 'dig' | safe |
| rules/stack/resolve.ts:4519 | case 'reveal_until' | fixed (fault 17: card, state and rest named) |
| rules/stack/resolve.ts:4534 | case 'reveal_until' | safe |
| rules/stack/resolve.ts:4547 | case 'roll_die' | safe |
| rules/stack/resolve.ts:4592 | case 'cast_free' | safe |
| rules/stack/resolve.ts:4605 | case 'cast_free' | safe |
| rules/stack/resolve.ts:4623 | case 'cast_free' | fixed with FAULT-6 |
| rules/stack/resolve.ts:4632 | case 'cast_free' | safe |
| rules/stack/resolve.ts:4642 | case 'cast_free' | safe |
| rules/stack/resolve.ts:4660 | case 'cast_free' | safe |
| rules/stack/resolve.ts:4664 | case 'cast_free' | safe |
| rules/stack/resolve.ts:4702 | case 'cast_free' | safe |
| rules/stack/resolve.ts:4721 | case 'cast_free' | safe |
| rules/stack/resolve.ts:4756 | case 'impulse' | fixed (fault 6: what a no does, the cards that can't be cast) |
| rules/stack/resolve.ts:5019 | case 'add_mana' | safe |
| rules/stack/resolve.ts:5037 | case 'add_mana' | safe |
| rules/stack/resolve.ts:5146 | case 'remove_counters' | fixed (fault 11: `called`; faceDownNames.test) |
| rules/stack/resolve.ts:5161 | case 'remove_counters' | fixed (fault 11: `called`; faceDownNames.test) |
| rules/stack/resolve.ts:5213 | case 'move_counters' | fixed (fault 11: `called`; faceDownNames.test) |
| rules/stack/resolve.ts:5245 | case 'random_counter' | safe |
| rules/stack/resolve.ts:5363 | case 'reveal' | open, not a fault shown by play: what the reveal decides is not said; not played |
| rules/stack/resolve.ts:5375 | case 'reveal' | fixed: follows.ts |
| rules/stack/resolve.ts:5414 | case 'search_player' | safe |
| rules/stack/resolve.ts:5437 | case 'look_at' | safe |
| rules/stack/resolve.ts:5445 | case 'look_at' | safe |
| rules/stack/resolve.ts:5460 | case 'choose' | fixed (fault 1: follows.ts through ask(); matters.ts for "as it enters") |
| rules/stack/resolve.ts:5472 | case 'choose' | fixed: follows.ts |
| rules/stack/resolve.ts:5503 | case 'choose' | fixed (fault 1: follows.ts through ask(); matters.ts for "as it enters", fault 9: follows.ts) |
| rules/stack/resolve.ts:5513 | case 'choose' | fixed (fault 1: follows.ts through ask(); matters.ts for "as it enters") |
| rules/stack/resolve.ts:5525 | case 'choose' | fixed (fault 1: follows.ts through ask(); matters.ts for "as it enters") |
| rules/stack/resolve.ts:5678 | case 'reselect_attack_target' | guarded by faceDownNames.test |
| rules/stack/resolve.ts:5707 | case 'reselect_attack_target' | safe |
| rules/engine/live.ts:674 | openingHands | safe |
| rules/engine/live.ts:682 | openingHands | safe |
| rules/engine/live.ts:1003 | checkBattles | safe |
| rules/engine/live.ts:1216 | permissionFor | safe |
| rules/engine/live.ts:1263 | pushTriggers | safe |
| rules/engine/live.ts:1317 | pushTriggers | safe |
| rules/engine/live.ts:1393 | announceDivision | safe |
| rules/engine/live.ts:1449 | playerTargets | fixed (fault 20: what happens to the player) |
| rules/engine/live.ts:1463 | playerTargets | fixed (fault 20: what happens to the player) |
| rules/engine/live.ts:1504 | choosePlayer | safe |
| rules/engine/live.ts:1508 | choosePlayer | safe |
| rules/engine/live.ts:1617 | ninjutsu | safe |
| rules/engine/live.ts:1788 | targetsFirst | fixed (fault 3: targetsFor: the instruction before comes with it) |
| rules/engine/live.ts:1926 | askTargets | fixed (fault 3: targetsFor: the instruction before comes with it) |
| rules/engine/live.ts:2006 | pickYield | safe |
| rules/engine/live.ts:2014 | pickYield | safe |
| rules/engine/live.ts:2198 | payMana | safe |
| rules/engine/live.ts:2215 | payMana | safe |
| rules/engine/live.ts:2497 | cast | safe |
| rules/engine/live.ts:2619 | cast | safe |
| rules/engine/live.ts:2682 | cast | fixed (fault 10: costGives.ts) |
| rules/engine/live.ts:2693 | cast | safe |
| rules/engine/live.ts:2710 | cast | open, not a fault shown by play: "choose X" without what X does; phone may show the card, not played |
| rules/engine/live.ts:2718 | cast | fixed (fault 10: costGives.ts) |
| rules/engine/live.ts:2719 | cast | fixed (fault 10: costGives.ts) |
| rules/engine/live.ts:2731 | cast | fixed: costGives.ts |
| rules/engine/live.ts:2739 | cast | open, not a fault shown by play: bargain / gift: what it gives is not said, not played |
| rules/engine/live.ts:2748 | cast | safe |
| rules/engine/live.ts:2782 | cast | safe |
| rules/engine/live.ts:2797 | cast | safe |
| rules/engine/live.ts:2810 | cast | safe |
| rules/engine/live.ts:2839 | cast | safe |
| rules/engine/live.ts:2863 | cast | safe |
| rules/engine/live.ts:2897 | cast | safe |
| rules/engine/live.ts:2916 | cast | safe |
| rules/engine/live.ts:3037 | cast | safe |
| rules/engine/live.ts:3150 | cast | safe |
| rules/engine/live.ts:3413 | turnFaceUp | safe |
| rules/engine/live.ts:3446 | unlock | safe |
| rules/engine/live.ts:3562 | payCosts | safe |
| rules/engine/live.ts:3574 | payCosts | safe |
| rules/engine/live.ts:3611 | payCosts | safe |
| rules/engine/live.ts:3653 | payCosts | safe |
| rules/engine/live.ts:3671 | payCosts | safe |
| rules/engine/live.ts:3678 | payCosts | safe |
| rules/engine/live.ts:3735 | payCosts | safe |
| rules/engine/live.ts:3767 | payCosts | safe |
| rules/engine/live.ts:3777 | payCosts | safe |
| rules/engine/live.ts:3799 | payCosts | safe |
| rules/engine/live.ts:3825 | payCosts | safe |
| rules/engine/live.ts:3906 | activate | open, not a fault shown by play: "choose X" without what X does; phone may show the card, not played |
| rules/engine/live.ts:3914 | activate | safe |
| rules/engine/live.ts:3929 | activate | safe |
| rules/engine/live.ts:4186 | payWhileResolving | open, not a fault shown by play: "choose X" without what X does; phone may show the card, not played |
| rules/engine/live.ts:4722 | resolveTop | safe |
| rules/engine/live.ts:4778 | nextStep | open, not a fault shown by play: exert: cost said, gain not; not played |
| rules/engine/live.ts:5194 | askAttackers | safe |
| rules/engine/live.ts:5202 | askAttackers | safe |
| rules/engine/live.ts:5211 | askAttackers | safe |
| rules/engine/live.ts:5218 | askAttackers | safe |
| rules/engine/live.ts:5254 | askAttackers | safe |
| rules/engine/live.ts:5341 | askBlockers | safe |
| rules/engine/live.ts:5349 | askBlockers | safe |
| rules/engine/live.ts:5375 | askBlockers | safe |
| rules/engine/live.ts:5379 | askBlockers | safe |
| rules/engine/live.ts:5451 | askDamage | safe |
| rules/engine/replace.ts:196 | remember | safe |
| rules/engine/replace.ts:340 | total | safe |
| rules/engine/replace.ts:707 | inHand | safe |
| rules/engine/replace.ts:742 | inHand | safe |
| rules/engine/replace.ts:753 | inHand | open, not a fault shown by play: "with its effect" does not say which effect; not played |
| rules/engine/replace.ts:797 | entersInstead | safe |
| rules/engine/replace.ts:820 | destination | safe |
| rules/engine/replace.ts:896 | outcome | safe |
| rules/engine/replace.ts:964 | charsBefore | safe |
| rules/engine/replace.ts:1038 | charsBefore | safe |
| rules/engine/replace.ts:1078 | charsBefore | fixed (fault 1: follows.ts through ask(); matters.ts for "as it enters") |
| rules/engine/replace.ts:1086 | charsBefore | fixed (fault 1: follows.ts through ask(); matters.ts for "as it enters") |
| rules/engine/replace.ts:1092 | charsBefore | fixed (fault 1: follows.ts through ask(); matters.ts for "as it enters") |
| rules/engine/replace.ts:1099 | charsBefore | fixed (fault 1: follows.ts through ask(); matters.ts for "as it enters") |
| rules/engine/replace.ts:1123 | charsBefore | safe |
| rules/engine/replace.ts:1169 | charsBefore | safe |
| rules/engine/replace.ts:1254 | among | safe |
| rules/engine/run.ts:279 | armorChosen | safe |
| rules/engine/run.ts:353 | enchantPlayers | safe |
| rules/engine/run.ts:964 | batch | safe |
| rules/engine/run.ts:1131 | enchantPlayers | safe |
| rules/engine/run.ts:1139 | enchantPlayers | safe |
| rules/engine/combat.ts:1296 | key | safe |
| rules/engine/turn.ts:283 | skips | safe |
| rules/engine/keywordActions.ts:55 | inChosenOrder | safe |
| rules/engine/keywordActions.ts:127 | case 'cascade' | safe |
| rules/engine/keywordActions.ts:159 | case 'hideaway' | safe |
| rules/engine/keywordActions.ts:207 | case 'populate' | safe |
| rules/engine/keywordActions.ts:270 | case 'amass' | open, not a fault shown by play: result of the choice (Army counters, Ring-bearer, counter for a nonland, room effects) not in the text; not pl |
| rules/engine/keywordActions.ts:353 | case 'manifest dread' | safe |
| rules/engine/keywordActions.ts:414 | case 'blight' | safe |
| rules/engine/keywordActions.ts:469 | case 'recruit' | safe |
| rules/engine/keywordActions.ts:492 | case 'bolster' | safe |
| rules/engine/keywordActions.ts:531 | case 'harness' | open, not a fault shown by play: result of the choice (Army counters, Ring-bearer, counter for a nonland, room effects) not in the text; not pl |
| rules/engine/keywordActions.ts:655 | playerKinds | safe |
| rules/engine/keywordActions.ts:678 | connive | open, not a fault shown by play: result of the choice (Army counters, Ring-bearer, counter for a nonland, room effects) not in the text; not pl |
| rules/engine/keywordActions.ts:704 | onField | fixed (fault 8: both answers said) |
| rules/engine/keywordActions.ts:727 | enter | open, not a fault shown by play: result of the choice (Army counters, Ring-bearer, counter for a nonland, room effects) not in the text; not pl |
| rules/engine/keywordActions.ts:738 | enter | open, not a fault shown by play: result of the choice (Army counters, Ring-bearer, counter for a nonland, room effects) not in the text; not pl |
| rules/engine/keywordActions.ts:750 | manifest | safe |
| rules/engine/keywordAbilities.ts:533 | byHand | safe |
| rules/engine/keywordAbilities.ts:567 | keywordEntryEvents | safe |
| rules/engine/keywordAbilities.ts:740 | champion | safe |
| rules/engine/keywordAbilities.ts:762 | champion | safe |
| rules/engine/keywordAbilities.ts:838 | fabricate | safe |
| rules/engine/keywordAbilities.ts:867 | myriad | safe |
| rules/engine/live.ts ~4575 (pump) | resolution note | fixed (fault 12: durations.ts + the player named) |
| rules/engine/live.ts ~4585–4589 | resolution note | fixed (fault 12: durations.ts + the player named, fault 14: overlayWords.ts) |
| rules/engine/live.ts ~4591–4597 | resolution note | fixed (fault 12: durations.ts + the player named, fault 13: whose creatures) |
| rules/engine/live.ts, the other note()/said lines | live | safe |
| rules/engine/replace.ts 747 | drawReplacement | safe: an amount about "it" doesn't reach it |
| rules/engine/replace.ts, the rest | replace | safe |
| rules/stack/resolve.ts 3220 | reveal_until inside a draw | safe: an amount about "it" doesn't reach it |
| rules/stack/resolve.ts 5210 | move_counters | guarded by faceDownNames.test |
| rules/stack/resolve.ts, the other say() | resolve | safe |
| rules/engine/run.ts | run | safe |
| rules/engine/keywordAbilities.ts | keywordAbilities | safe |
| rules/engine/shields.ts | shields | safe |
| rules/engine/combat.ts | combat | safe |
| the four files, `manual(` | resolve, keyword actions | open: the 282 instructions by hand were not read one by one |
| rules/engine/live.ts ~4575–4598 | resolution note | fixed (fault 15: overlayWords.ts (exhaustive)) |
| rules/stack/resolve.ts ~4510 | reveal_until | fixed (fault 16: the number) |
| tap |  | settled by the lead: fixed (game/describe.ts, rules/engine/toldOnce.ts) |
| move to the battlefield of a resolved spell |  | settled by the lead: fixed (game/describe.ts, rules/engine/toldOnce.ts) |
| move to the top of a library |  | settled by the lead: fixed (game/describe.ts, rules/engine/toldOnce.ts) |
| goad |  | safe |
| draw, mill, counter, player_counter, poison, attach |  | safe |
| life, control, transform, reveal |  | safe |
| token_create |  | safe |
| the other 32 |  | safe |
| search_library |  | fixed (fault 19: "reveal it") |
| delayed |  | fixed (overlayWords.ts says every end) |
| grant_all |  | open, not a fault shown by play: "an ability" when it has no keywords (25 deck cards); I did not check where a static's words are shown |
| whenWords any_of (533) |  | open, not a fault shown by play: only the first event is said; 46 deck cards have such an event, none seen in a delayed trigger, the only place |
| duration `permanent` on becomes, grant, gain_control |  | safe |
| the rest |  | safe |
