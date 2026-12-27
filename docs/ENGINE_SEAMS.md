# Engine seams: faults by cause

Repairing audit faults one by one stopped paying: the rate stayed where it was while every found fault was fixed. This work took all 203 faults found so far
(144 of audit rounds 1–6, 59 of the clause pass), grouped them by the mistake in the code that made them, and looked for every other place with the same mistake.
The register is made by `npx tsx rules/scripts/seams/register.ts`. Items where opinions differed were settled by the lead session (`docs/seams-disputes.md`).

## Cause register

| Class | The mistake | Past faults | Wrong board | Choice lost | Misleading text | Places looked at | New faults found there | Closed by construction |
|---|---|---|---|---|---|---|---|---|
| triggers | When a trigger looks, how often, in which batch, and when it goes on the stack | 33 | 24 | 9 | 0 | 135 | 19 | Yes. One waiting list (`gather`, `putWaiting` in `live.ts`), flushed once just before anyone gets priority; one builder of "once each turn" and of batches. Check: no waiting trigger or true state trigger while somebody has priority. |
| lastknown | What an object was when it left; a new object taken for the old one; what "that", "it" and "other" mean | 21 | 13 | 5 | 3 | 192 | 18 | Yes. One snapshot taken as an object leaves (`rules/state/lastKnown.ts`), one place that marks it (`rules/stack/markLeft.ts`), one builder of keys. Tests read the source for readings beside them. They match text, not types. |
| printed | The printed card read where the characteristics it has now count | 6 | 6 | 0 | 0 | 473 | 19 | Yes. One reader of what an object is and says now (`rules/engine/abilitiesNow.ts`). The `printedReads` lint: every printed read in the engine is on a list with a reason, or the test fails. |
| resolution | A resolving effect that reads the board as it was before its earlier parts | 26 | 15 | 11 | 0 | 189 | 36 | Yes. One board per resolution: `catchUp` moves table, overlay, memory and characteristics on before each instruction, replacement effects included (`rules/engine/soFar.ts`). Four tests keep the old readings out. |
| costs | Paths that cast, activate or pay beside the main one and miss a step of it | 25 | 11 | 13 | 1 | 167 | 16 | Mostly. One payment ledger (`rules/engine/payment.ts`) and one ending of every cast (`becameCast`). Face-down and prepared casts are still functions of their own. |
| structure | A rule of the turn, of the state-based checks or of a leaving player missing or at the wrong moment | 15 | 12 | 3 | 0 | 104 | 13 | In part. Destruction, shield counters, phases, Sagas and players’ attachments have one place each, with three tests on the source and a 704.5p check. A missing rule can’t be closed by construction. |
| choices | A player's choice made by the engine or never asked | 27 | 3 | 24 | 0 | 919 lines | 22 | In part. The kinds of choice found are asked in one place each; a choice nobody has thought of can’t be guarded. |
| facts asked | A fact of the game asked of a player because the engine couldn't work it out | 2 (round 7) | 0 | 2 | 0 | 199 conditions, 1,592 plays | 0 | Yes. A general fact of the answer key: no question asks what is so. |
| words | A question or log line that says something other than what happens | 50 | 0 | 0 | 50 | 188 questions, 517 notes, 45 kinds of log line | 20 | In part: four general checks on every question and log line. |
| **all** | | 203 | 84 | 65 | 54 | | 163 | |

"Places looked at": every line in `rules/engine`, `rules/stack`, `rules/state` and `rules/sba` with the shape of that mistake. The verdict on each place
(safe, fixed, guarded, open) is in `docs/seams/<class>.md`; line numbers there are those of the sweep.

Past faults are those before round 7; what rounds 7 and 8 found is under "Round 7, by cause" and "Round 8, by cause". "Yes" in the last column means the known way into the mistake is closed: both rounds found others.

## Faults found by the sweeps, all by one general repair each

Kind: *board* = the result was wrong, *choice* = a choice was taken away or not asked, *text* = a question or line misled. Tests: `__tests__/unit/rules/seam<Class>.test.ts`.

### triggers (19, tests in `seamTriggers.test.ts`)

| | Kind | Rule | What was wrong | Repair |
|---|---|---|---|---|
| triggers-1 | choice | 603.3b, 601.2i, 602.2b | The triggers of casting or activating and the triggers of its targets (ward, becomes the target) go on the stack as two batches, so their controller is not asked the order and a non-active player's cast trigger ends up under the active player's ward. | Let every maker append to one waiting list and put it on the stack once, right before priority (see the end of triggers.sites.md); |
| triggers-2 | choice | 603.3b | When triggers of one batch choose targets, the ward each of them sets off is pushed at once, one by one, instead of waiting for the next priority. | Let every maker append to one waiting list and put it on the stack once, right before priority (see the end of triggers.sites.md); |
| triggers-3 | choice | 603.8, 603.3b | State triggers are pushed in a second batch after the triggers of the same event, so no order is asked between them. | Let every maker append to one waiting list and put it on the stack once, right before priority (see the end of triggers.sites.md); |
| triggers-4 | board | 603.8, 117.5 | After turn-based actions (combat damage, draws, cleanup) state triggers are never looked for; one that became true there waits until something else settles. | Add stateTriggers(this.view, this.behaviourOf), with the same waits filter as settleWith, to the pushTriggers call in nextStep. |
| triggers-5 | choice | 603.3b, 704.3, 704.5s | A finished Saga is sacrificed after the triggers of its last chapter's resolution were already put on the stack, so its sacrifice triggers are a later batch. | Let every maker append to one waiting list and put it on the stack once, right before priority (see the end of triggers.sites.md); |
| triggers-6 | choice | 603.3b, 608.2, 704.3 | The pieces of one resolution (its own events, copies, countered cards moving, gift, payments made meanwhile, spells cast meanwhile) each push their triggers separately. | Let every maker append to one waiting list and put it on the stack once, right before priority (see the end of triggers.sites.md); |
| triggers-7 | choice | 603.3b, 605.3b | A mana ability used outside a payment pushes the triggers of its cost and those of its resolution as separate batches. | Wrap the mana ability in this.paying (held) and release once after it resolved. |
| triggers-8 | choice | 508.1i-m, 603.3b | Triggers of paying a cost to attack are held but not put together with the attack triggers of the same declaration. | Splice heldTriggers into the pushTriggers call at 4873. |
| triggers-9 | board | 603.2c, 603.2d | For a "one or more" trigger the extra times are worked out from the first object of the batch only, so a doubler that covers a later object is missed. | When a later event joins a batch (batchFired), compute additionalTimes for it too and raise the copies to the maximum per doubler. |
| triggers-10 | board | 603.2d, 702.175a, 702.157a, 702.74a | The enters triggers made by hand for offspring, squad and evoke skip detection, so nothing that makes enters triggers trigger again, or not at all, applies. | Give the permanent these abilities as records (kind triggered, enters this, condition: that cost was paid) so detectTriggers finds them; |
| triggers-11 | board | 603.2d, 702.21a | Ward triggers are made by hand and never doubled. | Emit becomes_target for every targeted object and let detectTriggers fire ward as a triggered ability; |
| triggers-12 | board | 603.2c, 122.6 | "That many" for one kind of counter counts all the kinds put on at once. | When the event names a counter, take the amount of that kind from the event's counts. |
| triggers-13 | board | 603.10a, 704.3 | Permanents destroyed together by an effect are looked at one after another, so the later ones have lost the bonus of a lord that died in the same sweep. | For all moves of one PART of a resolution take last known information from the table before the first of them, as for state-based actions. |
| triggers-14 | board | 603.4 | The intervening "if" is looked at on the table at the end of the whole resolution instead of as the event happens. | Evaluate opts.condition with the table and memory as of the event's own part (snapshots per PART). |
| triggers-15 | choice | 603.3b | Two copies of one trigger that differ only in "that player" count as identical, so the order is not asked. | Add context.player (and context.players) to the sameness key. |
| triggers-16 | board | 603.2c, 603.7 | A delayed "one or more" trigger fires once per object. | Run delayed triggers through detectTriggers as listeners, or batch hits when what.quantifier is one_or_more. |
| triggers-17 | board | 603.2c | "One or more" inside an either-or event is not batched. | Take the quantifier from the branch of any_of that matched. |
| triggers-18 | board | 603.2c | "An opponent … one or more" gives one trigger for all opponents together. | Put the acting player in batchKey when who is opponent or any. |
| triggers-19 | board | 603.3d, 601.2c | A trigger that must target an opponent stays on the stack when no opponent can be targeted, and the rest of it happens. | When a required player slot gets an empty list, drop the item with the same note as for objects. |

