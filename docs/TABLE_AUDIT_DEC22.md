# Table audit, 2026-12-22: can the player see it and use it?

Owner's complaint that started it: "Hideaway works, but the user can't see the card exiled with it. You should be able to consult it." The engine being right is not enough. Two councils ran side by side:

- **Audit council**: three auditors, read-only, each tracing engine state → what `game/view.ts` sends each seat → what `components/table/` shows and lets a player do. Their full reports are below (hidden and linked cards `H-`, state on permanents and players `S-`, actions and the stack `A-`): 51 findings, 5 blockers.
- **Integration council**: the three decks added since 2026-12-15 (Henzie "Toolbox" Torre, Galadriel Light of Valinor, Atla Palani): one writer and one independent checker per batch (`rules/data/behaviours/dec22-001…010.json`), engine fixes for what the checkers found, then three playtesters (real-card scenes per deck, findings `PH-`, `PG-`, `PA-`), AI-vs-AI and four-player judge simulations, and an independent review of the merged batch.

## Status of the audit findings

Fixed in this batch unless listed here.

| Finding | State |
|---|---|
| A-17 (part) | Fixed after the batch: a look is the looker's own question; lasting effects (static `hand_revealed`, snapshot `handsShown`) and by hand "Show my hand to <player>" (event `hand_shown`, owner only) show the hand to exactly those seats (`game/view.ts` `handViewers`), drawn in their strip. Not yet: a one-time look the engine can't read is by hand only (the owner shows it, then stops). |
| A-12 | Fixed after the batch (castingCostsDec22, castingCostsPhone): emerge on the hand menu with the sacrifice chosen on the pay sheet, jump-start from the graveyard, plot from the hand and plotted cards beside the hand. |
| A-03 | Fixed after the batch: escalate, spree, tiered and entwine modes are chosen on the pay sheet first and its total includes them. Left: a mode with no legal target is not greyed on the sheet (the engine refuses it with why after the sheet); strive's extra cost is still taken after the targets (no pay sheet). |
| S-06 (part) | Fixed after the batch: renown N is a real trigger (702.112a, intervening "if"), "is renowned" / "is monstrous" conditions and specs are read, both show as chips; monstrous can be cleared by hand (`monstrous` event `off`) and clears when it leaves (`rules/engine/keywordAbilities.ts`, `keywordActions.ts`, `conditions.ts`; test `renownMonstrous.test.ts`). |
| H-10 (part) | Fixed after the batch: 406.3 says a player once allowed to look at a face-down exiled card keeps looking until it leaves exile (or is shuffled). A player who controlled the hideaway permanent and lost it (control changed, or it left the battlefield) is remembered on the card (`CardInstance.lookers`, `game/core.ts`, `game/linkedLook.ts`) and keeps its face; the memory ends when the card leaves exile (test `hideawayFormerController.test.ts`). |
| Review | Fixed after the batch: `become_copy` gets one refusal for unknown and unseen cards (`COPY_UNSEEN`); presence is per connection (`table-server/src/presence.ts`); the away time is the server's, sent in `presence` with its clock and wait, the phone only displays it. |
| Kardur / Galactus | Fixed after the batch: creatures a rule binds in combat (must attack and whom, goaded by an Aura, must block, must be blocked, all able must block it) carry a chip (`components/table/combatDuties.ts`); the attack and block questions open with them picked, each marked Required with the reason (`choose_objects` `preset` / `forced`); a blocker bound to an attacker gets that attacker first, marked. A declaration that breaks a requirement is refused with the reason, as before (tests `combatDutyMarks.test.ts`, `combatDutyPrompt.test.tsx`). |
| Reflector Mage | Fixed after the batch: a hand card a "can't cast" rule stops is dimmed in the hand and, lifted, shows the rule and its source (`components/table/castBarred.ts`, `HandFan.tsx`; test `castBarredHand.test.tsx`). |
| Archpriest of Shadows | "Combat damage to a battle" stays blocked (battles are not supported). |
| Birthing Pod (computer) | Fixed after the batch: it sacrifices its cheapest non-commander creature for a search that costs strictly more, once a turn. It can't know whether its library holds a card of that mana value, so a search can find nothing. |

## New things on the phone (where to look)

- **Hideaway and linked cards**: chip "Hides a card" on the permanent, the tucked back is tappable, "Look at the hidden card" on the first screen, "Hidden under X ›" from the exile browser; "Exiled with it · N" opens each card (`components/table/linked.ts`, `LinkedCards.tsx`, `game/linkedLook.ts`).
- **Coming up**: ⏳ chip on a card with a delayed trigger and a "N coming up" pill under the turn label (`pending.ts`, `ComingUp.tsx`).
- **As it is now**: current types, colours, name, lost abilities with the cause of each (`layered.ts`, `SourcedLines.tsx`).
- **Attachments on another player's permanent** are drawn with their host (`attachments.ts`).
- **By hand…** on any card and any player, and on a stack item (`ByHandSheet.tsx`, `rules/engine/byHand.ts`, action `by_hand`, server check `validateByHand`): others' permanents, life and poison, counters on exiled cards, marks, monarch / initiative / city's blessing, extra turns and combats, skips, ending an effect, removing a delayed trigger, commander tax, targets of a stack item, a trigger from any public zone, a free-text stack item. Every one is logged with who did it.
- **Stack**: modes, X, kicked, alternative cost, cast from, granted-by, "countered by X with Y" (`stackInfo.ts`, `StackDetails.tsx`).
- **Away players**: after 60 s the host can pass or give the default answer for a seat that is away (`AwaySeatBar.tsx`, `rules/engine/actFor.ts`, action `act_for`).
- **Top of the library**: your own top card when a permanent lets you look, a revealed top card for everyone (`libraryTop.tsx`, snapshot field `lookTop`).
- **Against the computer** the board is the human seat's view (`seatView.ts`): nothing of the computer's hidden cards reaches the screen.
- **Foretold / adventure / rebound cards** sit beside the hand and in the "you may cast" bar; castable graveyard cards show a count on the graveyard.
- **Reveals** stay as an entry by the play feed until dismissed (`reveals.tsx`).
- **Player sheet**: "This turn" row, lands left, hand size, badges on opponents' chips (`playerInfo.ts`, `PlayerTurnRow.tsx`).

Nothing here has been tried on a real phone.

---


# Report: audit-hidden-linked

### Audit: hidden and linked cards (council, 2026-12-22)

Scope: for every piece of hidden or linked state the engine keeps, can the entitled player SEE it and ACT on it on the phone, and is it kept from everyone else.
Read-only. Proofs are throwaway scripts in `rules/scripts/scratch/` (gitignored): `hiddenAudit.ts`, `hiddenAudit2.ts`, `hiddenAudit3.ts`, `hiddenAudit4.ts`, `attachAudit.test.tsx`, `peekAudit.test.tsx`. The two jest files run with `npx jest -c (session scratchpad) jest.scratch.js --watchAll=false --modulePathIgnorePatterns '<rootDir>/.claude'`.

Board taps with the engine on open the FocusPanel (`GoldfishTable.tsx:380` `onFieldTap` -> `setFocus`). The full CardMenu is one more tap, on "More" (`FocusPanel.tsx:218-223`).

### Summary table

