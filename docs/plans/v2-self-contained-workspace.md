# V2 — The self-contained workspace

Phase 2's first stage (`docs/roadmap.md`, V2). Decided 2026-10-14
(author): the workspace folder holds everything the user made or chose, so
moving it, syncing it or zipping it loses nothing. It ends V1's "restorable
almost whole" (`docs/plans/workspace-vault.md`, the boundary) and takes in
the second slice of `docs/plans/workspace-settings.md`, whose answers of
2026-10-16 and 18 hold: the theme, the global keys and Record activity stay
this Mac's.

Started 2026-10-20 at the author's word, ahead of VZ3 and phase 1's exit,
with M2 after it ahead of M1's phone half (`docs/plans/m2-snapshot-and-captures.md`).
Mapped the same day: four read-only passes over settings, the index-only
state, History with the activity log, and the save path.

**Your answers, 2026-10-20**:

1. Today's settings reach `evalspace` by a one-off script, dry-run on a copy
   first; the friend picks theirs again, or runs the script you send.
2. The activity log stays in app data, per workspace. A moved folder starts
   it empty: Recent refills as you work, and Connect…'s walked hops over
   its 14 days.

## What lives where

| State | Today | V2 |
| --- | --- | --- |
| Name, emoji | `.aleph/settings.json` | stays |
| Colours, text, Calendar's continuous scrolling, spellcheck | `localStorage` | `.aleph/settings.json` |
| Previews: each site's answer, read-ahead | `app-preferences.json` | `.aleph/settings.json` |
| Shortcuts, but the global keys | `app-preferences.json` `keymap` | `.aleph/settings.json` |
| Sidebar page: Recent's count, the lists | `workspaces/<key>/sidebar.json` | `.aleph/settings.json` |
| Trash list | the index | the index, and `.aleph/trash.json` |
| Graph positions | the index | the index, and `.aleph/graph-positions.json` |
| Image widths | the index | the index, and `.aleph/image-widths.json` |
| History | `workspaces/<key>/history.git` | the repo, and `.aleph/history.bundle` |
| Theme, global keys, Record activity | this Mac | this Mac |
| Sidebar width, the folded group, collapse, graph tuning | this Mac | this Mac (view state) |
| Activity log | `workspaces/<key>/activity.db` | stays (answer 2) |
| Index, vectors | app data | rebuilt after a move: about 0.5 s and 20 s |
| Recents, window state, recovery files, the lock | app data, temp | stay |

Spellcheck joins the workspace's settings: it is a switch on Settings ›
Appearance beside the text settings, kept as they are (`spellcheck.ts:3`).
The sidebar's width and the folded group depend on the screen and are view
state, as collapse is.

`.aleph/` holds no database, no lock and no temporary file left behind
(CLAUDE.md). Every file in it is written whole, as stable sorted text,
through a temporary file renamed over it; the history bundle is built in
app data and renamed in, since `git bundle create` takes a `.lock` beside
its output.

## Settings: the second slice

- **Types first.** `packages/shared/src/types/workspace.ts` gains the
  sections `{ appearance, text, calendar, spellcheck, previews, shortcuts,
  sidebar }`, each with its default (`DEFAULT_APPEARANCE`,
  `DEFAULT_TEXT_SETTINGS`, `DEFAULT_SIDEBAR_SETTINGS`), and a shared list of
  the global actions, so main and the renderer split the keymap the same
  way. Main knows only `QUICK_CAPTURE_ACTION` today (`capture.ts:10`); the
  `global` flag lives in the renderer's catalog (`action-catalog.ts:20, 93`).
