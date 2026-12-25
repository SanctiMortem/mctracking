# App improvements: proposals to choose from

25 December 2026. Covers everything except the Labs virtual table. **The ten ideas below were chosen and built the same day; the quick wins and the bigger work were not.** The text under each idea is the original proposal.

## What was chosen and built

| Idea | Built | Where to find it |
|---|---|---|
| 1. Home | A, "Tonight", plus the virtual table | Home. The virtual table button and your open tables show with the Labs switch on |
| 2. Tracker | The current design stays the default; A ("Centre button") can be chosen; drag a hit in both | Layout sheet > Tracker design, remembered on this phone. The casual and guest tracker has the drag, in the classic design only |
| 3. Never lose a change | Yes, and Undo says what it takes back, in both designs | `services/matchOutbox.ts`, `hooks/useTracker.ts` |
| 4. Commander damage | A | Tap CMD on a player |
| 5. Match setup | The new one, off by default | Labs > New match setup |
| 6. Finishing | New Finish sheet, the winner card on top of the current results, and the Night Card | Close Match; Results > Night Card; the night headers in History |
| 7. Match story | Chart, moments, and tabs for Players, Recap and Full log. Recap keeps the roast, highlights and fixes | A match in History. Player opens the profile, deck opens the deck |
| 8. Pod page | Yes | My pods |
| 9. History | By night, with the thin edge line glowing gold for a win and silver for a loss | History |
| 10. Readable text | Yes | `styles/themes/` |

### Quick wins (Part 2) and bigger work (Part 3)

| What | Built | Where |
|---|---|---|
| 6. Back from the dead | "Bring back" on a dead player. Within 10 seconds of the tap it is a slip and leaves no mark. Later it is logged as a comeback, with a ghost by the name | Both trackers, the log, the match story |
| 7. Life by hand | Holding + or − moves by 1, and by 5 after 2 seconds. Holding the number itself opens a pad to type the new total; the app logs the difference | Both trackers |
| 8, 10 to 16, 19 to 22, 24, 25 | As described in Part 2 | |
| 14. Commander required, swipe switch | A deck saves without a commander. The switch turns the drag line on and off | Deck form, Settings |
| 17, 18 | Not wanted; left as they were | |
| Guest games survive closing | One game is kept on the phone, with a Resume card | Guest and casual matches |
| Updates | Downloads with a progress bar on the five tabs; restarts when you tap Restart, or quietly in the first 3 seconds of a launch | `components/UpdateBar.tsx` |
| Password reset | A code by email, sent by Clerk (no Resend needed). The broken magic link is gone; a sign-in code takes its place | Sign-in |
| Readable errors | Yes | `services/errorText.ts` |
| Claim your seat | The person who added a guest sends a code; the guest takes over their games. No database change | Behind Labs > Claim your seat (off) and the server's `SEAT_CLAIMS=on`. Then: guest's page; Settings > I have a seat code; `services/seatClaims.ts` |
| One header, button and icon style | **To pick:** [16-one-style.png](app-improvements/16-one-style.png) | |
| iPad layout | **To pick:** [17-ipad.png](app-improvements/17-ipad.png) | |
| Screen reader, Play first and save later | Waiting for a yes or no | |

Seat codes last 7 days and work once. Taking a seat cannot be undone in the app; the server log keeps the match ids. A code is refused while the guest is in an open match, and when both people sat in the same match. Decks stay with the person who made them.

#### Claim your seat: open items

Off twice over: the Labs switch on each phone, and `SEAT_CLAIMS=on` on the server (unset, both routes answer 503). To settle before it opens to everyone:

What taking a seat **moves**: every match seat (`participations.player_id`) and the seat arrangement stored on those matches. Killed-by records, life events and table seats point at the match seat, not the player, so they follow along.

What it does **not** move:

