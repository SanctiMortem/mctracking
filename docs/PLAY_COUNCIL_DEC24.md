# Play council, 2026-12-24

Branch `claude/play-council-d7bf99`, from `464d3c5`. The owner: "the bot taps the lands, for example Oran-Rief, the
Vastwood, for the counters even when no creature has entered that turn, and does stuff like that." This council played
full games and staged each deck's signature interactions with the real cards, then fixed what it found.

Nothing here was tried on a real phone.

## The computer, before and after

Same deals before (`464d3c5`) and after (`79fed5b`: this branch with develop `a9d91a6` merged in), counted by the same
`rules/scripts/ai-audit.ts`, computer against computer, without Smart AI plans. Total, and per 100 games.

| Count (per 100 games) | 2 players, before | after | 4 players, before | after |
|---|---|---|---|---|
| Games | 174 | 174 | 36 | 36 |
| Abilities that did nothing | 232 (133.3) | 1 (0.6) | 43 (119.4) | 5 (13.9) |
| Spells that did nothing | 28 (16.1) | 0 (0.0) | 4 (11.1) | 0 (0.0) |
| Plays the engine refused | 354 (203.4) | 0 (0.0) | 30 (83.3) | 0 (0.0) |
| Land in hand not played | 2 (1.1) | 4 (2.3) | 0 (0.0) | 0 (0.0) |
| Castable commander held | 4 (2.3) | 0 (0.0) | 0 (0.0) | 0 (0.0) |
| Died with a useful blocker unused | 4 (2.3) | 0 (0.0) | 0 (0.0) | 0 (0.0) |
| Attacker died for nothing | 4 (2.3) | 10 (5.7) | 0 (0.0) | 1 (2.8) |
| Harm to its own things | 37 (21.3) | 0 (0.0) | 3 (8.3) | 0 (0.0) |
| Bad discard | 0 (0.0) | 0 (0.0) | 0 (0.0) | 0 (0.0) |
| Mana made and lost | 105 (60.3) | 100 (57.5) | 33 (91.7) | 51 (141.7) |
| Turn with nothing done, though it could | 1 (0.6) | 1 (0.6) | 0 (0.0) | 0 (0.0) |
| Animated, then no attack | 131 (75.3) | 1 (0.6) | 33 (91.7) | 0 (0.0) |
| Help given to an opponent | 35 (20.1) | 0 (0.0) | 28 (77.8) | 0 (0.0) |
| Main phase lost to a refusal | 73 (42.0) | 0 (0.0) | 22 (61.1) | 0 (0.0) |
| Small ability before a castable spell | 433 (248.9) | 7 (4.0) | 142 (394.4) | 1 (2.8) |
| Attack tax not paid | 53 (30.5) | 0 (0.0) | 0 (0.0) | 0 (0.0) |
| No attack while dominating | 3 (1.7) | 0 (0.0) | 33 (91.7) | 0 (0.0) |
| Haste creature cast, no attack, no reason | 2 (1.1) | 3 (1.7) | 4 (11.1) | 2 (5.6) |
| Haste creature held, with a reason | 29 (16.7) | 42 (24.1) | 3 (8.3) | 13 (36.1) |
| Lands and nothing else, castable spell in hand | 4 (2.3) | 0 (0.0) | 1 (2.8) | 0 (0.0) |

- Games with at least one of these (mana lost and "held, with a reason" aside): **138 of 174 before, 19 after** with 2 players;
  **34 of 36 before, 7 after** with 4.