### lastknown (18, tests in `seamLastKnown.test.ts`)

| | Kind | Rule | What was wrong | Repair |
|---|---|---|---|---|
| lastknown-1 | board | 608.2h, 400.7 | The power, toughness or mana value of the object an attack or enters trigger is about is read from the printed card, from the new object, or not at all once that object has left. | When an object leaves, mark every stack item and pending trigger whose context.iid (or iids) is it with lki, exactly as live.ts already does with srcLki for sources; |
| lastknown-2 | board | 608.2h | The controller of a creature that has left is read from its card in the graveyard, so a stolen creature's owner gets what its last controller should, and a token's controller isn't known at all. | Carry controller and owner in lki (ObjInfo of the leaves event has both) and let 'its_controller'/'its_owner' read lki first when the object left. |
| lastknown-3 | board | 608.2h, 113.7a, 400.7 | What a permanent chose as it entered is lost, or replaced by the new object's choices, once it leaves with its ability on the stack. | Put `chosen` in srcLki (lastKnown in rules/state/delayed.ts) and read the three through one sourceChosen() that prefers srcLki when sourceReplaced or gone; |
| lastknown-4 | board | 608.2h, 113.7a | An ability about the enchanted or equipped creature finds none once its Aura or Equipment has left, though it was attached when it last existed. | Put attachedTo (with the host's entered seq) in srcLki and use one hostOf(source) in the four places. |
| lastknown-5 | board | 400.7, 603.7c | A delayed trigger about a card in a graveyard still finds it after it left the graveyard and came back. | Track delayed objects in every zone: store each as iid + the zone-change count it had when the delayed trigger was made, and drop it on any later move, whatever the zone. |
| lastknown-6 | board | 400.7, 608.2h | "Entered this turn" of a source that was blinked in response is answered with the new object's entry. | Look only at `enters` events before context.srcLeft (the position is already kept there), as saddledThis does at resolve.ts:820. |
| lastknown-7 | board | 400.7, 603.2h | "Do this only once each turn" is counted by card, so a permanent that left and came back counts as having done it. | Build the key with the entered seq, as oncePerTurn (triggers.ts) and activationKey (timing.ts:82) do: one onceKeyOf(overlay, iid, ability). |
| lastknown-8 | choice | 400.7 | A once-each-turn permission to cast from a zone stays used after its source left and came back. | Same key helper as fault 7 (iid + entered seq). |
| lastknown-9 | board | 400.7 | How many times an ability has resolved this turn keeps counting across its permanent leaving and coming back. | Same key helper as fault 7. |
| lastknown-10 | board | 608.2h, 113.7a | A permanent that dies to state-based actions in the same step its trigger is found leaves no last known values on that trigger. | Run the marking over s.triggered (and heldTriggers) as well as the stack, with the leaves events that happened after each trigger's own event; |
| lastknown-11 | board | 707.2, 608.2h | A token copy of a creature that was itself a copy and has left is made from the printed card. | Keep copiable identity in lki/srcLki: defId (copyOf), face, face-down and copyExceptions; |
| lastknown-12 | board | 707.2, 608.2h | No copy is made of a token that left before the ability resolved, and nothing is said. | Same as fault 11, plus an ability whose event objects are all gone must resolve on their lkis, not on an empty list. |
| lastknown-13 | board | 400.7 | "If this attacked this turn" is true for a new object because of what the old one did. | Match events by object: compare the event with the entered seq of env.sourceIid (events after its last `enters`), in matches() itself. |
| lastknown-14 | board | 400.7 | "Different creatures that attacked" counts a creature that left and came back as the same one. | Count by iid + entered seq at the event (put it on the event's ObjInfo). |
| lastknown-15 | board | 603.10a, 603.4, 608.2h | "If it was a <type>" about a dead token, or a dead creature that was a copy, is judged on nothing or on the printed card. | contextOf keeps the whole ObjInfo (typeLine, colors, name, supertypes) in lki for dies/leaves; |
| lastknown-16 | board | 603.10a | "Whenever an equipped/enchanted creature dies" asks what is attached now, after it has been unattached. | ObjInfo of a leaves event carries the type lines of its attachments; |
| lastknown-17 | choice | 603.4, 608.2h, 113.7a | An intervening "if this is suspected" fails on resolution when the source has left, though it was when it last existed. | Designations in srcLki (they are on ObjInfo or `chosen`) and one designationOf(env, key). |
| lastknown-18 | board | 400.7 | "Prevent all damage that creature would deal" goes on for the new object after it left and came back. | forgetObjects drops prevent effects whose fromIid or toIid left the battlefield. |

### printed (19, tests in `seamPrinted.test.ts`)

| | Kind | Rule | What was wrong | Repair |
|---|---|---|---|---|
| printed-1 | board | 605.1b, 613.1f, 708.2 | A triggered mana ability is read off the printed record: it adds mana while its permanent is face down or has lost all abilities, and the note names the face-down permanent as the source | loop over the abilities the permanent has now (withAllGranted, which blanks lost and face-down ones; |
| printed-2 | choice | 106.7, 305.6, 305.7 | What a land could produce is worked out from its printed abilities: mana abilities given to it, and those of land types it was given, are left out | use withAllGranted(view, behaviourOf, iid, record) there, as allSources does |
| printed-3 | board | 704.5s, 613.1f | A Saga that has lost all abilities is still sacrificed for its printed last chapter | skip it when chars(iid).noAbilities; |
| printed-4 | board | 707.9a, 603.2 | The check "does anyone listen for this event" does not look at abilities a copy effect gave ("except it has ..."), so their triggers are never looked for unless some other card listens for the same event | build the set of heard events from the abilities each object has now: add overlay.copyExceptions and the becomes effects |
| printed-5 | board | 708.2, 708.2a | A face-down permanent given a keyword that has a trigger of its own listens with its hidden card's printed abilities, and the trigger names the hidden card to everyone | in the last loop start from a blank record when the card is face down, and never hand the printed one to withGrantedKeywords |
| printed-6 | board | 708.2, 702 (keywords with triggers) | A keyword with a trigger given to a face-down creature does nothing | expand given keywords over a blank record for a face-down permanent (same repair as 5) |
| printed-7 | choice | 117.3, 702.138a | Whether a player could act is judged from printed abilities: an ability given to a permanent, or a flashback or escape given to an instant in the graveyard, gives no stop; an ability that was lost still gives one | battlefield: withAllGranted instead of bOf; |
| printed-8 | board | 709.5, 603.2d | An "additional time" ability of a Room's locked door doubles triggers; the loop also skips level and choice, and the loop for "doesn't cause abilities to trigger" has the same shape | filter by doorOpen, level and choiceAllows as the main listener loop does, or give Listener an already filtered ability list |
| printed-9 | board | 709.3b, 715.3b, 101.2 | "Can't be countered" is read from the face that is up on the card, not the half being cast: an Adventure is protected by its creature half's words | take the cast part's face (castPart / spellAsCast), and honour the ability's condition |
| printed-10 | choice | 601.2g, 601.2h, 118.3 | Paying with a mana ability that another card gave a permanent, one that sacrifices it, still leaves that permanent among the choices for a sacrifice cost of the same spell | look the index up in withAllGranted, as activate does |
| printed-11 | board | 613.1d, 613.1f | A static ability given to permanents of a kind is handed out by their printed types, so a permanent that became that kind does not get it | judge receivers with the layered types (a second pass after layer 4), not objInfo |
| printed-12 | board | 613.1f, 613.4b | A static ability a resolved effect gave a permanent (grant effect) never applies; only the ones given by "becomes" do | treat kind "grant" like "becomes" when listing statics from overlay.effects |
| printed-13 | board | 614.1, 613.1f, 615 | A replacement or prevention ability given to a permanent never works: only printed ones are listed (copy exceptions are left out too) | list the replacement abilities of what the object has now (grant_all, grant, becomes, copyExceptions) |
| printed-14 | board | 301.5, 303.4, 613.1d | Whether a creature is "equipped" or "enchanted" is read from the printed type line of what is attached | read the layered type line of the attached permanent (pass charsOf as choiceTable is passed) |
| printed-15 | board | 702.89a, 613.1f | Umbra armor still saves the creature after the Aura lost all abilities | ask chars(aura).keywords |
| printed-16 | choice | 606.3, 708.2 | "Twice each turn" for loyalty abilities is a match on the printed text, so it counts while the permanent is face down (the code has no check for lost abilities either) | make it a static effect in the record and ask liveStatics |
| printed-17 | board | 701.27 (the example under 701.27d), 707.2 | A double-faced card that is a copy of a one-faced card loses its power, toughness and abilities when it transforms: they are looked up by the physical face | keep the copied face apart from the physical one (copyFace), and have one faceOf(card) that picks it |
| printed-18 | board | 614.12, 707.9 | What a permanent entering as a copy is, for effects on how it enters, leaves out the copy effect's own exceptions | put the merged copy exceptions on the overlay used for `me` before reading it |
| printed-19 | board | 603.2, 613.1d, 708.8 | The object in the "turned face up" event is read from the printed card, so "whenever a creature is turned face up" misses a permanent that is a creature only because of an effect | use charsFor on the table after the flip |

### resolution (36, tests in `seamResolution.test.ts`)

| | Kind | Rule | What was wrong | Repair |
|---|---|---|---|---|
| resolution-1 | board | 608.2c, 109.5 | "Each other …" after an object was targeted or chosen also hits that object: the exclusion is accepted as known but never checked | fitsSpec always passes what "that" is now (ownThat, else chosenThisWay/lastAffected, else context.iid, else the target); |
| resolution-2 | choice | 608.2d, 107.1c | "Choose up to N" is asked as "choose exactly N", and isn't asked at all when there are N or fewer | keep up_to / any_number of the spec (pass optional, or only rewrite a / another) |
| resolution-3 | board | 608.2c, 608.2h | A "this way" number inside a loop over players is the total of everybody so far, not that player's own | in a player loop read the per-seat tally (discardedBy, drawnBy and the like for sacrificed, destroyed, life); |
| resolution-4 | choice | 614.6, 614.11, 121.2 | Cards a draw would have brought are taken as in the hand although the draw was limited, doubled, or given to somebody else | run the planned draw through the same replacement as the real one (draw cap, doubling, redirected, library size), then set moved / drawnNow / tally from the returned events |
| resolution-5 | board | 614.6, 400.7 | Cards that a replacement exiles instead of putting them into a graveyard are still found in, and returned from, the graveyard later in the same resolution | moveEach / mill ask the destination replacement (rules/engine/replace.ts) for each card at once and write the real zone; |
| resolution-6 | board | 608.2h, 701.19a, 702.89a | A permanent whose destruction was replaced is counted as destroyed, and is taken from the "graveyard" by a later instruction though it stayed | settle regenerate / umbraArmor (rules/engine/run.ts) while planning; |
| resolution-7 | board | 608.2c, 608.2h | "If you control …" is judged on the board before this resolution's moves, counters, taps, attachments, control changes and token doubling | use ctx.boardSoFar(out.tableEvents, out.overlayEvents) and count its battlefield and controllers instead of adding moved/made by hand |
| resolution-8 | board | 608.2c, 608.2h | "If it is / has … then" about the object just changed reads it as it was before | add that_is and drop the exclusion of "that"; |
| resolution-9 | board | 608.2h, 119.3 | A life total is read as before the life this resolution already gained or lost | life_total and greatest_life_total from lifeNow(seat), here and in the env of filters and conditions |
| resolution-10 | board | 608.2h | "Life lost / gained this turn" leaves out what this resolution did before | extend memory with happenedSoFar for every turn-memory ref, not by a text test |
| resolution-11 | board | 608.2c, 608.2h | Counts of different names, devotion and party size ignore what this resolution moved or made | drop the list of names: any amount is read on the board so far |
| resolution-12 | board | 608.2h | Creatures "that entered this turn" leaves out the tokens this resolution just made | the overlay of the board so far must carry the entries of this resolution (run turnMeta with the extended memory) |
| resolution-13 | board | 614.1a, 608.2h | A player's counters are read with the planned number, not the doubled one | use eventsNow() there as energyNow does |
| resolution-14 | board | 608.2h, 113.7a | The size of an object that left in this resolution is the size before the resolution, without the counters or bonus it got just before leaving | remember charsNow of each object as moveEach takes it off the battlefield (lastKnown[iid]) and read that |
| resolution-15 | board | 608.2c | Keywords gained or lost earlier in the resolution through anything but a direct grant are missed | kw(iid) = keywords of charsNow(iid) on the board so far; |
| resolution-16 | board | 120.3e, 608.2c | A permanent that became a creature in this resolution takes no damage | charsNow(t.iid) instead of ctx.charsOf(t.iid) (also 2233 walkersOf, 2333, 5066) |
| resolution-17 | board | 615.1, 608.2c | Prevention set up earlier in the same resolution does not stop its later damage | give damageMod the overlay so far |
| resolution-18 | board | 608.2c, 608.2h | A filter whose limit is a computed number uses the number from before the resolution | fitsSpec gets the caller's amount() instead of its own evalAmount(env) |
| resolution-19 | choice | 701.25a, 608.2c | A card just put into the graveyard by surveil can't be chosen by a later instruction | surveil puts them with moveEach |
| resolution-20 | choice | 608.2c | Tokens made by this resolution are not there for most later instructions | one battlefield list from the board so far (the token ids are already known) as the pool of objects(), sacrifice, payWith and the keyword actions; |
| resolution-21 | board | 608.2c, 701.3a | An Equipment or Aura this resolution just put onto the battlefield is not attached | test zoneNow, not the table |
| resolution-22 | board | 608.2c, 109.4 | After a control change in the same resolution, later instructions still use the old controller | one controllerNow(iid) used by all; |
| resolution-23 | board | 614.17, 122.1 | Permanents that can't get counters are counted as having got them | count over eventsNow() |
| resolution-24 | board | 119.7, 702.15b | Life not gained from lifelink still counts as gained this way | measure with the real delta, as life() does |
| resolution-25 | board | 608.2c | In a loop over the objects of a trigger, "it" is every one of them on each pass, and its numbers are the first one's | the loop sets iid, iids=[iid] and lki=lkis[iid], and restores all three |
| resolution-26 | board | 608.2c, 608.2h | When a pass of a loop does nothing, "it" is still the object of the pass before | ownIsNone / lastAffected / sacrificedNow-slice reset at the start of each pass and set to none by an instruction that did nothing |
| resolution-27 | board | 608.2c, 608.2h | A number of an object this resolution picked itself (returned, found, put, discarded, milled, counters on a chosen one, token) is left to the players | one resolver itNow() for objects() and amount() alike (they differ: objects() knows lastAffected, amount() does not) |
| resolution-28 | choice | 701.57a, 202.3 | After discover, the number of the card discovered is asked of the player instead of read | discover / cascade / explore record the card as lastAffected |
| resolution-29 | board | 707.2, 608.2h | "A copy of it" after sacrificing something in the same resolution is left to the players | copyOf uses itNow() |
| resolution-30 | board | 603.12, 608.2c | A "when you do" trigger loses the object when it only was targeted or tapped, or is a new token | the context of the reflexive trigger takes itNow(), token ids too |
| resolution-31 | board | 607.2a, 608.2c | Counts of cards exiled with, or tokens made with, the source leave out those of the same resolution | the env of evalAmount carries exiledNow and the created ids as fitsSpec does |
| resolution-32 | board | 701.39a, 608.2c | Bolster compares toughness from before the resolution | h.charsNow in KeywordHelpers |
| resolution-33 | board | 701.12, 608.2c | An exchange of life with toughness uses the toughness from before the resolution | charsNow |
| resolution-34 | board | 701.26, 122.1d | Whether something was tapped / untapped ("if you do") is judged on the old state, and a stun counter removed counts as untapped | compare tappedNow before and after, stun counters taken into account |
| resolution-35 | board | 608.2c, 301.5c | "Equipped / enchanted creature" after the Equipment moved in the same resolution is the old one | hostNow(iid) from the attach events so far |
| resolution-36 | board | 608.2c, 122.1 | "Remove all counters" does not see a kind of counter put just before | kinds from the table and the counter events so far, as amount() does for any |

### costs (16, tests in `seamCosts.test.ts`)

| | Kind | Rule | What was wrong | Repair |
|---|---|---|---|---|
| costs-1 | board | 601.3, 702.37c | A morph or disguise card in the graveyard or in exile can be cast face down for {3} although nothing lets its owner cast it from there. | Move the graveyard/exile permission step above the face-down branch in cast(), with the face-down characteristics as the card judged. |
| costs-2 | board | 601.3, 611.2c | A face-down cast does not use up a permission that covers only one of several exiled cards, so a second one can be cast. | Do the grant use (may_play_used, nextFreeCasts) in one afterCast step shared by cast, castFaceDown and castPrepared. |
| costs-3 | board | 603.2, 613.1f | A "whenever you cast" ability that a permanent has been given by another effect does not trigger for a face-down spell or for the copy of a prepare spell. | Wrap both in grantedListeners(...); |
| costs-4 | board | 106.6, 601.2i, 723.3c | A prepared copy (and a face-down spell) never gets abilities given to "the first/next spell you cast", nor remembers which mana paid for it; a "next spell" effect then goes to a later spell. | Route both through the common part of cast(): noteManaSpent before the push, grantedSpellKeywords and nextSpell before detectAndRemember, manaSpentTriggers after it, and apply the Gives of payMana. |
| costs-5 | board | 118.9, 601.3 | "Once each turn, you may pay {0} rather than the mana cost" can be used for any number of spells in a turn. | Give the free_cast static a key like playFromKey(source): markUsed when the free way is taken, and freeCast() skips it once wasUsed. |
| costs-6 | choice | 118.9a | A card that may be cast only "for {2} rather than its mana cost" can still be cast for another alternative cost. | Replace castOnlyFree and paidWithLife by one onlyAlternative(view, seat, iid): every permission found carries free, lifeForCost or cost -> keep NOT_ALTERNATIVE ways only. |
| costs-7 | choice | 702.78a, 702.119a, 109.4 | Conspire and emerge look at the permanents a player owns, not those they control: a borrowed creature cannot be used, and conspire even taps a creature an opponent controls. | A controlledBy(view, seat) helper for both (players.flatMap(battlefield) filtered by controller). |
| costs-8 | board | 118.3, 101.2 | An artifact that cannot be sacrificed is offered for offering; the spell is cast, at instant speed and at the lower cost, while the artifact stays. | Filter offeringChoices with tableRules(view, behaviourOf).cantSacrifice, like emergeChoices and bargain. |
| costs-9 | board | 118.3, 601.2h | One permanent pays twice in one cast: a Treasure sacrificed for mana is also the bargain or offering sacrifice, and a creature tapped for mana is also tapped for conspire or a "tap four creatures" cost. | One payment ledger per cast (see the end of costs.sites.md): the named mana sources are taken first, and every candidate list is filtered through it. |
| costs-10 | board | 118.3, 118.10 | Two parts of a cost that each need an object can be paid with the same object. | pick() excludes the iids already taken by this payment, and refuses before asking with canPayParts over all the parts together (payable.ts already solves the matching). |
| costs-11 | board | 119.4, 601.2h | Life payments of one cast are each checked against the full life total, so a player pays more life than they have and loses. | The payment ledger keeps lifeDue; |
| costs-12 | choice | 702.152a, 702.103a, 702.74a, 702.160a | Blitz and bestow are refused from exile, and evoke, prototype and blitz from the graveyard, although another permission lets the card be cast from there. | Drop the zone tests for keywords whose text does not name a zone; |
| costs-13 | board | 305.2, 101.2 | A land played by a resolving effect ("you may play that card") enters although its player can't play lands. | Use this.rules.cantPlayLand(seat) (it already covers turn, plays left and "can't") in that branch, the only land-play path without it. |
| costs-14 | board | 702.34a, 702.127a, 702.133a | A spell cast with flashback (or with "exile it instead" on it) that is returned to its owner's hand from the stack goes to the hand. | One offStack(item, wanted) that says where a spell's card goes (copy: nowhere; |
| costs-15 | choice | 903.9b | A commander spell returned to its owner's hand from the stack goes there without the owner being offered the command zone. | Do not mark that move as resolved, or let the 903.9b test in replace.ts look at commander and destination only; |
| costs-16 | board | 702.78a, 702.40a, 702.56a | The copy trigger of conspire, storm or replicate is lost when something was tapped to pay for the spell and a target is chosen after that: the cost is paid and no copy is made. | Hold alsoTriggered with the held triggers and save it in the snapshot (one held list of NewItem \| Triggered). |

### structure (13, tests in `seamStructure.test.ts`)

| | Kind | Rule | What was wrong | Repair |
|---|---|---|---|---|
| structure-1 | board | 303.4b, 301.5, 704.5n | An Aura attached to an Equipment (or Aura) that is itself attached goes onto the creature carrying it instead of the permanent it targeted | While the rules engine runs, attach to exactly event.to (keep the host-of-the-host shortcut only for by-hand moves without the engine, behind a flag on the event); |
| structure-2 | board | 301.5, 303.4, 704.5m, 704.5n | What is attached to a permanent moves to the new host when that permanent becomes attached to something | Drop the loop when the engine is on: attachments keep attachedTo; |
| structure-3 | board | 704.5p, 704.5m | An Aura that stops being an Aura stays attached to a player, and is still attached when it becomes an Aura again; the check also reads the printed type line, so such an Aura on a permanent is bound to be put into the graveyard instead of staying unattached | Read typeLineOf(iid) everywhere in the check; |
| structure-4 | board | 702.16c, 704.5m | An Aura on a player stays although that player has gained protection from it | Treat the player as a host: for chosen.player run the same qualityHit with the player's qualities (protection.ts), and the enchant player / opponent test |
| structure-5 | board | 704.5s | A Saga that has lost its chapter abilities is sacrificed when its lore counters reach the printed last chapter | Take the abilities it has now (withAllGranted / charsFor(...).noAbilities) and its present type line; |
| structure-6 | board | 704.6c, 704.3, 603.10a | A player losing to commander damage is taken out as the damage is applied, before state-based actions, so their creatures killed by the same combat damage never die | With the engine on send every commander_damage event with noLoss; |
| structure-7 | board | 603.6c, 800.4a | Leaves-the-battlefield abilities of the players who stay do not trigger for permanents that leave with their owner | leaveGame returns a leaves game event (with last known information, no dies) for every phased-in permanent it moves, also those exiled in its last part, and settle passes them to the trigger matcher; |
| structure-8 | board | 500.7, 603.7 | "At the beginning of that turn's end step" fires in the first later turn of the player, not in the extra turn the effect made | Give each entry of overlay.extraTurns an id, keep the id of the turn being taken, and store that id on the delayed trigger; |
| structure-9 | board | 500.8 | Extra phases are counted, not queued: made after the same main phase they come in a fixed order instead of the most recent first | Replace extraCombats, extraCombatsAfterMain and noMainAfterCombat by one list overlay.phases of phases still to come ({phase, only, source}); |
| structure-10 | board | 614.10, 500.8 | A skipped combat phase with extra combats still to come jumps to the second main phase, and the extra combats then run after it with no main phase at the end | Falls out of the phase list of fault 9: skipping drops the first combat of the list and takes what follows |
| structure-11 | choice | 616.1, 616.1e | An "exile it instead" from a resolved spell or a finality counter always wins over other replacements of the same move, without a question | Push the four into the same `exiles` list the standing effects go in, with their source's name and outcome, and let the question at the end decide |
| structure-12 | choice | 616.1, 702.89a, 122.1c | Several things that would each replace one destruction (two umbra armors, umbra armor and a shield counter): the first is used without asking | One function for all replacements of a destruction (regeneration, each armor, shield counter), listing the options; |
| structure-13 | board | 704.5i | The 0-loyalty check reads the printed type line: a planeswalker that is a land at the moment is put into the graveyard, and a permanent that is one only for now is not checked | isType(typeLineOf(iid) ?? face.typeLine) as in the lines around it |

### choices (22, tests in `seamChoices.test.ts`)

| | Kind | Rule | What was wrong | Repair |
|---|---|---|---|---|
| choices-1 | choice | 101.4b | A player choosing after others is not told what they chose when the answer is a named option, a payment or a number. | known() gives [] for choose_option, number, choose_modes and pay: turn each into words (options[a], the number, paid or not and how), leaving out only questions marked secret. |
| choices-2 | choice | 101.4b | The earlier choice is lost whenever the two questions differ by a number that belongs to each player. | Match questions by the instruction that asked (effect index plus loop), never by comparing the sentence shown. |
| choices-3 | choice | 101.4b | A choice with only one possible answer is not asked and not told either, so the next player does not know it. | objects() records the forced pick as an answer of that seat (as sacrifice_rest does with `before`), and known() reads that record. |
| choices-4 | choice | 101.4b, 704.3, 903.9a | When state-based actions ask several players at once, the later one is not told the earlier answer. | Collect the answers in that loop and pass them as `others` of the next question. |
| choices-5 | choice | 101.4 | Several targeted players choose in the order they were picked as targets, not in turn order from the active player. | players() returns every list of seats through one apnap(seats) sort; |
| choices-6 | choice | 101.4, 608.2f | "For each of those objects, its controller searches" asks the controllers in seat order, not from the active player. | Sort the objects by apnap rank of their controller before the loop (stable, so one player's own keep their order). |
| choices-7 | choice | 401.4 | Several cards put on the top or bottom of a library by an instruction about "each", or by a return of several, go there in table order and the owner is not asked. | One putInLibrary(cards, top\|bottom) used by bounce, move, dig and impulse: groups by owner, asks order_items when an owner has two or more, unless the order is random. |
| choices-8 | text | 401.4, 101.4 | With "any number of cards from your hand on the bottom", the order in which they were tapped decides the order in the library, and the question does not say so. | Say it as the "on top" question does, or go through putInLibrary (previous fault). |
| choices-9 | board | 608.2c, 401.4 | When a look at the top cards also offers to cast one, the order the player gives for the rest is asked and then ignored. | Build `rest` from q.away as the plain dig does, through putInLibrary. |
| choices-10 | choice | 508.4 | Several permanents that enter attacking share one question about whom they attack. | Ask as tokens do: all together, or each its own. |
| choices-11 | board | 608.2d, 701.17b | "You may discard / sacrifice two … If you do" is offered, and paid out, when the player has only one; "you may mill N" is offered with a smaller library. | impossible() compares the number available with the number the instruction needs for discard, sacrifice, exile, return, tap and mill (a plain "a" being 1), over every effect of the option; |
| choices-12 | choice | 608.2d | Among the options offered inside "you may", one that cannot be done is still offered. | Same count check as the previous fault, applied to each option. |
| choices-13 | board | 608.2c, 608.2d | "Chooses up to two …" must be exactly two (and with fewer creatures is not asked), so a player cannot choose fewer. | Keep the quantifier: only target-like and "a" become chosen; |
| choices-14 | board | 608.2c | The creatures just chosen are sacrificed or destroyed with "the rest". | fits() passes the whole chosen group (context.iids), and notThat excludes every one of them; |
| choices-15 | board | 122.5, 608.2d | "Move a counter" from a permanent with several kinds moves one of each kind, without asking. | With a number and "any", ask that many times which kind (one accessor pickCounters(iid, n, upTo) returning kinds and numbers). |
| choices-16 | board | 122.1, 118.3, 601.2h | Removing N counters of any kind takes them all from one kind and one permanent: a cost that could be paid by mixing is refused, and an effect removes fewer. | The same pickCounters over a list of permanents, used by costs and effects, and by the check whether a cost can be paid. |
| choices-17 | board | 701.36a, 608.2c | Populate does not offer a token made earlier by the same spell: with no other token it does nothing, with one it copies that one unasked. | Take the candidates from the board as the resolution has left it (boardSoFar, with madeSoFar). |
| choices-18 | choice | 616.1, 616.1e | An "exile it instead" from a finality counter or from a spell is applied without asking when another effect also replaces the move with a different result. | Push these (exile_if_leaves, exile_if_dies, exile_instead, finality) into `exiles` as candidates instead of returning, so the question already there covers them. |
| choices-19 | choice | 616.1, 702.89a | With two Auras that would each be destroyed instead, the engine takes the first. | umbraArmor gets options.choose; |
| choices-20 | text | 616.1 | Two draw replacements from cards with the same name are offered with the same words. | One label function for replacement options, shared with destination(). |
| choices-21 | choice | 608.2g, 101.4 | When a player may cast several of their own exiled cards, the order is fixed by the engine. | Ask one choose_objects per owner, "the first one you pick is cast first", as the controller's own version does; |
| choices-22 | choice | 106.1b, 605.3 | Mana of any one colour that is left over after paying gets a colour chosen by the engine, with no question and no note. | When flushFlex settles a yield that leaves something over and two colours give a different remainder, ask which (or offer the colour in the payment answer and require it then). |

### words (20, tests in `seamWords.test.ts`)

| | Kind | Rule | What was wrong | Repair |
|---|---|---|---|---|
| words-1 | text | 601.2c, 608.2d | The question "choose a number / colour / creature type / player / permanent" doesn't say what the choice is used for. | ask() adds the dependents of the asking effect (check 1); |
| words-2 | text | 608.2c, 608.2d | A question to sacrifice, discard, put a card onto the battlefield or put counters doesn't say what a later part does depending on what, or how many, was picked. | replace dependsOnChoice by dependents(effects, path): every asking effect, every later part that reads the answer, not only the next one |
| words-3 | text | 601.2c, 118.12 | A target question whose effect stands under "if you do" begins with "if you do" without saying what is done. | when the effect of the slot is an `if did`, put the words of the effect before it in front (for a "when you do" trigger the source already says it) |
| words-4 | text | 615.1, 615.5 | The question for the source of a "next time" prevention shield doesn't say what happens when it prevents. | add effectsWords(e.then); |
| words-5 | text | 700.3 | The player who separates two piles isn't told what becomes of them, and the player who chooses one reads "that player" for themselves. | splitter: `after` = chosen and rest in words; |
| words-6 | text | 608.2c, 608.2d | "Cast one of them now?" says "one of them" for a single card, not what happens on a no, and doesn't show exiled cards that can't be cast nor where the rest go. | known() adds `exiled`; |
| words-7 | text | 608.2d, 611.2a | The question which object an effect takes leaves out the effect itself (gains, gets), how long it lasts, or whose the object is. | verb = effectWords(effect with the object as asked), always; |
| words-8 | text | 701.44a | The explore question explains neither answer: not that a no leaves the card on top, nor that the creature gets a counter either way. | write both outcomes in the text and in the ask key |
| words-9 | text | 701.59a, 603.12 | Collect evidence X asks for a number and for cards without saying what the number does. | the same rider as fault 1, with `when you do` parts counted as dependents |
| words-10 | text | 702.33a, 601.2b | The kicker question doesn't say what kicking gives (the cost comes in a separate field, not in the sentence). | put the cost in the text; |
| words-11 | text | 708.2, 708.6 | A face-down permanent is called "it" in questions about its counters. | publicName everywhere (check 3) |
| words-12 | text | 611.2a | A note read by the whole table says "until your next turn" for the turn of the effect's controller. | make LASTS a full Record<Duration, (who) => string>; |
| words-13 | text | 508.1d, 611.2c | The note about creatures that must attack says "the creatures it names", not whose. | specWords(rule.what) with controller words read from the effect's seat |
| words-14 | text | 611.2a, 613.1 | A resolving effect that makes a permanent something else (types, size, keywords) leaves no line at all. | say every `effect` event of kind becomes by a becomesAbout() written like grantAbout() |
| words-15 | text | 614.10, 500.7, 500.8, 615.1, 701.19a, 305.2, 603.7 | One-shot effects that wait are never told when they are set: extra combat, extra turn, skipped phase, prevention, regeneration, extra land, no maximum hand size, a delayed trigger, "exile it instead". | an exhaustive switch over OverlayEvent['type'] returning words or an explicit null with a reason |
| words-16 | text | 608.2h | The note that nothing was found speaks of "its mana value" when that number is known. | pass the spec through withKnownAmounts before specWords, as the questions do |
| words-17 | text | 608.2d | After revealing until a card comes up, "put it onto the battlefield?" doesn't name the card, that it enters tapped, or where the others go. | name the hits; |
| words-18 | text | 701.20a, 701.58a | The question which of the looked-at cards to take doesn't say they enter face down, or that the one taken may then be cast free. | say faceDown, tapped and the dependents of the taken cards in the text |
| words-19 | text | 701.23a, 701.20a | The words of a library search never say that the card found is revealed. | use e.reveal in the case |
| words-20 | text | 601.2c | The question which player a spell or activated ability targets doesn't say what happens to that player, unless it belongs to a mode. | give players the same tail as targetsFor gives objects |

### Round 7, by cause (tests in `round7Faults.test.ts`; the interactions are in the answer key, round 7)

The first judged round after the sweeps. Three of the classes marked "closed by construction" let one wrong result through each (triggers two), so the word means less than it said: the known way into the
mistake was closed, not every way.

| Class | Item | The rule that is right now | Why the closing hadn't held |
|---|---|---|---|
| triggers | R7c-103 | What enters is judged as it enters: "it **is** a 0/0" counts, "it **becomes** a creature" done by a later instruction doesn't (603.6a, 611.2e) | A resolution's events were read against the table as it stood at its end. Now each entry is read with the overlay without what later instructions did. The two are told apart by the shape of the effect (a new type with no size says what it is), not by the printed verb |
| triggers | R7c-056 | Something that enters under your control because of the effect that put it there gets its counters from you (110.2a, 122.6a) | The control effect was laid on after the entry had been read. One table of "enters under" is now used for the entry, its counters and its replacements |
| printed | R7a-050 | A copy of a card with one face shows that face, whichever side of its own card was up (707.2, 712.8) | The lint watches readers of printed text; this was a face number carried over by the copy |
| resolution | R7b-048 | "For each nontoken creature destroyed this way" counts those that fit, as each last was; the same for sacrificed and exiled this way (608.2h) | The tally kept a number, not the objects. It keeps the objects now |
| resolution | R10-043.5 | What is resolving is still on the stack for a spell cast meanwhile, so it may be its target (608.2g, 608.2n) | The item was taken off before those spells were cast. They remember what they were cast within, until their targets are chosen |
| **facts asked** (new) | R7c-162, R7c-206 | The engine never asks a player for a fact of the game | See below |
| choices | R7b-175 (found by the key) | An instruction left to the players still has its target chosen as it goes on the stack, and the note names the one chosen (115.1, 601.2c, 602.2b) | Slots were read from instructions the engine carries out only. They are read from the words of the others too: three cards of the 2,034 records, now none without its question |
| words | 15 items | See `docs/seams-disputes.md`, D-15 to D-22, and the audit | One cause was asked about in 36 items: the note of an earthbent land left out exile (701.66a) |

**A new class: a fact asked of a player.** When a condition couldn't be worked out the engine asked "is it true that …?" of its controller, and the computer player always said no. Two causes were found and repaired: "that much" after an
instruction that moved nothing is 0, not unknown; and how a permanent was cast is kept with what it was when it left (`AsItLeft.cast`). Then every condition of the records was put as a trigger's "if" and as an instruction's "if" on made-up creatures,
in four events, with the creature still there and gone (199 conditions, 1,592 plays): what is still asked is a condition about something the event doesn't have ("that much" where nothing was counted), which no card in the records pairs, how a permanent was cast that the engine never saw enter (put on the table by hand, or before the game was followed), and
last turn's events when that turn wasn't followed. Over
the 2,032 judged and staged interactions no such question comes up any more. **Closed:** the general fact "every question is a choice" fails the answer key as soon as one does. One more stays on purpose: how much mana
was spent on a spell its player paid for outside the app, which only they can know; it is asked as a number.

### Round 8, by cause (tests in `round8Faults.test.ts`; the interactions are in the answer key, round 8)

Twelve faults, 5 of them wrong results. Each repair is a rule for every card; what else was found with the same mistake is in the last column.

| Class | Item | The rule that is right now | The same mistake elsewhere |
|---|---|---|---|
| triggers | R8a-127 | What enters face down has no text as it enters; turned face up later in the same resolution, its own "when this enters" has not triggered (708.3, 708.8) | None: other permanents still see it enter |
| printed | R8c-024 | A land has the mana ability of every basic land type it has now, also when the words that made a token named them (305.6) | Tokens only: they have no record of their own |
| costs | R8a-212 | A spell on the stack is held against every part of a target's words by the matcher permanents go through, and a number read off the table is worked out for it (601.2c, 608.2b) | Subtypes, supertypes and the other parts of a spell target's words were passed over in silence; no card in the records has one |
| replacement (resolution) | R8b-109 | A card a search puts onto the battlefield enters like one that is moved there (603.6a, 614.12) | Seven places asked only for a move. Two more faults with it: an Aura found with nothing to enchant entered (303.4g), and later instructions didn't see the card on the board. **Closed:** one reader, `cardsIn`, and a test on the source |
| choices | R8a-011 | Whoever chooses the player a trigger hits reads what it does to them, with the numbers that are settled (603.3d) | Every trigger that targets a player, and the X paid for a "when you do" (107.3e) |
| choices | R8c-182 | A card a rule keeps a player from casting isn't offered, and the reason is said (101.2). One without a target stays: a spell cast before it may bring one (608.2g). A card others can't see stays too, with the reason in its player's own question | Four questions about casting for free |
| facts asked | R8a-220 | A spell cast for nothing had 0 mana spent on it: known, not asked (118.9) | One place; the same question about a permanent was right already |
| words | R8a-200, R8b-041 | A question for a number says what is done with it, and what follows from that ("discard X cards, then draw as many plus one") | Every question for a number |
| words | R8b-009 | A payment's question says what it buys and what comes of not paying, on the phone too (EN, ES) | Every "you may pay. If you do …. If you don't …" |
| words | R8b-101 (and D-24, R8c-067) | A question carries none of the notes of the action before it | Every question asked in the middle of an action |
| words | R8a-202 | A declaration that was refused, given up, is asked again as it was; doing it by hand is said to be a choice, never "stuck" | Attackers, blockers and damage; every question left to be done by hand |

The class "facts asked" was called closed. The check that closes it only sees what a scene plays: it found R8a-220 the moment a round drew it, not before.

### What got past: the residue of rounds 7 to 9, by class (27 December)

Every wrong result of the three rounds (13), and what the answer key found that no judge did (7: R7b-175, which is one of the 13, R9-186, R9-217, R10-043.5, R8a-220, R8c-182, R9-072), laid beside the sweep that should have caught it.
They come down to three mistakes, and each runs across several classes. That is why sweeping class by class went past them.

| The mistake | Items | Why the sweep missed it | What stops it now |
|---|---|---|---|
| **One resolution read as a whole, at its end.** Each instruction is done before the next is looked at (608.2c) | triggers R7c-103, R7c-056, R8a-127 · resolution R7b-048, R8b-109, R9-186, R9-217, R10-043.5 | The sweeps looked at each instruction by itself, and by itself each was right. The mistake is between two of them | Swept again for everything handed over until after the resolution (casts, mana, triggers, shuffles, returns, spells leaving the stack). **Four more of it found and repaired**, below. The replay library, the matrix and the order check of the answer key play them |
| **The same question answered in several places.** One place knows less than the others | costs R8a-212 · structure R9-113 · printed R7a-050, R8c-024 · replacement R8b-109 · structure R9-028 · lastknown R9-116 | A sweep that repairs the places it finds leaves the next one to be written wrong | One function per question: can it be countered, does this spell fit, what a search puts onto the battlefield, which cards are spells on the stack. Where one exists, a test on the source refuses a second |
| **A choice left out, or asked without what it turns on.** | choices R7b-175, R8a-011, R8c-182 · structure R9-138, R9-072 · facts asked R8a-220 | Slots and words were read from the instructions the engine carries out; those left to the players had none | Every question of 537 scenes, 3,061 matrix plays and the three rounds listed by its words: **no question inside a resolution leaves out what follows from it** (`watch.unsaid`, none in all of them). Outside a resolution one kind did, the promise of a gift: it says now what they get (702.174) |
| Hidden information | R9-167 | No check compared what two seats are sent | `docs/ENGINE_SECRETS.md`: every private decision, by construction |

**Found by the second sweep** (tests in `orderWithin.test.ts`):

| The rule that is right now | What it did | |
|---|---|---|
| "Until this leaves the battlefield" ends at once: the card is back before the next instruction (610.3b) | "Destroy target enchantment. You gain 1 life for each creature you control" didn't count the creature that came back | wrong result |
| A spell returned to the hand it was cast from is a card in that hand for the next instruction (608.2c) | It was still counted as on the stack: no card moves on the table then | wrong result |
| Which cards are spells on the stack is one question, `onStackCards`, without those that left it in this resolution (601.2a) | Six places had their own answer, and three forgot the ones that had left | wrong result |
| A spell that ends with a shuffle goes to the graveyard after it (608.2n) | The log put the spell first | text |

### The 23 scenes a record can't say, and the words it would need

Each is named in `rules/scripts/seams/uncovered.ts`. The engine says "do it by hand" when such a card comes into play: not a wrong result, but not played either. Nine additions to the record language would cover them all; the first three cover twelve.

| What the record language needs | Scenes |
|---|---|
| **Another recipient for damage**: "that damage is dealt to … instead", to an object or a player, for a turn or while a permanent stays, the excess too (614.9, 120.4a), and damage replaced by counters | S-RZ-33, S-RZ-34, S-DM-12, S-DM-13, S-DM-23 |
| **Three events**: "you lose control of it", "a player loses the game", "enchanted player loses the game" (603.7a, 603.10d) | S-DM-15, S-CZ-29, S-PL-14, S-PL-15, S-PL-19 |
| **Replacements that look at the cause**: a discard by what caused it, one instruction to draw two or more | S-RZ-24, S-RZ-28 |
| **Prohibitions with a scope**: costs nobody may pay, a number of spells each turn, no lands from the hand only | S-CC-13, S-CC-40, S-CC-35 |
| **Under another player's control as it enters**, for a turn (616.1b); "as this enters" doing something to other permanents (614.1c) | S-RZ-21, S-CP-36 |
| **Switching power and toughness**, layer 7d (613.4d) | S-LY-02 |
| **"Shares a card type with"** in a description | S-PL-28 |
| **What happens to a card cast by permission** (exiled instead of a graveyard); foretelling by an effect at its own cost (702.143d) | S-CC-36, S-CC-39 |
| **Voting (701.38) and controlling a player while they search (724.5)**: a procedure each | S-PL-32, S-CC-24 |

S-ND8-21 came off the list: the engine trades the two blockers itself since R9-138.

### The two newest decks, by cause (tests in `newDeckFaults.test.ts`; the scenes are files 11 to 18)

194 scenes for the 125 cards only the Seven of Nine and Daredevil decks have (1,088 facts, every one written before play with the official rulings; a second judge, who saw only the questions, gave the same answer to 1,087). First play: 162 of 194 as expected. Of the other 32, 27 were the script's way of paying or answering (one of them, S-ND2-24, hid a fault that showed once it was mended), two were an expectation of ours with a sum wrong (see below), one is a card left by hand (S-ND8-21), and two were faults: the first three rows here. Two fresh judges then read all 194 transcripts for what the checks can't see and found the other three.

| Class | Scene | The rule that is right now | The same mistake elsewhere |
|---|---|---|---|
| triggers | S-ND4-14 | "Choose up to one" answered with none, or with no mode that can be chosen: the trigger is removed, not left on the stack doing nothing (603.3c) | Every trigger with "up to one" mode, in one place |
| resolution | S-ND5-01 | A commander its owner keeps in the command zone isn't counted in the hand by what the same spell does next (903.9b, 608.2c). It cost two cards here | The open note "a bounced commander" from the sweeps: closed. Its owner is asked when the count needs the answer, once |
| costs | S-ND2-24 | What a source does as it makes mana (1 damage at 1 life) is looked at once the spell or ability is announced (601.2g, 704.3). The cast was refused with a wrong reason | Every payment that taps sources, in one place |
| triggers | S-ND3-06, S-ND4-05 | A trigger's targets are chosen as it goes on the stack: only what is below it can be one (603.3b, 603.3d) | Every target that is a spell or ability |
| words | S-ND7-01, 02, 03 | A number that an earlier part of the same ability changes isn't shown as today's number ("deal 0 damage" that was 1) | Every question for a player as target |
| triggers | S-ND8-20 | Triggers that hit "its controller" of different players aren't the same trigger: their order is asked (603.3b) | Also "its owner" |

Round 9 measured these cards (`docs/ENGINE_AUDIT.md`) and gave five more:

| Class | Item | The rule that is right now | The same mistake elsewhere |
|---|---|---|---|
| words (hidden information) | R9-167 | The order of cards put into a library together is told to nobody but who chose it (401.4) | Every instruction that moves several cards to a library: one event per owner, sorted for the other seats. Closed by construction for any future one, and by the check `orderSecret` |
| structure | R9-113 | An ability can be uncounterable as a spell can (101.2) | One function answers it for "counter", ward and the computer |
| structure | R9-138, R9-072 | Two blockers trade the creatures they block, with real targets (602.2b, 509.1b, 506.4) | Looked through the 19 instructions still left to the players: each that names a target asks for it |
| lastknown | R9-116 | A copy that made no choice as it entered has no chosen number (607.2d, 707.6) | What is "of the chosen …" (a type, a colour) had it; a chosen number now too |
| structure | R9-028 | A card cast face down is still the card a permanent exiled (607.2a) | Face-down casts pass on what every cast does |
| resolution | R9-186, R9-217 (found by the answer key, not by the judges) | A countered spell's card is in its owner's graveyard before the next instruction is carried out (701.6a, 608.2c) | The counter instruction moves the card itself; it used to go there after the whole resolution, so an instruction that counted that graveyard missed it. The same for a spell exiled or returned from the stack: once moved it counts where it went, not as "on the stack" (`soFar.ts`) |

Expectations corrected after play, both by hand arithmetic and both agreeing with the printed costs: S-ND1-23 (0 to 1 untapped lands; the second judge had said 1 before play, and the correction missed the file) and S-ND5-16 (1 to 2; both judges had it wrong: {B} + {2} + {B}{B} is five of seven lands). Three helpers of the scene kit were wrong and are repaired: a commander the setup puts on the battlefield no longer counts as cast, "to the next turn" never goes one turn too far, and "could it be cast?" is a no when nothing on the table pays.

The 300 games, played with all 37 decks, found two plays of the computer the engine refused (two targets that must share a creature type; a cost with two ways, neither payable). Both are repaired in the computer. Their six reports of hidden information and three of a general check are gone through one by one in `docs/ENGINE_AUDIT.md`: none is a leak.

## The matrix: every part on every base

`rules/scripts/matrix/` puts each kind of effect next to each kind of thing that can change under it, and checks each cell with rules that need no judge. 3,368 cells, 307 of them mean nothing (no such object).

| Run | Cells played | Hold | Fail |
|---|---|---|---|
| First run, before the class repairs | 989 | 866 | 123 |
| First run with every cell | 3,018 | 2,911 | 107 |
| After round 7 (with the two rows for what `develop` added: coins flipped, a life floor) | 3,039 | 3,039 | 0 |
| Now (with two rows for a card brought by a search) | 3,061 | 3,061 | 0 |

It is part of the answer key: `npx tsx rules/scripts/answer-key/score.ts` prints it beside the staged scenes, and `npx tsx rules/scripts/matrix/run.ts` plays it alone.

## Words, as checks

Four checks in `rules/scripts/invariants/sentences.ts` run after every step, in the replay library, the seeded games, the staged scenes and the matrix:

1. A question about one part says what depends on the answer.
2. What a resolution leaves behind has a line, with how long it lasts.
3. A face-down object is named by what it is, never by the card under it.
4. A line only for something that changed.

What they can't see is a sentence that is well formed and false. Of the 218 sites the sweep of words read, 20 are open (`docs/seams/words.md`): gift, exert, choosing X with no word of the effect, and what amass, the Ring, connive and venture did. The "do it by hand" instructions were not read one by one.

## Staged scenes

Reading single cards stopped paying (`docs/ENGINE_CLAUSE_PASS.md`): what the audit still found was mostly where two or three parts of the engine meet. These scenes
go there on purpose. Suite: `rules/scripts/seams/` (`README.md` there). Every expected outcome was written, with rule numbers, and committed before the engine played the scene.

### Map

Past faults: audit rounds 4 to 6 (`docs/ENGINE_AUDIT.md`), the clause pass, the general checks (`docs/ENGINE_INVARIANTS.md`). "Seats": most scenes have 3 or 4.

| File | Seam | Known past faults | Scenes |
|---|---|---|---|
| 01 | Replacement effects × zone changes, and × each other: "instead" on dying, on tokens, on entering, on drawing and discarding | R5-058 (madness), R3-073, R3-089, the milled card exiled instead that lost its permission, finality counters (R4-029), one-shot "exile it instead" beside another | 38 |
| 02 | The commander's zone question × delayed triggers, blink, "until it leaves", borrowed commanders; control changes × attachments | R6-129 and R4-029 nearby, the owner asked too late or twice (903.9a, general checks), stolen creatures going home, R5-174 | 38 |
| 03 | Layers × counters × type changes × abilities lost and given; "as long as" × what makes it true | R5-112, R6-113, R3-136, R4-162, R4-195, the creature kept indestructible by mana, R1-048 | 38 |
| 04 | Copies × face-down cards × double-faced cards × tokens × last known information | R6-032, 098, 112, 129, R4-058, 166, 195, R3-090, 167, R1-094 | 38 |
| 05 | A player leaving × the stack, control, attachments, delayed triggers; choices of several players in turn order | R5-205, R6-009, R5-216, R1-087, the lost player who wasn't counted | 36 |
| 06 | "Can't" effects, costs, taxes and permissions × casting from elsewhere and in other ways | R5-212, R6-008, R3-006, 009, 025, R4-001, R2-006, 145, 171, R4-192, faces cast free (9 clauses) | 40 |
| 07 | Triggers that look back × leaving together, blinking, phasing, state-based actions and costs; Sagas; "when you do" | R6-075, 190, 192, 198, R5-174, 059, R4-194, R3-012, 176, five clauses on when a trigger looks | 40 |
| 08 | Damage: split × prevented × redirected × replaced × lifelink, deathtouch, trample; combat × what changes in the middle of it | R1-058, R2-190, R3-123, 141, R6-137, damage dealt at once triggering several times, one blocker in the whole combat | 38 |
| 09 | The stack: targets that change or go, copied, countered and redirected spells, X, modes, ward, resolution order | R5-017, 037, 069, R4-021, 082, 166, 192, R1-104, X unknown when targets were checked | 36 |

| 11 to 15 | The 70 cards only the Seven of Nine deck has, each with the cards it meets in that deck and the cause classes above | | 120 |
| 16 to 18 | The 55 cards only the Daredevil deck has, the same way | | 74 |

### Known faults looked at directly

Asked for with this work: "cancel" at the engine's own command-zone question should cancel the move, and the log should say when a counterspell is itself countered.
