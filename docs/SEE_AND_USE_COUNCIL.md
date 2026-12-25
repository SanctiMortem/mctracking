# See it and use it: the council of 25 December 2026

Question: for every mechanic the engine supports, can a person at the table **see** its state, see **why** (the card that causes it), and **act** on it at the right moment, on the phone, in English and in Spanish?

Verdicts: **fine**; **unclear** (it is on the screen, but the reason, the words or the moment is missing); **engine-only** (the engine knows it, the player doesn't).

## Result

| | Fine | Unclear | Engine-only | Not judged |
|---|---|---|---|---|
| Before | 53 | 71 | 12 | 2 |
| After | 130 | 4 | 2 | 2 |

138 rows, below. "After" is what the code and its tests say; see *How it was checked* for what was seen on a screen and what wasn't.

"Before" comes from reading the code. The playtests then found about 25 more problems, several in rows the reading had called fine (the combat summary, the turn label, backing out of a question). Those are fixed or listed under *What is left*, so "Before" was a little worse than the table says.

Not judged: prevention choices (read lightly), votes (no card in the records uses them).

## What was fixed

The ones a real game hits most, first.

1. **The rules run past the moment you hold a trick for.** With automatic passing, nobody got priority after blocks. Now both sides of a combat stop there while they hold any card (only the number of cards is read, so nothing leaks). Against the computer, "Stop when I could respond" also stops in its end step.
2. **Lit buttons that can't work.** A tapped creature, a new one, too little loyalty, nothing to sacrifice, no legal target: the button is off, keeps its name and says why under it. The reason comes from the engine's own cost and target checks (`cantDo`, `rules/engine/live.ts`), so the two can't disagree. It errs toward "it can" when a choice not made yet decides.
3. **"Take it back" that wasn't.** On a trigger's target it paused the rules for the whole table. It now shows only when the cast can really be taken back; otherwise the sheet says the target has to be chosen (603.3d).
4. **On a guest's phone, "This turn" and "Coming up" were the host's.** Life lost, lands left, cost reductions and delayed triggers were read from the wrong seat (`swapOverlaySeats`).
5. **State that never reached the card:** abilities another card gave it (with their button), a lost keyword, damage by toughness, extra blocks, "can't be blocked by…", summoning sickness (first line of the panel), what a Saga or a station does next, a double-faced card's other side.
6. **State that never reached the player:** rules that permanents put on a player ("can't lose", "can't cast in your turn", what attacking them costs), who is choosing what, why somebody is out, the end of a shared game, which card gave an extra turn, an extra combat or a skipped step.
7. **Combat:** what an attack costs before you choose it, why a creature can't attack, "lethal", both damage steps, and a banner when the engine changes your attack.
8. **A rival's face-down card** opened as a blank. Its size, counters and effects are public and are shown; its name never is.
9. **Order:** cards kept on top after a scry of 2 or more, and cards put on the bottom "in any order".
10. **Spanish:** the sheets, combat marks, refusals, questions, chips and durations were English inside a Spanish app. Card names, card types, keywords, creature types and counter names stay English, as in the rest of the table.
11. **Panel on a short phone (320x568):** the main button ran under the bottom bar when there were two rows of buttons. The card gives way now.
12. **What the playtests found on the screen** (2 and 4 seats, 320x568 and 375x812):
    - "Last combat" left out an attacker that died, and was gone before the attacked player could read it. Both are kept now, and creatures the combat will kill say so before damage.
    - The "attacks you" warning says poison as well as damage, and a tap on an attacker opens it.
    - The turn label keeps saying whose turn it is while something is on the stack.
    - A blocked attacker still says whom it attacks, with 3 or more players.
    - "Cancel" is gone where it only asked the same thing again (a commander that died, trigger order).
    - "I'll do it by hand" no longer says, in English, that the engine got stuck.
    - An ability that is off keeps its reason on its own line, instead of losing it behind a long text.
    - Costs draw mana symbols and explain themselves in Spanish ("impuesto de comandante").
    - An opponent's commander shows its tax when you open it.
    - Undo against the computer went back to the computer's pass, which it made again at once, so the button seemed dead. It goes back to your own last decision now, and is off when there is none.
    - A spell on the stack says "on the stack" in your hand, and can't be discarded from there.
    - Question titles show whole. A pick no longer stays lit in the next question.
    - The pass settings sheet fits a short screen, with its title and close button.
    - A slightly slow tap (300 to 350 ms) opens a card. It counted as neither a tap nor a long press.
    - A reveal goes by itself once its step is over. "Edited" shows only when a person corrected the stack. A Curse says whose it is.
13. **What the interactions council's playtest notes ask the table to show:** kept mana says it is kept and by which card; restricted mana says what it can pay; running totals on "total power N"; the result of each order when two effects apply (616.1); the revealed top card on the closed zones button; several Treasures at once ("Use N"); "Copy" on token copies; from which zone and thanks to which card you may cast; a free cast with no legal target is said before you accept.

## What is left, and why

1. **By-hand notes are English.** About 170 sentences built in the engine. They need to travel as data, as questions already do (`rules/stack/ask.ts`). One change of its own, not a patch.
2. **The game log is English and gives no cause.** It now says who, "died", "was sacrificed", "discarded". "Ana loses 3 life (Blood Artist)" needs log lines as data too; the same work as 1.
3. **What a card does, in Spanish, for some effects.** Under a question the line is Spanish when every effect has its words; look-at-the-top, "for each" and a few others stay English.
4. **The Ring tempts you** (4 cards) and **banding or a cost to block** (rare): no state in the engine. A note and the By hand tools cover them.
5. **Upkeep and end step at shared tables** go by unless you hold priority. That is a pace choice for the owner (proposal 1).
6. **Buttons for overload, bestow, disturb, sneak and other special casts** get the timing check only, not the target check.
7. **A board wipe under Blood Artist asks for a player once per death.** Each question now says which one it is, whose death it is and what it does ("3 of 14 · set off by Bear · …"), but there is no "all of them on this player". That needs an answer the engine applies to every like trigger.
8. **While those questions are asked, the creatures are still drawn on the table,** because the engine replays the whole step once it has every answer. The question names the death; the picture is late.
9. **A copy effect with a limit** (Mockingbird with X) doesn't say why some creatures aren't offered.
10. **Restrictions the engine only has as English words** ("anything but …") stay English in the Spanish pay sheet.

## Proposals (layout or pace; not coded)

For the owner:

1. **Which steps stop at a shared table.** Today both players of a combat stop after blocks while they hold any card. Upkeep and end step still go by. Options: leave it, or stop there too for whoever holds a card (slower, leaks nothing).
2. **"Stop at their end step"** as a third choice of Hold. It is what most people hold for.

For the table's layout:

3. A small line after an automatic pass ("Passed: declare blockers"), with one tap to hold next time. It answers "why didn't it stop?".
4. A "what happened" strip for whoever looked away, grouped by card ("Blood Artist: Ana −3, Beto +3"). It needs the log as data.
5. Opponent details in one tap: life, hand, poison, commander damage and tax together.
6. The forecast while you choose blockers: "if you block like this you go 12 → 7".
7. Player badges as an icon with a number. Words like "Can't cast…" are cut to five letters on the chip; the sheet has them whole.
8. "+N" when a card has more keyword chips than fit. Today the extra ones are dropped.
9. A "Now" block at the top of the card's panel for what is temporary, above what is permanent.
10. Trigger order and "back on top" order as card pictures instead of rows of text.
11. On a target question the cards should come first. At 320x568 the title, the ability and "See them on the table" push them, and the line saying whose card it is, below the fold.
12. Seen at 320x568 and left to the layout session (its folder has the note): the closed hand covers the button back to your table; the view stays on an opponent's board when your turn starts; Discard sits under Advance; the third opponent's chip is cut, so 29 life reads as "2".

## Follow-ups outside this task

- By-hand notes and the game log as data, in both languages and with the cause (left 1 and 2).
- "Life your opponents lost this turn" is unknown with 3 or more players (`rules/engine/conditions.ts`), so Bloodsoaked Insight gets no discount there.
- A test that draws one fixed scene in Spanish and fails on common English words would stop leftovers from coming back.
- Look on a screen at the rows marked "with their branch" or "not checked" in the list below.
- `soloWayForward.test.ts` takes 3 to 4 minutes (two tests where the engine gives up on an endless loop). It was as slow on `develop`.

## The interactions council's "table must show" list

Its document (`docs/INTERACTIONS_COUNCIL.md`) came out as this work ended. Its "to check or build" items:

| Item | Here |
|---|---|
| Permissions to cast: card, cost, zone, how long | shown; the Cast button names the zone and the card that allows it |
| Retrace row under Six, and the land to discard | with their branch |
| Hit counters on exiled cards; the Soul-Jar's cards as castable | counters in exile are shown; the Jar is with their branch |
| Searches with several picks (The World Tree) | work: several picks, and "Take nothing" |
| Secret Invasion's optional target | not checked |
| Two target questions with the same text (Calix) | fixed: a pick no longer goes on to the next one |
| What restricted mana may pay for; mana kept past its step | fixed, in the pay sheet, the Mana button and its sheet |
| Haste on the permanent; a copy's real size | shown; token copies now say "Copy" |
| The number each replacement order gives | fixed for counters, damage and life; tokens had it; which draw replacement goes first has none |
| Many identical triggers | no question when text and targets match; otherwise "Keep this order" is one tap |
| Several Treasures in one pick | fixed: "Use N" |
| The revealed top card, also when it can't be cast | fixed: on the closed zones button |
| "Total mana value" and a kicker left short, in Spanish | the total is in both languages; the kicker's refusal comes from their branch and is still English |

Its work is merged here. Where both had built the same thing there is one now: totals and "all different" limits come from its `groupLimits`, with this council's translated lines; a trigger's target says it must be chosen; ordering knows first, newest and top.

## When shipping

The engine changed (stops after blocks, what "last combat" keeps, the wrong-seat fix), so the table worker needs a deploy together with the app update. The new saved fields (`fought`, `gone`, `attackedIn`) are optional: old games load as before. No database change.

## How it was checked

- **Read:** three audits of the code, one row per mechanic, with short scripts run against the engine for the doubtful ones.
- **Tests:** each fix has one, rendered with the real components where the fix is on the screen.
- **Played:** four sessions in the web preview with real decks and the computer: 2 seats at 320x568 in Spanish, 4 seats at 375x812 in English, special mechanics in Spanish, and 4 seats at 320x568 in Spanish on the fixed build, plus my own checks of the panel, the attack cost and the questions.

"After" in the table is what the code and tests say. Only part of the rows were seen on a screen.

## Not checked

- **Nothing was seen on a real phone.** Touch (long press, drag, scrolling inside sheets), the keyboard, the notch and real font sizes are untested.
- Two phones at one table: what a guest sees was tested by swapping seats in the code, not with a second device or the table server.
- Not reached in the preview: cascade, foretell and plot, an opponent's face-down creature, control changes, Auras and Equipment, Sagas, Vehicles, a library search, phasing, forced attacks and blocks, scry order on the fixed build, and acting after blocks on the fixed build. These have tests only.

## Inventory

Bold: not fine yet.

### State on cards and in zones

| Mechanic or state | Before | After | What changed, or what is left |
|---|---|---|---|
| Power/toughness changes, pumps, "becomes N/N" | fine | fine |  |
| Damage on a creature | unclear | fine | the damage chip is in Spanish |
| Keywords given by another card | fine | fine |  |
| Keyword from a counter, suspected, or face down | unclear | fine | the source reads "a flying counter", "being suspected", "face down" in both languages |
| Written-out abilities given to a permanent | engine-only | fine | "Has: “…” · from X" on the card |
| … of those, activated and not mana | engine-only | fine | its button, the tap list and "Put a trigger on the stack" know it |
| Keywords lost | engine-only | fine | "Loses flying · from X" |
| +1/+1 and -1/-1 counters | fine | fine |  |
| Other counters (charge, quest, stun, finality…) | unclear | fine | sheet and buttons in Spanish |
| `chosen`: type, colour, card type, name, number, land type | unclear | fine | "eligió Rojo", not "red" |
| `chosen`: player(s), option | fine | fine |  |
| Class level | fine | fine |  |
| Suspected, goaded, monstrous, renowned, saddled, exerted, prepared, bestowed | fine | fine |  |
| "Can't attack / block / be blocked", must attack | fine | fine |  |
| "Can't be blocked by [some creatures]" from a static | engine-only | fine | "Can't be blocked by … · from X" |
| Damage by toughness, attack despite defender, extra block | engine-only | fine | one line for each, with the card |
| Type, colour, name changes | fine | fine |  |
| Copies | fine | fine |  |
| Tokens | unclear | fine | sheet in Spanish |
| Control changes | fine | fine |  |
| Face-down, mine | fine | fine |  |
| Face-down, an opponent's | engine-only | fine | size, counters, effects and By hand shown; never the name (tested on the unredacted solo state) |
| Phasing | unclear | fine | hints in Spanish |
| Regeneration shield | unclear | fine | names the card |
| Prevention shield on one permanent | fine | fine |  |
| Prevention from only some sources | unclear | fine | says whose damage is stopped, on the creatures it covers |
| "If it would die, exile it" | unclear | fine | names the card |
| Delayed trigger at a step | unclear | fine | in the app's language, right player's step |
| Delayed trigger on an event | unclear | fine | the event is said in words, both languages |
| Linked exiles, hideaway | fine | fine |  |
| Foretell, plot, adventure | fine | fine |  |
| Suspend | fine | fine |  |
| Warp, the turn it is exiled | unclear | fine | "from a later turn" |
| Impulse exile, "you may play it" | fine | fine |  |
| … with an extra cost, life, any mana, a limit | unclear | fine | extra cost, life, any mana and the limit are said |
| Graveyard casts (flashback, escape, unearth…) | unclear | fine | hints in Spanish |
| Top of library: look any time, revealed | unclear | fine | sheet in Spanish |
| Scry / look / mill by hand | unclear | fine | sheet in Spanish |
| Attachments | fine | fine |  |
| Vehicles, saddle, crew, exert | fine | fine |  |
| Station | unclear | fine | says the next number |
| Sagas | unclear | fine | says the next chapter |
| Rooms | fine | fine |  |
| Double-faced cards, the other side | unclear | fine | "Read the other side" in the panel and the large card; "Read it" in the zone browser |
| Summoning sickness | unclear | fine | first line of the panel says so |
| Commander tax, mine | unclear | fine | in Spanish |
| Commander tax, an opponent's | unclear | fine | "tax +N" on their commander |
| Commander damage | unclear | fine | in Spanish |
| By hand: end an effect | unclear | fine | rows name the card |
| Kicked, X, how it was cast | fine | fine |  |

### Actions, costs, the stack, questions

| Mechanic or state | Before | After | What changed, or what is left |
|---|---|---|---|
| Cast from hand, graveyard, exile, command zone, library top | unclear | fine | library row in Spanish |
| Alternative costs (overload, dash, warp, bestow, sneak…) | fine | fine |  |
| Kicker, extras, additional costs | unclear | fine | hints in Spanish |
| X | fine | fine |  |
| Modes | unclear | fine | in Spanish |
| Pay sheet: creature-lands under their own heading, tapped lands noted | fine | fine |  |
| Restricted / tied mana | fine | fine |  |
| Paying while something resolves | fine | fine |  |
| Activate a tapped / summoning-sick / too-low-loyalty / nothing-to-sacrifice permanent, or cast with no legal target | unclear | fine | the button is off and says why (`cantDo`, the engine's own checks) |
| Several activations, holding priority | fine | fine |  |
| Refusals and greyed reasons | unclear | fine | about 100 refusals in both languages, combat ones included |
| Lifted hand card's grey Cast button | unclear | fine | a tap on the grey button says why |
| Priority after blocks | engine-only | fine | both sides of the combat stop after blocks while they hold a card |
| Priority in opponent's end step, upkeep, beginning of combat | engine-only | **unclear** | solo: the opponent's end step stops when you could respond. At shared tables still only with Hold: a pace choice for the owner (proposal 1) |
| Priority on an opponent's untargeted spell, default setting | fine | fine |  |
| Hold next / all, pass levels, "Pass this turn" | fine | fine |  |
| Trigger ordering | unclear | fine | hints in Spanish |
| Explore / connive order | unclear | fine | "the first goes first" |
| Optional triggers ("you may") | fine | fine |  |
| Targets and what they are for | fine | fine |  |
| Backing out of a **spell's** targets | fine | fine |  |
| Backing out of a **trigger's** target | unclear | fine | no button: the sheet says its target has to be chosen, or that you may choose none |
| Backing out mid-cast or mid-activation, before costs | fine | fine |  |
| Backing out while something resolves | fine | fine |  |
| Replacement order | unclear | fine | options in Spanish where the engine sends them as data |
| Prevention | n/a | **n/a** |  |
| Commander zone choice | fine | fine |  |
| Scry / surveil 1 | unclear | fine | in Spanish |
| Scry 2 or more | unclear | fine | asks the order of what stays on top |
| Dig | unclear | fine | in Spanish |
| "In any order" on the bottom / top after a dig | unclear | fine | cards can be ordered |
| Search | unclear | fine | in Spanish |
| Divide | unclear | fine | in Spanish |
| Number | unclear | fine | stepper with the limits the engine knows |
| Die / coin | unclear | fine | in Spanish |
| Copies, new targets | fine | fine |  |
| Countered / fizzled | fine | fine |  |
| Undo | fine | fine |  |
| Put a question aside and come back | fine | fine |  |
| Notes left by hand | unclear | **unclear** | one note at a time with "See card"; the note's own sentence is still English (left 1) |
| Stuck engine | fine | fine |  |
| What others see during a question | fine | fine |  |

### Combat, players, turns, multiplayer

| Mechanic or state | Before | After | What changed, or what is left |
|---|---|---|---|
| Choose attackers, one or many targets, planeswalkers | fine | fine |  |
| "Must attack" and "must block" | unclear | fine | the reason is in Spanish too |
| Goad | fine | fine |  |
| Can't attack | unclear | fine | a tap says why |
| Can't attack you / its owner / the same player again | unclear | fine | a tap says why, for the chosen target |
| Can't block, evasion | unclear | fine | reasons in Spanish |
| Attack tax (Propaganda, Ghostly Prison) | unclear | fine | cost and card on that player's chip before you choose |
| Attackers and blockers marked on cards | unclear | fine | in Spanish |
| "You are attacked" warning | unclear | fine | counts double strike and prevention; says "lethal" |
| Combat forecast | unclear | fine | both damage steps; "first strike", "lethal" |
| Divide combat damage, trample | unclear | fine | in Spanish |
| First strike, two damage steps | unclear | fine | marked in the forecast |
| The engine changes a declaration | unclear | fine | the banner says it |
| Banding, costs to block | engine-only | **engine-only** | rare; note plus By hand |
| Extra combats | unclear | fine | names the card |
| Extra turns | unclear | fine | names the card; "extra turn" beside the turn |
| Skipped steps, one-shot | unclear | fine | names the card; the banner says it when it happens |
| Skipped steps from a static (Necropotence) | engine-only | fine | badge with the card |
| Monarch, initiative | fine | fine |  |
| City's blessing | fine | fine |  |
| Dungeon | unclear | fine | says what the room does and where it leads |
| The Ring tempts you | engine-only | **engine-only** | 4 cards; the engine keeps no Ring state (left 4) |
| Emblems | fine | fine |  |
| Player effects, one-shot (Teferi's Protection) | fine | fine |  |
| Rules on players from permanents (Platinum Angel, Grand Abolisher, Narset, Shalai) | engine-only | fine | badges on the player, with the card |
| Counters on players | fine | fine |  |
| Max hand size, lands left | unclear | fine | a tap on a figure says it in words |
| Spells cast, life gained/lost, died, attacked | unclear | fine | right player on every phone; a tap says it in words |
| Delayed triggers, "Coming up" | unclear | fine | right player on every phone |
| Commander damage | unclear | fine | in Spanish |
| Commander tax, own | fine | fine |  |
| Commander tax, opponent's | unclear | fine | "tax +N" |
| Opponent's hand count, graveyard, exile, library count | unclear | fine | in Spanish |
| Opponent's poison | unclear | fine | beside the hand count |
| Opponent's floating mana | unclear | fine | by colour |
| Losing | unclear | fine | "X is out: why" |
| Conceding, leaving | fine | fine |  |
| End of a shared game | unclear | fine | end banner with the way out |
| Votes | n/a | **n/a** |  |
| "Each player / opponent" choices | unclear | fine | "Ana is choosing: …" |
| Raised hand (hold priority) | fine | fine |  |
| Away players | fine | fine |  |
| First roll | fine | fine |  |
| Revealed cards | fine | fine |  |
| Play feed | unclear | **unclear** | deaths, discards and life still only in the log (left 2) |
| Game log | unclear | **unclear** | says who, "died", "discarded"; still English, no cause (left 2) |
