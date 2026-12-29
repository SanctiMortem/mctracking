# Auto-Pass: Stops, Response Windows and Shortcuts

> **Date:** 2026-12-03
> **Status:** §1–8 are the original design. What was built (2026-12-11, simpler than §2's stop table) is §9. Follows the "Not done yet → Auto-pass" bullet in `docs/STACK_DESIGN.md` §6. Needs the Phase 2 table server (`docs/VIRTUAL_TABLE_PLAN.md`). The engine pieces it sits on are built: the stack and priority (E2), turn structure (E1) and combat (E4).

## 1. The problem and the goals

The engine is rules-correct. A step ends only when every live player passes in turn order on an empty stack. An item resolves only when every player passes in a row (`shouldResolve` in `rules/stack/stack.ts`). A turn has ten steps with priority, and each spell, ability or trigger adds another full round. With four players that is about **50 "respond?" prompts per turn**. On phones, over the network, that is unplayable.

Paper players don't do this. They use shortcuts: "go to combat", "I pass until something happens". Arena has smart stops and a full-control toggle. MTGO has per-step stops. We need the same, for four players, on a server.

**Goals**

| Goal | What it means |
|---|---|
| Fast games | A turn where nothing contested happens costs under 15 s of waiting on top of the active player's own thinking |
| Never lose a real response window | If you could have responded, and something worth responding to happened, your phone asks. A miss is a bug |
| No leaks through timing | How long the table waits must not tell opponents whether you hold an instant |
| Rules-correct underneath | Every auto-pass is a real `pass` event in turn order, logged, and replayable |
| Cheap to fix | A wrong auto-pass is undone with the existing fixes (`fix_priority`), not argued about |

**Non-goals**

- A bot that plays for you. Auto-pass only passes. It never casts, targets or blocks.
- Perfect "could act" detection. Mana isn't tracked, so the estimate is deliberately generous.
- Tournament timing rules or clocks. This is a friends' table.

## 2. Per-player stop settings

A **stop** is a point where your phone asks you instead of passing for you. Each stop has one of three values: **Always**, **If I can act**, **Never**.

### 2.1 Default stops per step

| Step | My turn | Opponents' turns |
|---|---|---|
| untap, cleanup | no priority (rule 502.4, 514.3) | no priority |
| upkeep | If I have a trigger | Never |
| draw | Never | Never |
| main 1 | Always (you act here) | Never |
| beginning of combat | Never | If I can act |
| declare attackers | Never | If I'm attacked, or if I can act |
| declare blockers | If I can act | If I'm in this combat and can act |
| combat damage, end of combat | If an ability of mine on the table needs this combat and could be used now, while a creature is still attacking (2026-12-28, `rules/engine/needsCombat.ts`; at end of combat only if something has happened since my pass after the damage, or there is something new to use, `letGo` in `live.ts`) | The same, if I'm attacked |
| main 2 | Always | Never |
| end step | If I have a trigger | If I can act |

With no attackers, the engine skips from declare attackers to end of combat (508.8), so those stops cost nothing on quiet turns.

### 2.2 Event stops

These fire whenever priority comes back after something goes on the stack.

| Event stop | Default |
|---|---|
| Something targets me or my permanents / my spells | Always |
| An opponent casts a spell | If I can act |
| An opponent activates an ability or a trigger goes on the stack (not targeting me) | Never |
| Something enters the battlefield | Never |
| Something on the stack was fixed (`fix_*`) | If I can act |
| My own trigger is on the stack | Never (it resolves after the window) |
| After I cast something | Pass (no "hold") unless I long-press Cast |

**Full control** turns every stop to Always for you. It's a toggle on the priority bar, and it resets at the end of the turn unless you pin it.

**Yield to this source** (from Arena): on a trigger, "Always pass on Blood Artist this turn". Saves twenty prompts in a sacrifice loop.

### 2.3 "Could I act?" estimate

The server answers this for each seat, from that seat's own private view. It errs toward yes. A false yes costs one prompt; a false no costs a lost response.

A seat **can act** if any of these is true:
1. A card in hand is an instant, has flash, or is made castable at instant speed by something on the board (tag from the behaviour database).
2. A non-mana activated ability on a permanent they control has no sorcery-speed limit, and its tap cost (if any) can be paid.
3. A card in the graveyard or exile is castable now (flashback, escape at instant speed, foretold cards, adventure on exile).
4. The commander in the command zone has flash.
5. A free or alternative cost applies (Force of Will, Fierce Guardianship, cycling, ninjutsu during combat).

**Mana, roughly.** Pools aren't tracked. Count untapped lands plus untapped permanents with a mana ability. If that number is below the cheapest option's mana value and there's no free or alternative cost, the seat can't act. Cost reducers and X costs count as "unknown", which means yes.

**Small refinements:** a counterspell counts only when the stack is non-empty. A combat trick counts only during combat. Each refinement is a tag in the behaviour record, not code per card.

## 3. The response window

### 3.1 Parallel windows, serial passes

The rules make players pass one at a time, in turn order. Doing that over the network, one phone after another, multiplies latency by four. So the server opens **one window for everyone at once**:

1. A stop point is reached. The server opens a window with a deadline.
2. Each seat is either **prompted** (its stops say ask) or **pre-passed** silently.
3. Prompted players tap Pass or Respond. A Pass is stored as a pre-pass.
4. When the window closes, the server turns pre-passes into real `pass` events, **in turn order**, starting from the seat with priority.
5. If a seat responds, passes after it are dropped. The engine already clears `passed` on any action (117.3c), so the next window starts fresh.

This needs no engine change. Pre-passes live in the server, and `applyStack` only ever sees ordinary `pass` events from the seat that holds priority. It's also what paper players do: "I'm fine if nobody else does anything."

One subtle case: Ben and Dee both want to respond. Ben is earlier in turn order, so his spell goes on the stack. Dee's response is not lost: the new window prompts her again, now with Ben's spell visible too.

### 3.2 Timing

| Setting | Default | Notes |
|---|---|---|
| Window length when someone is prompted | 4 s | Countdown shown on the prompted phones |
| Floor (minimum window) | 1.2 s + 0–0.5 s random jitter | Applies even when nobody is prompted, see §5 |
| Early close | When every prompted seat has passed, but not before the floor | |
| "Wait" | Pauses the countdown for everyone | |
| Beat after a resolution | 0.5 s | So people see what resolved |

**Wait.** Any prompted player can tap **Wait**. The countdown stops and everyone sees "Ben asked to wait". This is public on purpose: it's the same as saying "hold on" in paper. There's no hard limit at a friends' table. After 60 s the others see a gentle "Nudge" button. Anyone may tap Wait in any open window, even with nothing to cast, so bluffing stays possible.

**Holding priority.** After you cast, you keep priority (117.3c), but by default the table passes for you at once. Long-press Cast for **Cast and hold**: you stay prompted, so you can respond to your own spell.

**Fixes.** A fix (`fix_remove`, `fix_targets` and so on) already counts as an action: it clears every pass and gives the fixer priority. For auto-pass, a fix also opens a fresh window with the "fixed" event stop, so nobody sees a changed item resolve without a chance to look.

**"Too fast?"** After an auto-pass leads to a resolution, every player who was pre-passed sees a "Too fast?" chip until the next action, for up to 8 s. Tapping it undoes the resolution and sends `fix_priority` to that seat, with the reason "auto-passed". If the resolution revealed hidden information (a draw, a reveal, a search), the undo follows the table's undo rules (`docs/VIRTUAL_TABLE_PLAN.md` §3.9). The drawn card goes back on top, and everyone sees it was undone. Every use is logged, because it's our best signal for wrong defaults.

### 3.3 Disconnects

- A disconnected seat keeps its settings. Its pre-passes still happen.
- While any seat is offline, **every** window gets a 20 s reconnect grace with a "Ben reconnecting…" banner, whether or not Ben would have been prompted. Extending only the windows where Ben would have been asked would leak his hand.
- After the grace, the server passes for him and logs "passed (offline)".
- If the active player is offline in their own main phase, the turn waits. After 2 minutes any other player may tap "Pass the turn for Ana". That is logged too.
- Any player can "Pause table". Pausing stops every timer until someone resumes.

## 4. Shortcuts as intents (CR 732)

CR 732.2 lets a player propose a sequence of actions ("I pass priority until X"). Each other player may accept it, or shorten it by naming the point where they want to act. The Magic Tournament Rules (MTR 4.2) adds a matching default: if the active player says "go to combat", the others' responses happen at beginning of combat. We model shortcuts as **intents**: a declared path the server walks with one combined window.

| Intent | Who | What it covers |
|---|---|---|
| Go to combat | Active player, main 1, empty stack | Pass in main 1 and beginning of combat |
| Attack with these | Active player | "Go to combat", then declares the chosen attackers |
| No blocks | Defending player | Declares no blockers and passes in declare blockers |
| End my turn | Active player | Passes through main 2 and the end step |
| Pass until something happens | Any player | Pass every stop until an event stop fires (that's the stop settings, made explicit) |
| Pass until my turn | Non-active player | Like Arena's F6. Event stops that target you still fire |

**How a shortcut runs**

1. The active player taps **Attack** and picks attackers. The server builds the path: main 1 → beginning of combat → declare attackers.
2. One window opens. Prompted players see the path as a row of step chips.
3. A player who wants to act taps a chip, for example "Stop at beginning of combat". The shortcut is cut at that point (732.2), and priority runs normally there, in turn order.
4. If nobody stops it, the server makes the passes for every step on the path and does the declaration.

**A shortcut never skips new information.** It must stop where something new becomes known or a choice is needed: attackers are declared, a trigger goes on the stack, a card is drawn, a player must choose. "End my turn" still opens the end step window, because that's where end-of-turn tricks live.

## 5. Server side

The **Table Durable Object** runs all of this. Phones never pass for themselves on a timer. They send intents (`prepass`, `wait`, `respond`, `shortcut`) and the server decides.

- **Authoritative.** The server holds every seat's settings and hand, computes "could act", opens and closes windows with Durable Object alarms, and emits real `pass` events. A cheating client can't skip someone's window.
- **Clocks.** Windows carry a server `deadline`. Phones show the countdown from it, corrected for measured clock skew. An input that arrives up to 300 ms after the deadline still counts, which covers a slow 4G phone.
- **Settings sync.** Settings live in the player's profile and are copied into the table when the game starts. Changes during the game are table events, so a replay knows why a pass happened.

### 5.1 Timing leaks

If the table passes instantly whenever Dee has nothing, and waits 4 s when she has Swords to Plowshares, everyone learns her hand. Mitigations, in layers:

| Leak | Mitigation |
|---|---|
| Window opens or not, depending on hands | **Fair mode** (default): whether a window opens depends only on public facts: the event, the step, players' settings, and a public "could act" (cards in hand, untapped sources, known abilities on board). Private "could act" only decides who gets prompted inside a window that opens anyway |
| Window length shows someone was prompted | Floor of 1.2 s plus random jitter on every window. A prompted player who passes quickly can't be told apart from a pre-passed one |
| Who is being waited for | Other phones show "Waiting…" with one shared bar, never names. Only Wait is named, because it's a voluntary "hold on" |
| Reconnect grace only on prompted windows | Grace applies to every window while anyone is offline (§3.3) |
| Players who always pass fast | Each player may set **Always ask when I hold cards**: they are prompted in every window they're part of, so their phone behaviour doesn't depend on what the cards are |

**Fast mode** (per table, opt-in) skips windows where no one can privately act. It's quicker, and it leaks. Some friend groups won't care. It's labelled "Faster, but opponents may guess when you hold instants."

## 6. One turn with good defaults

Four players: **Ana** (active), **Ben**, **Cy**, **Dee**. Ben holds Counterspell with two Islands untapped. Dee holds Swords to Plowshares with a Plains untapped. Cy holds only sorcery-speed cards. Fair mode, combat built (E4).

| # | What happens | Window | Prompted | Wait |
|---|---|---|---|---|
| 1 | Untap | none (no priority) | – | 0 s |
| 2 | Upkeep: no triggers, nobody stops here | none | – | 0 s |
| 3 | Draw | none | – | 0 s |
| 4 | Main 1: Ana plays a land and casts a creature | Ana's own time | Ana | (her thinking) |
| 5 | Creature spell on the stack | 4 s, closes early | Ben, Dee | 2.0 s |
| 6 | Its "draw a card" trigger (no targets) | floor only | nobody | 1.5 s |
| 7 | Ana taps **Attack** with two creatures at Cy | one shortcut window | Dee (beginning of combat, can act) | 1.8 s |
| 8 | Attackers declared | 4 s | Cy (attacked), Dee | 2.5 s |
| 9 | Dee casts Swords on an attacker | 4 s | Ana (targeted), Ben (can counter) | 3.0 s |
| 10 | Swords resolves; priority again in declare attackers | floor | Dee (stop still matches, now no instants: not prompted) | 1.4 s |
| 11 | Cy is asked to block (a choice, not priority) | – | Cy | 5 s |
| 12 | Declare blockers | floor | nobody can act | 1.5 s |
| 13 | Combat damage, end of combat | none, one beat | – | 0.5 s |
| 14 | Main 2: Ana taps **End turn** | Ana's own time | Ana | (her thinking) |
| 15 | End step | 4 s, closes early | Ben | 1.6 s |
| 16 | Cleanup | none | – | 0 s |

**Prompts per phone:** Ana 3 (main 1, targeted by Swords, main 2). Ben 3. Cy 2 (attacked, blocks). Dee 3 (the creature spell, beginning of combat, attackers). That's **11 prompts in total, against about 50** with full priority.

**Waiting time** outside Ana's own thinking and Cy's block choice: about **16 s**. That's just over the target, and most of it was a real fight (Swords, a possible counter).

## 7. UI sketch

**Priority bar.** A strip above the hand, one line tall. It's always there and shows one of four states:
- *Your move:* "Main 1 · Your turn" with **Pass** and, on your turn, **Attack** and **End turn**.
- *Prompted:* "Ana casts Llanowar Visionary" with **Respond**, **Pass** and **Wait**. A thin bar drains over 4 s.
- *Waiting:* "Waiting for the table" with a shared bar. Nobody's name is shown.
- *Wait called:* "Ben asked to wait". After 60 s it adds **Nudge**.

**Respond.** Opens the hand and the board with castable or activatable things lit up, using the same "could act" estimate. Anything can still be played by hand, since the estimate is only a guide.

**Countdown.** A plain draining bar. No numbers under 2 s, no sounds by default, and one light haptic when a prompt opens.

**Shortcut path.** During a shortcut window, prompted players see chips: "Combat · Attack Cy · Main 2". Tapping a chip stops the shortcut there.

**Stop settings sheet.** Opens from a gear icon on the priority bar.
- At the top: presets **Relaxed** / **Default** / **Full control**.
- Below: a 10-row step grid with two columns, *My turn* and *Their turns*. Each cell cycles Always / If I can act / Never.
- Then the event stops as switches, and "Always ask when I hold cards".
- A short line at the bottom shows what Fair mode means.

**After-the-fact.** The "Too fast?" chip shows for up to 8 s. The game log marks passes made by the table in grey ("passed (auto)") and passes made by people in normal text.

## 8. Open questions, testing and rollout

### 8.1 Open questions

1. **Fair or Fast by default?** Friends may prefer speed. Play-testing decides.
2. **Are stop settings public?** They leak a little ("Dee stops at combat"). MTGO keeps them private. Proposal: private, but the window rules in §5.1 already ignore them as a source of private facts.
3. **Window length.** Is 4 s right on phones? Should it shrink as people get used to the table?
4. **Trigger floods.** Twenty Blood Artist triggers with nobody prompted means twenty floors, which is 30 s. Proposal: consecutive items from one source share a single floor.
5. **Split second.** Skip windows except for special actions and mana abilities. Does anyone need prompting at all?
6. **Voice chat.** Groups on voice will say "wait!" out loud. The Wait button must be reachable in one tap from every screen state.
7. **"Could act" for tapped-cost abilities** when mana isn't tracked. Does a tapped land count as spent? For now, yes.

### 8.2 Play-testing plan

Run with the pod, four phones, at least ten games per phase. Log everything from the server.

| Measure | How | Target |
|---|---|---|
| Prompts per turn, per phone | Server log | Opponents ≤ 3 average, active ≤ 4 |
| Waiting seconds per turn (excluding the active player's own thinking) | Window open-to-close times | ≤ 15 s median |
| Missed responses | "Too fast?" taps, `fix_priority` with reason "auto-passed", post-game question "Did the table pass for you when you wanted to act?" | < 1 per game |
| Unwanted prompts | Prompts closed by Pass within 0.5 s | Falling over time |
| Waits and nudges | Log | Waits are fine; nudges mean windows are too long or players are confused |
| Timing leak | Offline script guesses "holds an instant" from window lengths only | Accuracy no better than the base rate |
| Complaints | Free text after each game | Read all of them |

### 8.3 Phased rollout

| Phase | What ships | Depends on |
|---|---|---|
| **P0: Defaults only** | Fair mode; the default stops in §2; parallel windows with pre-passes; floor and jitter; Wait; "Too fast?"; disconnect grace. No settings UI | Phase 2 table server, E2 stack |
| **P1: Settings** | Stop settings sheet, presets, Full control, Cast and hold, Yield to this source, "Always ask when I hold cards", the Fast mode table option | P0 data on which defaults were wrong |
| **P2: Shortcuts** | Go to combat, Attack with these, No blocks, End my turn, Pass until my turn; path chips for interrupting | E4 combat (built) |

Ship each phase behind Labs and measure before the next one. If P0 alone gets close to the targets, P1 can stay small.

## 9. What was built (2026-12-11)

Gabo asked for something simpler than §2's per-step stop table. It is built in the engine, so the
table server runs it and it works while a phone sleeps. Table games started from now on get it
(`start` with `flow: 'auto'`, sent by the host's phone; `snap.flow`). Solo tables and games
started before keep the older behaviour (only empty steps pass by themselves).

**Default.** The engine passes for every player on every cast, ability and trigger, so the game
keeps moving. It stops for a player:
- on their own turn's main phases with an empty stack (as before);
- right after they cast or activate something (117.3c: they keep priority, `snap.justActed`), so
  they can add more, as with Scion of the Ur-Dragon activated twice; the same after a special action
  (116.3: playing a land, turning a permanent face up, unlocking a door, foretell, suspend, plot), also
  with an empty stack. A special action also breaks a run of passes (117.4): whoever passed before it
  gets priority again (judges' council 2026-12-24, turn-01 / turn-05);
- when they are attacked: in the declare attackers step, before blocks, if they hold any card or
  have something on the table they could use; then the blockers question;
- whenever something asks them (targets, a search, a choice, a "may", a payment, an order). These
  are questions, not priority, so they are never passed.
A trigger that needs no input goes on the stack and resolves without stopping anyone.

**End turn** (`snap.endingTurn`) is a shortcut proposal (733.2a). When another player casts, activates,
takes a special action or makes a fix during it, or something another player controls resolves, it is
shortened there (733.2b-c): `endingTurn` is cleared and the active player is played normally from that
point (in a main phase they get their stop again). The active player's own triggers that ask nothing
don't shorten it (judges' council 2026-12-24, turn-08).

**One control.** There is no separate Hold button. The big Pass button is the one tap; a small
chevron segment beside it shows the current setting (*Auto*, *Target*, *Hold 1*, *Hold all*). A tap
on the segment pops the settings up above it, the same way the zones button pops the piles, with
the current one marked (**the list as it is now, and what goes on top of what: §9.3**):
- *Pass until something targets me* (the default since 2026-12-12, also when `pass_level` is absent;
  `pass_level` `targeted`: stop when the top of the stack targets the player, a permanent of theirs or a
  spell of theirs, and isn't theirs). Only offered when the table runs the auto-pass. It became the
  default after Gabo got no chance to answer a bounce spell aimed at his commander while holding a free
  Deflecting Swat (§2.2 had "Something targets me: Always" from the start; phase 1 had made it opt-in);
- *Pass everything, even aimed at me* (`pass_level` `casts`, stored explicitly; since 2026-12-27 attacks on them too, §9.3);
- *Stop when I could respond* (`pass_level` `respond`): also stop whenever an opponent's spell or ability
  is on the stack and the player could do something at instant speed (the full `canAct`, which reads the
  hand; any instant or flash card counts, free and alternative costs included; mana is not checked, so
  it errs toward stopping). It leaks the hand through the wait, so the app offers it only in a game
  against the computer (`RulesControls.local`), where it is the default, set for seat 0 by
  `useRulesEngine` when the game has no setting yet (saved games too);
- *Hold next priority (once)* (`hold` with `mode: 'next'`): stops at the player's very next priority, then
  is used up; since 2026-12-27 it goes on top of the standing choice instead of taking its place;
- *Hold every priority* (`hold` with `mode: 'all'`): stops at every priority, until the player picks another
  setting themself (2026-12-26). No pass and no shortcut lowers it.
Picking a level from a standing hold lowers that hold first. A raised hand is public as before (the step line
says "Holding every priority" / "Hand raised: …").

**Pass** passes that one priority and nothing else. Under *Hold every priority* the hold is still on at the
next one, every time, for the rest of the game (Gabo, 2026-12-26; before, the tap ended All and left one *Next*
stop). So the Scion combo runs under All: Pass after the second activation resolves the first, and the player
is asked again before the second resolves; "All N" (§9.1) isn't offered then, as each pass resolves one item.
`pass` with `keep: true` means the same as a plain pass now. The phone sends it under All, because a table server
from before that date lowers the hand at a plain pass.

**Shortcuts rest it, never lower it.** During *Pass this turn* (§9.0) and the player's own *End turn*
(`snap.endingTurn`, in `holding`), *Hold every priority* doesn't stop the player; what targets or attacks them still
does. It counts again by itself when the shortcut is over: the next turn, a second tap on *Passing*, or an End turn
another player shortened. `snap.holdAll` never changes, and the pass button reads *Hold all (paused)* meanwhile.
A *Hold next* is as before: Pass this turn lowers it, End turn stops at it.

**Away** (2026-12-26). The hold and the pass level belong to the seat, on the table server, for the whole game:
leaving the table, the background or a dropped line change nothing, and the table still waits at a held stop.
When the host passes for an away seat (`act_for`) *Hold every priority* stays,
and a *Hold next* whose stop they never saw is given back (`snap.handStop`). From then until they are back their
hold stops nobody, so the host doesn't pass at every priority (`snap.awayPass`: the seat and when that absence
began); what targets or attacks them still stops the table. The server drops the entry as soon as that absence is
over (`withoutEndedAbsences` in `rules/engine/actFor.ts`), so the hold counts from the first action after they
return. Taking back a spell (`cancel`) keeps every seat's current hold and level. Test `serverHoldAway`, `holdReturn`.

**Privacy.** Unless a player chose *Hold when I could answer* (§9.2), with an empty stack the table decides stops from public facts only: the stack, raised
hands, pass levels, hand *size*, and `canAct(…, { publicOnly: true })`, which reads the battlefield,
graveyard and command zone but never the hand. So how long the table waits never tells what a hand
holds. Older games still use the full `canAct`, which reads the hand.

Every auto-pass is still a real `pass` in turn order, logged and undoable. Code: `skipIdle`,
`stopsHere` and `stopsOnStack` in `rules/engine/live.ts`; UI in `TurnButtons` / `PassSetting` and the status in `RulesBar` (`components/table/RulesPanel.tsx`).
Tests: `__tests__/unit/rules/liveFlowPass.test.ts`, `__tests__/unit/hooks/holdPassBar.test.tsx`,
and the Scion combo in `__tests__/unit/rules/liveScionCopy.test.ts`.

Not built from §2–7: response windows with timers, Wait, "Too fast?", shortcuts, per-step settings.

### 9.0 Pass this turn (2026-12-24)

On an opponent's turn the small button (End turn's place) is *Pass this turn*: one tap and the phone
passes every priority until that turn ends, whatever the pass setting is; the setting itself is not
changed, *Hold every priority* included (2026-12-26: the phone passes its stops during that turn, and it holds
again from the next one). It waits, still on, when the player is attacked, when the top of the stack targets them or
something of theirs, and right after they act; questions (blocks, choices) are always asked. A second
tap or Undo switches it off, the next turn too. It is the phone that passes, each a real `pass`, so at
a table game it works only while the app is open. Code: `components/table/usePassTurn.ts`; test
`__tests__/unit/hooks/passTurn.test.tsx`.

### 9.2 Hold when I could answer (2026-12-26)

Gabo: "there should be an option to Hold priority if I could answer". *Stop when I could respond* (above) is not it:
it exists only against the computer, looks only at an opponent's item on the stack, and counts no mana. So the
control has a third hold, between *Hold next* and *Hold every priority* (`hold` with `mode: 'could'`, kept in
`snap.holdCould`): the table stops for the player at any priority, in any step, where they could do something other
than pass: a spell they could cast now from any zone they may cast from, an ability they could activate, a face-down
permanent they could turn up. Their mana is counted: floating, and what they could still make. Mana abilities alone,
foretell, suspend and plot don't count. Where the engine can't tell (a source it can't count, a cost it can't read)
it stops.

- **No second legality check.** `rules/engine/couldAnswer.ts` asks what greys the phone's own buttons: `timingProblem`,
  then the mana (`spellCost` / `activationTotal` against `coverOf`), then `cantDo` (other costs, a legal target).
- It is kept like *Hold every priority*: their own Pass, *Pass this turn*, *End turn* and being away work the same
  way. One standing hold at a time: picking *Hold every priority* takes its place (*Hold next* goes on top, §9.3).
- What targets or attacks them still stops as without it. While it is on, *Stop when I could respond* counts as *Pass
  until something targets me*, or it would stop for spells the player has no mana for.
- **What it gives away.** It reads the hand, so a pause can tell the other players that this one may have an answer,
  and no pause that they don't (§5.1). The choice is the player's, and the hint in the control says so. The hold is
  public like the others.
- Needs the table server that knows it: an older one takes `mode: 'could'` for lowering the hand, and the control, which
  shows the server's value, goes back to the pass level.

### 9.3 The owner's list (2026-12-27)

The control offers exactly this, in this order. 1, 2, 4 and 5 are **standing choices**, one at a time; 3 goes on top of
whichever is picked; the end of the turn is apart from all of them.

| | In the control | State | Stops for the player |
|---|---|---|---|
| 1 | Pass until something targets me (default) | `passLevel` `targeted` or absent | the list below |
| 2 | Pass everything, even aimed at me | `passLevel` `casts` | their own turn and questions only |
| 3 | Hold next priority (once) | `holds` | the very next priority, then back to 1, 2, 4 or 5 |
| 4 | Hold when I could answer | `holdCould` | §9.2 |
| 5 | Hold every priority | `holdAll` | every priority |
| – | Hold before the turn ends: once / always | `holdEnd` (`endStop`) | every player's end step, below |
| – | When nothing in my hand fits: always ask me / skip what I can't do | `skipAsks` | nothing: which questions are asked (`docs/ENGINE_SECRETS.md`) |

*Stop when I could respond* (`respond`) isn't on his list: it stays where it was, against the computer only (its default
there), as a last row. The computer's own level (`computer`) is never shown.

**What 1 stops for.** A spell or ability on top of the stack aimed at them, a permanent of theirs or a spell of theirs.
Attacked (or a planeswalker or battle of theirs), with a card in hand or something usable on the table: before blocks,
after blocks, between first-strike and regular damage. Their own main phases with an empty stack; their own other steps
where something of theirs in public could be used; after blocks on their own attack with a card in hand (ninjutsu decks
too); upkeep or draw while they have mana that would be lost. Right after they cast, activate or take a special action;
the next item after *Resolve* (§9.1). Every question.

**What 2 gives up.** Everything another player does goes by, attacks included (until 2026-12-27 being attacked still
stopped them before blocks and between the damage steps). Questions are not priority and are never skipped: **declaring
blockers is still asked**, never answered "no blocks" for them, and so are targets, payments and choices. Their own turn
is as in 1, less the stop after blocks. While it is picked its row says so in the warning colour.

**One at a time, really.** An earlier 2 doesn't count under 4 or 5 (`levelOf`): what targets them stops, also while the
hold is paused. The stored `passLevel` isn't touched.

**Hold next on top.** `hold` with `mode: 'next'` leaves `holdAll` / `holdCould` on; `on: false` with a `mode` lowers that
one, without a `mode` all three, as older apps send it. A second tap on the row takes it back.

**Hold before the turn ends** (`hold_end`, `when` `once` / `always` / `off`).
- *Where:* the end step, at that player's priority with an empty stack (`endHold`, in `holding`). So the "at the beginning
  of the end step" triggers have been put on the stack and resolved. If somebody acts after the player passed, they get
  priority again before the step can end (117.4, 500.2) and the stop comes again, so it is always the last moment.
  Not the cleanup step: nobody normally gets priority there (514.3).
- *Once* lasts for that whole end step (they may cast, resolve, and cast again) and is off when the step is over
  (`endStop` marks who was stopped). Picked at the very stop it gives, it is for the next end step.
- *On top of* 1 to 5. *Pass this turn* stops there too, still on: this hold was picked for just that moment. Only their
  own *End turn* goes past it (they said the turn is over); a *once* then waits for the next player's end step. Another
  player's *End turn* stops for them.
- *Away:* as the other holds. The table waits there; once the host passes for them it stops nobody until they are back,
  and a *once* whose stop the host passed is given back.
- *Public,* a raised hand like the others: the app shows the other players only that. It says nothing of the hand: it stops whatever they hold.

**Shortcuts.** *Pass this turn* and *End turn* keep their button beside Pass, outside the list: they rest 4 and 5 for the turn (*paused*) and never change what is picked.

**Versions.** `hold_end` is its own action because an older table server takes an unknown `hold` mode for lowering the
hand; it refuses an unknown action and nothing is lost. So: table server first, then the app. An older app on the new
server keeps its holds and doesn't show or touch `holdEnd`; if it picks *Hold next* over *Hold every priority*, the
latter now stays on.

Tests: `priorityOptions`, `serverHoldAway`, `holdReturn`, `holdPassBar`, `passTurn`.

### 9.4 What you are passing on (2026-12-27)

The line above the buttons says whose step a pass lets go by, at every stop outside the player's own main phases:
"Ana's end step" / "Respond or pass, then your turn"; with something on the stack, that first, then "in Ana's end step:
respond or pass"; attacked, the attack first. "then …" only when it is sure (`thenWhat`): everybody else has passed on an
empty stack, and no extra or skipped turn, extra phase or cut-short combat changes it. Words: `components/table/passingOn.ts`,
`table.passingOn`. A face-down spell is never named, also against the computer, whose real cards this phone holds. Test `passingOn`.

### 9.1 Resolve one at a time (2026-12-22)

Gabo: Scion of the Ur-Dragon, "stack two activated abilities and then resolve them while holding priority on
each". Under §9 he kept priority after each activation (`justActed`), but a Pass then let the whole stack go:
after the top item resolved he got priority back (117.3b) and the table passed for him at once, so the second
activation resolved before he could act. Only Hold all gave him the stop.

**Decision.** The rules give the active player priority after every resolution; the table only skips it to save
taps. So the phone now chooses per tap, and the default follows the rules:
- **Resolve** (the big button), with two or more items on the stack and your priority: `pass` with `one: true`.
  The engine records the seat in `snap.stopAfter` and stops for it at its next priority while the stack is not
  empty; the stop is used up there, and dropped when the stack empties. Each tap resolves exactly one item (117.4),
  and in between you can activate again, use the copied Dragon's ability, or cast something.
- **All N** (the small button, where End turn is, which is greyed with anything on the stack anyway): a plain
  `pass`, the fast path: the stack resolves to the end unless something else stops someone.
- With one item, or no auto-pass (solo, older games: each pass already resolves one), the buttons are as before.
The quick common case is unchanged: one spell, one tap. Your own triggers still resolve without a stop (§2.2),
because you only see the bar when you hold priority (after you acted, when targeted, when holding): a pile of
Blood Artist triggers never asks one tap per item. To answer your own trigger, raise a hand (Hold next).

`stopAfter`, `holds`, `holdAll`, `passLevel`, `justActed` and `keptMana` are now swapped into each phone's seat-0
view (`swapSnapshotSeats`): before, a guest's phone read the host's raised hand and pass setting as its own.
The line above the buttons shows the top one, and "Stack 2 ›" opens the list (docs/SPLIT_TABLE.md). Code:
`stopAgain` / `skipIdle` in `rules/engine/live.ts`, `resolveOneByOne` and `TurnButtons` in
`components/table/RulesPanel.tsx`. Tests:
`__tests__/unit/rules/resolveOne.test.ts`, `__tests__/unit/hooks/resolveOnePhone.test.tsx`.

