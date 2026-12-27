# Costs and permissions: repairs

Branch claude/seams-costs. Commits: a66fa5f4 (faults 1-16, printed 10, the unsure sites), 3750bc35 (the two mana faults), and one that only renames entries in printedReads.allow.json. Tests: __tests__/unit/rules/seamCosts.test.ts, in the groups named below. Line numbers in the site list are those of the sweep.

## Faults
All repaired in a66fa5f4 unless said.

| Fault | Where now | Test group |
|---|---|---|
| 1 face down from graveyard/exile | live.ts castFaceDown asks the same permission as a face-up cast | permissions and the ways of casting |
| 2 permission not used up by a face-down cast | live.ts usePermission | every way of casting is a cast |
| 3 given cast triggers | live.ts becameCast, the one place a spell becomes cast | every way of casting is a cast |
| 4 mana riders, next/first spell | live.ts becameCast, manaRiders | every way of casting is a cast |
| 5 once each turn free cast | restrictions.ts freeCast key, altCosts.ts onceKey | permissions and the ways of casting |
| 6 two alternative costs | altCosts.ts onlyAlternative | permissions and the ways of casting |
| 7 what you control | payment.ts controlledBy | what you control |
| 8 offering that can't be sacrificed | costs.ts offeringChoices | what you control |
| 9, 10, printed 10: one object pays twice | payment.ts PayLedger, payable.ts eachItsOwn | one object pays one part |
| 11 life paid twice | PayLedger lifeDue | the same life is not paid twice |
| 12 zone tests of alternative costs | altCosts.ts everyAltCost | permissions and the ways of casting |
| 13 land played by an effect | live.ts, cantPlayLand | permissions and the ways of casting |
| 14 flashback spell bounced | altCosts.ts exiledAnywhere, resolve.ts | where a spell goes |
| 15 commander spell bounced | replace.ts destination | where a spell goes |
| 16 conspire/storm/replicate lost | live.ts releaseHeldTriggers (one condition) | every way of casting is a cast |
| added A: which mana stays (3750bc35) | manaLeft.ts leftovers, live.ts payFloating | which mana is spent |
| added B: colour of a triggered mana ability (3750bc35) | manaBoost.ts extraMana, live.ts chooseAdded | which mana is spent |

Added A: asked only when the pools left differ. Sources tapped for the payment that can pay it pay it, and what was floating stays, unasked.
Added B: asked as it resolves. While paying, asked only when some mana is left over. The computer picks the colour most of its hand is.

## Disputed
- Fault 14, the "exile it instead" half: words that replace only going to a graveyard do not replace going to a hand. Reading taken: only flashback, aftermath and jump-start ("anywhere else", 702.34a, 702.127a, 702.133a) are exiled on a bounce. The sweep's reading exiled the others too.

## Open
- "Can't become untapped" by an effect; "one spell each turn"; "can't pay life or sacrifice to cast": not represented, no deck card.
- An activated ability making one mana of any colour, activated without naming a colour, still floats as "any" (also from a resolving spell). The message named triggered abilities only.
- Mana that may be spent only on some things is still spent before the plain pool, unasked.
- With more than 1500 ways to pay from a large mixed pool the usual order is used, unasked.

## Checks
- Seam scenes: file 06 16 of 40, the other files 228 of 302, both as on the base (the words of the failing scenes are the same too).
- Replay library: 324 of 329, the base has 325. Differing on the base already, in rules.notes only: four-6023, two-5002, two-5031, two-5038. New: two-5026, lines 78 and 121: Mirari's Wake makes more than the spell costs, in two colours, and the caster is now asked which mana stays. Not recorded again.
- clauseWords and playCouncilWords (one test each) fail on the base in the same way.

## Sites
Files are under rules/engine unless resolve.ts (rules/stack). 167 sites: {'safe': 124, 'FAULT': 33, 'unsure': 10}. 16 faults, all shown by a script (details in costs.faults.json). "Played" means a script showed it; "read" means the code only. "safe" rows without "played" are by reading.

