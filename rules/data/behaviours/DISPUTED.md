# Card readings waiting for a decision

Written by `rules/scripts/council.ts accept`; the data is `disputed.json`. Do not edit by hand.

## Disputed (0)

The two writers read the card differently and the rulings did not settle it. Pick A or B (or neither).

## Blocked on vocabulary (81)

The schema cannot describe these yet. Each line names what is missing; cards that share a gap are fixed together by extending `rules/behaviour/types.ts`.

- **Nashi, Moon Sage's Scion** — alternative cost of life equal to mana value for cards played this way
- **Sephiroth, Fabled SOLDIER // Sephiroth, One-Winged Angel** — as this transforms (not a trigger)
- **Scourge of the Throne** — attacks the player with the most life / first attack each turn
- **Proteus Machine** — becomes the chosen creature type
- **The Irencrag** — becomes with a new name
- **Henzie "Toolbox" Torre** — blitz cost reduction per times commander was cast from command zone
- **Master of Cruelties** — can only attack alone; attacks and isn't blocked trigger; assigns no combat damage
- **Detective's Phoenix** — cast from graveyard only using a named keyword cost
- **The Cyber-Controller** — characteristics of a permanent put face down
- **Corrupted Shapeshifter** — choice among fixed P/T-and-keyword forms as it enters
- **Sower of Discord** — choose two players; the other chosen player
- **Ocelot Pride** — city's blessing condition
- **Tendershoot Dryad** — city's blessing condition
- **Seasoned Cryomancer** — computed number of targets
- **Guardian Project** — condition: shares a name with another object
- **Panoptic Projektor** — cost reduction for only the next matching spell
- **Morophon, the Boundless** — cost reduction limited to coloured mana (overrides rule 118.7b); both writers dropped it
- **Cemetery Prowler** — cost reduction per card type shared with exiled cards
- **Teysa, Opulent Oligarch** — count of opponents who lost life this turn
- **Skullbriar, the Walking Grave** — counters stay on the card across zone changes
- **Printlifter Ooze** — created token enters with counters
- **Everything Comes to Dust** — creatures that convoked this spell
- **Questing Beast** — damage can't be prevented
- **Neriv, Heart of the Storm** — damage multiplier limited by source
- **Smaug the Impenetrable** — dealt noncombat damage trigger
- **Magus Lucea Kane** — delayed trigger that expires at end of turn
- **Shelob, Child of Ungoliant** — died after being dealt damage this turn by a given source
- **Silverback Elder** — dig: taken card enters tapped
- **The Earth Crystal** — distribute counters among targets
- **Curse of Opulence** — each opponent attacking that player
- **Slaughter the Strong** — each player keeps chosen creatures under a total power cap, sacrifices the rest
- **Snort** — effect on each player who did the optional action this way
- **Kolodin, Triumph Caster** — effect: a Mount becomes saddled
- **Merciful Mandate** — end the combat phase
- **The Lost and the Damned** — enters from anywhere except a zone
- **Nicol Bolas, the Ravager // Nicol Bolas, the Arisen** — exile all but bottom card of library
- **Spikefield Hazard // Spikefield Cave** — exile instead if it would die this turn
- **Starfleet Communicator** — filter by subtype of attached Equipment
- **Plagon, Lord of the Beach** — filter comparing an object's own toughness with its own power
- **Rielle, the Everwise** — first time each turn trigger (discard)
- **Call the Spirit Dragons** — for each colour, choose a permanent of that colour; count of distinct objects affected
- **Muldrotha, the Gravetide** — graveyard play permission once per permanent type each turn
- **Ajani, Nacatl Pariah // Ajani, Nacatl Avenger** — keep one permanent of each type, sacrifice the rest
- **Marina Vendrell** — lock or unlock a Room door
- **The Wandering Emperor** — loyalty abilities at instant speed
- **Smaug, Wicked Worm** — mana from a Treasure was spent to cast it
- **Mirari's Wake** — mana of a type the tapped land produced
- **Opal Palace** — mana rider: permanent enters with extra counters
- **Overgrown Zealot** — mana spendable only to turn permanents face up
- **Soul Partition** — may_play cost increase only when an opponent casts it
- **Averna, the Chaos Bloom** — modifying how cascade resolves
- **Temur Charger** — morph with a non-mana cost
- **Bigger on the Inside** — next spell a player casts gains a keyword
- **Meren of Clan Nel Toth** — number of counters a player has
- **Maskwood Nexus** — objects in every zone except the battlefield
- **Dollmaker's Shop // Porcelain Gallery** — one or more filtered creatures attack a player
- **Song of the Dryads** — permanent loses all other types, colours and abilities (set types)
- **Kang the Conqueror** — power-up abilities
- **Gisela, Blade of Goldnight** — prevent half the damage
- **Reyhan, Last of the Abzan** — put into command zone trigger
- **The Ozolith** — put the same counters a departed permanent had
- **Crystalline Giant** — random counter kind from a list
- **Rhys, the Evermore** — remove any number of counters of any kind
- **Raph & Mikey, Troublemakers** — reveal_until card enters attacking
- **Sméagol, Helpful Guide** — reveal_until: card enters under your control
- **Chief Montgomery Scott** — second enters-with counter kind on a move
- **Rain of Riches** — spell gains keyword by mana spent on it
- **Siren Stormtamer** — spell or ability that targets you (the player)
- **Reidane, God of the Worthy // Valkmira, Protector's Shield** — static prevention of a fixed amount of damage (also: you become the target trigger)
- **The Ur-Dragon** — static that works from command zone and battlefield
- **Frantic Scapegoat** — stops being suspected
- **Call the Coppercoats** — strive cost per target; any number of target players
- **Solidarity of Heroes** — strive: cost increase per target beyond the first
- **Retreat to Coralhelm** — tap or untap one target (choice on resolution)
- **Great Train Heist** — target player named only for a later delayed trigger
- **Myth Unbound** — times commander was cast from command zone; trigger on card put into command zone
- **Misleading Signpost** — trigger only during a given step; reselect what an attacker attacks
- **Obscuring Aether** — turn permanent face down
- **Restricted Office // Lecture Hall** — unlock door trigger (Room)
- **Ozai, the Phoenix King** — unspent mana (kept and recoloured; counted in a condition)
- **Sauron, the Dark Lord** — ward with a non-mana cost
