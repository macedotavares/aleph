# History: versions kept in git, a node's history, time travel

From the roadmap's [Versioning and history](../roadmap.md#versioning-and-history)
(decided 2026-10-05: git, under the hood) and F7 in the backlog (time travel
and a block's history).

**Status: planned 2026-10-08; H1 and H2 shipped the same day** (H1 as
built, H2 as built).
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
  editing. Since 2026-10-18, also when a row is left (your answer, below).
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

On a 25 MB file of 104,000 blocks (`evalspace.org` 36 times, with its IDs
made unique), with the system's git 2.54, plumbing commits from a script:

| What | Cost |
|---|---|
| One commit (hash, tree, commit, ref) | about 0.3 s, in child processes |
| 41 versions, loose | 363 MB |
| The same, after `git repack -ad` | 16 MB, the repack taking 4.8 s |
| A past version's text read back (`cat-file`) | 40 ms |
| A commit's blocks found by message (`log --grep -F`) | under 10 ms |
| Which blocks changed: scan the new text by `:ID:` and compare | 163 ms (4 ms on `evalspace.org`'s 2,900) |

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
3 nodes changed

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
node's oldest version. The first line is a sentence per case: "1 node
changed", "3 nodes changed outside Aleph", "3 nodes changed on the
phone", "The files changed" when no node did (the copy rewrite's section 3,
2026-11-22; "blocks" before it).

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
| A row left (a row's editor, the title or a note loses focus) | the last text Aleph wrote: at the save the row's edit waits for, or at once when none waits; nothing when it equals the last version | `aleph` |
| 30 s after the last save | the last text Aleph wrote | `aleph` |
| Every 10 minutes while saves keep coming | the last text Aleph wrote | `aleph` |
| A switch and quit | the last text Aleph wrote, synchronously | `aleph` |

A save hands its text to the history (`saved(text)`), which keeps the
latest one. A row left cuts a version (your answer of 2026-10-18: "Aleph is
supposed to commit any change to a row as soon as it blurs"): the window
sends `history_cut` after the row's last save, and the session commits at
the save that edit waits for, or at once when nothing waits. The 30-second commit rides the idle check's timer, after the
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
- **A moved folder, or a new Mac** (since V2, 2026-10-20,
  `docs/plans/v2-self-contained-workspace.md`): the folder carries every
  version in `.aleph/history.bundle`, written at quit, at a switch and every
  30 minutes, and an open whose key has no repo rebuilds it from the bundle.
  Since EA12d (2026-11-04) the copy is a bundle a month in `.aleph/history/`,
  each write building the current month's alone, read in order
  ([ea12-the-folder-of-org-files.md](./ea12-the-folder-of-org-files.md)).
  A bundle holding versions the repo lacks is fetched at open: `main` moves
  forward, or a diverged line is kept under a ref of its own. Until V2 an
  open looked for a repo whose folder was gone and whose HEAD blob was the
  file's own, and moved it in; the bundle replaced that.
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

## H2: a node's history

"History" on a row's menu and the title's opens the node's page as it was
at its newest version: the main view, read-only, under a bar. The answers
of 2026-10-08 are at the top of this plan.

### How a past page is read

Every read the renderer makes goes through one `invoke` (`lib/ipc.ts`). A
module-level scope (`lib/history-scope.ts`), set while a version is in view,
rides on every call as `atVersion`. The main process
(`ipc/index.ts`, `scoped`) answers a read in scope from that version's
scratch index; Aleph's upkeep runs there too, on the throwaway copy; a
write is refused ("A past version is read-only"). The channel map TR2 made
for the walk log (`walk-channels.ts`) says which is which, and its test
already fails on a channel left out. History's own calls (`history_*`)
always answer from the live workspace.

So the outline draws a past page through `OutlineItem` and every hook it
has, none of them knowing which index they read (rule §10, and the data
service's promise in CLAUDE.md). Setting and clearing the scope bumps every
list, so no cache carries a past row into today or back. Links and bullets
in a past page open their node in the same version (your answer), since
every read is in scope; Close clears it.

A version's scratch index (`history/version-indexes.ts`) is the file at
that commit loaded the way a launch loads it, in memory. Three stay open.
At today's 2,900 blocks a load is a fraction of a second; at 25,000 it
would be seconds on the main process, and the load moves to a worker then.

### What a version marks

`versionPage` (`packages/org`) compares the version with the one before
it (the commit's parent) under the page: placements added, blocks whose own
lines changed, and placements removed. A removed row is put back into the
version's text where it was, its subtree with it, under ghost ids
(`ghost-<id>`), so it loads as rows of its own beside whatever holds the
real node today, and draws through the same row, faint and struck through.
The row primitive (`BlockRowShell`) reads its mark from the history in
view, by `parent>child` and by block.

### Restore

`history/restore.ts`, from a clean scratch of the version (ghosts left
out), walking the page as the version held it:

- a row only this page holds takes back the version's text, note, tags,
  fields and query, and its place and order;
- a row removed since comes back where it was: out of the trash, or made
  again with its id;
- a row that also lives elsewhere (a place outside the page, the Library
  aside, or a field outside pointing at it) is never touched: when the
  version held it otherwise, a copy of the version's row and its subtree
  takes its place here; a clone as it was stays the clone; a trashed row
  whose places reach outside the page comes back as a copy too;
- a row moved within the page goes back where it was;
- a row added since stays, after the row it follows now.

It reads the rows it will write (the blocks' rows in every table that holds
a block's own state, and the child lists of the page's parents it
reorders) before and after, into a receipt. Undo writes the one back, redo
the other (`applySnapshot`): a block's row is updated in place, never
deleted, so its places outside the page are never touched. The Library
files the page's subtree after each. The rows it wrote take undo's wash.

### While a version is in view

The outline takes no edits: `beforeinput`, the editing keys, cut, paste,
drops and the row menu are stopped before they reach a row; drags are off
on every row; the + rows and the task boxes take no clicks; a row's blur
settles nothing; Cmd+Z does nothing. Copy works, from the version.

### Files

`packages/org/src/version-page.ts` (+ test); `packages/shared` types
(`NodeVersion`, `VersionMarks`, `OpenedVersion`, `RestoreReceipt`);
`electron/main/history/version-indexes.ts`, `restore.ts` (+ test); the
channels in `ipc/registry.ts` and `walk-channels.ts`, the scope in
`ipc/index.ts`; `src/lib/history-scope.ts`, `contexts/HistoryContext.tsx`,
`components/HistoryBar.tsx`; the mark in `BlockRowShell`, the item in the
row menu; the styles (design-system D62); `e2e/history-view.spec.ts`.

### H2 as built (2026-10-08)

As above, with these facts from the build:

- **A row's editor takes its text once.** Older and Newer showed the same
  block's old text over a version that had changed it. The main view
  (`MainContent` in `App.tsx`) mounts again whenever the version in view
  changes, keyed by its scope, and on the way back to today. Undo and redo
  of a Restore write the receipt's texts into the editors on screen
  (`mirrorBlockTexts`), as other steps that change several rows do.
- **Two contexts.** `HistoryContext` holds the bar's state and actions;
  every row reads only `HistoryMarksContext` (in view, and the marks), which
  changes when a version opens, steps or closes, so rows don't render again
  for anything else. The actions read navigation through refs, and stay the
  same functions.
- **The list's count** of rows each version changed is of the rows under
  the node as it is now, from the commit's `Blocks:`; a row since deleted
  isn't counted.
- **The scratch load** runs on the main process: a fraction of a second at
  today's 2,900 blocks. A worker waits for a workspace where it shows.
- **A link followed in a past page** (2026-10-18, your Inbox): the bar
  takes the node it opened, its versions and its place among them (the
  node's newest version at or before the one on screen), so Older and
  Newer step that page. They opened the first node again. A ghost row's
  page keeps the bar's node.
- **A past version's days and path** (2026-10-18, your report and
  answers). Its copy of the index finds a day and never makes one
  (`Ctx.pastVersion`): Previous day, Today and Next day had made days there,
  pages nothing real holds, whose history was one version long and which
  Close couldn't open. On a day's page the buttons and the picker reach
  only the days the version holds (`list_calendar_days`, read from it), the
  rest greyed out. A path's ancestor the version doesn't hold yet keeps its
  name of today (`history_today_block`), faded and leading nowhere, where it
  read "…" and opened an empty page. Close lands on a live page always: the
  page in view, else the node History opened on, else Home. Opening History
  saves what waits and commits it first (`settleVersion`), so the newest
  version is the page as you left it. The bar places itself by the version
  on screen (`shown`), not by its last label.
- **No row moves** in a past page: every row's drag is off
  (`data-dnd-disabled`), and Cmd+Z does nothing while a version is in view.
- Tests: `version-page.test.ts` (6), `restore.test.ts` (8),
  `version-indexes.test.ts` (1), `e2e/history-view.spec.ts` (open, marks,
  Older, read-only, the list, Restore, undo), with the channel map's test
  covering the six new channels.

## H3: time travel (parked 2026-10-08)

The whole outline as of a date: the H2 view opened on any node, Home
included, from a date. H2's past pages already keep links and search nodes
in the past, so most of it would be a way to pick a date (a day's page, the
bar's calendar). Brings it back: your call.

## Later

- **A Trash past the session** (`TASKS.md`, Org file & data integrity)
  reads a trashed block back from history.
- **A copy that remembers its source** (`TASKS.md`, Outliner) shows what
  changed in its source since the copy, from history.
- **Phase 2**: the phone's captures commit as `phone` when the desktop
  files them.
- **Phase 3**: a published block's public history (spec §8.5), and the
  bundled git signed with the app.
