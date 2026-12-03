# Card readings waiting for a decision

Written by `rules/scripts/council.ts accept`; the data is `disputed.json`. Do not edit by hand.

## Disputed (1)

The two writers read the card differently and the rulings did not settle it. Pick A or B (or neither).

### Ian Malcolm, Chaotician

On their turn, may a player cast only one spell per turn from the cards exiled with Ian Malcolm, or as many as they can pay for?

- **A:** No limit: each player may cast any number of those cards during their own turn, one at a time.
- **B:** One per turn: each player may cast a single spell this way during each of their turns.

## Blocked on vocabulary (38)

The schema cannot describe these yet. Each line names what is missing; cards that share a gap are fixed together by extending `rules/behaviour/types.ts`.

- **Nashi, Moon Sage's Scion** — alternative cost of life equal to mana value for cards played this way
- **Henzie "Toolbox" Torre** — blitz cost reduction per times commander was cast from command zone
- **Master of Cruelties** — can only attack alone; attacks and isn't blocked trigger; assigns no combat damage
- **Detective's Phoenix** — cast from graveyard only using a named keyword cost
- **Corrupted Shapeshifter** — choice among fixed P/T-and-keyword forms as it enters
- **Ocelot Pride** — city's blessing condition
- **Guardian Project** — condition: shares a name with another object
- **Morophon, the Boundless** — cost reduction limited to coloured mana (overrides rule 118.7b); both writers dropped it
- **Cemetery Prowler** — cost reduction per card type shared with exiled cards
- **Everything Comes to Dust** — creatures that convoked this spell
- **Neriv, Heart of the Storm** — damage multiplier limited by source
- **Magus Lucea Kane** — delayed trigger that expires at end of turn
- **Curse of Opulence** — each opponent attacking that player
- **Kolodin, Triumph Caster** — effect: a Mount becomes saddled
- **Merciful Mandate** — end the combat phase
- **Nicol Bolas, the Ravager // Nicol Bolas, the Arisen** — exile all but bottom card of library
- **Call the Spirit Dragons** — for each colour, choose a permanent of that colour; count of distinct objects affected
- **Muldrotha, the Gravetide** — graveyard play permission once per permanent type each turn
- **Ajani, Nacatl Pariah // Ajani, Nacatl Avenger** — keep one permanent of each type, sacrifice the rest
- **Marina Vendrell** — lock or unlock a Room door
- **Mirari's Wake** — mana of a type the tapped land produced
- **Opal Palace** — mana rider: permanent enters with extra counters
- **Overgrown Zealot** — mana spendable only to turn permanents face up
- **Averna, the Chaos Bloom** — modifying how cascade resolves
- **Bigger on the Inside** — next spell a player casts gains a keyword
- **Meren of Clan Nel Toth** — number of counters a player has
- **Maskwood Nexus** — objects in every zone except the battlefield
- **Dollmaker's Shop // Porcelain Gallery** — one or more filtered creatures attack a player
- **Kang the Conqueror** — power-up abilities
- **Gisela, Blade of Goldnight** — prevent half the damage
- **Crystalline Giant** — random counter kind from a list
- **Chief Montgomery Scott** — second enters-with counter kind on a move
- **Frantic Scapegoat** — stops being suspected
- **Call the Coppercoats** — strive cost per target; any number of target players
- **Great Train Heist** — target player named only for a later delayed trigger
- **Myth Unbound** — times commander was cast from command zone; trigger on card put into command zone
- **Misleading Signpost** — trigger only during a given step; reselect what an attacker attacks
- **Obscuring Aether** — turn permanent face down
