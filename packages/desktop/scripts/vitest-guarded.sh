#!/bin/bash
# Runs vitest under the memory guard (docs/testing.md): a 2 GB heap per
# process, two workers, and a watchdog that stops the run once its own
# processes pass the line, 2.5 GB, or 3.5 GB for the full suite. It watches
# only the processes it started, so another session's run is never counted
# or killed.
#
#   pnpm test:guarded <test files…>   the files a change touches
#   pnpm test:guarded --full          the whole suite, a shard at a time: once a stage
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
# A full run goes a shard of about 50 files at a time
# (macedotavares/aleph-backlog#1965), because vitest fixes its workers as a run
# starts:
#
# - Each shard runs on two workers when, as it starts, 40% of memory is free or
#   more and the 1-minute load leaves two cores free, and on one worker
#   otherwise. A shard the watchdog stops on two workers runs again on one.
# - Between shards the run gives its slot back and rejoins the line at the
#   back, so every run that came during a shard goes before the next one.
# - The test files are listed once, as the first shard starts, and dealt to the
#   shards in turn. A shard with failures does not stop the ones after it.
# - With an option other than --testTimeout or --hookTimeout (coverage, a
#   reporter, a file name), the full suite is one run on one worker, so that
#   its report covers the whole suite.
#
# Each worktree runs its own branch's copy of this script. An older copy
# knows only slot 1 and doesn't queue, so it can go ahead of the line. Every
# worktree gets the fair queue as it merges main.
#
# The run's failures and its summary are printed; the whole log is kept only
# when the run fails.
#
# Some variables exist for the script's test alone
# (scripts/quality/vitest-guard.test.ts): ALEPH_GUARD_LOCK names slot 1's
# folder in place of the one in /tmp, ALEPH_GUARD_FREE_FILE and
# ALEPH_GUARD_LOAD_FILE name files whose numbers are used as the free
# percentage and the load in place of the Mac's, ALEPH_GUARD_POLL sets the
# seconds between tries in place of 5, ALEPH_GUARD_SHARD_FILES the files in a
# shard in place of 50, and ALEPH_GUARD_LIMIT_KB lowers the watchdog's line.

cd "$(dirname "$0")/.." || exit 2
LIMIT_KB=2600000
WORKERS=2
FULL=""
SHARDED=""
if [ "$1" = "--full" ]; then
  LIMIT_KB=3600000
  WORKERS=1
  FULL=1
  SHARDED=1
  shift
  # Shards would cut a report over the whole suite in pieces, and would run a
  # named file once a shard.
  for arg in "$@"; do
    case "$arg" in --testTimeout=* | --hookTimeout=*) ;; *) SHARDED="" ;; esac
  done
elif [ $# -eq 0 ]; then
  echo "Name the test files the change touches, or --full for the whole suite (once a stage, after asking)."
  exit 2
fi
if [ "${ALEPH_GUARD_LIMIT_KB:-$LIMIT_KB}" -lt "$LIMIT_KB" ]; then LIMIT_KB=$ALEPH_GUARD_LIMIT_KB; fi

# Fixed paths, whatever TMPDIR a session gives, so every session's runs share
# the two slots and the line.
LOCK="${ALEPH_GUARD_LOCK:-/tmp/aleph-vitest-$(id -u).lock}"
SLOT2="$LOCK.2"
QUEUE="$LOCK.queue"
POLL="${ALEPH_GUARD_POLL:-5}"
# The free memory a second run beside the first, or a full run's second worker,
# needs.
SPARE_FREE=40
SHARD_FILES="${ALEPH_GUARD_SHARD_FILES:-50}"

# Nanoseconds since 1970, 19 digits until the year 2286, so the tickets'
# names sort by arrival. A `date` with no %N falls back to microseconds.
now_ns() {
  local t
  t=$(date +%s%N)
  case "$t" in *[!0-9]*) t=$(perl -MTime::HiRes=gettimeofday -e '($s, $u) = gettimeofday; printf "%d%06d000", $s, $u') ;; esac
  echo "$t"
}

