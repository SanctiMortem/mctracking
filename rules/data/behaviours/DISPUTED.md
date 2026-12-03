# Card readings waiting for a decision

Written by `rules/scripts/council.ts accept`; the data is `disputed.json`. Do not edit by hand.

## Disputed (0)

The two writers read the card differently and the rulings did not settle it. Pick A or B (or neither).

## Blocked on vocabulary (90)

The schema cannot describe these yet. Each line names what is missing; cards that share a gap are fixed together by extending `rules/behaviour/types.ts`.

- **Fist of Suns** — alternative cost offered for other spells you cast
- **Hope Estheim** — amount of life gained this turn
- **Luxior, Giada's Gift** — amount: counters of any kind on an object; static that removes a card type
- **Fast Forward** — amount: number of opponents you attacked this turn
- **Call Forth the Tempest** — amount: total mana value of other spells cast this turn
- **Corrupted Shapeshifter** — as it enters, choose one of several fixed power/toughness and keyword sets
- **Kolodin, Triumph Caster** — becomes saddled
- **Leyline of Abundance** — begin the game on the battlefield from opening hand
- **Leyline of Anticipation** — begin the game on the battlefield from opening hand
- **Freyalise, Llanowar's Fury** — can be your commander
- **Darksteel Angel** — can't have counters put: which counter kind
- **Kaalia of the Vast** — card put onto battlefield attacking a given player
- **Ghostly Pilferer** — cast from a zone other than hand
- **Detective's Phoenix** — cast from graveyard only with a keyword cost (bestow)
- **Hydroelectric Specimen // Hydroelectric Laboratory** — change target to a named object (this)
- **Lightning Axe** — choice between two additional costs
- **Call of the Death-Dweller** — choose one of the objects an earlier effect returned
- **Lord of the Void** — choose one of the objects an earlier effect returned
- **Dig Up** — cleave: text dropped when cleave cost paid
- **Hide in Plain Sight** — cloaking cards chosen from the top of the library
- **Linvala, Shield of Sea Gate** — condition: full party (party size)
- **Guardian Project** — condition: object shares no name with another object
- **Combat Celebrant** — condition: this has not been exerted this turn
- **Cemetery Prowler** — cost reduction per card type shared with cards exiled with this
- **Fynn, the Fangbearer** — counters on a player
- **Hooded Hydra** — counters put on as it is turned face up
- **Full Throttle** — creatures that attacked this turn
- **Everything Comes to Dust** — creatures that convoked this spell
- **Gisela, Blade of Goldnight** — damage to a player or their permanents
- **Final Fortune** — delayed trigger at the end step of the extra turn
- **Marina Vendrell** — dig that must take all matching cards; lock or unlock a Room door
- **Genesis Ultimatum** — dig with rest to hand
- **Inti, Seneschal of the Sun** — duration: until your next end step
- **Curse of Opulence** — each opponent attacking that player does the same
- **Ajani, Nacatl Pariah // Ajani, Nacatl Avenger** — each player keeps one permanent of each listed type and sacrifices the rest
- **Donal, Herald of Wings** — effect may be done only once each turn (not a trigger limit)
- **Leonardo, the Balance** — effect may be done only once each turn (not a trigger limit)
- **Magus of the Moat** — filter: creatures without a keyword
- **Brazen Borrower // Petty Theft** — filter: creatures without a keyword (can block only creatures with flying)
- **Inkshield** — follow-up for damage prevented by a one-shot prevention effect
- **Call the Spirit Dragons** — for each colour, a chosen permanent of that colour; count of different objects affected
- **Henzie "Toolbox" Torre** — giving spells blitz; reducing blitz costs per commander cast
- **Jon Irenicus, Shattered One** — goad with no end (rest of the game)
- **Araumi of the Dead Tide** — granted keyword whose cost is the card's mana cost
- **Horizon Explorer** — lands enter untapped; one or more attack a player: triggers once per player attacked
- **Innkeeper's Talent** — level on a replacement ability; has-any-counter filter
- **Invasion of Gobakhan // Lightshield Array** — look at a hand; attacked-this-turn filter; cost increase on a permitted cast
- **Kitesail Larcenist** — loses all other abilities
- **Gonti, Canny Acquisitor** — mana of any type can be spent
- **Bloodsoaked Insight // Sanguine Morass** — mana of any type may be spent on spells cast this way
- **Untimely Malfunction** — minimum and maximum number of targets (one or two)
- **Galadriel, Light of Valinor** — mode not chosen earlier this turn
- **Averna, the Chaos Bloom** — modifying how a keyword (cascade) resolves
- **Bigger on the Inside** — next spell a player casts gains a keyword
- **Gingerbrute** — objects without a keyword
- **Twinflame Tyrant** — one filter covering a player or a permanent that player controls
- **All Will Be One** — one filter covering a player or a permanent that player controls
- **Dollmaker's Shop // Porcelain Gallery** — one or more attack a player: triggers once per player attacked
- **Drakuseth, Maw of Flames** — other targets: any-target damage that must differ from the earlier target
- **Chief Montgomery Scott** — permanent put onto the battlefield enters with counters depending on its type
- **Gwen Stacy // Ghost-Spider** — playing a land from exile as a trigger; removing counters of any kind as a cost
- **Kang the Conqueror** — power-up abilities (once ever; none during the extra turn)
- **Crystalline Giant** — random choice among counter kinds it lacks
- **Glen Elendra Guardian** — remove a counter of any kind
- **Bloodletter of Aclazotz** — replacement that applies only during your turn
- **Lieutenant Nyota Uhura** — rest of the cards exiled by an impulse go to the bottom of the library
- **Kindred Summons** — reveal until a computed number of matching cards
- **Janice Rand, Essential Aide** — reveal_until: enters tapped
- **Harvest Season** — search for up to a computed number of cards
- **Aven Mindcensor** — search limited to the top cards of a library
- **Ashling, the Limitless** — spells cast from a given zone
- **Aven Interrupter** — spells cast from a given zone
- **Faldorn, Dread Wolf Herald** — spells cast from a given zone; permanent entering from a given zone
- **Great Train Heist** — spree: a cost per chosen mode; extra combat only during your combat; combat damage to a chosen player
- **Ian Malcolm, Chaotician** — standing permission to cast cards exiled with this, once per own turn, any mana type
- **Ambush Commander** — static that turns permanents into creatures (types, colour and P/T together)
- **Life and Limb** — static that turns permanents into creatures (types, colour and P/T together)
- **Hearthhull, the Worldseed** — station: becomes a creature with set power and toughness at N or more charge counters
- **Call the Coppercoats** — strive (cost per target beyond the first) and any number of target players
- **Frantic Scapegoat** — suspected state: condition on it and ending it
- **Collective Defiance** — target opponent or planeswalker
- **Magus Lucea Kane** — trigger: next spell or ability with {X} in its cost
- **Caretaker's Talent** — trigger: when this Class becomes level N
- **Cool but Rude** — trigger: when this Class becomes level N
- **Magmakin Artillerist** — trigger: when you cycle this card
- **Hauntwoods Shrieker** — turning a permanent face up as an effect
- **Halo Fountain** — untapping other permanents as a cost
- **Haunting Voyage** — up to N untargeted chosen objects
- **Lt. Arex, Ever-Adapting** — up to N untargeted chosen objects
- **Frantic Search** — up to N untargeted objects
