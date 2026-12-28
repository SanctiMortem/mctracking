# Design brief: combat on the virtual table

You are one of three designers working apart, each from a different starting idea (yours is in your prompt). You design
ONE direction for how combat works on a phone card-game table (Magic: The Gathering Commander, 2 to 4 players, each on
their own phone or iPad; a React Native app). It goes on a design board the owner picks from. Nothing is built yet, and
you do not touch the app's code: you write ONE file of mock-ups.

## The owner's words

"we need to change the design UX/UI of the combat / blockers / damage of the virtual tables.. maybe a mid sort of board
where attacking creatures line up in the middle, and blockers are selected by dragging a line toward the blocked
attacker maybe?? somehow on combat block the screen from moving the cards around the battlefield.. so you can move your
battlefield around only on others' turn, and our main phases?? maybe? just send it over and let's find a good way".

Three ideas, all open: (1) a middle zone where attackers line up; (2) blockers chosen by dragging a line from the
blocker to the attacker; (3) the battlefield locked during combat, so a drag can mean "attack" or "block" instead of
"move this card". They are starting points to work out, not orders.

His taste, learnt from earlier boards: fine, slim, subtle, elegant, in the app's theme (dark navy, gold). Nothing boxy,
loud or clumsy; nothing that covers what he needs to see. He rejected a gold box as "clumsy and boxy" and straight 2px
arrows with number pills as "not close enough to the app theme". For damage he PICKED the spark arrow (`h.spark`, below):
it stays the look of damage; use it, do not replace or restyle it. He also picked: a soft lamp light on the board whose
turn it is, and "left in the light" (the cards that matter stay lit with a small mark and one serif sentence, the rest
dims a little) for showing what happens. A thing counts as done only when the player can SEE its state and ACT on it on
the phone.

## How it works today (and what is wrong with it)

Look at `opt-0-today.mjs` drawn: `docs/design/combat/shots/today.png` (four scenes at three moments). In words:

- **Attackers.** "Next step" brings the question. A bar above the buttons says "Which creatures attack?", with one chip
  per opponent (the first is chosen for you). Tap a chip, then each creature that goes there; a picked creature steps
  forward a little and gets a tiny badge "→ Ana". A pile of identical tokens sends one more per tap; the bar grows a
  row "− 7 of 10 + All". There is no "attack with everything". Buttons: "Don't attack" / "Attack with 12".