| # | Mechanic | Engine state | View (who gets it) | Phone: see / act | Verdict |
|---|---|---|---|---|---|
| 1 | Hideaway card | `overlay.hidden[perm] = iid` (`rules/state/overlay.ts:39-40`), move face down (`rules/engine/keywordActions.ts:141-163`) | owner/controller of the exiled card (`game/view.ts:83`); others get `HIDDEN_DEF` (proved: `hiddenAudit.ts`, no name leak to seat 1) | Drawn tucked face down, not tappable (`GoldfishTable.tsx:1032-1036`, `pointerEvents="none"`). The FocusPanel says nothing about it. The only way to look is More > "Look at the card under it" (`TableSheets.tsx:86,144-153`) | **PARTIAL** (H-01) |
| 2 | Hideaway: the 702.75a look right follows the permanent's controller | n/a | goes by the exiled card's owner/controller, not the hideaway permanent's controller (`view.ts:83`) | a player who takes control of the Bridge gets "Look under it" but sees a card back | **PARTIAL** (H-01) |
| 3 | Second hideaway / "exiled with" (O-Ring, imprint, Bag-style, 607.2a) | `overlay.exiledWith[card] = perm` (`overlay.ts:46`, `rules/stack/resolve.ts:3796-3799`) | the exiled card as its zone allows | "Holds N" chip plus names as text (`components/table/playerStatus.ts:167-171`). The cards can't be opened from the permanent, only by finding them in the owner's exile | **PARTIAL** (H-02) |
| 4 | Foretell | face down in exile + `chosen.foretoldTurn` (`rules/engine/live.ts:2425-2432`), alt cost (`rules/engine/altCosts.ts:111`) | owner only (`view.ts:83`) | Seen and cast only from your own Exile browser; not in the MayPlayBar or the hand group (`components/table/mayPlay.ts:63-77`); the chip reads "4 · chosen foretoldTurn" | **PARTIAL** (H-03, H-09) |
| 5 | Adventure: "on an adventure" | `snap.adventures` (`hooks/useRulesEngine.ts:697,719,738`) | public | Cast only from the Exile browser; no chip, not in the MayPlayBar, nothing for opponents | **PARTIAL** (H-03) |
| 6 | Face-down permanents (morph, megamorph, disguise, manifest, cloak) | `faceDown`, `castOf.faceDown` | owner and controller (`view.ts:83`). 708.5 says controller only | FocusPanel `peek` shows the face to the controller (`FocusPanel.tsx:158-162`). The board shows a back to the controller too. "Turn face up" is only under More | **OK, with minors** (H-10, H-11) |
| 7 | Face-down spell on the stack | card waits in hand, faceDown | not sent to others (`view.ts:146`); proved, no leak while on the stack | StackTop / CardPeek `peek` shows it to its controller | **OK** |
| 8 | "Face-down creature N" names | `faceDownCards` order (`game/faceDown.ts:22-31`) | per view | The number for the same card differs between phones while a face-down spell is on the stack (proved: `hiddenAudit2.ts`, seat 0 reads "2", seat 1 reads "1") | **minor** (H-11) |
| 9 | Gonti-style face-down exile with a look/play grant | `overlay.mayPlay` (seat, iids, zone) | grantee sees it, owner sees a back (`view.ts:76-80`) | MayPlayBar, HandFan `others`, zone-browser tag | **OK** |
| 10 | Impulse "may play" (Ragavan class) | `overlay.mayPlay` | public cards | MayPlayBar + hand group + "Let me play it…" by hand | **OK** |
| 11 | Face down with nobody allowed to look (Necropotence) | `CardInstance.unseen` (`game/core.ts:426`) | hidden from the owner too (`view.ts:82`) | table games right. In solo it leaks (H-07) | **OK** (table) |
| 12 | Suspend and time counters | engine doesn't run suspend, it only leaves notes (`live.ts:1920-1922, 3100-3105`) | counters are public | No way to put counters on a card in exile: Counters is offered on the battlefield only (`TableSheets.tsx:135`, `FocusPanel.tsx:133`), though `game/core.ts:462-465` accepts it | **CAN'T ACT** (H-04) |
| 13 | Cards in exile with counters (egg, hatching, nightmare) | `card.counters` | public | Pills shown on cards in zone browsers; can't be changed by hand (same gap as H-04) | **PARTIAL** (H-04) |
| 14 | Revealed cards (hand or card) | `snap.revealed` for one step (`live.ts:3912-3914`), `reveal` event | everyone while it lasts (`view.ts:151-160`); log names them (`game/logText.ts:19-21`) | PlayFeed only: 3 at a time, 6 kept, 2.5 s each (`PlayFeed.tsx:27-28,45-52`). A revealed 7-card hand loses cards from the feed; after that only the log text | **PARTIAL, minor** (H-12) |
| 15 | Scry / surveil / look at top N (engine) | question `dig` / `order_library` in `private[seat]` | asked seat only (`view.ts:164-195`, `rulesFor` 201-206) | QuestionPrompt | **OK** |
| 16 | Manual look at top N | server peek (`game/engine.ts:364-384`) | the peeking seat | Library sheet > Look at the top… (`LookTop`) | **OK** |
| 17 | "Look at the top card any time" + play from top (Augur of Autumn, in the app decks) | `looksAtTop` (`rules/engine/restrictions.ts:566-569`), `playFrom` library_top | table games: the top card is a placeholder for its owner (`view.ts:70-72`; server peeks only for questions, `rules/engine/server.ts:53-58`); proved in `hiddenAudit3.ts` | `looksAtTop` is used nowhere. The library sheet's "Play land / Cast <top>" needs `state.cards[top]` (`GoldfishTable.tsx:679`), so in table games it never shows | **CAN'T SEE / CAN'T ACT** (H-05) |
| 18 | Play with the top card revealed (an opponent's) | `PlayerState.topRevealed` | everyone gets the top card (`view.ts:71`) | Own pile only (`GoldfishTable.tsx:1126,1197`). An opponent's library is always a card back (`ZoneRail.tsx:39-41`) or a count (`OpponentStrip.tsx:93`) | **CAN'T SEE** (H-06) |
| 19 | Command zone (commanders, emblems) | zones.command | public | CommandSlot, OpponentStrip/ZoneRail commanders (face-down filtered, `OpponentStrip.tsx:49-51`), emblems as PlayerBadges | **OK** |
| 20 | Aura/Equipment attached to a permanent of ANOTHER controller (Pacifism on their creature, my Equipment on a stolen creature, bestow on theirs) | `attachedTo`; the card stays in its controller's battlefield zone (`game/core.ts:642-664`) | public | Drawn nowhere. Each mat collects attachments from its own zone only (`GoldfishTable.tsx:1007-1013`) and skips attached cards (`:1027`). Proved: `attachAudit.test.tsx`, bear drawn, aura not | **CAN'T SEE / CAN'T ACT** (H-08) |
| 21 | Attachments on the same mat | same | public | Peeking behind the host, tappable | **OK** |
| 22 | Curses (Aura on a player) | `chosen.player` (`rules/engine/run.ts:240-252`, `conditions.ts:84-86`) | public | only a "chosen player" chip on the caster's mat; nothing at the enchanted player's chip | **PARTIAL, minor** (H-13) |
| 23 | Bestowed state | `chosen.bestowed = '1'` (`live.ts:2788`) | public | Chip "1 · chosen bestowed" (proved, `hiddenAudit4.ts`) | **minor** (H-09) |
| 24 | Mutate | not modelled by the engine | n/a | by hand with Attach (draws as an attachment) | **not in engine** (noted only) |
| 25 | Copies | `copyOf`, layer 1 | copied def sent with the permanent (`view.ts:131-133`) | Copy badge (`BoardCard.tsx`), "really X" line in the FocusPanel (`FocusPanel.tsx:95-97,177`) | **OK** |
| 26 | Token's creator | `def.madeBy`, `chosen.createdWith` | public | "Made by X" only for linked tokens (`playerStatus.ts:156`); `madeBy` is never shown | **minor** (H-14) |
| 27 | Phased out | `zones.phased` | public | Faded on the mat, "Phase in" in the card menu, status line | **OK** |
| 28 | Solo vs computer: the board isn't redacted | full `TableState` in `useGoldfish` (`GoldfishTable.tsx:159-165,188`) | no `viewFor` on the phone | CardPeek shows the computer's face-down cards face up; `viewerName` names them (proved: `peekAudit.test.tsx`) | **LEAKS** (H-07) |

### Findings

### H-01 (major): Hideaway card: you can look at it only three taps deep, and the board tells you to look in the wrong place
- **On the phone.** Mosswort Bridge enters and the card is tucked under it as a card back, for its owner too. Tapping the Bridge opens the FocusPanel: Tap, Counters, More. It says nothing about the card underneath. Tapping the tucked card does nothing: it has `pointerEvents="none"`, and its label says "open this card to look at it". The look is the fifth or sixth row of More (the CardMenu). The card in your Exile is shown face up, but nothing there says it is the Bridge's hidden card (`overlay.hidden` is not read by `permanentStatus`). That is the owner's complaint.
- **Also.** 702.75a gives the right to look to "the player who controls the permanent that exiled this card". `visibility` (`game/view.ts:83`) uses the exiled card's owner/controller. A player who takes control of the Bridge gets the "Look at the card under it" row, because `TableSheets.tsx:86` checks the Bridge's controller, but sees only a back.
- **Evidence.** `components/table/GoldfishTable.tsx:1016-1036`, `components/table/FocusPanel.tsx:122-134,193-201`, `components/table/TableSheets.tsx:76-77,86,144-153`, `components/table/playerStatus.ts:167-171` (exiledWith only, no `hidden`), `game/view.ts:74-83`. The existing test `__tests__/unit/hooks/hideaway.test.tsx:61-63` asserts the face-down-on-the-mat design.
- **Fix (smallest).**
  1. In `FocusPanel`, add a "Hidden under it" row for a battlefield card with `overlay.hidden[iid]`: a 40-pt thumbnail, face up when `canSee`, a back otherwise. A tap opens `CardPeek` (`rules.showPeek({ iid: hiddenIid })`), which already draws with `peek`.
  2. Give the tucked card on the mat a tap that opens the host's FocusPanel.
  3. In `permanentStatus`, add a chip on the host ("Hideaway · 1 card under it") and a line on the exiled card ("Hidden under Mosswort Bridge").
  4. In `view.ts` `visibility`, for a face-down exile card that is `overlay.hidden[x]` (or exiledWith by a hideaway source), add the source permanent's controller to the viewers.
  5. Update the hideaway test's label.

### H-02 (minor): Cards "exiled with" a permanent are a text line you can't open
- **On the phone.** O-Ring, imprint, a second hideaway or a Bag-style pile shows "Holds 2" and the names in the FocusPanel's keyword list. To read a card you must go to the owner's Exile and find it by hand. For face-down linked cards the name reads "Face-down creature N", although it isn't a creature.
- **Evidence.** `components/table/playerStatus.ts:167-171`, `game/faceDown.ts:27-31`.
- **Fix.** Use the same FocusPanel thumbnail row as H-01 ("Exiled with it"), built from the reverse of `overlay.exiledWith`. A tap opens CardPeek, which respects the view's redaction. In `faceDownName`, say "Face-down card N" outside the battlefield.

### H-03 (major): Foretold and on-an-adventure cards are only reachable from the Exile browser
- **On the phone.** After you foretell, or after an Adventure resolves, the card sits in your exile. The MayPlayBar and the hand's "others" group, which were built for exactly this after Ragavan, don't list it, because `playableElsewhere` only knows `mayPlay` grants and `exiledWithGrant`. You have to remember to open Exile and tap it. There the first, primary action is a plain "Cast · needs permission", and the right action "Cast · Foretell {X}" comes second. Opponents see a face-down card or a plain exiled card, with no "foretold" or "on an adventure" mark, although both are public.
- **Evidence.** `components/table/mayPlay.ts:63-77`, `rules/engine/altCosts.ts:111`, `rules/engine/live.ts:2425-2432`, `hooks/useRulesEngine.ts:697,717-719,738-739,743,750-753`. No component reads `adventures` or `foretoldTurn` except `useRulesEngine`. Autopass already treats foretold cards as playable (`rules/engine/autopass.ts:65-73`), so the table stops for a card it never shows.
- **Fix.**
  1. In `playableElsewhere`, add your own face-down exiled cards with foretell whose `foretoldTurn` is earlier than the current turn, and your exiled cards in `snap.adventures`, with a tag: "Foretold · your exile", "On an adventure".
  2. In `cardActions`, put the foretell/adventure cast first when there is no grant.
  3. Add a small chip on the exile card for everyone: Mana-font foretell / adventure glyphs exist in `manaGlyphs.ts`.

### H-04 (major): Suspend (and any counter on an exiled card) can't be done by hand
- **On the phone.** Casting a suspend card leaves a note: "pay its suspend cost and exile it from your hand with its time counters by hand; at each upkeep remove one". The phone has no way to put or remove a counter on a card in exile. Counters… is offered only for the battlefield, in both the CardMenu and the FocusPanel, and the ZoneBrowser has no counters entry. The table core allows it (`game/core.ts:462-465`: "on a card in exile (void counters, time counters: 122.1)"). So the engine's own upkeep reminder (`live.ts:3100-3105`, which needs time counters on the card) can never fire from a phone-made suspend. The player plays suspend from memory.
- **Evidence.** `components/table/TableSheets.tsx:133-135`, `components/table/FocusPanel.tsx:133`, the ZoneBrowser selected bar (`TableSheets.tsx:350-368`), `rules/engine/live.ts:1920-1922,3100-3105`.
- **Fix.** Show "Counters…" in `CardMenu` when `zone === 'exile'` and in the ZoneBrowser's own-zone bar. Both open the existing `CountersSheet`, which has "time" via its custom field; add "time" to `PRESET_COUNTERS`. Optionally add a hand-card menu row "Suspend N" (move to exile + N time counters in one dispatch) as the manual escape until the engine runs 702.62.

### H-05 (blocker): "Look at the top card of your library any time" / play from the top doesn't work in table games
- **On the phone.** With Augur of Autumn (in the app decks), Vizier-type cards or Mystic Forge-type cards, the engine knows you may look at the top card and play lands or cast from it. On the table server the phone gets the top card as a placeholder, because `viewFor` shows library cards only when revealed or while a peek is open, and the server opens peeks only for questions. The library sheet's "Play land / Cast <top card>" is gated on `state.cards[top]`, so in a table game it never appears. Nothing calls `looksAtTop`, so there is no "look" either. The only escape is Look at the top 1 (a manual peek), then moving the card to the hand, which casts it from the wrong zone. Solo works only because solo state is unredacted.
- **Evidence.** `game/view.ts:70-72`, `rules/engine/server.ts:53-58`, `components/table/GoldfishTable.tsx:679`, `rules/engine/restrictions.ts:566-569` (no caller besides `__tests__/unit/rules/liveRestrictions2.test.ts`). Proof: `rules/scripts/scratch/hiddenAudit3.ts`, where `looksAtTop` = Augur of Autumn, `playFrom` = land from library_top, and seat 0's view has `?0l0` with no card.
- **Fix.** In `viewFor`, treat the top card of a seat's own library as `'full'` for that seat when the rules snapshot says it may look at it. Either the engine writes `rules.lookTop: SeatId[]` (from `looksAtTop`) into the snapshot each step, or `server.ts` adds the top iid to `peeks[seat]`. Then show your top card face up on your library pile with a small eye badge, only on your phone. The existing library sheet action then works.

### H-06 (major): An opponent's top card revealed is never drawn
- **On the phone.** When an opponent plays with the top card revealed (by hand, or by a static the engine syncs, `live.ts:1261-1271`), every phone receives the card, but the opponent's library is always a card back in the ZoneRail and a number in the OpponentStrip. You can't see a public card.
- **Evidence.** `game/view.ts:71`, `components/table/ZoneRail.tsx:39-41`, `components/table/OpponentStrip.tsx:93`. Own pile only: `GoldfishTable.tsx:1126,1197`.
- **Fix.** In `ZoneRail` and the OpponentStrip library Stat, draw the top card when `p.topRevealed && state.cards[p.zones.library[0]]`. A tap opens CardPeek. Use the same "revealed" eye mark.

### H-07 (major): Solo against the computer, the board isn't redacted, and the computer's face-down cards leak
- **On the phone.** `useGoldfish` keeps the full state and `TableBoard` draws it (the computer itself decides on `viewFor`, the player's board does not). Components that trust the view then show hidden cards:
  - `CardPeek` (opened from CombatPanel rows, StackSheet and StackTop items) draws with `peek`, so the computer's face-down attacker or the source of its trigger shows face up with its text.
  - `viewerName` gives "Face-down creature 1 (Real name)" in combat marks, stack target words and status lines.
  - Your own Exile browser draws with `peek`, so a card the computer exiled face down from your library, or a Necropotence-style `unseen` card, shows face up.
- **Evidence.** `components/table/GoldfishTable.tsx:159-165,188,561,752`, `components/table/RulesPanel.tsx:365-377`, `game/faceDown.ts:53-59`, `components/table/combatMarks.ts:24`, `components/table/TableSheets.tsx:334`. Proof: `rules/scripts/scratch/peekAudit.test.tsx`: `viewerName` is "Face-down creature 1 (Secret Angel)" and CardPeek renders the name and text.
- **Fix.** In `GoldfishTable` (solo), pass `TableBoard` a display state `viewFor(solo.state, 0, ownLibraryPeek)` while `useRulesEngine` and `dispatch` keep the full state. `cardActions` already reads `gameRef`. `ownLibraryPeek` is every iid of seat 0's library, so LookTop and Search keep working. Alternatively, guard `CardPeek` and `viewerName` with `canSee`, but the display-state fix covers every reader at once.

### H-08 (blocker): An Aura or Equipment attached to another player's permanent is drawn nowhere
- **On the phone.** Put your Pacifism on an opponent's creature, or have your Equipment's creature stolen. The attachment is still in your battlefield zone (control doesn't change, and `attach` doesn't move zones). Your mat skips it because it is attached. The host's mat only collects attachments from its own zone. The card disappears from every phone: its controller can't tap it, use its abilities, unattach it or read it. The opponent can't see why their creature can't attack.
- **Evidence.** `components/table/GoldfishTable.tsx:1007-1013,1027`, `game/core.ts:642-664`. Proof: `rules/scripts/scratch/attachAudit.test.tsx` prints "bear drawn true aura drawn false".
- **Fix.** In `Mat`, build `attachments` from every player's battlefield: hosts on this mat, attachments from anywhere. Draw foreign attachments peeking behind the host, `draggable` only when `card.controller === SEAT`, and `onTap` to the controller's handlers (others get `onLongPress` = focus, as today). Mirror this in `battlefieldBox` so the camera frames them. Add "Attached: Pacifism (Ana's)" to the host's FocusPanel lines.

### H-09 (minor): Engine notes on cards show as nonsense chips
- **On the phone.** `chosen.bestowed`, `foretoldTurn`, `castBy` and `prepared` fall through to the generic "chosen …" branch. Chips and lines read "1 · chosen bestowed", "4 · chosen foretoldTurn", "1 · chosen castBy", "1 · chosen prepared". The CardMenu subtitle adds " · chose 1" or " · chose 4".
- **Evidence.** `components/table/playerStatus.ts:127,153-160`, `components/table/TableSheets.tsx:117`. Proof: `rules/scripts/scratch/hiddenAudit4.ts`.
- **Fix.** Add these keys to `NOTE_KEYS` with words: "Bestowed · an Aura", "Foretold on turn N · castable from your next turn", "Cast by Ana", "Prepared" (as the subtitle already says). Skip them in the CardMenu subtitle the same way.

### H-10 (minor): Face-down: the owner who doesn't control it still sees it; the controller sees only backs on the board
- **On the phone.** `visibility` shows a face-down permanent to its owner and its controller. 708.5 says only the controller may look ("can't look at … face-down permanents controlled by another player"). So an owner whose face-down creature was stolen keeps seeing it, and an owner of a card someone else manifested sees it. On the board your own face-down permanents are all identical backs. You tap each one to learn which is which. "Turn face up" is only under More, because `focusMain` never offers it.
- **Evidence.** `game/view.ts:83`, `components/table/BoardCard.tsx:84-87`, `components/table/GoldfishTable.tsx:880-891`.
- **Fix.** On the battlefield (and the stack), use the controller only. Keep owner-or-controller for exile, and add the hideaway rule from H-01. For your own face-down permanents, a tiny corner thumbnail or the name chip, on your phone only. In `focusMain`, return "Turn face up · {cost}" for your face-down permanent.

### H-11 (minor): "Face-down creature N" means different cards on different phones
- **On the phone.** `faceDownName` numbers every face-down card in the viewer's state. While a face-down spell is on the stack, its controller's view has that card (in hand) and the others' views don't. The same card is "Face-down creature 2" on one phone and "1" on another (proved: `hiddenAudit2.ts`). Face-down exiled cards (hideaway, foretell) are also counted and called "creature", and numbers shift when an earlier one is turned up.
- **Evidence.** `game/faceDown.ts:19-31`.
- **Fix.** Number by a public order kept by the table: assign `faceDownNo` on the card when it turns face down (in `game/core.ts` move/flip), never reused. Count only the battlefield and the stack for "creature"; use "face-down card N" in exile.

### H-12 (minor): A revealed hand is shown 3 cards at a time for 2.5 s, and some never show
- **On the phone.** A step that reveals a whole hand adds one PlayFeed item per card. The feed keeps 6 and shows 3 at a time, so a 7-card hand loses cards. Once the step is over the cards are gone from the view, and only the log line remains.
- **Evidence.** `components/table/PlayFeed.tsx:27-28,45-52,75-76`, `rules/engine/live.ts:3912-3914`.
- **Fix.** Turn one reveal step into one feed item ("Ana revealed 7 cards"). A tap opens a small sheet of those cards while `snap.revealed.n` is still current. After that the log line stays.

### H-13 (minor): A Curse shows only on its caster's side
- **On the phone.** An "enchant player" Aura sits on its controller's mat with a "chosen player" chip. The cursed player's chip and PlayerBadges show nothing.
- **Evidence.** `rules/engine/run.ts:240-252`, `rules/engine/conditions.ts:84-86`, `components/table/playerStatus.ts:158`.
- **Fix.** In the player badges (`playerEffects` or `PlayerBadges`), add a badge on the enchanted player for each Aura with `chosen.player` and no `attachedTo`. A tap opens the Aura.

### H-14 (minor): A token's creator isn't shown unless the token is linked
- **On the phone.** `def.madeBy` (who made the token) is used only to find art. "Made by X" appears only for linked tokens (`chosen.createdWith`).
- **Evidence.** `components/table/playerStatus.ts:156`, `game/types.ts:66-69`.
- **Fix.** In `permanentStatus`, for a token with `def.madeBy` and no `createdWith`, add the line "Made by X" (FocusPanel lines only, no chip).

Not raised as findings: mutate is not modelled by the engine (by hand with Attach; it becomes visible on another player's creature once H-08 is fixed). The "look at" statics on exiled-with cards (Grimoire Thief type, outside `mayPlay`) aren't modelled.

---

# Report: audit-state

### Audit: state on permanents, on players, and "in the air"

Auditor scope: everything the engine keeps on a permanent, on a player, or waiting to happen. For each item: where the engine keeps it, whether `game/view.ts` sends it, and what on the phone shows it and lets a player fix it by hand.

**What the view sends.** `viewFor` sends the whole `state.rules` snapshot to every seat. Only `rules.private` is cut per seat (`game/view.ts:181`, `rulesFor` at `game/view.ts:201-206`). The overlay (`rules/state/overlay.ts:29-115`) reaches every phone, including `hidden`, `delayed`, `effects`, `playerEffects`, `skips`, `extraTurns`, `orderChoice`, `memory` and `mayPlay`. The phone swaps seats in it (`hooks/useSharedTable.ts:292`, `swapSnapshotSeats`). So **every gap below is in the UI, not in the redaction.** One exception is correct as it stands: a face-down exiled card's face goes only to its owner or controller (`game/view.ts:74-83`).

Proof script (gitignored): `rules/scripts/scratch/audit-state.ts`. It builds a table with a hideaway link, a delayed sacrifice, unearth's `exile_if_leaves`, a `becomes` effect (set types, colour, name, loses abilities), an `orderChoice` and a turn memory with two casts. Output: `permanentStatus` returns `[]` for the hideaway land, for the hidden card and for the creature. `typeChips` returns `[]`. `playerBadges` returns `[]`.

### Table

| # | Item | Engine keeps it | Sent | Phone shows it | Fix by hand | Verdict |
|---|---|---|---|---|---|---|
| 1 | Hideaway card under a permanent | `overlay.hidden` (overlay.ts:40; keywordActions.ts:159, resolve.ts:2999) | yes | Only in CardMenu "Look at the card under it", controller only (TableSheets.tsx:86,144-150), reached through FocusPanel → More (FocusPanel.tsx:218). No chip, nothing for other seats, no link on the exiled card | Let me play it… from your exile | **S-01** |
| 2 | Second hideaway / linked exiles (O-Ring style) | `overlay.exiledWith` (overlay.ts:46) | yes | "Holds N" chip with names; "Exiled with X" (playerStatus.ts:169-172) | – | PARTIAL **S-18** |
| 3 | Chosen colour / type / name / player / mode / number | `CardInstance.chosen` (types.ts:114) | yes | Chips across the card top (playerStatus.ts:146-160 → BoardCard `types`); CardMenu subtitle (TableSheets.tsx:117); FocusPanel lines | none: `choose` is valid (validate.ts:90-94) but no component sends it | CAN'T ACT **S-06** |
| 4 | Class level | `chosen.level` | yes | "Level N" chip (playerStatus.ts:148) | none | CAN'T ACT **S-06** |
| 5 | Room doors | `chosen.doorN` | yes | Lock shades + chips (BoardCard RoomDoors, playerStatus.ts:161-164) | unlock via engine | OK |
| 6 | +1/+1, −1/−1, loyalty, charge, lore, any kind on a permanent | `CardInstance.counters` | yes | Pills on the card (BoardCard.tsx:157-168); +1/+1 merged into the P/T box; lines in FocusPanel | CountersSheet: presets + any custom kind (TableSheets.tsx:497-541) | OK |
| 7 | Stun / shield / finality counters | counters | yes | Pill + what the counter does (cardIcons.ts:143,179) | CountersSheet | OK |
| 8 | Keyword counters (flying counter…) | counters → layer 6 | yes | Pill + keyword icon | CountersSheet; ModifySheet | OK |
| 9 | Poison | `PlayerState.poison` | yes | Life chip / opponent stats | life sheet | OK |
| 10 | Energy / experience / rad / tickets / other player counters | `PlayerState.counters` | yes | Badges (playerStatus.ts:79-82) | − / + on existing kinds; from zero only energy, experience, rad (PlayerBadges.tsx:17) | PARTIAL **S-12** |
| 11 | Goaded (by whom) | `goadedBy` | yes | "Goaded · by X" chip (playerStatus.ts:173) | none (validate.ts:82 allows `goad`, no UI) | CAN'T ACT **S-06** |
| 12 | Goaded by a static (an Aura) | chars `goaded` (characteristics.ts:607-614) | yes | not shown (only `goadedBy` is read) | – | CAN'T SEE **S-17** |
| 13 | Suspected / saddled / exerted | `chosen.*` | yes | Chips (playerStatus.ts:149-153) | none | CAN'T ACT **S-06** |
| 14 | Monstrous | `monstrous` | yes | Chip | none (validate allows `monstrous`) | CAN'T ACT **S-06** |
| 15 | Renowned, day/night | not tracked by the engine | – | – | custom counter only | N/A (engine gap, handoff) |
| 16 | Summoning sick | `overlay.entered` / `controlSince` | yes | "zZ" (GoldfishTable.tsx:357, BoardCard.tsx:182) | – | OK |
| 17 | Regeneration shield | effects `regen` | yes | "Regenerates ×N" chip (playerStatus.ts:176-177) | can't remove | PARTIAL **S-09** |
| 18 | Prevention shield on a permanent or a player | effects `prevent` | yes | Chip / 🛡 badge (playerStatus.ts:106-110,178-181) | can't remove | PARTIAL **S-09** |
| 19 | Phased out | `zones.phased` | yes | Faded on its board (GoldfishTable.tsx:998-1031); chip; opponent "phased" count | "Phase in" (TableSheets.tsx:127) | OK |
| 20 | Transformed / face | `faceIndex` | yes | The card face | Transform (CardMenu) | OK |
| 21 | Saga chapter | lore counters | yes | 📜 pill | CountersSheet | OK |
| 22 | Crewed Vehicle | `becomes` addTypes creature | yes | "Creature" type chip, until EOT (cardIcons.ts:191-204) | – | OK |
| 23 | "Can't block / attack this turn" (one-shot) | effects `rule` | yes | Chip with source and duration (playerStatus.ts:189-191) | can't remove | PARTIAL **S-09** |
| 24 | Restrictions from another permanent's static (Pacifism-style, "creatures can't block") | statics | yes | not on the affected card (only effects `rule` are read) | – | CAN'T SEE **S-17** |
| 25 | Until-EOT pumps | `overlay.pumps` | yes | P/T box colour + breakdown "+3/+3 from X · until end of turn" (pt.ts, FocusPanel.tsx:186-191) | ModifySheet can add the opposite pump | OK |
| 26 | Granted keywords (temporary and static) | effects `grant`, statics | yes | Icons on the card (temporary ones styled), lines "from X · until" (cardIcons.ts:159-163,210) | add only; can't remove a wrong grant | PARTIAL **S-09** |
| 27 | Where P/T comes from | `computeChars.ptSteps` | yes | FocusPanel "Power / toughness" lines | – | OK |
| 28 | Types, colours, name, "loses all abilities" after layers | `computeChars` typeLine/colors/name/noAbilities (characteristics.ts:257,614) | yes | Added types and subtypes only (cardIcons.ts:198). FocusPanel prints the printed type line (FocusPanel.tsx:184). Colours, set types, new name, lost abilities: nowhere | – | CAN'T SEE **S-04** |
| 29 | Temporary control change | effects `control` | yes | "Controlled by X · until…" (playerStatus.ts:186) | can't end it | PARTIAL **S-09** |
| 30 | Permanent control change (owner ≠ controller) | `card.owner`/`controller` | yes | nothing says who owns it | – | CAN'T SEE **S-16** |
| 31 | Copy for a while | effects `copy` | yes | Chip + Copy badge | – | OK |
| 32 | "If it would die, exile it instead" | effects `exile_instead`/`exile_if_dies` | yes | Chip (playerStatus.ts:184) | – | OK |
| 33 | Unearth "if it would leave, exile it instead" | effects `exile_if_leaves` (overlay.ts:313) | yes | not shown (playerStatus.ts:184 checks the two kinds above only) | – | CAN'T SEE **S-03** |
| 34 | Delayed triggers (dash return, warp exile, blitz/sneak sacrifice, unearth exile, flicker returns, "until this leaves") | `overlay.delayed` (overlay.ts:72,262-291; live.ts:2859,2901,2926) | yes | **nothing reads `delayed`** | removable only once on the stack (RulesPanel.tsx:407); `atOnce` never uses the stack | CAN'T SEE **S-02** |
| 35 | "You may play it" grants | `overlay.mayPlay` | yes | MayPlayBar, hand group, zone tags, chips | Let me play it… | OK |
| 36 | Emblems | command zone, Emblem type | yes | ✦ badge, tap opens it (playerStatus.ts:87-91) | – | OK |
| 37 | Monarch / initiative | `state.monarch`/`initiative` | yes | 👑 / 🏰 badge (playerStatus.ts:83-84); for opponents only in their details sheet | none (validate.ts:98 allows `designation`, no UI) | CAN'T ACT **S-07**, **S-10** |
| 38 | City's blessing | `overlay.cityBlessing` | yes | 🏛 badge | none | CAN'T ACT **S-07** |
| 39 | Dungeon and room | `PlayerState.dungeon` | yes | 🗝 badge | none (`venture` not sent by any component) | CAN'T ACT **S-07** |
| 40 | Max hand size | computed `maxHandSize` (turn.ts:37) | n/a (computed) | not shown | – | CAN'T SEE **S-14** |
| 41 | Extra land drops / lands played this turn | `landsLeft` (timing.ts:64-74) from memory + statics + `extraLands` | yes | Only a granted extra land ("May play 1 more land"); count left / played not shown | – | PARTIAL **S-14** |
| 42 | Cost reductions / taxes in force | statics; `playerEffects.next` | yes | Pay sheet lines "how the cost adds up" (RulesPanel.tsx:524); a one-shot player effect shows as a vague title (playerStatus.ts:98-102) | "Continue" on a short payment | PARTIAL **S-13** |
| 43 | "Can't" on a player (one-shot) | `playerEffects.rule` | yes | Badge with words (playerStatus.ts:52-71,96-104) | can't remove | PARTIAL **S-09** |
| 44 | "Can't" on a player from a static (Erebos-style) | statics | yes | not on the player | – | CAN'T SEE **S-17** |
| 45 | Next spell has cascade / damage doubled / lands enter tapped (player effects) | `playerEffects.nextSpell/damageFactor/entersTapped` (overlay.ts:219-227) | yes | "An effect" (playerStatus.ts:98-102 ignores these fields) | – | PARTIAL **S-13** |
| 46 | Commander tax | `commanderCasts` (core.ts:293-296,412-418) | yes (filtered for face-down, view.ts:175-180) | Own: "+N" on the command pile (GoldfishTable.tsx:1301-1313), FocusPanel hint. Opponents: nowhere | none | PARTIAL **S-11** |
| 47 | Commander damage per commander | `PlayerState.commanderDamage` | yes | Lines + steppers (CommanderDamage.tsx, PlayersRow.tsx:167-170) | steppers | OK |
| 48 | Skips of steps / turns | `overlay.skips` | yes | ⏭ badge | none | CAN'T ACT **S-08** |
| 49 | Extra turns / extra combats queued | `overlay.extraTurns`, `extraCombats` | yes | ↻ / ⚔ badges (playerStatus.ts:111-114) | none | CAN'T ACT **S-08** |
| 50 | Spells cast this turn (storm), life gained/lost, creatures died, attacked | `overlay.memory` (triggers.ts:95-106) | yes | not shown (log only) | – | CAN'T SEE **S-15** |
| 51 | Floating mana and its restrictions | `snap.pool`, `snap.tied` | yes | ManaSheet + tied pips (RulesPanel.tsx:604-634); opponents in OpponentStrip (OpponentStrip.tsx:73-77,119-120) | float / pay sheet | OK |
| 52 | Replacement-effect order remembered | `overlay.orderChoice` (overlay.ts:111) | yes | not shown | no reset (handoff open item 5) | CAN'T SEE / CAN'T ACT **S-05** |
| 53 | Loyalty ability used this turn | `overlay.loyaltyUsed` | yes | refusal reason when tried (timing.ts:184) | – | OK |
| 54 | Damage marked | `overlay.damage` | yes | "N dmg" on P/T (BoardCard.tsx:176) | – | OK |
| 55 | Status in CardPeek (combat panel, stack, play feed) | – | – | CardPeek shows the image and oracle text only (RulesPanel.tsx:365-377) | – | PARTIAL **S-18** |

### Findings

### S-01 · major · Hideaway: the hidden card is undiscoverable and unmarked (owner's complaint)
- **On the phone:** the hideaway land looks like any other land. The only way to see the card is tap → FocusPanel → **More** → "Look at the card under it", for the controller only, with no hint that it exists. Other players can't see that a face-down card is linked to the land, which is public information. In your own Exile the card is face up but says nothing about the land. A second hideaway on the same permanent does get a "Holds 1" chip, so the two paths behave differently.
- **Evidence:** the link is kept at `rules/engine/keywordActions.ts:157-159` (the first card → `hidden`, the second → `exiled_with`). The only UI reader is `components/table/TableSheets.tsx:86,144-150` (CardMenu). `permanentStatus` never reads `o.hidden` (`components/table/playerStatus.ts:136-200`). The scratch proof returns `[]` for both cards. FocusPanel's More is at `FocusPanel.tsx:218`.
- **Fix:**
  - In `permanentStatus`, read `o.hidden` the same way as `exiledWith`. The permanent gets "Holds 1 · face down (hideaway)" for every seat. The exiled card gets "Hidden under <land>" (lines 169-172).
  - In `BoardCard`, add a small corner badge (a stacked-card glyph plus a count) for any permanent with `hidden` or `exiledWith` cards.
  - In `FocusPanel`, add a "Look under it" action (eye icon) for the controller, which shows the card large in the panel. Do the same for "Holds N": open those cards with face-down redaction as now. Keep the CardMenu action as a fallback.

### S-02 · major · Delayed triggers are invisible until they trigger
- **On the phone:** nothing waits visibly. That covers a dashed creature that will return to hand, a warped card that will be exiled, blitz or Sneak Attack sacrifices, unearth's exile, flickered cards that come back at the next end step, and "until this leaves" returns. Players have to remember, and they can't see whether the engine will do it. Engine mistakes can only be caught when the trigger is already on the stack (Remove). `atOnce` returns never touch the stack.
- **Evidence:** stored at `rules/state/overlay.ts:72,262-291` and created at `rules/engine/live.ts:2859,2901,2926` among other places. A grep for `delayed` over `components/table`, `hooks/useRulesEngine.ts`, `useGoldfish.ts` and `useSharedTable.ts` finds nothing. The scratch proof shows the creature with a pending sacrifice reports `[]`.
- **Fix:**
  - Add `pendingFor(state, iid)` in `playerStatus.ts`: delayed entries whose `tracked`/`objects` include the iid. It adds a chip with a ⏳ glyph and the line "<effect words> · at the next end step · from <sourceName>" (reuse `effectWords` from `promptContext.ts`). This covers permanents and exiled cards waiting to return.
  - Add a "Coming up" section at the bottom of `StackSheet` that lists every delayed entry. Each row gets a "Remove" that sends a new `fix` event (`fix_delayed_remove`, logged, undoable). That is the escape hatch.

### S-03 · minor · Unearth's "exile it if it would leave" is not shown
- **Evidence:** the effect kind is at `overlay.ts:313`. `playerStatus.ts:184` only handles `exile_instead` and `exile_if_dies`. The scratch proof returns `[]`.
- **Fix:** add `e.kind === 'exile_if_leaves'` to the same line, with the words "Exiled if it would leave" (new `status.exileIfLeaves` key, EN/ES).

### S-04 · major · Layered types, colours, name and lost abilities never reach the screen
- **On the phone:** a creature under Darksteel Mutation or Humility, an "it becomes an artifact named Excalibur" effect, or Painter's Servant's colour all look printed. FocusPanel prints the card's own type line. Colours appear nowhere. "Loses all abilities" has no mark, and the card image still shows the abilities. Only *added* types and subtypes from one-shot `becomes` effects get a chip. Static type changes (Opalescence, "all creatures are the chosen type") are not shown either.
- **Evidence:** the engine computes `typeLine`, `colors`, `name` and `noAbilities` at `rules/engine/characteristics.ts:257,614`. `typeChips` reads only `addTypes`/`addSubtypes` of overlay `becomes` (`components/table/cardIcons.ts:191-204`). FocusPanel uses `face.typeLine` (`FocusPanel.tsx:184`). The scratch proof returns `[]` for set types, blue, Excalibur and lose-abilities.
- **Fix:**
  - In FocusPanel, show the layered type line from `computeChars(...).of(iid).typeLine` when it differs from the printed one ("Now: Artifact — Equipment · printed: Creature — Bear").
  - Add a colour line with Mana-font colour pips when the colours differ.
  - When `noAbilities`, add a "No abilities · from <source>" chip in `permanentStatus`, and grey the keyword icons.
  - Change `typeChips` to compare the layered type line with the printed one, so static changes show too.

### S-05 · major · The remembered replacement-effect order can't be seen or reset
- **On the phone:** after one 616.1 answer about counters, the engine reuses that order for the rest of the game while the same sources stay. A mistaken tap is permanent, and nobody can see which order is in force.
- **Evidence:** stored at `rules/state/overlay.ts:111,136`. No UI reads `orderChoice`. Handoff open item 5 says "there is no way to change the remembered order by hand yet".
- **Fix:** add a player badge in `playerBadges` (⇅ glyph): "Counters on you: Hardened Scales, then Doubling Season". Its sheet row gets "Ask again", which sends a new `fix` event that deletes that `orderChoice` key.

### S-06 · major · No manual tool for marks on a card (chosen value, level, goad, suspected, monstrous, exerted, saddled)
- **On the phone:** these marks show as chips, but when the engine is wrong, or a card is played by hand ("as this enters, choose a creature type" on a card the engine can't read), nobody can set or clear them. Other players then never see the choice.
- **Evidence:** `game/validate.ts:82-102` already accepts `goad`, `choose` and `monstrous` from a phone, but no file in `components/` or `app/table` sends `choose`, `goad` or `monstrous` (grep).
- **Fix:** add a "Marks…" row in `CardMenu` (`TableSheets.tsx`, next to Counters…). It opens a small sheet:
  - "Chosen: type / colour / name / player / number": a text field, plus a colour row with Mana-font pips and a player picker, sending `choose` (value null to clear).
  - Class level: a stepper sending `choose level`.
  - Toggle chips for Goaded (by me), Suspected, Monstrous.
  - For an opponent's permanent, only the goad toggle.

### S-07 · major · Monarch, initiative, city's blessing and dungeon can't be set by hand
- **On the phone:** the badges show these. When the engine misses a change (a card it can't read, damage it didn't attribute), the wrong player keeps drawing at the end step and nothing moves it.
- **Evidence:** shown at `playerStatus.ts:83-86`. `validate.ts:98` accepts `designation`, but no component sends `designation`, `venture` or `city_blessing`.
- **Fix:** in `PlayerBadgeSheet`, add for any seat "Make <name> the monarch" and "Give <name> the initiative" (👑 / 🏰), which send `designation`. For your own seat, add "City's blessing" (an engine `fix` event). Dungeon: "Venture…" with the room list.

### S-08 · major · Extra turns, extra combats and skips can't be added or removed by hand
- **On the phone:** these are shown when the engine queues them. A card the engine doesn't read ("take an extra turn", "skip your next untap step") can't be played at all, because the turn order is engine-driven and `fix` events cover only stack items.
- **Evidence:** shown at `playerStatus.ts:92-95,111-114`. The fix events are `fix_remove`, `fix_move`, `fix_targets`, `fix_effects`, `fix_controller`, `fix_add` and `fix_priority` (`rules/stack/stack.ts:152-160`). None touches `extraTurns`, `extraCombats` or `skips`.
- **Fix:** add `fix` events that apply the existing overlay events (`extra_turn`, `extra_combat`, `skip`, plus `used: true` to drop one). Expose them in `PlayerBadgeSheet`: "Add an extra turn after this one", "Add a combat phase", "Skip next…" (a picker of `SKIP_WORDS`), and a × on each existing ↻ / ⚔ / ⏭ line.

### S-09 · major · Wrong temporary effects can't be undone by hand
- **On the phone:** the effects show (granted keyword, "can't block", a regeneration or prevention shield, control until end of turn, a "can't" on a player), but there is no way to end one when the engine applied it wrongly. ModifySheet can only add a pump or a keyword. An opposite pump works for P/T only.
- **Evidence:** `ModifySheet` (`components/table/RulesPanel.tsx:694-713`) and `modify` (`rules/engine/live.ts:224,3874`) only add effects. Overlay events `effect_remove` and `player_effect_remove` exist (`overlay.ts:167,179`), but no phone action reaches them.
- **Fix:** add a `fix` event `fix_end_effect { seq }` that applies `effect_remove` / `player_effect_remove`. Each status line built from an effect with a `seq` (`permanentStatus`, `playerBadges`, keyword lines from `grant` effects) carries its `seq`. In FocusPanel and PlayerBadgeSheet, each such line gets a small ×, logged "ended by hand".

### S-10 · minor · Opponents' badges are two taps away
- **On the phone:** the players row chips show life, cards and poison only. An opponent's crown, initiative, energy, extra turn, skip or shield is visible only in their details sheet (first tap watches, second tap opens it).
- **Evidence:** the chips are at `components/table/PlayersRow.tsx:72-100`. `PlayerBadges` for opponents appears only inside `OpponentStrip` (`OpponentStrip.tsx:118`), which renders only in `PlayerDetailSheet` (`PlayersRow.tsx:167`).
- **Fix:** add up to three badge glyphs on the second line of each opponent chip (`playerBadges(state, p.seat).slice(0, 3)`, the 👑 first), with "+N" when there are more.

### S-11 · minor · Commander tax: opponents' not shown, no correction
- **Evidence:** own tax is at `GoldfishTable.tsx:1301-1313`. `OpponentStrip` commander cards (`OpponentStrip.tsx:103-113`) show no tax. Tax is counted only from moves (`game/core.ts:293-296,412-418`). A hand move command → battlefield counts as a cast, and nothing corrects it.
- **Fix:** add a "+N" badge under each commander in `OpponentStrip`. In your own command-pile menu, add a tax stepper as a new `commander_cast` table event (own seat only).

### S-12 · minor · Player counters other than energy, experience and rad can't be started by hand
- **Evidence:** `COMMON_COUNTERS = ['energy','experience','rad']` (`PlayerBadges.tsx:17`). Tickets have a glyph (`playerStatus.ts:37`) but can't be added from zero, and there is no custom field (`CountersSheet` has one for permanents).
- **Fix:** add 'ticket' and a custom text field (like `CountersSheet`'s "Other counter") to `PlayerBadgeSheet`.

### S-13 · minor · Player effects with no words
- **Evidence:** `playerStatus.ts:98-102` describes keywords, rule and extraLands only. `nextSpell` (the next spell has cascade), `damageFactor`, `damagePermanentsToo`, `entersTapped` and cost changes (`rule` kind → generic title from `ruleWords`, line 70) come out as "An effect" or "Cost change". Static cost changes are visible only in the pay sheet.
- **Fix:** add words for each field in `playerBadges` ("Next spell: cascade", "Takes double damage", "Lands enter tapped", "Next spell costs {2} less"). Use the Mana-font glyph for the keyword.

### S-14 · minor · Lands left this turn and max hand size not shown
- **Evidence:** `landsLeft` (`rules/engine/timing.ts:64-74`) and `maxHandSize` (`rules/engine/turn.ts:37-48`) are used only to refuse or to discard. No component calls them.
- **Fix:** add a small land glyph with "1/2" next to your life chip or turn label while it's your turn and more than one land is allowed. Add "Max hand 5 / no max" to your badges when it isn't 7.

### S-15 · minor · Per-turn trackers not visible
- **Evidence:** `overlay.memory` (`rules/stack/triggers.ts:95-106`) holds casts, life changes, deaths and attacks. No UI reads it, so players can't check a storm count or "if you gained life this turn".
- **Fix:** add a "This turn" line in `PlayerBadgeSheet`, computed from `memory.events`: spells cast (storm), life gained/lost, creatures died, attacked.

### S-16 · minor · A permanently stolen permanent doesn't say whose it is
- **Evidence:** the control chip is skipped for `until: 'permanent'` (`playerStatus.ts:186`). No component compares `owner` with `controller` on the battlefield (grep).
- **Fix:** in `permanentStatus`, when `card.owner !== card.controller` on the battlefield, add "Owned by <name>".

### S-17 · minor · Effects from another permanent's static don't show on the affected object
- **Evidence:** static goad sets chars `goaded` (`characteristics.ts:607-614`), but the chip reads only `goadedBy` (`playerStatus.ts:173`). Static "can't attack/block" and static "can't" on players are not read: only `effects` of kind `rule` and `playerEffects` are (`playerStatus.ts:96-104,189-191`).
- **Fix:** have `permanentStatus` and `playerBadges` also walk `activeStatics(view, behaviourOf)` for `goad` / `cant` covering the object or player. They need `behaviourOf`, passed in as `ptEngine` already is to `typeChips`. Lines say "from <source>".

### S-18 · minor · Linked exiles are text only; CardPeek shows no status
- **Evidence:** "Holds N" lists names in the source line (`playerStatus.ts:171-172`), with no way to open those cards. `CardPeek` (`RulesPanel.tsx:365-377`, used by the combat panel, the stack and the play feed) shows no P/T breakdown, keywords or status.
- **Fix:** in FocusPanel, make the "Holds N" line a button that opens those cards (same as S-01). In `CardPeek`, render the same `ptLines` / `iconLines` / `permanentStatus` lines FocusPanel uses (pass them in as GoldfishTable already does for FocusPanel).

---

# Report: audit-actions

### Council audit: actions and the stack (2026-12-22)

Scope: every RulesAction and by-hand table event a phone can send; abilities and casts from every zone; the stack; questions; by-hand escape hatches. Read-only. Proof scripts in `rules/scripts/scratch/aud-actions-{1..5}.ts` (gitignored).

Owner complaint reproduced in code: Hideaway's card **is** viewable, but only via tap → More → "Look at the card under it" (CardMenu). The tap target (FocusPanel) never shows it, and the board label says "open this card to look at it". See A-01.

### Summary table

| # | Item | Engine side | UI side | Verdict |
|---|---|---|---|---|
| A | `start` | live.ts:3772 | useRulesEngine.ts:308 (auto on start) | OK |
| A | `stop` | live.ts:3711, server.ts:16 (host) | none | NO UI (A-19) |
| A | `manual` | live.ts:3803 | useRulesEngine.ts:321-349 (every by-hand dispatch) | OK |
| A | `cast` | live.ts:3821 | useRulesEngine.ts:531-615, cardActions 689-763 | OK (pay sheet gap A-03) |
| A | `activate` (+X, colour) | live.ts:3822 | useRulesEngine.ts:773-818, TapPicker RulesPanel.tsx:429-443 | OK |
| A | `activate_many` | live.ts:3871 | useRulesEngine.ts:828-850 (Activate ×N) | OK |
| A | `pass` | live.ts:3823 | RulesPanel.tsx:157 | OK |
| A | `hold` / `pass_level` | live.ts:3825-3826 | RulesPanel.tsx:215-218 | OK |
| A | `answer` / `cancel` | live.ts:3837-3870 | RulesPanel.tsx:946-947 | OK |
| A | `advance` | live.ts:3867 | RulesPanel.tsx:161,181; useRulesEngine.ts:329 | OK (attackers/blockers fields unused by UI: combat goes through questions) |
| A | `fix` fix_move / fix_remove | stack.ts:332-345 | RulesPanel.tsx:403-407 | OK |
| A | `fix` fix_targets / fix_controller / fix_effects / fix_priority | stack.ts:154-160, 347-372 | none | NO UI (A-09) |
| A | `play_land` (+MDFC face) | live.ts:3869 | useRulesEngine.ts:692,698,711 | OK |
| A | `modify` | live.ts:2041-2053 | RulesPanel.tsx:694-713 | OK for pump/keywords; counters mode SERVER REFUSES on others' creatures (A-06) |
| A | `turn_face_up` | live.ts:3872 | useRulesEngine.ts:630-642, 766-770 | OK (only behind More, A-16) |
| A | `unlock` | live.ts:3873 | useRulesEngine.ts:645-659, 788-796 | OK (only behind More, A-16) |
| A | `put_ability` | live.ts:2587-2604 (any zone) | useRulesEngine.ts:839 (battlefield only), RulesPanel.tsx:788-808 | PARTIAL (A-08) |
| A | `exile_top` | live.ts:3876 | MayPlayBar.tsx:51-55; PlayersRow.tsx:169; GoldfishTable.tsx:688 | OK |
| A | `let_play` | live.ts:3877 | MayPlayBar.tsx:75-79; TableSheets.tsx:200, 348, 359 | OK |
| A | `resolve_all` | live.ts:3827-3829 (solo only) | RulesPanel.tsx:166-168 (hidden at a table) | OK (solo/table consistent) |
| A | `resume` | live.ts (stuck) | GoldfishTable.tsx:526 | OK |
| A | Server allow-list | server.ts:15-16 lists all 22 kinds | — | OK (no kind refused that the UI sends) |
| A | By-hand events: move/tap/counter/flip/transform/attach/copy/phase own cards | validate.ts:35-54,84-89 | TableSheets.tsx:132-218, ZoneBrowser 280-370 | OK for own cards |
| A | By-hand events on others' permanents (move/tap/counter) | validate.ts:21-31 refuses | none | NO UI + SERVER REFUSES (A-05) |
| A | `control` by hand | validate.ts:107-108 refuses always | none | NO UI + SERVER REFUSES (A-05) |
| A | Others' life / poison | validate.ts:12 allows | GoldfishTable.tsx:697-701 own only | NO UI (A-07) |
| A | `reveal`, `goad`, `designation`, `choose`, `monstrous`, `become_copy`, `venture` by hand | validate.ts:82-106 allow | none | NO UI (A-17) |
| A | `counter` on a card in exile (time, void) | core.ts:463-465 allows; validate.ts:44-46 refuses | Counters… only on battlefield (TableSheets.tsx:135) | NO UI + SERVER REFUSES (A-04) |
| B | Cycling / ninjutsu / foretell (exile it) from hand | records `act[cycling|hand]`, `act[ninjutsu|hand]`, `act[foretell|hand]` | useRulesEngine.ts:773-780 (card menu, greyed via timingProblem) | OK |
| B | Cast foretold card from exile | altCosts.ts:111 | useRulesEngine.ts:750-754 via ZoneBrowser (TableSheets.tsx:298-304) | OK (plain "Cast" with "needs permission" also offered, minor) |
| B | Unearth / embalm / eternalize / scavenge / encore (graveyard activated) | `act[unearth|graveyard]` (Cityscape Leveler) | useRulesEngine.ts:773-780 via ZoneBrowser | OK |
| B | Flashback / escape / retrace / disturb (cast from graveyard) | altCosts.ts:91-102,137 | useRulesEngine.ts:750-754 | OK |
| B | Jump-start, surge, emerge, spectacle | none (only autopass.ts:28 names jump-start) | none | NO UI, silent (A-12) |
| B | Blitz | unknown.ts:53 by-hand note only | none | NO UI (A-13) |
| B | Evoke / dash / overload / bestow / prototype / warp / impending / cleave / sneak / "without paying" | altCosts.ts:87-190 | useRulesEngine.ts:750-754 ("Cast · <alt>", greyed with why) | OK |
| B | Kicker / multikicker (and other cast-time extras) | live.ts:1619, 1642-1651 asks; costs.ts:87-93 supports extras | castOrActivate never passes extras (useRulesEngine.ts:583) | PARTIAL: not on pay sheet, underpaid (A-03) |
| B | X on spells and on abilities | live.ts:1642 | PaySheet X stepper, useRulesEngine.ts:516-529, 578-579 | OK (X on an alternative cost not on sheet: `!a.alt`, line 578, minor) |
| B | Cast commander from command zone with tax | costs.ts:82-85 | FocusPanel.tsx:136-141 (tax hint), cardActions | OK (MDFC / Room commander gets no main button, A-16) |
| B | Companion | none | none | NO UI (no deck card; A-13) |
| B | Turn face up (morph, disguise, manifest) | live.ts:3872 | useRulesEngine.ts:766-770 | OK (under More only) |
| B | Play a land from elsewhere (graveyard, top of library, exile grant, adventure) | restrictions playFrom | useRulesEngine.ts:689-698 | OK |
| B | Unlock a Room door | live.ts:3873 | useRulesEngine.ts:788-796 (greyed with 709.5e reason) | OK |
| B | Class level up | record activated abilities | "Activate" rows useRulesEngine.ts:806-811 | OK |
| B | Station, crew, saddle, equip, reconfigure | records `act[station|crew|saddle|reconfigure]` | useRulesEngine.ts:806-818 (incl. granted keyword abilities) | OK |
| B | Outlast | no activated ability made from the keyword (Abzan Falconer: `kw:outlast` only) | none | NO UI, silent (A-12) |
| B | Suspend (exile with time counters; remove one each upkeep) | live.ts:1920-1922, 3100-3105 by-hand notes | no counters off the battlefield; server refuses | NO UI + SERVER REFUSES (A-04) |
| B | Plot | keywordActions.ts:495-502 (effect only) | none | NO UI (no deck card; A-13) |
| B | Mana abilities with choices (dual, any colour, Nykthos, counted) | manaBoost.ts | ManaSheet + floatSources useRulesEngine.ts:432-477; PayGroup options RulesPanel.tsx:450+ | OK |
| C | Everyone sees the top of the stack | — | StackTop RulesPanel.tsx:1324-1393 (every phone) | OK |
| C | Full stack list, controller, kind, targets | stack.ts:31-68 | StackSheet RulesPanel.tsx:380-425 | OK |
| C | Chosen modes, X, kicked, alt cost, cast from | resolve.ts:238-240 (modes folded into effects, not kept); `cast` on item | not shown anywhere | NO UI (A-02) |
| C | Source card of a trigger | item.source | stackPeek RulesPanel.tsx:358-362 | OK; granted abilities lose their words and the granting card (A-18) |
| C | A spell targeted by a counterspell | Target `{stackId}` | targetWords RulesPanel.tsx:349 says "a spell" | PARTIAL (A-10) |
| C | Respond while inspecting | — | StackTop is not modal; StackSheet modal has no actions (close, then act) | OK |
| C | Order simultaneous triggers | live.ts:795 `order_items` | RulesPanel.tsx:1092 | OK |
| C | Reorder by hand | fix_move | RulesPanel.tsx:403-404 | OK |
| C | Put a trigger on the stack by hand | live.ts:2587 | battlefield only (useRulesEngine.ts:839) | PARTIAL (A-08) |
| C | Remove an item by hand | fix_remove | RulesPanel.tsx:407 | OK |
| C | Countered / fizzled says why | stack.ts:129 (`by`, `reason`), live.ts:2726 (fizzle note) | RulesPanel.tsx:420 shows outcome only; StackTop 1.3 s flash (1339-1341) | PARTIAL (A-10) |
| D | Question kinds: may, pay, choose_objects, order_library, choose_option, search, number, dig, roll, choose_modes, order_items, divide | resolve.ts:297-334 | QuestionBody RulesPanel.tsx:1072-1160 (all 12) | OK |
| D | Look at the table and come back | — | "Table ⌄" minimise RulesPanel.tsx:321-324; Answer / CallBar reopen 1296-1302; "Show them on the table" 968-970; tap-to-pick 911-920 | OK |
| D | By-hand fallback for a question | — | "Let the engine choose" / "Skip it: continue by hand" RulesPanel.tsx:972-978 | OK |
| D | Fallback when the Modal never shows | — | PlainAnswers RulesPanel.tsx:985-1049 covers 3 kinds | PARTIAL (A-15) |
| D | Question while a CardMenu / ZoneBrowser / StackSheet closes | promptBlocked useRulesEngine.ts:266-279 counts engine sheets only | — | PARTIAL, risk (A-14) |
| D | Question for the Computer | rules/ai/driver.ts aiStep + defaultAnswer; useAiOpponent watchdog | — | OK |
| D | Question / stop for a disconnected player | server.ts:42 (only that seat may answer) | table.ts:483-499 marks away, push only | NO UI (A-11) |
| E | Own zone-to-zone moves | — | CardMenu chips TableSheets.tsx:211-216; ZoneBrowser 362-369; drag | OK |
| E | Own counters, tap, flip, transform, copy, attach, phase | — | TableSheets.tsx:132-160; CountersSheet; ModifySheet | OK |
| E | Own life, poison, player counters, commander damage | — | GoldfishTable.tsx:697-709; PlayerBadges.tsx:53-85; CommanderDamage.tsx:58 | OK |
| E | Tokens | — | TokenSheet ("Create a token…" GoldfishTable.tsx:732) | OK |
| E | Library: draw, look at top N, search (tutor), shuffle, mill, exile top, top revealed | — | GoldfishTable.tsx:677-692 | OK (own library only) |
| E | Others' cards: move, tap, counters, control | validate.ts refuses | none | NO UI + SERVER REFUSES (A-05) |
| E | Others' life / poison | allowed | none | NO UI (A-07) |
| E | Reveal, look at a hand, monarch / initiative, goad, name a card | partly allowed | none | NO UI (A-17) |
| E | Hideaway: look at the hidden card | overlay.hidden, view.ts:83 (owner sees) | CardMenu TableSheets.tsx:144-154 only | PARTIAL (A-01) |

### Findings

### A-01 Hideaway card hidden behind "More" (major, the owner's complaint)
- **What the player experiences:** Mosswort Bridge hides a card. On the board a small card back sits under the Bridge, and its label says "A card hidden under it: open this card to look at it" (GoldfishTable.tsx:1016-1026; `pointerEvents="none"`, so the back can't be tapped). Tapping the Bridge opens the FocusPanel, which shows the Bridge, its P/T and icon lines and nothing about the hidden card (FocusPanel.tsx:112-151, 186-201). The look action is only in the full CardMenu (TableSheets.tsx:144-154), which you reach with the small "More" button. In your own exile browser the card is face up but carries no "hidden by Mosswort Bridge" line: `permanentStatus` reads `overlay.exiledWith`, not `overlay.hidden` (playerStatus.ts:168-172; no `hidden` reference in that file).
- **Evidence:** the test `__tests__/unit/hooks/hideaway.test.tsx:62` checks only the label.
- **Fix:** in `FocusPanel`, when `overlay.hidden[iid]` exists and the viewer controls the permanent, draw the hidden card as a second, smaller card beside the big one, face up for its controller and a back for everyone else. A tap on it shows it large through `rules.showPeek`. Also make the tucked card on the board tappable for its controller (it opens the same peek). In `permanentStatus`, add "Hidden by <name>" for `hidden` entries (both directions, as `exiledWith` has) so the exile browser and the stack both say where it came from. Do the same for the cards in "Holds N exiled": show them as small cards that open with a tap, not as text.

### A-02 Stack items don't show modes, X, kicker or how a spell was cast (major)
- **What the player experiences:** an opponent casts a Command, or a spell for X=7, or a kicked spell. Every phone shows only the card's name, its controller and its targets ("Tear Asunder (Ana) → Sol Ring"). The CardPeek shows the whole Oracle text. Which modes were chosen, the X value, "kicked", "flashback" and "from the graveyard" are not shown anywhere, so you can't decide how to respond.
- **Evidence:** the chosen modes are folded into `effects` and not kept (resolve.ts:238-240). The item text is just the name (resolve.ts:257, live.ts:1800). `item.cast` (x, kicked, alt, from, free) is stored (stack.ts:58) but StackSheet (RulesPanel.tsx:393-399), StackTop (1351-1382) and CallBar (1307) never read it.
- **Fix:** keep `modes?: number[]` on `StackItem` (set in `stackItemFrom`). Add one helper, `castWords(item, def)` → `["X=7", "kicked", "Flashback", "from graveyard", "modes: • Draw a card • Tap target creature"]`, built with `modeWords` (live.ts:292). Show it as small chips under the caption in StackTop and StackSheet: Mana-font icons for X, kicker and flashback where the font has them, and the bullet lines for modes. Add it to the CardPeek caption.

### A-03 Kicker and other cast-time extra costs are not on the pay sheet (major)
- **What the player experiences:** you tap Cast on Tear Asunder. The pay sheet asks for {1}{G}, and you pay with two lands. The engine then asks "kick Tear Asunder?". You say yes, the spell goes on the stack kicked, the other two Swamps stay untapped, and a note says "the floating mana … doesn't cover {2}{G}{B}; pay it by hand".
- **Evidence:** `rules/scripts/scratch/aud-actions-4.ts` (output: kicked=1, Swamps untapped, that note). `spellCost` takes `extras` (costs.ts:87-93), but `castOrActivate` never passes any (useRulesEngine.ts:583). The kicker question comes after the pay sheet (live.ts:1619, 1650-1651). The same path covers multikicker, replicate (live.ts:1703), offspring (1680) and escalate/spree (costs.ts:87).
- **Fix:** when the engine asks a `pay` (kicker / offspring) or `number` (multikicker / replicate) question during a cast replay and the answer adds mana, open the pay sheet again for just that extra (`spellCost(..., extras)` minus what was already paid), or ask the optional costs before the pay sheet. The smaller change: a "Kick it · {1}{B}" toggle on the PaySheet header when the card has kicker, which sends `info.kicked` and pays the total in one sheet. The engine then takes the answer from `info` and doesn't ask again.

### A-04 Suspend can't be done, even by hand (blocker for Greater Gargadon)
- **What the player experiences:** casting Greater Gargadon gives the note "pay its suspend cost and exile it from your hand with its time counters by hand; at each of your upkeeps remove one" (live.ts:1920-1922, 3100-3105). The card can be moved to exile, but no tool puts counters on a card in exile: "Counters…" exists only for battlefield cards (TableSheets.tsx:135; FocusPanel.tsx:133). At a table the server refuses it anyway.
- **Evidence:** `aud-actions-5.ts`: validate on a time counter on my exiled card returns "That card is not on the battlefield" (validate.ts:44-46), while core.ts:463-465 accepts counters in exile. altCosts has no suspend entry (`aud-actions-1.ts`: Gargadon `[]`).
- **Fix:** (1) validate.ts `counter`: allow a card in exile owned by the seat (match core.ts). (2) CardMenu and ZoneBrowser: show "Counters…" for exile cards (CountersSheet already takes any iid). (3) Best: a "Suspend · 10 — {R}" row in cardActions for a hand card with the keyword. It is a special action: pay the cost through the pay sheet, then exile the card face up with N time counters. The upkeep note's "remove one" becomes a one-tap "Remove a time counter" in the exile browser.

### A-05 No by-hand fix for other players' permanents (blocker against the Computer, major at a table)
- **What the player experiences:** the engine misses "exile target creature an opponent controls", "tap target creature", "put a -1/-1 counter on it" or "gain control until end of turn" (a by-hand note or an unparsed card). Tapping the opponent's creature opens the FocusPanel with no actions and no More (FocusPanel.tsx:113, 218: `mine` only). At a table the opponent has to do it themselves. Against the Computer nobody can, because the Computer never moves cards by hand. Control can never be changed by hand by anyone.
- **Evidence:** `aud-actions-5.ts`: counter, move and tap on an opponent's creature → "That card is not yours" (validate.ts:21-31). Control → "Control changes come from the rules engine" (validate.ts:107-108). Mindslaver is documented as by hand (ENGINE_HANDOFF "Not supported"), but there is no tool for it.
- **Fix:** add a "Do it to their card…" row in the FocusPanel for another player's permanent when the engine is on, with Destroy / Exile / Bounce / Tap / Counters / Gain control. Each sends a `manual` rules action that the server applies in the owner's name, with a log line "Gabo did it by hand to Ana's Grizzly Bears". In validate.ts, allow those events on a card you don't control only inside a rules `manual` action, so every one is logged and can be undone. Solo against the Computer needs only the UI.

### A-06 "Modify creatures → counters" with All / other players' creatures is refused at a table (major)
- **What the player experiences:** you choose Modify creatures…, then "All creatures" and +1/+1 or -1/-1 counters (for example Ozolith). At a table the whole batch fails with "That card is not yours". In solo it works. Pump and keywords work in both, because they go through the `modify` rules action.
- **Evidence:** RulesPanel.tsx:712 sends `counter` events with `seat: controller`. `normalize` rewrites the seat to the actor (game/engine.ts:265), then `validate` refuses (engine.ts:349-350; validate.ts:44-46).
- **Fix:** route the counters mode through the engine. Add `counters?: { kind; n }` to the `modify` RulesAction (live.ts:224), applied by `Live.modify` as counter events in each controller's name, so "whenever counters are put" triggers still fire. Or grey out "All" and "Pick" for counters at a table with the reason.

### A-07 No way to change another player's life or poison (major against the Computer)
- **What the player experiences:** the engine misses "each opponent loses 2 life" (a by-hand note). The life sheet changes only your own life (GoldfishTable.tsx:697-701), and the player sheet (PlayersRow.tsx:135-176) has commander damage but no life or poison. At a table the opponent can do it; against the Computer nobody can.
- **Evidence:** validate.ts:12 already allows `life` and `poison` for any seat.
- **Fix:** put the same −/+ life and poison steppers as the life sheet into `PlayerDetailSheet`, under the commander-damage steppers. They send `{ type: 'life', seat: who.seat, delta }`.

### A-08 "Put a trigger on the stack" only exists for battlefield cards (major)
- **What the player experiences:** the engine misses a trigger from a card in the graveyard (Bloodghast, Prized Amalgam), the command zone (eminence, The Ur-Dragon), exile, or a delayed trigger whose source has left. The player can't put it on the stack, because the row is offered only for battlefield cards. There is also no way to add a free-text item with no card.
- **Evidence:** useRulesEngine.ts:839 (`if (zone === 'battlefield')`). `Live.putAbility` (live.ts:2587-2604) accepts any zone (it refuses only face-down battlefield cards).
- **Fix:** drop the zone condition in cardActions (keep it hidden for cards in hand and library). Add a "Put something on the stack…" row in the StackSheet footer that opens AbilityPicker on a chosen card (your commander, graveyard, exile) or with free text only. For a card-less item, `put_ability` takes an optional `iid`, with `source.name` from the text.

### A-09 The stack fixes the engine supports but no UI sends (major for targets, minor for the rest)
- **What the player experiences:** a target is wrong, or a redirect / "change the target" effect is by hand. The only way out is Remove plus a free-text item. Giving a stolen spell to its new controller, editing what an item does, and passing priority by hand also can't be done.
- **Evidence:** stack.ts:154-160 (`fix_targets`, `fix_effects`, `fix_controller`, `fix_priority`). Only `fix_move` and `fix_remove` are sent (RulesPanel.tsx:403-407). The server allows them for your own seat (server.ts:44).
- **Fix:** add "Change targets" to each StackSheet item. It reuses `CardChoices` over the board and players, then sends `fix_targets` with reason "by hand". Add "Give it to…" (player chips) for `fix_controller`. `fix_effects` can wait.

### A-10 Why something left the stack is not said (minor)
- **What the player experiences:** StackTop flashes "Countered" or "Fizzled" for 1.3 s (RulesPanel.tsx:1339-1341). The history line in the StackSheet reads "Lightning Bolt → Ana — countered", with no word on who countered it or why it fizzled (RulesPanel.tsx:420). A counterspell's target shows as "→ a spell" (RulesPanel.tsx:349).
- **Evidence:** `history[].by` and `reason` exist (stack.ts:129, 329, 335). A fizzle writes a note (live.ts:2726), but notes appear under "Do by hand".
- **Fix:** in the history row, add "by <name>" and the `reason`. Store the fizzle reason in `history.reason` ("no legal targets, 608.2b"). In `targetWords`, look up the `stackId` and name it ("→ Ana's Counterspell").

### A-11 A disconnected player blocks the table (major)
- **What the player experiences:** the engine asks Ana a question, or it is her stop, and her phone is closed. Everyone waits, and nobody else can answer, skip or pass for her. The only ways out are "End the game…" or waiting.
- **Evidence:** server.ts:42 (only that seat may act). table.ts:483-499 marks the seat as away and sends a push only. Other phones show "Waiting for Ana to answer" (RulesPanel.tsx:96).
- **Fix:** after N minutes away (the server knows `pushAway[seat]`), the host's call bar shows "Ana is away: let the engine choose for her / skip it". This is a host-only rules action (`answer_for` / `pass_for`) that the server allows only while that seat is away. It is logged.

### A-12 Spectacle and outlast are silent: no option, no note (major)
- **What the player experiences:** Light Up the Stage (spectacle {R}) offers only Cast for {2}{R}, even after an opponent lost life. Abzan Falconer's outlast has no Activate row. Neither card gives a "do it by hand" note.
- **Evidence:** `aud-actions-1.ts` (spectacle → `[]` after the opponent lost life). `aud-actions-2.ts` (Falconer has `kw:outlast` and no activated ability). `aud-actions-3.ts` (`unknownNote` returns null for both). `NOT_RUN` (unknown.ts:52-58) lacks spectacle, outlast, surge, emerge and jump-start.
- **Fix:** add `spectacle` to altCosts.ts, offered when an opponent lost life this turn (the turn memory has it). Add `outlast` in keywordAbilities.ts as an activated ability: {cost}, {T}, put a +1/+1 counter on this, sorcery speed. Until then, add surge, emerge and jump-start to `NOT_RUN` so each one says so.

### A-13 Blitz, plot, companion and suspend casting have no menu entry (minor)
- Blitz (Jaxis) only gets the note (unknown.ts:53). Plot (keywordActions.ts:495-502) has no special action from the hand. Companion has no "put it into your hand for {3}". No deck card has plot or companion. **Fix:** "Cast · Blitz {1}{R}" in altCosts (haste, "draw when it dies", sacrifice at end); the others can wait.

### A-14 A question asked as a CardMenu / ZoneBrowser / StackSheet closes can be lost on iOS (minor, risk)
- **What the player experiences:** you tap Unearth in the graveyard browser. The browser Modal closes in the same tick as the action, and the engine's target question opens a Modal. This is the iPad race of 2026-12-12. The fallback takes two presses of Answer.
- **Evidence:** TableSheets.tsx:303 (`a.onPress(); onClose(false)`). `promptBlocked` counts only engine sheets (useRulesEngine.ts:266-279). The GoldfishTable `sheet` state is not counted.
- **Fix:** pass `sheet.kind !== 'none'` from GoldfishTable into `useRulesEngine` (or a `noteSheetClosed()` callback), so `SHEET_SETTLE_MS` also applies after those sheets.

### A-15 The table fallback answers only three question kinds (minor)
- PlainAnswers (RulesPanel.tsx:985-997) builds buttons for may, choose_option and choose_objects. For `pay` (kicker, ward, "pay or …") it shows only "Let the engine choose" and "Skip". **Fix:** add `pay` (Pay / Don't pay) and `number` (a stepper with OK) to `plainOptions`. Leave the rest to the sheet.

### A-16 The tap target hides most engine actions (minor)
- The FocusPanel main button is only Cast / Play land / a {T} ability / Mana (GoldfishTable.tsx:880-891). Turn face up, Unlock a door, Equip, Crew, Class level and Put a trigger are only under More. For graveyard and exile cards the FocusPanel offers "To hand" and "To battlefield", which skip the rules, and no engine action such as Flashback or Unearth (FocusPanel.tsx:143-147). An MDFC or Room card is labelled "Cast <name>", which `focusMain` and `HandCardButtons` don't match (=== 'Cast'; GoldfishTable.tsx:459, 882). So an MDFC commander in the command zone, or an MDFC in hand, has no Cast button, only More.
- **Fix:** in the FocusPanel, show `cardActions(iid)` as icon buttons, up to four, with the rest under More. Match the main action with `startsWith('Cast')` / `startsWith('Play')`. In graveyard and exile, put the engine actions before the by-hand moves.

### A-17 By-hand events the table allows but no UI sends (minor)
- Reveal a card from your hand, become the monarch or take the initiative, goad, name a card or colour (`choose`), monstrous, become a copy, venture, look at another player's hand, search another library (validate.ts:82-106 allows several). **Fix:** the CardMenu for a hand card gets "Reveal" (sends `reveal`). PlayerBadgeSheet gets "Become the monarch / take the initiative". The CardMenu for a battlefield card gets "Goad" (with player chips) and "Name / choose…" (a text field, sends `choose`).

### A-18 Granted abilities on the stack lose their words and their source (minor)
- `stackPeek` and `StackTop` look up the ability in the card's own record with `abilitiesOf` (RulesPanel.tsx:360, 1353-1355; useRulesEngine.ts:351-368, no grants). A trigger granted by an Equipment or an anthem shows only "<name> (trigger)". `promptContext` already knows `grant.source`. **Fix:** use `withAllGranted` in `abilitiesOf`, and add "from <granting card>" to the caption.

### A-19 The engine can't be switched off mid-game (minor, dead capability)
- `stop` exists (live.ts:3711, server.ts:16, host only) and no UI sends it. **Fix:** a host-only "Switch the rules engine off" row in More → game menu, with a confirmation.

---
