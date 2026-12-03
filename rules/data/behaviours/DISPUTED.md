# Card readings waiting for a decision

Written by `rules/scripts/council.ts accept`; the data is `disputed.json`. Do not edit by hand.

## Disputed (0)

The two writers read the card differently and the rulings did not settle it. Pick A or B (or neither).

## Blocked on vocabulary (36)

The schema cannot describe these yet. Each line names what is missing; cards that share a gap are fixed together by extending `rules/behaviour/types.ts`.

- **Call Forth the Tempest** — amount: total mana value of other spells cast this turn
- **Corrupted Shapeshifter** — as it enters, choose one of several fixed power/toughness and keyword sets
- **Darksteel Angel** — can't have counters put: which counter kind
- **Detective's Phoenix** — cast from graveyard only with a keyword cost (bestow)
- **Call of the Death-Dweller** — choose one of the objects an earlier effect returned
- **Dig Up** — cleave: text dropped when cleave cost paid
- **Guardian Project** — condition: object shares no name with another object
- **Combat Celebrant** — condition: this has not been exerted this turn
- **Cemetery Prowler** — cost reduction per card type shared with cards exiled with this
- **Everything Comes to Dust** — creatures that convoked this spell
- **Curse of Opulence** — each opponent attacking that player does the same
- **Ajani, Nacatl Pariah // Ajani, Nacatl Avenger** — each player keeps one permanent of each listed type and sacrifices the rest
- **Donal, Herald of Wings** — effect may be done only once each turn (not a trigger limit)
- **Brazen Borrower // Petty Theft** — filter: creatures without a keyword (can block only creatures with flying)
- **Call the Spirit Dragons** — for each colour, a chosen permanent of that colour; count of different objects affected
- **Araumi of the Dead Tide** — granted keyword whose cost is the card's mana cost
- **Bloodsoaked Insight // Sanguine Morass** — mana of any type may be spent on spells cast this way
- **Untimely Malfunction** — minimum and maximum number of targets (one or two)
- **Averna, the Chaos Bloom** — modifying how a keyword (cascade) resolves
- **Bigger on the Inside** — next spell a player casts gains a keyword
- **Twinflame Tyrant** — one filter covering a player or a permanent that player controls
- **All Will Be One** — one filter covering a player or a permanent that player controls
- **Dollmaker's Shop // Porcelain Gallery** — one or more attack a player: triggers once per player attacked
- **Drakuseth, Maw of Flames** — other targets: any-target damage that must differ from the earlier target
- **Chief Montgomery Scott** — permanent put onto the battlefield enters with counters depending on its type
- **Crystalline Giant** — random choice among counter kinds it lacks
- **Bloodletter of Aclazotz** — replacement that applies only during your turn
- **Aven Mindcensor** — search limited to the top cards of a library
- **Ashling, the Limitless** — spells cast from a given zone
- **Aven Interrupter** — spells cast from a given zone
- **Ambush Commander** — static that turns permanents into creatures (types, colour and P/T together)
- **Call the Coppercoats** — strive (cost per target beyond the first) and any number of target players
- **Collective Defiance** — target opponent or planeswalker
- **Caretaker's Talent** — trigger: when this Class becomes level N
- **Cool but Rude** — trigger: when this Class becomes level N
- **Haunting Voyage** — up to N untargeted chosen objects
