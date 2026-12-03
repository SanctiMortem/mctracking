# Card readings waiting for a decision

Written by `rules/scripts/council.ts accept`; the data is `disputed.json`. Do not edit by hand.

## Disputed (0)

The two writers read the card differently and the rulings did not settle it. Pick A or B (or neither).

## Blocked on vocabulary (98)

The schema cannot describe these yet. Each line names what is missing; cards that share a gap are fixed together by extending `rules/behaviour/types.ts`.

- **Aggravated Assault** — additional main phase after an extra combat
- **Call Forth the Tempest** — amount from what happened earlier this turn
- **Caller of the Claw** — amount from what happened earlier this turn
- **Dyadrine, Synthesis Amalgam** — amount of mana spent to cast it
- **Bloodsoaked Insight // Sanguine Morass** — amount: life lost this turn; mana of any type may be spent
- **Call the Coppercoats** — any number of target players; cost per target beyond the first
- **Ancient Brass Dragon** — any number of targets under a total mana value cap
- **Errant and Giada** — any of several keywords in a filter
- **Corrupted Shapeshifter** — as-enters choice among power/toughness and keyword profiles
- **Aven Interrupter** — becomes plotted (effect); spell filter by zone cast from
- **Champion of Lambholt** — block restriction between filtered blockers and attackers
- **Cold-Blooded Crew** — block restriction between filtered blockers and attackers
- **Bower Passage** — block restriction depending on the attacker
- **Brazen Borrower // Petty Theft** — block restriction depending on the attacker
- **Brave the Sands** — can block an additional creature
- **Bloodthirster** — can't attack a player it already attacked this turn
- **Den Protector** — can't be blocked by creatures matching a filter
- **Darksteel Angel** — can't have counters of a kind put on
- **Captain Kirk, Boldly Going** — card with a specific name
- **Cemetery Prowler** — cards exiled with this card; count of card types shared with a spell
- **Connecting the Dots** — cards exiled with this card; top card of library as an object
- **Tireless Provisioner** — choice between effects made on resolution (not a mode)
- **Caretaker's Talent** — class levels
- **Cool but Rude** — Class levels
- **Dig Up** — cleave: text removed when the alternative cost is paid
- **Cursed Mirror** — copy with exceptions
- **Double Major** — copy with exceptions
- **Donal, Herald of Wings** — copy with exceptions; optional action limited to once each turn
- **Astonishing Spider-Man** — count of cards discarded this turn
- **Christine Chapel, Combat Medic** — count of differently named lands
- **Commander Spock** — count of differently named lands
- **Chief Montgomery Scott** — count of differently named lands; filter by card type or subtype; enters with extra counters on a moved card
- **Colossal Clone Master** — count of differently named lands; structured copy exceptions
- **Augur of Autumn** — coven: three creatures with different powers
- **Anti-Venom, Horrifying Healer** — damage prevention with a follow-up effect using the amount prevented
- **Twinflame Tyrant** — damage replacement limited by who or what is dealt the damage
- **Captain Howler, Sea Scourge** — delayed trigger that repeats all turn
- **Nykthos, Shrine to Nyx** — devotion to the chosen colour as an amount
- **Chandra's Ignition** — each object other than the ability's target
- **Dack Fayden** — emblem with an ability
- **Araumi of the Dead Tide** — exile cost with a computed count; granted keyword with a cost
- **Edward Kenway** — exile face down from library top, then play
- **Etali, Primal Storm** — exile top card of each player's library
- **Blaster, Combat DJ // Blaster, Morale Booster** — grant to a union of two object filters; counter_placed trigger by who placed them
- **Ashling, the Limitless** — granting a keyword with a cost to spells as they are cast
- **Brass's Tunnel-Grinder // Tecutlan, the Searing Rift** — keyword action with a computed number
- **Bumi's Feast Lecture** — keyword action with a computed number
- **Detective's Phoenix** — keyword cost that includes a keyword action; cast from graveyard only by a keyword cost
- **Ambush Commander** — lands become creatures (set types, colour, P/T together)
- **Esper Sentinel** — mana payment of a computed amount
- **Arena of Glory** — mana rider that gives the spell paid for a keyword (not a trigger)
- **Castle Garenbrig** — mana spending restriction
- **Crucible of the Spirit Dragon** — mana spending restriction
- **Savage Ventmaw** — mana that is not lost as steps and phases end
- **Averna, the Chaos Bloom** — modifies how a keyword (cascade) resolves
- **Bloodletter of Aclazotz** — multiply life loss
- **Bigger on the Inside** — next spell a player casts gains a keyword
- **Crippling Fear** — not of the chosen type
- **Blast-Furnace Hellkite** — object filter by which player it is attacking
- **Elturel Survivors** — objects the defending player controls
- **Assemble the Players** — once-each-turn limit on a static casting permission
- **Bloom Tender** — one mana of each colour among permanents
- **Boseiju, Who Endures** — one target, alternative kinds with separate restrictions
- **Aang, Swift Savior // Aang and La, Ocean's Fury** — one target, alternative kinds with separate restrictions
- **Combat Celebrant** — optional exert as it attacks, if not exerted this turn
- **Blinding Angel** — player skips a phase or step
- **Crystal Barricade** — prevention of noncombat damage only
- **Crystalline Giant** — random choice among counter kinds the permanent lacks
- **Call the Spirit Dragons** — repeat for each colour with a choice per colour
- **Aven Mindcensor** — replacement: library search limited to top N cards
- **Ajani, Nacatl Pariah // Ajani, Nacatl Avenger** — return to battlefield transformed; keep one of each type, sacrifice the rest
- **Ashcloud Phoenix** — return to the battlefield face down
- **Deathmist Raptor** — return to the battlefield face down
- **Eladamri, Korvecdal** — reveal a card from a choice of zones (hand or library top)
- **Evolutionary Leap** — reveal from library top until a matching card
- **Atla Palani, Nest Tender** — reveal from library until a card of a kind
- **Esika, God of the Tree // The Prismatic Bridge** — reveal from library until a matching card
- **Archdruid's Charm** — search destination that depends on the card found
- **Path of Ancestry** — shares a creature type with your commander
- **Guardian Project** — shares a name with another object
- **Echo of Eons** — shuffle several zones into library
- **Dracogenesis** — static permission to cast spells without paying mana costs
- **Cavern of Souls** — structured mana spending restriction and rider
- **Collective Defiance** — target opponent or planeswalker
- **Untimely Malfunction** — target spell or ability with a single target; also 'one or two targets'
- **Strionic Resonator** — target triggered ability (kind of ability as a filter)
- **Call of the Death-Dweller** — targets limited by combined mana value
- **Drakuseth, Maw of Flames** — targets that must differ from an earlier target in the same ability
- **Belladonna Took** — times this ability has resolved this turn
- **Adeline, Resplendent Cathar** — token enters attacking a chosen player or planeswalker
- **Ancient Greenwarden** — trigger doubling limited by cause (abilities set off by a land entering)
- **Dollmaker's Shop // Porcelain Gallery** — trigger on a player being attacked
- **Curse of Opulence** — trigger on a player being attacked; attacking opponents repeat the effect
- **All Will Be One** — trigger on a player putting counters on a permanent or player; also target opponent or opponent's creature/planeswalker
- **Dour Port-Mage** — trigger on leaving the battlefield without dying
- **Balance of Terror** — up to N targets other than this card
- **Chief Kyle, Transporter Tech** — up to N targets other than this card
- **Haunting Voyage** — was-foretold condition; up to N untargeted cards from graveyard
