# Judge round 3: commander rules, combat, the stack, turn structure

Third pass of the night (2026-12-08), branch `claude/night-r3-combat`. Real cards from the pod's 19
decks scripted through the phone path (`rules/scripts/judge-sim/scene.ts`), compared with the
Comprehensive Rules. Tests: `__tests__/unit/rules/liveRound3Combat.test.ts` (made-up cards only).

## Bugs found and fixed

| # | Checked with | What was wrong | Fix | Test |
|---|---|---|---|---|
| 1 | Merciful Mandate | "End the combat phase" emptied combat but the turn still walked through declare blockers, combat damage and end of combat (and "at end of combat" triggers fired), against 725.2d-e | The effect marks the phase as ended (`overlay.combatEnded`); the turn goes straight to the next phase (an additional combat phase if one is waiting, else the second main phase) with nobody getting priority | "end the combat phase" (2 tests) |
| 2 | Odric, Master Tactician | A "this combat" rule about a player (who declares the blocks) lasted until cleanup, so it also covered an additional combat phase that turn | Player effects with "this combat" end at end of combat like the others | "this combat" player rule test |
| 3 | Yuriko, the Tiger's Shadow | "Reveal the top card … put that card into your hand … life equal to that card's mana value": "that card" was read as the Ninja that dealt the damage, so nothing went to the hand and the loss was the Ninja's mana value | After "reveal the top card", "that card" is the revealed card | "reveal the top card … that card" |
| 4 | Yuriko, the Tiger's Shadow | Commander ninjutsu from the command zone counted as a cast: the commander tax went up (702.49d: it isn't cast) | The move is marked as put by an effect; the table only counts casts | commander ninjutsu test |
| 5 | Akroma's Will | "If you control a commander as you cast this spell, you may choose both instead": only one mode was ever offered | The condition is judged as the spell is cast; both modes are offered when it holds, and two modes are refused when it doesn't | "you may choose both instead" |

## Checked and right (one line each)

### Commander rules
- Kaalia of the Vast: tax {2} per earlier cast from the command zone; cast from hand after a bounce costs no tax and doesn't count.
- Reyhan, Last of the Abzan + Karlach, Fury of Avernus (two commanders): tax kept per commander.
- Kaalia + Terminate: 903.9a asked as a state-based action from the graveyard; + Swords to Plowshares: from exile, life gained first.
- Kaalia + Chaos Warp: 903.9b replacement asked for the library; the reveal then uses the library without her.
- Scion of the Ur-Dragon: 21 combat damage from one commander loses the game (704.6c); the game goes on with three players, turn order skips the loser.
- Scion stolen by another player: its owner and others take commander damage from it, tracked under the same commander.
- Sakashima's Student copying a commander: the copy is not a commander (no commander damage).
- Deadly Rollick / Flawless Maneuver: free with a commander you control (also someone else's commander you stole).
- Yuriko: commander ninjutsu from the command zone, attacker returned, enters tapped and attacking the same player.
