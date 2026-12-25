#!/bin/sh
# The computer as it was at a commit (default: the play council's, the strategy council's baseline), copied
# beside today's engine so both can play: run.ts --bot old, versus.ts, play-server.ts bot=old.
cd "$(dirname "$0")/../../.." || exit 1
C=${1:-f75b933}
D=rules/scripts/scratch/ai-old
rm -rf "$D" && mkdir -p "$D"
for f in $(git ls-tree --name-only "$C" rules/ai/); do git show "$C:$f" | sed "s#'@/rules/ai/#'./#g" > "$D/$(basename "$f")"; done
echo "$C → $D: $(ls "$D" | tr '\n' ' ')"