- **Decks and commanders** the host made for the guest. They still belong to the host, who can edit or remove them. The claimer sees them in the matches but cannot start a personal match with them (in a pod match they can, while both are in that pod).
- **Pod membership.** The claimer does not join the pod those games were played in, and needs an invite. They still see the games they played.
- **Ownership of the matches.** The host stays the owner. If the host deletes their account, personal (non-pod) matches are deleted, and the claimer loses them too.
- **Saved AI stats reports** about the guest (`stats_reports.subject_id`). The host's report stays under the closed guest and is no longer reachable.
- **Names inside recaps and roasts.** They are plain text and keep the guest's old name. Speakers are matched to players by that name too, so if the claimer goes by another one, the speaker labels and corrections of an old recap no longer line up.
- **Recap approvals.** The claimer now counts as an account player in those matches, so a recap still in draft also waits for their approval (or for 10 days after the match, when it publishes by itself). Published ones stay published.
- **The guest's name.** A claimer who already has a player keeps their own.

Codes:

- **Rotating `CLERK_SECRET_KEY` voids every unused code**, because the signing key comes from it. The person sees "That code is not right", not "expired"; the host makes a new one. Seats already taken are not affected. A separate secret would avoid it.
- One code cannot be withdrawn before its 7 days, except by removing the guest, taking the seat, or rotating the key.
- Undoing a claim means a repair by hand from the server log line (`[seatClaims]`), which lasts only as long as the logs do.

Good to know:

- A single event can now carry its own id (`debounce_group_id` on `POST /api/match-events`), so a retry never counts twice. No database change. **The server goes out before the app update.**
- A normal hit made by dragging changes the life total but does not store who dealt it; that needs a new column. Commander damage does store it.
- An unsent change is kept on the phone and sent when the signal is back. A match cannot be finished until its changes are sent.

**See every option side by side: open [app-improvements/board.html](app-improvements/board.html) in a browser.** Pictures are in [app-improvements/](app-improvements/).

## The short version

The app does a lot, and most of what is wrong is not missing features. Four things stand out:

1. **The tracker can lose what you typed.** With bad signal, a life change is tried three times and dropped. The next successful sync then puts the old number back. I saw this happen in the running app: 20 went to 15 with no signal, then back to 20.
2. **The third game of the night costs as much as the first.** "New Match" starts from a blank form: at least 13 taps for the same four people and decks.
3. **Small text is too dark to read.** The grey used for labels, dates and inactive tabs has a contrast of 2.0 to 2.7. The accessibility minimum is 4.5. Changing one colour value fixes nearly all of it.
4. **A new account hits a wall.** With no players or decks, "New Match" shows a message and no button. Setting up a first saved game with four people takes about 43 taps.

### What I would build first

| Order | What | Why | Size |
|---|---|---|---|
| 1 | Never lose a change (idea 3) | The one problem that damages a real game | Medium |
| 2 | Quick wins, as one update | About 25 small fixes; readable text is the most visible | Small each |
| 3 | Play again (idea 6) | Most useful to a pod that plays every week | Medium |
| 4 | Tracker A, the centre button (idea 2) | The most used screen; try it behind a Labs switch first | Medium |
| 5 | Home A, "Tonight" (idea 1) | Works best once Play again exists | Medium |

## How to read this

- **Size:** S is up to about a day of work, M a few days, L a week or more.
- **Ships as:** "Update" means JavaScript only, sent over the air. "Server" means Vercel has to go first. None of the picks needs a new App Store build.
- "Before" pictures are the real app running on made-up players and games. Commander art is an abstract stand-in, not real cards. "After" pictures are drawings.
- I ran the app in a browser with a made-up account and walked the main screens in English, some in Spanish, and two on a small phone size. Not opened there: sign-in beyond its first screen, commander pages, Labs, the AI recording and recap flow, and iPad sizes. Those were reviewed in the code only.
- Three reviewers read the code: one as a new user, one as a weekly pod player, one for consistency and accessibility. I re-checked in the code the claims that the ranking rests on. Items marked † come from a reviewer's reading only.
- Nothing was tried on a real phone. Touch, VoiceOver and Android behaviour still need checking there.

---

## Part 1: the ideas with pictures

### 1. Home: what do I need right now?

![Home options](app-improvements/01-home.png)

**Today.** Home stacks two match buttons, a pods button, your stats and world-wide stats before your last games. The subtitle is always in English. A match running in your pod is hidden if Home is set to "Personal", and Home goes back to "Personal" every time the app opens (`hooks/useHome.ts:134`, `contexts/GroupContext.tsx:33`).

