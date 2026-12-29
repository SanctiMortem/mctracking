#!/bin/bash
# The gates of an engine branch, one after another, each with how much it looked at (docs/ENGINE_HANDOFF.md).
#
#   bash rules/scripts/gates.sh <folder for the outputs> [types replay jest key phones games seams library smoke]
#
# Each gate ends with one line: "GATE jest: ok, 2412 tests passed". A gate that looked at nothing fails, whatever its program said: on
# 28 December 2026 a check that had played nothing and a test run that had matched no test both read as if they had found nothing wrong.
# JEST="unit/rules/noteEnds" runs those tests only. JEST_ARGS, GAMES_ARGS: more words for the two.
# GATES_IN=<worktree>: the gates of another worktree, whose branch hasn't this script.
cd "${GATES_IN:-$(dirname "$0")/../..}" || exit 1
OUT=${1:?where do the outputs go}; shift; mkdir -p "$OUT"
[ $# -eq 0 ] && set -- types replay jest key phones games seams library smoke
export APP_DECKS=${APP_DECKS:-$PWD/rules/data/generated/app-decks.dec26.json}
TSX=node_modules/.bin/tsx; BAD=0
SECRETS="done by hand is the answer,a private choice stays private,what lies hidden,chance nobody sees,nothing is said beside,the order of a library,hidden stays hidden"

# say <gate> <exit code> <how many> <the least it must be> <words>
say() {
  local n=${3:-0}; [[ $n =~ ^[0-9]+$ ]] || n=0
  if [ "$n" -lt "$4" ]; then echo "GATE $1: FAILED, it looked at $n (at least $4 expected): $5"; BAD=1
  elif [ "$2" -ne 0 ]; then echo "GATE $1: FAILED (exit $2), $5"; BAD=1
  else echo "GATE $1: ok, $5"; fi
}
# num <file> <extended regex with one group>: the last number it finds
num() { local re=$2; [[ $re == ^* ]] || re=".*$re"; sed -nE "s/$re.*/\1/p" "$1" | tail -1; }

echo "$(git log --oneline -1)$([ -n "$(git status --porcelain --untracked-files=no)" ] && echo ' + UNCOMMITTED CHANGES')"
for g in "$@"; do F="$OUT/$g.txt"; case $g in
types) # (23 errors were there before; only new ones count.)
  node_modules/.bin/tsc --noEmit > "$F" 2>&1; f=$(node_modules/.bin/tsc --noEmit --listFilesOnly 2>/dev/null | grep -vc node_modules); n=$(grep -c "error TS" "$F")
  say types $([ "$n" -le 23 ] && echo 0 || echo 1) "$f" 500 "$n errors (23 known) in $f files";;
replay) $TSX rules/scripts/replay-library.ts > "$F" 2>&1; c=$?; n=$(num "$F" '^([0-9]+) of [0-9]+ play again'); say replay $c "$n" 1 "$n games and scenes play again to the same table";;
jest) args=(${JEST:-rules game table hooks i18n unit/perf} --modulePathIgnorePatterns '<rootDir>/.claude')
  # (The test files there are, counted first: one that never ran, its worker out of memory, fails the gate by itself.)
  want=$(env -u APP_DECKS npx jest "${args[@]}" --listTests 2>/dev/null | grep -c '^/')
  env -u APP_DECKS npx jest "${args[@]}" --maxWorkers=2 --workerIdleMemoryLimit=1GB --testTimeout=300000 $JEST_ARGS > "$F" 2>&1; c=$?
  n=$(num "$F" '^Tests:.* ([0-9]+) passed'); ran=$(num "$F" '^Test Suites:.* ([0-9]+) total'); lost=$(grep -c 'Test suite failed to run' "$F")
  [ "${want:-0}" -gt 0 ] && [ "${ran:-0}" -eq "$want" ] && [ "$lost" -eq 0 ] || c=1
  say jest $c "$n" $([ -n "$JEST" ] && echo 1 || echo 8000) "${n:-0} tests passed in ${ran:-0} of ${want:-0} test files$([ "$lost" -gt 0 ] && echo ", SOME DID NOT RUN"); $(grep '^Tests:' "$F" | tail -1)"; grep "^FAIL" "$F" | sort -u;;
