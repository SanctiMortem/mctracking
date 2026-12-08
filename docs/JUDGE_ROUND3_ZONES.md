# Judge round 3: zones, counters, Auras — real cards from the pod's decks

Third pass of the night (2026-12-08). Passes 1 and 2 built these areas and tested them with made-up
cards; this pass scripts scenes with the REAL cards of the 19 app decks through the phone's driver
(`rules/scripts/judge-sim/scene.ts`), compares each result with the Comprehensive Rules, and fixes
what is wrong. Card names only here (no card text). Every fix has a phone-path test with made-up
cards in `__tests__/unit/rules/liveRound3Zones.test.ts`.

Legend: **OK** the scene matched the rules · **FIXED** was wrong, fixed here (test named) ·
**BY HAND** the engine says so in a note and leaves it to the players · **OPEN** still wrong or unverified.

## 1. Cascade (702.85) and discover

Scenes: 39. Deck cards with cascade, discover, or that give / care about cascade: 20; 18 put through a scene, 1 by hand (Bigger on the Inside), 1 not run (Tecutlan's discover).

### Fixed

| # | What was wrong | Seen with | Fix | Test |
|---|---|---|---|---|
| C1 | A spell that already has cascade and is also GIVEN cascade got one trigger, not two (702.85c). | Maelstrom Colossus cast with Imoti, Celebrant of Bounty out | `grantedSpellKeywords` adds one trigger per grant, printed or not | "a spell that has cascade and is given cascade triggers once per instance" |
| C2 | "As you cascade, you may put a land card from among the exiled cards onto the battlefield tapped" was not known at all (the commander of a deck). | Averna, the Chaos Bloom | Cascade asks, per permanent that says so, before the cast question; the land enters tapped and is not put on the bottom (`cascadeLandSources` in `restrictions.ts`, used by `keywordActions.ts`) | "as you cascade … asked before the cast", "declining the land leaves every exiled land on the bottom" |
| C3 | Cascading into a split card, an adventurer card or a Room never asked which half / part / door: it cast the first half (a Room entered with both doors locked). | Wear // Tear, Brazen Borrower, Dollmaker's Shop // Porcelain Gallery | A spell cast by an effect as it resolves asks for the half like any cast (timing ignored, 608.2g); cascade and discover pass the mana value the spell as cast must stay within (702.85a, 701.57a), so a too-expensive half or door is not offered | "cascading into a split card asks which half", "… into a Room asks which door", "… into an adventurer card" |
| C4 | A split card hit by cascade was "not cast: no legal target" when only its FIRST half lacked a target. | Wear // Tear with no artifact on the table | Each half is weighed (601.2c); a half with no legal target is not offered | "a split card with one half that has no legal target is still cast as the other half" |
| C5 | "… the total mana value of OTHER spells you've cast this turn" counted the spell itself (8 more damage). | Call Forth the Tempest (killed a 10/10 with 4 damage due) | The cast filter knows the spell itself by its card (`notThis`) | "other spells you've cast this turn leaves the spell itself out" |
| C6 | "When this dies, create a token for each +1/+1 counter on it" made ONE token whatever it had (the count read the card in the graveyard, and "zero tokens" made one). | Hooded Hydra (4 counters: 1 Snake; X = 0 from cascade: 1 Snake) | Its own leaves-the-battlefield trigger counts the counters it had (608.2h); zero tokens makes none | "for each +1/+1 counter on it in its own dies trigger", "with no counters it makes no token at all" |

### Checked, correct

- Bloodbraid Elf — hit cast, the rest on the bottom in a random order, nothing left in exile; declined: the hit goes to the bottom too; a miss (only lands and too-expensive cards): everything back on the bottom.
- Shardless Agent — into a modal double-faced card (front face cast); skips a split card whose combined mana value is too high.
- Maelstrom Wanderer — from the command zone: two triggers, each resolves on its own, the second sees the library after the first.
- Apex Devastator — four triggers; into Dusk // Dawn (only Dusk offered: Dawn has aftermath).
- Call Forth the Tempest — two triggers; damage now right (C5).
- Maelstrom Colossus — into Forceful Denial (its own cascade triggers; a hit with no legal target goes to the bottom).
- Forceful Denial, Natural Reclamation, Violent Outburst, Volcanic Torrent — the cascaded spell resolves first; their own effect after.
- Etherium-Horn Sorcerer, Aurora Phoenix (cast; and from the graveyard: returns to hand when a cascade spell is cast), Sakashima's Protege (cascade, then copies a permanent that entered this turn).
- Imoti, Celebrant of Bounty — a 6-drop gets cascade, a 2-drop doesn't.
- Wild-Magic Sorcerer — only the first spell cast from exile each turn gets cascade (the cascade hit itself).
- Rain of Riches — the first spell paid with Treasure mana cascades when the mana was tapped on the table. (If an earlier spell that turn was paid "by hand", the engine can't know and gives no cascade, silently: OPEN, small.)
- Throes of Chaos — retrace from the graveyard discards a land and cascades.
- Cascade into X spells (Hooded Hydra, Green Sun's Zenith): X is 0.
- Bala Ged Recovery (front needs a target, back is a land): not cast, goes to the bottom, with a note.

### By hand / open

- Bigger on the Inside — "the next spell they cast this turn has cascade": BY HAND (the engine's note says so).
- Valki, God of Lies — cascade always casts the front face; the back face (legal when the cascade spell costs more than 7) is not offered: OPEN (the table doesn't know a back face's mana cost).

## 2. Phasing (702.26)

Scenes: 6. Deck cards: 3 (Teferi's Protection, Guardian of Faith, U.S.S. Defiant, Mirror Migrant), all covered. No bug found.

- Teferi's Protection — board of 16 tokens, a commander (tapped), a creature with Rancor + Skullclamp + counters, an opponent's Song of the Dryads on my creature, my Shiny Impetus on an opponent's creature: everything I control phases out with what is attached (the opponent's Aura goes with my creature, 702.26g); no leaves / dies triggers (Rancor stays, Skullclamp draws nothing); tokens survive; life can't change; I can't be targeted. Opponent's sweeper misses them. My untap step: all phase in, attached as before, counters kept, no enters triggers (Avenger of Zendikar makes no Plants, Cathars' Crusade puts no counters), the tapped commander untaps. My Aura whose creature was exiled meanwhile phases in and goes to the graveyard (704.5m).
- Guardian of Faith — cast in response to Farewell: the targets (commander included) phase out and survive; it and the others are exiled; they come back on my turn. A trigger resolving after the phase-out doesn't touch them.
- Guardian of Faith in combat — an attacking creature phased out is removed from combat (506.4) and deals no damage; its Aura goes with it.
- U.S.S. Defiant, Mirror Migrant — it and the target phase out, and phase in together with counters kept.

## 3. Counters

Scenes: 15. Deck cards put through a scene: 36 of the ~150 that mention counters (every card that doubles, adds to, halves or moves counters; the rest share their wording with these and were covered by the card lab, not by a scene of their own: see "Not covered").

### Fixed

| # | What was wrong | Seen with | Fix | Test |
|---|---|---|---|---|
| K1 | "If YOU would put counters on a permanent or player …" looked at who controls the permanent, not who puts the counters: my counters on an opponent's creature were halved, an opponent's counters on my creature were doubled. | Vorinclex, Monstrous Raider (Gift of the Viper on an opponent's creature; an opponent's Unexpected Fangs on mine); Innkeeper's Talent level 3 has the same words | `replace.ts`: with no "on a … you control" filter, the rule follows the player who puts them (the counter event's seat) | "if YOU would put counters: doubled on an opponent's creature too …" |
| K2 | Counters on PLAYERS (poison, energy, experience) were never doubled or halved. | Vorinclex with Triumph of the Hordes (18 poison where 9 was dealt is now right), Blighted Agent attacking Vorinclex's controller | Poison and player-counter events say who gives them (`by`); `replace.ts` applies "if you would put counters on a … player" and "if you would get counters" | "counters on a player follow the same rule", "infect damage from an opponent's creature gives half the poison" |
| K3 | "If an EFFECT would put counters on a permanent you control" also doubled the loyalty put as the COST of a loyalty ability (+1 became +2). | Doubling Season with Elspeth, Storm Slayer | New optional `effectOnly` on the `multiply` replacement (the reader sets it from the words "If an effect would put"); loyalty costs are marked `cost` on the counter event | "if an EFFECT would put counters doubles a planeswalker's starting loyalty but not the loyalty put as a cost", "the reader marks …" |
| K4 | "Whenever a creature you control leaves the battlefield, if it had counters on it, put those counters on this" never triggered: the "if" looked at the card where it went (no counters there). | The Ozolith (creature exiled, sacrificed, bounced; a commander that keeps its counters gives them too) | `that_is` conditions and `move_counters` use the counters it had as it last existed on the battlefield (603.10a, 608.2h), also when the card has a new id in a hand | "if it had counters on it, put those counters on this", "… and of one returned to its owner's hand" |
| K5 | "Each other creature you control enters with counters equal to THIS creature's toughness" read the toughness of the creature entering. | Arwen, Weaver of Hope (a 4/4 entered with 4, a 2/2 with 2, should be 1 each) | `replace.ts`: another permanent's enters-with rule is evaluated from that permanent | "enters with counters equal to THIS creature's toughness" |
| K6 | A creature with "enters with X counters" returning from a graveyard or exile left a "add them by hand" note. | Hooded Hydra returned by persist / Living Death | X is 0 for a permanent that wasn't cast (107.3m): `notCast` from the settle loop | "returns from the graveyard has X = 0, with no note" |
| K7 | A planeswalker made a creature by an Equipment had no power or toughness at all, and "+1/+1 for each counter on it" didn't count. | Luxior, Giada's Gift on Elspeth | A permanent made a creature by an effect with no size of its own is 0/0 (208.3); "counters on equipped / enchanted permanent" and "any kind of counter" are counted | "a planeswalker made a creature by an Equipment is a 0/0 that gets +1/+1 for each counter" |
| K8 | "Put a hexproof counter on target creature, then move counters from your other creatures onto THAT creature" moved everything onto the creature whose trigger it was (and took the target's own counters). | Slippery Bogbonder | On a trigger about its own source, "that" is the object it targeted | "put a counter on target creature, then move counters … onto THAT creature" |

(C6 above — Hooded Hydra's Snakes — is a counters bug too.)

### Checked, correct

- Doubling Season + Vorinclex + Ozolith, the Shattered Spire together: one counter becomes 8 (the order best for the player, said in a note, 616.1); Reyhan, Last of the Abzan enters with 16; a planeswalker's starting loyalty is doubled by both; tokens: Elspeth, Storm Slayer and Doubling Season make 4 Soldiers from 1.
- Gift of the Viper, Unexpected Fangs, Fully Grown, Blood Curdle, Call of the Death-Dweller — keyword counters give the keyword; the choice of creature is asked.
- Karn's Bastion, Evolution Sage — proliferate offers every permanent and player with counters, every kind goes up by one (+1/+1, -1/-1, loyalty, stun, poison, experience).
- Triumph of the Hordes, Skithiryx, the Blight Dragon, Blighted Agent — infect: -1/-1 counters on creatures, poison on players, ten poison loses.
- Skullbriar, the Walking Grave — keeps its counters in exile and the command zone; Reyhan, Last of the Abzan — her counters go to a creature when one with counters dies (twice with Teysa Karlov), not when a commander goes from exile to the command zone.
- Isilu, Carrier of Twilight (persist to the others), Pyreheart Wolf (undying): back once with the counter, not a second time; +1/+1 and -1/-1 cancel (704.5q).
- Tribble Cluster — tokens equal to its power as it died.
- Bramblewood Paragon, Rhythm of the Wild (riot: asked), Arwen (after K5), Hooded Hydra with X — enters-with counters add up.
- Hydra's Growth (doubles at upkeep), Well Rested (untap: two counters, life, a card, once a turn), Cathars' Crusade, Avenger of Zendikar (landfall counters), Solidarity of Heroes (doubles; its strive cost is BY HAND with a note), Forgotten Ancient, Toph, Earthbending Master (experience).
- The Wandering Emperor, Elspeth, Storm Slayer — loyalty up and down, starting loyalty.

## 4. Auras and Equipment

Scenes: 5 (each with several cards). Deck cards: 16 of 27 put through a scene.

### Fixed

| # | What was wrong | Seen with | Fix | Test |
|---|---|---|---|---|
| A1 | "If this would be put into a graveyard from anywhere, exile it instead" on the Aura itself was left "by hand": the Aura went to the graveyard when its creature died. | Dorothea's Retribution | `replace.ts`: the replacement is applied when the card speaks of itself, as it already was for "that card" | "if this would be put into a graveyard from anywhere, exile it instead on an Aura" |

(K7 above — Luxior on a planeswalker — is an Equipment bug too.)

### Checked, correct

- Dorothea, Vengeful Victim — cast from the graveyard with disturb: enters as the Aura on the chosen creature; the enchanted creature's attack makes the 4/4 Spirit tapped and attacking, sacrificed at end of combat. Sword of the Animist — its attack trigger asks and searches.

- Rancor, Hydra's Growth, Crown of Skemfar, Well Rested, Stoneskin (flash, in response to damage), Shiny Impetus — attach on resolution, their bonuses add up, and when the creature is exiled, dies or stops being a creature they go to the graveyard (704.5m); Rancor returns to its owner's hand; an Aura whose creature was exiled while the Aura was phased out goes to the graveyard when it phases in.
- Skullclamp, Mask of Memory, Lightning Greaves, Swiftfoot Boots, Mithril Coat (flash, attaches to a legendary creature as it enters, indestructible) — stay on the battlefield unattached when the creature leaves (704.5n); Skullclamp draws only when the creature dies (not when exiled); shroud stops a second Equipment being moved onto the creature.
- Song of the Dryads — on a commander with counters, an Aura and an Equipment: it is a Forest land with no abilities, the "enchant creature" Aura falls off, the Equipment becomes unattached, the counters stay; ward on the commander is asked first; when the Song is destroyed the commander is itself again.
- Rabbit Battery — reconfigure: attached it isn't a creature (a sweeper of creatures misses it), unattached it is one again.
- Luxior, Giada's Gift — see K7.
- BY HAND (the engine's note says so): Detective's Phoenix (bestow with collect evidence), Curse of Opulence (its trigger), Bigger on the Inside, Starfleet Communicator's attack trigger.
- Not put through a scene: The Irencrag, Trailblazer's Boots, Whispersilk Cloak, Silkguard.

## 5. Exile and return

Scenes: 19. Deck cards: 19.

### Fixed

| # | What was wrong | Seen with | Fix | Test |
|---|---|---|---|---|
| E1 | "You may exile this, then return it to the battlefield transformed" left the card in exile for good. | Ajani, Nacatl Pariah (the trigger is about the Cats that died; "it" was looked for among them) | `resolve.ts`: when none of the trigger's own objects is in the zone, "that card" is the card the effect just exiled | "exile this, then return it … really brings it back" |
| E2 | Champion was done twice (two Elves exiled): the record wrote champion out AND kept the keyword. | Wren's Run Packmaster | The record keeps only the keyword (`rules/data/behaviours/night-001.json`, records rebuilt); a scan of all deck records found no other keyword written out twice | "champion on the council record is one trigger" |
| E3 | A card returned face down as "a Forest land" had Forest as a card type, and could not be tapped for mana at all ("a face-down permanent has no abilities"). | Yedora, Grave Gardener | `becomes`: a land type in the type list is a subtype (and the only one); a face-down permanent has none of its card's abilities but does have what it was given since (305.6), in the engine and in the list the phone reads | "the one returned face down is a Forest land that taps for {G}", "a face-down creature still has no abilities to activate" |
| E4 | With several creatures dying at once, "you may return it?" was asked once per creature without saying which. | Yedora, Grave Gardener; Reyhan | The question names the object the trigger is about | same test as E3 |
| E5 | "As an additional cost to cast this spell, behold an Elf and exile it" was skipped in silence. | Champions of the Perfect | Still not charged (behold is not in the engine), but now said in a note: "pay its additional cost by hand" — OPEN | "an additional cost the engine can't charge is said" |

### Checked, correct

- Aang's Iceberg — a creature with an Aura, an Equipment and counters is exiled (Aura to its owner's hand or graveyard, Equipment stays), and returns untapped, with no counters, under its owner's control when the Iceberg leaves; a commander: its owner is asked (903.9a), and it returns only if it was left in exile; a token: gone for good; the Iceberg destroyed in response to its own trigger: nothing is exiled (610.3c).
- Temporal Tribulation, Chief Kyle, Transporter Tech, Balance of Terror's wording — exiled now, back at the beginning of the next end step of the same turn, under their owner's control, as new objects (enters triggers fire again: Avenger of Zendikar's Plants, Cathars' Crusade).
- The Guardian of Forever — the sacrificed creature returns at the next end step.
- Spell Queller — the spell is exiled; when the Queller leaves, its owner may cast it for free.
- Valki, God of Lies — a creature card from an opponent's hand is exiled; Valki becomes a copy for X; the card returns when Valki leaves.
- Ojer Taq, Deepest Foundation — dies, returns tapped and transformed as a land (as a commander: asked first). Enduring Curiosity — returns as an enchantment that isn't a creature. Earthbending Lesson — the land creature exiled returns tapped.
- Spikefield Hazard — "if it would die this turn, exile it instead": no dies triggers, no undying.
- Exalted Sunborn — cast for its warp cost, exiled at the next end step (the later cast from exile was not driven to the end in this pass: unverified here, covered by pass 2's test).
- Swords to Plowshares, Deadly Rollick, Farewell on boards with commanders, tokens and attachments.
- OPEN: Ajani, Nacatl Avenger's starting loyalty is put on by hand (the table doesn't know a back face's loyalty and the card has no council record).

## 6. Sacrifice, dying, graveyards

Scenes: 9. Deck cards: 18.

### Fixed

| # | What was wrong | Seen with | Fix | Test |
|---|---|---|---|---|
| G1 | "Each player … sacrifices ALL creatures they control" asked each player to sacrifice ONE. | Living Death | `resolve.ts` sacrifice: "each" takes every permanent of that player that fits, with no choice | "each player sacrifices all creatures they control takes every creature" |
| G2 | "Draw cards equal to the sacrificed creature's power" used the printed power when the sacrifice was a spell's additional cost. | Life's Legacy (a 0/0 Hydra with counters and Skullclamp drew 0); Momentous Fall, Rite of Consumption have the same words | The cast path records what the creature was as it was sacrificed, like activated abilities already did | "the sacrificed creature's power of a spell's additional cost" |
| G3 | "Sacrifice this: draw a card for each charge counter on it" drew nothing. | Culling Dais | The cost's last-known information carries the counters; "counters on this" reads it when the source sacrificed itself | "Sacrifice this: draw a card for each counter on it" |

### Checked, correct

- Greater Good, Altar of Dementia — the power as it was sacrificed (counters, Rancor); Rancor returns to hand.
- Teysa Karlov — dies triggers happen twice (Skullclamp draws 4, Hooded Hydra's Snakes twice, Reyhan twice).
- Commander dying (903.9a): asked; Skullbriar keeps its counters in the command zone; dies triggers still happen.
- Dauthi Voidwalker — an opponent's cards go to exile with a void counter instead of the graveyard (no dies triggers, no undying, an Aura too); a commander is still offered the command zone; the Voidwalker's ability lets me play one of them for free and it comes under my control.
- Tombstone Stairwell — each upkeep each player gets a token per creature card in their graveyard; they are destroyed at end of turn; cumulative upkeep is asked.
- Victimize, Ruthless Winnower (each player's upkeep, a non-Elf of their choice), Slaughter the Strong (each player keeps total power 4 or less).
- Tribble Cluster, Hooded Hydra — tokens for what they were as they died.

## Not covered in this pass (honest list)

- Counters: about 110 deck cards that put or use counters in ordinary ways ("put a +1/+1 counter on …", evolve, adapt, modular-like wording) were not given a scene of their own; shield, finality and stun-on-enter cards (Seasoned Cryomancer's reflexive trigger is BY HAND), energy (Volatile Stormdrake), The Ozolith's "move at beginning of combat", Opal Palace, Crystalline-Giant-style random counters.
- Cascade: Brass's Tunnel-Grinder // Tecutlan (discover from mana spent), Bigger on the Inside (by hand), a modal double-faced card's back face from cascade.
- Exile and return: suspend and foretell from the real cards (Haunting Voyage), hideaway lands (Mosswort Bridge, Windbrisk Heights — checked in pass 2), impulse-exile cards (Etali, Ragavan, Fallen Shinobi, Professional Face-Breaker, Nashi), Valgavoth, Terror Eater, Jodah, Rashmi, Commander Spock, Settle the Wreckage, Reality Shift.
- Dies / graveyard: Patriarch's Bidding, Raise the Past, Haunting Voyage, Yarus, Deathmist Raptor, Phoenix Chick, The Balrog of Moria, Mogis, Volatile Stormdrake's "sacrifice unless", graveyard hate lands (Bojuka Bog, Scavenger Grounds).
- Rain of Riches after a spell paid "by hand" the same turn: no cascade and no note.