- **Blockers.** The bar shows small copies of the attackers. Tap your creature, then the attacker's copy. A double
  block is two creatures on the same attacker. Tapping an attacker ON THE BOARD does nothing useful (it opens the card).
  Nothing joins a blocker to its attacker but badge text of 7 to 11 points. Whole-declaration rules (menace, "must
  block") are refused only after you confirm, in red words in the bar. While you choose, the line that said how much is
  coming at you is hidden, and nothing says how much would still get through.
- **Damage.** Dividing damage (two blockers, or trample) is a sheet over the board with − and + per row. Often there
  is a sheet with a single button, "Deal combat damage". First strike is its own step but looks like nothing. The
  whole result is a "Combat" box of words, top right, over the other board. Spark arrows exist as a setting, off by default.
- **Gestures today.** Tap a card: opens it (or picks it during a question). Long press: tap it for mana / use it. Drag a
  card (after 13 points, no hold): moves it on your battlefield, and that move is SHARED: the other players see your
  arrangement. One finger on empty table: pans that board's camera; pinch: zoom; double tap: zoom or home. The gold line
  between the boards drags. During a pick a tap that slips 13 points MOVES the card instead of picking it. There is no
  lock of any kind today.
- **Other seats.** What you are picking stays on your phone until you confirm; the others read "Ana is choosing…".

## What the engine does (facts you must design with; engine changes go through the lead session, so say what you need)

- The engine knows what is legal: which creatures may attack whom, which attacker each creature may block (flying,
  "can't be blocked except by…"), how many it may block, what a rule requires (menace = two or more blockers, "must
  attack", "must block"), and why not, in short words ("Flying", "Tapped", "Summoning sick").
- Defenders declare blockers ONE AFTER THE OTHER in turn order (rule 802.4), not at the same time. If your direction
  wants both at once, it is an engine change: say so in `notes.needs`.
- The order of blockers is NEVER asked (current rules). Asked: how an attacker's damage is divided among two or more
  blockers, and for trample how much goes on to the player; the engine pre-fills a sensible division.
- First strike / double strike is a separate damage step before the regular one. Deathtouch: 1 damage is lethal.
- After attackers are declared and after blockers are declared, players may cast instants and use abilities (the pass
  control at the bottom: a violet "Pass" button; a hold setting; a line that says what you are passing on). While the
  attack or block QUESTION itself is open, nothing can be cast. The stack shows its top item in the event line.
- Rearranging a card is an event sent to everybody.

## The fixed combats (everybody draws the same ones, so the owner can compare)

Seats: **Gabo** (the owner; "you" on his phone), **Ana**, **Beto**, **Caro**. Cards are in `kit.mjs` (`CAST`, `SEATS`):
- Gabo: Dragonspeaker Shaman 2/2 `shaman`, Elvish Mystic 0/1 `mystic`, Hellkite 6/6 flying `hellkite`, Goldspan Dragon 4/4
  flying `goldspan`, Atarka 6/4 flying trample `atarka`, Tyrant 6/5 trample `tyrant`, Lathliss 6/6 flying `lathliss`, Knight
  of Dawn 2/2 first strike lifelink `knight`, Pit Viper 1/1 deathtouch `viper`, a pile of 10 Goblin tokens 1/1 `goblin`, a
  pile of 3 Dragon tokens 5/5 flying `dragon`. Twelve creature spots, two of them piles.
- Ana: Fallen Shinobi 5/4 menace `shinobi`, Goldspan Dragon 4/4 flying `goldspanA`, Flamewake Phoenix 2/2 flying `mustatk`,
  Combat Celebrant 4/1 `celebrant`, Baleful Strix 1/1 flying deathtouch `strix`, Changeling Outcast 1/1 `a6`, Naga 3/2 `a7`,
  Ingenious Infiltrator 1/1 `a8`, Prosperous Thief 2/3 `infiltrator`, Nashi 3/2 `a10`, a pile of 4 Spirit tokens 1/1 flying `spirit`.
- Beto: Etali 6/6 `b1`, Fireblade Charger 4/2 `b2`, Ember Beast 4/1 `b3`, Raptor 3/3 `b4`, Scout 2/1 `b5`.
- Caro: Angel 4/4 flying `c1`, Sphinx 3/4 flying `c2`, Fox 2/1 `c3`, Griffin 2/3 flying `c4`.

**Combat 1: you attack (Gabo's turn 7).** Atarka, Lathliss, Hellkite and 7 of the 10 Goblins go at Ana. Tyrant and
Knight of Dawn go at Beto. Everything else stays home; Caro is not attacked.
Blocks: Ana double-blocks Atarka with her Goldspan Dragon and Baleful Strix, and blocks two of the seven Goblins with
Changeling Outcast and Ingenious Infiltrator. Then Beto blocks Tyrant with Ember Beast and Knight of Dawn with Scout.
Damage. Asked of you: Atarka's 6 (lethal is 4 on Goldspan, 1 on the Strix, the last 1 tramples on to Ana), and
Tyrant's trample (1 kills Ember Beast, 5 go on to Beto). First-strike beat: Knight → Scout 2 (dies); lifelink: you
34 → 36. Regular beat: Atarka → Goldspan 4 (dies), → Strix 1 (dies), → Ana 1; Goldspan → Atarka 4 and Strix → Atarka 1
with deathtouch (Atarka dies); Lathliss → Ana 6; Hellkite → Ana 6; five Goblins → Ana 5; two Goblins and the two 1/1s
kill each other; Tyrant → Ember Beast 1 (dies), → Beto 5; Ember Beast → Tyrant 4 (lives). Ana 31 → 13, Beto 40 → 35.

**Combat 2: you are attacked (Ana's turn 7).** Ana sends Fallen Shinobi (menace), Goldspan Dragon (flying), Combat
Celebrant and her 4 Spirits (flying, a pile) at you: 17 damage if nothing blocks. She also sends Naga and Nashi at Beto.
Your blocks, in this order: Pit Viper blocks Celebrant. You try Tyrant on Goldspan Dragon: refused, it flies. Shaman on
Shinobi: it needs two blockers; you add Hellkite. Then you change your mind: Shaman comes off Shinobi and Elvish
Mystic goes there instead. Piles: two of your three Dragon tokens block two of the four Spirits. What still gets
through: Goldspan 4 + two Spirits 2 = 6. Confirm.

## The scenes you must draw (exact ids; one device each)

| id | device | what it shows | motion |
|---|---|---|---|
| `atk` | phone 375, Gabo | Combat 1, declaring attackers on the full board, into two opponents, 7 of 10 Goblins | plays |
| `blk` | phone 375, Gabo | Combat 2: what is coming and from whom; a single block; the refused block; the double block | plays |
| `blk2` | phone 375, Gabo | Combat 2 continued: changing your mind; a pile blocking a pile; what gets through; confirm. Use TAPS ONLY here (no drag), to show the tap way | plays |
| `ask` | phone 375, Gabo | Combat 1: how dividing Atarka's damage (and Tyrant's trample) is asked | plays or still |
| `dmg` | phone 375, Gabo | Combat 1: the first-strike beat, then the regular beat: spark arrows, deaths, deathtouch, lifelink, life totals | plays |
| `four-gabo` `four-ana` `four-beto` `four-caro` | phone 375, each seat | Combat 1 while blockers are chosen: what each of the four phones shows at the same moment | still, or plays |
| `lock` | phone 375, Gabo | What "locked" looks like, how you know, and what a drag does now | plays or still |
| `cast` | phone 375, Gabo | Combat 2 after blocks: you have priority; the pass control, the stack's top item and your hand have room next to the combat view | still |
| `small` | phone 320 × 568, Spanish, Gabo | the hardest of your screens at the smallest size, in Spanish | still |
| `padP` `padL` | iPad portrait / landscape, Gabo | declaring attackers or blockers on a tablet | still |

A still scene is `still: true` in the scene: the kit shows its animations at their end. Plays: about 9 to 14 seconds,
then the board replays it (`loop` in ms on the scene). Under each device you write what is happening, step by step,
with `h.say` (plain words, numbered; the owner reads these). The final frame must be a complete picture by itself
(reduced motion shows only that).

## The hard questions your direction must answer (in the pictures, and in `notes`)

1. A full board in portrait: where does your combat view fit, and what happens to the small opponent boards, the
   gold line and your hand while it is open?
2. Illegal blocks refused without a lecture: at the moment of the gesture, in one or two words, never a red paragraph.
3. Piles: 7 of 10 attack; a pile blocks; a pile is blocked. One tap or one drag is always ONE creature of a pile;
   there is an "All" for attackers.
4. Damage: what is asked (as little as possible, on the board if you can) and what is simply shown, in two beats.
5. The lock. Say exactly: which steps, for whom (only the players in this combat, or everyone), whether the table
   camera still pans and zooms, whether you can still open a card to read it, tap for mana, cast an instant, use an
   ability; how the player knows it is locked and when it unlocks; what a drag does in each state, so ONE gesture never
   means two things. Also whether rearranging should be locked at other times (a question open, something on the
   stack) and when it is free (his suggestion: other players' turns and your own main phases).
6. Every drag has a tap way to do the same thing (some players never drag; screen readers).
7. What changes for someone watching (not in this combat, or knocked out).
8. Instants during combat: the pass control, the stack and the hand keep their room.

## The kit (read `kit.mjs` and `opt-0-today.mjs` first; they are short)

Your file: `docs/design/combat/src/opt-<letter>-<name>.mjs` (named in your prompt). Touch no other file. It default-exports:

```js
export default {
  id: 'lane',                       // given in your prompt; letters only
  name: 'Two or three plain words',
  idea: 'Two plain lines a non-engineer understands: what the player sees and what they do.',
  notes: {                          // plain words, short; the board prints them
    cost: 'small | medium | large, and one line why',
    needs: 'what it needs from the rules engine or the table model, or "nothing"',
    risk: 'its main risk, honestly',
    lock: ['When the board is locked: …', 'What still works: …', 'How you know: …', 'When it is free: …', 'Other times: …'],
    drag: 'what a drag means in each state, one line',
    taps: 'the tap way to do each drag, one line',
    watch: 'what someone watching sees, one line',
    full: 'where it fits on a full board, and what gives way, one line',
  },
  css: `…`,                         // EVERY selector starts with .o-<id>   Keyframe names start with <id>-
  scenes: { atk: {…}, blk: {…}, … },// each is the argument of phone() in kit.mjs, plus still / loop
  mount(scene, h) { … },            // runs once per device in the page
};
```

`mount` is pasted into the page as source: it can use only `scene`, `h`, and what it defines itself (no imports, no
variables from the top of your file; helpers must be defined INSIDE mount). The `scenes` and `css` are built in Node, so
there you may use helpers from the top of your file and `import { cd, row, CAST, SEATS } from './kit.mjs'`.

**phone(o)** (see its comment in kit.mjs): `viewer`, `large`, `small`, `turn`, `acting`, `label`, `life`, `opp` (height of the
opponents' part), `cw` / `mw` (card widths), `largeRows` / `mineRows` (your own rows of cards, to leave attackers out of
their row or reorder), `mark` (classes on a card: `{ atarka: 'tp' }`, `tp` = tapped), `mid` (html between the boards: a
lane goes here), `noSplit`, `hand: false`, `strip` (html above the bottom bar), `line` (the event line), `bar` (`'mine'`,
`'pass'`, `'dim'`, or your own buttons as html starting with `<span class="bt …">`), `over` (html over the table), `cls`.
`cd(spec, w)` draws a card anywhere (a lane, a strip): `cd('atarka', 30)`, `cd({ k: 'goblin', id: 'gob-lane', n: 7 }, 30)`.
A card's key (`data-k`) must be unique in a device if you want `h.end(key)` to find it: give copies their own `id`.

**In mount, `h`:** `h.end(key)` → `{x,y,w,h,cx,cy}` in points of the device, for a card key, `'me'` (your life box),
`'p:ana'` (a player's box in the top row), `'s:beto'` (a small board) or a selector; `h.card(key)`; `h.box(el)`;
`h.layer(svg?, z?)` → a div or svg over the whole device, in its points; `h.el(html)`; `h.delta(key, toKeyOrPoint)` →
`{dx, dy}` to move a card onto something; **`h.keys(el, [{ t: ms, s: 'css' }, …], ease?)`** → a timeline for one element
(plays with the device, holds its last frame; animate only `transform`, `opacity`, and for svg paths
`stroke-dashoffset`; colours may switch); `h.show(el, t, until?)`; **`h.finger(points)`** with `h.tap(t, key)` → the
player's finger (a tap, or a drag as moving `down: true` points); **`h.say([{ t, text }])`** → the words under the
device; **`h.spark(hits, { t0, step, hold })`** → the owner's spark arrows for damage, `hits: [{ from, to, n, lethal, heal }]`,
returns when the last lands; `h.swap(el, 'new text', t)` and `h.lifeOf('ana' | 'me')` → a life total that changes.
Never hard-code a position: measure with `h.end`.

**The look.** Use the CSS variables only: `--bg --bg2 --sf --el` surfaces dark to light; `--tx` text, `--t2`, `--mu`
muted; `--bd --bd2` borders; `--g` gold (whose turn, yours to do); `--v` violet (the table waits for someone);
`--r` red (harm; use it sparingly); `--ok` pale green (gain). Serif `NS` (Noto Serif) for titles and numbers, `WS` (Work Sans)
for the rest. 1px lines. Touch targets at least 44 points for anything the player taps that is not a card. It must
look right in the second theme (class `th2` on the body only swaps the variables).

## Looking at your work (do this; do not hand in something you have not looked at)

```bash
export PATH="/Users/gabrielasse/.local/node-v22.16.0-darwin-x64/bin:$PATH"
SHOT_OUT=<a folder under your scratch dir> node docs/design/combat/src/shot.mjs opt-<yours>.mjs atk,blk 500,3000,6000,9000
SHOT_SCALE=1 SHOT_OUT=… node docs/design/combat/src/shot.mjs opt-<yours>.mjs atk 9000        # one scene full size, to read small words
SHOT_OUT=… node docs/design/combat/src/shot.mjs opt-<yours>.mjs all 12000 th2                 # everything at its end, second theme
```

One PNG per run: the scenes named, side by side, at each time (ms after the start). Read it with the Read tool. Run from
the repository root; never `cd` elsewhere. Only one browser runs on this laptop at a time: the script waits for its
turn, so a run can take a minute or two; the laptop is busy, be patient and never start anything else (no dev server,
no browser of your own, no tests, no type check, no installs). At most 14 picture runs in total: group scenes.

Check with your own eyes: nothing overlaps or is clipped; words fit their boxes at 375 and at 320 in Spanish; every
line starts and ends where it should; the finger lands on what the caption says; the final frame is complete; a
"PAGE ERRORS" line means `mount` threw: fix it. Check `atk` on the full board honestly: if your combat view covers
cards the player needs, say so in `notes.risk` or fix it.

## Hand back (your final message, under 200 words)

The id and name, your two-line idea, what you are least sure of, and anything the kit could not show. Do not commit.
