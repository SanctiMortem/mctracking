# Disputed items of the seam work

One entry per item where my expectation, the blind second opinion and the engine don't all agree, or where the rule itself is in doubt. The lead session rules on each; nothing disputed is repaired before its ruling. Rule numbers are of the Comprehensive Rules, cited from memory.

Blind second opinions so far: 166 scenes (every scene that was triaged and a random fifth of the rest, picked with seed 20261226). The second judge saw the setup, the steps and the questions, never the expected answers or the engine's result. It gave the same answer on every question of 163 scenes; three differ (D-01 to D-03). (S-CC-14 is counted as the same: it wrote "true" for "on the battlefield".)

## Batch 1

### D-01 (S-DM-02): Gisela and an attack on a third player
- **Setup:** You: Olivia, Opulent Outlaw (commander, on the battlefield), Twinflame Tyrant. Opp: Gisela, Blade of Goldnight. Cara: nothing. All at 40.
- **Steps:** You attack Opp with Olivia and Cara with Twinflame Tyrant; no blocks. For Olivia's damage Opp applies Gisela's prevention first.
- **Question:** Cara's life.
- **Engine:** 28. **Expected:** 34. **Second opinion:** 28.
- **Readings:** A (34): I only counted the Tyrant's doubling. B (28): Gisela also doubles damage dealt to an opponent of her controller by any source, and Cara is an opponent of Opp: 3 × 2 × 2 = 12 (616.1, 120.4b).
- **Repair:** A: the engine must not apply Gisela here. B: none; the scene's expectation is corrected.
- **My view:** B; my expectation was wrong.
- **RULED (lead, 26 Dec 2026):** B. The expectation was wrong: 28.

### D-02 (S-DM-27): Old Gnawbone and another attacker's damage
- **Setup:** You: Old Gnawbone (commander, on the battlefield), Twinflame Tyrant, Relentless Assault in hand. Opp and Cara: no creatures. All at 40.
- **Steps:** You attack Opp with Old Gnawbone and Cara with the Tyrant. Then Relentless Assault; You attack Opp with Old Gnawbone alone.
- **Question:** Treasures at the end.
- **Engine:** 34. **Expected:** 28. **Second opinion:** 34.
- **Readings:** A (28): only Old Gnawbone's own 14 + 14 count. B (34): the ability is about any creature You control, so the Tyrant's 6 to Cara count too (510.3a).
- **Repair:** A: narrow the trigger. B: none; the expectation is corrected.
- **My view:** B; my expectation was wrong.
- **RULED (lead, 26 Dec 2026):** B. The expectation was wrong: 34.

