# Rules council: the engine against the Comprehensive Rules

Started 2026-12-09 by the rules council (the second of two councils; the other plays simulated matches). This file is the council's map and verdicts: every rule section that matters at a Commander table, where the engine implements it, and what happened when the council ran it.

**Method.** Each block of sections had an author who ran the engine itself (real cards from the pod's 31 decks through `rules/scripts/judge-sim/scene.ts`, made-up cards where no deck card exercises the rule) and compared the result with the rule's words and examples. Every claimed difference was then re-derived from the rule text by a second reviewer before it was accepted and fixed; where the two disagreed, both readings are written down under "Rulings". A status is the council's, not the tests': "conforms" means a run showed it (or, where marked, the code was read), and a section nobody reached is "unchecked".

**Granularity.** Rows are rule sections; keyword actions (701) and keyword abilities (702) have one row each. The counts are subrules (for example 704.5q is one subrule).


## Totals

Subrules on the map: **2921**. Checked: **0**. Unchecked: **2921**.

| Verdict | Meaning | Subrules |
|---|---|---|
| C | conforms (0 shown by a run, 0 by reading the code only) | 0 |
| D | differs from the rule (see findings) | 0 |
| NS | not implemented and silent (see findings) | 0 |
| NH | not implemented, but the engine says so to the player | 0 |
| L | left to the players on purpose | 0 |
| NA | not applicable to this table | 0 |
| DEF | definition: nothing an engine could get wrong | 0 |
| U | unchecked | 2921 |

## Findings

Severity: 1 wrong game state · 2 wrong option offered or refused · 3 a question the rule requires is not asked · 4 an honest by-hand note that could be done exactly · 5 wording.

| Id | Rule | Sev | What | Reviewer | State | Fix and test |
|---|---|---|---|---|---|---|



## The map

### B01 — Game concepts I (100–110)

**Not finished: rows below are as far as the council got.** Subrules: 213 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 100 | General | — | unchecked | 0/19 (19 U) |  |
| 101 | The Magic Golden Rules | — | unchecked | 0/10 (10 U) |  |
| 102 | Players | — | unchecked | 0/4 (4 U) |  |
| 103 | Starting the Game | — | unchecked | 0/32 (32 U) |  |
| 104 | Ending the Game | — | unchecked | 0/30 (30 U) |  |
| 105 | Colors | — | unchecked | 0/8 (8 U) |  |
| 106 | Mana | — | unchecked | 0/20 (20 U) |  |
| 107 | Numbers and Symbols | — | unchecked | 0/49 (49 U) |  |
| 108 | Cards | — | unchecked | 0/11 (11 U) |  |
| 109 | Objects | — | unchecked | 0/16 (16 U) |  |
| 110 | Permanents | — | unchecked | 0/14 (14 U) |  |

### B02a — Game concepts II (111–117)

**Not finished: rows below are as far as the council got.** Subrules: 149 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 111 | Tokens | — | unchecked | 0/35 (35 U) |  |
| 112 | Spells | — | unchecked | 0/7 (7 U) |  |
| 113 | Abilities | — | unchecked | 0/41 (41 U) |  |
| 114 | Emblems | — | unchecked | 0/5 (5 U) |  |
| 115 | Targets | — | unchecked | 0/26 (26 U) |  |
| 116 | Special Actions | — | unchecked | 0/15 (15 U) |  |
| 117 | Timing and Priority | — | unchecked | 0/20 (20 U) |  |

### B02b — Game concepts III (118–122)

**Not finished: rows below are as far as the council got.** Subrules: 144 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 118 | Costs | — | unchecked | 0/39 (39 U) |  |
| 119 | Life | — | unchecked | 0/17 (17 U) |  |
| 120 | Damage | — | unchecked | 0/25 (25 U) |  |
| 121 | Drawing a Card | — | unchecked | 0/17 (17 U) |  |
| 122 | Counters | — | unchecked | 0/20 (20 U) |  |
| 123 | Stickers | — | unchecked | 0/26 (26 U) |  |

### B03 — Parts of a card and card types (2xx, 3xx)

**Not finished: rows below are as far as the council got.** Subrules: 284 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 200 | General | — | unchecked | 0/3 (3 U) |  |
| 201 | Name | — | unchecked | 0/22 (22 U) |  |
| 202 | Mana Cost and Color | — | unchecked | 0/19 (19 U) |  |
| 203 | Illustration | — | unchecked | 0/1 (1 U) |  |
| 204 | Color Indicator | — | unchecked | 0/2 (2 U) |  |
| 205 | Type Line | — | unchecked | 0/33 (33 U) |  |
| 206 | Expansion Symbol | — | unchecked | 0/8 (8 U) |  |
| 207 | Text Box | — | unchecked | 0/9 (9 U) |  |
| 208 | Power/Toughness | — | unchecked | 0/10 (10 U) |  |
| 209 | Loyalty | — | unchecked | 0/2 (2 U) |  |
| 210 | Defense | — | unchecked | 0/1 (1 U) |  |
| 211 | Hand Modifier | — | unchecked | 0/1 (1 U) |  |
| 212 | Life Modifier | — | unchecked | 0/1 (1 U) |  |
| 213 | Information Below the Text Box | — | unchecked | 0/8 (8 U) |  |
| 300 | General | — | unchecked | 0/4 (4 U) |  |
| 301 | Artifacts | — | unchecked | 0/15 (15 U) |  |
| 302 | Creatures | — | unchecked | 0/10 (10 U) |  |
| 303 | Enchantments | — | unchecked | 0/20 (20 U) |  |
| 304 | Instants | — | unchecked | 0/5 (5 U) |  |
| 305 | Lands | — | unchecked | 0/11 (11 U) |  |
| 306 | Planeswalkers | — | unchecked | 0/13 (13 U) |  |
| 307 | Sorceries | — | unchecked | 0/6 (6 U) |  |
| 308 | Kindreds | — | unchecked | 0/3 (3 U) |  |
| 309 | Dungeons | — | unchecked | 0/16 (16 U) |  |
| 310 | Battles | — | unchecked | 0/24 (24 U) |  |
| 311 | Planes | — | unchecked | 0/7 (7 U) |  |
| 312 | Phenomena | — | unchecked | 0/7 (7 U) |  |
| 313 | Vanguards | — | unchecked | 0/7 (7 U) |  |
| 314 | Schemes | — | unchecked | 0/7 (7 U) |  |
| 315 | Conspiracies | — | unchecked | 0/9 (9 U) |  |

### B04 — Zones, turn structure outside combat, turn-based actions, ending turns, shortcuts

**Not finished: rows below are as far as the council got.** Subrules: 174 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 400 | General | — | unchecked | 0/29 (29 U) |  |
| 401 | Library | — | unchecked | 0/7 (7 U) |  |
| 402 | Hand | — | unchecked | 0/3 (3 U) |  |
| 403 | Battlefield | — | unchecked | 0/5 (5 U) |  |
| 404 | Graveyard | — | unchecked | 0/3 (3 U) |  |
| 405 | Stack | — | unchecked | 0/14 (14 U) |  |
| 406 | Exile | — | unchecked | 0/10 (10 U) |  |
| 407 | Ante | — | unchecked | 0/4 (4 U) |  |
| 408 | Command | — | unchecked | 0/3 (3 U) |  |
| 500 | General | — | unchecked | 0/15 (15 U) |  |
| 501 | Beginning Phase | — | unchecked | 0/1 (1 U) |  |
| 502 | Untap Step | — | unchecked | 0/5 (5 U) |  |
| 503 | Upkeep Step | — | unchecked | 0/3 (3 U) |  |
| 504 | Draw Step | — | unchecked | 0/2 (2 U) |  |
| 505 | Main Phase | — | unchecked | 0/10 (10 U) |  |
| 511 | End of Combat Step | — | unchecked | 0/3 (3 U) |  |
| 512 | Ending Phase | — | unchecked | 0/1 (1 U) |  |
| 513 | End Step | — | unchecked | 0/3 (3 U) |  |
| 514 | Cleanup Step | — | unchecked | 0/4 (4 U) |  |
| 703 | Turn-Based Actions | — | unchecked | 0/20 (20 U) |  |
| 725 | Ending Turns and Phases | — | unchecked | 0/15 (15 U) |  |
| 733 | Taking Shortcuts | — | unchecked | 0/12 (12 U) |  |
| 734 | Handling Illegal Actions | — | unchecked | 0/2 (2 U) |  |

### B05 — Combat (506–510) and attack multiple players (802)

**Not finished: rows below are as far as the council got.** Subrules: 113 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 506 | Combat Phase | — | unchecked | 0/29 (29 U) |  |
| 507 | Beginning of Combat Step | — | unchecked | 0/2 (2 U) |  |
| 508 | Declare Attackers Step | — | unchecked | 0/39 (39 U) |  |
| 509 | Declare Blockers Step | — | unchecked | 0/23 (23 U) |  |
| 510 | Combat Damage Step | — | unchecked | 0/10 (10 U) |  |
| 802 | Attack Multiple Players Option | — | unchecked | 0/10 (10 U) |  |

### B06 — Casting, activating, mana abilities, loyalty, linked abilities

**Not finished: rows below are as far as the council got.** Subrules: 90 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 601 | Casting Spells | — | unchecked | 0/27 (27 U) |  |
| 602 | Activating Activated Abilities | — | unchecked | 0/19 (19 U) |  |
| 605 | Mana Abilities | — | unchecked | 0/13 (13 U) |  |
| 606 | Loyalty Abilities | — | unchecked | 0/6 (6 U) |  |
| 607 | Linked Abilities | — | unchecked | 0/25 (25 U) |  |

### B07 — Triggered and static abilities, resolving, effects, one-shot effects

**Not finished: rows below are as far as the council got.** Subrules: 104 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 603 | Handling Triggered Abilities | — | unchecked | 0/47 (47 U) |  |
| 604 | Handling Static Abilities | — | unchecked | 0/8 (8 U) |  |
| 608 | Resolving Spells and Abilities | — | unchecked | 0/24 (24 U) |  |
| 609 | Effects | — | unchecked | 0/12 (12 U) |  |
| 610 | One-Shot Effects | — | unchecked | 0/13 (13 U) |  |

### B08 — Continuous effects, text-changing, layers

**Not finished: rows below are as far as the council got.** Subrules: 65 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 611 | Continuous Effects | — | unchecked | 0/13 (13 U) |  |
| 612 | Text-Changing Effects | — | unchecked | 0/11 (11 U) |  |
| 613 | Interaction of Continuous Effects | — | unchecked | 0/41 (41 U) |  |

### B09 — Replacement and prevention effects and their interaction

**Not finished: rows below are as far as the council got.** Subrules: 60 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 614 | Replacement Effects | — | unchecked | 0/36 (36 U) |  |
| 615 | Prevention Effects | — | unchecked | 0/15 (15 U) |  |
| 616 | Interaction of Replacement and/or Prevention Effects | — | unchecked | 0/9 (9 U) |  |

### B10 — Additional rules general, state-based actions, coins, dice

**Not finished: rows below are as far as the council got.** Subrules: 97 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 700 | General | — | unchecked | 0/36 (36 U) |  |
| 704 | State-Based Actions | — | unchecked | 0/40 (40 U) |  |
| 705 | Flipping a Coin | — | unchecked | 0/3 (3 U) |  |
| 706 | Rolling a Die | — | unchecked | 0/18 (18 U) |  |

### B11a — Copying, face-down, split, flip, leveler, double-faced

**Not finished: rows below are as far as the council got.** Subrules: 120 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 707 | Copying Objects | — | unchecked | 0/33 (33 U) |  |
| 708 | Face-Down Spells and Permanents | — | unchecked | 0/14 (14 U) |  |
| 709 | Split Cards | — | unchecked | 0/22 (22 U) |  |
| 710 | Flip Cards | — | unchecked | 0/8 (8 U) |  |
| 711 | Leveler Cards | — | unchecked | 0/9 (9 U) |  |
| 712 | Double-Faced Cards | — | unchecked | 0/34 (34 U) |  |

### B11b — Meld to day/night (713–732)

**Not finished: rows below are as far as the council got.** Subrules: 198 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 713 | Meld Cards | — | unchecked | 0/27 (27 U) |  |
| 714 | Substitute Cards | — | unchecked | 0/8 (8 U) |  |
| 715 | Saga Cards | — | unchecked | 0/13 (13 U) |  |
| 716 | Adventurer Cards | — | unchecked | 0/12 (12 U) |  |
| 717 | Class Cards | — | unchecked | 0/8 (8 U) |  |
| 718 | Attraction Cards | — | unchecked | 0/9 (9 U) |  |
| 719 | Prototype Cards | — | unchecked | 0/10 (10 U) |  |
| 720 | Case Cards | — | unchecked | 0/6 (6 U) |  |
| 721 | Omen Cards | — | unchecked | 0/12 (12 U) |  |
| 722 | Station Cards | — | unchecked | 0/7 (7 U) |  |
| 723 | Preparation Cards | — | unchecked | 0/12 (12 U) |  |
| 724 | Controlling Another Player | — | unchecked | 0/13 (13 U) |  |
| 726 | The Monarch | — | unchecked | 0/5 (5 U) |  |
| 727 | The Initiative | — | unchecked | 0/5 (5 U) |  |
| 728 | Restarting the Game | — | unchecked | 0/9 (9 U) |  |
| 729 | Rad Counters | — | unchecked | 0/2 (2 U) |  |
| 730 | Subgames | — | unchecked | 0/16 (16 U) |  |
| 731 | Merging with Permanents | — | unchecked | 0/18 (18 U) |  |
| 732 | Day and Night | — | unchecked | 0/6 (6 U) |  |

### B12a — Keyword actions 701.2–701.37

**Not finished: rows below are as far as the council got.** Subrules: 133 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 701.2 | Activate | — | unchecked | 0/1 (1 U) |  |
| 701.3 | Attach | — | unchecked | 0/4 (4 U) |  |
| 701.4 | Behold | — | unchecked | 0/2 (2 U) |  |
| 701.5 | Cast | — | unchecked | 0/2 (2 U) |  |
| 701.6 | Counter | — | unchecked | 0/2 (2 U) |  |
| 701.7 | Create | — | unchecked | 0/3 (3 U) |  |
| 701.8 | Destroy | — | unchecked | 0/3 (3 U) |  |
| 701.9 | Discard | — | unchecked | 0/3 (3 U) |  |
| 701.10 | Double | — | unchecked | 0/7 (7 U) |  |
| 701.11 | Triple | — | unchecked | 0/3 (3 U) |  |
| 701.12 | Exchange | — | unchecked | 0/8 (8 U) |  |
| 701.13 | Exile | — | unchecked | 0/1 (1 U) |  |
| 701.14 | Fight | — | unchecked | 0/4 (4 U) |  |
| 701.15 | Goad | — | unchecked | 0/4 (4 U) |  |
| 701.16 | Investigate | — | unchecked | 0/1 (1 U) |  |
| 701.17 | Mill | — | unchecked | 0/4 (4 U) |  |
| 701.18 | Play | — | unchecked | 0/5 (5 U) |  |
| 701.19 | Regenerate | — | unchecked | 0/3 (3 U) |  |
| 701.20 | Reveal | — | unchecked | 0/5 (5 U) |  |
| 701.21 | Sacrifice | — | unchecked | 0/1 (1 U) |  |
| 701.22 | Scry | — | unchecked | 0/4 (4 U) |  |
| 701.23 | Search | — | unchecked | 0/10 (10 U) |  |
| 701.24 | Shuffle | — | unchecked | 0/7 (7 U) |  |
| 701.25 | Surveil | — | unchecked | 0/4 (4 U) |  |
| 701.26 | Tap and Untap | — | unchecked | 0/2 (2 U) |  |
| 701.27 | Transform | — | unchecked | 0/10 (10 U) |  |
| 701.28 | Convert | — | unchecked | 0/8 (8 U) |  |
| 701.29 | Fateseal | — | unchecked | 0/1 (1 U) |  |
| 701.30 | Clash | — | unchecked | 0/4 (4 U) |  |
| 701.31 | Planeswalk | — | unchecked | 0/4 (4 U) |  |
| 701.32 | Set in Motion | — | unchecked | 0/3 (3 U) |  |
| 701.33 | Abandon | — | unchecked | 0/2 (2 U) |  |
| 701.34 | Proliferate | — | unchecked | 0/2 (2 U) |  |
| 701.35 | Detain | — | unchecked | 0/1 (1 U) |  |
| 701.36 | Populate | — | unchecked | 0/2 (2 U) |  |
| 701.37 | Monstrosity | — | unchecked | 0/3 (3 U) |  |

### B12b — Keyword actions 701.38–701.73

**Not finished: rows below are as far as the council got.** Subrules: 100 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 701.38 | Vote | — | unchecked | 0/4 (4 U) |  |
| 701.39 | Bolster | — | unchecked | 0/1 (1 U) |  |
| 701.40 | Manifest | — | unchecked | 0/8 (8 U) |  |
| 701.41 | Support | — | unchecked | 0/1 (1 U) |  |
| 701.42 | Meld | — | unchecked | 0/3 (3 U) |  |
| 701.43 | Exert | — | unchecked | 0/4 (4 U) |  |
| 701.44 | Explore | — | unchecked | 0/4 (4 U) |  |
| 701.45 | Assemble | — | unchecked | 0/1 (1 U) |  |
| 701.46 | Adapt | — | unchecked | 0/1 (1 U) |  |
| 701.47 | Amass | — | unchecked | 0/4 (4 U) |  |
| 701.48 | Learn | — | unchecked | 0/1 (1 U) |  |
| 701.49 | Venture into the Dungeon | — | unchecked | 0/4 (4 U) |  |
| 701.50 | Connive | — | unchecked | 0/6 (6 U) |  |
| 701.51 | Open an Attraction | — | unchecked | 0/3 (3 U) |  |
| 701.52 | Roll to Visit Your Attractions | — | unchecked | 0/1 (1 U) |  |
| 701.53 | Incubate | — | unchecked | 0/2 (2 U) |  |
| 701.54 | The Ring Tempts You | — | unchecked | 0/5 (5 U) |  |
| 701.55 | Face a Villainous Choice | — | unchecked | 0/4 (4 U) |  |
| 701.56 | Time Travel | — | unchecked | 0/1 (1 U) |  |
| 701.57 | Discover | — | unchecked | 0/3 (3 U) |  |
| 701.58 | Cloak | — | unchecked | 0/8 (8 U) |  |
| 701.59 | Collect Evidence | — | unchecked | 0/3 (3 U) |  |
| 701.60 | Suspect | — | unchecked | 0/4 (4 U) |  |
| 701.61 | Forage | — | unchecked | 0/1 (1 U) |  |
| 701.62 | Manifest Dread | — | unchecked | 0/2 (2 U) |  |
| 701.63 | Endure | — | unchecked | 0/2 (2 U) |  |
| 701.64 | Harness | — | unchecked | 0/2 (2 U) |  |
| 701.65 | Airbend | — | unchecked | 0/2 (2 U) |  |
| 701.66 | Earthbend | — | unchecked | 0/2 (2 U) |  |
| 701.67 | Waterbend | — | unchecked | 0/3 (3 U) |  |
| 701.68 | Blight | — | unchecked | 0/4 (4 U) |  |
| 701.69 | Heal | — | unchecked | 0/1 (1 U) |  |
| 701.70 | Recruit | — | unchecked | 0/1 (1 U) |  |
| 701.71 | Empower Jace | — | unchecked | 0/1 (1 U) |  |
| 701.72 | Assimilate | — | unchecked | 0/3 (3 U) |  |

### B13a — Keyword abilities 702.2–702.50

**Not finished: rows below are as far as the council got.** Subrules: 197 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 702.2 | Deathtouch | — | unchecked | 0/6 (6 U) |  |
| 702.3 | Defender | — | unchecked | 0/3 (3 U) |  |
| 702.4 | Double Strike | — | unchecked | 0/5 (5 U) |  |
| 702.5 | Enchant | — | unchecked | 0/4 (4 U) |  |
| 702.6 | Equip | — | unchecked | 0/5 (5 U) |  |
| 702.7 | First Strike | — | unchecked | 0/4 (4 U) |  |
| 702.8 | Flash | — | unchecked | 0/2 (2 U) |  |
| 702.9 | Flying | — | unchecked | 0/3 (3 U) |  |
| 702.10 | Haste | — | unchecked | 0/4 (4 U) |  |
| 702.11 | Hexproof | — | unchecked | 0/8 (8 U) |  |
| 702.12 | Indestructible | — | unchecked | 0/3 (3 U) |  |
| 702.13 | Intimidate | — | unchecked | 0/3 (3 U) |  |
| 702.14 | Landwalk | — | unchecked | 0/5 (5 U) |  |
| 702.15 | Lifelink | — | unchecked | 0/6 (6 U) |  |
| 702.16 | Protection | — | unchecked | 0/14 (14 U) |  |
| 702.17 | Reach | — | unchecked | 0/3 (3 U) |  |
| 702.18 | Shroud | — | unchecked | 0/2 (2 U) |  |
| 702.19 | Trample | — | unchecked | 0/7 (7 U) |  |
| 702.20 | Vigilance | — | unchecked | 0/3 (3 U) |  |
| 702.21 | Ward | — | unchecked | 0/2 (2 U) |  |
| 702.22 | Banding | — | unchecked | 0/12 (12 U) |  |
| 702.23 | Rampage | — | unchecked | 0/3 (3 U) |  |
| 702.24 | Cumulative Upkeep | — | unchecked | 0/2 (2 U) |  |
| 702.25 | Flanking | — | unchecked | 0/2 (2 U) |  |
| 702.26 | Phasing | — | unchecked | 0/14 (14 U) |  |
| 702.27 | Buyback | — | unchecked | 0/1 (1 U) |  |
| 702.28 | Shadow | — | unchecked | 0/3 (3 U) |  |
| 702.29 | Cycling | — | unchecked | 0/6 (6 U) |  |
| 702.30 | Echo | — | unchecked | 0/2 (2 U) |  |
| 702.31 | Horsemanship | — | unchecked | 0/3 (3 U) |  |
| 702.32 | Fading | — | unchecked | 0/1 (1 U) |  |
| 702.33 | Kicker | — | unchecked | 0/8 (8 U) |  |
| 702.34 | Flashback | — | unchecked | 0/1 (1 U) |  |
| 702.35 | Madness | — | unchecked | 0/3 (3 U) |  |
| 702.36 | Fear | — | unchecked | 0/3 (3 U) |  |
| 702.37 | Morph | — | unchecked | 0/7 (7 U) |  |
| 702.38 | Amplify | — | unchecked | 0/2 (2 U) |  |
| 702.39 | Provoke | — | unchecked | 0/2 (2 U) |  |
| 702.40 | Storm | — | unchecked | 0/2 (2 U) |  |
| 702.41 | Affinity | — | unchecked | 0/2 (2 U) |  |
| 702.42 | Entwine | — | unchecked | 0/2 (2 U) |  |
| 702.43 | Modular | — | unchecked | 0/2 (2 U) |  |
| 702.44 | Sunburst | — | unchecked | 0/4 (4 U) |  |
| 702.45 | Bushido | — | unchecked | 0/2 (2 U) |  |
| 702.46 | Soulshift | — | unchecked | 0/2 (2 U) |  |
| 702.47 | Splice | — | unchecked | 0/5 (5 U) |  |
| 702.48 | Offering | — | unchecked | 0/3 (3 U) |  |
| 702.49 | Ninjutsu | — | unchecked | 0/4 (4 U) |  |
| 702.50 | Epic | — | unchecked | 0/2 (2 U) |  |

### B13b — Keyword abilities 702.51–702.100

**Not finished: rows below are as far as the council got.** Subrules: 117 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 702.51 | Convoke | — | unchecked | 0/4 (4 U) |  |
| 702.52 | Dredge | — | unchecked | 0/2 (2 U) |  |
| 702.53 | Transmute | — | unchecked | 0/2 (2 U) |  |
| 702.54 | Bloodthirst | — | unchecked | 0/3 (3 U) |  |
| 702.55 | Haunt | — | unchecked | 0/3 (3 U) |  |
| 702.56 | Replicate | — | unchecked | 0/2 (2 U) |  |
| 702.57 | Forecast | — | unchecked | 0/2 (2 U) |  |
| 702.58 | Graft | — | unchecked | 0/2 (2 U) |  |
| 702.59 | Recover | — | unchecked | 0/1 (1 U) |  |
| 702.60 | Ripple | — | unchecked | 0/2 (2 U) |  |
| 702.61 | Split Second | — | unchecked | 0/3 (3 U) |  |
| 702.62 | Suspend | — | unchecked | 0/4 (4 U) |  |
| 702.63 | Vanishing | — | unchecked | 0/3 (3 U) |  |
| 702.64 | Absorb | — | unchecked | 0/3 (3 U) |  |
| 702.65 | Aura Swap | — | unchecked | 0/2 (2 U) |  |
| 702.66 | Delve | — | unchecked | 0/3 (3 U) |  |
| 702.67 | Fortify | — | unchecked | 0/3 (3 U) |  |
| 702.68 | Frenzy | — | unchecked | 0/2 (2 U) |  |
| 702.69 | Gravestorm | — | unchecked | 0/2 (2 U) |  |
| 702.70 | Poisonous | — | unchecked | 0/2 (2 U) |  |
| 702.71 | Transfigure | — | unchecked | 0/1 (1 U) |  |
| 702.72 | Champion | — | unchecked | 0/3 (3 U) |  |
| 702.73 | Changeling | — | unchecked | 0/1 (1 U) |  |
| 702.74 | Evoke | — | unchecked | 0/1 (1 U) |  |
| 702.75 | Hideaway | — | unchecked | 0/2 (2 U) |  |
| 702.76 | Prowl | — | unchecked | 0/1 (1 U) |  |
| 702.77 | Reinforce | — | unchecked | 0/2 (2 U) |  |
| 702.78 | Conspire | — | unchecked | 0/2 (2 U) |  |
| 702.79 | Persist | — | unchecked | 0/1 (1 U) |  |
| 702.80 | Wither | — | unchecked | 0/4 (4 U) |  |
| 702.81 | Retrace | — | unchecked | 0/1 (1 U) |  |
| 702.82 | Devour | — | unchecked | 0/3 (3 U) |  |
| 702.83 | Exalted | — | unchecked | 0/2 (2 U) |  |
| 702.84 | Unearth | — | unchecked | 0/1 (1 U) |  |
| 702.85 | Cascade | — | unchecked | 0/3 (3 U) |  |
| 702.86 | Annihilator | — | unchecked | 0/2 (2 U) |  |
| 702.87 | Level Up | — | unchecked | 0/3 (3 U) |  |
| 702.88 | Rebound | — | unchecked | 0/3 (3 U) |  |
| 702.89 | Umbra Armor | — | unchecked | 0/2 (2 U) |  |
| 702.90 | Infect | — | unchecked | 0/6 (6 U) |  |
| 702.91 | Battle Cry | — | unchecked | 0/2 (2 U) |  |
| 702.92 | Living Weapon | — | unchecked | 0/1 (1 U) |  |
| 702.93 | Undying | — | unchecked | 0/1 (1 U) |  |
| 702.94 | Miracle | — | unchecked | 0/2 (2 U) |  |
| 702.95 | Soulbond | — | unchecked | 0/5 (5 U) |  |
| 702.96 | Overload | — | unchecked | 0/3 (3 U) |  |
| 702.97 | Scavenge | — | unchecked | 0/1 (1 U) |  |
| 702.98 | Unleash | — | unchecked | 0/1 (1 U) |  |
| 702.99 | Cipher | — | unchecked | 0/3 (3 U) |  |
| 702.100 | Evolve | — | unchecked | 0/4 (4 U) |  |

### B13c — Keyword abilities 702.101–702.150

**Not finished: rows below are as far as the council got.** Subrules: 138 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 702.101 | Extort | — | unchecked | 0/2 (2 U) |  |
| 702.102 | Fuse | — | unchecked | 0/4 (4 U) |  |
| 702.103 | Bestow | — | unchecked | 0/7 (7 U) |  |
| 702.104 | Tribute | — | unchecked | 0/2 (2 U) |  |
| 702.105 | Dethrone | — | unchecked | 0/2 (2 U) |  |
| 702.106 | Hidden Agenda | — | unchecked | 0/6 (6 U) |  |
| 702.107 | Outlast | — | unchecked | 0/1 (1 U) |  |
| 702.108 | Prowess | — | unchecked | 0/2 (2 U) |  |
| 702.109 | Dash | — | unchecked | 0/1 (1 U) |  |
| 702.110 | Exploit | — | unchecked | 0/2 (2 U) |  |
| 702.111 | Menace | — | unchecked | 0/3 (3 U) |  |
| 702.112 | Renown | — | unchecked | 0/3 (3 U) |  |
| 702.113 | Awaken | — | unchecked | 0/2 (2 U) |  |
| 702.114 | Devoid | — | unchecked | 0/1 (1 U) |  |
| 702.115 | Ingest | — | unchecked | 0/2 (2 U) |  |
| 702.116 | Myriad | — | unchecked | 0/2 (2 U) |  |
| 702.117 | Surge | — | unchecked | 0/1 (1 U) |  |
| 702.118 | Skulk | — | unchecked | 0/3 (3 U) |  |
| 702.119 | Emerge | — | unchecked | 0/3 (3 U) |  |
| 702.120 | Escalate | — | unchecked | 0/1 (1 U) |  |
| 702.121 | Melee | — | unchecked | 0/2 (2 U) |  |
| 702.122 | Crew | — | unchecked | 0/5 (5 U) |  |
| 702.123 | Fabricate | — | unchecked | 0/2 (2 U) |  |
| 702.124 | Partner | — | unchecked | 0/13 (13 U) |  |
| 702.125 | Undaunted | — | unchecked | 0/3 (3 U) |  |
| 702.126 | Improvise | — | unchecked | 0/3 (3 U) |  |
| 702.127 | Aftermath | — | unchecked | 0/1 (1 U) |  |
| 702.128 | Embalm | — | unchecked | 0/2 (2 U) |  |
| 702.129 | Eternalize | — | unchecked | 0/1 (1 U) |  |
| 702.130 | Afflict | — | unchecked | 0/2 (2 U) |  |
| 702.131 | Ascend | — | unchecked | 0/4 (4 U) |  |
| 702.132 | Assist | — | unchecked | 0/1 (1 U) |  |
| 702.133 | Jump-Start | — | unchecked | 0/1 (1 U) |  |
| 702.134 | Mentor | — | unchecked | 0/3 (3 U) |  |
| 702.135 | Afterlife | — | unchecked | 0/2 (2 U) |  |
| 702.136 | Riot | — | unchecked | 0/2 (2 U) |  |
| 702.137 | Spectacle | — | unchecked | 0/1 (1 U) |  |
| 702.138 | Escape | — | unchecked | 0/4 (4 U) |  |
| 702.139 | Companion | — | unchecked | 0/4 (4 U) |  |
| 702.140 | Mutate | — | unchecked | 0/6 (6 U) |  |
| 702.141 | Encore | — | unchecked | 0/1 (1 U) |  |
| 702.142 | Boast | — | unchecked | 0/2 (2 U) |  |
| 702.143 | Foretell | — | unchecked | 0/6 (6 U) |  |
| 702.144 | Demonstrate | — | unchecked | 0/1 (1 U) |  |
| 702.145 | Daybound and Nightbound | — | unchecked | 0/7 (7 U) |  |
| 702.146 | Disturb | — | unchecked | 0/2 (2 U) |  |
| 702.147 | Decayed | — | unchecked | 0/1 (1 U) |  |
| 702.148 | Cleave | — | unchecked | 0/2 (2 U) |  |
| 702.149 | Training | — | unchecked | 0/3 (3 U) |  |
| 702.150 | Compleated | — | unchecked | 0/1 (1 U) |  |

### B13d — Keyword abilities 702.151–702.197

**Not finished: rows below are as far as the council got.** Subrules: 122 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 702.151 | Reconfigure | — | unchecked | 0/2 (2 U) |  |
| 702.152 | Blitz | — | unchecked | 0/2 (2 U) |  |
| 702.153 | Casualty | — | unchecked | 0/2 (2 U) |  |
| 702.154 | Enlist | — | unchecked | 0/4 (4 U) |  |
| 702.155 | Read Ahead | — | unchecked | 0/3 (3 U) |  |
| 702.156 | Ravenous | — | unchecked | 0/1 (1 U) |  |
| 702.157 | Squad | — | unchecked | 0/2 (2 U) |  |
| 702.158 | Space Sculptor | — | unchecked | 0/5 (5 U) |  |
| 702.159 | Visit | — | unchecked | 0/2 (2 U) |  |
| 702.160 | Prototype | — | unchecked | 0/1 (1 U) |  |
| 702.161 | Living Metal | — | unchecked | 0/1 (1 U) |  |
| 702.162 | More Than Meets the Eye | — | unchecked | 0/1 (1 U) |  |
| 702.163 | For Mirrodin! | — | unchecked | 0/1 (1 U) |  |
| 702.164 | Toxic | — | unchecked | 0/3 (3 U) |  |
| 702.165 | Backup | — | unchecked | 0/4 (4 U) |  |
| 702.166 | Bargain | — | unchecked | 0/4 (4 U) |  |
| 702.167 | Craft | — | unchecked | 0/3 (3 U) |  |
| 702.168 | Disguise | — | unchecked | 0/6 (6 U) |  |
| 702.169 | Solved | — | unchecked | 0/4 (4 U) |  |
| 702.170 | Plot | — | unchecked | 0/6 (6 U) |  |
| 702.171 | Saddle | — | unchecked | 0/3 (3 U) |  |
| 702.172 | Spree | — | unchecked | 0/2 (2 U) |  |
| 702.173 | Freerunning | — | unchecked | 0/1 (1 U) |  |
| 702.174 | Gift | — | unchecked | 0/12 (12 U) |  |
| 702.175 | Offspring | — | unchecked | 0/2 (2 U) |  |
| 702.176 | Impending | — | unchecked | 0/1 (1 U) |  |
| 702.177 | Exhaust | — | unchecked | 0/2 (2 U) |  |
| 702.178 | Max Speed | — | unchecked | 0/2 (2 U) |  |
| 702.179 | Start Your Engines! | — | unchecked | 0/6 (6 U) |  |
| 702.180 | Harmonize | — | unchecked | 0/2 (2 U) |  |
| 702.181 | Mobilize | — | unchecked | 0/1 (1 U) |  |
| 702.182 | Job Select | — | unchecked | 0/1 (1 U) |  |
| 702.183 | Tiered | — | unchecked | 0/1 (1 U) |  |
| 702.184 | Station | — | unchecked | 0/3 (3 U) |  |
| 702.185 | Warp | — | unchecked | 0/3 (3 U) |  |
| 702.186 | ∞ (Infinity) | — | unchecked | 0/2 (2 U) |  |
| 702.187 | Mayhem | — | unchecked | 0/3 (3 U) |  |
| 702.188 | Web-slinging | — | unchecked | 0/1 (1 U) |  |
| 702.189 | Firebending | — | unchecked | 0/2 (2 U) |  |
| 702.190 | Sneak | — | unchecked | 0/2 (2 U) |  |
| 702.191 | Increment | — | unchecked | 0/2 (2 U) |  |
| 702.192 | Paradigm | — | unchecked | 0/1 (1 U) |  |
| 702.193 | Power-up | — | unchecked | 0/2 (2 U) |  |
| 702.194 | Teamwork | — | unchecked | 0/3 (3 U) |  |
| 702.195 | Storied | — | unchecked | 0/3 (3 U) |  |
| 702.196 | Beam me up | — | unchecked | 0/2 (2 U) |  |

### B14 — Multiplayer (8xx) and Commander (9xx)

**Not finished: rows below are as far as the council got.** Subrules: 303 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 800 | General | — | unchecked | 0/21 (21 U) |  |
| 801 | Limited Range of Influence Option | — | unchecked | 0/28 (28 U) |  |
| 802 | Attack Multiple Players Option | — | unchecked | 0/10 (10 U) |  |
| 803 | Attack Left and Attack Right Options | — | unchecked | 0/3 (3 U) |  |
| 804 | Deploy Creatures Option | — | unchecked | 0/2 (2 U) |  |
| 805 | Shared Team Turns Option | — | unchecked | 0/25 (25 U) |  |
| 806 | Free-for-All Variant | — | unchecked | 0/6 (6 U) |  |
| 807 | Grand Melee Variant | — | unchecked | 0/20 (20 U) |  |
| 808 | Team vs. Team Variant | — | unchecked | 0/7 (7 U) |  |
| 809 | Emperor Variant | — | unchecked | 0/14 (14 U) |  |
| 810 | Two-Headed Giant Variant | — | unchecked | 0/27 (27 U) |  |
| 811 | Alternating Teams Variant | — | unchecked | 0/8 (8 U) |  |
| 900 | General | — | unchecked | 0/2 (2 U) |  |
| 901 | Planechase | — | unchecked | 0/35 (35 U) |  |
| 902 | Vanguard | — | unchecked | 0/9 (9 U) |  |
| 903 | Commander | — | unchecked | 0/50 (50 U) |  |
| 904 | Archenemy | — | unchecked | 0/22 (22 U) |  |
| 905 | Conspiracy Draft | — | unchecked | 0/14 (14 U) |  |
