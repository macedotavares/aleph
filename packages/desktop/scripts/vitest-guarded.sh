#!/bin/bash
# Runs vitest under the memory guard (docs/testing.md): a 2 GB heap per
# process, two workers, and a watchdog that stops the run once its own
# processes pass the line, 2.5 GB, or 3.5 GB for the full suite. It watches
# only the processes it started, so another session's run is never counted
# or killed, and one guarded run goes at a time on this Mac: a second waits.
#
#   pnpm test:guarded <test files…>   the files a change touches
#   pnpm test:guarded --full          the whole suite, one worker: once a stage, after asking
#
# The run's failures and its summary are printed; the whole log is kept only
# when the run fails.

cd "$(dirname "$0")/.." || exit 2
LIMIT_KB=2600000
WORKERS=2
if [ "$1" = "--full" ]; then
  LIMIT_KB=3600000
  WORKERS=1
  shift
elif [ $# -eq 0 ]; then
  echo "Name the test files the change touches, or --full for the whole suite (once a stage, after asking)."
  exit 2
fi

# A fixed path, whatever TMPDIR a session gives: two sessions never run at once.
LOCK="/tmp/aleph-vitest-$(id -u).lock"
until mkdir "$LOCK" 2>/dev/null; do
  holder=$(cat "$LOCK/pid" 2>/dev/null)
  if [ -n "$holder" ] && ! kill -0 "$holder" 2>/dev/null; then rm -rf "$LOCK"; continue; fi
  echo "waiting for another guarded vitest run (pid ${holder:-?}) to finish"
  sleep 5
done
echo $$ > "$LOCK/pid"
trap 'rm -rf "$LOCK"' EXIT

LOG="${TMPDIR:-/tmp}/aleph-vitest-$$.log"
NODE_OPTIONS=--max-old-space-size=2048 node_modules/.bin/vitest run --maxWorkers=$WORKERS "$@" > "$LOG" 2>&1 &
RUN=$!

# The run's process and every process under it: its workers too, which
# outlive a killed main process.
tree() {
  ps -axo pid=,ppid= | awk -v root="$1" '
    { parent[$1] = $2 }
    END {
      ids[root] = 1
      do { grew = 0; for (p in parent) if (!(p in ids) && (parent[p] in ids)) { ids[p] = 1; grew = 1 } } while (grew)
      for (p in ids) print p
    }'
}

STOPPED=""
while kill -0 $RUN 2>/dev/null; do
  pids=$(tree $RUN)
  rss=$(ps -o rss= -p "$(echo $pids | tr ' ' ',')" 2>/dev/null | awk '{ s += $1 } END { print s + 0 }')
  if [ "$rss" -gt "$LIMIT_KB" ]; then
    STOPPED="WATCHDOG: the run reached ${rss} KB, past ${LIMIT_KB} KB, and was stopped"
    kill $pids 2>/dev/null
    break
  fi
  sleep 1
done
wait $RUN
CODE=$?

grep -E "FAIL|✗|×|AssertionError|Error:|Test Files|Tests  |Duration" "$LOG" | grep -v -e "^ *✓" -e "Not implemented: HTMLCanvasElement" | tail -40
[ -n "$STOPPED" ] && echo "$STOPPED" && CODE=137
# A clean run leaves nothing behind; a failed one keeps its log to read.
if [ "$CODE" -eq 0 ]; then rm -f "$LOG"; else echo "log: $LOG"; fi
exit $CODE
