# Play council, 2026-12-24

Branch `claude/play-council-d7bf99`, from `464d3c5`. The owner: "the bot taps the lands, for example Oran-Rief, the
Vastwood, for the counters even when no creature has entered that turn, and does stuff like that." This council played
full games and staged each deck's signature interactions with the real cards, then fixed what it found.

Nothing here was tried on a real phone.

## The computer, before and after

Same deals before (`464d3c5`) and after (final `rules/ai/`, commit `27c04aa`), counted by `rules/scripts/ai-audit.ts`, computer against
computer. Total, and per 100 games.

| Count (per 100 games) | 2 players, before | after | 4 players, before | after |
|---|---|---|---|---|
| Games | 175 | 174 | 36 | 36 |
| Abilities that did nothing | 232 (132.6) | 3 (1.7) | 43 (119.4) | 3 (8.3) |
| Spells that did nothing | 28 (16.0) | 3 (1.7) | 4 (11.1) | 1 (2.8) |
| Plays the engine refused | 354 (202.3) | 2 (1.1) | 30 (83.3) | 1 (2.8) |
| Land in hand not played | 2 (1.1) | 8 (4.6) | 0 (0.0) | 0 (0.0) |
| Castable commander held | 4 (2.3) | 0 (0.0) | 0 (0.0) | 0 (0.0) |
| Died with a useful blocker unused | 4 (2.3) | 2 (1.1) | 0 (0.0) | 0 (0.0) |
| Attacker died for nothing | 4 (2.3) | 6 (3.4) | 0 (0.0) | 4 (11.1) |
| Harm to its own things | 38 (21.7) | 1 (0.6) | 3 (8.3) | 0 (0.0) |
| Bad discard | 0 (0.0) | 0 (0.0) | 0 (0.0) | 0 (0.0) |
| Mana made and lost | 106 (60.6) | 105 (60.3) | 33 (91.7) | 42 (116.7) |
| Turn with nothing done, though it could | 1 (0.6) | 3 (1.7) | 0 (0.0) | 2 (5.6) |
| Animated, then no attack | 131 (74.9) | 0 (0.0) | 33 (91.7) | 0 (0.0) |
| Help given to an opponent | 35 (20.0) | 0 (0.0) | 28 (77.8) | 0 (0.0) |
| Main phase lost to a refusal | 73 (41.7) | 0 (0.0) | 22 (61.1) | 0 (0.0) |
| Small ability before a castable spell | 433 (247.4) | 5 (2.9) | 142 (394.4) | 1 (2.8) |
| Attack tax not paid | 53 (30.3) | 4 (2.3) | 0 (0.0) | 0 (0.0) |
| No attack while dominating | 3 (1.7) | 0 (0.0) | 33 (91.7) | 0 (0.0) |

- Games with at least one of these (mana lost aside): **136 of 174 before, 24 after** with 2 players; **34 of 36 before, 10
  after** with 4.
- Two players: all 174 end in a win (17.1 turns on average; before, 173 wins and 17.8 turns).
- Left out of "after": seed 4 (Toph, Hardheaded Teacher against Landing Party). Scute Swarm passes 1,000 permanents and each step takes 6
  to 10 s, so it was never finished.
- Oran-Rief, the owner's example: 36 useless activations in the 175 games before, none after.
- Not better: mana lost (much of it from creatures and lands that make many at once). Worse, small: attackers that die for
  nothing (6 and 4 games' worth, because it attacks more) and lands not played. Aggressive Mining, which forbids land plays,
  explains the ones that were checked.
- "Attack tax not paid": fixed after this count (PC-67): the computer names the sources with its yes and the engine taps
  them. For people a tax stays on their word, with a public note (B06-12, J-79).
- In 4-player games 10 of 36 end within 30 turns (12 before): attacking more did not make them shorter.
- Decision time: 1.15 to 1.35 times the start's (three measurements on a busy Mac; median under 1 ms).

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
| PC-70 | Paying for a hideaway card that was played already, or a land it can't play now | fixed; a condition that is false was skipped already |
| PC-71 | Lands and nothing else: cards its plan holds, mana that costs a life never counted, +1/−1 Equipment never cast, Atla attacking instead of making an Egg, a kicker it can't pay | fixed; the audit's `no_development` counts it |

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

Left to the judges council: every payment made while something resolves (Torment of Hailfire, attack taxes, ward), the
"tap two" question, the false loop note.

## Engine health

| Run | Before (`464d3c5`) | After |
|---|---|---|
| 2 players, seeds 1 to 175 | 174 wins, 1 turn limit, 0 stalls, 0 exceptions; 1 crash inside the engine (seed 149, PC-15), caught and shown as refusals | 174 games: 174 wins, 0 stalls, 0 stuck, 0 exceptions (seed 4 left out) |
| 2 players, seeds 2001 to 2030, 8 s limit on | 28 wins, 1 turn limit, **1 stuck** (seed 2001, PC-17) | seed 2001 ends in a win |
| 4 players, computer seats, seeds 1001 to 1036, 30 turns | 12 wins, 24 turn limits, 0 stalls, 0 stuck, 0 exceptions | 10 wins, 26 turn limits, 0 stalls, 0 stuck, 0 exceptions |
| 4 players, judge simulation, all 35 decks | seeds 301 to 309: 9 winners, 0 stuck, 0 exceptions | seeds 311 to 318 and 320, same line-ups: 9 winners, 0 stuck, 0 exceptions |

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
  ninjutsu and the mana spent on something else (seed 8 turn 16); Hell to Pay on its own creature (seed 127); Skullclamp not cast
  (seeds 66, 1001); abilities that change nothing on The Irencrag, Mosswort Bridge, Ugin's Labyrinth.
- **Secret Tunnel**: its default pair of targets is refused when the creatures share no type.
- **Tokens**: "instead" isn't applied to tokens made by a copy effect; with more than four such effects only the first 24 orders
  are offered.
- **Table games**: any seat can cancel another seat's question (older than this work).
- An ordinary ability whose source was blinked in response still finds the returned card.
- By hand still: Archpriest of Shadows (battle), Locke, Calix, Elegy Acolyte, Agadeem's Awakening, Worldsoul's Rage, Conduit of
  Worlds, Smuggler's Surprise, Lazotep Quarry, The Brothers' War, Firebender Ascension, There and Back Again.
- The pause on the real Cloudflare server, the share sheet and speed on a real phone: not tried.

## Decisions taken

- The computer never animates a land only to block, and never returns its own commander by ninjutsu.
- What the engine can't judge counts as useful: a wrong "useless" would lose a good play.
- It says no to replacements that must be done by hand, and doesn't cast spells whose extra cost the engine can't read.
- A library search that finds nothing isn't counted as its mistake.
- Shuffles and dice in games against the computer come from a recorded seed, so a log replays the same.

## Signature interactions, per deck

Results are as first played, before the fixes: 156 interactions, 120 OK, 14 wrong, 3 by hand, 19 unclear questions, no
crash and no stall. The findings above say what was fixed since; Torment of Hailfire went to the judges council.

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
