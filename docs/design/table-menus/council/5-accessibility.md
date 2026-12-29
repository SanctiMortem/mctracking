# 5. Accessibility

Three players: **V** (VoiceOver/TalkBack, board as a list), **L** (low vision, large text, no reliance on colour), **D** (taps only: no hold, drag, double tap or tiny target). Read from the code; nothing was run on a phone.

## 1. Through my lens, a game looks like this
- Every turn: open the hand, find a card, Cast, pay, Next step, End turn; most turns, attack or block.
- V moves by names and headings. A control with no name does not exist.
- L reads the words on a button; icons, gold and grey say little. D needs one plain tap per act, at least 44 points in size.
- In a hurry: Pass, Answer, Undo, choosing blocks, reading the card that attacks.

## 2. Where today's menus fail this person
1. **Attacking in the list** (A §5). A tap lifts a creature, the strip says "Tap a player to send them", and nothing in the list takes that tap. Their box on top only shows their board. This happens with one opponent too.
   - V gets through with the strip's "List" (about 3 taps plus the picks).
   - L or D without a screen reader can only choose "Don't attack" (or send at a planeswalker's row), or go back to the cards through •••.
2. **Dividing damage in the list** (A §5). Same cause: V has "List"; L and D can only accept the engine's division.
3. **Hand cards have no spoken name** (B §4). Board cards got a label; `HandFan`, `DragLayer` and `CardPicture` contain no accessibility text at all. The hand is not in the list either. V probably cannot tell which card they are lifting.
4. **Reading a card while choosing needs a hold** (B §1, A §5). When attackers or blocks are chosen, a tap picks and only a hold reads. On the drawn board, when a question asks for a card, even a hold picks. This breaks principle 5 for D.
5. **⋮, bin, crosshair, •••** (A §1, §7): no words on screen. The bin sits beside ⋮ and discards at once.
6. **Whole table** (A §5): on and off differ only by grey or gold text. V hears "selected"; L sees nothing. Its touch area is about 30 points high.
7. **⏳ Coming up** (A §8) is not drawn in the list, and I found no other route to it.
8. **Hints teach only the gesture**: "Drag your attackers", "Draw your blocks", "draw a line to block". Tapping works for all three, but D is never told.

**Small targets, from the styles:** damage number about 28 × 31 with its margin; + All about 32 high; open-hand line 32; Move to chips 36; Mulligan and Keep 38; by-hand − / + 38 to 40; counters − / + 40.

**Large text:** lane words are 8.5 to 11 points and mostly capped at 1 to 1.2 times. Sheets have no such cap.

## 3. My proposals
1. **NEW DEFAULT: with the list on, the lane counts as closed.** The older pick bar (name chips, − / +, "List" for everybody) and the damage question then appear by themselves; both already fall back when the lane is off. Attack: impossible → 1 tap per creature, plus a player chip if there are several, plus Attack. *Lost:* nothing; the lane is not drawn there.
2. **RENAME (spoken): name every hand card** as board cards are: name, "lifted", "can't be cast: why", "on the stack". 0 extra taps. *Lost:* nothing visible.
3. **FASTER PATH: while attackers are chosen, a tap on a player's box sends the lifted creatures there**, as a small board already does. 2 taps, no drag. *Lost:* opening their zones from the box during that choice; their name on the line still does it.
4. **MOVE the bin into ⋮**, as "Discard" in words at the top of the card menu, and give ⋮ the freed width with the word "More". Discard 2 → 3 taps. *Lost:* one tap for people playing with the engine off; keep the bin there, with its word.
5. **FASTER PATH: a tap twin for reading while choosing.** Show the existing "List" button to everybody, not only with a screen reader; the question list already lets you see a card. Hold → 2 or 3 taps. *Lost:* a little strip width.
6. **RENAME by state: "Whole table" ↔ "Back to the fight"**, with a 44-point touch area. Same taps. *Lost:* nothing.
7. **MOVE "Coming up" into the list's top row** when something waits. Unreachable → 1 tap. *Lost:* nothing.
8. **MERGE the two routes to By hand…**: keep one, named "Fix this card…". *Lost:* one tap for whoever uses the removed route.
9. **MOVE the row "Show the board as a list" up** if ••• is regrouped: never below a "View ›" level for someone who cannot see the table. The 1-tap pill exists only with a screen reader. *Lost:* one row of space.

## 4. Leave alone
- **Move to chips** and **Attach to a card…**: the only tap twins of dragging.
- **Next step / Pass / Resolve** changing its words: the words carry the state.
- **Cast, grey but tappable:** it says why. Good for all three.
- **"This was wrong"** in •••: the tap twin of three holds.

## 5. Words
| Now | Better |
|---|---|
| More (•••) | Game menu |
| More (big card) / More for this card | All actions for this card |
| By hand… (card / player / stack item) | Fix this card… / Fix this player… / Fix this stack item… |
| Drag your attackers | Tap or drag your attackers |
| Draw your blocks / draw a line to block | Tap yours, then the attacker |
| Zoom into your hand (spoken) | Open your hand, {n} cards |
| → ? (spoken on a lifted creature) | lifted, choose whom to attack |
| Counters (card) / Counters and effects… | Counters on this card / My counters and effects |

Also missing: list rows give no spoken hint that a hold reads the card, or that a tap on a land makes mana.

**The padlock:** V has named "Lock / Unlock the board" actions, but the normal activate resets the line instead. For sighted players a tap turns the lock. The two should match.

## 6. Not sure
- What VoiceOver really says on a hand card, and whether its double tap reaches the gesture.
- Whether the board card's "longpress" action, which has no label, is offered on iPhone.
- Whether the older pick bar fits under the list at the largest text size.
- Zooming in has no single-tap twin on phones (the + and − buttons are browser only). I don't know if L misses it, since the big card exists.
