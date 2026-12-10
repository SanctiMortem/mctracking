# Rules council: the engine against the Comprehensive Rules

Started 2026-12-09 by the rules council (the second of two councils; the other plays simulated matches). This file is the council's map and verdicts: every rule section that matters at a Commander table, where the engine implements it, and what happened when the council ran it.

**Method.** Each block of sections had an author who ran the engine itself (real cards from the pod's 31 decks through `rules/scripts/judge-sim/scene.ts`, made-up cards where no deck card exercises the rule) and compared the result with the rule's words and examples. Every claimed difference was then re-derived from the rule text by a second reviewer before it was accepted and fixed; where the two disagreed, both readings are written down under "Rulings". A status is the council's, not the tests': "conforms" means a run showed it (or, where marked, the code was read), and a section nobody reached is "unchecked".

**Granularity.** Rows are rule sections; keyword actions (701) and keyword abilities (702) have one row each. The counts are subrules (for example 704.5q is one subrule).


## Totals

Subrules on the map: **2911**. Checked: **1187**. Unchecked: **1724**.

| Verdict | Meaning | Subrules |
|---|---|---|
| C | conforms (413 shown by a run, 63 by reading the code only) | 476 |
| D | differs from the rule (see findings) | 117 |
| NS | not implemented and silent (see findings) | 23 |
| NH | not implemented, but the engine says so to the player | 71 |
| L | left to the players on purpose | 10 |
| NA | not applicable to this table | 377 |
| DEF | definition: nothing an engine could get wrong | 113 |
| U | unchecked | 1724 |

## Findings

Severity: 1 wrong game state · 2 wrong option offered or refused · 3 a question the rule requires is not asked · 4 an honest by-hand note that could be done exactly · 5 wording.

| Id | Rule | Sev | What | Reviewer | State | Fix and test |
|---|---|---|---|---|---|---|
| B02a-01 | 111.13 | 1 | A copy of a permanent spell that becomes a token is doubled by token doublers and fires "whenever you create a token" | not reviewed yet | open |  |
| B02a-02 | 111.4 / 111.9 | 1 | A token created with a name (Smaug, Boo) loses its creature type: the name is put where the subtype belongs | not reviewed yet | open |  |
| B02a-03 | 111.6 | 1 | A token going to the graveyard fires "whenever a creature card is put into a graveyard" | not reviewed yet | open |  |
| B02a-04 | 113.7a | 1 | An activated ability whose source left the battlefield uses the printed power, not the power it last had | not reviewed yet | open |  |
| B02a-05 | 113.6k | 1 | "When this card is put into a graveyard from anywhere" fires only from the battlefield | not reviewed yet | open |  |
| B02a-06 | 115.7 (603.2, 702.21a) | 1 | A spell moved onto a permanent by a retarget does not make it "become the target": no Goldspan Dragon Treasure, no ward | not reviewed yet | open |  |
| B02a-07 | 115.7d | 1 | Choosing new targets for a spell with two targets: naming one new creature removes the other target | not reviewed yet | open |  |
| B04-01 | 500.7 | 1 | After an extra turn taken by someone other than the player whose turn it was, the turn order carries on from the wrong seat: a player gets a second turn or loses one | not reviewed yet | open |  |
| B04-02 | 500.7 (with 800.4) | 1 | A departed player's queued extra turn makes another player's queued extra turn happen twice | not reviewed yet | open |  |
| B04-03 | 400.7a | 1 | Arena of Glory: the haste given to the creature spell never reaches the creature | not reviewed yet | open |  |
| B04-04 | 505.1b (500.8) | 1 | "At the beginning of your second main phase" fires again in a main phase added by an extra combat | not reviewed yet | open |  |
| B05-01 | 506.4 | 1 | A creature that changes controller during combat stays in combat | agree | fixed | rules/engine/run.ts settle() batch: right after the controllers are synced (control_changed), every attacker or blocker whose controller changed, or that is no longer a creature or became a battle (the rest of 506.4's list), gets a leave_combat. Tests (__tests__/unit/rules/councilB05.test.ts): '506.4: removed from combat' — attacker whose controller changes; blocker whose controller changes (attacker stays blocked, no damage either way); attacker that stops being a creature. commit 2ca13cd (branch worktree-agent-a00295c1b15f5c279). |
| B05-02 | 506.4c | 1 | A planeswalker being attacked that changes controller stays attacked and takes the damage | agree | fixed | rules/engine/combat.ts: attackedPlaneswalker() — the planeswalker is still attacked only while it is on the battlefield, still a planeswalker (or battle), and controlled by the player recorded as defender at declaration; damagePlan uses it for the target; defendingSeat() is the recorded defender. rules/engine/live.ts askBlockers: same seat. No new state in CombatState. Tests (__tests__/unit/rules/councilB05.test.ts): '506.4c: a planeswalker that changes controller …' and '506.4c: the creature that attacked that planeswalker can still be blocked and fought'. commit 2ca13cd. |
| B05-03 | 510.1d | 1 | An attacker removed from combat by an effect is still dealt damage by the creature that was blocking it | agree | fixed | rules/state/overlay.ts applyOverlay 'leave_combat': removed attackers are also dropped from each remaining blocker's list (one line, as forgetObjects does). rules/engine/combat.ts damagePlan: a blocker only assigns to attackers still in combat.attackers, and an attacker only to blockers still in combat.blockers (belt and braces for lists written before this). Test (__tests__/unit/rules/councilB05.test.ts): '510.1d: an attacker removed from combat by an effect is not dealt damage by the creature that was blocking it'. commit 2ca13cd. |
| B05-06 | 508.3e | 1 | "Whenever you attack a player" and "whenever a player is attacked" fire when only that player's planeswalker is attacked | agree | fixed | rules/stack/triggers.ts withDerived: player_attacked events come from the attack event's `players` (falls back to `defenders` for old events). Tests (__tests__/unit/rules/councilB05.test.ts): '508.3: attacking a player is not attacking that player\'s planeswalker' — silent when only the planeswalker is attacked; still triggers when the player is. commit e1793c4. |
| B05-09 | 506.3b | 1 | A creature made "attacking" by a player who is not the attacking player joins combat and can hit the active player | agree | fixed | rules/stack/resolve.ts: tokensEnterAttacking returns when the token's controller is not combat.attackingSeat (the token is simply created); toBattlefield only adds to combat the cards entering under the attacking player's control (owner, or the 'under … control' seat). Test (__tests__/unit/rules/councilB05.test.ts): '506.3b: a token made "attacking" by a player who is not the attacking player just enters: it attacks nobody'. commit e1793c4. |
| B05-10 | 509.3a | 1 | "Whenever a creature blocks" fires once for each attacker it blocks | agree | fixed | rules/engine/combat.ts declareBlockers: the events after a blocker's first carry first:false. rules/stack/triggers.ts 'blocks': listens to the first only, unless the trigger says perAttacker. rules/behaviour/types.ts + validate.ts: perAttacker on the 'blocks' event; rules/behaviour/read.ts reads 'Whenever … blocks a creature' with it; records Wall of Tears (top-021.json) and Wall of Frost (night-004.json) set it; records.json rebuilt. Tests (__tests__/unit/rules/councilB05.test.ts): '509.3a-b: …' two tests (once for three attackers; three times for the 'blocks a creature' wording read from text). Not touched: 'becomes blocked by a creature' (509.3d, once per blocker) is still one event per attacker; no finding and no deck card named. commit e1793c4. |
| B06-05 | 601.2f | 1 | A spell cast by an effect "without paying its mana cost" skips its mandatory additional costs, and gets kicker free | agree | fixed | rules/engine/live.ts Live.cast: a spell's additional costs are paid when an effect casts it as it resolves too; one that can't be paid: the spell isn't cast, with a note, and goes where the effect says (resolveTop: cascade's card to the bottom with the rest in a random order, discover's to the hand; otherwise it stays). A chosen kicker / escalate / spree cost, commander tax and cost increases are charged for a free cast through spellCost with a {0} base (from the pay sources or the floating mana; the note says what is still owed). X written only in an additional cost is asked for a free cast. The offering stays out of free casts. Test: __tests__/unit/rules/councilB06.test.ts, "an additional cost (sacrifice a creature) is still paid by a spell an effect casts free / an additional cost that cannot be paid… / life as an additional cost is paid by the free spell / a kicker chosen for a free spell is still charged, and said". Commit 04755a5. |
| B07-01 | 603.12 / 608.2h | 1 | A "when you do" ability reading "that creature's power" uses the source's power, not the sacrificed creature's | agree | fixed | rules/stack/resolve.ts case 'reflexive': when the parent ability has no object of its own, or is about its own source (where the source would be 'this'), the new ability's context gets the object the action before it was done to (what was last moved: sacrificed, discarded, exiled) and, if it left the battlefield, its last known power, toughness, mana value and counters (`context.lki`, read by the existing 'that creature's power' path). 'It' right after the reflexive ability's own targeted effect stays that target (an existing rule: two older tests pin it and pass). Tests: 'B07-01 …' (4 tests, power with counters included, declining makes no ability). Commit 8fe09f8, adjusted in 3763646. The planeswalker in the author's second scenario has a record now and deals the right amount too. |
| B07-02 | 608.2b / 608.3b (with 400.7) | 1 | A target that left the battlefield and came back before resolution is still treated as the same target | agree | fixed | rules/stack/stack.ts: Target `{ iid, gone?: true }` and a new stack event `targets_left { iids }` that marks every target with one of those ids, on stack items and waiting triggers, as gone. rules/engine/live.ts settleWith: after every settle, the ids of 'leaves' (left the battlefield) and 'left_graveyard' events are sent as `targets_left`. rules/stack/resolve.ts targetLegal: a gone target is illegal. General rule implemented: a target stays legal only if its object has not changed zones since it was targeted; a target chosen later (redirect, new targets for a copy) is a fresh, unmarked one. Tests: __tests__/unit/rules/councilB07.test.ts 'B07-02 …' (3 tests: spell fizzles and the new object can be targeted afresh; Aura spell to the graveyard; a graveyard target that left and came back). Commit a0fd396. Not covered: a card targeted in exile or a hand that leaves and returns (no event for those; no deck card). |
| B07-03 | 608.2d | 1 | "You may [discard / sacrifice]. If you do, …" pays off when the action was impossible | agree | fixed | rules/stack/resolve.ts case 'may': (1) when the first inner effect is a discard or a sacrifice of a chosen permanent and the player has nothing to discard / nothing that fits to sacrifice, the question is not asked, `did` is false and `ifNot` runs; (2) after a yes, `ifDo` runs only when the inner action was done (the sacrifice / destroy / move effects already report it; a discard of zero cards now counts as not done); otherwise `ifNot` runs. A search that finds nothing still counts as done for 'if you do' (unchanged). Tests: 'B07-03 …' (4 tests). Commit 8fe09f8 (search wording kept as before in 1714631). Seen on the way, NOT fixed (reader, outside this finding): made-up text 'You may sacrifice a creature. If you don't, you lose 4 life.' is read as a forced sacrifice plus an unparsed sentence (the 'you may' is lost when the follow-up sentence is not read); the test uses a record for that card. |
| B07-05 | 122.6 (met under 603.6d) | 1 | Counters a permanent enters with do not trigger "whenever counters are put on" | agree | fixed | rules/engine/run.ts settle → batch: every counter_placed event of the entry batch now reaches trigger detection (the 'enters' event is still described with its counters, 614.1c; entering tapped still makes no 'becomes tapped' event). Tests: 'B07-05 …' (2 tests: another permanent's trigger, a 'you put' trigger of the controller only, and the creature's own 'counters are put on this'). Commit 8fe09f8. Follows from it: planeswalkers entering with loyalty counters and Sagas with their first lore counter also count, as 122.6 says. |
| B07-07 | 603.6e | 1 | An Aura's "when enchanted creature dies, return this card to its owner's hand" does nothing | agree | fixed | rules/behaviour/read.ts (triggered ability): on a trigger whose event is 'enchanted … dies' or 'enchanted … leaves the battlefield', an effect read as bounce-this-to-hand becomes `return_from_graveyard this → hand`. (The Aura is always in the graveyard by then; a creature's own 'whenever another creature dies, return this to hand' is untouched.) Tests: 'B07-07 …' (2 tests: returns when the creature dies; no trigger when it is exiled). Commit 3763646. No deck card; a council record written with `bounce this` for such an Aura would still do nothing. |
| B08-01 | 613.8a | 1 | No dependency in layer 4: Life and Limb / Ambush Commander older than Yavimaya or Ashaya leave lands as non-creature 1/1 green lands | partly | fixed | rules/engine/characteristics.ts compute(), layer 4: steps are now picked one at a time; a static waits for a pending step that would change the objects it covers (tested by applying that step to the objects it touches and undoing it) or remove it; when every pending step waits, the oldest goes (613.8b loop); re-checked after each step (613.8c). Only done when two or more layer-4 steps are pending and one is a static. Test: __tests__/unit/rules/councilB08.test.ts 'B08-01: dependency inside layer 4' (both orders, and the loop case). Commit 11737e2. |
| B08-02 | 613.8a | 1 | A layer-4 ability that another layer-4 effect removes still applies (Song of the Dryads on Yavimaya / Ashaya; Blood Moon with Urborg) | agree | fixed | characteristics.ts compute(), layer 4: a step that sets a basic land subtype (static animate setSubtypes, or a resolved 'becomes' with setSubtypes/setTypes) marks what it covers as having lost its own abilities there; a pending static of such a permanent counts as dependent (goes after) and is then dropped for every layer. Abilities other effects gave it stay (305.7 says so). Tests: 'B08-02: an ability removed in layer 4 never applies' (4 tests). Commit 11737e2. |
| B08-03 | 613.6 | 1 | A static "animate" effect re-tests its filter in every layer instead of keeping the set it began with | agree | fixed | characteristics.ts compute(): apply() remembers per animate static the objects it covered the first time (layer 4) and reuses them in layers 5, 6 and 7b (and for 'loses all abilities'). Test: 'B08-03 …'. Commit 11737e2. Left: statics.ts withGrantedAbilities still judges the quoted abilities of an animate static on the final characteristics (fine for Auras/Equipment, could miss for a mass 'each noncreature … with "…"'; no deck card). |
| B08-04 | 613.1f | 1 | The Wondrous Wasp: "loses all abilities" removes only keywords; static, triggered and activated abilities stay | agree | fixed | characteristics.ts compute(), layer 6: an overlay 'grant' with removeAll now marks the permanent as having lost all abilities at that timestamp (statics stop, withGrantedAbilities blanks triggered/activated/mana abilities, later grants stay). Test: 'B08-04 …'. Commit 11737e2. |
| B08-05 | 613.7e | 1 | No new timestamp when an Aura/Equipment becomes attached (nor on turning face up or transforming) | agree | fixed | rules/state/overlay.ts: new optional `stamps` record, kept by pruneOverlay (which already runs after every batch, so run.ts is untouched): a permanent whose attachedTo changed to a new object, or whose face (down / face index) changed, gets seq = overlay.seq*100+99 (after every effect made so far, before the next). forgetObjects drops it for a flickered object. rules/engine/statics.ts timestampOf: the newer of entry and that stamp. Tests: 'B08-05 …' (2). Commit 11737e2. Not tested: the face-up and transform restamp (same code path as attach). 613.7n not looked at. |
| B08-06 | 613.7c | 1 | A keyword counter put on after "loses all abilities" gives no keyword | agree | fixed | overlay.ts pruneOverlay: `stamps[iid].counters[kind]` is set when the count of a (non-P/T) counter kind went up since the last look. characteristics.ts layer 6: keyword counters are steps in timestamp order instead of always oldest (unseen ones still count as oldest). Test: 'B08-06 …'. Commit 11737e2. |
| B08-07 | 613.3 | 1 | A changeling that loses all abilities stops being every creature type | agree | fixed | characteristics.ts layer 4: a permanent whose copiable keywords include changeling is every creature type from the start of layer 4; an effect that sets its subtypes afterwards ends that; layer 6 no longer takes it. Test: 'B08-07 …'. Commit 11737e2. |
| B08-08 | 613.4a | 1 | Counts worked out inside the layers use printed types: Ashaya, Ulvenwald Hydra and "for each Forest" are too small | agree | fixed | characteristics.ts compute() amount(): evalAmount is given infoOf = the in-progress layered view (printed info for objects off the battlefield). Tests: 'B08-08 …' (2). Commit 11737e2. |
| B08-09 | 613.4a | 1 | A creature that loses its P/T-defining ability has no power/toughness instead of 0, and stays on the battlefield | agree | fixed | characteristics.ts, after 7a: a creature that lost all abilities and whose printed power or toughness contains '*' gets the number in it or 0 for that value ('1+*' gives 1). Only when abilities were lost: a '*' the reader simply could not read stays unknown, so nothing dies on a guess. Test: 'B08-09 …'. Commit 11737e2. |
| B08-10 | 613.5 | 1 | A colour changed in layer 5 is not seen by later layers: "white creatures you control get +1/+1" ignores it | agree | fixed | characteristics.ts info(): the working colours are part of the view filters see. Test: 'B08-10 …'. Commit 11737e2. |
| B08-12 | 611.2b | 1 | "For as long as you control this" does not end when the source changes controller | agree | fixed | New Duration 'while_you_control_source' (rules/behaviour/types.ts, validate.ts); read.ts maps 'for as long as you control this' to it; overlay.ts pruneOverlay drops such an effect when the source is gone or its controller is not the effect's `by`; characteristics.ts layer 2 already ignores such a control effect in the same computation (so the stolen permanent goes back at once), statics.ts ignores such a rule. Record for There and Back Again refiled with the new duration (rules/data/behaviours/council-B08.json). Test: 'B08-12 …'. Commit 11737e2. Left: 'you may play that card for as long as you control this' (may-play permissions, another mechanism) still uses the source-stays reading. |
| B08-13 | 613.11 | 1 | Maximum hand size effects are applied in a fixed order, not by timestamp | agree | fixed | rules/engine/turn.ts maxHandSize: one walk over the statics in timestamp order (set / change / none as each comes; a change does nothing while there is no maximum). Test: 'B08-13 …'. Commit 11737e2. |
| B08-14 | 613.7a | 1 | A static ability granted in quotes to another permanent is silently not applied | agree | fixed | rules/engine/statics.ts activeStatics: a static inside grant_all.abilities is added as a static of each permanent the grant covers, stamped with the later timestamp. Who receives it is judged on printed values (no layered view is available there), and a granted static with its own condition is skipped. Test: 'B08-14 …'. Commit 11737e2. |
| B09-01 | 616.1 | 1 | The "best order" always means the most counters, even for counters the player does not want | agree | fixed | rules/engine/replace.ts ordered(): when the orders give different results the affected player is asked which effect applies first (choose_option naming the effects by their source), then the remaining ones are looked at again (616.1f); same result in every order: nothing asked; nobody to ask (no chooser, the solo goldfish, a player who left): the plain order with the old note. replaceEvents case 'counter': the plain (first-listed) choice is the fewest for -1/-1 and stun counters. Tests (__tests__/unit/rules/councilB09.test.ts): 'counters an opponent puts on my creature, with my doubler and my halver…', '… and doubling first gives 3', 'two doublers give the same result in either order: nobody is asked'. rules/engine/scenarios.ts S30 pinned the silent best order (wrong behaviour): it now pins the question and both answers. Commit e65011e. Known cost: a +1 effect next to a doubler asks on every counter event; there is no 'always this order' memory yet (noted in docs/ENGINE_HANDOFF.md). |
| B09-02 | 614.17b | 1 | "Your life total can't change" does not stop paying life: a shock land takes 2 life and enters untapped; a "pay life" cost is free | agree | fixed | rules/engine/restrictions.ts cantPayLife() (new: a 'life total can't change / can't lose life' rule on the seat, or less life than the payment), used by replace.ts entryEvents (the unless-pays-life branch: not offered, enters tapped, with a note saying why), live.ts cast (life instead of mana cost), live.ts payCosts case 'pay_life' (refused), live.ts Phyrexian mana (not offered), resolve.ts 'unless pays' (through TableRules.cantPayLife). Tests: 'your life total can't change: the payment isn't offered and the land enters tapped', 'an ability that costs life can't be activated then, nor with less life than the cost'. Commit e65011e. |
| B09-04 | 614.12 | 1 | A permanent that enters as a copy gets none of the copied card's enter effects (tapped, counters, "as this enters, choose", a Saga's lore counter) | agree | fixed | rules/engine/replace.ts entryEvents: once the copy is chosen the entering permanent's characteristics are recomputed as the copy (so other permanents' enter effects see it as that), the copied face's own replacement abilities are queued right after the copy effect and go through the same loop (tapped, counters, as-enters choices, prepared), and a Saga's lore counter / a planeswalker's loyalty are added when the printed card wasn't one. Tests: describe '614.12 with 707.5…' (five tests: tapped, counters, creature type asked, Saga lore counter and chapter I, copying nothing). Commit e65011e. Not done: keywords of the copied card that change entry (riot and the like) are still read from the printed card; a copy of a clone that itself copies nothing is not offered a second choice (left out to avoid a loop); the copy's own 'except' values are not part of the as-it-would-exist check. |
| B09-05 | 614.1a | 1 | Gisela doubles only damage from her controller's sources: another player's damage to her controller's opponents is not doubled | agree | fixed | rules/engine/replace.ts modifyDamage: a damage multiplier with no `who` now counts any source (was: its controller's). Checked all eleven damage multipliers in records.json and the two reader shapes: every one that means 'you control' says who: 'you' or carries a source/filter with controller 'you', so only the 'any source' card changes. Test: 'a third player's damage to my opponent and to their creature is doubled; damage to me is not'. Commit e65011e. |
| B09-07 | 614.12 | 1 | "Permanents enter tapped" taps itself and whatever enters at the same time as it | agree | fixed | rules/engine/replace.ts entryEvents: a general ('what'-carrying, not 'this') enters tapped / untapped / with counters effect whose source is in the entering batch is skipped. Tests: describe '614.12: "permanents enter tapped"' (two tests). Commit e65011e. |
| B09-08 | 615.7 | 1 | A "prevent the next N damage" shield is always applied after doubling and "+N" effects, and is used up by the raised amount | agree | fixed | rules/engine/replace.ts modifyDamage: numbered shields, shields with a follow-up and one-shot 'next time' shields are now steps in the same ordering as doublers and static prevention (they hear what they prevented once the order is settled); ordered() compares orders by the result and by what each shield took, and asks when they differ. Tests: 'a "next 3 damage" shield and an opponent's doubler (615.7)…' (also the shield's remaining 1 on the next damage), '… doubler first: 4 damage, the shield takes 3 of it'. Commit e65011e. |
| B09-10 | 614.11 | 1 | A draw replacement the engine leaves "by hand" still draws from an empty library, and the player loses | agree | fixed | rules/engine/replace.ts replaceEvents case 'draw': a replacement the engine can't carry out removes the draws and says so ('N draws were replaced, no card drawn — do what it says instead by hand'); an optional one asks the drawing player first (yes: no draw; no: the draw as usual). Tests: 'a replacement the engine leaves by hand: the draw doesn't happen…', 'an optional one is asked: no keeps the draw, yes replaces it'. Commit e65011e. Approximation, said here: the optional question is asked once for the whole draw instruction (all N cards), not card by card (614.11a). |
| B09-11 | 614.11 | 1 | "If an opponent would draw a card, instead … you draw a card" makes the opponent draw as usual and its controller draw nothing | agree | fixed | replaceEvents case 'draw': the replacing draw's 'you' is read from the effect's controller: that seat draws, the original player doesn't. Test: '"if an opponent would draw, you draw instead": the opponent draws nothing, even from an empty library, and doesn't lose'. Commit e65011e. |
| B09-12 | 616.1f | 1 | Two draw replacements: only the first one found is applied | agree | fixed | replaceEvents case 'draw': every applicable draw replacement is applied once to the running count; when one isn't a plain 'draw N instead' for the same player the drawing player is asked which applies first. Tests: 'two "draw two instead" each apply once to every draw: 2 draws become 8 cards, nobody is asked', 'my doubler and an opponent's "you draw instead": I choose which applies first; mine first, they draw 4'. Commit e65011e. |
| B09-13 | 614.10 | 1 | "Skips their next turn" is silently ignored | agree | fixed | rules/engine/turn.ts advance(): when the turn would pass to a seat with a stored 'turn' skip, one skip is used, the table is told and the turn goes to the next seat (one skip per turn; a skipped extra turn falls back to the normal next player). rules/stack/resolve.ts case 'skip': a skipped main phase (nothing consumes it) is now a by-hand note instead of a silent store. Test: '"skips their next turn", twice: the next two turns of that player don't happen (614.10a), and the table is told'. Commit e65011e. Left by hand, said to the player: 'skip your next main phase'. |
| B09-14 | 122.1h | 1 | A finality counter does nothing: the permanent goes to the graveyard instead of exile | agree | fixed | rules/engine/replace.ts destination(): from the battlefield to the graveyard with a finality counter: exile, with a note. Test: 'a permanent with one is exiled instead of going to the graveyard from the battlefield'. Commit e65011e. See B09-03 for what stays open (it always wins over another 'instead' effect instead of being one of the choices). |
| B10-01 | 704.8 | 1 | A creature that dies in the same check that cancels its +1/+1 and -1/-1 counters is remembered without them: undying / persist return it wrongly | agree | fixed | rules/engine/run.ts: applyTableEvents takes `oneEvent`; when set, a permanent leaving the battlefield is described from the table as it stood before the first event of the batch (old per-event description if it was not on the battlefield then). settle()'s batch passes it for the state-based-action batch only. Tests (__tests__/unit/rules/councilB10.test.ts): '704.8: …' three tests (undying with a cancelled +1/+1 counter does not return; control returns with one; persist mirror does not return). The two 'does not return' tests fail with the flag off. Author's four scenes rerun: as the rule says. commit e7a4f23 (branch worktree-agent-a3cc24982c0bd720a). |
| B10-02 | 704.5h | 1 | The deathtouch mark stays on a creature that survived the check, and kills it later in the turn | agree | fixed | rules/engine/run.ts settle(): after each check's proposals are made, overlay.deathtouch is emptied (damage stays). It is the only place state-based actions are checked. Tests (__tests__/unit/rules/councilB10.test.ts): '704.5h: …' two tests (indestructible when dealt, stays when that ends; plain deathtouch damage still destroys). commit e7a4f23 (branch worktree-agent-a3cc24982c0bd720a). |
| B10-05 | 704.5k | 1 | World rule: two world permanents that enter at the same time are not both put into the graveyard | agree | fixed | Done the cleaner way: rules/state/overlay.ts 'entered' keeps a per-event number `at` beside the timestamp `seq` (timestamps stay distinct, 613.7; no dividing, so no 100-per-batch limit). rules/sba/commander.ts world check compares `at` (falling back to `seq` for an overlay without it), and treats a permanent with no entry number as older than any that has one; skipped only when none has a number. __tests__/unit/game/sbaFaceDown.test.ts 'the world rule' is green unchanged. Tests (__tests__/unit/rules/councilB10.test.ts): '704.5k: the world rule' three tests (tie, one after the other, one from before the engine). commit e7a4f23 (branch worktree-agent-a3cc24982c0bd720a). |
| B11a-01 | 707.8 | 1 | A copy of a double-faced permanent with its back face up becomes the front face | agree | fixed | game/types.ts + game/core.ts become_copy: the event carries `face` (the face up on what is copied); the copier takes that face (its own is kept in CardInstance.ownFace) and gets its own back when the copy ends. rules/engine/replace.ts entryEvents (enters as a copy) and rules/stack/resolve.ts becomes+copyOf pass it. rules/engine/objects.ts objInfo: mana value 0 for a copy of a transforming back face. Not covered: a copier that is itself double-faced and is transformed while it is a copy. Tests: councilB11a '707.8: a clone of a permanent with its back face up…', '707.8: "becomes a copy until end of turn"…'. Commit 895b795 (+ db9c1cc). |
| B11a-02 | 707.5 | 1 | A permanent entering as a copy of an Aura is not asked what it enchants and goes to the graveyard | agree | fixed | rules/engine/replace.ts entryEvents: the 303.4f block reads the enchant ability of what the permanent entered as a copy of (`copied`). Test: councilB11a '707.5 / 303.4f: entering as a copy of an Aura…' (a hexproof creature can be chosen). Commit 895b795. |
| B11a-03 | 707.9a | 1 | An ability a copy gains "except it has …" never works (Estrid's Invocation) | agree | fixed | rules/engine/statics.ts withGrantedAbilities + rules/engine/keywordAbilities.ts grantedListeners: a copy's exception abilities (overlay.copyExceptions[iid].abilities) are appended to its own (triggered and activated; lost with 'loses all abilities'). characteristics.ts keeps the by-hand warning only for static / replacement ones, which still are not applied. Test: councilB11a '707.9a: a triggered ability the copy gains…'. Commit a2df6ad. |
| B11a-05 | 712.11a | 1 | A card that is not double-faced "returns transformed" (a clone of Ojer Taq comes back) | agree | fixed | rules/stack/resolve.ts toBattlefield: with `transformed`, cards whose own definition has no second face are left where they are, with a note naming the rule. Test: councilB11a '712.11a: a clone of a "returns transformed" creature…' (the real double-faced card still returns, back face up). Commit 895b795. |
| B11a-06 | 712.6e | 1 | A back face keeps the front face's colours, and a modal back face the front's mana value | agree | fixed | game/types.ts CardFace.colors (filled from Scryfall's per-face colours in services/scryfall.ts fetchCardFacesByIds and rules/scripts/judge-sim/decks.ts); rules/engine/objects.ts objInfo: a back face that is up has its own colours (face colours, else from its own mana cost, none for a land), a modal one its own mana value and cost, a transforming one the front's mana value and no mana cost; rules/engine/characteristics.ts starts from those colours. Tables made before this ship have no face colours: a back face with no cost that is not a land keeps the card's colours, as before. Not touched: devotion (rules/engine/conditions.ts reads the card's printed cost). Tests: councilB11a '712.6: …' (two tests). Commit 508e922. |
| B11a-07 | 709.3b | 1 | Casting one half of a split card fires cast triggers for the other half's colour too | agree | fixed | rules/engine/halves.ts costColors; rules/engine/live.ts cast: the cast event's object has the colours of the half (from its mana cost) or of the back face being cast (and that face's mana value when known). Tests: councilB11a '709.3b / 709.4d: …' (three tests). Commit 508e922. |
| B11a-08 | 709.4d | 1 | A fused split spell fires no cast triggers at all | disagree | not a bug | No rules change. The stack line of a fused spell now carries both names (rules/engine/live.ts cast, fuse branch; db9c1cc). Pinned: councilB11a 'fused it is red and white with the combined mana value: all three, once each'. |
| B11a-09 | 709.5 | 1 | A Room keeps the name, mana cost and colour of a locked door | agree | fixed | rules/engine/halves.ts roomNow; rules/engine/objects.ts objInfo: a Room on the battlefield has the name, mana cost, mana value and colours of its unlocked doors only (other zones: both halves, 709.4). Test: councilB11a '709.5: a Room is only its unlocked doors'. Commit 508e922. |
| B11a-14 | 712.13 | 1 | An effect can turn a double-faced permanent face down | agree | fixed | rules/stack/resolve.ts turn_face_down: skips a permanent whose own card (or token definition) has two faces. Turning one face down by hand on the board is still possible (the escape hatch). Test: councilB11a '712.13: an effect can't turn a double-faced permanent face down…'. Commit 3ce1ded. |
| B11a-15 | 707.2 | 1 | Copies of a face-down creature: a clone keeps its own name, subtype and mana value; "becomes a copy" does nothing | agree | fixed | rules/engine/replace.ts entryEvents and rules/stack/resolve.ts becomes+copyOf: both use become_copy with the nameless face-down definition (game/faceDown.ts FACE_DOWN_COPY_DEF), as the token path does; rules/engine/objects.ts gives that definition no name for the rules (its display label stays). The older test in liveZonesCopies.test.ts pinned the previous mechanism (copyOf undefined): corrected to the new one, same intent (the hidden card is never copied). Test: councilB11a '707.2 / 708.2: a clone of a face-down creature…'. Commit 895b795. |
| B11a-22 | 707.9d | 1 | A copy "except it's 1/1" of a creature whose size is defined by an ability keeps that ability | agree | fixed | rules/engine/characteristics.ts layer 7a: a permanent whose copy exception sets power or toughness skips its own (copied) size-defining static. Colour-defining abilities are not covered (no such record). Tests: councilB11a '707.9d: a clone "except it's 1/1"…' and the spell-copy test of B11a-18. Commit 3ce1ded. |
| B14-01 | 800.4a | 1 | Cards exiled "until this leaves the battlefield" by a departed player's permanent never come back | agree | fixed | rules/engine/run.ts: leaveGame now returns the 'exile until this leaves' returns of every permanent that left with the player (delayed entry with on:'leaves' whose first effect moves from exile; removed so nothing returns twice once the B07 'at once' change lands), and settle runs them as a normal batch (enters triggers fire). settle: new depart() runs the departure right after the batch in which the player lost and inside the state-based loop, so the next check sees an Aura left on nothing in the same step. Independent of the B07 branch. Test: __tests__/unit/rules/councilB14.test.ts 'B14-01: what their permanent exiled until it leaves comes back at once; an Aura left on nothing goes in the same step'. Commit 23c7be9. |
| B14-02 | 800.4a | 1 | A departed player's graveyard, hand, exile and spells they own stay in the game: Reanimate takes a creature from it | agree | fixed | rules/engine/run.ts: leaveGame moves every card the leaver owns in battlefield, phased, hand, graveyard, exile and command to the table's 'left the game' place (the bottom of their own library, the same convention their battlefield already used; one log line per permanent, one per other zone). game/describe.ts: a 'left the game' line for cards from a hand says how many, never their names. rules/stack/stack.ts player_left takes `owned` (the leaver's card ids): a non-copy spell that is one of those cards leaves the stack whoever cast it; rules/engine/live.ts passes it at both call sites. Tests: 'B14-02: everything they own leaves, in every zone…' and 'B14-02: a spell that is a card they own leaves the stack with them, whoever cast it' (the second at the stack level). Commit 23c7be9. Not done: other players' 'leaves the battlefield' triggers for the leaver's permanents still do not fire (the departure stays one step without triggers, as before); a spell the leaver controlled but did not own leaves the stack while its card stays in the zone it was cast from instead of being exiled; rules/engine/sandbox.ts (simulations only) does not pass `owned`. |
| B14-03 | 800.4b | 1 | A card owned by a departed player is put back onto the battlefield | agree | fixed | Follows from B14-02: the leaver's cards in exile leave the game, so a delayed return or an 'until' return finds nothing (the returns in leaveGame and the B07 path both take only cards still in exile). No separate guard was needed. Test: 'B14-03: a card owned by a player who left never comes back…'. Commit 23c7be9. |
| B14-04 | 800.4a | 1 | A permanent that entered under the departed player's control (Reanimate) is handed to its owner instead of exiled | agree | fixed | rules/state/overlay.ts: the control effect has `entered?: true`; rules/stack/resolve.ts toBattlefield sets it for 'under X's control'. rules/engine/run.ts leaveGame: such effects do not 'end': the permanent is exiled if the leaver controls it; if a third player holds it the effect stays, and settle's layer-2 sync exiles a permanent whose controller would become a player who has left (800.4c; also covers a card the leaver cast that someone else holds). Tests: 'B14-04: a permanent that entered under their control is exiled…', '… when a third player holds it for the turn, it is exiled as that ends (800.4c)', and 'a control effect that gave them something ends: it goes back to its owner (unchanged)'. Commit 23c7be9. |
| B14-05 | 800.4a | 1 | A stolen permanent that is phased out when the thief leaves is lost for good | agree | fixed | rules/engine/run.ts leaveGame walks zones.phased like the battlefield: the leaver's own cards leave; another player's card goes back still phased out (phase in, control, phase out again, as recorded table events with no triggers) or is exiled when it entered under the leaver's control. Test: 'B14-05: a stolen permanent that is phased out goes back to its owner, still phased out, and phases in on their turn'. Commit 23c7be9. |
| B14-06 | 800.4e | 1 | A defender who loses to first-strike damage is still dealt the regular combat damage | already fixed | fixed | Nothing changed. A regression test was added: 'B14-06: a defender who lost to first-strike damage is dealt no regular combat damage (800.4e)…'. |
| B14-07 | 800.4f | 1 | "Unless that player pays" for a player who has left does nothing instead of counting as unpaid | agree | fixed | rules/stack/resolve.ts case 'unless_pays': when the one player who would pay ('that player' / 'defending player' of the trigger) has left, the effect runs as not paid. Test: 'B14-07: "unless that player pays" when that player has left: the cost is not paid (800.4f)'. Commit 23c7be9. |
| B02a-08 | 115.7d / 115.3 / 115.7e | 2 | New targets are not checked against each other: "another target creature" can become the same creature, and one creature can be named twice | not reviewed yet | open |  |
| B02a-09 | 115.7f (601.2d, 603.3d) | 2 | Divided damage of a trigger is divided only at resolution, so it is not announced and a retarget changes the division | not reviewed yet | open |  |
| B02a-10 | 115.7a | 2 | "Change the target" lets the player keep the target when another legal target exists | not reviewed yet | open |  |
| B02a-11 | 116.3 | 2 | After turning a creature face up, priority goes to the active player when a "turned face up" trigger goes on the stack | not reviewed yet | open |  |
| B02a-12 | 117.3d (402.3 hidden hand) | 2 | Who gets a stop on an empty stack depends on their hidden cards, and everyone can see it | not reviewed yet | open |  |
| B02a-13 | 117.3d / 116.2b | 2 | Auto-pass passes for a player who could act: a face-down creature to turn up, an instant Adventure, a foretold or impulse-exiled instant | not reviewed yet | open |  |
| B04-05 | 511.3 (500.5a) | 2 | Creatures leave combat when the end of combat step begins: Reconnaissance has no target in that step | not reviewed yet | open |  |
| B04-06 | 406.3 | 2 | A card exiled face down that nobody may look at is shown to its owner | not reviewed yet | open |  |
| B04-07 | 514.1 (703.4n) | 2 | The cleanup discard answer is not checked: fewer cards, or none, are accepted | not reviewed yet | open |  |
| B04-08 | 400.7h (608.2d) | 2 | Conduit of Worlds: saying yes locks the player out of casting, and the card it was meant to cast can no longer be cast | not reviewed yet | open |  |
| B05-04 | 510.3 | 2 | Nobody gets priority in the combat damage step or at end of combat, even with a raised hand | agree | fixed | rules/engine/live.ts: autoPass() (declare attackers with nobody attacking, combat damage, end of combat) now stops at a seat whose hand is raised, and in the combat damage step it stops like the other combat steps do when stopsHere() says so; stopsHere() opens exactly one new window: between first-strike and regular combat damage (needsSecondDamageStep), for the active player and the players in that combat, each only if canAct (autopass.ts). After the last damage and at end of combat nobody gets a stop unless a hand is raised (stopsHere returns false there), so no player with nothing to do gets a new tap. A hand may now be raised while a combat question (attackers, blockers, damage) is being asked (rulesStep let only manual/fix/answer through; 'hold' re-asks the question). Not done, on purpose (auto-pass design, would add two stops per combat for anyone holding an instant): a default stop for the active player after the last combat damage and at end of combat without a raised hand; say so if the lead wants it. Tests (__tests__/unit/rules/councilB05.test.ts): '510.3, 510.4, 511.1: …' — trick between first-strike and regular damage; nothing to do: runs to main 2 without a stop; raised hand stops in combat damage and again at end of combat. commit cffca8b. |
| B05-05 | 508.1d | 2 | A cap on attackers lets the player attack with a free creature instead of the one that must attack | agree | fixed | rules/engine/combat.ts declareAttackers: when adding the required creature breaks a cap, the declarations that put it in the place of one declared attacker are tried; if one fits the caps and obeys more requirements in total (attackRequirementsObeyed, new, counts over the whole declaration), the declaration is refused with the requirement's words. legalAttack (the last resort after three tries) keeps required creatures first under a cap. Tests (__tests__/unit/rules/councilB05.test.ts): '508.1d: under "no more than one creature can attack you" …', '508.1d: insisting … the engine sets the attack right', '508.1d: without the cap …'. Limit kept: only one-for-one swaps at the creature's best option are tried (not every combination across several caps). commit eddac3f. |
| B05-07 | 508.3a | 2 | "Attacks you" / "can't attack you" count a creature attacking your planeswalker | agree | fixed | rules/engine/combat.ts attackCheck: an attack_you restriction or cost is skipped for an attack on a planeswalker unless the static carries detail 'or_planeswalkers'. rules/behaviour/read.ts: the tax pattern sets that detail when the text names planeswalkers (it used to read both wordings the same). rules/stack/triggers.ts 'attacks': attackingWhom 'you' no longer matches an attack on a planeswalker unless orPlaneswalker (as 'opponent' already did). Tests (__tests__/unit/rules/councilB05.test.ts): '"creatures can\'t attack you unless …" charges nothing for an attack on the planeswalker', '… and still charges for an attack on the player', '"… you or planeswalkers you control unless …" charges for the planeswalker too', and the trigger in the first 508.3 test. commit e1793c4. |
| B05-08 | 508.4 | 2 | A creature card put onto the battlefield attacking can only be pointed at a player; several tokens share one choice | agree | fixed | rules/stack/resolve.ts: attackWhom() offers the opponents and their planeswalkers and returns the planeswalker too (toBattlefield puts it in combat that way); tokensEnterAttacking() takes the number of tokens: one question as before, then, for two or more tokens with more than one place to go, 'All N attack there / Choose for each token', and one question per remaining token; one tokensAttack entry per token (live.ts already deals entries out over the new tokens). Tests (__tests__/unit/rules/councilB05.test.ts): '508.4: each token is sent where its controller chooses, a planeswalker included', '508.4: one answer still sends all the tokens the same way', '508.4: a creature card put onto the battlefield attacking may be sent at a planeswalker'. commit e1793c4. |
| B05-11 | 509.1c | 2 | A creature that can block two attackers may block only one of two that must be blocked | agree | fixed | rules/engine/combat.ts bestBlocks: each blocker's choices are every group of attackers up to its capacity (509.1b 'can block an additional creature'), still under SEARCH_LIMIT with the existing 'check by hand' warning beyond it (and beyond ten attackers for a multi-blocker). Test (__tests__/unit/rules/councilB05.test.ts): '509.1c: a creature that can block two attackers that must each be blocked has to block both'. commit eddac3f. |
| B05-13 | 506.2 | 2 | A battle can never be attacked, and nothing says so | agree | left by hand (said to the player) | Nothing added: the entry note from the B10 fix (rules/engine/run.ts, 'is a battle, and the engine doesn't run battles yet (310) — by hand: …') covers it. Doing it exactly needs the protector as a defending seat, defense counters as damage, and 704.5v-y: a design of its own, one deck card. |
| B05-14 | 508.1e | 2 | Banding is ignored without a word | agree | left by hand (said to the player) | rules/engine/combat.ts declareAttackers / declareBlockers: a creature with banding that attacks or blocks adds the note '<name> has banding, which the engine doesn't run (702.22) — handle the band by hand: …' (it reaches the phones through the step's warnings). Test (__tests__/unit/rules/councilB05.test.ts): '702.22: a creature with banding attacks like any other, with a note that the band is handled by hand'. No deck card has banding. commit 5ec2cad. |
| B06-01 | 601.2c | 2 | The answer to a target question is not checked for how many targets or for repeats | agree | fixed | rules/engine/live.ts runStep case 'answer': a target answer is refused when it repeats a target (115.3) or its number is outside min..max (never more than there are candidates, so a question stays answerable); Live.requireTargets: targets sent with a cast/activate action are held to the same rules (legal, distinct, the right number). Two old tests aimed a "target creature" spell at an enchantment through the action's targets (liveEvents2.test.ts, mana from a Treasure): corrected to aim at a creature. Test: __tests__/unit/rules/councilB06.test.ts, "one "any target": no answer and two answers are refused / "two target creatures": the same one twice is refused (115.3) / targets sent with the cast are held to the same rules". Commit 04755a5. |
| B06-02 | 601.2c | 2 | A spell that needs two targets can be cast with only one legal target | agree | fixed | rules/engine/live.ts requireTargets and uncastableNow compare the candidates with the slot's minimum, with a refusal that says how many are needed. Test: __tests__/unit/rules/councilB06.test.ts, ""two target creatures" with one creature can't be cast: nothing happens". Commit 04755a5. |
| B06-03 | 601.2c | 2 | "One or two target …" is asked as exactly two | agree | fixed | rules/stack/resolve.ts targetSlots: a "target" spec with its own min keeps it (min 1, max count). Test: __tests__/unit/rules/councilB06.test.ts, ""one or two target creatures" is asked as one to two, and one may be chosen". Commit 04755a5. |
| B06-04 | 601.2c | 2 | Targets are chosen after the costs are paid, not before | agree | fixed | rules/engine/live.ts new Live.targetsFirst, called from cast and activate: when a cost takes a permanent away (sacrifice, return to hand, exile from the battlefield) the object targets are asked before the cost, as a mid-action question, on the pre-cost board; ward is then checked for them. In cast, requireTargets now runs right after the spell is put on the stack, before the cost events are applied. Kept narrow on purpose: spells and abilities without such a cost keep the old order of questions (no board difference), and slots with a limit on the whole choice (shared type, total mana value, a counted number) are still asked after the costs. Test: __tests__/unit/rules/councilB06.test.ts, "a spell whose cost sacrifices a creature can target the only creature… / with two creatures the one that will be sacrificed is offered as a target too / an activated ability too (602.2b)". Commit 04755a5. |
| B06-06 | 601.2f | 2 | Aven Interrupter's "{2} more" for spells cast from graveyards or exile is never added | agree | fixed | rules/engine/costs.ts spellCost: the spell is being cast from the zone the card is in now (castFrom on the object the cost changes are fitted against). Test: __tests__/unit/rules/councilB06.test.ts, "is part of the total of a flashback spell, and not of a spell cast from the hand". Commit 04755a5. |
| B06-07 | 601.3 | 2 | Any card in your own graveyard or exile can be cast for its normal cost with no permission, and the phone offers it | agree | fixed | Chosen: the engine ASKS, it neither casts in silence nor refuses outright. rules/engine/live.ts Live.cast calls permissionFor for a graveyard or exile cast unless something the engine sees allows it (an effect's permission, a "you may cast … from …" static of another permanent or of the card itself, flashback / escape / retrace / disturb / foretell / aftermath / bestow chosen as the way to cast, a card back from its adventure, an effect casting it as it resolves). permissionFor then asks the caster "nothing the engine sees lets you cast X from the graveyard (601.3). Does a card or effect let you?": no refuses with the reason; yes casts it with the same by-hand note the library already gets. Why: the existing convention for the same situation is the library's (it goes through as the player's word, with a note) and "a restriction the engine can't judge is the player's to answer" (activate does the same); a hard refusal would have broken the escape hatch for instants and sorceries, because a non-permanent dragged onto the table by hand is turned into this same cast action (Live.spellDrag), and would have blocked cards the reader can't read (plot, suspend, rebound, madness have no engine support). Moving the card by hand is untouched. Phone: hooks/useRulesEngine.ts cardActions keeps the Cast button from those zones but its hint says "only if a card lets you cast it from here (601.3): the engine will ask" (locales en/es table.cast.needsPermission). One old test (liveEvents4.test.ts, first spell cast from exile) put cards in exile by hand and cast them: it now answers the question. Test: __tests__/unit/rules/councilB06.test.ts, "a plain card in the graveyard: the engine asks… / a card in exile with no permission is asked about too / flashback is its own permission… / the same flashback card for its printed cost (no flashback chosen) is asked about". Commit 04755a5. |
| B06-08 | 601.4 | 2 | Kicked Inscription of Abundance can still choose only one mode | agree | fixed | rules/engine/live.ts Live.cast: when the modal effect's "instead" condition is about being kicked, the kicker is asked before the modes, and the condition is judged with the cast information (also when the action already says kicked); the mode question then carries the right maximum, which the answer is held to. Test: __tests__/unit/rules/councilB06.test.ts, "the kicker is asked before the modes; kicked, both modes may be chosen / not kicked, exactly one mode: two are refused". Commit 04755a5. |
| B06-09 | 601.2a | 2 | Electrodominance offers itself, and can cast itself, while it resolves | agree | fixed | rules/stack/resolve.ts cast_free: the cards offered leave out the resolving spell's own card and any card that is a spell on the stack (one line; a shared "really in hand" helper was not added, to stay out of the resolution fixer's way). Test: __tests__/unit/rules/councilB06.test.ts, ""cast a card from your hand" does not offer the spell that is resolving". Commit 04755a5. |
| B06-10 | 601.3b | 2 | Flash permissions are judged on the card, not on the spell as it will be cast (bestow) | agree | fixed | rules/engine/timing.ts hasFlash takes the type line of the spell as cast and timingProblem passes it; rules/engine/live.ts Live.cast gives the Aura type line when the cast is bestowed; hooks/useRulesEngine.ts greys the Bestow button by the same judgement. Test: __tests__/unit/rules/councilB06.test.ts, ""Aura spells as though they had flash"… / "creature spells as though they had flash"…". Commit 04755a5. |
| B06-11 | 903.8 | 2 | A commander cast from the command zone with a free alternative cost pays no commander tax | agree | fixed | Same change as B06-05 (rules/engine/live.ts Live.cast, the free branch pays spellCost with a {0} base: commander tax, increases, chosen extras); the mana spent on the spell is recorded as that amount. Test: __tests__/unit/rules/councilB06.test.ts, "the tax is still owed and said". Commit 04755a5. |
| B06-12 | 601.2h | 2 | A spell cast with nothing tapped and an empty pool goes on the stack with no note | agree | fixed | rules/engine/live.ts payMana: the shortfall note is written whenever the cost isn't covered and the player didn't say they paid themselves ("no mana was paid for {1}{B}; pay it by hand"). Still not refused, per the accepted design. Test: __tests__/unit/rules/councilB06.test.ts, "no source tapped and nothing floating: the note says what is owed". Commit 04755a5. |
| B07-04 | 610.3 / 610.3d | 2 | "Exile until this leaves the battlefield": the return goes on the stack as a trigger | agree | fixed | rules/state/overlay.ts: `Delayed.atOnce?: true`. rules/stack/resolve.ts exile with until 'source_leaves': the link it registers is marked atOnce. rules/engine/run.ts settle → batch: when a batch has a 'leaves' event of the source of an atOnce link, the link is removed (so no trigger is made) and the cards it still holds in exile move back in one further batch run right after, inside the same settle, before state-based actions and before any trigger goes on the stack; all returns of that batch are one batch, so they enter together and see each other. Tests: 'B07-04 …' (2 tests: two sources destroyed together, both creatures back with only their own enter triggers on the stack, each saw the other; source gone before its ability resolves exiles nothing). Commit 3763646. Limits: only the reader/record shape `exile … until: 'source_leaves'` (7 records) is covered; a record that spells the return as an explicit delayed trigger still uses the stack. 'Until the next end step' exiles are unchanged (those ARE delayed triggers). Not verified: an Aura returned this way (what it attaches to). |
| B07-06 | 604.3 | 2 | Characteristic-defining abilities are ignored in graveyards and libraries | partly | fixed | Changeling: rules/engine/characteristics.ts compute: every face-up card with the changeling keyword in a hand, library, graveyard, exile or the command zone is added to the existing `everyType` set (the one Maskwood Nexus uses), which fitsSpec and searchCandidates already read. Tests: 'B07-06 …' (3 tests: graveyard target, library search, hand). Commit 3763646. OPEN, the */* half: needs the card's own layer-7a `set_pt` static (what the reader makes of 'power and toughness are each equal to …') evaluated for cards off the battlefield with their owner as 'you', exposed next to `everyType` (for instance `cdaPT: Map<iid, {power, toughness}>` on CharsOf), and read in rules/stack/resolve.ts fitsSpec (the `currentPT(card, def, undefined)` line) and rules/engine/search.ts. About 20 lines, in the layer fixer's file (characteristics.ts), so left for after the merge. |
| B07-08 | 603.3c | 2 | A modal trigger's mode with no legal target can still be chosen; with no legal mode an item stays on the stack | partly | fixed | First half: already fixed (e7a4f23, on develop). Second half: rules/engine/live.ts pushTriggers: a modal trigger with fewer choosable modes than its minimum is dropped before it is put on the stack; the same note as before is shown. Tests: 'B07-08 …' (3 tests: the unavailable mode refused and the other one works; no mode → nothing on the stack and the note; with a target the trigger resolves). Commit 1714631. |
| B08-11 | 611.2c | 2 | "Creatures can't block this turn" is locked to the creatures present; one that enters later may block | agree | fixed | rules/stack/resolve.ts case 'rule': an untargeted (quantifier each) 'can't attack / can't block' with a duration is stored once with its filter (as a rule with no source permanent, the existing player-effect path) instead of once per creature present. rules/engine/live.ts: the note says '… can't block until end of turn, those that arrive later too'. Targeted rules are unchanged. Test: 'B08-11 …'. Commit 11737e2. Other untargeted rule kinds (e.g. a mass 'must attack') still expand per object. |
| B09-06 | 119.4 | 2 | A shock land offers "pay 2 life" to a player at 1 life, takes it, and the player loses | agree | fixed | Same helper as B09-02 (cantPayLife) in replace.ts entryEvents, with a running total per seat for permanents entering in the same batch (614.12b). Tests: 'a land that enters tapped unless 2 life is paid, at 1 life: not offered, enters tapped, no life lost', 'with enough life it is offered, and yes pays'. Commit e65011e. |
| B10-03 | 700.2d | 2 | A list of modes that arrives as the cast action or as a modal trigger's answer is not checked: the same mode twice, none, or too many are carried out | agree | fixed | rules/engine/live.ts: badModes(question, answer) (no such mode, same mode twice, unavailable mode, wrong count); Live.choose refuses the answer just given with that reason (an older replayed answer falls back to the plain choice with the existing note); cast() refuses a `modes` list with a repeat or a mode the card lacks. Wording put in line with the older tests: 'no such mode' cites 700.2a, and an unavailable mode reads '"<mode>" has no legal target, choose another mode (700.2a, 601.2c)' as cast() says it; judgeSim S0-4 / S1-11 and hooks/modalModes are green unchanged. Tests (__tests__/unit/rules/councilB10.test.ts): '700.2: …' three tests. commit e7a4f23 (branch worktree-agent-a3cc24982c0bd720a). |
| B10-04 | 704.5v | 2 | Battles are plain permanents: no defense counters, no protector, nothing happens at 0 defense, and nothing is said | agree | left by hand (said to the player) | Battles are not modelled (defense value on the card definition, counters on entry, protector, attacks and damage on it, 704.5v-y, the Siege trigger): well over the size limit, stays OPEN for the 310 block. Done: rules/engine/run.ts settle() batch: when a face-up battle enters, a note names it and says what to do by hand. The note can't state the number of counters (the table doesn't know the printed defense). Test (__tests__/unit/rules/councilB10.test.ts): '310: a battle entering is said to be by hand'. commit e7a4f23 (branch worktree-agent-a3cc24982c0bd720a). |
| B10-09 | 700.16 | 2 | Mjölnir's "Equip worthy" cannot be activated; the refusal says the card has no such ability | agree | fixed | rules/engine/catalog.ts withKeywordAbilities: a second pattern reads equip with a quality (worthy: legendary, not a Villain, red or white; legendary; one capitalised creature type) into an activated ability with that target. Tests (__tests__/unit/rules/councilB10.test.ts): '700.16 / 702.6c: equip with a quality' two tests. The menu label still shows the cost without the quality (cosmetic, left). commit e7a4f23 (branch worktree-agent-a3cc24982c0bd720a). |
| B11a-04 | 707.5 | 2 | Mockingbird is offered nothing to copy | agree | fixed | rules/engine/replace.ts entryEvents enters_as_copy: the description's number is worked out for the entering card (its cast info); when the engine cannot know it (paid by hand) every creature that otherwise fits is offered and a note says to choose only what it may copy. Tests: councilB11a '707.5: "mana value up to the mana spent…"' and '707.5: paid by hand…'. Commit a2df6ad. |
| B11a-10 | 709.3a | 2 | From the graveyard the half WITHOUT aftermath is offered and cast, with no word | agree | fixed | rules/engine/live.ts cast (half choice): from the graveyard, with no grant and no 'cast from your graveyard' static, only the aftermath half is offered (so no question is asked). Naming the other half outright stays possible as the engine's usual by-hand hatch, now with the usual note that nothing the engine sees allows it (permissionFor). Tests: councilB11a '709.3a / 702.127a: …' (two tests). Commit 3ce1ded. |
| B11a-11 | 708.9 | 2 | A face-down permanent that goes to hand or library, or leaves with its owner, is never revealed | agree | fixed | rules/engine/live.ts settleWith: a face-down non-token permanent that left for a hand or library gets the shared note '<Face-down creature N> was <name>: revealed as it left the battlefield (708.9)'. rules/engine/run.ts (players leaving): the same note as its owner leaves the game. Not done: the reveal of all face-down permanents at the end of the game (the engine has no end-of-game step). Tests: councilB11a '708.9: bounced or put into the library…', '708.9: its owner leaving the game reveals it'. Commit 3ce1ded. |
| B11a-12 | 708.5 | 2 | The commander-damage log line names a face-down commander | agree | fixed | game/describe.ts commander_damage: 'a face-down commander' when no face-up copy of that commander is on its owner's battlefield and a face-down commander is. Same file: become_copy, control, goad and monstrous lines now go through cardName (publicName). Other text built from a name without a face-down check, fixed through publicName / faceDownName: rules/engine/characteristics.ts ('check whether it affects …'), rules/sba/commander.ts (the host of an Aura that falls off for protection). Left as it is and said here: the commanderDamage map key (owner:card id) and the `commander` flag on a face-down card in other seats' views (the commander-damage sheet is built from them; with one commander nothing is learned), and the loss reason at 21 damage names the commander (rules/sba/commander.ts, the other fixer's file). Test: councilB11a '708.5: the commander-damage line does not name a face-down commander'. Commit 3ce1ded. |
| B11a-13 | 708.4 | 2 | A morph or disguise card can only be cast face down from the hand | agree | fixed | rules/engine/live.ts castFaceDown: allowed from the command zone (the cost code already adds the tax to {3}; the cast counts for the tax), and from a graveyard or exile under the same rules as any other cast there. From the library it stays refused with the words to do it by hand (turning the top card face down there would need work on hidden ids). Test: councilB11a '702.37c / 903.8: a morph commander is cast face down from the command zone…'. Commit 3ce1ded. |
| B11a-16 | 707.10f | 2 | A copy of an Aura spell asks what to attach to again and can leave its target | agree | fixed | rules/engine/live.ts (resolving a copied permanent spell) passes the copy's target with the token; rules/engine/run.ts settle and rules/engine/replace.ts entryEvents (`attachTo`) attach the token to it instead of asking. Test: councilB11a '707.10f / 303.4a: a copy of an Aura spell…'. Commit 3ce1ded. |
| B11a-20 | 709.3b | 2 | "Target red spell" accepts any spell: a spell's colour is not checked for targets | agree | fixed | rules/stack/resolve.ts stackItemFits: the spell's colours and mana value (of the half or face cast, with X; a face-down spell has none) are checked against the description. Mana value by a number the engine cannot work out is not judged (no refusal). Test: councilB11a '"target red spell" takes the red half and not the white one'. Commit 3ce1ded. |
| B14-08 | 800.4g | 2 | A question asked of a player who then leaves stays with them: the table waits on a departed phone | agree | fixed | rules/engine/live.ts: rulesStep is now a thin wrapper round the old body (rulesStepOnce): when a step ends with a question open for a seat that has left, the question is withdrawn and the pending action is re-run with the answers given so far (an 'each player' effect no longer includes them; their own half-cast spell is cancelled); only if the same thing still asks them is the plain answer taken, with a note naming 800.4g and telling the table to fix it by hand if another player should have chosen. rules/stack/stack.ts player_left: a step whose priority round had ended stays ended, so blockers can be re-asked of the remaining defenders. Tests: 'B14-08: a question open for a player who then leaves is withdrawn and the game goes on (an effect's choice)' and '… a defender asked for blockers who concedes: the combat goes on without them'. Commit 23c7be9. Left by hand: 800.4g's 'controller chooses another player to make the choice' is not asked; the note says so when it could matter. |
| B14-09 | 104.3a | 2 | There is no way to concede at the virtual table | agree | fixed | components/table/GoldfishTable.tsx: a 'Concede…' item (danger style) in the table's 'More' sheet, shown with the rules engine on at a table of two or more while the player is still in the game and past the mulligans; it opens a confirm sheet ('Concede' / 'Keep playing') that sends player_lost/conceded for the player's own seat. Strings under table.concede in locales/en.json and locales/es.json (parity test green). Test: 'B14-09: conceding (104.3a)' (the event is accepted for the own seat, strings exist in both languages, the seat leaves the priority order). Commit a074aa9. Not checked on a phone or in the web preview. |
| B14-10 | 800.6 | 2 | The first mulligan is free at a two-player table too | agree | open | Not changed, on purpose: the mulligan lives in the table core (game/core.ts case 'keep': mulligans - 1), which also runs with the rules engine off, where the board must stay as it was, and the mulligan bar says 'first mulligan is free' in hard-coded words (components/table/GoldfishTable.tsx). Many pods play the free mulligan one-on-one as a house rule (the author's own doubt). What is needed if the owner wants the book: in 'keep', subtract the free mulligan only when the table does not have exactly two seats (solo and three or more keep it), the same in the bar's words, and the two tests in __tests__/unit/game/core.test.ts ('first mulligan is free…', 'a single mulligan costs nothing') made three-seat or changed. |
| B14-11 | 903.4d | 2 | A commander's back face is left out of its colour identity: Esika's Command Tower makes only green | agree | fixed | rules/engine/identity.ts identityOf: every face's mana cost is read, and the card data's own colour identity is used when the table has it; game/types.ts CardDef.colorIdentity (optional); services/tableDeck.ts toDef fills it from the cards table (color_identity is already stored). The back-face cost fix works on tables already created; a back face that has only a colour indicator needs the new field, so only on tables dealt after the API ships. Tests: 'B14-11: … the mana cost of the back face is part of it: the land makes those colours too' and '… a back face with only a colour indicator: the card data's colour identity is used when the table has it'. Commit 23c7be9. |
| B14-12 | 903.4f | 2 | A player with no commander gets any colour from Command Tower | partly | not a bug | Left as it is (deliberate, per the council lead). If it is ever changed: manaBoost.ts choice 'commander_identity', give no mana at a table of two or more seats and add a note naming 903.4f. |
| B02a-16 | 608.2d (met under 117.2e; outside this block) | 3 | A spell sentence "You may draw a card." is read as a plain draw: the player is not asked | not reviewed yet | open |  |
| B05-12 | 802.4 | 3 | Defending players declare blocks in the order their attackers were declared, not in turn order | agree | fixed | rules/engine/live.ts askBlockers: the defending seats are sorted by distance after the active seat. Test (__tests__/unit/rules/councilB05.test.ts): '802.4: … the next player in turn order is asked first, whatever the order the attackers were declared in'. commit 2ca13cd. |
| B06-15 | 607.5a | 3 | A permanent entering as a copy of one with "as this enters, choose …" is not asked to choose | already fixed | fixed | Nothing changed by me: done by the B09 fixer (rules/engine/replace.ts, the copied card's enters replacements are applied to the copy). Verified with the author's script 607.5a-copy-enters-no-choice.ts. |
| B08-15 | 613.7m | 3 | Permanents entering together get timestamps in list order; no APNAP order, the player is not asked | agree | open | Not changed: the place is rules/engine/run.ts (the 'entered' overlay event), which other fixers are editing tonight, and after B08-01 no deck pair depends on it. Needed: sort `arrived` by controller starting with the active player before the 'entered' event, and ask a player only when two of their arriving permanents have statics in the same layer. |
| B09-03 | 616.1e | 3 | Two "exile it instead" effects of different players on one card: the first on the table is applied, the owner is not asked and nothing is noted | agree | fixed | rules/engine/replace.ts destination(): every applicable 'instead' is collected first; when they would do different things (extra effects, 'exiled with' a source, or one left by hand) the card's controller/owner is asked which one applies (choose_option by source name); identical plain exiles: nothing asked; no chooser: the first one with a note. Tests: 'two "exile it instead" of two opponents on my creature (616.1e)…', '… choosing the other one…', 'two plain "exile it instead" do the same thing: nobody is asked'. Commit e65011e. Still open (precise): a finality counter and the one-shot overlay effects 'exile it if it would die this turn' are checked before the loop and always win over a permanent's 'instead' effect; with a counter-adding exile effect next to them the result differs and the player should be asked. Needs those three early returns turned into entries of the same list (about 15 lines). |
| B09-09 | 616.1 | 3 | A prevention effect with a follow-up (Inkshield, Deflecting Palm) is applied after the player's own partial prevention, so it yields less; not asked, no note | agree | fixed | Same change as B09-08 (follow-up and one-shot shields are ordered with the rest and the player is asked). Test: 'a prevention with a follow-up and my own partial prevention: I choose; the follow-up one first counts all of the damage (615.5)'. Commit 69fc695. Rerun of the script: both cases now ask the defender and give 4 tokens / 8 reflected when the follow-up one goes first. |
| B09-15 | 616.1 | 3 | A token "instead" effect is always applied before token doublers, even when the other order gives the player more | agree | fixed | rules/engine/replace.ts replaceEvents case 'token_create': when an 'instead' changed the tokens and a multiplier applies only to what they were, the creating player is asked which applies first; the multipliers that fit the changed tokens are applied afterwards either way (a doubler for the NEW kind still applies after the change, as before). Tests: 'tokens that become another kind, and a doubler for the kind they were: the player creating them chooses', '… the change first: one Angel, which the Soldier doubler no longer counts (616.1f)'. Commit e65011e. |
| B14-13 | 903.9b | 3 | A commander drawn from the library is not offered the command zone | agree | fixed | rules/engine/replace.ts replaceEvents case 'draw': pushDraw looks at the cards the draw would take; for a commander among them its owner is asked the 903.9b question (the same one as for moves, through destination); yes: that card goes to the command zone and the draw is one card shorter; no: it is drawn. Only the owner's private question names the card; the public 'waiting' words do not. Tests: 'B14-13: … its owner is asked, and only they read its name; yes: it goes to the command zone and that draw brings no other card' and 'no: it is drawn like any card'. Commit a074aa9. Limit: the top of the library is read as the step begins, so a commander put on top and drawn by the same resolution is not asked about on the draw (it was asked when it was put there). |
| B02a-14 | 111.10 / 111.9 / 111.11 / 111.2 | 4 | Token texts the reader leaves by hand though the engine can make the token | not reviewed yet | open |  |
| B04-09 | 725.1 | 4 | "End the turn" is a by-hand note (Sundial of the Infinite) | not reviewed yet | open |  |
| B04-10 | 401.5 | 4 | "Play with the top card of your library revealed" is a by-hand note though the table has the switch | not reviewed yet | open |  |
| B04-11 | 400.7h (608.2d) | 4 | Chandra, Torch of Defiance +1: "If you don't, 2 damage to each opponent" is left by hand, and the note shows even when the card was cast | not reviewed yet | open |  |
| B05-15 | 508.1c | 4 | Deck cards with combat restrictions or requirements the reader leaves unread though the engine has (or nearly has) the vocabulary | partly | fixed | rules/behaviour/read.ts readStatic: 'Creatures [with <keyword>] can't attack you [or planeswalkers you control]', 'No more than one/two/three creature(s) can attack / block each combat', 'this attacks / blocks each combat if able', 'this must be blocked if able'. rules/engine/combat.ts attackCaps: a cap with action 'attack' and a limit counts the whole declaration (seat null), next to the per-player cap. Silent Arbiter and Sandwurm Convergence removed from the waiting list (disputed.json, DISPUTED.md): they now read fully, no unknown-card note; checked with the real cards in a scene. Tests (__tests__/unit/rules/councilB05.test.ts): '508.1c-d, 509.1b-c: restrictions and requirements read from a card\'s text' (five tests). STILL OPEN: Sphere of Safety (a tax of {X} per creature where X is counted: the tax path only takes fixed mana; it keeps its honest unknown-card note; it needs a counted amount in the unless-cost and the 'or_planeswalkers' detail this fix added). The block cap is judged per defending player (right for the deck card, since its other line allows one attacker). commit 5ec2cad. |
| B05-16 | 509.1d | 4 | A cost to block is only noted, never asked | agree | left by hand (said to the player) | rules/engine/combat.ts blockProblem: the note now names the cost and what to do: '<source>: <creature> can't block unless {1} is paid — the engine doesn't ask for it (509.1d): pay it by hand as it blocks, or don't block'. Asking and charging it like the attack tax (the pay question and attackPayments in live.ts askAttackers, for each defending player) is more than a few lines and no deck card needs it: left open as severity 4. Test (__tests__/unit/rules/councilB05.test.ts): '509.1d: a cost to block is not asked: the note names the cost and says to pay it by hand'. commit 5ec2cad. |
| B07-09 | 603.6b (613.1f) | 4 | "Loses all abilities" is never applied for the deck cards that say it | partly | fixed | Reader only (rules/behaviour/read.ts); the layer code was not touched. Record shapes emitted, all existing vocabulary: (a) one-shot, '<objects> lose(s) all abilities [and has base power and toughness N/N] until end of turn \| for as long as this remains on the battlefield' → Effect `{ kind: 'becomes', what, loseAbilities: true, [power, toughness], duration: 'end_of_turn' \| 'while_source_on_battlefield' }` ('it' / 'that creature' → what `{ quantifier: 'that' }`; 'all creatures' → `{ quantifier: 'each', types: ['creature'] }`, fixed at resolution by the existing becomes effect). (b) static, '<objects> lose(s) all abilities' → `{ kind: 'static', effect: { kind: 'grant_all', what, keywords: [], removeAll: true, layer: '6' } }`, plus for '… and has base power and toughness N/N' a second static `{ kind: 'set_pt', what, power, toughness, layer: '7b' }`. (c) static, '<objects> loses all abilities and is a [colours] [Subtypes] [card types] with base power and toughness N/N [named X] [in addition to its other types]' → `{ kind: 'static', effect: { kind: 'animate', what, setTypes + setSubtypes (or addTypes + addSubtypes with 'in addition'), [colors: ['green','white']], power, toughness, loseAbilities: true, layer: '4' } }`; 'named X' has no field, so an extra `{ kind: 'unparsed', text: '<objects> is named X.' }` keeps the by-hand note. (d) static, '<objects> is a <Subtype> <types> with base power and toughness N/N and has <keyword>, and it loses all other abilities, card types, and creature types' → the animate of (c) with setTypes/setSubtypes and loseAbilities, plus `{ kind: 'grant_all', what, keywords: [<keyword>], layer: '6' }` (same source, so the keyword survives: characteristics.ts keeps what is given at or after the moment the abilities were lost). What the layer fixer must keep working for these: `grant_all.removeAll`, `animate.loseAbilities` and the overlay effect `becomes.loseAbilities` all set noAbilities at their timestamp; a keyword granted by the same or a later source stays. Checked with the real cards in the author's script: the four Aura / instant cards now apply (no death trigger from the enchanted creature, right types, power and toughness, indestructible kept); the other four deck cards with these words already had council records. Tests: 'B07-09 …' (6 tests). Commit 1714631. |
| B08-16 | 613.4b | 4 | Honest by-hand notes for continuous effects the vocabulary already supports (base P/T, loses all abilities, becomes) | already fixed | fixed | Witness Protection: council record (one animate static: set types, colours, base size, loses abilities, name) in rules/data/behaviours/council-B08.json; animate statics got an optional `name` (types.ts, validate.ts, characteristics.ts layer 4). Test with a made-up Aura of the same shape: 'B08-16 …'. Commit 11737e2. OPEN: Unable to Scream stays a by-hand note: its first sentence fits an animate static, but its face-down sentence has no vocabulary and a council record may not leave a part unparsed (behaviourStore test). |
| B09-16 | 614.1a | 4 | Deck cards whose replacement or prevention text is left by hand although the vocabulary can already say it | agree | open | Done (rules/behaviour/read.ts, where replacement sentences and 'enters tapped' lines are read; commit 03d28a9; tests in __tests__/unit/rules/councilB09.test.ts, describe 'replacement effects the reader now reads from a card's words', with made-up sentences of the same shape): 'that much damage plus N' from a source you control, any or of a colour or card type, to an opponent or to an opponent and their permanents, noncombat when it says so (Tomik, Izzet Sparkmage; Mechanized Warfare; Spiked Corridor's second door); 'if [condition], this enters tapped' (Cave of the Frost Dragon, Hall of Storm Giants); 'enters tapped with N counters' (Baloth Prime). Pavel Chekov: see B09-10 (asked; the draw no longer happens when replaced; what it does instead is still by hand). STILL OPEN, with what each needs: Hawkeye, Young Avenger (plus X where X is its power: `plus` on a multiply is a number; needs an Amount there, read in stepOf); Peregrin Took, Stridehangar Automaton, Draconic Visitor, Academy Manufactor (token replacements that ADD tokens of another kind: a new 'also create' form in replaceEvents token_create, about 25 lines plus the reader); Pyrewood Gearhulk (a turn-long 'damage can't be prevented' flag in the overlay, read where modifyDamage computes `unpreventable`); Kalain, Reclusive Painter (counters per Treasure mana spent on the entering creature); Myojin of Roaring Blades (enters with a counter only if cast from hand: a condition on enters_with_counters); Whip of Erebos and Chandra, Acolyte of Flame ('if it would leave the battlefield / be put into your graveyard, exile it instead' as a rider on one object: the overlay's exile_instead effect covers dying only). |
| B11a-17 | 707.10 | 4 | "Enters with X counters" on a copy is left to the players though X is known | agree | fixed | rules/engine/live.ts passes the copy's cast info with the token; rules/engine/run.ts settle gives it to the token's entry (castOf) and treats any other new token as not cast (X = 0); rules/engine/replace.ts: a permanent that entered as a copy and whose own cast had no X uses 0. Test: councilB11a '707.10: the token a copied X spell becomes…'. Commit 3ce1ded. |
| B11a-18 | 707.10 | 4 | Donal, Herald of Wings: the copy is a by-hand note | agree | fixed | rules/stack/stack.ts TriggerContext.castIid + rules/stack/triggers.ts contextOf: a cast trigger remembers the card of the spell; rules/stack/resolve.ts copy_spell: 'that' spell is found on the stack by it (gone from the stack: the by-hand note stays). The exceptions already ride on the copy to its token. Test: councilB11a '707.10 / 707.9b / 707.9d: "whenever you cast …, copy it, except it is 1/1"…'. Commit 3ce1ded. |
| B11a-19 | 709.5i | 4 | "Whenever you fully unlock a Room" (eerie) is not read | agree | fixed | rules/behaviour/read.ts readTrigger: 'Whenever an enchantment you control enters and whenever you fully unlock a Room' is read as either event; rules/behaviour/types.ts + rules/stack/triggers.ts: the unlocked event says when it is the second door (`fully`); rules/engine/live.ts unlock raises it. (Both doors at once, 709.5i's second case, cannot happen in the engine today: nothing unlocks two doors together.) Test: councilB11a '709.5i: eerie triggers…'. Commit 3ce1ded. |
| B11a-21 | 711.2 | 4 | Leveler (no deck card): level keywords are on from the start, level up can't be used | agree | left by hand (said to the player) | The silent wrong part is fixed: rules/behaviour/read.ts readCard leaves every line from the first LEVEL line on in the card's words, so no band keyword is always on and the existing note ('the engine doesn't know part of this card yet …') covers them. Level up itself, the level counters' bands and sizes stay by hand: no deck card, and doing them exactly needs a level-band layer. Test: councilB11a '711.2: a leveler's level-band keywords are not always on…'. Commit 3ce1ded. |
| B14-14 | 702.124j | 4 | "Partner with" is a by-hand note: its enter trigger (search for the partner) could be done | agree | left by hand (said to the player) | Not done: no deck card has it, the note is right, and doing it exactly means a new keyword expansion (a targeted player's optional search by name with reveal and shuffle) in rules/engine/keywordAbilities.ts or the reader, which is not small. Where it would go: read 'Partner with N' as a triggered ability on enters with a 'target player' slot and a search for a card named N. |
| B02a-15 | 111.4 / 114.3 | 5 | Token and emblem names: no "Token" in an unnamed token's name, a doubled type line for two subtypes, a lower-case emblem name | not reviewed yet | open |  |
| B04-12 | 400.4a | 5 | An instant or sorcery card can be put onto the battlefield by an effect (no deck card) | not reviewed yet | open |  |
| B04-13 | 502.1 (703.4a) | 5 | A permanent with the phasing keyword never phases out, and nothing says so (no deck card) | not reviewed yet | open |  |
| B04-14 | 502.2 (703.4b) | 5 | Day and night are not tracked and daybound is accepted without a word (no deck card) | not reviewed yet | open |  |
| B04-15 | 401.4 | 5 | Brainstorm: the two cards go back in the order they were tapped, last on top, and the question does not say so | not reviewed yet | open |  |
| B04-16 | 602.5b (wording) | 5 | Sundial of the Infinite on another player's turn is refused with "activate only if turn" | not reviewed yet | open |  |
| B06-13 | 605.1a | 5 | An ability whose cost moves a card from the library is still treated as a mana ability | agree | fixed | rules/behaviour/read.ts (where the reader marks a mana ability): not when a cost mills or an effect mills, draws, searches or digs. Council records that set the flag by hand are unchanged (no deck card has such an ability). Test: __tests__/unit/rules/councilB06.test.ts, "an ability whose cost mills a card is not a mana ability: it uses the stack (605.1a)". Commit 04755a5. |
| B06-14 | 605.3a | 5 | Mana abilities are let through at any time, including one that says "Activate only as a sorcery"; the table isn't told | partly | fixed | rules/engine/timing.ts timingProblem: a mana ability with "activate only as a sorcery" is refused outside its controller's main phase with an empty stack. Mana abilities with no restriction stay free of timing (design). Test: __tests__/unit/rules/councilB06.test.ts, ""activate only as a sorcery" on a mana ability is enforced (602.5d)". Commit 04755a5. |
| B06-16 | 606.5 | 5 | An added loyalty cost (Carth-style) is not read and nothing says so at the activation | partly | left by hand (said to the player) | Open: no deck card. Needs a cost_change static for loyalty abilities read by rules/behaviour/read.ts and summed in Live.payCosts case 'loyalty' (reader work plus a new record field: not a few lines). |
| B06-17 | 601.3a | 5 | Void Winnower's "can't cast spells with even mana values" is not read and nothing is said | partly | left by hand (said to the player) | Open: no deck card. Needs a "can't cast" rule with a mana-value parity test in rules/engine/restrictions.ts castVerdict, judged after X is chosen, plus the reader sentence. |
| B09-17 | 614.10 | 5 | Nothing tells the table that a combat phase or draw step was skipped | agree | fixed | rules/engine/turn.ts advance(): a skipped upkeep, draw step or combat phase pushes '[player] skips this … (614.10)' like the untap step already did (a static 'skip your draw step' says it every turn). Test: 'a skipped combat phase is said to the table'. Commit e65011e. |
| B10-06 | 704.5p | 5 | A creature (or a Fortification on a creature) attached by hand stays attached | agree | fixed | rules/engine/run.ts settle() attachmentIllegal: a permanent that is a creature now (not an Aura, not bestowed) can't stay attached; a Fortification stays only on a land; both become 'unattach' through the existing 704.5n branch. Tests (__tests__/unit/rules/councilB10.test.ts): two tests under '704.5p, 704.5n, 704.5z'. Not done: the battle half of 704.5p, the 'neither Aura, Equipment nor Fortification' half, and an Aura that is also a creature (303.4d) stays as before. commit e7a4f23 (branch worktree-agent-a3cc24982c0bd720a). |
| B10-07 | 704.5z | 5 | Two Roles of one player on the same creature both stay | agree | fixed | rules/sba/commander.ts: attached Roles grouped by host and controller; in a group of two or more all but the newest (entry number) go to the graveyard. PROVEN with the engine running: test 'two Roles of one player on one creature: the older goes' casts them one after the other and fails when the check is switched off; added 'Roles of two players on one creature both stay'. Limit left: two Roles both put on the table before the engine was switched on have no entry numbers, the newest can't be told, and both stay without a word (the author's scene; a by-hand setup). commit e7a4f23 (branch worktree-agent-a3cc24982c0bd720a). |
| B10-08 | 704.5r | 5 | "Can't have more than N counters" is not enforced | agree | open | Not a few lines in the state-based actions: it needs the text reader (rules/behaviour/read.ts) to read the cap as a static, a new static kind in rules/behaviour/types.ts, and then the check in rules/sba/commander.ts. Left open; no deck card has such a line. Note that the made-up card gets no by-hand note either, so if a card with a cap is ever added to a deck this becomes a silent wrong board. |

## Rulings: where the author and the reviewer read it differently

The reviewer re-derived every finding from the rule text. These are the ones where the two did not simply agree; the council's decision follows the rule's own examples.

| Id | Rule | Reviewer said | Author's reading | Reviewer's reading and what decided it |
|---|---|---|---|---|
| B05-15 | 508.1c | partly | All five are unread; casting them shows the unknown-card note and every attack and block is then allowed. | True for the artifact creature with the two caps, the enchantment about fliers and the {X} tax enchantment; the other two had records already (already fixed on the base). What decides it: records.json on this branch. |
| B06-14 | 605.3a | partly | Both halves are faults: tapping for mana with no priority, and ignoring "activate only as a sorcery". | Only the written restriction is a fault to fix; tapping a land outside priority is the accepted by-hand design (rules/engine/timing.ts header) and stays. |
| B06-16 | 606.5 | partly | Nothing is said at all. | Nothing is said at the activation, but the card is announced as partly unknown when it enters, which is the table's convention for unread text. |
| B06-17 | 601.3a | partly | Nothing is said at all. | The unknown-part note is said as the card enters; nothing more at each cast. |
| B07-06 | 604.3 | partly | Both changeling and a */* card's defined power are ignored off the battlefield; severity 2. | Changeling: agreed and fixed. */*: the engine is not wrong in the direction of refusing a legal choice; it offers the card where the rule (604.3) would give it its defined power, so one of the two offers is an illegal choice the players must judge, with no note. Still a real gap, smaller than claimed. |
| B07-08 | 603.3c | partly | Both halves wrong. | First half already fixed by the B10 fixer's mode-list check; second half wrong as claimed. |
| B07-09 | 603.6b (613.1f) | partly | After the spree instant's first mode, a creature that enters later in the turn should not trigger either (603.6b). | Only creatures on the battlefield as the spell resolves lose their abilities (611.2c); a later one keeps its own. For the static forms (Auras, a global enchantment) 603.6b applies and a creature entering under them has no enter trigger. The test pins both. |
| B08-01 | 613.8a | partly | Every order gives the same board, including the pair where one effect makes nontoken creatures Forest lands and the other makes Forests creatures. | True for the 'each land is a Forest' pair (one-way dependency). For the creature-to-Forest pair with a real noncreature Forest on the battlefield (the author's scene has two) each depends on the other: a dependency loop, 613.8b last sentence, so timestamp order: the older Forest-namer covers only the real Forests, and the creatures made Forests afterwards are not Saprolings and keep their size. Without such a Forest it is one-way and the author's board is right. |
| B11a-08 | 709.4d | disagree | A fused split spell fires no cast triggers at all. | The scene was wrong, not the engine: in the author's loop the second cast (the white half, 'destroy target enchantment') was answered by the drain's first legal target, which was the watching enchantment itself (its controller's graveyard grows by two there). By the third cast nothing was left to trigger. What was true is cosmetic: the stack line of a fused spell read the first half's name. |
| B14-12 | 903.4f | partly | A bug to fix at tables of two or more seats: no mana, and say why. | The rule is as the author says, but the behaviour is a deliberate table choice (rules/engine/manaBoost.ts says so): the app lets a deck be saved and dealt without a commander marked, and such a player would otherwise find their identity lands dead with no rule-based way to fix it at the table. Kept as designed. |

## Still different or not implemented

Findings the council confirmed but did not fix (or fixed in part), and why. Findings found by the reviewers themselves are listed here too.

| Id | Rule | Sev | What | State | Why it is open / what is left |
|---|---|---|---|---|---|
| B02a-01 | 111.13 | 1 | A copy of a permanent spell that becomes a token is doubled by token doublers and fires "whenever you create a token" | not reviewed yet |  |
| B02a-02 | 111.4 / 111.9 | 1 | A token created with a name (Smaug, Boo) loses its creature type: the name is put where the subtype belongs | not reviewed yet |  |
| B02a-03 | 111.6 | 1 | A token going to the graveyard fires "whenever a creature card is put into a graveyard" | not reviewed yet |  |
| B02a-04 | 113.7a | 1 | An activated ability whose source left the battlefield uses the printed power, not the power it last had | not reviewed yet |  |
| B02a-05 | 113.6k | 1 | "When this card is put into a graveyard from anywhere" fires only from the battlefield | not reviewed yet |  |
| B02a-06 | 115.7 (603.2, 702.21a) | 1 | A spell moved onto a permanent by a retarget does not make it "become the target": no Goldspan Dragon Treasure, no ward | not reviewed yet |  |
| B02a-07 | 115.7d | 1 | Choosing new targets for a spell with two targets: naming one new creature removes the other target | not reviewed yet |  |
| B04-01 | 500.7 | 1 | After an extra turn taken by someone other than the player whose turn it was, the turn order carries on from the wrong seat: a player gets a second turn or loses one | not reviewed yet |  |
| B04-02 | 500.7 (with 800.4) | 1 | A departed player's queued extra turn makes another player's queued extra turn happen twice | not reviewed yet |  |
| B04-03 | 400.7a | 1 | Arena of Glory: the haste given to the creature spell never reaches the creature | not reviewed yet |  |
| B04-04 | 505.1b (500.8) | 1 | "At the beginning of your second main phase" fires again in a main phase added by an extra combat | not reviewed yet |  |
| B02a-08 | 115.7d / 115.3 / 115.7e | 2 | New targets are not checked against each other: "another target creature" can become the same creature, and one creature can be named twice | not reviewed yet |  |
| B02a-09 | 115.7f (601.2d, 603.3d) | 2 | Divided damage of a trigger is divided only at resolution, so it is not announced and a retarget changes the division | not reviewed yet |  |
| B02a-10 | 115.7a | 2 | "Change the target" lets the player keep the target when another legal target exists | not reviewed yet |  |
| B02a-11 | 116.3 | 2 | After turning a creature face up, priority goes to the active player when a "turned face up" trigger goes on the stack | not reviewed yet |  |
| B02a-12 | 117.3d (402.3 hidden hand) | 2 | Who gets a stop on an empty stack depends on their hidden cards, and everyone can see it | not reviewed yet |  |
| B02a-13 | 117.3d / 116.2b | 2 | Auto-pass passes for a player who could act: a face-down creature to turn up, an instant Adventure, a foretold or impulse-exiled instant | not reviewed yet |  |
| B04-05 | 511.3 (500.5a) | 2 | Creatures leave combat when the end of combat step begins: Reconnaissance has no target in that step | not reviewed yet |  |
| B04-06 | 406.3 | 2 | A card exiled face down that nobody may look at is shown to its owner | not reviewed yet |  |
| B04-07 | 514.1 (703.4n) | 2 | The cleanup discard answer is not checked: fewer cards, or none, are accepted | not reviewed yet |  |
| B04-08 | 400.7h (608.2d) | 2 | Conduit of Worlds: saying yes locks the player out of casting, and the card it was meant to cast can no longer be cast | not reviewed yet |  |
| B05-13 | 506.2 | 2 | A battle can never be attacked, and nothing says so | left by hand (said to the player) | Nothing added: the entry note from the B10 fix (rules/engine/run.ts, 'is a battle, and the engine doesn't run battles yet (310) — by hand: …') covers it. Doing it exactly needs the protector as a defending seat, defense counters as damage, and 704.5v-y: a design of its own, one deck card. |
| B05-14 | 508.1e | 2 | Banding is ignored without a word | left by hand (said to the player) | rules/engine/combat.ts declareAttackers / declareBlockers: a creature with banding that attacks or blocks adds the note '<name> has banding, which the engine doesn't run (702.22) — handle the band by hand: …' (it reaches the phones through the step's warnings). Test (__tests__/unit/rules/councilB05.test.ts): '702.22: a creature with banding attacks like any other, with a note that the band is handled by hand'. No deck card has banding. commit 5ec2cad. |
| B10-04 | 704.5v | 2 | Battles are plain permanents: no defense counters, no protector, nothing happens at 0 defense, and nothing is said | left by hand (said to the player) | Battles are not modelled (defense value on the card definition, counters on entry, protector, attacks and damage on it, 704.5v-y, the Siege trigger): well over the size limit, stays OPEN for the 310 block. Done: rules/engine/run.ts settle() batch: when a face-up battle enters, a note names it and says what to do by hand. The note can't state the number of counters (the table doesn't know the printed defense). Test (__tests__/unit/rules/councilB10.test.ts): '310: a battle entering is said to be by hand'. commit e7a4f23 (branch worktree-agent-a3cc24982c0bd720a). |
| B14-10 | 800.6 | 2 | The first mulligan is free at a two-player table too | open | Not changed, on purpose: the mulligan lives in the table core (game/core.ts case 'keep': mulligans - 1), which also runs with the rules engine off, where the board must stay as it was, and the mulligan bar says 'first mulligan is free' in hard-coded words (components/table/GoldfishTable.tsx). Many pods play the free mulligan one-on-one as a house rule (the author's own doubt). What is needed if the owner wants the book: in 'keep', subtract the free mulligan only when the table does not have exactly two seats (solo and three or more keep it), the same in the bar's words, and the two tests in __tests__/unit/game/core.test.ts ('first mulligan is free…', 'a single mulligan costs nothing') made three-seat or changed. |
| B02a-16 | 608.2d (met under 117.2e; outside this block) | 3 | A spell sentence "You may draw a card." is read as a plain draw: the player is not asked | not reviewed yet |  |
| B08-15 | 613.7m | 3 | Permanents entering together get timestamps in list order; no APNAP order, the player is not asked | open | Not changed: the place is rules/engine/run.ts (the 'entered' overlay event), which other fixers are editing tonight, and after B08-01 no deck pair depends on it. Needed: sort `arrived` by controller starting with the active player before the 'entered' event, and ask a player only when two of their arriving permanents have statics in the same layer. |
| B02a-14 | 111.10 / 111.9 / 111.11 / 111.2 | 4 | Token texts the reader leaves by hand though the engine can make the token | not reviewed yet |  |
| B04-09 | 725.1 | 4 | "End the turn" is a by-hand note (Sundial of the Infinite) | not reviewed yet |  |
| B04-10 | 401.5 | 4 | "Play with the top card of your library revealed" is a by-hand note though the table has the switch | not reviewed yet |  |
| B04-11 | 400.7h (608.2d) | 4 | Chandra, Torch of Defiance +1: "If you don't, 2 damage to each opponent" is left by hand, and the note shows even when the card was cast | not reviewed yet |  |
| B05-16 | 509.1d | 4 | A cost to block is only noted, never asked | left by hand (said to the player) | rules/engine/combat.ts blockProblem: the note now names the cost and what to do: '<source>: <creature> can't block unless {1} is paid — the engine doesn't ask for it (509.1d): pay it by hand as it blocks, or don't block'. Asking and charging it like the attack tax (the pay question and attackPayments in live.ts askAttackers, for each defending player) is more than a few lines and no deck card needs it: left open as severity 4. Test (__tests__/unit/rules/councilB05.test.ts): '509.1d: a cost to block is not asked: the note names the cost and says to pay it by hand'. commit 5ec2cad. |
| B09-16 | 614.1a | 4 | Deck cards whose replacement or prevention text is left by hand although the vocabulary can already say it | open | Done (rules/behaviour/read.ts, where replacement sentences and 'enters tapped' lines are read; commit 03d28a9; tests in __tests__/unit/rules/councilB09.test.ts, describe 'replacement effects the reader now reads from a card's words', with made-up sentences of the same shape): 'that much damage plus N' from a source you control, any or of a colour or card type, to an opponent or to an opponent and their permanents, noncombat when it says so (Tomik, Izzet Sparkmage; Mechanized Warfare; Spiked Corridor's second door); 'if [condition], this enters tapped' (Cave of the Frost Dragon, Hall of Storm Giants); 'enters tapped with N counters' (Baloth Prime). Pavel Chekov: see B09-10 (asked; the draw no longer happens when replaced; what it does instead is still by hand). STILL OPEN, with what each needs: Hawkeye, Young Avenger (plus X where X is its power: `plus` on a multiply is a number; needs an Amount there, read in stepOf); Peregrin Took, Stridehangar Automaton, Draconic Visitor, Academy Manufactor (token replacements that ADD tokens of another kind: a new 'also create' form in replaceEvents token_create, about 25 lines plus the reader); Pyrewood Gearhulk (a turn-long 'damage can't be prevented' flag in the overlay, read where modifyDamage computes `unpreventable`); Kalain, Reclusive Painter (counters per Treasure mana spent on the entering creature); Myojin of Roaring Blades (enters with a counter only if cast from hand: a condition on enters_with_counters); Whip of Erebos and Chandra, Acolyte of Flame ('if it would leave the battlefield / be put into your graveyard, exile it instead' as a rider on one object: the overlay's exile_instead effect covers dying only). |
| B11a-21 | 711.2 | 4 | Leveler (no deck card): level keywords are on from the start, level up can't be used | left by hand (said to the player) | The silent wrong part is fixed: rules/behaviour/read.ts readCard leaves every line from the first LEVEL line on in the card's words, so no band keyword is always on and the existing note ('the engine doesn't know part of this card yet …') covers them. Level up itself, the level counters' bands and sizes stay by hand: no deck card, and doing them exactly needs a level-band layer. Test: councilB11a '711.2: a leveler's level-band keywords are not always on…'. Commit 3ce1ded. |
| B14-14 | 702.124j | 4 | "Partner with" is a by-hand note: its enter trigger (search for the partner) could be done | left by hand (said to the player) | Not done: no deck card has it, the note is right, and doing it exactly means a new keyword expansion (a targeted player's optional search by name with reveal and shuffle) in rules/engine/keywordAbilities.ts or the reader, which is not small. Where it would go: read 'Partner with N' as a triggered ability on enters with a 'target player' slot and a search for a card named N. |
| B02a-15 | 111.4 / 114.3 | 5 | Token and emblem names: no "Token" in an unnamed token's name, a doubled type line for two subtypes, a lower-case emblem name | not reviewed yet |  |
| B04-12 | 400.4a | 5 | An instant or sorcery card can be put onto the battlefield by an effect (no deck card) | not reviewed yet |  |
| B04-13 | 502.1 (703.4a) | 5 | A permanent with the phasing keyword never phases out, and nothing says so (no deck card) | not reviewed yet |  |
| B04-14 | 502.2 (703.4b) | 5 | Day and night are not tracked and daybound is accepted without a word (no deck card) | not reviewed yet |  |
| B04-15 | 401.4 | 5 | Brainstorm: the two cards go back in the order they were tapped, last on top, and the question does not say so | not reviewed yet |  |
| B04-16 | 602.5b (wording) | 5 | Sundial of the Infinite on another player's turn is refused with "activate only if turn" | not reviewed yet |  |
| B06-16 | 606.5 | 5 | An added loyalty cost (Carth-style) is not read and nothing says so at the activation | left by hand (said to the player) | Open: no deck card. Needs a cost_change static for loyalty abilities read by rules/behaviour/read.ts and summed in Live.payCosts case 'loyalty' (reader work plus a new record field: not a few lines). |
| B06-17 | 601.3a | 5 | Void Winnower's "can't cast spells with even mana values" is not read and nothing is said | left by hand (said to the player) | Open: no deck card. Needs a "can't cast" rule with a mana-value parity test in rules/engine/restrictions.ts castVerdict, judged after X is chosen, plus the reader sentence. |
| B10-08 | 704.5r | 5 | "Can't have more than N counters" is not enforced | open | Not a few lines in the state-based actions: it needs the text reader (rules/behaviour/read.ts) to read the cap as a static, a new static kind in rules/behaviour/types.ts, and then the check in rules/sba/commander.ts. Left open; no deck card has such a line. Note that the made-up card gets no by-hand note either, so if a card with a cap is ever added to a deck this becomes a silent wrong board. |
| B06-extra-order-memory |  | | Handed over from the B09 fixer: 616.1 lets the affected player order the effects each time, but asking on every counter with the same two effects is noise. The order chosen is now remembered. | fixed | rules/engine/replace.ts ordered(): for counters on permanents and on players, the order a player chose for a set of effects (the same source permanents) on the same kind of counter is kept in the overlay (rules/state/overlay.ts orderChoice, event order_choice) and reused for the rest of the game; the first time a note says the order is remembered and that the engine asks again when the effects change; a different set of effects is asked about again (one remembered set per kind of counter and player). There is no existing way to reset it, so none was added. docs/ENGINE_HANDOFF.md open item 5 updated. Test: __tests__/unit/rules/councilB06.test.ts, "asked once, reused for the same effects, asked again when the set of effects changes". Commit 04755a5. |
| B10-10 |  | | The author's side remark. 104.2a: a player wins at once when all opponents have left; 104.1: the game ends at once when a player wins. Read rules/engine/live.ts rulesStep: 'The game is over' was returned only when EVERY player had lost, so after one of two players lost the survivor could go on casting and passing. (settle() already stops triggers in that case.) | fixed | rules/engine/live.ts rulesStep: at a table of two or more, actions other than manual moves and start are refused with 'The game is over' when at most one player has not lost; a solo table is unchanged (only when its player lost). ANALYSED the one test it broke (liveNewDecksGods2 'the reflexive trigger targets a player and mills…'): no seat was marked lost on purpose. The test's last step passed priority until any question; its creature can't attack and was alone, so no attack was asked and the passes ran through turns 2 and 3 into turn 4, where the milled seat drew from an empty library and really lost (704.5b). The old engine went on past the end of the game, so the final assertion was not looking at turn 1's attack at all. The guard was right and the test table was wrong: a second creature was added so the attack is asked on turn 1, and the assertion now pins turn 1 and that only the other creature is offered. Tests (__tests__/unit/rules/councilB10.test.ts): '104.2a: …' two tests (two players: refused; three players: two go on). commit e7a4f23 (branch worktree-agent-a3cc24982c0bd720a). |
| B14-note-104.4a |  | | 104.4a: when all remaining players lose at once the game is a draw. settle already notes 'The game is a draw: everyone lost at once (104.4a)' (rules/engine/run.ts, end of settle); the author's script shows it. | fixed | Nothing to add. |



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

Checked. Subrules: 75 C, 15 D, 16 NH, 11 NA, 18 DEF, 14 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 111 | Tokens | rules/stack/resolve.ts (create_token, mintTokens, token copies), rules/engine/tokens.ts (predefined tokens), game/core.ts (token_create; a token leaving stops existing), rules/engine/replace.ts (multipliers) | mixed | 34/35 (18 C, 4 D, 11 NH, 1 DEF, 1 U) | Ran creation, ownership, every predefined token, copies, and tokens leaving by every route (none comes back, triggers fire first). Differs: a copy of a permanent spell is doubled as if created; named tokens (Smaug, Boo) lose their creature type; a token counts as a "card" for graveyard triggers. Walker, Incubator, Roles and some token wordings are honest by-hand notes. |
| 112 | Spells | rules/stack/stack.ts, rules/engine/live.ts (cast) | mixed | 3/7 (3 C, 4 U) | Spells go on the stack, resolve, are countered or fizzle; controller is the caster. Copies are B11a's (707.10). Casting a copy of a card, and effects that change a permanent spell, were not reached. |
| 113 | Abilities | rules/engine/live.ts (activate: zone check), rules/engine/keywordAbilities.ts, rules/stack/triggers.ts (listeners), rules/stack/resolve.ts (last-known values), rules/engine/statics.ts | mixed | 37/41 (16 C, 3 D, 3 NH, 4 NA, 11 DEF, 4 U) | Abilities from the hand (cycling), graveyard (Multani, Nether Traitor), command zone (The Ur-Dragon, emblems) and "can't be countered" on the stack work. Differs: an activated ability forgets its source's last-known power; a self "put into a graveyard from anywhere" trigger works only from the battlefield. "Loses flying" and "can't have" are by-hand notes. |
| 114 | Emblems | rules/stack/resolve.ts (emblem effect), token:custom defs in the command zone | conforms | 5/5 (5 C) | Chandra, Torch of Defiance: the emblem sits in the command zone, is its maker's, has no colour, survives "destroy all permanents" and keeps triggering after Chandra is gone. |
| 115 | Targets | rules/stack/resolve.ts (targetLegal, newTargetsFor, change_targets), rules/engine/protection.ts, rules/engine/live.ts (target questions) | differs | 21/26 (14 C, 6 D, 1 DEF, 5 U) | Choosing targets, any target, zero targets, self-target, hexproof / shroud / protection / ward at cast and at resolution conform. Retargeting differs five ways: no "becomes the target" (Goldspan Dragon, ward); a two-target slot can shrink; "another target" and repeats unchecked; a trigger's division is made at resolution; "change the target" may be declined. |
| 116 | Special Actions | rules/engine/live.ts (playLand, turnFaceUp, unlock, foretell in activate), rules/engine/timing.ts | mixed | 15/15 (5 C, 1 D, 2 NH, 6 NA, 1 DEF) | Land, turn face up, foretell and unlock are special actions with the right timing and no stack. After a face-up with a trigger, priority goes to the active player (differs). Suspend and plot are by-hand notes; pay-to-ignore, companion, planar die: no deck card. |
| 117 | Timing and Priority | rules/stack/stack.ts (priority, passes), rules/engine/live.ts (skipIdle, stopsHere, autoPass, hold), rules/engine/autopass.ts (canAct), rules/engine/timing.ts | mixed | 20/20 (14 C, 1 D, 1 NA, 4 DEF) | Four seats: caster keeps priority, passes go in turn order, all pass → resolve, active player after a resolution, nothing while a question is open; timing refusals quote the rule. Differs in the empty-stack shortcut: the stop depends on hidden cards and is public, and it misses face-down creatures, instant Adventures and instants playable from exile. |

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

Checked. Subrules: 81 C, 11 D, 4 NS, 11 NH, 8 L, 22 NA, 20 DEF, 17 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 400 | General | game/core.ts moveOne, resetForZoneChange; rules/engine/replace.ts destination; rules/stack/resolve.ts (return_from_graveyard, grant); rules/engine/live.ts manaSpentTriggers | mixed | 22/29 (8 C, 2 D, 1 NH, 7 NA, 4 DEF, 7 U) | Owner zones, new-object rule after a flicker, Toph, Rancor, Blink run and right. Wrong: Arena of Glory's haste never reaches the creature (400.7a), an instant can be put onto the battlefield by a made-up effect (400.4a); Chandra / Conduit of Worlds "if you do / don't" by hand (400.7h). |
| 401 | Library | game/core.ts (library moves, placeLibraryBatch), game/view.ts; rules/stack/resolve.ts (order_library, put on library) | mixed | 7/7 (5 C, 2 NH) | Libraries hidden and countable, Ponder asks the order, Ilharg third-from-top right. Oracle of Mul Daya's revealed top card is a by-hand note; Brainstorm's order is the pick order, unsaid. |
| 402 | Hand | rules/engine/turn.ts maxHandSize, advance (cleanup); game/view.ts | conforms | 3/3 (2 C, 1 DEF) | Maximum hand size asked at cleanup for the active player only; hands hidden but countable. (Answer check: 514.1.) |
| 403 | Battlefield | game/core.ts; rules/engine/objects.ts; rules/state/overlay.ts entered | conforms | 5/5 (2 C, 3 DEF) | Effects look at the battlefield by default; a re-entering card is a new permanent (flicker scene). |
| 404 | Graveyard | game/core.ts moveOne | conforms | 3/3 (2 C, 1 NA) | Cards go to their owner's graveyard in event order; order of simultaneous cards is not asked (no deck card reads it). |
| 405 | Stack | rules/stack/stack.ts; rules/engine/live.ts pass, resolveTop | mixed | 13/14 (10 C, 1 D, 2 DEF, 1 U) | Last in first out, both pass to resolve, mana abilities / land plays / turn-based actions off the stack: run and right. Conceding (405.6g) is B14-09. |
| 406 | Exile | game/view.ts visibility; rules/stack/resolve.ts exile (faceDown); overlay linked exiles | mixed | 6/10 (3 C, 1 D, 2 DEF, 4 U) | Exile and "exiled with" (Valakut Exploration) right; hideaway visibility right. A card exiled face down that nobody may look at is shown to its owner (Connecting the Dots, Necropotence). |
| 407 | Ante | — | not applicable | 4/4 (4 NA) | Ante is not played. |
| 408 | Command | game/core.ts (command zone, emblems) | conforms | 3/3 (2 C, 1 DEF) | Command zone holds commanders and emblems (code; rule 903 was B14's). |
| 500 | General | rules/engine/turn.ts advance; rules/engine/live.ts nextStep (mana pools); rules/state/overlay.ts extra_turn, ends() | mixed | 15/15 (7 C, 3 D, 1 NH, 2 NA, 2 DEF) | Step order, priority, mana emptying, skipped steps right. Extra turns: order after an extra turn taken by another player is wrong, and a departed player's queued turn doubles another; extra main phase counts as "second" again; combat effects end one step early. |
| 501 | Beginning Phase | rules/engine/turn.ts | conforms | 1/1 (1 C) | Untap, upkeep, draw. |
| 502 | Untap Step | rules/engine/turn.ts advance (untap); rules/engine/replace.ts (untap_all); rules/engine/restrictions.ts untapDuring | mixed | 5/5 (2 C, 2 NS, 1 NA) | Phase in then untap, "doesn't untap", stun counters, exert, Drumbellower, triggers held for upkeep: run and right. The phasing keyword's phase-out and day/night are silently missing (no deck card has either). |
| 503 | Upkeep Step | rules/engine/live.ts nextStep (held triggers) | conforms | 3/3 (2 C, 1 NA) | Upkeep and untap-step triggers go on the stack together, then priority. |
| 504 | Draw Step | rules/engine/turn.ts advance (draw) | conforms | 2/2 (2 C) | Draw first, then draw-step triggers and priority; empty library loses. |
| 505 | Main Phase | rules/engine/timing.ts timingProblem, landsLeft; rules/engine/live.ts playLand; rules/engine/run.ts settle (Saga lore) | mixed | 10/10 (7 C, 1 D, 2 NA) | Land plays (once, own turn, empty stack, extra drops, graveyard / library / exile with permission, land face of a modal card), sorcery timing and the Saga counter run and right. "Second main phase" triggers fire again in an added main phase. |
| 511 | End of Combat Step | rules/engine/turn.ts advance (end_of_combat); rules/state/overlay.ts end_combat | mixed | 3/3 (2 C, 1 D) | "At end of combat" triggers right (Wall of Junk). Creatures stop being in combat as the step begins instead of when it ends: Reconnaissance has no target in that step. |
| 512 | Ending Phase | rules/engine/turn.ts | conforms | 1/1 (1 C) | End step, cleanup. |
| 513 | End Step | rules/engine/turn.ts; rules/stack/triggers.ts (step triggers, delayed) | conforms | 3/3 (2 C, 1 DEF) | End-step triggers; a permanent entering or a delayed trigger made during the end step waits for the next turn's (made-up flash creature, Sneak Attack). |
| 514 | Cleanup Step | rules/engine/turn.ts advance (cleanup); rules/engine/live.ts nextStep (cleanupAgain), answer | mixed | 4/4 (3 C, 1 D) | Discard to hand size, damage and until-end-of-turn ending together, priority and a second cleanup step after triggers: run and right. The discard answer is not checked (fewer cards accepted). |
| 703 | Turn-Based Actions | rules/engine/turn.ts advance, startNextStep; rules/engine/run.ts settle | mixed | 20/20 (10 C, 1 D, 2 NS, 3 NA, 4 DEF) | Each turn-based action happens at its step, off the stack, before state-based actions and triggers. Missing: phasing-out and day/night (no deck card); cleanup discard answer unchecked. |
| 725 | Ending Turns and Phases | rules/stack/resolve.ts end_combat; rules/engine/turn.ts advance (combatEnded); rules/behaviour/read.ts (end the turn unread) | mixed | 14/15 (7 C, 7 NH, 1 U) | Ending the combat phase (Merciful Mandate) run and right. Ending the turn (Sundial of the Infinite) is an honest by-hand note. |
| 733 | Taking Shortcuts | rules/engine/autopass.ts canAct; rules/engine/live.ts skipIdle, stopsHere, hold, advance; components/table/RulesPanel.tsx TurnButtons | not applicable | 8/12 (7 L, 1 NA, 4 U) | Left to the table's three shortcuts (auto-pass, Hold, End turn), each said on its button or in a note. Loops not checked. |
| 734 | Handling Illegal Actions | rules/engine/live.ts rulesStep (errors); hooks/useRulesEngine.ts (undo) | conforms | 2/2 (1 C, 1 L) | Illegal actions are refused with the rule and nothing changes; reversing is the Undo button and moves by hand. |

### B05 — Combat (506–510) and attack multiple players (802)

Checked. Subrules: 63 C, 14 D, 3 NS, 6 NH, 23 NA, 4 DEF.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 506 | Combat Phase | rules/engine/combat.ts (attackCheck, attackTargets, damagePlan), rules/state/overlay.ts (leave_combat, pruneOverlay, forgetObjects), rules/stack/resolve.ts (tokensEnterAttacking, toBattlefield), rules/engine/conditions.ts (before_attackers, during_combat) | mixed | 29/29 (11 C, 3 D, 1 NS, 13 NA, 1 DEF) | Removal from combat run nine ways: leaving, phasing, Reconnaissance work; a control change never removes (attacker, blocker, attacked planeswalker), and a removed attacker is still hit by its old blocker. Battles can't be attacked; a non-attacking player's "attacking" token joins combat. |
| 507 | Beginning of Combat Step | rules/engine/turn.ts advance, rules/engine/live.ts skipIdle | conforms | 2/2 (1 C, 1 NA) | Both players got priority at beginning of combat; no defender is chosen under 802. |
| 508 | Declare Attackers Step | rules/engine/combat.ts (attackCheck, attackRequirements, unmetAttackRequirements, declareAttackers, legalAttack), rules/engine/live.ts askAttackers, rules/stack/triggers.ts | mixed | 39/39 (24 C, 5 D, 2 NS, 2 NH, 4 NA, 2 DEF) | Who may attack, goad with a tax, costs, reselecting: right. The rule's own 508.1d example is accepted wrong; "attack you" counts a planeswalker (tax, triggers); "attack a player" fires for a planeswalker-only attack; a card put attacking can't pick a planeswalker; banding and battles silent. |
| 509 | Declare Blockers Step | rules/engine/combat.ts (pairProblem, wholeProblems, blockRequirements, bestBlocks, declareBlockers, legalBlocks), rules/engine/live.ts askBlockers | mixed | 23/23 (12 C, 2 D, 4 NH, 4 NA, 1 DEF) | The 509.1c example, lure, menace, landwalk right. "Whenever … blocks" fires per attacker blocked; a two-blocker is let off one of two "must be blocked"; costs to block only noted. |
| 510 | Combat Damage Step | rules/engine/combat.ts (damagePlan, combatDamage, dealDamage), rules/engine/live.ts (askDamage, nextStep AUTO_PASS/autoPass) | mixed | 10/10 (7 C, 3 D) | Assignment (the 510.1c example, trample across attackers, exact totals) right. Nobody gets priority in the combat damage step, raised hand or not; a blocker still hits an attacker removed from combat. |
| 802 | Attack Multiple Players Option | rules/engine/combat.ts (defendersOf, defendingSeat), rules/engine/live.ts askBlockers | mixed | 10/10 (8 C, 1 D, 1 NA) | The 802.2a example and cross-player restrictions right; defenders declare blocks in attack-declaration order, not turn order. |

### B06 — Casting, activating, mana abilities, loyalty, linked abilities

Checked. Subrules: 35 C, 10 D, 2 NS, 6 NH, 2 L, 2 NA, 9 DEF, 24 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 601 | Casting Spells | rules/engine/live.ts Live.cast, requireTargets, askTargets, answer (targets), payMana, payCosts, permissionFor; rules/engine/costs.ts spellCost; rules/engine/altCosts.ts altCosts; rules/engine/timing.ts timingProblem, hasFlash; rules/engine/restrictions.ts castVerdict; rules/stack/resolve.ts targetSlots; hooks/useRulesEngine.ts cardActions | mixed | 24/27 (8 C, 7 D, 1 NS, 6 NH, 1 L, 1 DEF, 3 U) | Order of choices, timing, prohibitions, reversal of an illegal cast, tax/increase/reduction order and locked-in cost all hold. Faults: target answers unchecked, targets after costs, effect-cast spells skip additional costs, a from-graveyard cost increase ignored, Cast offered from graveyard/exile with no permission. |
| 602 | Activating Activated Abilities | rules/engine/live.ts Live.activate, payCosts; rules/engine/timing.ts timingProblem, activationProblem, activationKey; rules/engine/restrictions.ts activateVerdict | mixed | 14/19 (10 C, 1 D, 3 DEF, 5 U) | Controller only, sorcery timing, once each turn (kept across a control change), summoning sickness on {T}/{Q}, abilities from hand and graveyard, source-independent abilities, reversal of illegal activations: all as the rules say. Only the shared target faults of 601.2c differ. |
| 605 | Mana Abilities | rules/engine/live.ts Live.activate (isManaAbility branch), tapSources, flushFlex; rules/engine/manaBoost.ts manaFromTapping, isManaTrigger, restOfManaAbility; rules/engine/timing.ts timingProblem; rules/behaviour/read.ts (isManaAbility) | mixed | 13/13 (9 C, 1 D, 1 L, 1 NA, 1 DEF) | Mana abilities skip the stack, triggered ones resolve at once inside a payment, targeted or loyalty mana uses the stack. Looser than the rule on purpose: any time, no priority needed; a sorcery-only mana ability and a library-moving cost are not held back (made-up cards only). |
| 606 | Loyalty Abilities | rules/engine/timing.ts timingProblem, loyaltyUsedThisTurn, loyaltyAllowance; rules/engine/live.ts Live.activate, payCosts (loyalty) | conforms | 6/6 (4 C, 1 NS, 1 DEF) | Chandra, Torch of Defiance: once a turn per planeswalker, main phase with empty stack, cost paid on activation, a minus beyond the loyalty refused. An added loyalty cost (Carth-like, no deck card) is not read. |
| 607 | Linked Abilities | rules/state/overlay.ts exiledWith; game/types.ts CardInstance.chosen; rules/engine/replace.ts (as_enters_choose, enters_as_copy); rules/engine/statics.ts | mixed | 9/25 (4 C, 1 D, 1 NA, 3 DEF, 16 U) | Two Cemetery Prowlers and two Heraldic Banners each keep their own exiled cards / chosen colour. A permanent entering as a copy of one with an as-enters choice is not asked. Most other kinds of linked pair were not reached. |

### B07 — Triggered and static abilities, resolving, effects, one-shot effects

Checked. Subrules: 51 C, 11 D, 3 NH, 18 NA, 8 DEF, 13 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 603 | Handling Triggered Abilities | rules/stack/triggers.ts (detectTriggers, matches, LOOKS_BACK), rules/engine/run.ts (settle, detectAndRemember, delayedMatches), rules/stack/stack.ts (trigger, order_triggers, flushTriggers), rules/stack/resolve.ts (reflexive, condition) | mixed | 43/47 (25 C, 4 D, 2 NH, 10 NA, 2 DEF, 4 U) | About 30 scenes with deck and made-up cards. APNAP order, intervening if, may/unless, simultaneous entry, look-back deaths, delayed triggers and timing conform. Wrong: reflexive "that creature's power" (B07-01), counters given on entering (B07-05), Aura returning itself (B07-07), modal trigger mode check (B07-08); no state triggers (by-hand note). |
| 604 | Handling Static Abilities | rules/engine/statics.ts, characteristics.ts, objects.ts (objInfo off the battlefield), restrictions.ts | mixed | 7/8 (4 C, 1 D, 2 DEF, 1 U) | Lord bonus, moved Equipment, "can't be countered" on the stack conform. Characteristic-defining abilities do not work in graveyards and libraries (changeling, */*): B07-06. |
| 608 | Resolving Spells and Abilities | rules/stack/resolve.ts (resolveItem, targetLegal, may/ifDo), rules/engine/live.ts (resolution, cast during resolution, dash) | mixed | 20/24 (13 C, 4 D, 3 NA, 4 U) | Fizzle, partial fizzle, order of instructions, cascade, last-known power, graveyard as the last step, copies of permanent spells conform. Wrong: a flickered target is still hit (B07-02); "you may X. If you do" pays off without X (B07-03). |
| 609 | Effects | rules/stack/resolve.ts, rules/engine/shields.ts, rules/engine/live.ts (anyManaType) | conforms | 9/12 (6 C, 3 DEF, 3 U) | As much as possible (discard, mill, sacrifice), Grenzo's any-colour mana, Deflecting Palm's source choice all conform in scenes. 609.4a, 609.7b–c not reached. |
| 610 | One-Shot Effects | rules/stack/resolve.ts (exile … until source_leaves), rules/engine/run.ts (delayed triggers) | differs | 12/13 (3 C, 2 D, 1 NH, 5 NA, 1 DEF, 1 U) | Banishing Light / Grasp of Fate: nothing exiled when the source left first (right); the return goes on the stack as a trigger instead of happening at once (B07-04). "Phase out until" is unparsed (no deck card). |

### B08 — Continuous effects, text-changing, layers

Checked. Subrules: 24 C, 19 D, 5 NH, 13 NA, 4 DEF.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 611 | Continuous Effects | rules/state/overlay.ts (Pump, Continuous, ends, pruneOverlay), rules/stack/resolve.ts (pump / grant / becomes / gain_control / rule), rules/engine/statics.ts activeStatics | mixed | 13/13 (5 C, 3 D, 2 NH, 3 DEF) | Ran durations (3 seats), lock-in vs statics, Master Thief, Yedora's "it's a Forest land", statics as a permanent enters. Differs: mass "can't block this turn" is locked to the creatures present; "as long as you control this" ignores a control change; a colour-dependent static misses colour changes. |
| 612 | Text-Changing Effects | rules/engine/characteristics.ts (no layer 3; `becomes.name`), rules/behaviour/read.ts | not implemented | 11/11 (1 C, 1 NH, 8 NA, 1 DEF) | No deck card changes text; a made-up one gets an honest by-hand note. Setting a name works for The Irencrag; Witness Protection is a by-hand note. |
| 613 | Interaction of Continuous Effects | rules/engine/characteristics.ts compute, rules/engine/statics.ts (activeStatics, timestampOf, withGrantedAbilities), rules/state/overlay.ts (entered, effects, pumps), rules/engine/conditions.ts evalAmount | mixed | 41/41 (18 C, 16 D, 2 NH, 5 NA) | Layers 1, 2, 4–7c and timestamps between statics and resolved effects conform in 20 scenes. Differs: no dependencies (Life and Limb / Ambush Commander / Song of the Dryads with Yavimaya, Ashaya), no new timestamp on attach / face-up, counts and colour filters inside the layers use printed values, The Wondrous Wasp only strips keywords, lost CDA leaves no P/T, changeling lost with abilities. Switching (7d) and text (3) are honest notes. |

### B09 — Replacement and prevention effects and their interaction

Checked. Subrules: 36 C, 9 D, 1 NS, 2 NH, 4 NA, 6 DEF, 2 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 614 | Replacement Effects | rules/engine/replace.ts replaceEvents / destination / entryEvents; rules/engine/run.ts settle (regenerate, umbraArmor, "can't" filters, face-up counters); rules/engine/turn.ts skips; rules/stack/resolve.ts (skip, regenerate, exile_if_dies); rules/sba/commander.ts (903.9a) and destination (903.9b) | mixed | 34/36 (21 C, 4 D, 1 NS, 2 NH, 2 NA, 4 DEF, 2 U) | Ran 12 scripts with deck cards and made-up cards. Most of 614 conforms (instead, skip step, regeneration, enters with/as, once per event, self-replacement, can't). Wrong: copies miss the copied card's enter effects, "permanents enter tapped" taps itself, life paid when it can't be, skip-a-turn ignored, by-hand draw replacement loses on an empty library, finality counters ignored. |
| 615 | Prevention Effects | rules/engine/replace.ts modifyDamage; rules/engine/shields.ts shieldEvents; rules/stack/resolve.ts prevent_damage; rules/engine/combat.ts (damage plan, used shields); rules/engine/protection.ts | mixed | 15/15 (11 C, 1 D, 1 NA, 2 DEF) | Ran Fog, Inkshield, Deflecting Palm, Gisela, Questing Beast and made-up shields in combat and with spells. Conforms except the order of a numbered shield against doublers (made-up only) and the order of shields with follow-ups against partial prevention. |
| 616 | Interaction of Replacement and/or Prevention Effects | rules/engine/replace.ts ordered() (picks an order, never asks), destination() (first effect found), entryEvents (own then others), modifyDamage (steps, then numbered and follow-up shields last) | differs | 9/9 (4 C, 4 D, 1 NA) | The affected player is never asked. For counters/tokens/damage the engine picks an order and says so; that pick is wrong for unwanted counters. For zone changes it applies the first effect on the table with no note; for draws only one replacement. Self-replacement first, nested events and newly applicable effects conform. |

### B10 — Additional rules general, state-based actions, coins, dice

Checked. Subrules: 38 C, 4 D, 8 NS, 18 NH, 15 NA, 11 DEF, 3 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 700 | General | rules/engine/live.ts cast() + unavailableModes() + trigger modes (modal); rules/engine/objects.ts fitsObject (historic, modified, outlaw); rules/engine/conditions.ts (devotion, party); rules/stack/triggers.ts | mixed | 33/36 (16 C, 1 D, 1 NS, 9 NH, 1 NA, 5 DEF, 3 U) | Modal spells, dies, devotion, historic, party, modified, descended, outlaw run with deck cards: conform. Mode lists are not checked when they come as the action or a trigger answer (B10-03); "Equip worthy" cannot be activated (B10-09); piles and several no-deck-card terms are by hand. |
| 704 | State-Based Actions | rules/engine/run.ts settle() (the check loop); rules/sba/commander.ts checkCommanderStateBasedActions(); rules/state/overlay.ts (damage, deathtouch, entered) | mixed | 40/40 (19 C, 3 D, 7 NS, 2 NH, 4 NA, 5 DEF) | 60+ scenes: players, tokens, copies, toughness, damage, loyalty, legend, Auras, Equipment, Sagas, commander damage and return, cleanup, resolution all conform. Wrong: last known information inside one check (B10-01), the deathtouch mark outliving the check (B10-02), world-rule tie (B10-05); battles, Roles, counter caps and attached creatures are not handled (B10-04, -06, -07, -08). |
| 705 | Flipping a Coin | none (rules/behaviour/read.ts does not read coin flips) | not implemented | 3/3 (2 NH, 1 NA) | No deck card flips a coin. A made-up card is left by hand with a note. |
| 706 | Rolling a Die | rules/stack/resolve.ts roll question; rules/engine/live.ts answer check | mixed | 18/18 (3 C, 5 NH, 9 NA, 1 DEF) | Ancient Copper Dragon: d20 asked, out-of-range answers refused, result used. Modifiers, results tables, rerolls: no deck card, made-up cards left by hand with a note. |

### B11a — Copying, face-down, split, flip, leveler, double-faced

Checked. Subrules: 53 C, 13 D, 5 NS, 2 NH, 19 NA, 24 DEF, 4 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 707 | Copying Objects | rules/engine/replace.ts entryEvents (enters_as_copy, 614.12); game/core.ts become_copy / copy (token copies); rules/engine/characteristics.ts (copyOf, copy exceptions, layer 1); rules/stack/resolve.ts becomes+copyOf, copy_spell, create_token copyOf; rules/stack/stack.ts copy of an item; rules/engine/live.ts (707.10c new targets, 707.10f token); rules/engine/turn.ts (copy ends) | mixed | 29/33 (13 C, 5 D, 9 NA, 2 DEF, 4 U) | 11 scripts, deck cards (Cursed Mirror, Mirrormade, Sakashima's Student, Mockingbird, Estrid's Invocation, Double Major, Reverberate, Strionic Resonator, Scion, Shifting Woodland) and made-up ones. Copiable values, copy of a copy, exceptions, as-enters choices and spell copies conform. Wrong: copies of a back face, a copy of an Aura entering, gained abilities, Mockingbird, a 1/1 exception over a defining ability, an Aura spell copy. |
| 708 | Face-Down Spells and Permanents | rules/engine/live.ts castFaceDown / turnFaceUp; rules/engine/faceDown.ts faceUpCost; game/faceDown.ts (public names); game/view.ts (per-seat redaction); game/describe.ts (log lines); rules/engine/objects.ts objInfo; rules/engine/characteristics.ts | mixed | 14/14 (10 C, 1 D, 1 NS, 1 NA, 1 DEF) | 9 scripts with Den Protector, Hooded Hydra, Pyrotechnic Performer, Whisperwood Elemental, Hide in Plain Sight, Yedora, Obscuring Aether, Bayek, Ugin, Mosswort Bridge. Casting, the 2/2, turning up, manifest, cloak and hiding conform. Wrong: no reveal when a face-down card goes to hand, library or leaves with its owner; a log line names a face-down commander. |
| 709 | Split Cards | rules/engine/halves.ts; rules/engine/live.ts cast (half, fuse, aftermath, Rooms), unlock; rules/stack/resolve.ts spell characteristics; rules/stack/triggers.ts cast events; rules/engine/objects.ts objInfo | mixed | 22/22 (11 C, 3 D, 1 NH, 4 NA, 3 DEF) | 4 scripts with Wear // Tear, Dusk // Dawn, Restricted Office // Lecture Hall, Entity Tracker. Halves, fuse, aftermath exile, doors and unlocking conform. Wrong: cast triggers see both halves' colours for one half and nothing for a fused spell; a Room keeps the locked door's name, cost and colour; the non-aftermath half is castable from the graveyard. |
| 710 | Flip Cards | none (no flipped state on the table) | not applicable | 8/8 (1 NH, 3 NA, 4 DEF) | No deck card is a flip card. A made-up one gets an honest "flip this — do it by hand" note. |
| 711 | Leveler Cards | rules/behaviour/read.ts (LEVEL lines unparsed) | not applicable | 9/9 (1 C, 4 NS, 4 DEF) | No deck card is a leveler. A made-up one: a note for the LEVEL lines, but its level keywords are on from level 0 and level up can't be activated (B11a-21). |
| 712 | Double-Faced Cards | game/core.ts transform, faceIndex; rules/engine/live.ts cast (info.face, 712.8), play_land (face); rules/engine/halves.ts isModalDfc; rules/engine/objects.ts objInfo (face name/type, card-level colours and mana value); rules/stack/resolve.ts (return transformed) | mixed | 34/34 (18 C, 4 D, 2 NA, 10 DEF) | 4 scripts with Heliod, Ojer Taq, Westvale Abbey, Etali, Glasspool Mimic // Shore, Esika // The Prismatic Bridge, Dorothea. Front-only off the battlefield, transforming, back-face casting, land faces, disturb conform. Wrong: back faces keep the front's colours (and a modal back the front's mana value); a non-double-faced copy "returns transformed"; an effect can turn a double-faced permanent face down. |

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

Checked. Subrules: 20 C, 11 D, 2 NH, 250 NA, 9 DEF, 1 U.

| Rule | Title | Engine | Status | Subrules checked | What was run, what was found |
|---|---|---|---|---|---|
| 800 | General | rules/engine/run.ts (leaveGame, settle tail), rules/stack/stack.ts (player_left, activePriority), rules/engine/turn.ts (800.4k-m), rules/stack/resolve.ts (players who left are skipped), game/validate.ts (player_lost: conceded) | mixed | 20/21 (7 C, 7 D, 4 NA, 2 DEF, 1 U) | 14 scenes on a player leaving. Turn, priority, stack and control effects are right; the leaver's cards outside the battlefield stay in the game, exile-until does not return, and a question asked of a leaver blocks the table. There is no concede button. |
| 801 | Limited Range of Influence Option | — | not applicable | 28/28 (28 NA) | Not used at a free-for-all Commander table. |
| 803 | Attack Left and Attack Right Options | — | not applicable | 3/3 (3 NA) | Not used at a free-for-all Commander table. |
| 804 | Deploy Creatures Option | — | not applicable | 2/2 (2 NA) | Not used at a free-for-all Commander table. |
| 805 | Shared Team Turns Option | — | not applicable | 25/25 (25 NA) | Not used at a free-for-all Commander table. |
| 806 | Free-for-All Variant | rules/engine/combat.ts (defendersOf) | conforms | 6/6 (1 C, 3 NA, 2 DEF) | Free-for-all with attack multiple players is what the table plays; nothing else here for an engine. |
| 807 | Grand Melee Variant | — | not applicable | 20/20 (20 NA) | Not used at a free-for-all Commander table. |
| 808 | Team vs. Team Variant | — | not applicable | 7/7 (7 NA) | Not used at a free-for-all Commander table. |
| 809 | Emperor Variant | — | not applicable | 14/14 (14 NA) | Not used at a free-for-all Commander table. |
| 810 | Two-Headed Giant Variant | — | not applicable | 27/27 (27 NA) | Not used at a free-for-all Commander table. |
| 811 | Alternating Teams Variant | — | not applicable | 8/8 (8 NA) | Not used at a free-for-all Commander table. |
| 900 | General | — | not applicable | 2/2 (2 DEF) | Introduction to the casual variants. |
| 901 | Planechase | — | not applicable | 35/35 (35 NA) | Not a Commander pod variant. |
| 902 | Vanguard | — | not applicable | 9/9 (9 NA) | Not a Commander pod variant. |
| 903 | Commander | game/core.ts (createTable, commanderTax, commander_damage), rules/engine/replace.ts (destination: 903.9b), rules/sba/commander.ts + rules/engine/run.ts (704.6c-d), rules/engine/combat.ts (damage → commander_damage), rules/engine/costs.ts (spellCost: tax), rules/engine/identity.ts | mixed | 50/50 (12 C, 4 D, 2 NH, 29 NA, 3 DEF) | 11 scenes beyond the earlier audit. Tax, the zone choices, commander damage and the commander mark are right. A back face is left out of the colour identity (Esika: Command Tower makes only green); a drawn commander is not offered the command zone. |
| 904 | Archenemy | — | not applicable | 22/22 (22 NA) | Not a Commander pod variant. |
| 905 | Conspiracy Draft | — | not applicable | 14/14 (14 NA) | Not a Commander pod variant. |