"All" is defined by these greps (scenarios.ts, sandbox.ts and rules/ai left out):
- casts: `this.cast(`, `castFaceDown(`, `castPrepared(`, `out.casts ??= []).push`
- payments: `payCosts(`, `payMana(`, `settleCosts(`, `tapSources(`, `canPayParts`
- "can't": `cants(`, `playerCant`, `permanentCant`, `countersBarred`, `cantPayLife`, `cantSacrifice`, `cantPlayLand`, `castVerdict`, `activateVerdict`, `uncounterable`, `drawCap`, `searchRule`
- whose permanents: `players[...].zones.battlefield`
- where a spell's card goes: `exiledAfter`, `exiledOffStack`, `type: 'counter'` in stackEvents
- alternative costs: `out.push({ alt:`

| file:line | function | what it does | verdict | why | sites |
|---|---|---|---|---|---|
| live.ts:2485 | cast | normal cast entry, 5 callers | safe | permission, verdict, total cost, payment, triggers all in it | 1 |
| live.ts:2498 | cast (back face recursion) | cast as the other face | safe | same function; verdict judged as that face | 1 |
| live.ts:2542 | cast -> castFaceDown | permission from graveyard/exile | fixed (was fault 1), guarded by permission asked before a face-down cast | returns before the permission step | 1 |
| live.ts:2662 | cast | permission from graveyard/exile, face up | safe | asks or refuses (played) | 1 |
| live.ts:3280 | castFaceDown | using up a limited permission | fixed (was fault 2), guarded by usePermission | may_play_used not sent | 1 |
| live.ts:3280 | castFaceDown | verdict, tax, library once-each-turn | safe | played: {3}+tax and tax counted; prohibitions judge MV 0 and no name; library permission used up | 3 |
| live.ts:3299, 3336 | castFaceDown, castPrepared | who hears the cast | fixed (was fault 3), guarded by becameCast | listenersOf without grantedListeners | 2 |
| live.ts:3280, 3311 | castFaceDown, castPrepared | mana spent, given keywords, next spell | fixed (was fault 4), guarded by becameCast, manaRiders | steps of cast() missing | 2 |
| live.ts:3311 | castPrepared | timing, "can't cast", copy leaves the stack | safe | played: refused under a lock; bounced or exiled, only the copy goes | 3 |
| live.ts:3181, 1102, 1803 | cast, fire, targetsMatter | listeners | safe | grantedListeners used | 3 |
| restrictions.ts ~565 | freeCast | once-each-turn free cast | fixed (was fault 5), guarded by onceKey, markUsed | use not recorded | 1 |
| live.ts:1136-1215 | permissionFor, grantFor | play_from permissions, once each turn | safe | use marked, spent grants refused | 2 |
| live.ts:2524-2526 | cast | plotted and warped cards on a later turn | safe | turn, phase and stack tested | 2 |
| live.ts:2555, 2644 | cast | no mana cost (118.6) | safe | refused, both during and outside a resolution | 2 |
| live.ts:2561 | cast | free plus another alternative cost | safe | refused | 1 |
| live.ts:2573 | cast | life instead of mana plus another way | safe | refused | 1 |
| altCosts.ts altCosts/castOnlyFree | altCosts | grant with its own cost plus another way | fixed (was fault 6), guarded by onlyAlternative | only free and life grants are exclusive | 1 |
| live.ts:2593-2656 | cast | halves: MV limit, fuse, aftermath, adventure, Room | safe | read: each half has its own timing and zone | 5 |
| altCosts.ts everyAltCost | everyAltCost | blitz, granted blitz, bestow, evoke (yard), prototype (yard) | fixed (was fault 12), guarded by zone tests removed | zone tests the keywords do not have | 5 |
| altCosts.ts everyAltCost | everyAltCost | spectacle, surge, emerge | fixed: zone test removed (played: spectacle, surge, emerge) | same zone test, not played, no deck card | 3 |
| altCosts.ts everyAltCost | everyAltCost | overload, dash, impending, cleave, evoke and prototype from exile | safe | no zone test, or offered from exile (dash, impending, prototype played) | 6 |
| altCosts.ts everyAltCost | everyAltCost | flashback, escape, retrace, disturb, jump-start, foretell, warp, sneak | safe | zone is in the keyword's own text | 8 |
| altCosts.ts :69; live.ts:2791 | emergeChoices, conspire | whose permanents | fixed (was fault 7), guarded by controlledBy | owner's battlefield list | 2 |
| costs.ts:133, 358, 410; altCosts.ts:305; restrictions.ts:151, 279, 309; manaSources.ts:81, 189, 248 | 8 readers | whose permanents | safe | all battlefields, then controller (305 only asks "is it on the battlefield") | 10 |
| combat.ts:708 | blockersLeftOut | greyed-out blockers | fixed: controlledBy (played) | owner's list, words only; not this class, not played | 1 |
| costs.ts:404 | offeringChoices | offering candidates | fixed (was fault 8), guarded by offeringChoices tests cantSacrifice | no can't-be-sacrificed test | 1 |
| live.ts:2728; altCosts.ts:69 | bargain, emerge | can't be sacrificed | safe | cantSacrifice tested | 2 |
| live.ts:2728, 2791, 2843, 2902 | cast | bargain, conspire, offering, emerge against the mana sources | fixed (was fault 9), guarded by PayLedger | sources not excluded (emerge by reading, others played) | 4 |
| live.ts:3702 | payCosts tap_other in a cast | against the mana sources | fixed (was fault 9), guarded by PayLedger | runs before the sources are tapped | 1 |
| live.ts:3060 | cast | convoke, improvise, delve against the mana sources | safe | sources already tapped; played for convoke | 3 |
| live.ts:3478 | costFitting | sacrifice/discard/exile candidates | safe | sources spent for mana left out | 1 |
| live.ts:3567 | payCosts pick | two parts, one object | fixed (was fault 10), guarded by PayLedger, eachItsOwn | earlier parts not excluded; also between kicker and additional cost | 2 |
| payable.ts | canPayParts | resolution costs and one_of | safe | matches parts to different objects | 1 |
| live.ts:2649, 3592, 3515, 2198 | cast, payCosts, wayPayable, payMana | life parts of one cast | fixed (was fault 11), guarded by PayLedger lifeDue | each judged against the whole life total | 4 |
| live.ts:4251; resolve.ts:2692 | payWhileResolving, canPayRest | life while resolving | safe | cantPayLife | 2 |
| live.ts:3585-3745 | payCosts | tap, untap, mana, sacrifice this/any number, discard, exile, counters on and off, loyalty, mill, reveal, behold | safe | refused when it can't be paid (118.3); rolled back on throw | 12 |
| live.ts:1605 | ninjutsu | cost of the ability | fixed: activationTotal (played with a made card) | printed cost only; no cost change in the pool the engine reads would reach it | 1 |
| live.ts:1605, 3876 | ninjutsu, suspend/foretell/plot | "can't activate", special action | safe | ninjutsu refused under the rule (played); special actions are not abilities | 2 |
| live.ts:3876 | suspend | suspend with X | fixed: X announced, 0 refused (played) | the made reading has no such ability; no deck card | 1 |
| live.ts:4137 | answer (strive) | extra cost per target | fixed: payStrive taps the sources left (played) | a short payment is noted; order after the costs not played | 1 |
| live.ts:1761 | targetsFirst | targets before costs that leave | safe | played with a Treasure and a sacrifice | 1 |
| live.ts:cancel (734.1) | cast taken back | mana, Treasure, sacrifice, conspire | safe | played: everything restored | 4 |
| live.ts:4042 | playLand | from hand, graveyard, exile | safe | play_lands gate, played for two zones | 1 |
| live.ts:4712 | resolveTop casts loop | a land played by an effect | fixed (was fault 13), guarded by cantPlayLand | no can't-play-lands test | 1 |
| live.ts:4719, 4678; resolve.ts:4658, 4743 | casts loop, hideaway, impulse | land or spell | safe | cantPlayLand used | 4 |
| resolve.ts:4414-4771 | cast_now, cast_free, impulse, discover/cascade | 10 pushes of a cast during a resolution | safe | all go through live.ts cast(duringResolution); castVerdict stops them | 10 |
| resolve.ts:3473 | exile/bounce of a spell | flashback and exile-instead spells | fixed (was fault 14), guarded by exiledAnywhere / offStackRule | destination not checked | 1 |
| resolve.ts:3473 with replace.ts ~817 | exile/bounce of a spell | commander spell to hand | fixed (was fault 15), guarded by destination with offStack | no 903.9b question | 1 |
| live.ts:4479-4484, 4655 | resolveTop, counter | where the card goes: resolved, countered, fizzled | safe | exiledOffStack, adventure, omen, rebound, copies, owner's zone | 6 |
| live.ts:1233 | pushTriggers | storm, replicate, conspire triggers while held | fixed (was fault 16), guarded by releaseHeldTriggers | alsoTriggered not kept | 3 |
| live.ts:1120 | targeted -> ward | ward after a tap or life payment | safe | played twice: the ward trigger is there | 1 |
| run.ts:793, 797, 806 | life events | can't gain, can't lose, life total set | safe | one gate at the event; played: gain, set, lifelink, loss | 3 |
| replace.ts:619 | sacrifice events | can't be sacrificed | safe | one gate at the event; edict played | 1 |
| replace.ts:474, 591 | counter events | can't have counters put | safe | one gate; effect and enters-with played | 2 |
| replace.ts:680 | draw events | can't draw more than one | safe | one gate; draw three played | 1 |
| run.ts:287; replace.ts:1337; characteristics.ts:725; run.ts:1128, 814 | regenerate, prevent, have keyword, lose or win, commander damage | 5 rules | safe | gate at the event or value (read) | 5 |
| combat.ts:80, 150, 192, 484, 502, 624, 745 | combat | attack, block, be blocked, assign damage | safe | read: declaration and requirement counts use them | 7 |
| resolve.ts:3705; resolve.ts:3920, 5397 | counter_spell, search | can't be countered, can't search | safe | played both | 3 |
| stack candidates | candidatesFor | can't be targeted | safe | played | 1 |
| restrictions.ts castVerdict/activateVerdict | cast, activate | can't cast, can't activate | safe | played: hand, prepared, face down, equip, channel, mana ability | 2 |
| restrictions.ts:280 | untap rule | can't become untapped, by an effect | open: read only as the untap step; no deck card | the rule reads as the untap step only; one non-deck card says more | 1 |
| restrictions.ts | one spell each turn; can't pay life or sacrifice to cast | not represented | open: such text stays unread; no deck card | such text stays unread; no deck card | 2 |

