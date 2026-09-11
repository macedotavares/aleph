#!/usr/bin/env bash
# Build the Rust oracle and regenerate the differential fixtures.
#
# The oracle loads each .org file into SQLite via the real migration pipeline,
# then emits both its own serialized output and the exact SerializeData struct
# its writer consumed. The TypeScript writer is fed the same struct and the two
# outputs are byte-compared (src/serialize-differential.test.ts).
#
# Fixtures derive from real notes and are gitignored. Run this before
# `pnpm test` if you want the differential suite to execute.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../../.." && pwd)"
ORACLE="$REPO/packages/desktop/src-tauri/target/debug/org-oracle"
OUT="$HERE/../fixtures/oracle"

echo "building oracle..."
cargo build --manifest-path "$REPO/packages/desktop/src-tauri/Cargo.toml" --bin org-oracle

mkdir -p "$OUT"
shopt -s nullglob
found=0
for f in "$REPO"/*.org "$REPO"/*.org.bak "$REPO"/*.bak.org "$REPO"/*.bak2.org; do
  [ -f "$f" ] || continue
  name="$(basename "$f")"
  echo "  $name"
  "$ORACLE" "$f" "$OUT/$name" >/dev/null 2>&1 || { echo "    FAILED"; continue; }
  # Second pass into the SAME database, mirroring an app relaunch: the file
  # persists (notably `trash`) while every org-derived table is rebuilt. The
  # round trip is NOT idempotent across that boundary, so the second pass is
  # captured as its own fixture rather than assumed equal to the first.
  "$ORACLE" "$f" "$OUT/$name" "$OUT/$name/serialized.org" >/dev/null 2>&1 || true
  found=$((found + 1))
done

if [ "$found" -eq 0 ]; then
  echo "no .org files found at the repo root — nothing to compare against"
  exit 0
fi
echo "wrote $found fixture set(s) to fixtures/oracle/"