### D-03 (S-CP-23): Kokusho, Miirym, Second Harvest, Rally the Galadhrim
- **Setup:** You: Miirym, Sentinel Wyrm; Kokusho, the Evening Star, Second Harvest and Rally the Galadhrim in hand. Opp and Cara: nothing that matters. All at 40.
- **Steps:** You cast Kokusho (Miirym makes a token that isn't legendary); Second Harvest copies that token; Rally the Galadhrim on the Kokusho card makes a legendary token.
- **Question:** Your life at the end.
- **Engine:** 50. **Expected:** 50. **Second opinion:** 55 (it agrees on every other question: 3 Kokushos, Cara at 35).
- **Readings:** A (50): the legend rule puts one Kokusho into the graveyard (704.5j); its trigger makes two opponents lose 5 each and You gain the 10 lost this way (603.10a). B (55): You gain 15, which needs three opponents or another death.
- **Repair:** A: none. B: another trigger is missing.
- **My view:** A; with two opponents nothing gives 15.
- **RULED (lead, 26 Dec 2026):** A. 50; the second opinion was wrong.

### D-04 (S-RZ-22, S-RZ-23): madness and another effect that exiles
- **Setup:** Opp discards Fiery Temper (madness) while Rest in Peace (S-RZ-22, Cara's) or Dauthi Voidwalker (S-RZ-23, Yours) is on the battlefield.
- **Steps:** The discard happens; Opp wants to apply madness.
- **Question:** Is Opp asked which effect applies first?
- **Engine:** not asked, madness is applied by itself; every other fact as expected. **Expected and second opinion:** asked.
- **Readings:** A: both replace the card's way to the graveyard, so the affected player chooses (616.1, 702.35a). B: the same rules, but the other option is never better for the discarding player, so the engine may choose for them.
- **Repair:** A: one more question when a second such effect applies. B: none; the scene's fact is dropped.
- **My view:** A by the rules; it costs one question in a rare case.
- **RULED (lead, 26 Dec 2026):** B, as a named exception. A choice between replacement effects may be skipped only when one order gives the chooser everything the other does. With madness first the card ends in exile either way and casting stays a "may". A likely answer is not enough.

### D-05: "for the first time each turn" on an ability gained later that turn
- **Setup:** A creature without the ability; an effect that gives it "whenever one or more counters are put on this creature for the first time each turn, draw a card" (Danny Pink).
- **Steps:** A counter is put on the creature; it gains the ability; another counter is put on it the same turn.
- **Engine:** triggers. Where the ability isn't about its own source, the engine counts events from before the ability was there, so it is not consistent with itself. **Expected:** in doubt. **Second opinion:** none.
- **Readings:** A: the words count the event over the turn, so the second time is not the first: no trigger (603.2c). B: the ability only looks at what happens while it is there: trigger.
- **Repair:** A: count from the turn's log in both forms. B: count from when the ability appeared in both forms.
- **My view:** A.
- **RULED (lead, 26 Dec 2026):** A. The whole turn counts, whenever the ability arrived; the engine counts from the turn's record in both forms.

### D-06: one loss of life or several from simultaneous combat damage
- **Setup:** A permanent that triggers whenever an opponent loses life.
- **Steps:** Two unblocked creatures deal combat damage to the same opponent at the same time.
- **Engine (from reading the code, not played):** one loss, so one trigger, per source. **Expected:** in doubt. **Second opinion:** none.
- **Readings:** A: each source's damage causes its own loss (120.3a; 119.9 says so for gaining life). B: the damage is one event (510.2), so it is one loss and one trigger (603.2c).
- **Repair:** A: none. B: join the losses of one damage event for each player.
- **My view:** A.
- **RULED (lead, 26 Dec 2026):** A, with less confidence than the others. No repair; scene S-DM-39 plays it.

### D-07: "as this is turned face up, put counters on it" with no abilities
- **Setup:** Hooded Hydra face down, enchanted by an Aura that takes all its abilities (Witness Protection).
- **Steps:** Its controller turns it face up.
- **Engine:** 5 counters. **Expected:** in doubt. **Second opinion:** none.
- **Readings:** A: the counters go on; the instruction is the card's own as it is turned up (614.1e, 708.8). B: none; the moment it is face up it has no abilities (613.1f), as with "enters with" under such an effect (614.12).
- **Repair:** A: none. B: ask whether the permanent would have the ability once face up, as is done for permanents entering.
- **My view:** B, by the same reasoning as 614.12, but no rule says it for turning face up. The matrix cell is marked "not applicable: disputed" until the ruling.
- **RULED (lead, 26 Dec 2026):** B, by analogy with 614.12: no rule states it. No counters and no "turned face up" trigger without abilities.

### D-08: an Aura that lost its enchant ability
- **Setup:** An Aura attached to a creature; an effect makes every enchantment lose all abilities.
- **Steps:** State-based actions are checked.
- **Engine (from reading the code, not played):** goes on checking the printed enchant ability; the Aura stays where that allows it. **Expected:** in doubt. **Second opinion:** none.
- **Readings:** A: stays, checked by its printed words (303.4c). B: without an enchant ability nothing says what it may enchant (702.5a, 613.1f), so either any object is legal or none is.
- **Repair:** A: none. B: the check reads the current abilities, and you say which of the two follows.
- **My view:** A in effect: the Aura stays. No deck card found that does this.
- **RULED (lead, 26 Dec 2026):** A. The Aura stays; the check reads its current abilities.

### D-09: a bare "it" after both a target and a later pick
- **Setup:** An ability that taps target creature, then has You sacrifice a creature, then counts something about "it".
- **Engine:** "it" is the target. **Expected:** in doubt. **Second opinion:** none.
- **Readings:** A: the last object named (608.2c). B: the target; a card that meant the other would say "the sacrificed creature".
- **Repair:** A: the last pick wins over a target. B: none, but the record should be able to say which.
- **My view:** B. No deck card found that needs it.
- **RULED (lead, 26 Dec 2026):** B. No change; the record may say which object is meant when a card needs it.

### D-10: three log lines (misleading text or not?)
- **a.** A permanent that enters tapped is logged as "Tapped X". A: names an action that didn't happen (110.5b, 603.2e). B: tells the state, misleads nobody. Repair for A: "enters tapped" in the line that says it entered.
- **b.** "Cast X" for a permanent spell is written when it resolves, after the lines of what was cast in answer. A: late and out of order (601.2i). B: one line per spell is the log's way. Repair for A: "X enters the battlefield" at that moment.
- **c.** A scry that keeps the card on top is logged as "Put X on the top of the library". A: nothing moved. B: 701.22a does put it there. Repair for A: "kept it on top".
- **My view:** A for all three; each is a small change of wording.
- **RULED (lead, 26 Dec 2026):** a: reword ("enters tapped"), a remark. b: A, misleading: a "cast" line at the moment of casting for every spell, and "enters the battlefield" as it resolves. c: reword ("kept it on top"), a remark, without naming the card to other seats.

### D-11 (S-LY-10): a step that wasn't legal
- The scene first had Unctus's ability activated after blocks; it can be activated only as a sorcery (602.5d) and the engine rightly refused. I moved the activation to the main phase after having seen the engine refuse it. The four expected results are the ones written before any play, and the engine gives them all.
- **Asked of you:** may the scene count as written, or should it be counted out of the seam scenes' first-run figures?
- **RULED (lead, 26 Dec 2026):** Counts, flagged "step corrected"; the refused activation is one more fact of the scene.

## Batch 2

### D-12: "do this only once each turn" on a permanent that left and came back
- **Setup:** You: a permanent with "Whenever …, you may …. Do this only once each turn."
- **Steps:** The ability triggers and You do it. The permanent is blinked. The ability triggers again in the same turn.
- **Question:** May You do it again?
- **Engine:** no (test zones-06 in `judgesZones.test.ts`). **The sweep of the "last known information" class expected:** yes. No blind second opinion yet.
- **Readings:** A (yes): the returned permanent is a new object with a new ability that has done nothing yet (400.7). B (no): 603.2h limits the player's action by "the ability's controller already took that action this turn", and the limit follows the player.
- **Repair:** A: the count is kept by object (id and when it entered), as for "triggers only once each turn"; zones-06 changes. B: none.
- **My view:** A, not firmly: 603.2h speaks of "this ability", and by 400.7 the returned permanent's is another one.
- **RULED (lead, 26 Dec 2026):** A. A new object with no memory of the old one (400.7); the limit is that ability's, of that object. Two triggers of the same object in one turn still allow it once. Done: `onceKey`, zones-06.

### D-13: "if that spell would be put into a graveyard, exile it instead" and a spell returned to its owner's hand
- **Setup:** You cast a card from your graveyard with a permission that says "If that spell would be put into your graveyard, exile it instead."
- **Steps:** Opp returns the spell to its owner's hand while it is on the stack.
- **Question:** Where is the card?
- **Engine (since the costs repair):** your hand. **The sweep expected:** exile. No blind second opinion yet.
- **Readings:** A (hand): the replacement names only the graveyard (614.1a); flashback, aftermath and jump-start are different, as they say "anywhere else" (702.34a, 702.127a, 702.133a). B (exile).
- **Repair:** A: none. B: these permissions join the "anywhere else" list.
- **My view:** A.
- **RULED (lead, 26 Dec 2026):** A. Only the graveyard is replaced: the card is in its owner's hand. No repair; the sweep's expectation was wrong.

### D-14: a "can't be made to sacrifice" permanent and an opponent's optional sacrifice
- **Setup:** You: Sigarda, Host of Herons. Opp's ability on You: "unless you sacrifice a permanent" or "you may sacrifice a permanent".
- **Question:** May You choose to sacrifice?
- **Engine:** no: the option isn't offered. No second opinion yet; the repair's author was unsure of the rule.
- **Readings:** A (no): the opponent's ability would cause the sacrifice, and "can't" beats "may" (101.2). B (yes): only being made to is stopped.
- **Repair:** A: none. B: the option is offered where the player chooses.
- **My view:** A: the words are "can't cause you to sacrifice", with nothing about choosing.
- **RULED (lead, 26 Dec 2026):** A. The option isn't offered, and the screen says which permanent stops it. The player's own costs and effects still let them sacrifice. Done: `canGive` in resolve.ts, seamReplace.test.ts.

## Batch 3: round 7 (engine cf0387f0)

First judge and blind second reader agree on 196 of the 205 items read twice. These are the rest, and those where a reader was unsure of the rule. 1 = first judge, 2 = second reader.

Rule fixed with these: leaving out what the choice turns on is misleading text; leaving out an incidental rider is a remark.

### D-15 (R7a-181): the reason given when a delayed exile does nothing
- **Setup:** You: Whip of Erebos returned Tilonalli's Summoner, which made three Elementals with X = 3; You have the city's blessing.
- **What happens:** the Elementals stay at the end step, rightly. Resolving the delayed ability, the engine notes: "Tilonalli's Summoner (delayed): what it was about isn't there any more, so nothing happens". Only one delayed ability was on the stack in that end step, the one under the Summoner's name; the transcript doesn't say what became of the Whip's.
- **1:** wrong, text (unsure): false reason, the tokens are there (603.7c, 702.131c). **2:** right.
- **Repair if wrong:** say the condition that failed; name the ability by what made it.
- **My view:** wrong, text: the tokens it speaks of are on the battlefield.

**RULED (lead, 27 Dec 2026):** wrong, text: it says of three tokens that are there that they aren't.

### D-16 (R7a-203): Cataclysmic Gearhulk, a single choice made without saying so
- **Setup:** Cara: Interface Ace (artifact creature), Lab Dragon. The Ace is kept as the artifact without asking (the only one). Then: "keep a creature; the rest are sacrificed [Interface Ace, Lab Dragon]".
- **1:** wrong, text (unsure): Cara isn't told the Ace is already safe, and reads that it dies if the Dragon is kept (608.2d). **2:** right.
- **Repair if wrong:** the question says what is already kept.
- **My view:** wrong, text: the choice hangs on it.

**RULED (lead, 27 Dec 2026):** wrong, text: the question must say what is already kept.

### D-17 (R7b-006): "until the end of their next turn (Opp's cards)"
- **Setup:** Bloodsoaked Insight on Opp. Note: "You may play Island, Esper Sentinel, Lab Relic until the end of their next turn (Opp's cards)". It lasts until the end of Your next turn (611.2a).
- **1:** wrong, text (unsure). **2:** by hand (unsure), for the underpaid Birds; nothing said of the note.
- **My view:** wrong, text: "their" reads as Opp's turn.

**RULED (lead, 27 Dec 2026):** wrong, text.

### D-18 (R7c-077): Roaming Throne's creature type question
- "It matters for: this becomes chosen type in addition to other types." The doubled triggers of other creatures of that type are not named.
- **1:** right. **2:** wrong, text (unsure).
- **My view:** wrong, text: the line sets out to say what the choice matters for and leaves out the main thing.

**RULED (lead, 27 Dec 2026):** wrong, text.

### D-19 (R7c-192): Wheel of Misfortune's secret number
- The question says who is dealt damage, not that everyone who didn't choose the lowest number discards and draws seven.
- **1:** right (unsure of something else). **2:** wrong, text.
- **My view:** wrong, text, for the same reason as D-18.

**RULED (lead, 27 Dec 2026):** wrong, text.

### D-20 (R7c-206, R7c-162): the engine asks a player for a fact it should know
- **R7c-206:** Omarthis cast with X = 0. "Satoru, the Infiltrator: is it true that the mana spent to cast it is 0? (603.4)", answered yes by the script. Outcome right. **1:** by hand (unsure). **2:** wrong, text (unsure): it names only Satoru, for whom mana was spent.
- **R7c-162:** "is it true that that much is at least 1?" when no counter was moved. **1 and 2:** wrong, text (both unsure).
- **Question:** both text, or a wrong result, since a player who answers in good faith the wrong way gets a wrong result?
- **My view:** text, because the outcome was right with the true answer; the cause goes in the register as its own class either way.

**RULED (lead, 27 Dec 2026):** wrong, text, both. The cause (a player asked for a fact the engine could not work out) is a class of its own; where the one asked was the computer, the same cause gave a wrong result in a live game that night. The repair is that the engine works the fact out and asks nobody.

### D-21 (R7b-073): "when you do" and a doubled token
- **Setup:** Ajani's ability makes a token and "when you do" deals damage; Elspeth doubles the token. The engine puts the damage on the stack twice: Opp 28, not 34.
- **1:** wrong, result. **2:** wrong, result (unsure). Both: 603.12, one action, one trigger.
- **My view:** wrong, result.

**RULED (lead, 27 Dec 2026):** first ruled a wrong result, on 603.12 alone. **Reversed the same night:** the card's official ruling (7 June 2024) and 603.12a say the ability triggers once for each token of that kind made. Expectation wrong, engine right. It is the same card as round 6's R6-190, whose repair and answer-key fact stand. The readers of round 7 had not been given the rulings; see "Checked against the official rulings" in docs/ENGINE_AUDIT.md.

### D-22: the earthbend note, the same line in 39 scenes
- "when this leaves the battlefield, put it onto the battlefield tapped". By 701.66a only when it dies or is exiled. All who remarked on it call it wrong, text. In four scenes the first judge let it pass: R7b-180, R7b-184, R7b-188 (there the second reader calls it wrong), R7b-200.
- **My view:** the same false line counts the same everywhere, so those four are wrong, text, too.

**RULED (lead, 27 Dec 2026):** the false line counts everywhere it stands: R7b-180, 184, 188 and 200 are text too. The rate is given as counted, and with that line counted once.

## Batch 4: round 8 (engine 64085d92)

First judge and blind second reader agree on 202 of the 208 items read twice: the 4 wrong boards or outcomes (R8a-127, R8a-212, R8b-109, R8c-024), the one choice asked without what it turns on (R8a-011, both unsure), 3 text faults (R8b-101; R8a-200 and R8b-041, both unsure, which the rule fixed in batch 3 settles as text faults), 12 by hand, 182 right. All 128 items of the random fifth of the "right" were confirmed. These are the six they disagree on. None of them can move the rate of wrong results by more than a rounding: it is 5 of 645 to 648.

### D-23 (R8b-009): Springheart Nantuko, the payment question names only one of its two outcomes
- **What happens:** "pay {1}{G} to create a token that's a copy of enchanted creature?" It doesn't say that without paying an Insect token is made. The board is right.
- **1:** right. **2:** wrong, text (unsure).
- **My view:** wrong, text. What you get for not paying is half of what the choice turns on.

**RULED (lead, 27 Dec 2026):** wrong, text: what you get if you don't pay is what the choice turns on.

### D-24 (R8c-067): Blasting Station, an old note printed again under a new question
- **What happens:** the note "nothing there fits, so there is nothing to choose" is written once, when the untap trigger resolves with the Station already untapped; then it is true. While the Station is being activated the transcript prints it twice more, beside a target question with five choices.
- **Checked:** the engine's whole list of notes holds it once at that point. A question leaves the last action's notes (`recent`) standing, and the staging kit prints them again. The table's two note banners (`notesToDo`, `notesChanged`) don't show this line at all; I haven't looked at the table on a phone.
- **1:** right (unsure). **2:** wrong, text (unsure).
- **My view:** right, with a repair all the same: a question should not carry the notes of the action before it.

**RULED (lead, 27 Dec 2026):** right: the engine wrote the note once; the repeat is the transcript's. The repair is kept.

### D-25 (R8c-182): Etali offers three cards that can't be cast this turn
- **What happens:** a lock stops all casting. Etali's trigger asks "cast any of them now without paying?" with three cards, takes all three, and only the notes after it say that none can be cast. The board is right.
- **1:** right (unsure). **2:** wrong, text (unsure).
- **My view:** wrong, text (608.2d: an option that can't be done isn't offered). Nothing on the board changes.

**RULED (lead, 27 Dec 2026):** wrong, text: an option that can't be taken is offered as if it could, and the reason comes only afterwards.

### D-26 (R8a-202): backing out of the block question after a refused "no block"
- **What happens:** a creature must block; "no block" is refused with its reason, rightly. When Opp then withdraws from the question, a note says the engine got stuck and the table should go on by hand, though the block can still be declared and is taken.
- **1:** by hand (unsure). **2:** right, silent about the note.
- **My view:** wrong, text: the note says something false. Neither reader called it that, so it is yours to say.

**RULED (lead, 27 Dec 2026):** wrong, text: a note that says the engine is stuck when it isn't is a false statement, whether or not a reader marked it.

### D-27 (R8a-004, R8a-216): a side try let through unpaid with a note
- **What happens:** the main line is right in both. In a try with no mana the engine lets the spell be cast and tells the player to pay by hand.
- **1:** by hand (unsure). **2:** right.
- **My view:** by hand, as the brief defines it. It leaves both rates' numerators alone.

**RULED (lead, 27 Dec 2026):** by hand, both: a play let through with a note.


### D-28 (R8a-220): asked whether no mana was spent on a spell cascade cast

Found by the answer key after the judging; both readers had it as "by hand". Not put to the lead as a dispute: counted as misleading text by the ruling on D-20, and reported to the lead with the final count.

### D-29 (R9-138): Sorrow's Path activated without its targets
- **What happens:** the engine lets the ability be activated and leaves the trade of the blockers to the players with a note, as its record says. It never asks for the two targets, so the ward of one of them never triggers, and the note says nothing about targets or ward.
- **1:** wrong, a choice (a missed trigger). **2:** by hand, unsure ("if that is held to be outside what the note hands over, this is a missed trigger").
- **My view:** wrong, a choice: the note covers only what it names. Counted so, which is the stricter of the two: 3 of 216 (1.4%, with R9-167); by hand it would be 2 of 215 (0.9%).
- Repaired either way: the engine now asks for the targets and trades the blockers itself.

### D-30 (R9-186, R9-217): a countered spell reaches the graveyard late, and the end is right
- **What happened:** the countered spell went to the graveyard after the rest of the counterspell's instructions, not before them (608.2c, 701.6a). In both scenes every board and every choice comes out right; only the order in the log was wrong. In other scenes the result would have been wrong (a count of that graveyard).
- **All the judges:** right. **The answer key, written blind:** fails.
- **Ruled by the lead (27 December): misleading text, both; not wrong results.** A wrong result is a wrong board, a wrong outcome or a choice taken away in the scene as played; a log that puts things in an order that didn't happen is misleading text (D-10b). What the answer key finds is counted as what it is. Wrong results 3 of 216, 1.4%; misleading text 3 of 216, 1.4%. With the other reading: 5 of 216, 2.3%.
- Repaired either way.

### D-31 (R12-039, R12-082): a note about a copy to come leaves out "this turn"
- **What happened:** Cursed Recording's tap ability resolves and the note says: "the next time You casts an instant or sorcery spell, copy it (You may choose new targets for the copy)". The card gives it for this turn only. The note names no limit; the engine itself drops the promise at end of turn. In both scenes the spell is cast at once, so every board and choice is right.
- **R12-039:** first judge right, with the omission as a remark; blind second reader misleading text, unsure ("when to cast is exactly what that note informs").
- **R12-082:** both judges right; the first gives the omission as a remark, unsure.
- **For misleading text:** what the player's choice turns on (cast now or keep the spell) is left out, and that is misleading by the rule for texts. **For a remark:** neither scene has that choice open in a way that matters, and the ability's own words stand on the card.
- **Ruled by the lead (28 December): misleading text, in both scenes.** The rule is about what the note leaves out, not about whether this play happened to cast at once: without "this turn" it leaves out what the choice to cast now or keep the spell turns on. The same note is the same fault wherever it appears; the judges' "right" on R12-082 doesn't change the note. The general fact written with the repair then found the same note in R12-050 and R12-112, so 4 of 218, 1.8% (0.7 to 4.6%).

## Thirty undisputed scenes, picked at random (seed 20261226)

The engine agrees with all of these expectations. They are here so that the judging itself can be checked.

**Checked by the lead (26 Dec 2026):** 27 worked through from the rules, all agreed. Not checked for want of the card's text: S-LY-29, and the parts of S-DM-29 and S-CP-10 that hang on Goldlust Triad and Pyrotechnic Performer. No objection to those.

### S-CC-27
- **Setup:** You: 9 Island, Brazen Borrower (its Adventure is Petty Theft) in hand. Opp: Aven Interrupter, Lab Ox. Cara: Lab Kill in hand.
- **Steps:** 1. You cast Petty Theft on Lab Ox, paying with Islands; it resolves 2. You try to cast Petty Theft from exile on Aven Interrupter 3. You cast Brazen Borrower from exile, paying with Islands; it resolves 4. Cara casts Lab Kill on Brazen Borrower; it resolves 5. You try to cast Brazen Borrower from the graveyard
- **Expected:**
  - Where are Brazen Borrower and Lab Ox after Petty Theft resolves? **You exile, Opp hand** (716.3d)
  - How many of the 9 Islands are untapped then? **7** (716.3a)
  - Could You cast Petty Theft from exile? **false** (716.3d)
  - How many Islands are untapped once Brazen Borrower has resolved? **2** (601.2f)
  - Could You cast Brazen Borrower from the graveyard? **false** (601.3)

### S-CP-06
- **Setup:** You: Reality Shift and Sakashima's Student in hand. Opp: Lab Bear; the top card of Opp's library is Lab Dragon. Cara: nothing that matters.
- **Steps:** 1. You cast Reality Shift on Opp's Lab Bear 2. You cast Sakashima's Student for its mana cost; it enters as a copy of Opp's face-down creature 3. Opp turns the manifested Lab Dragon face up for its mana cost 4. You try to turn Sakashima's Student face up
- **Expected:**
  - Power/toughness of Lab Dragon at the end **5/5** (708.8)
  - Power/toughness of Sakashima's Student at the end **2/2** (707.2b)
  - Does Sakashima's Student have flying? **false** (708.2)
  - Is Sakashima's Student a Dragon? **false** (708.2)
  - Could You turn Sakashima's Student face up? **false** (707.2)

### S-CP-10
- **Setup:** You: Trail of Mystery and Pyrotechnic Performer; Thelonite Hermit is the only card in hand. Opp: nothing that matters. Cara: Lab Blink in hand. Everybody at 40.
- **Steps:** 1. You cast Thelonite Hermit face down (morph); it resolves 2. You say yes to any search and take a Forest 3. Cara casts Lab Blink on the face-down creature; everything resolves
- **Expected:**
  - Power/toughness of the Hermit before Lab Blink **2/2** (708.2)
  - Power/toughness of the Hermit at the end **1/1** (400.7)
  - How many Saprolings does You control? **0** (708.8)
  - Opp's life **40** (708.8)
  - Cards in You's hand **1** (603.6a)

### S-CP-12
- **Setup:** You: Scroll of Fate, Skirk Alarmist and Pyrotechnic Performer; Lab Zap is the only card in hand. Opp: nothing that matters. Cara: Blood Artist. Everybody at 40.
- **Steps:** 1. You activate Scroll of Fate and manifest Lab Zap 2. You activate Skirk Alarmist on that face-down creature 3. The game goes on to Opp's upkeep; Cara's Blood Artist targets Opp every time it triggers
- **Expected:**
  - Where is Lab Zap after Skirk Alarmist's ability resolved? **You battlefield** (701.40g)
  - Its power/toughness then **2/2** (701.40g)
  - Opp's life then **40** (701.40g)
  - Where is Lab Zap in Opp's upkeep? **You graveyard** (603.7c)
  - Opp's life in Opp's upkeep **39** (603.10a)

### S-CZ-10
- **Setup:** You: commander Skullbriar, the Walking Grave on the battlefield with four +1/+1 counters, The Ozolith, empty hand. Opp: Lab Bounce in hand. Cara: Blood Artist.
- **Steps:** 1. Opp casts Lab Bounce on Skullbriar 2. If You is asked about the command zone, You says yes; everything resolves 3. You cast Skullbriar from the command zone; it resolves
- **Expected:**
  - Where is Skullbriar after Lab Bounce? **You command** (903.9b)
  - How many +1/+1 counters are on The Ozolith at the end? **4** (603.10a)
  - Power/toughness of Skullbriar at the end **5/5** (122.2, 101.1)
  - Cara's life (starts at 40) **40** (700.4)

### S-CZ-36
- **Setup:** You: Zulaport Cutthroat; Control Magic and Lab Wrath in hand. Opp: Lab Ox, Lab Bear, Bastion of Remembrance (already there). Cara: one Island.
- **Steps:** 1. You cast Control Magic on Opp's Lab Ox; it resolves 2. You cast Lab Wrath; everything resolves
- **Expected:**
  - You's life at the end (starts at 40) **41** (603.10a)
  - Opp's life at the end (starts at 40) **39** (603.10a)
  - Cara's life at the end (starts at 40) **37** (603.10a)
  - Where are Lab Ox and Control Magic at the end? **Opp graveyard, You graveyard** (400.3, 704.5m)

### S-DM-01
- **Setup:** You: Torbran, Thane of Red Fell, Twinflame Tyrant, Lab Dragon (red). Opp and Cara: no creatures. All at 40 life.
- **Steps:** 1. You attack Opp with Twinflame Tyrant and Cara with Lab Dragon; no blocks 2. For the damage to them, Opp applies Twinflame Tyrant's effect first; Cara applies Torbran's effect first
- **Expected:**
  - Opp's life (starts at 40) **32** (616.1)
  - Cara's life (starts at 40) **26** (616.1f)
  - Was Opp asked which of the two effects applies first? **true** (616.1)
  - Was Cara asked which of the two effects applies first? **true** (616.1)

### S-DM-03
- **Setup:** You: Sorin Markov with 4 loyalty, Lab Dragon, Rampaging Baloths, Lab Ox. Opp: Archon of Sun's Grace. Both at 40 life.
- **Steps:** 1. You activate Sorin's −3 on Opp (life total becomes 10) 2. You attack Opp with Lab Dragon, Rampaging Baloths and Lab Ox; Archon of Sun's Grace blocks Lab Ox 3. Combat damage
- **Expected:**
  - Opp's life after Sorin's ability **10** (119.5)
  - Has Opp lost the game after combat? **false** (704.5a)
  - Opp's life after combat **2** (120.3f)
  - Where is Lab Ox? **You graveyard** (704.5g)

### S-DM-05
- **Setup:** You: Rampaging Baloths. Opp: Lab Dragon, Snakeskin Veil in hand. Cara: Lab Zap in hand. All at 40 life.
- **Steps:** 1. You attack Opp with Rampaging Baloths 2. Before blocks Cara casts Lab Zap on Lab Dragon; it resolves 3. Lab Dragon blocks Baloths 4. Opp casts Snakeskin Veil on Lab Dragon; it resolves 5. You assign 3 damage to Lab Dragon and 3 to Opp
- **Expected:**
  - Lab Dragon's power/toughness just before damage **6/6** (122.1a)
  - Opp's life (starts at 40) **37** (702.19b)
  - Where is Lab Dragon? **Opp graveyard** (120.6)
  - Where is Rampaging Baloths? **You graveyard** (704.5g)

### S-DM-19
- **Setup:** You: Lab Ox, Savage Smash in hand. Opp: Lab Bear, Lab Blink in hand. Cara: Lab Zap in hand.
- **Steps:** 1. You cast Savage Smash targeting your Lab Ox and Lab Bear 2. In response Opp casts Lab Blink on Lab Bear; it resolves, then Savage Smash resolves 3. Cara casts Lab Zap on Lab Ox; it resolves
- **Expected:**
  - Lab Ox's power/toughness after Savage Smash **5/5** (608.2b)
  - Where is Lab Bear after Savage Smash? **Opp battlefield** (701.14b)
  - Where is Lab Ox after Lab Zap? **You battlefield** (701.14b)

### S-DM-21
- **Setup:** You: Warstorm Surge, Archon of Sun's Grace in hand. Opp: Lab Kill in hand. Cara: nothing. All at 40 life.
- **Steps:** 1. You cast Archon of Sun's Grace; it resolves and Warstorm Surge triggers, targeting Cara 2. With the trigger on the stack Opp casts Lab Kill on the Archon; everything resolves
- **Expected:**
  - Where is the Archon once Lab Kill has resolved? **You graveyard** (701.8a)
  - Cara's life (starts at 40) **37** (608.2h)
  - Your life (starts at 40) **43** (702.15c)

### S-DM-29
- **Setup:** You: Goldlust Triad and Neriv, Heart of the Storm (both there since earlier turns). Opp, Cara and Dani: no creatures. All at 40 life.
- **Steps:** 1. You attack Opp with Goldlust Triad only; you create a myriad token for Cara and one for Dani 2. No blocks; combat damage; triggers resolve; combat ends
- **Expected:**
  - How many Goldlust Triads do you control before blocks? **3** (702.116a)
  - Life of Opp, Cara and Dani (each starts at 40) **36, 32, 32** (120.4b)
  - How many Treasures do you control? **3** (510.3a)
  - How many Goldlust Triads do you control after combat? **1** (702.116a)

### S-DM-33
- **Setup:** You: Noxious Gearhulk, Rogue's Passage, Lab Kill in hand. Opp: Lab Bear, Lab Ox. Both at 40 life.
- **Steps:** 1. You attack Opp with Noxious Gearhulk; Lab Bear and Lab Ox block it 2. After blocks you activate Rogue's Passage on the Gearhulk, then cast Lab Kill on Lab Ox; both resolve 3. Combat damage
- **Expected:**
  - Opp's life (starts at 40) **40** (506.4a)
  - Where is Lab Bear? **Opp graveyard** (510.1c)
  - Where is Noxious Gearhulk? **You battlefield** (704.5g)

### S-LY-05
- **Setup:** You: Ashaya, Soul of the Wild (enchanted by Opp's Unable to Scream), Ulvenwald Hydra, Lab Bear, 3 Forest. Opp: Lab Kill in hand. Cara: Lab Zap in hand.
- **Steps:** 1. Cara casts Lab Zap on Ulvenwald Hydra and it resolves 2. Opp casts Lab Kill on Ashaya and it resolves
- **Expected:**
  - Ashaya's power/toughness at the start **0/2** (613.4b)
  - Is Lab Bear a land at the start? **true** (613.1d, 613.6)
  - Ulvenwald Hydra's power/toughness at the start **6/6** (613.4a)
  - Where is Ulvenwald Hydra after Lab Zap resolves? **You battlefield** (704.5g)
  - Where is Ulvenwald Hydra at the end? **You graveyard** (611.3a, 704.5g)
  - Is Lab Bear a land at the end? **false** (611.3b)

### S-LY-08
- **Setup:** You: Nylea, God of the Hunt, Elvish Archdruid, Eladamri, Korvecdal, Leaf-Crowned Visionary in hand. Opp: Lab Kill in hand. Cara: no creatures, 40 life.
- **Steps:** 1. You attack Cara with Nylea and Eladamri 2. Before blocks Opp casts Lab Kill on Elvish Archdruid and it resolves 3. No blocks; combat damage 4. In the second main phase You cast Leaf-Crowned Visionary and it resolves
- **Expected:**
  - Is Nylea a creature after Elvish Archdruid dies? **false** (700.5, 611.3a)
  - Does Eladamri have trample after Elvish Archdruid dies? **true** (611.3b)
  - Cara's life after combat (starts at 40) **37** (506.4, 510.1)
  - Nylea's power/toughness at the end (type line if it isn't a creature) **6/6** (700.5, 611.3a)
  - Is Nylea tapped at the end? **true** (508.1f)

### S-LY-29
- **Setup:** You: Yavimaya, Cradle of Growth, Island, Lab Relic, Toph, the First Metalbender and Rockalanche in hand; no other lands or artifacts. Opp: Skullclamp, Lab Kill in hand.
- **Steps:** 1. You cast Toph, the First Metalbender and it resolves 2. You cast Rockalanche on Lab Relic and it resolves 3. Opp casts Lab Kill on Lab Relic; everything resolves
- **Expected:**
  - Is Lab Relic a Forest once Toph is on the battlefield? **true** (613.8a, 613.8b)
  - Is Opp's Skullclamp a land then? **false** (611.3a)
  - Lab Relic's power/toughness after Rockalanche resolves **3/3** (701.66a, 613.8b)
  - Where is Lab Relic at the end? **You battlefield** (701.66a)
  - Is Lab Relic a creature at the end? **false** (400.7)

### S-LY-31
- **Setup:** You: Rabbit Battery with one +1/+1 counter, Lab Bear, Tempered Steel, Lab Wrath in hand. Cara: Lab Ox.
- **Steps:** 1. You activate reconfigure of Rabbit Battery targeting Lab Bear and it resolves 2. You cast Lab Wrath and it resolves
- **Expected:**
  - Rabbit Battery's power/toughness at the start **4/4** (613.4c)
  - Is Rabbit Battery a creature while attached? **false** (702.151b)
  - Lab Bear's power/toughness with Rabbit Battery attached **3/3** (613.4c)
  - Where is Lab Bear at the end? **You graveyard** (701.8a)
  - Rabbit Battery's power/toughness at the end (where it is, if it left) **4/4** (702.151b, 205.1a)

### S-LY-32
- **Setup:** You: Unable to Scream in hand. Cara: Skysovereign, Consul Flagship, Lab Ox.
- **Steps:** 1. In your main phase Cara crews Skysovereign by tapping Lab Ox and it resolves 2. You cast Unable to Scream on Skysovereign and it resolves 3. The turn ends; Opp's whole turn passes; it is Cara's main phase 4. Cara tries to crew Skysovereign
- **Expected:**
  - Skysovereign's power/toughness once crewed **6/5** (301.7b)
  - Skysovereign's power/toughness once enchanted **0/2** (613.4b)
  - Skysovereign's power/toughness on Cara's turn (type line if it isn't a creature) **0/2** (611.3a, 613.1d)
  - Where is Unable to Scream on Cara's turn? **You battlefield** (303.4c, 704.5m)
  - Could Cara crew Skysovereign on their own turn? **false** (613.1f)

### S-LY-36
- **Setup:** You: Lab Bear, Lab Ox, Final Showdown in hand. Opp: Magda, Brazen Outlaw with an indestructible counter. Cara: Nylea, God of the Hunt, Elvish Archdruid, Eladamri, Korvecdal. Dani: Purphoros, God of the Forge (nothing else).
- **Steps:** 1. You cast Final Showdown choosing all three modes (all creatures lose all abilities; a creature you control gains indestructible; destroy all creatures) 2. It resolves; You choose Lab Bear for the second mode
- **Expected:**
  - Does Magda have indestructible at the start? **true** (122.1b)
  - Where is Magda at the end? **Opp graveyard** (613.1f, 613.7b, 122.1b)
  - Where is Lab Bear at the end? **You battlefield** (608.2c, 613.7b, 702.12b)
  - Where is Nylea at the end? **Cara graveyard** (700.5, 613.1f)
  - Where is Purphoros at the end? **Dani battlefield** (700.5)

### S-PL-34
- **Setup:** Four players at 40 life. You: Exsanguinate in hand. Opp: Teferi's Protection in hand.
- **Steps:** 1. You cast Exsanguinate with X = 3 2. In response Opp casts Teferi's Protection 3. Everything resolves
- **Expected:**
  - Life of Opp, Cara and Dani at the end **40, 37, 37** (101.2)
  - Your life at the end **46** (608.2c)
  - Where is Teferi's Protection? **Opp exile** (701.13a)

### S-RZ-04
- **Setup:** You: Reyhan, Last of the Abzan as commander in the command zone, Hardened Scales, Lab Bear. Opp: Lab Ox, 1 Lab Bounce in hand.
- **Steps:** 1. You cast Reyhan from the command zone; it resolves 2. Opp casts Lab Bounce on Reyhan 3. You put Reyhan into the command zone instead of the hand 4. If Reyhan triggers, You target Lab Bear and say yes
- **Expected:**
  - How many +1/+1 counters are on Reyhan once it is on the battlefield? **4** (614.1c)
  - Where is Reyhan at the end? **You command** (903.9b)
  - What are Lab Bear's power and toughness at the end? **7/7** (603.10a)
  - How many cards are in You's hand? **0** (903.9b)

### S-RZ-09
- **Setup:** You: Kitchen Finks. Opp: Vorinclex, Monstrous Raider. Cara: 1 Lab Kill in hand. Dani: 1 Lab Kill in hand. You at 40 life.
- **Steps:** 1. Cara casts Lab Kill on Kitchen Finks; everything resolves 2. Dani casts Lab Kill on Kitchen Finks; everything resolves
- **Expected:**
  - What are the power and toughness of Kitchen Finks after the first Lab Kill? **3/2** (122.6a)
  - How many -1/-1 counters are on it then? **0** (614.1a)
  - Where is Kitchen Finks at the end? **You battlefield** (702.79a)
  - You's life (starts at 40) **44** (603.6)

### S-RZ-10
- **Setup:** You: Pyreheart Wolf with a finality counter, Zulaport Cutthroat, Lab Bear, 1 Lab Wrath in hand. Cara: Lab Dragon with a finality counter, 1 Lab Bounce in hand. Everybody at 40 life.
- **Steps:** 1. You cast Lab Wrath 2. With Lab Wrath on the stack, Cara casts Lab Bounce on Lab Dragon; it resolves 3. Lab Wrath resolves; everything resolves
- **Expected:**
  - Where is Pyreheart Wolf? **You exile** (122.1h)
  - Where is Lab Dragon? **Cara hand** (122.1h)
  - You's life (starts at 40) **42** (603.2g)
  - Dani's life (starts at 40) **38** (603.10a)

### S-RZ-20
- **Setup:** You: Lab Elf, Arwen, Weaver of Hope and Lab Ox in the graveyard, 1 Victimize and 1 Lab Bear in hand.
- **Steps:** 1. You cast Victimize targeting Arwen and Lab Ox; as it resolves You sacrifice Lab Elf 2. You cast Lab Bear; it resolves
- **Expected:**
  - How many +1/+1 counters are on Lab Ox? **0** (614.12)
  - Is Lab Ox on the battlefield and tapped after Victimize? **true** (614.1d)
  - What are the power and toughness of Arwen? **2/1** (614.12)
  - What are the power and toughness of Lab Bear? **3/3** (614.1d)

### S-ST-05
- **Setup:** You: Vendetta in hand. Opp: Lab Ox, Slippery Bogbonder in hand. Cara: Lab Bounce in hand.
- **Steps:** 1. You cast Vendetta on Lab Ox 2. Cara casts Lab Bounce on Lab Ox 3. Opp responds with Slippery Bogbonder; its enters ability targets Lab Ox, and no counters are moved 4. Everything resolves
- **Expected:**
  - Where is Lab Ox? **Opp battlefield** (702.11b)
  - Your life (starts at 40) **40** (608.2b)
  - How many hexproof counters does Lab Ox have? **1** (122.1b)
  - Where is Lab Bounce? **Cara graveyard** (608.2b)

### S-ST-07
- **Setup:** You: Young Pyromancer, Exsanguinate in hand. Opp: Storm-Kiln Artist, Twincast in hand. Cara and Dani: nothing.
- **Steps:** 1. You cast Exsanguinate with X = 3 2. Opp responds with Twincast on Exsanguinate 3. The triggered abilities, Twincast and the copy resolve, then the rest
- **Expected:**
  - Opp's life right after the copy resolves (everybody starts at 40) **49** (707.10)
  - Your life at the end **46** (707.10)
  - Cara's life at the end **34** (707.10)
  - How many Treasures does Opp have at the end? **2** (707.10)
  - How many Elemental tokens do you have at the end? **1** (707.10)

### S-TR-01
- **Setup:** You: Blood Artist, Lab Bear, Lab Wrath in hand. Opp: Zulaport Cutthroat, Lab Ox. Cara: Poison-Tip Archer. Dani: nothing. Everybody at 40.
- **Steps:** 1. You cast Lab Wrath and it resolves 2. Every Blood Artist trigger targets Dani 3. All triggers resolve
- **Expected:**
  - How many triggered abilities are on the stack after Lab Wrath has resolved? **11** (603.10a)
  - Which card is the source of the ability on top of the stack then? **Poison-Tip Archer** (603.3b)
  - You's life at the end **39** (603.10a)
  - Opp's life at the end **38** (603.10a)
  - Cara's life at the end **38** (603.10a)
  - Dani's life at the end **29** (603.10a)

### S-TR-15
- **Setup:** You: Whip of Erebos; Lab Dragon in the graveyard; Lab Blink in hand. Opp: Lab Kill in hand.
- **Steps:** 1. You activates Whip of Erebos on Lab Dragon and it resolves 2. You casts Lab Blink on Lab Dragon and it resolves 3. The game goes to You's end step; everything resolves 4. Still in that end step, Opp casts Lab Kill on Lab Dragon and it resolves
- **Expected:**
  - Does Lab Dragon have haste after the Whip returns it? **true** (613.1)
  - Does Lab Dragon have haste after Lab Blink? **false** (400.7)
  - Where is Lab Dragon once the end step's triggers have resolved? **You battlefield** (603.7c)
  - Where is Lab Dragon after Lab Kill? **You graveyard** (400.7)

### S-TR-16
- **Setup:** You: Sneak Attack; Lab Dragon and Lab Ox in hand. Opp: nothing. Cara: Blood Artist. Everybody at 40.
- **Steps:** 1. In the main phase You activates Sneak Attack and puts in Lab Dragon 2. The game goes to You's end step; everything resolves (Blood Artist targets You each time) 3. Still in that end step You activates Sneak Attack and puts in Lab Ox 4. The game goes on to Opp's main phase 5. The game goes on to Opp's end step; everything resolves
- **Expected:**
  - Where is Lab Dragon once the triggers of You's end step have resolved? **You graveyard** (603.7)
  - Where is Lab Ox in Opp's main phase? **You battlefield** (513.2)
  - Cara's life in Opp's main phase **41** (513.2)
  - Where is Lab Ox once Opp's end step triggers have resolved? **You graveyard** (513.2)
  - You's life at the end **38** (603.2)

### S-TR-32
- **Setup:** You: The Eldest Reborn with 2 lore counters, Cankerbloom. Opp: Starfield Mystic in the graveyard. Cara: Lab Dragon in the graveyard.
- **Steps:** 1. You activates Cankerbloom, sacrificing it, choosing proliferate, and gives The Eldest Reborn a counter 2. Its trigger targets Starfield Mystic 3. Everything resolves
- **Expected:**
  - Was You offered Cankerbloom and Lab Dragon as targets of the Saga's trigger? **true** (603.3d)
  - Where is The Eldest Reborn while its trigger is on the stack? **You battlefield** (715.4)
  - Who controls Starfield Mystic at the end? **You** (110.2)
  - Power and toughness of Starfield Mystic at the end **3/3** (715.4)
  - Where is The Eldest Reborn at the end? **You graveyard** (715.4)

