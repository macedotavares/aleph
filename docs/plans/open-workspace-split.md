# open-workspace split: `openWorkspaceIndex` as named launch steps (CH3 lint burn-down, backlog 78)

Goal: the frozen `complexity`, `max-lines-per-function`, `max-depth` and `sonarjs/cognitive-complexity`
findings of `openWorkspaceIndex` in `electron/main/open-workspace.ts` fall, with the order of steps, what
runs before the window shows, error handling and what is awaited (nothing: the function is synchronous)
identical.

## The sequence today

1. `start`, `now`, the staging dir, the folder's copies (`LastWritten`), `hold`, `copyRules`.
2. List the folder: finish a cut-short multi-file write, list the files. A thrown error, an unreadable
   root, or a folder with no `home.org` (and no iCloud placeholder of it) returns `{ ok: false }`.
3. `left` (files the layout doesn't name), the trash file read, the lazy readers of the copies and the
   places' groups.
4. Open the kept index. A version mismatch reads its local state (`stale`) and removes it; another
   failure removes it too.
5. Unless a rebuild or a `content` is asked for, catch the kept index up, inside one `try` whose failure
   logs and falls through to step 6:
   a. read the record and the files that differ (`changed`), log what is unread;
   b. adopt the files another computer named (`opts.named`), and the trash file's hash;
   c. copy what is missing to `LastWritten`, then the history's catch-up;
   d. judge `matches`, `serves`, `version`;
   e. files changed outside Aleph: history records (Aleph's version first when dirty), then a reload by
      heading when the index is clean and serves;
   f. a fresh index returns at once; a dirty one is written back (`recovered`);
   g. an index that serves with its trash file in step settles in place and returns `done`, otherwise
      the zone or `needsRebuild` sends it to step 6.
6. Rebuild: forget the online-only notes, read every file (`waitForCloud`), read the labels note, record
   the files as found in the history, read the old local state and the trash to carry, close the old
   index, `rebuildInto`, write back, `settleCopies`, `takePlaces`, return `rebuilt`.

## Design

One state object, `OpenRun`, holds the inputs (`dir`, `folder`, `opts`, `now`, `copies`, `unread`,
`hold`, `copyRules`) and what steps change (`listing`, `left`, `trashFile`, `foundRecorded`, `kept`,
`stale`, the two memos). A second, `KeptRun`, holds the catch-up's reading (`state`, `records`, `changed`,
`heldChanged`, `trashLeft`, `matches`, `path`, `serves`, `version`). Each step is a function of one or two
of them, in the same file (a sibling would import `writeWorkspaceFiles` from here and make a loop).

The steps add about 130 lines, which would take the file past the 1,000-line limit it has no ceiling for. The
local state a load can't rebuild (`LocalState`, `readLocalState`, `buildIndex`, `carryLocalState`,
`replaceIndex` and their helpers, no dependency on the open's flow) moves verbatim to `local-state.ts`.
`open-workspace.ts` re-exports `carryLocalState`, `replaceIndex` and `readAheadIfAny`, which the held
`session/` files import; `rebuild-behind.ts` imports from the new file.

- `listFolder` (step 2), `openKept` (4), `catchUpKept` (5, the driver of 5a to 5d, calling the rest),
  `adoptNamed` and `adoptNamedTrash` (5b), `recordOutside` and `reloadByHeading` (5e), `standKept` (5f),
  `settleKept` and `settleInPlace` (5g), `rebuildFromFiles` with `readEveryFile` and `writeRebuilt` (6).
- `done(run, db, path, builtBy, heldBack)` replaces the closure of the same name.
- Statements, SQL text and calls are moved as written; no `prepare` is added in a loop, nothing is
  awaited, and every `console` line stays where it was.

## Verification, per commit

eslint with an empty suppression file on the file, `pnpm lint:prune`, `tsc --noEmit` for the desktop
programs and shared, `pnpm check:ratchet`, `check:readmes`, `check:dependencies`, then `pnpm
test:guarded` on every test that imports `open-workspace` (list from the grep) . E2E launch specs and
launch timing are not run here; they want a Mac run.