- Per own turn, 2 players: 3.69 mana spent and 0.91 cards cast before, 4.34 and 1.16 after. 4 players: 3.06 and 0.79, then 3.88 and 1.07.
- Two players: 174 wins, 16.7 turns on average (173 wins, 17.8 turns). Four: 13 of 36 end within 30 turns (12).
- Oran-Rief, the owner's example: 36 useless activations before, none after.
- Not better: mana lost with 4 players. Worse, small: attackers that die for nothing (10 games' worth; it attacks more) and lands not played (Aggressive Mining, which forbids it, in those that were checked).
- Decision time: 1.15 to 1.35 times the start's before the merge (busy Mac, median under 1 ms); not measured again on the merged code.
- Left out of both: seed 4 (Toph, Hardheaded Teacher against Landing Party). After the changes Scute Swarm passes 1,000 permanents and
  each step takes 6 to 10 s, so it was never finished.

## How the computer decides now

- `rules/ai/useful.ts`: "would this do anything right now?", from the engine's own object matcher, counts, conditions and
  target check. Every effect must certainly do nothing for a play to be skipped; what it can't judge counts as useful.
  It also reads whether an effect helps or harms its target, looking inside "if", "may" and modes.
- `rules/ai/worth.ts`: what a play is worth on this board: modes, X, sweepers, removal targets, who a player choice helps.
- `rules/ai/pay.ts`: pays through every colour a permanent can make now, wasting least; creature lands and utility lands last.
- `rules/ai/player.ts`, `driver.ts`: spells before small abilities; a refused action leads to another decision, not a pass;
  fetch lands are cracked; one opponent is weighed for each attack; pairs of blockers, commander damage, poison, attack
  taxes and the swing back count.
- No card names anywhere: only effect kinds, numbers and the seat's own redacted view.

## Findings

### The computer (PC-20 to PC-39, PC-50 on; tests `aiUseful`, `aiSensible`)

| Id | What it did | State |
|---|---|---|
| PC-00 | Paid for abilities and spells that would do nothing (Oran-Rief, Wirewood Lodge, Gavony Township, Staff of Domination) | fixed |
| PC-20 | One refused action ended the whole main phase | fixed |
| PC-21 | Animated lands and stayed home | fixed (see PC-57); never animates to block, by decision |
| PC-22, PC-23 | Helped the opponent's creatures; removed its own permanents | fixed |
| PC-24 | Spent its mana on small abilities before its spells | fixed |
| PC-25 | Ignored 21 commander damage, attacking and blocking | fixed |
| PC-26 | Attacked into double blocks; ignored "can't be blocked by" rules | fixed |
| PC-27 | Sat still with a dominating board | fixed |
| PC-28 | Declared attacks whose tax it didn't pay | fixed: PC-67 |
| PC-29 | Removal on indestructible or worthless targets | fixed (conditions on the target: PC-56) |
| PC-30 | Discards, hideaway, costs and tutors by mana value alone | fixed |
| PC-31 | Cast sweeping enters triggers as "develop the board" | fixed |
| PC-32 | Land choice (bounce land first, colours) | fixed |
| PC-33 | Always the first mode, the first ability, the wrong player | fixed |
| PC-34 | Never cracked a fetch land (it looked for the wrong effect name) | fixed |
| PC-35 | Read only the first mana ability of a land or rock | fixed |
| PC-36 | Damage and fights that kill nothing | fixed |
| PC-37 | Paid life it didn't have, ended its own turn, paid {X} for 0 | fixed |
| PC-38 | Mana rocks sacrificed early, "unblockable" on a creature staying home | fixed |
| PC-39 | Tried to play a transforming card's land back as a land | fixed |
| PC-49a | A card's name in a question decided the answer | fixed |
| PC-50 to PC-55 | Abilities as they are now, one opponent per attack, survival blocks, stalemates, escape, ward and champion costs | fixed |
| PC-56 | Removal with a condition aimed at what it can't destroy (Fatal Push) | fixed |
| PC-57 | Creature lands never attacked | fixed |
| PC-58 | Small creatures joined a wide attack only to die | fixed (rarer kinds remain) |
| PC-59 | Paid with a big source for a small cost | fixed |
| PC-60 | S.S. Botany Bay exiled nothing (its record looked in the wrong zone) | fixed |
| PC-61 | Decisions 1.3 to 1.4 times slower after the first fixes | improved |
| PC-62 | Ninjutsu weighed by power alone, and its mana spent earlier | fixed, see below |
| PC-65 | Reanimation with an empty graveyard, zero tokens, accepting "draw by hand" | fixed |
| PC-66 | Blocks ignored double strike; several blockers against a trampler | fixed; trample with deathtouch open |
| PC-67 | A tax on attacking agreed to and never paid | fixed: only attackers it can pay for together, never tapping an attacker for it; really paid |
| PC-68 | Lands that are creatures (earthbent, Life and Limb) tapped for mana before others | fixed for everybody: one order (`tapReluctance`): only for what other sources can't pay, a Treasure before them unless they lose little (a 1/1 Forest) |
| PC-68 | Automatic payment tapped lands that are creatures first (earthbend, Life and Limb) | fixed for everyone: plain lands, rocks and mana creatures, small creature-lands, Treasures, creature-lands worth keeping |
| PC-69 | A haste creature with an attack trigger stayed home (Raph & Mikey) | fixed: it feared a double block and gave the trigger no value |
| PC-72 | Counted its own tapped creatures as blockers for the next turn | fixed |
| PC-70 | Paying for a hideaway card that was played already, or a land it can't play now | fixed; a condition that is false was skipped already |
| PC-71 | Lands and nothing else: cards its plan holds, mana that costs a life never counted, +1/−1 Equipment never cast, Atla attacking instead of making an Egg, a kicker it can't pay | fixed; the audit's `no_development` counts it |
| PC-73 (computer) | Lands that are creatures (Life and Limb) sent to attack and block as if worth nothing | fixed: weighed as lands (`landKeep`), risked only to win or stay alive |
| PC-74 (computer) | Yes for ever to a "you may" that changes nothing (Yedora, Life and Limb, their Elesh Norn) | fixed: no after three rounds (733.3), or a hundred times in a turn |
| PC-75 (computer) | Removal cast with only its own creature as a legal target (shroud on theirs) | fixed: asks the engine for the legal targets; modal spells not covered |
| PC-76 | Planned blocks put on another attacker of the same name (it died at 8 life with a blocker to spare) | fixed: answered by place, as the phone does |

**Ninjutsu, from the owner's game** ("the bot had the chance to do a ninjutsu to a 5/5 dragon that was unblocked and didn't").
Rebuilt with the real cards, since his game wasn't saved. The computer most likely never weighed it properly: it compared power
plus a flat bonus and ignored Goro-Goro and Satoru, which makes a new 5/5 Dragon when a creature that entered this turn
connects. With Goro-Goro out the swap is usually right; without it, holding the Dragon is right for most Ninjas (a token
returned to hand is gone). "Couldn't pay" was also common: 22 of 31 chances in 20 games, 12 of them with the mana spent in
main 1. After: 9 ninjutsu in 26 chances (7 in 31 before), 5 lost to mana spent early; 8 of 20 games won both times.

### The engine (tests `playCouncil*`)

| Id | What was wrong | State |
|---|---|---|
| PC-01 | "Creatures with less power can't block this" was only a note (Champion of Lambholt) | fixed |
| PC-02 | "Sacrifice any number / up to N" took exactly one (Scapeshift) | fixed |
| PC-03 to PC-06 | Token replacements: old text and colours kept, several tokens left by hand, added tokens skipped other replacements, counts missed them | fixed |
| PC-07 | A face-down Forest (Yedora) showed 2/2 and "creature" | fixed |
| PC-08, PC-09 | Warp and escape shown on permanents on the battlefield | fixed |
| PC-10 | Impulse-exile note gave the wrong duration | fixed |
| PC-11 | The Ozolith got nothing when the dead land had already returned (608.2h) | fixed |
| PC-12 | "Base power and toughness X/X" never set (Mirror Entity) | fixed |
| PC-13 | "Double the counters" counted before the counter doublers (701.10e) | fixed |
| PC-14 | Battlefield abilities could be activated from the graveyard (113.6) | fixed |
| PC-15 | **Crash**: a Spacecraft that became a creature next to an older type-changing static: every action refused | fixed |
| PC-16 | **Too slow**: hundreds of triggers in one step ran past the 8 s limit ("engine stuck") | fixed: layers worked out once per moment (`rules/engine/viewCache.ts`), and automatic passing pauses before the limit |
| PC-17 | **Stuck**: a card that can't enter the battlefield was still tapped | fixed |
| PC-18 | Automatic payment read printed abilities, not current ones (computer and simulated player only) | fixed |
| PC-19 | Garbled reveal question for the other seats, which also hinted at hidden lands | fixed |
| PC-40 to PC-44 | Unclear questions and trigger labels ("becomes?", "rule", "draw that much cards", the wrong creature named) | fixed |
| PC-45 | Any number of creatures as an additional cost (Plumb the Forbidden) | fixed |
| PC-46, PC-47 | Michelangelo and Fortune, Loyal Steed left by hand | fixed, records second-reviewed |
| PC-48 | Suspend accepted as a way to cast from hand | fixed |
| PC-63 | The proliferate question showed seat ids ("players are p0, p1") | fixed |
| PC-64 | A question's public part carried ids of hidden cards (a card just found) to the other seats | fixed |
| PC-49b | A delayed trigger vanished when its permanent had left | fixed |

Payments made while something resolves (Torment of Hailfire, ward) and the "tap two" question came from the judges council.

## Engine health

| Run | Before (`464d3c5`) | After |
|---|---|---|
| 2 players, seeds 1 to 175 | 174 wins, 1 turn limit, 0 stalls, 0 exceptions; 1 crash inside the engine (seed 149, PC-15), caught and shown as refusals | 174 games: 174 wins, 0 stalls, 0 stuck, 0 exceptions, 0 refusals (seed 4 left out) |
| 2 players, seeds 2001 to 2030, 8 s limit on | 28 wins, 1 turn limit, **1 stuck** (seed 2001, PC-17) | seed 2001 ends in a win |
| 4 players, computer seats, seeds 1001 to 1036, 30 turns | 12 wins, 24 turn limits, 0 stalls, 0 stuck, 0 exceptions | 13 wins, 23 turn limits, 0 stalls, 0 stuck, 0 exceptions, 0 refusals |
| 4 players, judge simulation, all 35 decks | seeds 301 to 309: 9 winners, 0 stuck, 0 exceptions | seeds 321 to 329, same line-ups, merged code: 9 winners, 0 stuck, 0 exceptions, slowest step 0.5 s (and 9 more, seeds 311 to 320, before the merge) |

- Five more games first read as "engine stuck" (seeds 91, 119, 134, 144, 149). The limit is 8 s of clock time and the
  Mac was overloaded; with a longer limit all five end in a win. `ai-audit.ts` raises the limit for that reason.
- Slowest step in the nine judge games after: under 0.6 s in eight of them. Seed 312, with hundreds of Scute Swarms, had
  combat steps of 12.6 s and 16.6 s. Rebuilding every seat's view for each log
  line was most of it: 4.2 s to 1.3 s of processor time on the server path for 521 attackers.
- The simulated players of the judge simulation are not the computer opponent.

## "The match sometimes gets stuck" (the owner's phone)

145 games played through the phone's real hooks and controls (21,974 states, all 35 decks): no state gives exactly his symptoms
(cards move in hand, but Cast, hide hand and the battlefield don't respond). Something covering the buttons stays the likelier
cause; the UX council is on it. Found on the way and fixed: after **New game** or undoing past the start the engine never started
again and the computer never moved; "Try again" looped for ever in the computer's turn; a picker left open on a card that had
gone; a question that came back empty. A long step blocks taps while drags still slide, but it ends by itself.

## Solo game log

Every game against the computer keeps a log on the phone only (last 10 games, 145 to 600 KB each when measured, 2 MB of text at most).
More, "Game log for debugging", or under "You won / You lost", shares it. `rules/scripts/replay-solo-log.ts` replays it to any
turn. Details in `docs/ENGINE_HANDOFF.md`.

## Open

- **Huge boards**: one Scute Swarm resolution still costs 40 ms or more here and more on a phone; very big landfalls take
  several passes. Seed 4 above.
- **Computer**: trample with deathtouch when blocking; a copied spell's new target can be its own legend; Yuriko held for
  ninjutsu and the mana spent on something else (seed 8 turn 16); modal removal with only its own to
  hit; abilities that change nothing on The Irencrag, Ugin's Labyrinth, Conduit of Worlds (6 in 210 games); its own sweepers still
  destroy its creature-lands (a net gain each time, the closest 9 for 8); it never turned a face-down card up; loops with no choice
  in them aren't called a draw. Its phone suggestion ignores lands that cost life (`manaSources.ts` `simple()`).
- **Tokens**: "instead" isn't applied to tokens made by a copy effect; with more than four such effects only the first 24 orders
  are offered.
- **Table games**: any seat can cancel another seat's question (older than this work).
- **Spanish**: about half of the different question texts seen in games (819 of 1,723, before the last merge) are still in English, as
  on develop; "1 vidas" for 1 life.
- By hand, seen in the merged games: The Brothers' War, Silent Arbiter (the limit is applied; the note stays), There and Back Again,
  Karmic Justice, Ugin the Ineffable (looking at the exiled card), Mana Drain's later mana, The Aetherspark. Seen before the merge and
  not rechecked: Archpriest of Shadows, Locke, Calix, Elegy Acolyte, Agadeem's Awakening, Worldsoul's Rage, Smuggler's Surprise,
  Lazotep Quarry, Firebender Ascension.
- The pause on the real Cloudflare server, the share sheet and speed on a real phone: not tried.

## Decisions taken

- The computer never animates a land only to block, and never returns its own commander by ninjutsu.
- What the engine can't judge counts as useful: a wrong "useless" would lose a good play.
- It says no to replacements that must be done by hand, and doesn't cast spells whose extra cost the engine can't read.
- A library search that finds nothing isn't counted as its mistake.
- Shuffles and dice in games against the computer come from a recorded seed, so a log replays the same.

## Merging with the judges council

Both councils fixed some of the same things. One implementation of each was kept (merges `d4343bb`, `5fa3da2`, `2bb3ff7`).

| Topic | Kept |
|---|---|
| Pause of a long pile of triggers (PC-16, J-119) | Ours: time and work, for the whole step. From theirs: only once something has resolved |
| A card that can't enter (PC-17, J-117) | Theirs. Ours only keeps later instructions off that card |
| Spacecraft crash, layer dependencies (PC-15, J-115, J-118) | Both: their order, on our faster steps |
| Land types in others' questions (PC-19, J-116) | Ours, it covers more |
| Proliferate wording (PC-63, J-120) | The same text; one copy |
| Payments while something resolves | Theirs; the computer picks sources through our `pay.ts` |
| Additional costs (PC-02, PC-45, J-casting) | Both |
| Tokens and doublers (PC-03 to PC-06, J-replace-04, J-open-05) | Both; one "board so far" |
| Last-known information (PC-11, PC-49b, J-zones) | Both, in one check |
| Question words (PC-40 to PC-44, sims-07) | Ours, with their counts |
| Static abilities in effect | Their function, our cache |
| Priority after a land drop | Theirs (116.3): triggers from a land take one pass more |
| Homeward Path for the computer | Theirs, as a rule by kind of effect |
| Order of lands when paying | One order (PC-68) for the sheet, the engine and the computer |

After the merge the cached layers and statics were compared again with fresh ones: 12,552 states, all decks, no difference.

## Signature interactions, per deck

Results as first played, before any fix: 156 interactions, 120 OK, 14 wrong, 3 by hand, 19 unclear questions, no crash and no
stall. The 36 that weren't OK were played again on the merged code: **35 OK**, and the last one (the loop note of Exquisite Blood
and Sanguine Bond, which called a winning loop a draw) was reworded afterwards. 15 that were OK, of 15 decks, still are.

| Deck (commander) | Interaction | Result when played | Finding |
|---|---|---|---|
| Henzie "Toolbox" Torre | Blitzed Kokusho attacks, is sacrificed at end step, drains and draws | OK |  |
| Henzie "Toolbox" Torre | Blitzed Protean Hulk dies and searches creatures into play | OK |  |
| Henzie "Toolbox" Torre | Living Death with Meren and Archon returning together | OK |  |
| Errant and Giada | Casting flyers from the library top with flyer payoffs | OK |  |
| Errant and Giada | Spell Queller and Aven Interrupter holding opposing spells for later | OK |  |
| Errant and Giada | Several flyer combat-damage triggers at once | OK |  |
| Errant and Giada | Dorothea recast through disturb makes a temporary attacking token | OK |  |
| Goad them (Marisi, Breaker of the Coil) | Marisi goads the damaged player's creatures and blocks combat spells | OK |  |
| Goad them (Marisi, Breaker of the Coil) | Nelly Borca suspects and goads an attacker | OK |  |
| Goad them (Marisi, Breaker of the Coil) | Each player's optional Agitator Ant choice at end step | UNCLEAR QUESTION | Prompt names another player's creature as the one getting counters |
| Goad them (Marisi, Breaker of the Coil) | Take the Bait during an opponent's attack, with an extra combat | OK |  |
| Goad them (Marisi, Breaker of the Coil) | Shiny Impetus forces the creature away and makes Treasure | OK |  |
| Toph, Hardheaded Teacher | Earthbent land sacrificed, returns and sets off landfall | OK |  |
| Toph, Hardheaded Teacher | Zuran Orb with Titania and Turntimber Sower on returning lands | OK |  |
| Toph, Hardheaded Teacher | Greater Gargadon suspended and sped up by sacrifices | OK |  |
| Toph, Hardheaded Teacher | Yedora returns a creature as a face-down Forest | WRONG | Land shows a 2/2 box; prompts never say it becomes a Forest |
| Cascade and lands (Averna, the Chaos Bloom) | Cascade with Averna's extra land drop and landfall | OK |  |
| Cascade and lands (Averna, the Chaos Bloom) | Chained cascades from Maelstrom Wanderer and Imoti | OK |  |
| Cascade and lands (Averna, the Chaos Bloom) | Apex Devastator's four cascades | OK |  |
| Cascade and lands (Averna, the Chaos Bloom) | Bounce land, Amulet of Vigor and Tannuk landfall | UNCLEAR QUESTION | Land choice doesn't say bounce; Tannuk label reads as drawing every time |
| Cascade and lands (Averna, the Chaos Bloom) | Double Major copying Wanderer while cascades wait | OK |  |
| Defenders (Arcades, the Strategist) | Walls draw through Arcades and attack using toughness | OK |  |
| Defenders (Arcades, the Strategist) | Several walls block and their triggers are ordered | UNCLEAR QUESTION | Order labels say only "rule" or "delayed" |
| Defenders (Arcades, the Strategist) | Tree of Redemption swap, large Towering Titan, granting trample | OK |  |
| Defenders (Arcades, the Strategist) | Walls of Ba Sing Se against mass removal | OK |  |
| Defenders (Arcades, the Strategist) | Wall of Glare blocks two attackers | OK |  |
| Raph & Mikey, Troublemakers | Commander attack reveals Terror of the Peaks into the attack | OK |  |
| Raph & Mikey, Troublemakers | Sneak Attack on Worldspine Wurm with Goreclaw | OK |  |
| Raph & Mikey, Troublemakers | Ilharg puts Ojer Kaslem in attacking and returns it | OK |  |
| Raph & Mikey, Troublemakers | Anzrag and Raphael chaining extra combats | OK |  |
| Raph & Mikey, Troublemakers | Copying Terror of the Peaks' trigger and enraging Apex Altisaur | OK |  |
| Raph & Mikey, Troublemakers | Michelangelo cast by sneak, then deals combat damage | BY HAND | Putting cards from hand is left to the player after a yes/no |
| Goro Goro (Goro-Goro and Satoru) | Commander ninjutsu of Yuriko with both payoffs | OK |  |
| Goro Goro (Goro-Goro and Satoru) | Fallen Shinobi ninjutsu and playing the exiled cards | OK |  |
| Goro Goro (Goro-Goro and Satoru) | Exerted Celebrant, Urabrask's Forge and Great Train Heist across combats | OK |  |
| Toph, Greatest Earthbender | Counter doublers and double strike on an earthbent land | OK |  |
| Toph, Greatest Earthbender | The Ozolith when an earthbent land dies and returns | WRONG | Counters lost if the land returns first (the default order) |
| Toph, Greatest Earthbender | Avatar Kyoshi earthbends big and untaps, with landfall | OK |  |
| Toph, Greatest Earthbender | Ashaya, Toph and Sphere Grid on combat damage | OK |  |
| Toph, Greatest Earthbender | Creature spell counts as landfall; Ozolith moves counters | OK |  |
| Aerid Konstrari | Artifact token creation with several token replacements stacked | WRONG | Tokens added by one replacement skip the others (no Clue or Treasure) |
| Aerid Konstrari | Paying for Heartwood, then a pump per artifact | WRONG | Count misses tokens added during the same resolution |
| Aerid Konstrari | Draconic Visitor turning artifact tokens into Dragons | WRONG | Dragon keeps old token's text and colors, no flying, no order choice |
| Aerid Konstrari | Tireless Provisioner landfall with Academy Manufactor | BY HAND | Token replacement left to the player |
| Aerid Konstrari | Pest Infestation doubled by Second Harvest, with death life gain | OK |  |
| Aerid Konstrari | Depthshaker Titan animates artifacts to attack | OK |  |
| Goldwaker (Vihaan, Goldwaker) | Treasure creation with multiple doublers and ping payoff | OK |  |
| Goldwaker (Vihaan, Goldwaker) | Vihaan animates Treasures for combat | UNCLEAR QUESTION | Question doesn't say what becomes what |
| Goldwaker (Vihaan, Goldwaker) | Mass death feeding Mahadi, Plunderer and Marionette | OK |  |
| Goldwaker (Vihaan, Goldwaker) | Revel in Riches Treasures and alternate win | OK |  |
| Goldwaker (Vihaan, Goldwaker) | Goldspan Dragon Treasures tapping for extra mana | OK |  |
| Kitt (Kitt Kanto, Mayhem Diva) | Kitt taps two creatures to pump and goad each combat | UNCLEAR QUESTION | Question asks for one creature when two are needed |
| Kitt (Kitt Kanto, Mayhem Diva) | Go-wide attack with Adeline, Anim Pakal, Jetmir, Parallel Lives | UNCLEAR QUESTION | Order label says zero Gnomes |
| Kitt (Kitt Kanto, Mayhem Diva) | Cadira makes Rabbits for tokens on combat damage | OK |  |
| Kitt (Kitt Kanto, Mayhem Diva) | Halo Fountain untapping and winning | OK |  |
| Forest, all forests (Yedora, Grave Gardener) | Sacrificed creature returns as a Forest with Scute Swarm | WRONG | Face-down land shows as a 2/2 creature; question doesn't say Forest |
| Forest, all forests (Yedora, Grave Gardener) | Ashaya creatures wiped and returned as Forests | OK |  |
| Forest, all forests (Yedora, Grave Gardener) | Ambush Commander Forest creatures die and return | OK |  |
| Forest, all forests (Yedora, Grave Gardener) | Blasting Station against face-down returning lands | OK |  |
| Tuvasa (Tuvasa the Sunlit) | Enchantment cast and enter triggers together | OK |  |
| Tuvasa (Tuvasa the Sunlit) | Large enchantment board: shroud, mana doubling, Haunting | OK |  |
| Tuvasa (Tuvasa the Sunlit) | Estrid's Invocation copy of Sigil re-entering at upkeep | UNCLEAR QUESTION | Upkeep question doesn't say it is the copy |
| Tuvasa (Tuvasa the Sunlit) | Stacked attack taxes | OK |  |
| Facedown (Yarus, Roar of the Old Gods) | Face-down casts gain haste and draw in combat | OK |  |
| Facedown (Yarus, Roar of the Old Gods) | Turning up Den Protector brings back Deathmist Raptor | UNCLEAR QUESTION | Two options read the same; face down not said |
| Facedown (Yarus, Roar of the Old Gods) | Ashcloud Phoenix returning through death and morph | OK |  |
| Facedown (Yarus, Roar of the Old Gods) | Manifested creature dies, returns and flips | OK |  |
| Angels, Demons and Dragons (Kaalia of the Vast) | Kaalia puts Gisela in attacking; damage doubled and halved | OK |  |
| Angels, Demons and Dragons (Kaalia of the Vast) | Kaalia puts Ancient Copper Dragon in with Dragon payoffs | OK |  |
| Angels, Demons and Dragons (Kaalia of the Vast) | Kaalia puts in Master of Cruelties, then finishes | OK |  |
| Angels, Demons and Dragons (Kaalia of the Vast) | Aurelia extra combat | OK |  |
| Angels, Demons and Dragons (Kaalia of the Vast) | Stacked damage and life-loss multipliers | OK |  |
| Tokens (Kambal, Profiteering Mayor) | Kambal copies an opponent's new tokens and drains | OK |  |
| Tokens (Kambal, Profiteering Mayor) | Exquisite Blood and Sanguine Bond loop | UNCLEAR QUESTION | Loop note mentions a draw though the loop kills |
| Tokens (Kambal, Profiteering Mayor) | Teysa doubling death triggers after a wipe | OK |  |
| Tokens (Kambal, Profiteering Mayor) | Token doublers, and Ojer Taq dying into its land | OK |  |
| Tokens (Kambal, Profiteering Mayor) | Cathars' Crusade counters on entry | OK |  |
| Ingris Stingerquill | Attack ping with damage boosters | OK |  |
| Ingris Stingerquill | Goblin makers with enter pings and haste | UNCLEAR QUESTION | Order label ends in "then rule" |
| Ingris Stingerquill | Noncombat damage raised and mirrored | OK |  |
| Ingris Stingerquill | Purphoros pings and Grim Hireling Treasures | OK |  |
| Infect it (Fynn, the Fangbearer) | Deathtouch attackers giving poison and draws | OK |  |
| Infect it (Fynn, the Fangbearer) | Proliferating poison to close the game | OK |  |
| Infect it (Fynn, the Fangbearer) | Triumph of the Hordes finisher | OK |  |
| Infect it (Fynn, the Fangbearer) | Poison bite with a pump answer on the stack | OK |  |
| Infect it (Fynn, the Fangbearer) | Inkmoth Nexus with Bow of Nylea | OK |  |
| Infect it (Fynn, the Fangbearer) | Saryth and Vorinclex doubling poison | OK |  |
| Galadriel, Light of Valinor | Alliance modes doubled by Elesh Norn | OK |  |
| Galadriel, Light of Valinor | Displacer Kitten, Ephemerate rebound and Eternal Witness | OK |  |
| Galadriel, Light of Valinor | Eerie Interlude returning creatures at end step | OK |  |
| Galadriel, Light of Valinor | Rally the Galadhrim with conspire | OK |  |
| Skullbriar, the Walking Grave | Counters following Skullbriar between zones | OK |  |
| Skullbriar, the Walking Grave | Combat counters with counter replacements | OK |  |
| Skullbriar, the Walking Grave | The Ozolith with Momentous Fall | OK |  |
| Skullbriar, the Walking Grave | Add counters then double them, with counter doublers | WRONG | Doubling ignores replacements on the first step (too few counters) |
| Skullbriar, the Walking Grave | Reyhan moving counters when the commander dies | UNCLEAR QUESTION | Garbled question repeats the counter wording |
| Skullbriar, the Walking Grave | Flashback counters, command-zone draw and Opal Palace | OK |  |
| Deck1 | Same 100 cards as Skullbriar; not replayed (see Skullbriar rows) | — |  |
| Tannuk, Steadfast Second | Warped Dragonhawk exiles cards to play | WRONG | Note gives the wrong duration for the play permission |
| Tannuk, Steadfast Second | Sundial stops the warp exile | OK |  |
| Tannuk, Steadfast Second | Damage and Treasure multipliers with red Dragons | WRONG | Battlefield permanents all show the warp keyword (display) |
| Tannuk, Steadfast Second | Double strike and extra combat with Scourge | OK |  |
| Tannuk, Steadfast Second | Ilharg puts Inferno Titan in attacking | OK |  |
| Tannuk, Steadfast Second | Passionate Archaeologist with warp and discover | OK |  |
| Atla Palani, Nest Tender | Skullclamped Egg hatching into damage and fight | OK |  |
| Atla Palani, Nest Tender | Sacrificing the Egg for a haste Worldspine Wurm | OK |  |
| Atla Palani, Nest Tender | Mirror Entity setting everything's size to hatch Eggs | WRONG | Base power and toughness never set, silently |
| Landing Party (Captain Kirk, Boldly Going) | Kirk's search, Janice Rand, station and landfall | UNCLEAR QUESTION | Search prompt names no source or restriction |
| Landing Party (Captain Kirk, Boldly Going) | Charged Enterprise attacks with Kirk | OK |  |
| Landing Party (Captain Kirk, Boldly Going) | Doubled landfall and enter triggers | OK |  |
| Landing Party (Captain Kirk, Boldly Going) | Defiant phases Kirk out and back | OK |  |
| Landing Party (Captain Kirk, Boldly Going) | Temporal Tribulation return reusing Kirk and Enterprise | OK |  |
| Captain Howler, Sea Scourge | Looting triggers Howler and discard payoffs | UNCLEAR QUESTION | Howler's target question and label are garbled |
| Captain Howler, Sea Scourge | Madness spell with discard payoffs | OK |  |
| Captain Howler, Sea Scourge | Living Laser copies | OK |  |
| Captain Howler, Sea Scourge | Escaping with Underworld Breach | WRONG | Battlefield permanents show the escape keyword (display) |
| Captain Howler, Sea Scourge | Removal on Howler meets ward | UNCLEAR QUESTION | Ward cost reads as a choice of one, not both |
| Ozai, the Phoenix King | Firebending mana kept across combats | OK |  |
| Ozai, the Phoenix King | Bloodletter with Unstoppable Slasher | OK |  |
| Ozai, the Phoenix King | Neheb's second main phase mana | OK |  |
| Ozai, the Phoenix King | Last Agni Kai excess damage into mana | OK |  |
| Ozai, the Phoenix King | Braid of Fire mana kept into main phase | OK |  |
| Ozai, the Phoenix King | Opponent chooses to pay for Torment of Hailfire | WRONG | Paying costs nothing: no sacrifice, discard or life loss |
| Wolves and Elves (Voja, Jaws of the Conclave) | Voja attack: counters per Elf, cards per Wolf | OK |  |
| Wolves and Elves (Voja, Jaws of the Conclave) | Elf tokens with counter and token doublers | OK |  |
| Wolves and Elves (Voja, Jaws of the Conclave) | Beastmaster Ascension switching on mid-attack | OK |  |
| Wolves and Elves (Voja, Jaws of the Conclave) | Voja's ward against removal | OK |  |
| Kolodin, Triumph Caster | Surgehacker Mech enters animated and deals damage | UNCLEAR QUESTION | Order label says only "becomes" |
| Kolodin, Triumph Caster | Fortune, Loyal Steed attacks saddled and blinks | BY HAND | Saddling creature is not exiled and returned |
| Kolodin, Triumph Caster | Depala crewing the Copter and paying to reveal | UNCLEAR QUESTION | X question reads as recall; "up to" offered for a take-all |
| Kolodin, Triumph Caster | Parhelion II attack and Vehicle draw | OK |  |
| Gods (Esika // The Prismatic Bridge) | Prismatic Bridge upkeep reveal | OK |  |
| Gods (Esika // The Prismatic Bridge) | Jodah chaining into a cheaper legend | OK |  |
| Gods (Esika // The Prismatic Bridge) | Esika granting abilities; Gods stay noncreature | OK |  |
| Gods (Esika // The Prismatic Bridge) | Havi dies with Athreos out | UNCLEAR QUESTION | Payment question doesn't say what declining does |
| Gods (Esika // The Prismatic Bridge) | Klothys exile feeding Heliod | OK |  |
| Dragons (Scion of the Ur-Dragon) | Miirym copying Atarka with Dragon enter payoffs | OK |  |
| Dragons (Scion of the Ur-Dragon) | Ur-Dragon and Utvara Hellkite attack | UNCLEAR QUESTION | Garbled wording for put-a-card and draw amount |
| Dragons (Scion of the Ur-Dragon) | Living Death mass Dragon entry | OK |  |
| Elves (Tyvar the Bellicose) | Tyvar's mana-to-counter trigger once per turn | OK |  |
| Elves (Tyvar the Bellicose) | Elf attack with deathtouch, Ezuri overrun and blocks | OK |  |
| Elves (Tyvar the Bellicose) | Lathril combat damage making Elves | OK |  |
| Elves (Tyvar the Bellicose) | Lathril tapping ten Elves to drain | OK |  |
| Beorn (Beorn the Fierce) | Beorn's combat counter, Bear change and draw | OK |  |
| Beorn (Beorn the Fierce) | Roaming Throne doubling Beorn | OK |  |
| Beorn (Beorn the Fierce) | Ayula fight on a Bear entering | OK |  |
| Beorn (Beorn the Fierce) | Caller of the Claw after a wipe | OK |  |
| Beorn (Beorn the Fierce) | Champion of Lambholt limiting blockers | WRONG | Smaller creatures can still block |
| Toph, the First Metalbender | Artifact entering counts as a land for landfall | OK |  |
| Toph, the First Metalbender | Earthbending Ichor Wellspring for repeat draws | OK |  |
| Toph, the First Metalbender | Earthbent Forest exiled and returned | OK |  |
| Toph, the First Metalbender | Artifact lands with Hydra landfall and Zuran Orb | OK |  |
| Hearthhull, the Worldseed | Stationed Hearthhull sacrificing lands with Gitrog | OK |  |
| Hearthhull, the Worldseed | Gitrog's upkeep payment | UNCLEAR QUESTION | Question doesn't say sacrifice a land or lose Gitrog |
| Hearthhull, the Worldseed | Scapeshift sacrificing many lands | WRONG | Exactly one land forced instead of any number |
| Hearthhull, the Worldseed | Famished Worldsire devouring lands | OK |  |
| Hearthhull, the Worldseed | Returning lands and doubled landfall | OK |  |
| Batch | OK | WRONG | BY HAND | UNCLEAR QUESTION | Total |
|---|---|---|---|---|---|
| b1 | 34 | 2 | 1 | 3 | 40 |
| b2 | 29 | 4 | 1 | 7 | 41 |
| b3 | 31 | 6 | 0 | 4 | 41 |
| b4 | 26 | 2 | 1 | 5 | 34 |
| All | 120 | 14 | 3 | 19 | 156 |
