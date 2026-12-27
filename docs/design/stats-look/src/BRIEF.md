# Design brief: a new look for the Stats page

You are one of three designers working apart, each from a different ARRANGEMENT of the page. You design for a phone app
that tracks Magic: The Gathering Commander games among friends ("pods"). Your option goes on a design board the owner
picks from. Nothing is built.

## The owner's words and taste

"get the design to work on a new look for the stats page.. close to the new style we have on the other screens". This
week he rejected one thing as "clumsy and boxy" and each time picked the quietest, most refined option. Clear before
clever. Nothing loud, nothing boxy, no decoration for its own sake.

## The page today (what is being replaced)

A 40px slanted title with a tagline; a strip of pod chips; a framed carousel that turns by itself through 14
"highlights" with a dial; "THE HALL / Top Decks" as a podium with plinths and roman numerals; two link cards
("View Matchup", "Leaderboards"); "THE STANDINGS / Player Ranking"; "MOST HONOURED / Top Commanders". Gold caps
eyebrows everywhere. It looks like another app next to the redesigned screens.

## The new style, as the redesigned screens are built (the kit draws these parts: use them)

- Screen title 24px serif, upright. The pod is chosen as on Home: the pod's name with a small chevron by the title
  (`podTitle('Thursday Pod')`; it opens a sheet, which you need not draw).
- Section title: 15px serif, sentence case, muted blue-grey, optional gold text link on the right (`sectionHead`). No
  caps eyebrows, no rules, no taglines.
- Lists: one grouped block on the surface colour, radius 6, no outer border, hairlines between rows of 56
  (`group(row(...))`). Row title 15, sub-line 13 muted, the number on the right 20px serif; GOLD ONLY FOR THE LEADER.
- A "hero" card (class `hero`): radius 6, a thin dark-gold border and a 5% gold wash; at most one per screen.
- Numbers: 20 or 24px serif (class `num`), captions 12 muted (class `cap`).
- Segmented tabs (`tabs([...], activeIndex)`), one gold button per screen at most (`goldButton`), player avatars
  (`avatar(name)`), commander art thumbnails 50×42 (`art(key)`), mana dots (`mana('RG')`), the win-rate ring
  (`ring(pct, size, label)`).
- Empty state: one plain sentence, no emoji, no illustration.
- No entry animations. These are still pictures.
- Colours: only the CSS variables: `--bg --bg2 --sf --el` (surfaces dark to light), `--tx` text, `--t2` secondary,
  `--mu` muted, `--g` gold accent, `--gc` dark gold (hero border), `--on` text on gold, `--bd` hairline, `--bd2`
  stronger border, `--ok` green, `--r` red. Fonts: `NS` (Noto Serif), `WS` (Work Sans). It must look right in the
  second theme (`th2`), which only swaps the variables.

## What the page must do (three people use it)

1. The owner checking who is ahead in his pod this month: the standing must be readable in two seconds.
2. A player looking up one deck's record before a game: the way to a deck (and to a player) must be obvious; the
   drill-down must lead with the record.
3. Someone new with three matches: the page must not look broken or empty, and must say plainly what is still to come.

It must offer: the pod filter; the headline numbers; rankings of players, decks and commanders; the highlights (14
of them exist: do NOT auto-turn; choose how to show few and reach the rest); the way into Leaderboards (17 boards on
their own screen) and into Matchup (head-to-head on its own screen).

## Hard rules on the numbers

Use ONLY statistics the app has (kit.mjs: `PLAYERS`, `DECKS`, `MORE_DECKS`, `COMMANDERS`, `HIGHLIGHTS`, `PLAYER`,
`DECK`, `NEWBIE`; read their comments). Do not invent a statistic (no trends, no "this week vs last", no ratings, no
streak charts, no sparklines of history: none of that exists). Rankings sort by win %; players need 3 matches to be
ranked and decks 5; the rest go under "Unranked · fewer than N matches". "+3.6" is "wins vs expected". If you badly
want a number that does not exist, you may draw it ONLY in a clearly separate note in your hand-back, not on a phone.
The page may not need more data than today's page loads (what is in the kit is what is loaded).

## Your file

Write ONE file: `docs/design/stats-look/src/opt-<yourname>.mjs`. Touch no other file. It exports an array with ONE option:

```js
import { art, avatar, COMMANDERS, DECK, DECKS, goldButton, group, HIGHLIGHTS, mana, MORE_DECKS, NEWBIE, PLAYER, PLAYERS, podTitle, ring, row, sectionHead, tabs } from './kit.mjs';
export default [{
  id: 'short-id', name: 'Two or three plain words',
  idea: 'Two plain sentences a non-engineer understands: how the page is arranged and why.',
  reuses: 'which existing parts it reuses, in plain words',
  cost: 'small | medium | large, and one clause why',
  css: `…`,                       // EVERY selector starts with .o-<id>
  cases: { landing, more, drill, empty, long, es },   // each: (lang) => ({ title, body, back? })
}];
```

Six phones, 375 × 812, left to right. Each case returns `{ title, body, back }`: `title` is the screen title's HTML
(e.g. `` `Stats ${podTitle('Thursday Pod')}` ``), `body` the screen's HTML (a column, 16px side padding, 12px gaps;
what does not fit is cut at the tab bar as on a phone: that is fine and real), `back: true` for a drill-down (back
arrow, no tab bar).
1. `landing`: the Stats page as it opens, for the pod "Thursday Pod".
2. `more`: the same page scrolled down (what comes after the first screenful).
3. `drill`: ONE drill-down of your choice: a player (`PLAYER`) or a deck (`DECK`), leading with the record.
4. `empty`: the Stats page for someone new (`NEWBIE`: 3 matches, 1 win, one deck, no pod; nothing ranked yet).
5. `long`: a long list in your arrangement: all 9 players, or the decks list on its way to 37
   (`DECKS` + "and `MORE_DECKS` more" is cut by the screen: show how it reads and how Unranked is set apart).
6. `es`: the `landing` phone in Spanish (write the Spanish yourself, "tú" form; names of cards and decks stay as they
   are; "Stats" stays "Stats" as the app's tab does).

## Looking at your work (do this; at most 5 picture runs)

```bash
SHOT_OUT=<a folder under your scratchpad> node docs/design/stats-look/src/shot.mjs opt-<yourname>.mjs
SHOT_OUT=… node docs/design/stats-look/src/shot.mjs opt-<yourname>.mjs th2
```

One PNG per run with your six phones; read it with the Read tool. This laptop is loaded: before EVERY picture run,
run `uptime` and if the first load average is above 40, `sleep 60` and check again. Only one browser may run at a
time: the script waits for its turn. Never start a dev server, a browser of your own, the app's tests or type check.
Run from the repository root; never `cd` elsewhere; do not run git.

Check in both themes: no clipped or overlapping text, long names end in an ellipsis rather than breaking the row, the
leader is the only gold number, labels say what the number is, the Spanish fits, tap targets at least 44 points.

## Hand back (final message, under 170 words)

The id, name, idea, what it reuses, its cost, and one honest line on its weak spot.
