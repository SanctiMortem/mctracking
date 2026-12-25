# Playing the computer (play-server.ts)

You play one seat of a two-player Commander game; the computer plays the other. The engine enforces the rules.

    npx tsx rules/scripts/strategy/play-server.ts          # --port 8877 --dir <games folder> --plans <plans file>
    curl -s 'localhost:8877/new?id=G1&me=Yedora&them=Atla&seed=7&first=roll&bot=old'
    curl -s 'localhost:8877/do?id=G1' --data-binary $'land Forest\ncast Llanowar Elves\nattack all\nend'

`/new`: `me`/`them` = part of a commander's name; `first` = me | them | roll; `bot` = new | old (frozen baseline, made
by old-bot.sh); `plan=1` gives the computer its game plan; `stops` = all | responses (default) | none.
Also `/result?id=`, `/list`, `/log?id=` (what happened), `/log?id=&what=bot` (its reasoning, once the game is over).

**One line per command, a whole turn per call.** A script stops at the first line that can't be done (`✗` says why;
that line did nothing) or at a decision its next line doesn't answer. The reply says which lines were not run.

| Command | |
|---|---|
| `keep` · `mulligan` · `bottom a; b` | opening hand (the first mulligan is free) |
| `land <name>` | either face of a two-faced land, by its name |
| `cast <name> [x=N] [targets a; b]` | paid for you, resolved for you. Adventures, split halves, back faces: by their name |
| … `kick` `kick=2` `modes=1,3` `choice=1` `alt=<cost>` `facedown` `face=1` | said before `targets`; it tells you when one is needed |
| … `help Bear; Elf` | what pays for convoke, improvise or delve |
| `use <name> [#2] [x=N] [targets …]` | activated ability, also from hand (cycling, channel, ninjutsu: `targets <who returns>`) |
| `face-up <name>` · `unlock <door>` | turn a face-down creature up · open a Room |
| `tap <name> [x2] for G` | float mana by hand (only when the automatic payment is not what you want) |
| `attack all` / `attack a; b [at <planeswalker>] [targets …]` | from main 1; plays on to main 2. `targets`: for what triggers on the way |
| `block a -> x; b -> x` · `no block` | all of them or none; then plays on to your next turn (one blocker for two: `a -> x & y`) |
| `answer <…>` | option numbers, names, yes/no, a number; `none`, `all`, `ok` (the plain choice) |
| `end` | pass the turn: plays on until you must decide something, or your next main 1. No attack is declared |
| `pass` · `resolve` | give up priority (on with what was interrupted) · until the stack is empty |
| `main2` · `until [my\|their] upkeep\|combat\|blocks\|main2\|end` | play on to a step |
| `state` · `card <name>` · `deck` · `log [n]` | look: the table, a card's text, your decklist, the last lines |
| `stops all\|responses\|none` · `cancel` · `concede` · `resume` | stops · take back a spell being cast · … · after STUCK |

**Names**: any part of the name. `my Bear`, `their Bear`; `me`, `them` for players; `Bear#2` when several share a
name (the numbers are in the table and stay); `Bear x3` for three of them. Separate with `;` (a comma works when no
name has one). `targets` answers, in order, every question the command raises: targets, a search, what to sacrifice.
What you may do to a target you named is taken as a yes.

**Stops** (`responses`): you are asked when the computer casts or activates something and you can pay for an instant or
an ability with a target; after blocks; and at its end step with an instant in hand. Then `cast …`, `use …` or `pass`.
`end` right after such a stop is not run from the same script, so that you see it first; `end!` (also `pass!`,
`attack!`) plays on with no such stops. Blocks and questions are always asked. A spell of yours resolves at once:
the computer still gets to respond.

**Reading the reply**: news, then `ASK …` or `YOUR MOVE`, then the table. `T` tapped, `sick` can't attack or tap yet,
`→X` attached to X, `2×+1/+1` counters, `gy` graveyard. In HAND a `*` marks what you can play now; ALSO lists
abilities, X and other ways to cast. MANA counts untapped sources (`U/G` = one of them each); `filters` need mana in.
A `·` line is a note of the engine's. You only see what your seat may see.

If you think the engine breaks a rule, go on playing and report the card, what happened and the rule.