No disputes. fixed (was fault 5), guarded by onceKey, markUsed is against a comment in the code that leaves the limit to the players; the rule itself is not in doubt.

## How to close the class

1. **One payment ledger.** `class Payment { used: Set<string>; lifeDue: number; take(iids); life(n) }` made in cast(), castPrepared(), activate() and ninjutsu(). The named mana sources go in first (tapped or sacrificed). costFitting, payCosts `pick`, bargain, conspire, offeringChoices, emergeChoices, tap_other and convoke read candidates through `ledger.free(iids, how)`; cantPayLife is asked with `lifeDue + n`. Before asking anything, `canPayParts` over all parts together. Closes 9, 10, 11 and, with cantSacrifice inside `free`, 8.
2. **One cast pipeline.** `castAs(seat, iid, form)` with form = face | half | face down | prepared, in fixed steps: verdict, permission, alternative cost, targets, ledger, noteManaSpent, push, spell keywords, fireCast, use up permissions. castFaceDown and castPrepared become forms, not functions of their own. Closes 1, 2, 3, 4.
3. **One accessor per question.** `controlledBy(view, seat)`; `onlyAlternative(view, seat, iid)`; `offStack(item, wanted)` for where a spell's card goes; `cantPlayLand` as the only land-play test; held triggers in one saved list. Closes 6, 7, 13, 14, 15, 16. For 5 and 12: once-each-turn keys for free_cast, and no zone tests outside castableThere.
4. **Lint-like test** (reads the source as text): no `players[seat].zones.battlefield` outside controlledBy; no `listenersOf(` in live.ts without grantedListeners around it; no push of a spell on the stack outside castAs; every `cant` action in types.ts named by a gate list in restrictions.ts.
5. **General check after every step** (stageWatch.step in rules/scripts/audit/stage.ts): in the events of one cast or activation no iid is sacrificed, exiled, discarded or tapped twice; a life payment never leaves life below 0; a card whose stack item had exiledAfter is in exile once it has left the stack; every card cast from graveyard or exile had a permission recorded in its cast info.