- **A. Tonight (my pick).** The top card is always the next useful thing. During a game it shows the four life totals and "Back to the game". Between games it becomes "Play again". With nothing going on it is "New match". Below it: tonight's score and the last games. Your own numbers move to Stats.
- **B. The table is the home (bolder).** The app opens on your usual four seats with a Start button in the middle. Tap a seat to change the player or deck. Fastest way into a game, but recent games disappear from Home and it suits people with a fixed pod.
- **C. Tidy up.** Same screen, less of it: no subtitle, no world-wide stats, "You won" instead of "Win".

Who gains: everyone, every time they open the app. Size: A is M, B is L, C is S. Ships as: update. Risk: low for A and C. B is a real change of habit.

### 2. The live tracker

![Tracker options](app-improvements/02-tracker.png)

**Today.** Undo, Log and Layout sit at one end of the phone and Close at the other, so two players always reach across. You pass the turn by tapping the *next* player's name; tapping your own pauses the clock. If somebody forgets one tap, the next taps are not counted as turns until the skipped player is tapped.

- **A. Centre button (my pick).** One button where the frames meet, in reach of all four. Tap to pass the turn. Undo is next to it, everything else under "⋯". The bars at the top and bottom go, so every frame grows. Works on one shared phone and keeps the life taps people already know.
- **B. Drag a hit (bolder).** Drag from the attacker to the victim and pick a number. One gesture records who hit whom and whether it was the commander, and life drops by itself. It would feed kills and nemesis stats without extra work. Knowing who dealt *ordinary* damage needs a database change; commander hits do not.
- **C. My seat.** For pods where everyone has a phone: your own life fills the screen, the others are small, and you tap whoever hit you with their commander. The phone in the middle keeps the table view.

These add up rather than compete: A first, C as a choice on second phones, B after trying it with real players. Size: A is M, B and C are L. Ships as: update. Risk: accidental taps on the centre button, which is why Undo sits beside it and why it should start behind a Labs switch.

### 3. Never lose a change, and an Undo you can trust

![Unsaved changes](app-improvements/03-trust.png)

**Today.** In the test, Marco went from 20 to 15 while the connection was cut. Seconds after it came back he was at 20 again. The reason: after three failed tries a life change is dropped with a short message (`hooks/useTracker.ts:416-456`), and the next sync overwrites the screen with the server's older total. Marking someone dead is tried only once. Separately, undoing a turn does not move the turn back, and the phone then ignores turns taken on other phones until the server catches up (`app/match/[id]/tracker.tsx:325`, `:674`).

**Proposed.** Keep unsent changes on the phone and send them when the signal is back. Never let a sync overwrite a player with unsent changes. Say "3 not saved yet" while it lasts. Undo says what it will undo, and undoing a turn really gives the turn back.

Who gains: anyone in a shop basement, and pods with several phones. Size: M. Ships as: server first, then update. Risk: medium. Turns and deaths need protection against being saved twice, so this needs tests with two phones.

### 4. Commander damage

![Commander damage options](app-improvements/04-commander-damage.png)

**Today.** The − and + buttons are 32 by 28 points; Apple asks for 44. With a long commander name, the total out of 21 does not fit and disappears (see the picture). Nothing says that commander damage also lowers life, so it is easy to count it twice. In the "Commander Pod" layout the last opponent can be cut off on small phones.† The total can only go up; fixing an old mistake means undoing everything since.

- **A. Bigger rows (my pick).** Same idea, buttons that fit a thumb, everything visible, and "Also takes life: 20 → 13". Lowering a past total becomes possible.
- **B. Tap the commander.** Three pictures; tap to add one, hold for five. Quicker and nicer to look at, but correcting needs its own −1 button.

Size: S for A, M for B. Ships as: update. Risk: low.

### 5. Setting up a match

![Setup options](app-improvements/05-setup.png)

**Today.** Players first, then a deck for each in a separate window, then more sections that appear only once the earlier ones are complete. You cannot add a player or a deck here. Every friend needs a deck created beforehand in your account.