key) $TSX rules/scripts/answer-key/score.ts > "$F" 2>&1; c=$?
  n=$(num "$F" '^answer key: [0-9]+ items, ([0-9]+) facts'); m=$(num "$F" '^general facts[^:]*: ([0-9]+)'); s=$(num "$F" '^seam scenes: ([0-9]+)'); x=$(num "$F" '^matrix: ([0-9]+)')
  for k in "$m" "$s" "$x"; do [ "${k:-0}" -gt 0 ] || c=1; done; grep -q '[1-9][0-9]* FAIL' "$F" && c=1
  say key $c "$n" 1 "$n facts, ${m:-0} general facts, ${s:-0} seam scenes, ${x:-0} matrix cells"; grep "^answer key\|^general facts\|^seam scenes\|^matrix\|^GENERAL" "$F" | cut -c1-200;;
phones) $TSX rules/scripts/phones.ts --two 40 --four 20 --turns 25 > "$F" 2>&1; c=$?; n=$(num "$F" '"games":([0-9]+)'); say phones $c "$n" 60 "$n games, $(num "$F" '"sent":([0-9]+)') plays sent, $(num "$F" '"messages":([0-9]+)') messages";;
games) $TSX rules/scripts/stability.ts $GAMES_ARGS > "$F" 2>&1; c=$?; n=$(num "$F" '^STABILITY: ([0-9]+) games'); say games $c "$n" 300 "$(grep '^STABILITY' "$F" | cut -c1-200); $(tail -1 "$F")";;
seams|library|matrix) $TSX rules/scripts/invariants/corpus.ts $g --only "$SECRETS" --deep --every 1 --show 60 > "$F" 2>&1; c=$?
  # (The program itself ends well whatever it found: a violation fails the gate here, all but the two the owner keeps, docs/ENGINE_SECRETS.md.)
  n=$(num "$F" '^([0-9]+) steps, [0-9]+ violations'); grep -E ' · .*: [0-9]+ \(in [0-9]+\)$' "$F" | grep -qv 'asked or not: \(openingExile\|deciding\):' && c=1; say "secrets of $g" $c "$n" 1 "$(grep ' steps, .* violations' "$F" | tail -1)"; sed -n '/steps, .*violations/,$p' "$F" | tail -n +2 | grep -v ' s$' | cut -c1-300;;
smoke) P=${SMOKE_PORT:-8798}; ( cd table-server && exec node node_modules/wrangler/bin/wrangler.js dev --port $P --ip 127.0.0.1 ) > "$OUT/smoke-server.txt" 2>&1 & W=$!
  for i in $(seq 60); do curl -s -o /dev/null "http://127.0.0.1:$P/" && break; sleep 1; done
  ( cd table-server && SMOKE_PORT=$P perl -e 'alarm 300; exec @ARGV' ../$TSX scripts/rules-smoke.cts ) > "$F" 2>&1; c=$?; grep -q '^ALL GOOD' "$F" || c=1; n=$(grep -c '^✓' "$F")
  # (Its own processes only, children first: nothing is left running.)
  tree() { local k; for k in $(pgrep -P "$1"); do tree "$k"; done; echo "$1"; }; kill $(tree $W) 2>/dev/null; wait $W 2>/dev/null
  # (The script says how many checks a whole run makes; without that line, or with another number, it failed.)
  e=$(num "$F" '^[0-9]+ checks made, ([0-9]+) expected'); [ -n "$e" ] && [ "$n" -eq "$e" ] || c=1
  say smoke $c "$n" "${e:-1}" "$n of ${e:-?} expected checks; $(tail -1 "$F")";;
*) echo "GATE $g: FAILED, there is no such gate"; BAD=1;;
esac; date '+  %H:%M'; done
[ $BAD -eq 0 ] && echo "ALL GATES OK: $*" || echo "NOT ALL GATES OK: $*"
exit $BAD
