# Judge round 3: commander rules, combat, the stack, turn structure

Third pass of the night (2026-12-08), branch `claude/night-r3-combat`. Real cards from the pod's 19
decks scripted through the phone path (`rules/scripts/judge-sim/scene.ts`), compared with the
Comprehensive Rules. Tests: `__tests__/unit/rules/liveRound3Combat.test.ts` (made-up cards only).

## Bugs found and fixed

| # | Checked with | What was wrong | Fix | Test |
|---|---|---|---|---|
| 1 | Merciful Mandate | "End the combat phase" emptied combat but the turn still walked through declare blockers, combat damage and end of combat (and "at end of combat" triggers fired), against 725.2d-e | The effect marks the phase as ended (`overlay.combatEnded`); the turn goes straight to the next phase (an additional combat phase if one is waiting, else the second main phase) with nobody getting priority | "end the combat phase" (2 tests) |
| 2 | Odric, Master Tactician | A "this combat" rule about a player (who declares the blocks) lasted until cleanup, so it also covered an additional combat phase that turn | Player effects with "this combat" end at end of combat like the others | "this combat" player rule test |
| 3 | Yuriko, the Tiger's Shadow | "Reveal the top card … put that card into your hand … life equal to that card's mana value": "that card" was read as the Ninja that dealt the damage, so nothing went to the hand and the loss was the Ninja's mana value | After "reveal the top card", "that card" is the revealed card | "reveal the top card … that card" |
| 4 | Yuriko, the Tiger's Shadow | Commander ninjutsu from the command zone counted as a cast: the commander tax went up (702.49d: it isn't cast) | The move is marked as put by an effect; the table only counts casts | commander ninjutsu test |
| 5 | Akroma's Will | "If you control a commander as you cast this spell, you may choose both instead": only one mode was ever offered | The condition is judged as the spell is cast; both modes are offered when it holds, and two modes are refused when it doesn't | "you may choose both instead" |
| 6 | A player at 2 life bolted in their own turn (Lab cards), Final Fortune | When the active player left the game, "the active player gets priority" still pointed at them: the lost player's phone had to pass for the turn to go on (800.4j) | Priority, and the APNAP order, go to the next player in turn order when the active player has left | "a player leaving the game (800.4)" |
| 7 | Final Fortune | "At the beginning of that turn's end step, you lose the game" fired at the end step of the turn it was cast in: the player lost before taking the extra turn | A "that turn" delayed trigger waits for a later turn of its controller | "at the beginning of that turn's end step" |
| 8 | Elspeth, Storm Slayer (0 ability) | "Put a +1/+1 counter on each creature you control. Those creatures gain flying until your next turn": the counters went on, nobody gained flying | "Those creatures" after counters on each are the ones that got counters | "those creatures gain flying until your next turn" |
| 9 | Master of Cruelties | "Can only attack alone" wasn't read (it could attack with others); "that player's life total becomes 1" was left by hand | The reader knows "can only / can't attack (block) alone" (508.1c, 509.1b) and "[player]'s life total becomes N" (119.5) | "can only attack alone" |
| 10 | Double Major on Toski, Bearer of Secrets | A copy of a legendary creature spell "except it isn't legendary" became a legendary token: the legend rule made the player bin one; the exception was a by-hand note | The exception rides on the spell copy and shapes the token it becomes (707.9, 707.10f); same for Donal's "1/1 Spirit" and Nalfeshnee's haste copies | "a copy of a legendary creature spell" |
| 11 | Swan Song | "Its controller creates a 2/2 Bird": left by hand, because the countered spell was gone when the engine looked for its controller | The controller (and owner) of a targeted spell stay known through the resolution | "counter target spell. Its controller creates a token" |
| 12 | Mana Drain, Arcane Denial | The delayed part ("add {C} equal to that spell's mana value", "its controller may draw") was left by hand | A delayed trigger made by a counterspell remembers the countered spell's card | two "counter target spell …" tests |
| 13 | Lab Bolt at a creature given hexproof by Tyvar's Stand | An answer naming a target that was not offered was accepted (the spell then fizzled) | A target answer must be one of the offered ones (115.1) | "only a target that was offered is accepted" |
| 14 | Lab Bear attacking a player with no blockers, via a scripted declaration | A scripted "advance to declare attackers" overran into the next turn and reused the declaration when the combat finished by itself (scripts and sims only; phones declare through questions) | The advance stops once its step has come and gone | "declaring an attack nobody can block" |

Smaller wording fixes: the stale note "can't attack the same player twice in a turn (not checked)" is gone (Bloodthirster: it is checked); "X can't be countered: it stays on the stack" no longer ends in "do it by hand".

## Checked and right (one line each)

