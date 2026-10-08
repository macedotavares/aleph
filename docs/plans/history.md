# History: versions kept in git, a node's history, time travel

From the roadmap's [Versioning and history](../roadmap.md#versioning-and-history)
(decided 2026-10-05: git, under the hood) and F7 in the backlog (time travel
and a block's history).

**Status: planned 2026-10-08; H1 shipped the same day** (H1 as built).
Two stages, one PR each, in phase 1: H1 the history store, H2 a node's
history. H3, time travel, was parked the
same night. H1 is planned in full here; H2's Decide first was answered the
same night, and its full plan follows below before its code.

## Your answers (2026-10-08)

- **Which git: bundled now.** Aleph ships its own git from H1. The system's
  git needs Xcode's command line tools, which a direct download can't
  assume.
- **A version of a node is the page**: the node and the outline below it,
  as they were. A node's versions are the ones that touched it or anything
  under it.
- ~~**Restore is an exact revert**: the page becomes the version, and rows
  added since go to the trash.~~ Replaced the same night, below.
- **History tracks the org file alone.** An edit never deletes an
  attachment's bytes; only the cleanup command does
  ([`attachments.md`](./attachments.md), Lifecycle), so a past version's
  chips find their files.

Taken as proposed, with no objection the same day:

- **When it commits**: 30 s after the last save, at quit, before a workspace
  switch, before an edit made outside Aleph is loaded or written over, and
  at every open, before the open writes. Every 10 minutes during unbroken
  editing.
- **No work tree.** Aleph commits the text it holds in memory, through
  git's plumbing, so git never reads or writes the workspace folder. This
  revises the roadmap's "the workspace folder as its work tree".
- **Leaving the recents keeps the history**; only the index goes. A moved
  workspace folder finds its history again by its file's content.
- **Upkeep**: a repack when loose versions pass a threshold, in the child
  process.
- What spec §8.5's "history scoped to the block's public life" means for a
  published block stays phase 3's.

Later the same night, H2's Decide first:

- **Restore stays inside the page.** "Reverts must have their effects
  contained to the reverted row. I'm willing to give up on exact reverts to
  achieve that. Added rows stay, removed since come back. But nothing on
  other rows can change, even if it means duplicating nodes."
- **A row that also lives elsewhere** (a clone, or a row moved to another
  page since) comes back as a copy: a new node with the version's text,
  fields and children takes its place on the page, and the node elsewhere
  stays exactly as it is. A clone whose text hasn't changed since stays the
  clone.
- **The surface**: a bar above the page, which takes the main view
  read-only, like a hoist: the date and the writer, Older and Newer, the
  list from a click on the date, Restore and Close.
- **Marks**: a version marks the rows it added or changed, and shows the
  rows it removed, faint and struck through, where they were.
- **Restore doesn't ask**: one undo step, marked by undo's wash.
- **Links stay in the past**: a pill or a bullet in a past page opens that
  node as it was at the same version, with the bar above it. Close returns
  to today.
- **Every version, by day**: the list holds each version, newest first,
  under day headings, with its time, its writer and how many rows it
  changed.
- **H3, time travel, is parked.** Brings it back: your call.

## Measured (2026-10-07)

On a 25 MB file of 104,000 blocks (`showoff.org` 36 times, with its IDs
made unique), with the system's git 2.54, plumbing commits from a script:

| What | Cost |
|---|---|
| One commit (hash, tree, commit, ref) | about 0.3 s, in child processes |
| 41 versions, loose | 363 MB |
| The same, after `git repack -ad` | 16 MB, the repack taking 4.8 s |
| A past version's text read back (`cat-file`) | 40 ms |
| A commit's blocks found by message (`log --grep -F`) | under 10 ms |
| Which blocks changed: scan the new text by `:ID:` and compare | 163 ms (4 ms on `showoff.org`'s 2,900) |

isomorphic-git is out: it can't repack with deltas, so each version would
cost about 9 MB on disk for good at that size.

The bundled git: GitHub Desktop's build (dugite-native v2.53.0) for Apple
silicon is a 41 MB download, Git LFS included. H1 trims it to what Aleph
runs and measures what is left.

## What the app has today

Read from the code on 2026-10-07.

- **Saves.** `workspace-session.ts` writes the file 1 s after the last
  write (`ORG_FLUSH_DEBOUNCE_MS`), through `OrgWriter`, which renders only
  the headings the writes touched. Every write goes through `commit(text,
  written, unwritten)`, which has the full text in hand. 30 s after a save
  with no write since (`IDLE_CHECK_MS`), a full render checks the file.
- **Quit and switch.** `close()` runs `flush()`: it settles labels, asks
  about an outside edit, saves what is pending and checks. It runs
  synchronously from `before-quit` (`index.ts:358`) and at every switch.
- **Outside edits.** `outside-edit.ts` notices a file that no longer
  hashes to what Aleph last wrote, at launch (`open-workspace.ts`), at a
  save and at quit. The version not kept goes to a recovery file in the
  index folder (`aleph-<time>.org`, `outside-<time>.org`).
- **The open.** `openWorkspaceIndex` reads the file, then keeps the index,
  writes it over the file (recovered) or rebuilds it; a rebuild, which a
  new build forces, writes the file again (`writeAndRecord`).
- **App data.** `workspaces/<key>/` holds the index, `workspace.json`,
  `vectors.db`, `walks.db`, `last-open.json` and the recovery files. The
  key hashes the workspace folder's canonical path, so a moved folder gets
  a new key. `pruneWorkspaceIndexes` deletes the folder of every workspace
  that leaves the five recents (`workspace.ts:96`, `:114`).
- **Packaging.** `electron-builder.yml` unpacks native modules from the
  asar (`asarUnpack`) and ships the embedding model as an extra resource.
  Third-party licenses live in `packages/desktop/licenses/`.
- **No read-only outline.** Nothing renders rows from anything but the
  live index today. H2 adds it.

---

## H1: the history store

Aleph commits the org file to a git repo of its own, on its own, and keeps
every version. Nothing shows on screen; H2 reads it.

### The git

`dugite` (MIT), the package GitHub Desktop uses, downloads its git build at
install. A locator (`history/git.ts`) finds the binary in dev
(`node_modules/dugite/git`) and in the packaged app (unpacked from the
asar), and runs it with an environment of Aleph's own:

- `GIT_CONFIG_NOSYSTEM=1` and `GIT_CONFIG_GLOBAL=/dev/null`, so nothing in
  the user's git config (a signing key, hooks, an editor) reaches Aleph's
  repo;
- `GIT_TERMINAL_PROMPT=0`; the author and committer set to Aleph;
- `GIT_EXEC_PATH` at the bundled `libexec/git-core`.

Packaging: `asarUnpack` gains dugite's `git/` folder; `files` leaves out Git
LFS, the credential helpers, docs and templates. H1 lists what Aleph runs
(`hash-object`, `mktree`, `commit-tree`, `update-ref`, `rev-parse`,
`cat-file`, `log`, `repack`, `prune`, `count-objects`, `init`) and keeps
what those need, checked in the packaged app. Git is GPL-2.0, shipped as a
program of its own beside Aleph: its license and a pointer to its source go
in `licenses/`, with dugite's.

With no working git (a broken install), history is off: a line in the log,
and the session goes on. A save never waits for history.

### The repo

`workspaces/<key>/history.git`, bare, one branch (`main`). Each commit's
tree holds one file, named as the org file is. Commits are plumbing:
`hash-object -w --stdin` takes the text Aleph holds, then `mktree`,
`commit-tree` and `update-ref`. A text whose blob is HEAD's blob makes no
commit.

### What a commit says

```text
3 blocks changed

Writer: aleph
Build: 3f9a0c21d4e8b7a6
Blocks: 6f1c… 0a9e… 77d2…
Pages: 6f1c… 1b03… c4aa… 9e0f…
```

- **Writer**: `aleph` (Aleph's saves), `outside` (an edit made outside
  Aleph, committed before Aleph loads it or writes over it). Phase 2 adds
  `phone`.
- **Build**: the build stamp (`buildStamp`, a hash of the main bundle), so
  a format transition a new build makes shows as its own commit, and its
  build is on record.
- **Blocks**: every block whose own heading changed, or whose list of
  children changed, between the last commit and this one. Found by the
  scan below, so it holds for an outside edit as well.
- **Pages**: every block above a changed block, along each of its places,
  in the old text and the new. A node's versions in H2 are the commits that
  name it in either list: one `git log -F --grep=<id>`.

The first commit says `History starts` and lists nothing; it is every
node's oldest version.

### Which blocks changed

A scanner in `packages/org` (`sections.ts`, pure, the format contract's
side) reads a text into, for each `:ID:`, its own lines (the heading
without its stars, the drawer, the note), its children in order (blocks
and the bare link lines that place clones), and the parents of each of its
places. The history keeps the last committed text's scan in memory; a
commit scans the new text and compares:

- own lines differ, or a block is new or gone → **Blocks**;
- a child list differs (a row added, removed, moved or reordered) → the
  parent in **Blocks**;
- every ancestor of those, along every place, old and new → **Pages**.

Stars are left out of own lines, so a move shows in the two parents and
leaves the moved block's own history alone. 163 ms at 104,000 blocks, at a
quiet moment; H1 moves it to a worker if the packaged app shows a stall.

### When it commits

| Moment | What is committed | Writer |
|---|---|---|
| Every open, before the open writes | the file as found, when it differs from HEAD | `outside` when it changed outside Aleph; `aleph` otherwise (a crash before the last commit) |
| An outside edit at launch, answered **Load** | Aleph's version (the kept index, rendered), then the file's | `aleph`, then `outside` |
| An outside edit at a save or at quit | the same, in the order the answer leaves it: the version that loses, then the one kept | both |
| 30 s after the last save | the last text Aleph wrote | `aleph` |
| Every 10 minutes while saves keep coming | the last text Aleph wrote | `aleph` |
| A switch and quit | the last text Aleph wrote, synchronously | `aleph` |

A save hands its text to the history (`saved(text)`), which keeps the
latest one. The 30-second commit rides the idle check's timer, after the
check, which may write a corrected text. Commits run in order, one at a
time, in child processes; quit kills a repack in progress and commits with
`spawnSync`, a few milliseconds on today's file.

The open's commit makes every new build's rewrite a pair of versions,
before and after: the tag-schema loss of 2026-09-22 would have been a
restore.

The recovery files stay in H1. Once history has run a while, the
outside-edit alert can point to History, and the recovery files go: your
call then.

### Survival

- **Leaving the recents**: `pruneWorkspaceIndexes` deletes a forgotten
  workspace's index files and keeps `history.git` and `workspace.json`.
- **A moved folder**: an open whose key has no history looks for one whose
  workspace folder no longer exists and whose HEAD blob is the file's own
  blob, and moves it in, as `migrateIndexDir` moves an index at adoption. A
  folder moved and edited outside Aleph before its next open starts a new
  history; the old one stays on disk.
- **Time Machine** backs app data up, so the history has the Mac's backup.

### Upkeep

After a commit, `count-objects` reads the loose total; past 30 MB or 50
objects, a `repack -d` and a `prune` run in the child process at the next
quiet moment. A full `repack -ad` runs when the pack count passes 20. H1
measures both on the 25 MB file and sets the thresholds from that.

### Files

- `packages/org/src/sections.ts` (+ test): the scan by `:ID:`.
- `packages/desktop/electron/main/history/git.ts`: the locator and the
  runner (async and sync).
- `packages/desktop/electron/main/history/history-store.ts` (+ test): the
  repo, commits, messages, the queue, upkeep, adoption by content.
- `workspace-session.ts`: `saved(text)` at every write, the commit points,
  the outside-edit commits.
- `open-workspace.ts`: a `history` option the open commits through before
  it writes.
- `workspace-index.ts`: the prune keeps history.
- `electron-builder.yml`, `package.json`, `licenses/`.

### Tests

Version creation and pruning are on CLAUDE.md's list of critical paths.

- `sections.test.ts`: own lines with stars left out; children with clone
  link lines; a move touches both parents; a rename's relabelled links
  touch the blocks holding them; ancestors along every place.
- `history-store.test.ts`, against the bundled git: a commit and its
  message; no commit for an unchanged text; the first commit; the order of
  queued commits; the synchronous commit; adoption of a moved folder's
  history; the prune keeps `history.git`; upkeep packs.
- `workspace-session` tests with fake timers: the 30-second commit, the
  10-minute cap, the commit at close, an outside edit's two commits.
- e2e, `history.spec.ts`: edit in the packaged app, quit, and read the
  repo with the bundled git: the block's ID is in the last commit, and the
  file's text is HEAD's.

### Docs in H1's commit

Spec §8.5 (no work tree; bundled git), the roadmap (the stage marked, the
write-up archived, the Decide first answered), `TASKS.md` (H1 checked), and
`workspace-index.ts`'s header (history.git in the folder list).

### H1 as built (2026-10-08)

As planned, with these differences and facts:

- **The git is one file.** dugite's download is 148 MB, 143 MB of it Git
  Credential Manager (.NET) and Git LFS. The `git` executable alone, 3.4 MB
  and linked only against the system's libraries, runs everything Aleph
  asks of it (init, the plumbing, `repack`, `prune`, `log`, `cat-file`,
  `fsck`), with `GIT_EXEC_PATH` at its own folder. So dugite is a dev
  dependency that fetches it, and `extraResources` copies that one file to
  `Resources/git/bin/git`; none of dugite reaches the app's asar. Git's
  license, with its source, is `licenses/git-GPL-2.0.txt`.
- **Files**: `packages/org/src/sections.ts` (the scan; 172 ms for 108,000
  blocks, 201 ms to scan and compare), `electron/main/history/git.ts` (the
  locator and the runner), `electron/main/history/workspace-history.ts`
  (`WorkspaceHistory`: the repo, a commit as a generator of git calls that
  one driver runs in the background and another while the process waits,
  the messages, upkeep, `adoptMovedHistory`). The session puts it on
  `Ctx.history`, for H2's reads (`versionsOf`, `textAt`).
- **A version's date is when its text was saved**, passed to `commit-tree`,
  so one that waited in the queue keeps its moment.
- **Close commits everything still waiting**, in order, while the process
  waits, and stops only a repack. The first build killed every git process
  at close and lost the commits still running (caught by
  `session-history.test.ts`).
- **The open commits the file as found**, then what the open wrote (a new
  build's rewrite, a recovery) as a version of its own.
- **Upkeep**: past 60 loose objects (20 commits) or 32 MB of them, `repack
  -a -d` and `prune --expire=now`, through a runner of its own.
- Tests: `sections.test.ts` (10), `workspace-history.test.ts` (11),
  `session-history.test.ts` (7), `e2e/history.spec.ts` against the packaged
  app's own git.

---

## H2: a node's history (sketch)

"History" in a row's menu and in the title's menu opens the node's page as
it was at a version: read-only, drawn by `OutlineItem` with a read-only
decoration (CLAUDE.md §10), from a data source for a past version behind
the same data service interface the live outline uses. Beside it, the
node's versions, newest first: when, which writer, and whether the node
itself changed or something under it. Older and Newer step through them.
Restore makes the page the version, as one undo step.

**Decide first:**

- **Loading a version.** A version is a whole file. A full load into a
  scratch index costs about 1 s per 10,000 blocks (P1 measured 11.5 s at
  100,000). Either the whole version loads in a worker and stays while the
  view is open, or a partial load reads the page's subtree with the tags
  and field definitions it needs. At today's 2,900 blocks a full load is
  about 0.3 s.
- **Exact revert across pages.** Inside the page the rule is clear: text,
  note, tags and fields go back; rows deleted since come back with their
  IDs; rows created since go to the trash. Four cases reach past the page:
  a row moved in since (it lived elsewhere at the version), a row moved out
  since (it lives elsewhere now), a clone placed here since, and a clone
  removed from here since. Each either touches only this page (the row
  leaves the page, or comes back as a clone) or puts the row back where it
  was everywhere.
- **Marking what changed** between a version and the one before it: rows
  added, changed, removed, as undo's wash marks them; or none.
- **The surface**: the version view takes the main view, as a hoist does,
  with the version list in a strip above; or the list sits in the right
  pane.

## H3: time travel (sketch)

The whole outline as of a date: the H2 view opened on any node, Home
included, from a date, and search nodes run against the version's scratch
index. Restore is H2's, for the page in view. Most of it is H2's.

**Decide first:** where a date is picked (a day's page offering "as it was
on this day", a menu, or both); whether a search node's results at a date
can be compared with today's.

## Later

- **A Trash past the session** (`TASKS.md`, Org file & data integrity)
  reads a trashed block back from history.
- **A copy that remembers its source** (`TASKS.md`, Outliner) shows what
  changed in its source since the copy, from history.
- **Phase 2**: the phone's captures commit as `phone` when the desktop
  files them.
- **Phase 3**: a published block's public history (spec §8.5), and the
  bundled git signed with the app.
