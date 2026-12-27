# lastknown: repaired

Branch claude/seams-lastknown. Tests: __tests__/unit/rules/seamLastKnown.test.ts (numbered as the faults).

Commits

8be48698 Tests: what an object was when it left, a scene per fault, the matrix of the object of an event, and the readings that may not come back
5bd2cf6b Tokens of a permanent that left stay its own; the trigger of the object that came back keeps its source; what went to a graveyard is matched as it was in play (400.7, 603.10a)
ea96435d A delayed trigger about a card in a graveyard, and a prevention effect about a permanent, lose it once it is another object (400.7, 603.7c)
e34933af What left the battlefield is read as it last was, by every ability that speaks of it (113.7a, 400.7, 608.2h)
8a9af72c Below zero is zero; the monarch read off the table; the reader keeps a copy's new targets, whose graveyard and 'of their choice'
78a1f4f1 One snapshot of a permanent as it left the battlefield, carried by the event of its leaving (608.2h)

## Faults

1. **repaired**: snapshot on the `leaves` event, kept by every waiting ability (rules/state/lastKnown.ts, rules/stack/markLeft.ts, live.ts settleWith); readers `whatLeft`/`sourceWas` in conditions.ts and resolve.ts
2. **repaired**: `its_controller`/`its_owner` from the snapshot
3. **repaired**: `chosenOf`
4. **repaired**: `hostOf`
5. **repaired**: overlay.ts `newObjects`: a delayed trigger drops a card that left the graveyard
6. **repaired**: `enteredThisTurn` reads the entered turn in the snapshot
7. **DISPUTED, engine left as it was**: 603.2h reads "only if its source's controller has not yet taken the indicated action that turn". Reading A (sweep, 400.7): the blinked permanent is a new object with its own ability, so it may be done again. Reading B (zones-06 of the judges' council, a test already in the repo): the limit is on the controller, so a flicker does not reset it. I kept B. The key still goes through `onceKey`
8. **repaired**: `onceKey("playfrom")`
9. **repaired**: `onceKey("res")`
10. **repaired**: `markFound` on the triggers found in the same step
11. **repaired**: the snapshot holds the copied definition, face and exceptions
12. **repaired**: same
13. **repaired**: `eventsOfObject`
14. **repaired**: `differentObjects`
15. **repaired**: that_is reads the snapshot
16. **repaired**: the snapshot holds the type lines of what was attached
17. **repaired**: designations from the snapshot
18. **repaired**: a prevention from a permanent ends when it leaves (overlay.ts `sourcesLeft`)

## Other repairs met on the way

- "Whenever a creature you control is put into a graveyard from the battlefield" matched the card in the graveyard, not the permanent (603.10a): a stolen creature set off its owner's ability. Now matched on `last` (triggers.ts). Test 15-17.
- "Tokens created with this": a maker that came back took the old one's tokens. The token keeps `makerLeft` once its maker leaves; the maker's own leaving ability still finds them.

## Disputed

- Fault 7 (above).
- Matrix, 7 cells `the object of an event/left: … /came back` (power, toughness, mana value, controller, owner, if green, a token copy). The expectation counts one trigger. The permanent with the trigger "whenever a creature leaves" is already in play when the subject is blinked, so the blink is itself a leaving (603.6c, 603.10a) and sets off a first trigger; the bounce sets off a second. The engine gives 40+3+5 = 48, the matrix 45. Not changed. Either blink before the watcher is there, or expect both.

## The class, closed

One snapshot, one marking, one set of readers, one builder of keys (rules/state/lastKnown.ts, rules/stack/markLeft.ts). Guards in the test file: no `may:`/`res:`/`playfrom:` key outside `onceKey`; no reading of `chosen`, `attachedTo` or `monstrous` from the card of an ability's source in resolve.ts and conditions.ts; every matrix cell of "the object of an event" but the 7 above.

## Not done

- The guards match text, not types: a new reading through a differently named variable passes them. References typed as `{iid, seq}` everywhere (point 1 of the sweep's closing idea) were not introduced; the events and overlay still hold card ids, resolved through `overlay.entered`.
- Additional tokens made by a replacement effect of a copied double-faced permanent don't carry the face (replace.ts builds new groups without `faceIndex`). Not played.
- "Its power" about the enchanted creature is not something the engine reads as an amount; no record uses it.

## Recorded games

Played again: all 329 games and scenes. One plays another way: two-5004 (Toph v Goro-Goro and Satoru), turn 12. A token died under Fecundity; its controller was not known and the engine left a note to do it by hand; now that player is asked (fault 2). The rest differ only in the engine's memory (snapshots on events and contexts, names of keys), and end on the same table. In the test: four-6011, four-6018, two-5017, two-5020 fail newly, for that reason alone; scenes, two-5002, two-5031, two-5038 failed before my commits. To be recorded again once after all merges.

## Checks on the tip (base = 94b2c732)

- The test file: 57 pass; on the base 45 of them fail, the other 12 are controls.
- jest rules: 4142 pass, 19 fail. 15 fail on the base too (9 files of seamScenes, clauseWords, playCouncilWords, 4 of the replay library); the 4 new ones are the replays named above.
- jest game, components, table: no failures. tsc: nothing beyond the baseline.
- Seam suite: 07 is 37 of 40 (35 before); all files 268 of 342 (262 before), no scene got worse.
- Whole matrix: 2586 pass, 8 fail: the 7 disputed and static/counters_remain/face down, which fails on the base too.

## Sites

| file:line (as swept) | function | what | verdict now |
|---|---|---|---|
| rules/stack/resolve.ts:1606-1640 | amount | power/toughness/mana value of this/that | fixed: FAULT-1, tests of that number |
| rules/stack/triggers.ts contextOf | contextOf | builds the event context | fixed: FAULT-1, tests of that number |
| rules/stack/resolve.ts:1761 | players | its controller | fixed: FAULT-2, tests of that number |
| rules/engine/conditions.ts:90 | seatsOf | its controller / owner | fixed: `whatLeft` in seatsOf |
| rules/stack/resolve.ts:1773 | players | its owner | fixed: last owner of a token that is gone; test 2 |
| rules/stack/resolve.ts:1730, :1787, :1835 | chosenSeat, players, chosenNow | choices of the source | fixed: FAULT-3, tests of that number |
| rules/engine/conditions.ts:87; rules/engine/objects.ts:130 | seatsOf; playerOf | chosen/enchanted player of the source | fixed in seatsOf (`chosenOf`), test 3; `enchantedPlayerOf` reads the listener while it is on the battlefield: safe |
| rules/stack/resolve.ts:2105, :3617 | objects, create_token | enchanted/equipped host | fixed: FAULT-4, tests of that number |
| rules/stack/resolve.ts:2648; conditions.ts:181, :393, :576 | condition/amount | host in conditions and counts | fixed: `hostOf`; test 4 |
| rules/state/overlay.ts:805 | newObjects | delayed objects outside the battlefield | fixed: FAULT-5, tests of that number |
| rules/stack/resolve.ts:2611 | conditionNow | this entered this turn | fixed: FAULT-6, tests of that number |
| rules/stack/resolve.ts:4167/:4225/:4244; triggers.ts:816 | may once a turn | memory.seen key | disputed (see 7): as it was |
| restrictions.ts:450/:483; live.ts:1183 | playFrom | memory.fired key | fixed: FAULT-8, tests of that number |
| live.ts:4361; conditions.ts:325 | resolveTop; amount | times resolved this turn | fixed: FAULT-9, tests of that number |
| live.ts:862-884 | settleWith | marks srcLki/exiledWith/srcLeft | fixed: FAULT-10, tests of that number |
| rules/stack/resolve.ts:3621-3650 | create_token | copy of this/that | fixed: FAULT-11, FAULT-12, tests of that number |
| rules/stack/resolve.ts:3801 | becomes | becomes a copy of that/equipped | fixed: `copiable`; tests 11-12 |
| conditions.ts:622 | this_turn | events about this/that | fixed: FAULT-13, tests of that number |
| conditions.ts:422 | thisTurn | counts, `different` | fixed: FAULT-14, tests of that number |
| conditions.ts:563 | last_turn | events of the last turn | fixed; test 13-14 |
| conditions.ts:593-615 | that_is | type/colour/name of a left object | fixed: FAULT-15, tests of that number |
| objects.ts:336, :437 | fitsObject | equipped/enchanted/attached with | fixed: FAULT-16, tests of that number |
| conditions.ts:586, :593 (suspected) | evalCondition | suspected | fixed: FAULT-17, tests of that number |
| conditions.ts:539, :541, :588, :590, monstrous, attached | evalCondition | saddled, exerted, renowned, solved, harnessed, monstrous, attached | fixed: read from the snapshot; tests 15-17 (suspected, renowned, saddled, monstrous, solved played; exerted and harnessed go through the same helper, not played by themselves) |
| replace.ts:1394 | preventCovers | prevent: fromIid | fixed: FAULT-18, tests of that number |
| restrictions.ts:417 | attackProblems | attacked that player last/this turn | fixed: `eventsOfObject`; test 13-14 |
| objects.ts:449, :529; run.ts:313 | fitsObject, marks | created with this | fixed: the token notes which object made it once that leaves (`makerLeft`); test "tokens created with this" |
| triggers.ts contextOf (sacrificed/destroyed) | contextOf | lki of a sacrificed object | safe: played with counters; test 1 |
| phasing (overlay.ts, resolve.ts zoneNow) | several | that/this phased out in response | safe: played with a phase-out record; test 1 |
| rules/stack/resolve.ts:818, :821 | objInfo extras | attacked this turn, saddled this | safe |
| rules/stack/resolve.ts:1439-1442 | sourceReplaced | is the source a new object | safe |
| rules/stack/resolve.ts:1473, :1474, :1508, :1632 | amount | counters, power of a left source | safe |
| rules/stack/resolve.ts:1491 | amount | X of a source that entered | safe |
| rules/stack/resolve.ts:2029-2049 | objects | this / those that died | safe |
| rules/stack/resolve.ts:2371-2379, :3306-3330 | damage source | source that left | safe |
| rules/stack/resolve.ts:3599, :3902, :4803, :5537, :5722, :5731 | several | this, as an object | safe |
| rules/stack/resolve.ts:5135 | reflexive | carries lki | safe |
| rules/stack/resolve.ts:5188 | move_counters | counters of that which left | safe |
| conditions.ts:339, :345, :363, :403 | evalAmount | stat/counters of left objects | safe |
| conditions.ts:131, :194, :315, :319, :525, :546, :556; altCosts.ts:79; timing.ts:72, :268; replace.ts:683, :695; run.ts:429, :431 | turn memory | events about players, steps, casts | safe |
| conditions.ts:226, :253 | devotion, linked exile | chosen colour, exiled with | safe |
| triggers.ts:801-841, :834, :844; timing.ts:82-91, :210, :213 | keys | once a turn, exhaust, power-up | safe |
| triggers.ts:199, :222 | listeners | look-back listeners | safe |
| overlay.ts pruneOverlay, forgetObjects | overlay lists | damage, deathtouch, pumps, entered, stamps, controlSince, baseController, copyExceptions, castOf, loyaltyUsed, modesUsed, hidden, exiledWith, effects, combat | safe |
| overlay.ts:633; run.ts:656, :696 | delayed | tracked, sourceLeft | safe |
| overlay.ts:797-813 | newObjects | mayPlay, mayPlaySpent, held, exiledWith | safe |
| combat.ts:551, :996, :1058, :1250 | struckFirst | first strikers | safe |
| stack.ts:92-95, targets_left | stack | returned, targets | safe |
| live.ts:886-891 | settleWith | creature a cost chose | safe |
| live.ts:1623-1629, :4547 | ninjutsu, Aura return | returned card, its delayed trigger | safe |
| run.ts:342, :868, :949, :1105, :1113 | run | entering and leaving checks | safe |
| live.ts:1000, :2885, :3441; altCosts.ts:216; battles.ts:35; ring.ts:32; prepared.ts:31; protection.ts:140, :153; manaBoost.ts:144, :268, :434; restrictions.ts:273, :530 | chosen | present-tense readings of a permanent or card | safe (judged at the grep line only) |
| characteristics.ts:267, :300, :335, :404, :482, :630; statics.ts:95-175, :184, :187, :260, :275; replace.ts:513, :783, :834, :937-1167, :1310; sba/commander.ts:248-366; combat.ts:263-454; keywordActions.ts:234, :510, :553, :603; keywordAbilities.ts:690, :702, :813; turn.ts:181, :237 | statics, SBA, combat rules | read the table as it is now | safe (judged at the grep line only) |