### Commander rules
- Kaalia of the Vast: tax {2} per earlier cast from the command zone; cast from hand after a bounce costs no tax and doesn't count.
- Reyhan, Last of the Abzan + Karlach, Fury of Avernus (two commanders): tax kept per commander.
- Kaalia + Terminate: 903.9a asked as a state-based action from the graveyard; + Swords to Plowshares: from exile, life gained first.
- Kaalia + Chaos Warp: 903.9b replacement asked for the library; the reveal then uses the library without her.
- Scion of the Ur-Dragon: 21 combat damage from one commander loses the game (704.6c); the game goes on with three players, turn order skips the loser.
- Scion stolen by another player: its owner and others take commander damage from it, tracked under the same commander.
- Sakashima's Student copying a commander: the copy is not a commander (no commander damage).
- Deadly Rollick / Flawless Maneuver: free with a commander you control (also someone else's commander you stole).
- Yuriko: commander ninjutsu from the command zone, attacker returned, enters tapped and attacking the same player.
- Scion at 21 while its owner's Opp also controlled a stolen Lab Bear, a Rancor on another player's creature, and had a creature stolen by a third player: on losing, the stolen creature went home, their own cards left wherever they were (800.4a).
- A spell on the stack whose controller loses: it stops existing; the rest of the stack carries on.

### Combat
- Lab cards at two players and Elspeth, Storm Slayer: one declaration, three attack targets; planeswalker loyalty drops, 0 loyalty → graveyard.
- Disrupt Decorum twice (two goaders): the creature must attack the one player who isn't a goader; the declaration is asked again and then set right.
- Pyreheart Wolf: menace granted on attack; a single blocker on a menace creature is dropped.
- Dauthi Voidwalker / Soltari Foot Soldier: shadow both ways.
- Eladamri, Lord of Leaves: forestwalk for other Elves when the defender has a Forest; Questing Beast: no blockers with power 2 or less; Bower Passage: fliers can't block.
- Akroma, Angel of Fury: protection from white stops a white flier blocking.
- Skyhunter Skirmisher: double strike hits twice; two 5/5s trade.
- Bloodthirster with Ohran Frostfang: trample + deathtouch needs 1 per blocker, the rest goes through; untap + additional combat; can't attack the same player again (offered targets shrink each combat).
- Noble Hierarch + Ignoble Hierarch: exalted twice for a lone attacker.
- Goldlust Triad: myriad tokens attack the other two opponents, three Treasures, tokens exiled at end of combat.
- Scourge of the Throne: dethrone counter, untap and additional combat only when attacking the player with the most life.
- Aurelia, the Warleader; Combat Celebrant (exert asked, others untap); Aggravated Assault (combat after main, then main); Anzrag, the Quake-Mole (blocked → untap, extra combat); Karlach, Fury of Avernus (first combat only, first strike).
- Professional Face-Breaker / Grazilaxx, Illithid Scholar: "one or more … deal combat damage to a player" once per damaged player.
- Blighted Agent + Triumph of the Hordes: poison to players, -1/-1 counters to creatures, trample only past lethal.
- Vault of the Archangel + Gisela, Blade of Goldnight: deathtouch, lifelink on doubled damage, halved damage rounded up.
- Inkshield (one Inkling per damage prevented), Deflecting Palm (source chosen, damage sent back), Dolmen Gate.
- Ezuri, Renegade Leader: regeneration in combat (tapped, out of combat, survives).
- A blocker killed after blocks: the attacker stays blocked (no damage to the player); a trampler then assigns it all to the player.
- Two blockers, no trample: the attacker divides freely (510.1c).
- Mirri, Weatherlight Duelist: one blocker per opponent; while tapped, one attacker at most at her controller.
- Odric, Master Tactician: his controller declares both defenders' blocks.
- Kaalia of the Vast putting Aurelia onto the battlefield attacking: no "attacks" trigger for her. Ilharg, the Raze-Boar: enters attacking, returns at the end step.
- Kitt Kanto, Mayhem Diva (reflexive pump + goad on another player's turn), Vengeful Ancestor (1 damage when a goaded creature attacks), Marisi, Breaker of the Coil (no spells from opponents in combat; goads on damage), Toski, Bearer of Secrets (must attack).

### The stack
- Wrath of God with Zulaport Cutthroat ×2, Elas il-Kor, Blood Artist across three players: triggers go on in APNAP order, a player orders their own different ones; Teysa Karlov doubles them (also when she dies with them).
- Counterspell against Rhythm of the Wild creatures and Supreme Verdict: targets fine, nothing is countered.
- Strionic Resonator copying a goad trigger with a new target.
- Legolas's Quick Reflexes: split second refuses spells and abilities, allows mana abilities.
- A two-target spell with one target made hexproof in response (Tyvar's Stand): the other is still destroyed (608.2b).
- Hooded Hydra with Goreclaw out (power 0 on the stack: no discount), Finale of Devastation X=1.
- Leyline of Anticipation: sorceries and creatures on other players' turns.
- Two Toski: legend rule choice asked. Hardened Scales + Branching Evolution: applied in the order best for the player, said in a note (616.1 gives them the choice; the engine doesn't ask).
- Casualties of War: modes without a legal target are greyed out, three chosen modes resolve.
- Bloodbraid Elf cascading into Mockingbird: cast with X = 0; the rest to the bottom.
- Izzet Charm ("unless its controller pays {2}": asked of that player), Deflecting Swat (new target), Anointed Procession + Mondrak (four Soldiers from one), Kambal (once for the batch).

### Turn structure
- Meekstone: power 3+ stays tapped in each controller's untap. Wall of Frost: only the next untap step is skipped.
- Disrupt Decorum goad and Elspeth's flying: last through the three other players' turns, end as the caster's turn begins.
- Magmakin Artillerist: discarding to hand size triggers in the cleanup step; players get priority, a second cleanup follows (514.3a). Reliquary Tower: no discard.
- Wilderness Reclamation at the end step; Temporal Tribulation cast in an end step returns at the next player's end step.
- Teferi's Protection: can't be targeted or damaged, permanents phase in at the caster's untap, effects end as their turn begins.