**Proposed.** Four rows with two plain text fields: name and commander. Both suggest what you have used before. Anything new is created when you press Start. "Same table as last time" fills all of it with one tap. The button says what is missing instead of only being grey.

Who gains: new accounts most (about 43 taps drop to roughly 15), then every guest at the table. Size: M to L. Ships as: update. Risk: your deck list fills up with friends' decks, so those should be grouped under their owner.

### 6. Finishing a match and playing again

![Finish options](app-improvements/06-finish.png)

**Today.** You must choose a winner and also how they won, although the stats plan says only the winner is required. The Results screen's main button opens a blank setup.

**Proposed.** Three steps that can ship separately:
- **Finish:** the last player standing is already selected. How they won is optional.
- **Results:** tonight's score, next game's players and decks already filled in, and one button: Play again.
- **Night card:** when the pod is done, a picture to share in the group chat.

Size: S for the first, M for the second, M for the card. Ships as: update. Saving without a reason has to store "Other", or allow an empty value with a database change; I would store "Other". Sharing the card as an *image* may need a new app build; sharing it as text does not. Risk: low.

### 7. The story of a match

![Match story](app-improvements/07-story.png)

**Today.** Match detail lists numbers for each player and then a long log. You cannot see how the game went.

**Proposed.** One chart of the life totals over time, with the winner in gold and deaths marked. Tap a point to read what happened. Players, recap and full log sit in three tabs below. The roast moves to the top of its tab; today it comes after the recap, the debates, the speakers and the review.†

Who gains: everyone who opens an old game. Size: M. Ships as: update; the data is already loaded. Risk: low. Games with no recorded life changes show no chart. This follows the coverage rule in the stats plan.

### 8. The pod page

![Pod page](app-improvements/08-pod.png)

**Today.** A list of members and a red Delete or Leave button. The invite is on a different screen.

**Proposed.** The pod's own home: who is in it, Invite, Start a match, the standings and the last games. Delete and Leave go under "⋯".

Size: M. Ships as: update with all-time standings; "this month" needs a small server change. Risk: low. The standings should use the ranking rules of the new stats, not the old ones.

### 9. History by night

![History](app-improvements/09-history.png)

**Today.** Every finished game says "Win", even the ones you lost: it means "somebody won" (`components/match/MatchCard.tsx:46`). Dates are always written in Spanish. The date filter has to be typed as 2026-12-24, and the last day is left out of the results (`services/matches.ts:956`).

**Proposed.** "You won" or "Ana won". Games grouped by night. Filters as chips, with typed dates kept under "More".

Size: S for the wording, dates and filter fix; M for the grouping. Ships as: update, plus a small server fix for the last day. Risk: low.

### 10. Text you can read

![Readable text](app-improvements/10-readable.png)

**Today.** The dim grey `#4e5a6e` is used in more than 200 places in the default theme. On the app's backgrounds its contrast is 2.0 to 2.7.

**Proposed.** Change that one value to `#8a95a8`, which gives 4.6 to 6.1. Both pictures are the real Results screen; only that colour differs. Also: dark text on the gold Confirm button (white on gold is 1.7) and a lighter red for a life total of 0, which nearly disappears today.

Size: S. Ships as: update. Risk: a few places use that grey to mean "switched off", and each needs a look.

---

## Part 2: quick wins

All small, all by update unless noted. Best sent as one or two updates.