TICKET=""
SLOT=""
join_line() {
  TICKET="$QUEUE/$(now_ns).$$"
  mkdir -p "$QUEUE"
  : > "$TICKET"
}
# Gives back the slot this run holds. The folder is renamed away whole, so a run
# reading it never finds its pid still there with the full suite's marker gone.
release() {
  if [ -n "$SLOT" ] && mv "$SLOT" "$SLOT.left.$$"; then rm -rf "$SLOT.left.$$"; fi
  SLOT=""
}
cleanup() {
  rm -f "$TICKET"
  release
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
join_line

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

# Waits in line, then holds a slot.
wait_for_slot() {
  local ARRIVED SAID="" ahead one two why free waited
  ARRIVED=$(date +%s)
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
        # Slot 1's pid is read again after the marker: between the two reads
        # its holder, a full run between shards, may have left.
        if [ "${free:-0}" -ge "$SPARE_FREE" ] 2>/dev/null && [ "$(cat "$LOCK/pid" 2>/dev/null)" = "$one" ] && take "$SLOT2"; then break; fi
        why="first in line, slot 1 held by pid $one, slot 2 waits for ${SPARE_FREE}% of memory free"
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
}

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

export NODE_OPTIONS=--max-old-space-size=2048
LOG="${TMPDIR:-/tmp}/aleph-vitest-$$.log"
: > "$LOG"

# One vitest run on $1 workers, under the watchdog, its output added to the
# log from line FROM on. Sets CODE, and STOPPED when the watchdog stopped it.
run_vitest() {
  local workers=$1 pids rss
  shift
  FROM=$(($(wc -l < "$LOG")))
  node_modules/.bin/vitest run --maxWorkers=$workers "$@" >> "$LOG" 2>&1 &
  RUN=$!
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
}

# The last vitest run's failures and counts.
summary() {
  tail -n +$((FROM + 1)) "$LOG" | grep -E "FAIL|✗|×|AssertionError|Error:|Test Files|Tests  |Duration" | grep -v -e "^ *✓" -e "Not implemented: HTMLCanvasElement" | tail -40
}

# Printed, and kept in the log, which shows how far a full run has come.
say() {
  echo "$1" | tee -a "$LOG"
}

# The 1-minute load, whole. /proc is Linux's, in the cloud.
load_now() {
  if [ -n "$ALEPH_GUARD_LOAD_FILE" ]; then
    cat "$ALEPH_GUARD_LOAD_FILE" 2>/dev/null
  else
    { sysctl -n vm.loadavg 2>/dev/null || cat /proc/loadavg; } | tr -d '{}' | awk '{ print int($1) }'
  fi
}

# Sets WORKERS for the shard about to start, from what the Mac has to spare
# now. A reading that fails leaves one worker.
choose_workers() {
  local cores
  cores=$(sysctl -n hw.ncpu 2>/dev/null || nproc)
  LOAD=$(load_now)
  FREE=$(free_percent)
  WORKERS=1
  if [ "${FREE:-0}" -ge "$SPARE_FREE" ] 2>/dev/null && [ "${LOAD:-$cores}" -lt $((cores - 2)) ] 2>/dev/null; then WORKERS=2; fi
}

# Sets CODE to the first failed shard's, or to 137 when the watchdog stopped a
# shard on one worker.
run_shards() {
  local listed listing files count shards k f shard failed="" result=0
  listed=$(node_modules/.bin/vitest list --filesOnly 2>&1)
  listing=$?
  # A line of the listing is a file's path, after its project's name.
  files=$(printf '%s\n' "$listed" | sed 's/^\[[^]]*\] //' | grep -E '\.test\.tsx?$')
  if [ "$listing" -ne 0 ] || [ -z "$files" ]; then
    say "$listed"
    say "the full suite's test files could not be listed"
    CODE=1
    return
  fi
  count=$(($(printf '%s\n' "$files" | wc -l)))
  shards=$(((count + SHARD_FILES - 1) / SHARD_FILES))
  for ((k = 1; k <= shards; k++)); do
    # The new ticket is behind every run that waits now.
    if [ "$k" -gt 1 ]; then
      join_line
      release
      wait_for_slot
    fi
    shard=()
    while IFS= read -r f; do shard+=("$f"); done < <(printf '%s\n' "$files" | awk -v n="$shards" -v k="$k" '(NR - 1) % n == k - 1')
    choose_workers
    say "full suite, shard $k of $shards: ${#shard[@]} of $count files on $WORKERS worker(s) (load ${LOAD:-unknown}, ${FREE:-unknown}% of memory free)"
    run_vitest $WORKERS "$@" "${shard[@]}"
    if [ -n "$STOPPED" ] && [ "$WORKERS" -gt 1 ]; then
      say "$STOPPED; shard $k runs again on one worker"
      run_vitest 1 "$@" "${shard[@]}"
    fi
    summary
    if [ -n "$STOPPED" ]; then
      say "$STOPPED"
      failed="$failed $k"
      result=137
      break
    fi
    if [ "$CODE" -ne 0 ]; then
      failed="$failed $k"
      if [ "$result" -eq 0 ]; then result=$CODE; fi
      # Ended by a signal: someone stopped the run.
      if [ "$CODE" -ge 128 ]; then break; fi
    fi
  done
  if [ "$k" -lt "$shards" ]; then say "full suite: stopped at shard $k of $shards, the rest did not run"; fi
  if [ -n "$failed" ]; then
    say "full suite: failed in shard(s)$failed of $shards"
  else
    say "full suite: all $shards shards passed"
  fi
  CODE=$result
}

wait_for_slot
if [ -n "$SHARDED" ]; then
  run_shards "$@"
else
  run_vitest $WORKERS "$@"
  summary
  [ -n "$STOPPED" ] && echo "$STOPPED" && CODE=137
fi
# A clean run leaves nothing behind; a failed one keeps its log to read.
if [ "$CODE" -eq 0 ]; then rm -f "$LOG"; else echo "log: $LOG"; fi
exit $CODE
