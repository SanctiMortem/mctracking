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
| 15 | Taunt from the Rampart | "Goad all creatures your opponents control. Until your next turn, those creatures can't block": they were goaded but could still block | "Those creatures" after goading each are the ones just goaded | "goad all creatures … those creatures can't block" |
| 16 | Command Beacon | Putting the commander into the hand from the command zone asked "put it in the command zone instead? (903.9b)"; a yes left it where it was | The choice isn't asked for a commander leaving the command zone | "the commander's zone choice (903.9b)" |
| 17 | Elturel Survivors | "As long as this creature is attacking, it gets +X/+0, where X is the number of lands defending player controls": the engine "couldn't tell" and left it at 0 power, so it dealt nothing | Static abilities know whether their permanent is attacking or blocking, and who the defending player of an attacking creature is (506.4) | "as long as this is attacking … defending player controls" |
| 18 | Rhythm of the Wild + a manifested card (sim 506) | The riot question named the face-down card ("riot — Heroic Intervention enters with …") on every phone | A face-down permanent is named only as face-down in that question | "hidden information in questions" |
| 19 | Hooded Hydra | "When this dies, a Snake for each +1/+1 counter on it": always one Snake — the counters were read off the card in the graveyard (none), and "create 0 tokens" made one token | A dies trigger counts the counters the permanent had as it left (603.10a); creating zero tokens creates none (this also hit every "a token for each …" that counted zero) | "numbers worked out as an ability resolves" (2 tests) |
| 20 | Etali, Primal Storm | "Exile the top card of each player's library, you may cast any of them without paying" was left by hand | Done by the engine: the cards are exiled from every library, the attacker picks which to cast free (X = 0), other players' cards go to their owners' graveyards | "exile the top card of each player's library" |
| 21 | Taunt from the Rampart / Disrupt Decorum cast by a player who then loses | A goad, or any "until your next turn" effect, of a player who left the game never ended (their turn never begins): creatures stayed goaded for the rest of the game | When a departed player's turn would have begun, their goad and their "until your next turn" / "until the end of your next turn" effects end (800.4m) | "until your next turn of a player who left the game (800.4m)" |
| 22 | Etali, Primal Storm casting another player's creature, then Etali's controller loses | Everything a departed player controlled but didn't own was handed back to its owner; a permanent that had entered under the departed player's control (no control effect to end) must be exiled instead (800.4a) | Control effects end and the permanent goes back to who had it; what they controlled from the start is exiled | "a departed player's permanents that belong to others (800.4a)" |
| 23 | King T'Challa // Black Panther, Hope Enduring as a commander, transformed | A permanent on its back face had no power or toughness in the engine (the table's card data kept only the front face's): it dealt no combat damage, took none that mattered, and nothing said so | The card data now keeps each face's power, toughness, loyalty and mana cost (new tables; `services/scryfall.ts`, the judge-sim decks), the engine reads the face that is up (712.8), and on older tables combat says "the engine doesn't know its power and toughness" instead of staying silent | "a permanent on its back face (712.8)" (2 tests) |

Smaller wording fixes: the stale note "can't attack the same player twice in a turn (not checked)" is gone (Bloodthirster: it is checked); "X can't be countered: it stays on the stack" no longer ends in "do it by hand"; the note for a back face cast from the command zone now says the commander tax to add.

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

## Simulated games (judge-sim)

Seeds 501–504 (Kaalia, Skullbriar, Goro-Goro, Beorn) and two extra games, 505 (Marisi, Arcades, Kitt Kanto, Scion) and 506 (Captain Howler, Esika, Kambal, Yarus). Every engine-gap, sba and refusal was read:

- "The floating mana doesn't cover …" (most of the engine-gap lines): the simulated player tapped lands of the wrong colours; the engine says so and carries on. Not an engine fault.
- Master of Cruelties (502, 504): fixed above (#9). The card is still on the council's waiting list, so its "not fully known" note still shows until that list is updated.
- Elturel Survivors (503): fixed above (#17).
- Riot question naming a face-down card (506): fixed above (#18).
- Curse of Opulence (501, 504): the referee's "Aura attached to nothing (704.5m)" is about an Aura on a player, which the table records on the Aura itself; the engine keeps it on the battlefield, correctly. Its extra Gold for other attackers is still by hand (council list).
- Refusals: Deadly Rollick, Aura Mutation, Cosmic Rebirth with no legal target (correct, 601.2c). In 506, ten "that card has no such ability" refusals when the simulated player paid with a Mountain that had lost its abilities to Ultima, Origin of Oblivion while Chromatic Lantern was out: the simulated player and the engine disagree on that land's ability list. Not investigated further (mana, outside this pass); worth a look.
- Left by hand, other streams: Opal Palace counters, Valgavoth, Gisela's halving note in the sim (the scene above shows it applied), Solidarity of Heroes (strive), Weathered Sentinels, Ancient Brass Dragon's total, Seasoned Cryomancer, Crystalline Giant's random counter.
- "Pay 2 life to have Breeding Pool enter untapped?" is flagged as hidden information because the land is still in the hand while the question is asked; a land being played is public, left as is.

## The two leftovers named at the start

- **Blocks chosen by another player** (Odric, Master Tactician; a made-up Master Warcraft): every block question, including "blocks which attacker" and "blocks which attackers (up to N)", already goes to the chooser's seat on this base. Pinned by "every block question … goes to the chooser". What was still wrong was the duration (#2).
- **"End the combat phase"**: fixed (#1).

## More scenes that were right (added after the first lists)

- Scion of the Ur-Dragon becoming a copy of Atarka, World Render: double strike from Atarka's trigger, 12 commander damage under Scion, itself again after cleanup.
- Voja, Jaws of the Conclave (counters per Elf, a card per Wolf), Goro-Goro and Satoru (Dragon Spirit when a creature that entered this turn connects), Beorn the Fierce, Tyvar the Bellicose, Captain Howler, Yarus (a face-down creature that dies comes back face down and is turned up).
- Command Tower / Arcane Signet / Path of Ancestry: only the commander's colours are offered. Myth Unbound (cheaper recast, a card when the commander goes to the command zone), Reyhan (counters moved when the commander dies), Stinging Study, Witch's Clinic (needs a commander to target), Loyal Apprentice.
- Dauthi Voidwalker exiling a dying commander: the command-zone choice is then asked from exile (903.9a).
- Esika, God of the Tree // The Prismatic Bridge cast as its back face from the command zone: counted as a cast for the tax.
- A defending player leaving mid-combat (the other attacks go on), the attacking player leaving mid-combat (combat is over, next turn).
- Arcades, the Strategist / High Alert (damage by toughness, defenders attack), Wall of Glare (blocks many, divides its damage), Wall of Tears, Tetsuko Umezawa (power or toughness 1 or less: unblockable, a 0/7 Wall included).
- Full Throttle (two additional combats, attackers untap), Fallen Shinobi and Ingenious Infiltrator (ninjutsu chained on the same attack), Lightning, Army of One (stagger doubles until her controller's next turn), Bothersome Quasit + Nelly Borca (suspect, goad, goaded creatures can't block), Iroas (devotion, menace, attackers take no damage), Hellkite Charger.
- Akroma's Will on a trampler (double strike: lethal then the rest, all of it the second time), a first-strike blocker, a trampler at a planeswalker (excess goes to the planeswalker), Questing Beast through a Spore Frog (its side's combat damage can't be prevented), deathtouch against an indestructible God.
- Combat Celebrant's exert (stays tapped one untap step), Necropotence (no draw step), two Final Fortunes.
- Priority round a four-player table (caster keeps it, each player who can act gets a stop, the active player has it after a resolution).

## Still wrong, limited or not verified

- **Mana paid while an ability resolves** ("you may pay {5}{R}{R}", "counter it unless its controller pays {2}"): the engine asks and takes the player's word; nothing is tapped or checked (Hellkite Charger, Izzet Charm, Summoner-style X). By design so far; worth a pay sheet.
- **Casting a spell the player can't pay for** is not refused: the engine notes "the floating mana doesn't cover …; pay it by hand" (design: the phone's pay sheet is the guard).
- **A back face's mana cost** (The Prismatic Bridge from the command zone): the card data now carries it, but the phone's pay sheet and the engine's payment still price the front face; the engine says "pay it by hand (plus the commander tax)".
- **Replacement effects on the same event** (Hardened Scales + Branching Evolution): applied in the order best for the affected player with a note; 616.1 gives that player the choice and the engine doesn't ask.
- **Ninjutsu** is done at once, not as an ability on the stack: nobody can respond to it.
- **Master of Cruelties, Gisela, Blade of Goldnight** still show the "not fully known" note because they are on the council's waiting list (`rules/data/behaviours/disputed.json`, another stream's file); the engine now does what they say.
- **Hidden information**: "pay 2 life to have [land] enter untapped?" names a land still in the hand to every phone (the play is public; left).
- Not exercised with real cards: banding, skulk, fear, intimidate, wither, toxic, storm, replicate, casualty, melee, battle cry, monarch, initiative, day/night (none of the 19 decks has them); ward on commanders (pass 2 covered ward); a commander with "choose a Background" paired with a Background as second commander (only the tax per commander was checked, with Reyhan + Karlach).
- Sim 506's "that card has no such ability" refusals (a Mountain under Ultima with Chromatic Lantern): the simulated player and the engine disagree about that land's abilities; not investigated.
