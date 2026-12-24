#!/bin/bash
# Runs vitest under the memory guard (docs/testing.md): a 2 GB heap per
# process, two workers, and a watchdog that stops the run once its own
# processes pass the line, 2.5 GB, or 3.5 GB for the full suite. It watches
# only the processes it started, so another session's run is never counted
# or killed.
#
#   pnpm test:guarded <test files…>   the files a change touches
#   pnpm test:guarded --full          the whole suite, one worker: once a stage, after asking
#
# At most two guarded runs go at a time on this Mac, and the runs that wait
# are served in the order they came (macedotavares/aleph-backlog#1895):
#
# - A waiting run writes a ticket into the queue folder beside the lock: its
#   arrival time in nanoseconds and its pid. Only the run holding the oldest
#   live ticket tries to take a slot. A ticket whose pid is gone is removed by
#   whoever finds it, and a run's own ticket goes when it takes a slot, ends
#   or is killed.
# - Slot 1 is the lock folder, the one every older copy of this script uses.
#   Slot 2 is a second folder that only this copy knows. The run first in line
#   takes slot 1 when it is free. It takes slot 2 only when slot 1 is held by
#   a run that isn't the full suite and `memory_pressure -Q` reports 40% of
#   memory free or more.
# - A full run takes slot 1 only, and never while slot 2 is held, so the full
#   suite still runs alone.
#
# Each worktree runs its own branch's copy of this script. An older copy
# knows only slot 1 and doesn't queue, so it can go ahead of the line. Every
# worktree gets the fair queue as it merges main.
#
# The run's failures and its summary are printed; the whole log is kept only
# when the run fails.
#
# Three variables exist for the script's test alone
# (scripts/quality/vitest-guard.test.ts): ALEPH_GUARD_LOCK names slot 1's
# folder in place of the one in /tmp, ALEPH_GUARD_FREE_FILE names a file whose
# number is used as the free percentage in place of memory_pressure's, and
# ALEPH_GUARD_POLL sets the seconds between tries in place of 5.

cd "$(dirname "$0")/.." || exit 2
LIMIT_KB=2600000
WORKERS=2
FULL=""
if [ "$1" = "--full" ]; then
  LIMIT_KB=3600000
  WORKERS=1
  FULL=1
  shift
elif [ $# -eq 0 ]; then
  echo "Name the test files the change touches, or --full for the whole suite (once a stage, after asking)."
  exit 2
fi

# Fixed paths, whatever TMPDIR a session gives, so every session's runs share
# the two slots and the line.
LOCK="${ALEPH_GUARD_LOCK:-/tmp/aleph-vitest-$(id -u).lock}"
SLOT2="$LOCK.2"
QUEUE="$LOCK.queue"
POLL="${ALEPH_GUARD_POLL:-5}"
SLOT2_FREE=40

# Nanoseconds since 1970, 19 digits until the year 2286, so the tickets'
# names sort by arrival. A `date` with no %N falls back to microseconds.
now_ns() {
  local t
  t=$(date +%s%N)
  case "$t" in *[!0-9]*) t=$(perl -MTime::HiRes=gettimeofday -e '($s, $u) = gettimeofday; printf "%d%06d000", $s, $u') ;; esac
  echo "$t"
}

TICKET="$QUEUE/$(now_ns).$$"
SLOT=""
cleanup() {
  rm -f "$TICKET"
  if [ -n "$SLOT" ]; then rm -rf "$SLOT"; fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir -p "$QUEUE"
: > "$TICKET"

# The live tickets, oldest first. A ticket whose waiter is gone is removed on
# the way.
line() {
  local t
  for t in $(LC_ALL=C ls "$QUEUE" 2>/dev/null); do
    if kill -0 "${t##*.}" 2>/dev/null; then echo "$t"; else rm -f "$QUEUE/$t"; fi
  done
}

# A slot's holder: its pid, or ? while the run taking it has yet to write it.
# Nothing when the slot is free. A slot whose holder is gone is cleared, as it
# always was.
holder() {
  [ -d "$1" ] || return
  local pid
  pid=$(cat "$1/pid" 2>/dev/null)
  if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then rm -rf "$1"; return; fi
  echo "${pid:-?}"
}

# The full suite's marker goes in before the pid, so a run that can read a
# slot's pid also sees whether it is the full suite.
take() {
  mkdir "$1" 2>/dev/null || return 1
  SLOT=$1
  if [ -n "$FULL" ]; then : > "$1/full"; fi
  echo $$ > "$1/pid"
  rm -f "$TICKET"
}

free_percent() {
  if [ -n "$ALEPH_GUARD_FREE_FILE" ]; then
    cat "$ALEPH_GUARD_FREE_FILE" 2>/dev/null
  else
    memory_pressure -Q 2>/dev/null | awk -F': ' '/free percentage/ { sub(/%.*/, "", $2); print $2 }'
  fi
}

ARRIVED=$(date +%s)
SAID=""
while :; do
  # A ticket lost from the folder is written again under its old name, so
  # its run keeps its place.
  [ -e "$TICKET" ] || { mkdir -p "$QUEUE" && : > "$TICKET"; }
  # awk reads the whole line: leaving early would break the pipe under `line`.
  ahead=$(line | awk -v me="${TICKET##*/}" '$0 == me { print NR - 1 }')
  if [ "$ahead" = 0 ]; then
    one=$(holder "$LOCK")
    two=$(holder "$SLOT2")
    if [ -n "$FULL" ]; then
      if [ -z "$one" ] && [ -z "$two" ] && take "$LOCK"; then break; fi
      why="first in line, a full run waits for both slots (slot 1 ${one:+held by pid }${one:-free}, slot 2 ${two:+held by pid }${two:-free})"
    elif [ -z "$one" ]; then
      if take "$LOCK"; then break; fi
      why="first in line"
    elif [ "$one" = "?" ]; then
      why="first in line, slot 1 is being taken"
    elif [ -e "$LOCK/full" ]; then
      why="first in line, the full suite runs alone in slot 1 (pid $one)"
    elif [ -n "$two" ]; then
      why="first in line, slot 1 held by pid $one, slot 2 by pid $two"
    else
      free=$(free_percent)
      if [ "${free:-0}" -ge "$SLOT2_FREE" ] 2>/dev/null && take "$SLOT2"; then break; fi
      why="first in line, slot 1 held by pid $one, slot 2 waits for ${SLOT2_FREE}% of memory free"
    fi
  else
    why="${ahead:-?} ahead in line"
  fi
  # Said once each time the wait changes, so a long wait prints a few lines.
  if [ "$why" != "$SAID" ]; then
    echo "waiting for a guarded vitest run: $why"
    SAID=$why
  fi
  sleep "$POLL"
done
if [ "$SLOT" = "$SLOT2" ]; then
  echo "guarded vitest run in slot 2, beside pid $one, with ${free}% of memory free"
fi
if [ -n "$SAID" ]; then
  waited=$(($(date +%s) - ARRIVED))
  echo "guarded vitest run starts after $((waited / 60)) min $((waited % 60)) s in line"
fi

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
