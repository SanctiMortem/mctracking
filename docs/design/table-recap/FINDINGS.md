# Recap and live feed: what exists today

Read 2026-12-26 on develop 7e285be1. Numbers from replaying three recorded four-player games (`__tests__/fixtures/replay/four-6011, 6016, 6018`).

## The event line

- One line over the table's foot: `components/table/EventLine.tsx`; its words are `eventWords.ts` (`tableEvent`), pure, one thing at a time in a fixed order of importance.
- It is fed by three things on the phone: the state now (stack top, combat, question), `usePlayFeed` (`PlayFeed.tsx`: what the others put on the battlefield, at most 6 waiting) and `useTurnRecap` (`turnRecap.ts`: "Since your last turn", shown for 9 s as your turn begins).
- **What it can't show:** triggers that go on the stack and resolve inside one server step. The phone gets one update per step, with the stack already empty, so the line has nothing to name. Sixteen Scute Swarm triggers in one step: no word. This is the gap the feed fills.
- **The recap gives up on absences.** `noteTurn` returns nothing when a turn was not seen from its start (`after.turn > before.turn + 1`), and it lives in a ref, so it is gone when the screen closes.

## What each seat receives

| Where | What | Enough for cards? |
|---|---|---|
| `update.patch` (`game/view.ts` `diffView`) | The seat's new view: zones, life, stack, combat, step | Yes: who, which card, entered, left, died, life before and after |
| `rules.stack.items` and `.history` (last 40) | Each spell, ability and trigger: id, kind, controller, source card, targets, outcome (resolved, countered, fizzled, removed), by what | Yes. No turn or time on it |
| `rules.overlay.memory.events` (`rules/stack/triggers.ts` `GameEvent`) | This turn's events: enters, dies, leaves, cast, attacks, blocks, damage with its source, life with its amount, sacrificed, discards… Hidden card ids become `?` (`rememberedFor`) | Yes, the richest source. It starts again each turn, so the end of a turn can be missed when one step crosses into the next |
| `update.events` (`redact`) | The table events, structured; the engine's own is sent empty | Partly: moves and life, no causes and no triggers. The phone throws them away today (`useSharedTable.ts`, only dice is read) |
| `update.lines`, `welcome.log` (last 2,000) | `{seq, turn, actor, text}` | Text only, English only, no card id, no time, no cause, no triggers |

All of it is already cut to what the seat may see. A recap or feed written from these can't name a hidden card, provided it uses `viewerName` / `shownDef` like the line does.

## Does the phone know what it last saw?

- While the table is open, yes: `logSeq` and the last view are held in `useSharedTable.ts`. On a reconnect the old view is still there when `welcome` arrives, so **before and after can be compared**.
- When the screen closes (another table, another screen, app killed): **no**. Nothing is saved. A build has to save a small bookmark per table on the phone.
- The phone already sends `lastSeq` in `hello`. The server ignores it (`table-server/src/table.ts` `hello`) and always sends a fresh view.
- The server knows when a seat went away (`presence.ts`) and tells the others. The returning phone doesn't need it: its own clock does.
- There is no spectator seat. "Watching" means: somebody else's turn, "Pass this turn" on, or you are out of the game.

## How much happens

| | Middle | Most |
|---|---|---|
| Table events in a turn | 25 to 30 | 122 |
| Log lines in a turn (steps, taps and all) | 18 to 20 | 74 |
| Spells, abilities and triggers in a turn | 1 to 2 | 23 |
| Triggers in one step (one message to the phone) | | 16 (Scute Swarm) |
| A step in which 8 creatures died | 16 events, 15 log lines, 5 triggers | |

Twenty minutes away is about five turns: 150 events, but only 5 to 15 things on the stack. The stack's history (40) usually covers all of it.

## What a build is missing

1. A bookmark on the phone: last seq, turn, time, everyone's life, poison and commander damage, what was on the battlefield (id, name, controller), the last stack id.
2. For a long absence, **what happened in the middle, as data**. Comparing before and after gives the net result (Beto lost 9 creatures, you went 38 → 29). It does not give the cause (Toxic Deluge) once it has left the last 40 stack items, or creatures that came and went.
3. Optional, table server: answer `lastSeq` with the public events since then (`LogEntry.public` is stored already, with no hidden card in it). Small change, needs a worker deploy; old phones ignore the extra field.

**Nothing else needs the server.** The live feed can be written entirely on the phone.
