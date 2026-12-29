# Council brief: the virtual table's menus (2026-12-28)

You are one reader in a council of five. Each reader has ONE lens (given to you in your prompt). You propose; a lead will merge the five readings. Nothing is built from your answer directly.

## The thing
A phone app's virtual Commander (Magic: The Gathering) table, played by 2 to 4 people on their own phones or one person against the computer. A rules engine plays the rules (Labs switch, on for these games); "by hand" tools exist for when the engine is wrong or cannot read a card. Much was added quickly in December; the owner now wants every menu and submenu "more efficient".

## What to read (all in this folder's repo; READ ONLY)
Repo root: /Users/gabrielasse/Desktop/AboutAgency/MTG_App/.claude/worktrees/app-improvements-01d170
- docs/design/table-menus/stock-now-A-bars.md : every control on the bars, the "•••" menu, pass control and sheet, mana/pay sheets, the combat lane, the gold line and padlock, camera, event line, pills, question and stack sheets, Labs switches. Taps deep, when it shows, twins.
- docs/design/table-menus/stock-now-B-cards.md : every control on a card (board, panel, card menu, hand), by-hand sheets, counters/tokens/art/dice sheets, players, zones, log and report, list view.
- docs/design/table-menus/STOCK-2026-12-27.md : the older list (sections H dead code, I misleading words) and its "Top 10".
- If you need intent: docs/UX_COUNCIL_DEC24.md, docs/SEE_AND_USE_COUNCIL.md, docs/PLAY_COUNCIL_DEC24.md, docs/SPLIT_TABLE.md, docs/AUTO_PASS_DESIGN.md, docs/TWO_PHONE_CHECKLIST.md. English words: locales/en.json under "table". You may open code in components/table/ to check a fact (file:line refs are in the stock lists).
Frequencies in the stock lists are mostly guesses; use your lens's own judgement of a real game and say when you disagree.

## The owner's principles (his, not negotiable)
1. Simple over clever.
2. Fewer taps for what is done every turn.
3. Nothing that is needed in a hurry hidden two levels down.
4. One way to do a thing, unless a second way is clearly earned.
5. Reading a card is never blocked.
6. Each pass option does something different: the pass options are NOT to be merged (he rejected that once). You may propose reordering, regrouping, renaming or better defaults for them, not merging two into one.
7. The app must stay fast: a change must not add things drawn on every game event; fewer rows in a sheet is good.
8. He rejected nothing else yet; an earlier proposal ("•••" 15 rows to 9 with "View and animations ›" and "Fix by hand ›"; a card's menu 9 rows to 3 plus "Fix this card by hand ›"; renames) got "looking good for now" but was never picked.

## Hard limits
This laptop is overloaded: only read files (Read, grep). Run no tests, builds, scripts or servers. Write exactly one file: your output (path in your prompt). Edit nothing else.

## What to write (Markdown, at most about 900 words, plain language)
1. **Through my lens, a game looks like this** (5 to 8 lines: what this person does every turn, what they need in a hurry, what they never touch).
2. **Where today's menus fail this person** (up to 8, each with the control's name as in the stock list and its section, taps today, and why it hurts; concrete).
3. **My proposals** (up to 10, ranked). Each: CUT / MERGE / MOVE / RENAME / FASTER PATH / NEW DEFAULT; exactly what goes where; taps before and after; what someone else loses by it. Do not propose new features; this is about what exists.
4. **Leave alone** (up to 5 things that look like clutter but this person needs).
5. **Words** (labels that are wrong or mislead this person, with a better label; these may be fixed without a design decision).
6. **Not sure** (what you could not tell from reading).
