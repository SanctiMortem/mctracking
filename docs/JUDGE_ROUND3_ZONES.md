# Judge round 3: zones, counters, Auras — real cards from the pod's decks

Third pass of the night (2026-12-08). Passes 1 and 2 built these areas and tested them with made-up
cards; this pass scripts scenes with the REAL cards of the 19 app decks through the phone's driver
(`rules/scripts/judge-sim/scene.ts`), compares each result with the Comprehensive Rules, and fixes
what is wrong. Card names only here (no card text). Every fix has a phone-path test with made-up
cards in `__tests__/unit/rules/liveRound3Zones.test.ts`.

Legend: **OK** the scene matched the rules · **FIXED** was wrong, fixed here (test named) ·
**BY HAND** the engine says so in a note and leaves it to the players · **OPEN** still wrong or unverified.

## 1. Cascade (702.85) and discover

Scenes: 38. Deck cards with cascade or that give / care about cascade: 19 (all covered).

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
