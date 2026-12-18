# M2 — The phone's desktop half

Phase 2's third stage (`docs/roadmap.md`, M2), built ahead of M1's phone
half at the author's word (2026-10-20). M1 needs the Developer Program, and
this Mac has no signing identity, no iOS simulator runtime, and Xcode
27.1's license not yet accepted. M1's desktop half, the snapshot's size and
the time to write it, is measured below. Planned after V2
(`docs/plans/v2-self-contained-workspace.md`), whose `.aleph/` it writes
into.

Decided 2026-10-14 (the roadmap's Decide first): after each save the
desktop writes a snapshot of the graph into the synced folder, JSON written
whole, holding each node's outline with its placements resolved, its
labels, tags, fields and notes (8); the phone never reads the file format
(8); each capture is a file of its own, `captures/<id>.json`, holding a
`CaptureDraft` and the day it was made, deleted once filed (1); the desktop
files captures as they arrive, through the live-reload watcher (2); a
capture holds what quick capture's does: one row, with `#tags`, mentions, a
note and a task box (3).

**Your answers, 2026-10-20**:

1. The snapshot is written 10 s after the last save, at most 60 s after
   the first save it hasn't taken, and at quit. Ten minutes of typing with
   a pause every 15 s makes about 40 saves: about 20 MB of uploads, where
   one per save makes 82 MB. The phone runs up to a minute behind.
2. It carries every search node's results, so ✅ Tasks › Parked and the
   other 60 list on the phone what they list on the Mac.

**Your answer, 2026-10-21**, after the build: the quit waits for the
snapshot's searches, at most 2 s, with the app hidden at once; past that it
writes the last run's results. Built in the commit after M2's.

Settled in planning, from the mapping of 2026-10-20:

- The snapshot is `.aleph/snapshot.json`, built whole from the writer's
  model each time.
- Row text travels as runs the desktop has already read, from its tokenizer
  moved to `packages/shared`, since the phone never reads the file format.
  Of evalspace's 5,926 rows, 1,300 hold links, code or stamps; an Org reader
  in Swift would be a second copy of E1's rules.
- A filed capture keeps the capture's id as its row's `:ID:` and its time
  as `:CREATED:`, so a file that syncs twice files once, and the phone
  stops showing a capture as pending once the snapshot holds its id.
- A filed capture is a History version of its own, writer `phone`, and no
  undo step on the Mac, as quick capture's rows are none
  (`recorded-data-service.ts:638-640`). The roadmap's note that the undo
  stack sees one was written before W2 settled it.

## Measured (M1's desktop half)

On evalspace, read from its index: 5,926 blocks, 6,595 placements, 2,281
values, 40 tags, 229 days, 61 search nodes; the org file 1.99 MB. A
compact snapshot of it is about 2.06 MB, built in about 27 ms by SQL, and
about 5 ms to build, stringify and write in Node from the shape alone. The
search results' cost is measured in the stage.

**Measured in the stage** (2026-10-20, read-only, the file loaded into a
throwaway index): 5,940 nodes, every live block, 1,337 of them with runs;
1,666 lists holding 6,611 rows (170 clones, 59 references); 1,171 nodes
with fields; 61 search nodes, 43 with results, 1,932 results in all. The
snapshot is 2.78 MB: titles 0.81, runs 0.62, rows 0.31, the ids as keys
0.24, fields 0.22, times 0.17, results 0.08. A session's first build takes
159 ms, the next ones 42 to 47 ms on the main process, of which the
Library's orphans take about 28; the 61 queries take 405 to 486 ms in all,
one per turn of the event loop, the slowest 10.5 ms; stringify 6 to 7 ms
and the write 10 to 12 ms. Filing one capture under today takes 17.8 ms,
and its save's render 5.6 ms.

## The snapshot

Types first: `packages/shared/src/types/snapshot.ts`, the contract between
the two apps.

```ts
export interface GraphSnapshot {
  version: 1
  writtenAt: number
  orgSha256: string // the org file this was built from
  roots: { home: string; library: string; calendar: string; tags: string; pinned: string[] }
  days: Record<string, string> // '2026-10-20' to the day's id
  tags: Record<string, { id: string; color?: string; extends?: string[] }> // by name
  fields: Record<string, { name: string; type: PrimitiveType; multi: boolean }> // by definition id
  nodes: Record<string, SnapshotNode>
}

export interface SnapshotNode {
  title: string // plain text, for search and for a row with no markup
  runs?: SnapshotRun[] // only when the text has markup
  kind?: BlockKind
  note?: string
  task?: TaskState
  closedAt?: number
  created: number
  updated: number
  tags?: string[]
  aliases?: string[]
  fields?: Array<{ field: string; values: string[] }> // a reference's values are node ids
  rows?: Array<{ id: string; ref?: true; clone?: true }> // the children as the desktop lists them
  results?: string[] // a search node's results, in its order
  orphan?: true // a node the Library holds
}

export type SnapshotRun = { s: string; em?: Emphasis[] } & (
  | { t: 'text' }
  | { t: 'code' }
  | { t: 'link'; id: string }
  | { t: 'web'; href: string }
  | { t: 'file'; path: string }
)
```

- **Built whole** in `electron/main/org-sync/snapshot.ts` from P2's patched
  model (`currentData()`, `org-writer.ts:181`), which holds the rows, tags,
  child order, clones, notes, tasks and colours, with a read-only accessor
  for its field rows (`serialize-data.ts:142-147`); the Library's orphans
  (`library-filing.ts:394`), the Calendar's days
  (`calendar-blocks.ts:202`), a list's view order (`views.ts:319`), the
  clone rule (`placements.ts:283`) and the filled values
  (`filled-values.ts:12`). The writer's trigger tables are drained at each
  save and derived flags reach past its dirty set, so an incremental
  snapshot would need a second tracker; a whole one costs milliseconds.
- **Search results** run for every search node at each snapshot
  (`executeSearchQuery`, `search.ts:985`), after the build, off the save
  path; clauses by meaning use the vectors the Mac already holds.
- **Left out**: the Trash and trashed rows, graph positions, image widths,
  activity, and the views' configuration beyond the order it gives.
- **Written whole** to `.aleph/snapshot.json` through a temporary file
  renamed over it, as `.aleph/`'s other files are.

## When it's written (answer 1)

- 10 s after the last save, at most 60 s after the first save the snapshot
  hasn't taken, and at quit, in the session's flush.
- After a live reload, and at open when the snapshot's `orgSha256` isn't
  the index's record of the file (an edit in Emacs while Aleph was closed).
- The writer's timers belong to the session and end with it.

## The capture filer

- **The file**: `captures/<id>.json`, `{ version: 1, day: '2026-10-20',
  draft: CaptureDraft }`, the `PhoneCapture` type with `isPhoneCapture` in
  `packages/shared/src/types/capture.ts`, the id being the draft's.
- **Intake** (`electron/main/phone-captures.ts`), started beside LR1's
  watch (`workspace-session.ts:498-529`), which watches the org file alone:
  a watch on `captures/`, and the 5 s poll reads the folder too. A file
  waits 300 ms to settle and is read asynchronously, since an iCloud file
  downloads when it is read and a synchronous read would block the main
  process. One that doesn't parse waits for the next pass, as a half-synced
  file does; one that never parses stays where it is, logged, and is never
  deleted.
- **Filing**: `fileCapture(ctx, draft, { day, id, createdAt })` in
  `services/quick-capture.ts`, the function Mac quick capture already
  files through, given the day: `getOrCreateDate` makes a missing day in
  date order (`blocks.ts:3531`), and the row goes at the end of its day.
  `createBlock` gains `id` and `created` options (`blocks.ts:1391-1458`).
  A capture whose id is already a block, live or trashed, files nothing.
- **Order**: by `createdAt`; at open, everything waiting is filed.
- **Save, commit, delete**: before filing, what is pending is saved and
  committed; the filing's own save records a version with writer `phone`
  (`shared/types/history.ts`); each capture's file is deleted in `commit()`
  after the org file is written. A crash between the two leaves the file,
  which files nothing the next time, its id being taken.
- **In the windows** a filed capture arrives as a row from another window
  does (`graph-changed.ts:11-13`): no undo step, History its undo. The
  filer reads the session's context at each call, since a reload replaces
  it (`workspace-session.ts:435, 444`).
- **Mentions** in a phone's draft are by id. Whether the phone can name a
  node that doesn't exist yet is M4's question.

## Motion

None new. A filed capture arrives as U3b's arrivals do.

## Tests

- New `org-sync/snapshot.test.ts`: after edits through the services, the
  snapshot equals one built from a fresh load of the written file, the
  kept-index pattern, over clones, references, the Library's orphans, days,
  fields and a search node's results; runs for a row with a link, code and
  emphasis.
- `services/quick-capture.test.ts`: a past day made in date order; the id
  and the time kept; the same capture filed twice lands once.
- New `phone-captures.test.ts`: a file deleted only after the save that
  carries it; half-written JSON waits; an unparseable file stays; a
  capture, an unsaved edit and an outside edit all survive; a snapshot
  write reloads nothing.
- `history/session-history.test.ts`: a filed capture is a version of its
  own, writer `phone`.
- `isPhoneCapture` in the shared package's tests.
- e2e, a new `phone-capture.spec.ts`: a file put in `captures/` shows under
  its day with no reload, and the snapshot holds it.

## As built (2026-10-20)

Built by two agents at once, the snapshot and the filer, then checked
together. Where it departs from the plan above:

- **The snapshot** (`electron/main/org-sync/snapshot.ts`, the contract in
  `packages/shared/src/types/snapshot.ts`). A node is reached by walking
  from the root, with every field's definition and the values of the nodes
  reached; what the last save left out of the file (`org_unwritten`) is
  left out, so the snapshot equals one built from a fresh load, which its
  test holds. Fields come from one query on the filled rule
  (`VALUE_IS_FILLED_SQL`), and a key no definition names reads as
  `key:<key>`, text and multi, as a block's properties do. Times are
  floored to the minute, the file's precision. A code block is one code
  run. The clone rule runs only on the rows that can be clones, and each
  row's text read is kept between builds.
- **The text reader** moved to `packages/shared/src/row-text.ts`
  (`linkPieces`, `contentPieces`, `blockTitleText` and their kin);
  `render-links.ts` reads through it.
- **When it's written** (`SnapshotWriter`): it also waits for a save on its
  way, and a save during a run starts the next. At quit the app hides, and
  the quit waits for the searches to run again on its save
  (`SnapshotWriter.finish`, `SNAPSHOT_QUIT_WAIT_MS`, your answer of
  2026-10-21), through the session's `quit`, which `before-quit` holds the
  quit for once; a second Cmd+Q waits for the first. Past the wait, and at
  a switch, the snapshot carries the last run's results and names the file
  they ran on (`resultsSha256`), and the next open runs them again.
- **The filer** (`electron/main/phone-captures.ts`): any `.json` in
  `captures/` is filed by its draft's id, so a sync's conflict copy lands
  once; a file a pass can't read twice unchanged is logged once and stays.
  A file changed outside Aleph loads first, through LR1's reload, which
  starts the intake again. Tags take Org's form (`canonicalTagName`). The
  windows hear the filing as a write from another window. History's
  version reads "Captured on the phone: N blocks", its writer labelled
  "the phone". The first capture after the phone makes `captures/` waits
  for the 5 s poll, since LR1's watch reads only the org file's name.
- **The dirty mark** a write defers to the next turn is skipped when a save
  has written the change since, as a filing saves at once.
- **The case that a snapshot write reloads nothing** is in
  `live-reload.test.ts`, beside Aleph's own saves, where the reload
  listener is.

## Limits

- At a switch, and at a quit whose searches take longer than 2 s, the
  search results are the last run's, up to a minute old; the next open runs
  them again.
- A logout or a shutdown while the quit waits is untested.
- Each snapshot holds the main process for about 45 to 65 ms, the queries
  spread over turns of the event loop.
- The phone should write its capture's id in lowercase, as Aleph's ids
  are (M4).
- Written whole, the snapshot reaches about 35 MB at P2's 100,000 blocks;
  shards would start from the writer's dirty set (`org-writer.ts:229`).
- The phone sees edits up to a minute late, and an edit made in Emacs
  while Aleph is closed once Aleph opens (8).
- Each write uploads the whole snapshot to iCloud, beside the org file's
  own upload per save. M1 checks whether the temporary file uploads too.
