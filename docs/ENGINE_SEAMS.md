# Engine seams: scenes where parts of the engine meet

Reading single cards stopped paying (`docs/ENGINE_CLAUSE_PASS.md`): what the audit still found was mostly where two or three parts of the engine meet. These scenes
go there on purpose. Suite: `rules/scripts/seams/` (`README.md` there). Every expected outcome was written, with rule numbers, and committed before the engine played the scene.

## Map

Past faults: audit rounds 4 to 6 (`docs/ENGINE_AUDIT.md`), the clause pass, the general checks (`docs/ENGINE_INVARIANTS.md`). "Seats": most scenes have 3 or 4.

| File | Seam | Known past faults | Scenes |
|---|---|---|---|
| 01 | Replacement effects × zone changes, and × each other: "instead" on dying, on tokens, on entering, on drawing and discarding | R5-058 (madness), R3-073, R3-089, the milled card exiled instead that lost its permission, finality counters (R4-029), one-shot "exile it instead" beside another | 38 |
| 02 | The commander's zone question × delayed triggers, blink, "until it leaves", borrowed commanders; control changes × attachments | R6-129 and R4-029 nearby, the owner asked too late or twice (903.9a, general checks), stolen creatures going home, R5-174 | 38 |
| 03 | Layers × counters × type changes × abilities lost and given; "as long as" × what makes it true | R5-112, R6-113, R3-136, R4-162, R4-195, the creature kept indestructible by mana, R1-048 | 38 |
| 04 | Copies × face-down cards × double-faced cards × tokens × last known information | R6-032, 098, 112, 129, R4-058, 166, 195, R3-090, 167, R1-094 | 38 |
| 05 | A player leaving × the stack, control, attachments, delayed triggers; choices of several players in turn order | R5-205, R6-009, R5-216, R1-087, the lost player who wasn't counted | 36 |
| 06 | "Can't" effects, costs, taxes and permissions × casting from elsewhere and in other ways | R5-212, R6-008, R3-006, 009, 025, R4-001, R2-006, 145, 171, R4-192, faces cast free (9 clauses) | 40 |
| 07 | Triggers that look back × leaving together, blinking, phasing, state-based actions and costs; Sagas; "when you do" | R6-075, 190, 192, 198, R5-174, 059, R4-194, R3-012, 176, five clauses on when a trigger looks | 40 |
| 08 | Damage: split × prevented × redirected × replaced × lifelink, deathtouch, trample; combat × what changes in the middle of it | R1-058, R2-190, R3-123, 141, R6-137, damage dealt at once triggering several times, one blocker in the whole combat | 38 |
| 09 | The stack: targets that change or go, copied, countered and redirected spells, X, modes, ward, resolution order | R5-017, 037, 069, R4-021, 082, 166, 192, R1-104, X unknown when targets were checked | 36 |

## Known faults looked at directly

Asked for with this work: "cancel" at the engine's own command-zone question should cancel the move, and the log should say when a counterspell is itself countered.
