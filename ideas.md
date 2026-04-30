# Ideas

Future work captured before deleting old experimental branches. Each entry has
enough context to re-implement fresh on current main without consulting the
abandoned branch.

---

## Live reload of the org file

**What it is.** The workspace `.org` file is currently the source of truth, but
edits made to it outside Aleph (in Emacs, in another editor, by `git pull`,
etc.) don't surface in the running app — the user has to restart. Goal: detect
external writes to the file, rebuild the SQLite index, and push a refresh
signal to the UI so all hooks re-fetch.

**Architecture sketch.**

1. **Watcher (Rust).** Spawn a background thread on startup that uses the
   `notify` crate (v6) to watch the *parent directory* of `workspace.org`
   non-recursively. Watching the file directly is unreliable on macOS — atomic
   saves (rename-into-place) replace the inode and the watch dies. Watching the
   directory and filtering by filename is the robust pattern.

2. **Suppress self-induced events.** When *we* flush the org file (the existing
   1-second-debounced background flusher in `lib.rs`), wrap the write in
   set/clear of an `Arc<AtomicBool>` "writing" flag. The watcher checks this
   flag and ignores any event that fires while it's true. Without this, every
   in-app edit would trigger a reload-from-disk feedback loop.

3. **Reload + emit.** When a real external edit lands, the watcher thread:
   acquires the DB connection, calls a new `org::reload_from_file` (read file →
   `org::load_into_sqlite`), then emits a Tauri event `org://reloaded` to all
   windows.

4. **Listener (frontend).** A new hook `useOrgReload()` (mounted once, e.g. in
   `App.tsx`) subscribes to `org://reloaded` via `@tauri-apps/api/event::listen`
   and calls `bump()` from `DataVersionContext` (no topic argument → bumps the
   global topic, which all data hooks subscribe to alongside their specific
   topic). Every hook automatically refetches with the new SQLite state.

**Files to touch.**
- `packages/desktop/src-tauri/Cargo.toml` — add `notify = "6"`
- `packages/desktop/src-tauri/src/lib.rs` — spawn watcher thread inside the
  existing `if let (WorkspaceStatusKind::Ready, ...)` setup block, alongside
  the existing background flusher. Share the `Arc<Mutex<Connection>>` and add
  the `Arc<AtomicBool>` writing flag to `OrgState` (or a new state struct).
- `packages/desktop/src-tauri/src/org/mod.rs` — extract a `reload_from_file`
  helper that reads + calls `load_into_sqlite` + re-runs `seed::seed_if_needed`.
- `packages/desktop/src/hooks/useOrgReload.ts` — new file, ~20 lines.
- `packages/desktop/src/App.tsx` — call `useOrgReload()` once at the top.

**Gotchas to watch for.**
- The current `load_into_sqlite` does `DELETE FROM blocks/placements/...`
  before inserting. While it runs, queries from the UI thread will see an
  empty database. Wrap the reload in a transaction so readers either see the
  old state or the new state, never partial.
- The `notify` v6 watcher emits multiple events per save (Modify+Create on
  some platforms). Debounce inside the watcher thread (e.g. coalesce events
  within 100ms before triggering a reload) to avoid double-loads.
- macOS FSEvents has known latency (200-500ms). Acceptable for "external edit
  appears eventually," but document it.
- The watching thread holds a `notify::RecommendedWatcher`. Bind it to a
  `let _watcher = ...` for the lifetime of the loop — if it drops, the watch
  silently dies.

**Why it's worth doing.** Lets the user keep Emacs/VS Code open alongside
Aleph and see edits propagate. Also enables `git pull` to refresh the running
app without restart. Closes a real feel-bad gap in the "org file is the source
of truth" model.

---

## Performance tests for the org→SQLite pipeline

**What it is.** `CLAUDE.md` lists "Org file → SQLite index sync" as a critical
path that must have tests, but currently has none. The org parser is the
hottest path on app startup (every launch rebuilds the index from disk), so
both *correctness* (round-trip preserves block counts) and *performance*
(scales to large workspaces without UI lag) matter.

**What to test.** A concrete suite of size + time bounds for the parse,
load-into-sqlite, and serialize paths. Suggested matrix:

| Scenario | Target |
|---|---|
| Parse 1000 flat blocks | <500ms |
| Parse 5000 flat blocks | <2s |
| Parse 1000 deeply-nested blocks | <500ms |
| `load_into_sqlite` 1000 blocks | <10s |
| `load_into_sqlite` 5000 blocks | <60s |
| `load_into_sqlite` idempotent (run twice → same row counts) | — |
| Serialize 1000 blocks | <2s |
| Round-trip 1000 flat blocks preserves block / placement / property counts | — |
| Round-trip 500 deeply-nested blocks preserves counts | — |

These thresholds set the *floor*, not the goal — they catch regressions
without locking in perf characteristics that vary across machines.

**How to wire it.**
- Tests live next to `org/mod.rs` in a `#[cfg(test)] mod tests { ... }`
  block — same crate, no extraction needed (the abandoned branch extracted
  org into a standalone `aleph-org` crate; we don't have to do that just for
  tests).
- Generate fixture orgs with helper functions: `make_flat_org(n)`,
  `make_deep_org(n)`, `make_with_properties(n)`. Don't ship fixture files;
  generate at runtime.
- Use `std::time::Instant` for timing; assert with `assert!(elapsed < Duration::from_millis(500), "parse took {elapsed:?}")` so the failure tells you the actual number.
- Use an in-memory SQLite connection (`Connection::open_in_memory()`) seeded
  with the same migrations that `init_db` runs. Extract the migration
  application into a helper if needed.

**Why it's worth doing.** The graph view we just shipped surfaced a real
example: a Rust query held the connection mutex for ~minutes on a 1k-block
workspace because of an N+1. Perf tests at the org layer would have caught
the same class of issue earlier. Also: every architectural change to org
parsing currently relies on hand-testing — having the suite would shorten
that loop dramatically.

**What we explicitly don't need.** The abandoned branch extracted org into a
standalone Cargo crate to host the tests. That's not necessary — Rust's
`#[cfg(test)]` lives in the same crate. Skip the crate split unless there's
an independent reason (e.g. wanting to publish the parser).
