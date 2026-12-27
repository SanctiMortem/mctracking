# Engine coverage: the cards of the app's decks

> Written by `rules/scripts/engine-census.ts --write`. Don't edit it by hand: change the engine, a record or `rules/data/census/by-hand.json`, and run it again.

**1885 of 1888 distinct cards resolve fully (99.8%).** Decks read on 2026-12-27: 37.

Target: under 2% of the distinct cards left by hand. **Met: 3 cards, 0.2%.**

## Totals

|  | Before (develop 8560ddc2, 25 Dec 2026) | Now |
| --- | --- | --- |
| Resolves fully | 1723 | 1885 |
| Has a by-hand step | 36 | 3 |
| An ability never resolved | 0 | 0 |
| A trigger never seen going off | 0 | 0 |
| Words not read | 4 | 0 |
| Crash | 0 | 0 |
| **Resolving fully** | **97.7%** | **99.8%** |

Abilities: 4203, of them 4200 full.

A card counts by its worst ability. What each class means:

- **Resolves fully**: every triggered, activated and spell ability was seen resolving in the live engine with nothing left to the players; its static abilities and keywords are read whole and are of kinds the engine applies.
- **By-hand step**: it works, but the engine told the players to do part of it.
- **Never resolved**: every try was refused. **Never seen**: its trigger was never set off by a real event. **Not read**: words the engine has no reading for. **Crash**: the engine threw or got stuck.

What this does **not** say: that the result is right. The census sees that an ability runs from start to end. Whether it does what the card says is the job of the councils' tests and of the audits.

206 abilities that count as full have an instruction no scenario reached (an "otherwise" nobody took, a mode never picked). They are in `rules/data/census/coverage.json` under `notReached`.

## Per deck

By commander. A card in several decks counts in each.

| Commander | Cards | Full before | Full now | Not full |
| --- | --- | --- | --- | --- |
| Daredevil, Fearless Fighter | 77 | – | 98.7% | Sorrow's Path |
| Kaalia of the Vast | 82 | 98.8% | 98.8% | Gisela, the Broken Blade |
| Toph, the First Metalbender | 95 | 96.8% | 98.9% | Mindslaver |
| Aerid Konstrari | 90 | 95.6% | 100.0% | – |
| Arcades, the Strategist | 86 | 100.0% | 100.0% | – |
| Atla Palani, Nest Tender | 90 | 100.0% | 100.0% | – |
| Averna, the Chaos Bloom | 78 | 100.0% | 100.0% | – |
| Beorn the Fierce | 79 | 100.0% | 100.0% | – |
| Captain Howler, Sea Scourge | 87 | 100.0% | 100.0% | – |
| Captain Kirk, Boldly Going | 95 | 98.9% | 100.0% | – |
| Errant and Giada | 93 | 98.9% | 100.0% | – |
| Esika, God of the Tree // The Prismatic Bridge | 83 | 100.0% | 100.0% | – |
| Fynn, the Fangbearer | 82 | 97.6% | 100.0% | – |
| Galadriel, Light of Valinor | 87 | 100.0% | 100.0% | – |
| Goro-Goro and Satoru | 91 | 100.0% | 100.0% | – |
| Hearthhull, the Worldseed | 94 | 98.9% | 100.0% | – |
| Henzie "Toolbox" Torre | 96 | 99.0% | 100.0% | – |
| Ingris Stingerquill | 86 | 96.5% | 100.0% | – |
| Kambal, Profiteering Mayor | 82 | 100.0% | 100.0% | – |
| Kitt Kanto, Mayhem Diva | 94 | 100.0% | 100.0% | – |
| Kolodin, Triumph Caster | 82 | 96.3% | 100.0% | – |
| Marisi, Breaker of the Coil | 81 | 100.0% | 100.0% | – |
| Ozai, the Phoenix King | 87 | 89.7% | 100.0% | – |
| Raph & Mikey, Troublemakers | 85 | 96.5% | 100.0% | – |
| Scion of the Ur-Dragon | 93 | 100.0% | 100.0% | – |
| Seven of Nine | 85 | – | 100.0% | – |
| Skullbriar, the Walking Grave | 82 | 100.0% | 100.0% | – |
| Skullbriar, the Walking Grave | 82 | 100.0% | 100.0% | – |
| Tannuk, Steadfast Second | 68 | 97.1% | 100.0% | – |
| Toph, Greatest Earthbender | 91 | 97.8% | 100.0% | – |
| Toph, Hardheaded Teacher | 88 | 96.6% | 100.0% | – |
| Tuvasa the Sunlit | 93 | 96.8% | 100.0% | – |
| Tyvar the Bellicose | 82 | 98.8% | 100.0% | – |
| Vihaan, Goldwaker | 96 | 96.9% | 100.0% | – |
| Voja, Jaws of the Conclave | 86 | 98.8% | 100.0% | – |
| Yarus, Roar of the Old Gods | 82 | 100.0% | 100.0% | – |
| Yedora, Grave Gardener | 86 | 100.0% | 100.0% | – |