- **Main owns the file** (`electron/main/workspace-settings.ts`): each
  section validated on its own, so one bad section reads as its default and
  leaves the others; a key written only when it differs from its default,
  compared deeply (today's compare is by reference, `:45`); a cache per
  folder, cleared by a write and read again on a window's focus, so a web
  embed's preview check is no disk read (`link-preview.ts:118-137`).
- **Before the first paint.** The window shows at ready-to-show on a
  placeholder painted in the tinted `--surface-sunken`, before the
  workspace's status returns (`index.ts:158`, `App.tsx:897-909`), so an
  asynchronous read would flash the stock palette. The preload reads the
  settings synchronously, a second `sendSync` beside `copyRowsSync`
  (`preload/index.ts:106-119`), and `main.tsx` applies the colours, the
  text and spellcheck from it as it does today from `localStorage`
  (`main.tsx:25-34`).
- **One store per window** feeds `useAppearance`, `useTextSettings`,
  `useCalendarView` (its two synchronous reads included, `App.tsx:503`,
  `NavigationContext.tsx:398`), `spellcheck.ts`, `preview-sites.ts`,
  `keymap.ts` and `useSidebarSettings`: the boot read, then the broadcast
  every window takes on a change, then a re-read on focus for a sync's
  change. The `storage` listeners go; an unsaved draft in Appearance is
  kept as it is today (`useAppearance.ts:110`).
- **The keymap splits.** The global keys stay in `app-preferences.json`;
  every other binding is the workspace's. A workspace's action can't take a
  key a global action holds: Settings names who holds it, and Reset all
  leaves the global keys alone. Today a binding of ⌃⌥Space clears quick
  capture's key on the Mac (`keymap.ts:52-67`); after the split that would
  be one workspace changing every workspace.
- **Previews** are served from main's cache; read-ahead gains the
  broadcast the site answers have (`ipc/index.ts:316, 321-323`).
- **The Sidebar page** joins the settings channel and gains the
  cross-window broadcast it lacks today (`useSidebarSettings.ts:34-37`).
  `services/sidebar.ts` stops reading `sidebar.json`.
- **A workspace with no settings yet** (made in New workspace…, or a
  folder opened from elsewhere) starts from the open workspace's sections,
  copied in main as it opens (`workspace.ts:121-165`); at first run, with
  none open, from the defaults. The setup screens (Welcome, "Workspace
  not found", "Workspace already open") have no workspace, so they paint
  the defaults.
- **The old stores** are read by no path in the app. `preferences.ts`
  ignores the keys that moved, so its next write drops them.
  `localStorage`'s keys stay where they are, unread.

### The one-off script (answer 1)

Kept in the scratchpad, never in the repo, under the rule against product
code for dev-stage state. It copies the app's `Local Storage` folder,
reads the `aleph.*` keys from the copy with a throwaway Electron page on
the `file://` origin, reads `app-preferences.json` and evalspace's
`sidebar.json`, and merges them into `evalspace/.aleph/settings.json`
beside its name and emoji: accent hue 16, the text settings, Calendar,
spellcheck, 13 preview answers, the Mod+T binding and Recent's count of 10.
A dry run writes to a copy of the folder first. It runs after V2 is built
and before the V2 build first opens evalspace, since that build's first
write to `app-preferences.json` drops the previews and the keymap. Then
`sidebar.json` goes.

## Trash, graph positions, image widths

*Since EA4 (2026-10-22, `docs/plans/ea4-trash-from-the-index.md`) the trash's
copy is `.aleph/trash.org`, its rows as Org, which a rebuild loads with the
org file; `trash.json` is gone. Positions and widths stand as below.*

The index keeps each as its working copy, as now: about 200 queries read
the trash (`NOT IN trash`), and the graph and the figures read the other
two. `.aleph/` gets a durable copy of each.

- **Shapes**, sorted by key: `trash.json`, `{ "<block id>": trashedAt }`
  in ms; `graph-positions.json`, `{ "<node id>": [x, y] }` in whole
  pixels, a node id being a block id or `tag:<name>`; `image-widths.json`,
  `{ "<block id>": { "assets/<file>": px } }`. On evalspace: 54 trash
  entries (2.9 KB), 2,062 positions (about 100 KB), 7 widths.
- **The trash stays ids and times.** A trashed block's rows leave the index
  at the next open (`compactUnwritten`, `compact.ts:60-97`) and the Trash
  view reads each back from History as it lists (`trash-view.ts:147-188`),
  so the bundle carries the rows and `trash.json` the list.
- **A record** of each file's hash, as this Mac last wrote or read it, in
  a new table (migration v11), as `org_file_state` records the org file's.
- **At every open** (launch, switch, Rebuild Index, a live reload), per
  file:
  - its hash equals the record: the index stands, and the file is written
    if the index moved ahead (a crash after a change);
  - its hash differs, or there is no record (another Mac wrote it; a new
    Mac; a moved folder): the file wins, and for the trash this Mac's
    entries newer than its last write join it;
  - it is missing: the index stands and the file is written. This is how
    the first V2 open moves evalspace's, and the friend's, on any Mac, and
    how an evicted or deleted file comes back;
  - it is unreadable: the index stands, the failure is logged, and the next
    write replaces it.

  A rebuild seeds the reconciled state before the load, so the load's
  passes see the trash (`open-workspace.ts:176-269` carries the three
  tables through `LocalState` today). Reads at open are asynchronous: a
  file iCloud has evicted downloads when it is read.
- **Validation at open.** A trash entry whose block the file holds again
  (Emacs put it back) is dropped, as are anchors (`seed.ts:64`), ids that
  aren't UUIDs and numbers that aren't finite. A width whose block is in
  neither the index nor the trash is dropped. Positions stay as they are,
  for the graph's own prune (`graph.ts:491-497`).
- **Writes.** `trash.json` in `commit()` right after the org file
  (`workspace-session.ts:263`) and in `flush()`'s merge branch: every write
  to the trash ends in `requestOrgSync`, so this covers them all. Positions
  and widths on a debounce of their own, a second after the last change,
  signalled by temporary triggers as `org-writer.ts:123-152` signals the
  writer, and flushed in `flush()`, `close()` and before a reload. Before
  any write, a file whose hash has moved off the record is reconciled
  first. Empty trash also drops the widths of the blocks it drops
  (`trash-view.ts:278-316`).
- **`pnpm backlog`'s trash op** adds its entries to `trash.json` beside
  its write of the org file, so the running Aleph's reload lists them in
  the Trash; today such a row is in History alone
  (`scripts/backlog.ts:293-298`).

## History

- **`.aleph/history.bundle`**, a git bundle of the repo's refs: 2.9 MB at
  541 versions, written in about 0.2 s, about 1 KB more a version. Written
  at quit, at a workspace switch and every 30 minutes (a timer cleared when
  the session ends), skipped when the repo's head is the one last bundled.
  Built in the key's folder in app data, then renamed into `.aleph/`.
- **Quit's order** stays: the last save, the last commit, then the bundle,
  written synchronously (`workspace-history.ts` `close()`, `:234-239`),
  before the index and the lock close (`workspace-session.ts:650-672`).
- **At open** the bundle is read before the file is recorded as found
  (`workspace-session.ts:163-170`). With no repo, `init --bare
  --template= --initial-branch=main`, `gc.auto 0`, and a fetch of the
  bundle's `main`. With a repo that lacks the bundle's head (a new Mac's
  first open before the bundle had downloaded, two Macs): the bundle's line
  is fetched; `main` moves forward when the bundle's head descends from it,
  and a line that has diverged is kept under a ref of its own, which every
  later bundle carries. No bundle is ever written that drops the last one's
  head.
- **After a rebuild from the bundle**, a file whose blob differs from the
  head's records as an outside version (`open-workspace.ts:146`).
- **The adoption of a moved folder by its content goes**
  (`adoptMovedHistory` and `blobId`, `workspace-history.ts:86, 401-434`,
  and its call at `workspace-session.ts:157-162`): the bundle replaces it
  (`docs/plans/history.md`, Survival).

## A moved folder

App data stays keyed by the folder's path (`workspace-index.ts:26-28`). A
moved folder gets a new key: its index and vectors rebuild, and its
settings, trash, positions, widths and History come from `.aleph/`. The
activity log starts empty (answer 2). The old key's folder stays until it
leaves the recents, and the prune keeps its `history.git`, a spare copy.

V2 ends with evalspace moved into iCloud Drive, your step, after a V2 quit
has written the bundle. The recent at the old path then reads "Workspace
not found", and Open… takes the new one.

## Motion

None new. The colours and the text apply before the first paint, as they
do now.

## States

- Settings › Shortcuts: a key a global action holds shows which action
  holds it, in the conflict line the page already has.
- The setup screens paint the default colours.

## Tests

- `workspace-settings.test.ts`: each section validated, a nested default
  left unwritten, the cache cleared by a write, the open workspace's
  settings copied into a new folder.
- `services/sidebar.test.ts` on the settings file;
  `services/activity-log.test.ts` on the new preferences shape;
  `src/lib/keymap.test.ts` with the split and a global key refused;
  `SettingsPane.test.tsx` with the settings mocked over IPC.
- New `workspace-files.test.ts`: each shape read back; foreign,
  half-written, non-finite and non-UUID input; stable sorted text; the
  temporary file's rename; no write when nothing changed.
- `open-workspace.test.ts`: a case per row of the open's rules.
- `org-sync/kept-index.test.ts`: the full trash list, positions and widths
  compared, both opens reading one `.aleph/`.
- `history/trash-view.test.ts`: a fresh index beside a folder's
  `trash.json` lists, restores and empties.
- `workspace-history.test.ts` and `session-history.test.ts`: a repo
  rebuilt from a bundle gives the same versions and texts; no write when
  the head is unchanged; a bundle ahead of the repo is fetched, a diverged
  one kept; quit writes the bundle after the last commit.
- e2e: the settings specs seed through the settings file where they wrote
  `localStorage`; `settings-across-windows.spec.ts` adds Calendar,
  read-ahead and the Sidebar page; `trash-view.spec.ts`,
  `graph-drag.spec.ts`, `attachments.spec.ts` and `history.spec.ts`
  survive a relaunch with fresh app data, the folder alone carrying them.

## As built (2026-10-20)

Built by three agents at once, settings, the copies and History, each on
files of its own, then checked together. Where it departs from the plan
above:

- **Reads at open are synchronous**, as the org file's are: the open runs
  before the first window, synchronous from end to end, and the load's
  passes need the trash first. A file iCloud evicted downloads during the
  read.
- **The copies** (`electron/main/workspace-files.ts`, the record in
  migration v11, `aleph_file_state`). A missing file whose copy is empty
  makes no file; once one exists, an emptied copy writes `{}`, so an Empty
  trash reaches the other Macs. On a kept index, a trash list that changes
  for a block the index holds rebuilds it, since the load's passes read
  the trash (a linked block's stub in the Library, a value's target); every
  other change applies in place. Mid-session, a reconcile before a write
  keeps the index's word for the blocks it holds, so a reconcile never
  hides a row on screen nor brings back one held for undo. A file whose
  entries all fail to read is another file's, and unreadable. Positions
  are saved in whole pixels, so a kept index equals a rebuild from the
  file.
- **`pnpm backlog`** merges every row its ops put in the trash: a trash
  op's, a `remove` of a last place, and the template copies that go with
  them. When the list can't be read, it warns and leaves it.
- **History.** A diverged line is kept as `refs/kept/<commit>`, so two Macs
  reading each other's bundles name it alike. Measured on 541 versions: an
  open costs about 10 ms more, a quit with nothing new about 5 ms, a bundle
  15 ms on a packed repo and about 155 ms at 60 loose objects, and a repo
  rebuilt from the bundle 0.44 s, once. The half-hour timer lives in
  `WorkspaceHistory` and ends at its close. A bundle that can't be read in
  is never written over; each later write tries to read it in first.
- **Settings**: as built in `docs/plans/workspace-settings.md`, the second
  slice.

## Limits

- Two Macs with the workspace open at once: positions and widths are the
  last writer's. The trash never hides a live heading, but a race can
  leave an entry that only History brings back.
- On a new Mac, a block trashed after the last bundle has no version to
  read back, so the Trash leaves it out until Empty trash.
- The bundle keeps every version: about 40 to 70 MB after a year at
  today's rate, rewritten whole every 30 minutes.
- An evicted file reads as missing and is written again from the index,
  which iCloud can turn into a conflict copy. M1's spike checks how
  `.aleph/` syncs.
