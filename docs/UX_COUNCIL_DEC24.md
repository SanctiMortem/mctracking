# UX council, 24 December 2026: the Labs table on a phone

Five reviewers (play flow, sizes, language, feedback, accessibility) looked at the table against the computer, in the
web preview at 375x812 and 320x568, plus iPad sizes, in English and Spanish and in both skins. The app has no light mode
(both skins are dark), so there was none to test. Branch `claude/ux-council-06a8b7`.

Screenshots and the five full reviews are not in the repo, because the pictures show card text. They are in the lead
session's shared notes folder, under `ux-council/`.

## 1. Space for the battlefield (the owner's finding)

"The right side panel is probably unnecessarily big." The only right side panel is the column in landscape (iPad; phones
are locked to portrait). It was 300 pt wide with three small things in it. It is now 140 pt.

| Screen | Table before | Table after | Share of the screen |
|---|---|---|---|
| iPad landscape 1080x810 | 716x810 = 579,960 pt² | 876x810 = 709,560 pt² (+22%) | 66% → 81% |
| Landscape column on a phone-sized window | 216 pt wide | 120 pt wide | not reachable: portrait lock |
| iPhone 375x812 | 375x686 = 257,250 pt² | the same | 84% |
| iPhone SE 320x568 | 320x442 = 141,440 pt² | the same | 78% |
| iPad portrait 810x1080 | 810x954 = 772,740 pt² | the same | 88% |

On phones the fixed parts already earn their place, so the gain there is in what floats **over** the cards:

| Over the table | Before | After |
|---|---|---|
| Turn words, 375 / 320 | 158x94 / 133x94 pt (three pills) | 141x25 pt (one pill) |
| Combat box | open during every combat, 199 pt high at 375 | one line; a tap opens it |
| "Computer played…" cards | up to 3 large ones over your creatures | 2 small ones at the right |
| Players row, bottom bar | 61 and 65 pt high | kept: life, Undo and every main button live there |

The camera also frames your cards in the part of the table that nothing covers.

## 2. What was found and fixed

Effort: S under an hour, M a few hours, L days. Impact: how much a player feels it.

| # | Finding | Effort | Impact | Now |
|---|---|---|---|---|
| UX-01 | Mulligan and Shuffle did nothing against the computer | S | very high | Work again |
| UX-02 | Fixed and floating panels cover the battlefield | M | very high | Section 1 |
| UX-03 | You could be attacked without noticing | S | very high | "Computer attacks you", who, and how much damage |
| UX-04 | The confirm button left the screen after a choice | M | high | Fixed at the bottom of the sheet |
| UX-05 | "Confirm none" was the big gold button | S | high | "Don't attack" / "Take nothing", gold only once something is chosen |
| UX-06 | The big button read "N…" at 320 and never said where it goes | S | high | "Next step, to combat"; Mana moves into ⋯ at 320 |
| UX-07 | A quick second tap could skip paying; Discard sat beside Cast | S | high | Those rows ignore the second tap; Discard is last |
| UX-08 | "Let the engine choose" gave poor picks without warning | S | high | "Choose for me", shown only where it helps |
| UX-09 | A countered spell was never announced | S | high | It is named |
| UX-10 | "Resolved" stayed for whole turns | S | medium | Leaves by itself |
| UX-11 | On the stack, the target was the part cut off | S | high | On its own line |
| UX-12 | In Spanish, two-sided lands had no Play button | S | high | Button is back |
| UX-13 | A disabled main button looked active | S | medium | Not gold, and says why |
| UX-14 | "New game" wiped the game in one tap | S | high | Asks first |
| UX-15 | "Do by hand" on things already done, even "You wins the game" | S | high | Only when there is something to do |
| UX-16 | Power/toughness and icons unreadable when zoomed out | M | high | They grow as the table shrinks; extra icons become "+N" |
| UX-17 | Cards had no name for screen readers | M | high for those players | Name, size and state are read; a face-down card stays secret |
| UX-18 | Rule numbers and script-like questions ("You: attack … with which creatures?") | M | high | "Which creatures attack Computer?" |
| UX-19 | Spanish: bar, sheets, menus, feed and zones partly English | M | high | Translated, except what section 3 lists |
| UX-20 | Grey hints below readable contrast in the default skin | S | medium | Lighter text from the theme |
| UX-21 | Combat line, stack card and turn words overlapped | S | medium | They make room for each other |
| UX-22 | At 320, the opponent's zone rail ran under your commander, and bar buttons overlapped | S | medium | Smaller rail, placed higher |
| UX-23 | An ability's description could stop mid-sentence ("…, then becomes") | S | medium | Uses the card's own line |

## 3. Still open, in the order I would do them

| # | What | Effort | Impact | Recommendation |
|---|---|---|---|---|
| UX-24 | Busy boards: cards are about 30 pt wide in portrait | L | very high | Next. Proposal A |
| UX-25 | Results are not shown: life lost to a trigger, discards, deaths, and their cause | M-L | high | After A, with proposal B |
| UX-26 | You press Pass on every small thing the computer does | M | high | Proposal C |
| UX-27 | Engine questions, stack words and the log are still partly English in Spanish | L | high for Spanish | Proposal F; needs the engine |
| UX-28 | Opening hand cannot be read where you decide to keep it | M | high | Open the hand by itself at the start |
| UX-29 | Attackers are picked in a sheet, not on the table | M | medium | Proposal D |
| UX-30 | Undo does not say what it undoes | M | medium | "Undo: Bolt" |
| UX-31 | Still English in Spanish: library search, stack list, mana sheet, opponent picker, commander damage, error screen, the name "Computer" | M | medium | One translation batch |
| UX-32 | Large system text, "reduce motion", spoken "your turn" | M | medium | Needs a real phone to check |
| UX-33 | Mana written as {2} in ability rows | S | low | Draw the symbols |
| UX-34 | Two kinds of sheet with different headers | M | low | One shared sheet |