## By hand on purpose

Each of these has a test of the by-hand path: the note is shown, the player can do the step, and the game goes on.

| Card | What stays by hand | Why (rule) | What the phone says | What the player does |
| --- | --- | --- | --- | --- |
| Mindslaver | Controlling another player's next turn | The engine asks each player for their own choices, and a player's hidden cards never go to another phone. Handing a whole turn to somebody else would send every question and that hand elsewhere for one card in one deck. (724.1, 724.5) | “Mindslaver: the engine doesn't know part of this card yet — do it by hand”, with that part in words. The cost ({4}, tap, sacrifice) is already paid. | Name the player. In their next turn they show their hand (By hand, on their own player: reveal hand) and play it on their own phone the way you tell them. |
| Gisela, the Broken Blade | Melding with Bruna, the Fading Light into one permanent | One permanent made of two cards exists nowhere else in the app's decks, and no deck has the other half, so today it can't happen at all. (701.42a, 713) | “Gisela, the Broken Blade: meld Brisela, Voice of Nightmares (701.42) — do it by hand”. Both cards are already exiled. Without Bruna nothing happens and nothing is said. | Make a token named Brisela (9/10) from the token sheet and leave the two cards in exile; if it leaves the battlefield, move both cards where it went. |
| Sorrow's Path | Two blockers of one opponent trade the attackers they block | No other card in the app's decks changes who blocks whom after blocks, and its other ability (2 damage to its controller and their creatures each time it becomes tapped) works by itself. The trade would need its own target rule and its own rewriting of the combat for one land in one deck. (509.1b, 506.4) | “Sorrow's Path: the engine doesn't know part of this card yet — do it by hand”, with that part in words. Its cost (tap) is already paid and the 2 damage is dealt. | Say which two blockers trade attackers. After combat damage, put right what differs with the by-hand sheet: a creature that would have died goes to the graveyard, one that would have lived comes back, life is corrected. |

## Every card that isn't full

| Card | Class | Decks | Reason |
| --- | --- | --- | --- |
| Gisela, the Broken Blade | Has a by-hand step | 1 | triggered: step: Gisela, the Broken Blade: meld Brisela, Voice of Nightmares (701.42) — do it by hand |
| Mindslaver | Has a by-hand step | 1 | activated: you control target player during their next turn; Mindslaver: the engine doesn't know part of this card yet — do it by hand: "you control target player during their next turn" |
| Sorrow's Path | Has a by-hand step | 1 | activated: Two blocking creatures of one opponent trade the attackers they block, if each could block all of the other one's; Sorrow's Path: the engine doesn't know part of this card yet — do it by hand: "Two blocking creatures of one opponent trade the attackers they blo…" |

## Running it again

```bash
npx tsx rules/scripts/engine-census.ts --write
```

New decks: run `npx tsx rules/scripts/app-decks.ts` first (needs read access to the decks). `--only "Card|Card"` prints one card ability by ability; `--again out.json --json out.json` re-runs only the cards that weren't full. The guard is `__tests__/unit/rules/engineCensus*.test.ts`: it runs the census on the committed cards and fails when a full card stops being full, or when a deck card has no result here.