| # | Wrong today | Change | Who gains |
|---|---|---|---|
| 1 | Dim grey text cannot be read | One colour value (idea 10) | Everyone |
| 2 | White text on the gold Confirm button | Dark text, like the other gold buttons | Whoever closes the match |
| 3 | Leaving a match makes it seem lost: Home does not refresh when you return | Refresh Home when it appears | Everyone |
| 4 | Running matches are hidden unless the right pod is selected | Show all of them with the pod's name; remember the last pod | Pods with several phones |
| 5 | "Win" on games you lost; Spanish dates in English | "You won" or "Ana won"; dates in the app's language | Everyone |
| 6 | Dead is one tap, and undoing it later undoes everything since | Tap ☠ to bring the player back, as guest games already allow | Everyone |
| 7 | Losing 13 life is 13 taps or a long hold | After a second of holding, go in fives; add a number field | Everyone |
| 8 | No warning at 21 commander damage in the frame | Highlight it, as poison already does at 10 | Everyone |
| 9 | The log says "Ana: event" when a turn passes and hides before and after totals | "Ana −5 (32 → 27)", "Ana's turn" | Whoever settles an argument |
| 10 | A phone that joins shows nobody's turn until the next one | Show the current player with the clock paused | Second phones |
| 11 | English in the Spanish app: subtitles, log, poison and commander panels, 34 death lines, win conditions, exit dialog | Use the translation files; several of these texts are already translated and unused | Spanish speakers |
| 12 | Odd words: "Push for turn", "Pulsa para turno", "Comenzar a trackear", "Active context" | "Tap to start turn", "Toca para iniciar turno", "Empezar partida", "Showing" | Everyone |
| 13 | Spanish mixes commander and comandante, pod and grupo, mazo and deck | One word for each; I suggest comandante, pod, mazo | Spanish speakers |
| 14 | "Swipe gestures" and "Commander required" in Settings do nothing | Remove both | Everyone |
| 15 | Offline looks like an empty account: "No players yet" | "Couldn't load. Try again" | New users, bad signal |
| 16 | Tapping outside the deck form throws away a pasted list† | Ask first when something is filled in | Deck builders |
| 17 | Leaderboards opens on "Most kills", which counts only marked kills and is nearly empty | Open on "Most wins" | Everyone |
| 18 | Top decks show the commander's name where the owner should be | Show whose deck it is | Pods |
| 19 | Settings, Pods, Commanders and match setup show their title twice | One title; more room | Small phones |
| 20 | Deck rows hold Edit, Archive and Remove, so names are cut to "Angel Ch…" on a normal phone and to one letter on a small one | Put them under "⋯" | Everyone with decks |
| 21 | Starting life is only 25, 30 or 40 | Add 20 and a number field | Duels and other formats |
| 22 | Guest games end with nothing: no names, no "again" | Optional names, "Play again" | Guests |
| 23 | Long-press is the only way to delete a match, and it asks just "Confirm?" | A Delete action in match detail that names the match | Everyone |
| 24 | "Push for turn" is cut to "Push for…" in four-player games, and the running match card on Home says "Match in progress" twice | A shorter label; the players' life totals on the card | Everyone |
| 25 | The stats carousel never stops turning, even with Reduce Motion on† | Stop on touch and with Reduce Motion | Slow readers |

## Part 3: bigger work without pictures

| What | Why | Size and shipping | Risk |
|---|---|---|---|
| Guest games survive closing the app | Today they live only in memory | M, update | Low |
| An update should not restart the app in your hands | On launch the app downloads an update and reloads at once (`app/_layout.tsx:411`), even if you have started typing | S, update | Low |
| Password reset | There is none. "Send magic link" is still offered although our notes say it does not work | M, update | Medium, sign-in |
| Screen reader support in the tracker | Life totals have no label and no way to add or remove life† | M, update | Low |
| Readable error messages | Server codes such as NOT_FOUND can reach the screen† | M, update | Low |
| One header, one main button, one set of icons | Five header styles; icons mix emoji, symbols and two icon sets† | M, update | Low |
| iPad layout for match setup, detail, pods and stats lists | They stretch across the whole screen† | M, update | Low |
| Play first, save later | Open on a table; offer to save the game at the end. The best cure for the 43 taps | L, update | Medium |
| Claim your seat | A guest installs the app and takes over their own history | L, server and database | High, ownership rules |

## Already parked by you

Not presented as new: player frame colours, turn time, deck matchups per pod, spectator mode, the "dead" flicker, and the AI consent screen. Two ideas touch them. Idea 3 rewrites the same sync code as the flicker bug, so fixing both together is cheaper. Tracker C lowers the need for spectator mode, since second phones get a view of their own.

## Not recommended

- **Automatic "dead" at 0 life.** Some cards let you play on. A highlighted Dead button is enough.
- **A tutorial.** Clearer words and a setup that lets you continue solve the same problem.
- **Ratings on Home.** They are parked in the stats plan.