## 4. Bigger ideas, not built: pick what you like

**A. Wrap long rows in portrait (recommended first).** The table is wide and short, but the phone is tall. Break each row
at five cards, for display only. Cards go from about 34 to 59 pt wide on a 375 phone.

```
 now (9 across, tiny)          wrapped (5 across)
+-----------------------+     +-----------------------+
|                       |     | [ ] [ ] [ ] [ ] [ ]   |
| ▯▯▯▯▯▯▯▯▯             |     | [ ] [ ] [ ] [ ]       |
|     ▯▯▯               |     | [ ] [ ] [ ]  other    |
|                       |     | [ ]x4 [ ]x3  lands    |
+-----------------------+     +-----------------------+
```

**B. One event lane.** Stack, attack and results share a single line under the players row instead of four floating boxes.

```
+--------------------------------------+
| Computer 40            ♡ 33      ↺   |
+--------------------------------------+
| ⚔ Computer attacks you · 7 damage  › |   one line, newest first; tap for the list
+--------------------------------------+
|              battlefield             |
```

**C. "Pass this turn".** One button in the computer's turn. It still stops when you are attacked or targeted.

```
| ▯87 | ⋯ | Mana |  Pass this turn  | [ Pass ] |
```

**D. Choose attackers on the table.** Tap creatures, they step forward, and the big button counts.

```
|      [Drake]↑  [Bear]   [Elf]↑       |
|  Don't attack        [ Attack with 2 ]|
```

**E. Card actions above the thumb.** The large card stays at the top; its buttons sit just above the bottom bar.

```
|  card, large, readable               |
|  battlefield still visible           |
| [ Tap ] [ Counters ] [ More ]        |
| ▯87  ⋯  Mana   End turn  [Next step] |
```

**F. Questions as data.** The engine sends a key and names beside each English sentence, so the phone can write it in
either language. It is the only complete way to finish Spanish. Matching English sentences on screen covers just the common ones.

**G. The board as a list**, for screen readers and very full boards: one line per card, with its actions.

## 5. For the engine councils (not touched here)

- The combat forecast ignores damage doubling and prevention. With Twinflame Tyrant it said 40 → 14 and the result was -12.
  `rules/engine/combat.ts`, `damagePlan` and `dealt`.
- Mosswort Bridge's stack card reads "Triggered ability 1".
- The note says "You wins the game" (`rules/engine/run.ts`). The table now hides it.
- **Unverified, please check: possible hidden information in the log.** "Ainok Survivalist: hand → exile" just before the
  face-down line, and a hideaway line that names the cards put on the bottom.
- Notes need a flag that says whether a player must do something. The table guesses from the wording (`notesToDo`).
- Life changes do not carry their cause, so the table cannot say why you lost life.
- A Fatal Push once appeared on the stack and was taken back. Seen once, not reproduced.

## 6. Decisions taken

1. The owner's "right side panel" is the landscape column, so that is what shrank. Phones have no such panel.
2. End turn stays one tap; New game asks.
3. On phones, combat opens as one line.
4. The engine's English is never edited, because the computer player reads it. It is reworded only when drawn (`askWords`, `actionWords`).
5. English action labels stay as ids; only the drawn text is translated.
6. Screenshots stay out of the repo.

## 7. How it was checked

Seen in the browser after the changes: opening hand, main step, card panel, paying, a stack of two abilities, a search
question, choosing attackers, being attacked, blocking, ordering triggers, a yes/no question, watching the opponent's
board, a busy board, the ⋯ menu and the log. Spanish and the second skin at 320.

Seen only before the changes, then changed from code and tests: face-down cards, hideaway, the by-hand sheet, ninjutsu,
modal costs, game over. Reviewed from code only: forced attackers and blockers, reveals, hands shown, attachments.

Not checked on a real phone, with VoiceOver or TalkBack, or in a game between two phones.

Tests (`rules game table hooks i18n`): 3,057 passed, 4 failed. One was a test of the camera's old side margin, now updated
and passing. Three are time limits on a machine that other sessions were loading: `rulesBoard`'s first test (passes with
a longer limit), `soloResume` "offers Resume game" and `allWillBeOne`'s 120 triggers. All three also miss their limits on
the code from before this branch. TypeScript: 23 errors, the known baseline, none in the files changed here.

## Follow-up, same day: stuck taps, bigger cards, land piles

- **Stuck taps** (cards drag, buttons don't answer). Most likely cause: every card's drag used the gesture library's
  `manualActivation`. On iOS that adds a hidden recognizer; left unfinished, it blocks every button in the app while
  gestures go on (react-native-gesture-handler #2885; replaced under a finger whenever a card redraws, #4520, fixed
  after our 2.30.1). Not reproduced on a device. No table gesture uses it any more (`DragLayer.tsx`, `dragIntent.ts`),
  and `touchNet.test.tsx` keeps it so.
- **Safety net** (`touchWatch.ts`, `useTouchNet.ts`): dead buttons make the board be drawn anew; a sheet or question
  that counts as open but is not on screen shows the pill "Something is waiting: Show it". Both leave a line in
  "Copy the game state" (`touches`).
- **Layout** (`fieldLayout.ts`): drawing only, saved positions are unchanged. Empty lines collapse, long ones wrap at the
  length that makes the cards largest, the camera follows the board until the player moves it.
- **Land piles** fan downward; tapped copies lie turned beside them (partly behind on short screens). One tap on a basic
  or piled land taps it for mana, on a tapped one untaps it (taking the mana back if nothing happened since); hold to open.
