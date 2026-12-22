#!/bin/sh
# Every test of aleph.el, side by side: what it reads, then real keys and clicks in a hidden Emacs.
cd "$(dirname "$0")" || exit 1
out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
emacs -Q --batch -l aleph-test.el -f ert-run-tests-batch-and-exit >"$out/logic" 2>&1 & pids=$!
for part in rows places saves; do python3 e2e.py $part >"$out/$part" 2>&1 & pids="$pids $!"; done
bad=0; for p in $pids; do wait "$p" || bad=1; done
cat "$out"/logic "$out"/rows "$out"/places "$out"/saves
[ $bad = 0 ] && echo "ALL PASSED" || echo "SOMETHING FAILED"; exit $bad
