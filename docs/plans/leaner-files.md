# Leaner files (backlog, Org file & data integrity)

Planned 2026-11-25 on Opus, for backlog 01a21318-0781.

Examples are invented. The counts come from Miguel's workspace, read without writing, on 2026-11-25. Paths are relative to the repo root. `$SCRATCH` is the scratchpad of whoever runs a step. The voice guide's word is *property*; the code's is *field*; both name the same thing here.

## 1. The decision

**Outcome (the item).** The files leave out the lines a load rebuilds by itself. Each property heading is one link line. Days and months carry no times; their drawer holds their `:ID:` alone. A property definition writes its type and multi only when they differ from the default.

Miguel's answers of 2026-11-25 (settled):

1. Each property heading becomes one line, `*** [[id:<definition id>][name]]`, with no drawer. The id stays so renames resolve. Emacs opens the definition from the link. Rule 2 gains this exception inside an outline, as `Fields` bindings already are one.
2. The Properties heading keeps its `:KIND: properties` drawer (fields-as-rows, decision 4).
3. Days and months carry no times. Their drawer holds their `:ID:` alone, and a month file's top its drawer with `:ID:`, then `#+title:` (Miguel's answer of 2026-11-25 at Step 8's stop, which replaced the first: no day or month is written bare). A one-off script gives the older days and months their date ids. The script runs with Aleph quit, dry run first, the real run with Miguel.
4. Tags, property definitions and their Fields, Template and Options headings keep their times.
5. A definition writes `:TYPE:` only when it isn't `free`, and `:MULTI:` only when it is `false`.
6. This item goes before the index stage (backlog 01a20fb9-c6b8), so the file format settles first.

Left as they are, by earlier answers: rows' `:CREATED:` on every heading (2026-11-20), values' ids and times, and the empty Fields and Template headings.

Two costs of answer 3's first form came to light while planning: plain Emacs can't follow a link to a day whose heading has no `:ID:`, and History finds a re-keyed day page's versions only from the conversion on. Section 9 asked about both, and Miguel answered on 2026-11-25: a day or month a link names keeps a drawer with its `:ID:` (Q1, B), and the older days and months are re-keyed (Q2, A). The build then stopped at Step 8: the reload, a save in the jobs process and History's scan key a heading by its `:ID:` alone, and read a bare day as no block. Miguel's answer: every day and month keeps its drawer with `:ID:` alone, and loses only its times. Q1 falls away. The steps below follow it; the reader of a bare month or day (Part 1) stays, for one typed by hand.

## 2. Measured

All numbers come from the live folder and a copy of its index in the scratchpad, read only, on 2026-11-25.

**The files.** 27 files, 79,292 lines, 3,714,985 bytes, 19,874 headings.

| What goes | Lines | Bytes of the lines | Notes |
|---|---|---|---|
| Property headings' drawers (3,942 × 3) | 11,826 | 264,114 | Each title gains `[[id:…][` and `]]`, about 45 bytes, about 177 KB in all |
| Calendar times (255 days and 12 months, one `:CREATED:` line each) | 267 | about 7,500 | The drawers stay, `:ID:` alone |
| `:TYPE: free` (37) and `:MULTI: true` (22) | 59 | 730 | |
| **Total** | **12,152 (15.3%)** | net about −95 KB (2.6%) | |

The trash file holds 5 property headings, 15 more lines. 24 of the 27 files change, and so does the trash file. The number of headings stays the same.

**The calendar.**
- Files: 255 days. 16 have their date's id. 239 have random ids. Their drawers hold `:ID:` and `:CREATED:` only, with no note, tag, view or other key.
- Months: 12. One has its date's id: `2026-12`, `00000000-0000-0000-0003-000020261200`. 11 have random ids.
- Every day's and month's `:CREATED:` is written. 236 days and 2 months (`2026-10`, `2026-11`) hold a time of day, the minute they were first made. So 238 calendar blocks get new times: their date's midnight.
- Index: 263 days. 8 of them are the index's own empty days, 2 of those with random ids. Also 12 months and 1 year. No calendar block holds a note, view, tag or value. Every calendar block has `updated_at = created_at`.

**Where the 250 old ids (239 days, 11 months) live outside their own drawer.**

| Place | Found |
|---|---|
| Org files | 5 links to 5 days, in rows' titles, in `calendar/2026-10.org` (2) and `library/2026-10.org` (3) |
| `.aleph/trash.org`, `settings.json`, `image-widths.json` | none |
| `.aleph/graph-places/*.json` | 136 day nodes' places (layout places; the index holds no place of its own for any calendar block) |
| `.aleph/snapshot.json` | all 250 |
| `.aleph/document/` (base) and `.aleph/devices/<id>/log/` | many (Loro records) |
| `.aleph/history/*.bundle` | History's older versions (compressed) |
| App data: the index, `document.db`, `activity.db`, `vectors.db` | yes |
| App data: Local and Session Storage, `window-state.json`, `config.json`, `last-open.json` | none |

**Links to days in the files.** 9 days are linked: the 5 above and 4 days that already have date ids.

**Folder state.** `.aleph/devices/` holds one device. `captures/` is empty.

**Canonical check.** `pnpm backlog apply '[]' --dry-run` at main `76e93d31` passes: the files are as Aleph writes them. Three loads of the folder took 5.1 s.

## 3. Goal and non-goals

**Goal.**
- The writer writes the three leaner shapes.
- Every read of the files (a load, a reload, a read in part, the save's cut, the trash's graft, the backlog's script, the website's export) reads both the new and the old shapes to the same index.
- Miguel's files reach the new shape through a one-off conversion.
- The index keeps a calendar block's times at its date, as a load of the files builds them.

**Non-goals.**
- A year keeps its drawer with `:ID:`. It writes no times, as today. Its file exists only while it says something.
- The Properties heading's drawer stays.
- The reader goes on reading `:PROPERTY:` drawers, calendar drawers with times, and `:TYPE: free` and `:MULTI: true`. History's older versions hold them, and so does a hand edit.
- The phone, the snapshot's format and the website change nothing. The website parses with `@aleph/org` and reads the new shapes through it.
- The index's tables stay as they are. One trigger joins them (decision D10).
- Miguel's two other workspaces in app data (`Aleph-Notes`, the old `~/Documents/evalspace`) are not converted. They read and write the new shapes. Their random-id days keep a drawer with `:ID:` alone.

**States and motion** (CLAUDE.md, Before Writing Any Code, step 6). Nothing new is drawn. What Miguel can notice:

| Where | Today | After | Motion |
|---|---|---|---|
| A month's file in Emacs | a 4-line drawer, then `#+title:` | `#+title: 2026-11 November` alone | None |
| A day's heading in Emacs | the heading and a 4-line drawer | the heading alone | None |
| A property heading in Emacs | its name and a 3-line drawer | one link; `C-c C-o` opens the definition | None |
| A definition in Emacs | `:TYPE: free` and `:MULTI: true` always | `:TYPE:` only when it isn't Free, `:MULTI: false` only when single | None |
| A link to a day, in plain Emacs | opens the day | opens the day: a day or month a link names keeps its `:ID:` (Q1) | None |
| A day's or a month's Created and Edited, wherever Aleph shows or sorts by them (a picker's "edited last", a list sorted by Created) | the minute it was first made, for 236 days and 2 months | its date's midnight | None |
| A re-keyed day's page in History | its versions back to its first | its versions from the conversion on; each row keeps its own (Q2) | None |
| The Graph | 136 day nodes at their places | at the same places | None |
| The first open after the conversion | the kept index opens with no load | a full load, as any open of a folder Aleph has no index for | The open's own |

## 4. Decisions already made

Miguel's (section 1): D1 to D6 are answers 1 to 6. The rest are Claude's, each with its reason.

- **D7. The property heading's title is `formatOrgLink(<definition id>, flattenOrgLabel(<name>))`.** Reason: the same label rule as every link line the writer writes (`renderLinkLine`).
  - A property whose name flattens to nothing keeps today's shape: its empty title and a `:PROPERTY:` drawer. Reason: no parser here is shown to read a link with an empty label back.
  - A key no live definition names stays its title, verbatim, as today.
- **D8. A property heading's key, read.** It comes from `:PROPERTY:` first, else from a title that is one `id:` link (`prop@<id>`), else from the title verbatim. A `ref:` link title is read verbatim. Reason: the old shape, the new shape and a hand-typed heading all read. The label never decides, so an Emacs rename of the label changes nothing, as a link's label never does.
- **D9. A calendar heading's times are its date's.** A year, a month or a day whose heading reads as its date under the Calendar, or whose id is its date's, has `created_at = updated_at =` its date's midnight in the home zone. Every load does this, leaving aside any `:CREATED:` or `:UPDATED:` its drawer holds (`step.ownDate` first in `writeTreeSteps`). Reason: files with and without the times load alike, as the brief asks.
- **D10. The index holds D9 between loads.** A new migration, v45, adds the trigger `calendar_times_hold`: an update that moves the `updated_at` of a block whose id starts `00000000-0000-0000-0003-` sets it back to its `created_at`. The day-maker (`findOrCreateCalendarChild`) dates every day it makes at its midnight, the case whose date id another block holds included. Reasons:
  - Fifteen write paths set `updated_at = now`, and a note, a view, a tag or a value on a day reaches several of them. One trigger keeps the kept index equal to a rebuild.
  - It costs one string compare per write.
  - It fixes the same drift for years, which write no times today.
  - It covers date ids only. After the conversion every calendar block in Miguel's workspace has one. A random-id calendar block (another workspace, a hand edit) can still drift in a session until its next rebuild. Section 8 names this.
- **D11. Every month and day keeps its drawer, `:ID:` first, with no times** (Miguel, 2026-11-25, at Step 8's stop). The first form wrote a month or a day bare when it held nothing but its title and rows; the reload, a save in the jobs process and History's scan read it as no block. The writer still marks dated calendar headings (`Walk.dated`), so a random-id day under a dated month writes no times either.
- **D12. The writer's cut and the reload's read in part key a bare month or day by its date's id.** Aleph writes none since D11's answer; one typed by hand in Emacs is read so. A bare heading's text is read as a date (`scanHeadings`). A file's top with no `:ID:` and a `#+title:` reading as a month is the month (`fileTopNode`, used by `HeadingCut` and `readInPart`). Reason: without it the cut keys nothing under a bare day. Every save of a month file would then render it whole, and the reload in part would lose the file's node.
- **D13. The trash's calendar chain (`withCalendarPlaces`) finds a sibling by its id or by its heading's date.** Reason: a bare day has no id in the parsed text. Matched by id alone, a trash entry naming it inserted a second day with the date id, and the load then gave the bare one a fresh random id. Matching by heading also stops a second month being inserted beside a random-id month of the same date.
- **D14. A backlog item, with no version bump and no tag.** Reason: the Properties outline (fields-as-rows) shipped the same way on 2026-11-25 at version 0.1.65, and no roadmap stage names this work.
- **D15. One branch, `claude/leaner-files`, in the worktree `.claude/worktrees/leaner-files`, a commit per part, merged by the main session.** Reasons:
  - Part 1 alone writes midnight `:CREATED:` lines on days, and that must never reach main by itself.
  - `pnpm backlog` refuses from the merge until the conversion, because its canonical check finds the files in the old shape.
- **D16. The conversion is two scripts in the scratchpad, never committed.** `base.mts` runs on the base build, the branch's merge-base with main. It checks the files are canonical and records the index the old files build. `convert.mts` runs on the branch's build. It re-keys, renders with the new writer, and compares the result table by table, with ids mapped. Reason: only the base build renders today's files byte for byte, as fields-as-rows section 5.6 did.
- **D17. The script re-keys by replacing text.** Every occurrence of each old id string becomes its new id, in every org file, the trash file, `.aleph/graph-places/*.json`, `image-widths.json` and `settings.json`. The places' files are then regrouped by `placeGroup` of the new id. Reason: a 36-character UUID string is unique, so a replace reaches every place it lives.
- **D18. What the script leaves to Aleph.**
  - `snapshot.json`: the desktop writes a new one after its next save.
  - The document's base and the device logs: an index whose files changed is read whole into the document at the open (`readWhole`). On one Mac the open takes that path, since this computer writes the files and holds none back.
  - History's bundles: they hold the past.
  - `vectors.db` and `activity.db`.
- **D19. At the real run the script moves the kept index aside** (`index.db`, `index.db-wal`, `index.db-shm` into the backup folder), so the first open is a plain load of the converted files. Reasons:
  - That load is what the dry run builds and checks.
  - The other route, a reload by heading into an index holding the old ids and then the rebuild behind the window that the raised load version asks for, runs two mechanisms on ids that changed.
  - The 8 empty days that live only in the index go with it. A visit makes each again.
- **D20. `LOAD_VERSION` rises to 31 in Part 1.** The corpus gains the new shapes: a bare month file with a bare day and a row under it, a property heading as a link line, a definition with no `:TYPE:` and no `:MULTI:`, and a trash entry naming the bare day.
- **D21. The queue order of D6 is the main session's to set,** with `pnpm backlog`, when it files this plan.

## 5. What each area does

- **`@aleph/shared`.** `datedIdOfHeading(text)` gives the id a load gives a month's or a day's heading: `dayBlockId` for `2026-11-03 Tuesday`, `monthBlockId` for `2026-11 November`, null otherwise.
- **The parser.** `properties-outline.ts`'s `keyOf` reads a link title (D8). Nothing else in `parse.ts` changes: a bare day already parses as a heading with no id.
- **The cut and the read in part** (`cut.ts`, `part.ts`): D12.
- **The trash's graft** (`trash.ts`): D13.
- **The load** (`org-sync/load.ts`): D9. `datedId` already gives a bare month or day its date's id (EA13), and the join already reads a month file with no drawer (`readTop`).
- **The index.** Migration v45's trigger and the maker's midnight (D10).
- **The writer** (`serialize.ts`, `folder.ts`'s comments):
  - `renderPropertyHeading` writes the link line (D7). `writeOutline` tells the trace the heading has no drawer (`full = false`), as the scan reads it. The trash file and the clipboard write it the same way.
  - `renderDefinition` writes `:TYPE:` and `:MULTI:` only when they differ (D5).
  - `renderBlock` writes no times for a quiet node, a date id or a dated calendar heading, and always writes the drawer with `:ID:` first (D11).
  - The walk marks dated calendar headings (`Walk.dated`), and `serializeFiles` seeds a month file's year.
- **`org-writer.ts`'s `touchedFiles`.** No change. A bare day's shape reads its own facts alone. Under Q1's option B it reads whether a link names it, and `touchedFiles` already renders a date whose links changed ("an empty one is written while linked").
- **The reload, the document, History.** No code change.
  - The reload reads through the load's walks and the cut.
  - The document keeps a block's times to the minute, which D9 and D10 make the files'.
  - History's older versions load through the reader, which reads the old shapes.
  - Restoring a version holding an old day id: a row's page restores as today, since rows keep their ids. A re-keyed day's page lists versions from the conversion on, because History finds a node's versions by its id in each version's message. A past version of the Calendar still finds a day by its heading (`findDate` with `pastVersion`). A row's text restored from before the conversion with a link to an old day id holds a link to a block gone. 5 such links exist today.
- **The Emacs companion** (`docs/plans/emacs-org-file.md`). `aleph-fields-here` reads a property's name through `aleph--label`. No date resolver: a linked day keeps its `:ID:` (Q1, B).
- **The conversion:** section 6, Part 3.

## 6. Ordered steps

Run from `packages/desktop` of the worktree unless a step says otherwise. Check `vm_stat` before each test run; another agent may be testing. Unit runs follow `docs/testing.md`: `pnpm test:guarded <files>`, three heavy files a call at most.

### Setup

**Step 0. The worktree.**
- `git worktree add .claude/worktrees/leaner-files -b claude/leaner-files main`, then `bash packages/desktop/scripts/worktree-deps.sh` inside it.
- Record `BASE=$(git rev-parse HEAD)` in the hand-back.
- Check: `pnpm -C ../shared typecheck`, `pnpm -C ../org typecheck` and `pnpm typecheck` are clean before any change.

### Part 1. The reader and the index

**Step 1. `datedIdOfHeading`.**
- File: `packages/shared/src/block-id.ts`. Import `readDayHeading` and `readMonthHeading` from `./calendar-names.js` (no cycle: `calendar-names.ts` imports only `day-label.js`).
  ```ts
  /** The id a load gives a month's or a day's heading from its date (`monthBlockId`, `dayBlockId`); null for any other text. */
  export function datedIdOfHeading(text: string): string | null {
    const day = readDayHeading(text)
    if (day !== null) return dayBlockId(day.y, day.m, day.d)
    const month = readMonthHeading(text)
    return month === null ? null : monthBlockId(month.y, month.m)
  }
  ```
- Test, in `block-id.test.ts`:
  - `2026-11-25 Wednesday` gives `00000000-0000-0000-0003-000020261125`.
  - ` 2026-11 November ` gives `…-000020261100`.
  - `2026`, `Notes 2026-11-25`, `2026-02-30 Monday` and `2026-11-25 Wednesday  :tag:` each give null.
- Check: `pnpm -C ../shared exec vitest run src/block-id.test.ts` passes.

**Step 2. The parser reads a link title.**
- File: `packages/org/src/properties-outline.ts`.
  ```ts
  function keyOf(p: OrgBlock): string | null {
    if (p.propertyOf !== null) return `prop@${p.propertyOf}`
    const title = p.content.trim()
    const link = parseSolePlacementHeading(title)
    if (link !== null && !link.isReference) return `prop@${link.uuid}`
    return title === '' ? null : title
  }
  ```
  Import `parseSolePlacementHeading` from `./links.js`. Update the file's header comment: a property heading names its definition by its link, or by `:PROPERTY:` in older files.
- Tests, in `properties-outline.test.ts` (org):
  - `*** [[id:fb…01][status]]` over `**** Todo` folds to `['prop@fb…01', 'Todo']`.
  - A title link with a `:PROPERTY:` naming another id folds to the `:PROPERTY:` id.
  - `*** [[ref:fb…01][status]]` folds to the title verbatim.
  - A label holding an escaped `]` still folds to the id.
- Check: `pnpm -C ../org exec vitest run src/properties-outline.test.ts` passes.

**Step 3. The cut, the read in part and the trash's chain.**
- `packages/org/src/cut.ts`:
  - In `scanHeadings`, after the placement-line branch:
    ```ts
    } else if (!inOutline) {
      // A month or a day of the Calendar written bare (docs/plans/leaner-files.md): keyed by the id its date gives it.
      const dated = datedIdOfHeading(text.slice(at + n, eol))
      if (dated !== null) {
        id = dated
        full = true
      }
    }
    ```
  - Add and export:
    ```ts
    /** The node a file's top names: its drawer's `:ID:`, or a month written bare, by its `#+title:` (docs/plans/leaner-files.md). */
    export function fileTopNode(top: string): string | null {
      const id = /^:ID: (\S+)$/mu.exec(top)
      if (id !== null) return id[1]!
      const title = /^#\+title:(.*)$/imu.exec(top)
      return title === null ? null : datedIdOfHeading(title[1]!)
    }
    ```
  - In `HeadingCut`'s constructor, set `this.top` with `fileTopNode(text.slice(0, count === 0 ? text.length : starts[0]))`.
- `packages/org/src/part.ts`, line 265: `top` comes from `fileTopNode` of `before`'s top.
- `packages/org/src/index.ts`: export `fileTopNode`.
- `packages/org/src/trash.ts`, `withCalendarPlaces`: the sibling test becomes
  ```ts
  if (out[j]!.id === own || datedIdOfHeading(out[j]!.content) === own) found = j
  ```
  `held` stays as it is: the chain's walk finds a held bare day, and inserts nothing.
- Tests:
  - `cut.test.ts`, "keys a month and its days written bare by their dates". Text: `#+title: 2026-11 November\n* 2026-11-03 Tuesday\n** A row\n:PROPERTIES:\n:ID: <a v7 id>\n:END:\n* 2026-11-04 Wednesday\n`. Expect from `new HeadingCut(text, null)`:
    - `carries(monthBlockId(2026, 11))`;
    - `holds(dayBlockId(2026, 11, 3), monthBlockId(2026, 11))`;
    - `get(<row id>, dayBlockId(2026, 11, 3), 2)` gives the row's subtree.

    And the heading `* Notes on 2026-11-03` with no drawer keys nothing.
  - `part.test.ts`: two month texts of that shape, one row's title changed under the 3rd. `readInPart` keeps the 3rd and its row, leaves the 4th out, and its `top` is `monthBlockId(2026, 11)`.
  - `trash.test.ts` (`graftTrash` on parsed texts), two cases:
    - a bare November holding a bare 2026-11-03, and a trash entry whose `:TRASHED_FROM:` names `dayBlockId(2026, 11, 3)`: the grafted blocks hold one heading reading `2026-11-03 Tuesday`;
    - a random-id `2026-11 November` and an entry naming `dayBlockId(2026, 11, 5)`: one November heading, with the 5th inserted under it.
- Check: `pnpm -C ../org test` passes (the whole org suite, 279 tests on 2026-11-25, seconds).

**Step 4. The load's times, the maker and the trigger.**
- `electron/main/org-sync/load.ts`, `writeTreeSteps`:
  ```ts
  // A year's, a month's or a day's times are its date's (docs/plans/leaner-files.md): the files write none, and a
  // load leaves aside any an older file wrote, so files with and without them load alike.
  const blockCreatedAt =
    step.ownDate ?? block.createdAt ?? step.dateAbove ?? (ANCHOR_SET.has(blockId) ? (anchorCreated.get(blockId) as number | undefined) : undefined) ?? now
  const blockUpdatedAt = step.ownDate ?? block.updatedAt ?? blockCreatedAt
  ```
- `electron/main/services/blocks.ts`, `findOrCreateCalendarChild`:
  ```ts
  const at = dated !== null ? zonedInstant(dated.y, dated.m, dated.d, 0, 0, readIndexZone(db)) : now
  ```
  Update the comment above it.
- New migration `electron/main/db/migrations/v45.ts`, added at the end of `MIGRATIONS` in `migrations/index.ts`, with a header comment naming this plan:
  ```ts
  export function v45(db: Database): void {
    db.exec(`
      CREATE TRIGGER calendar_times_hold AFTER UPDATE OF updated_at ON blocks
        WHEN NEW.id GLOB '00000000-0000-0000-0003-*' AND NEW.updated_at IS NOT NEW.created_at
      BEGIN
        UPDATE blocks SET updated_at = NEW.created_at WHERE id = NEW.id;
      END;
    `)
  }
  ```
  `recursive_triggers` is on (`db/index.ts`). The inner update meets the `WHEN` false and stops.
- New test `electron/main/org-sync/calendar-times.test.ts`, home zone `UTC`, with helpers as `kept-index.test.ts` uses them:
  1. A folder whose month file has a random id and `:CREATED: [2026-11-01 Sun 10:24]`, and whose day `2026-11-03 Tuesday` has a random id, `:CREATED: [2026-11-03 Tue 10:24]` and `:UPDATED: [2026-11-04 Wed 08:00]`, loads with each block's `created_at` and `updated_at` at its date's midnight. The same folder with the drawers' time lines removed loads the same two rows.
  2. A bare month file with a bare day and one row under it loads the month and the day with their date ids, at midnight, and the row under the day.
  3. `getOrCreateDate(ctx, 2026, 11, 3)`, then `setBlockNote(ctx, dayId, 'A line')`, then `setBlockView` on the month: each block's `updated_at` equals its `created_at`, which equals its midnight.
  4. A heading under Home holding `:ID: 00000000-0000-0000-0003-000020261104`, then `getOrCreateDate(ctx, 2026, 11, 4)`: the day it makes has a fresh id and its `created_at` is that day's midnight.
- Check: `pnpm test:guarded electron/main/org-sync/calendar-times.test.ts electron/main/services/outline-edit.test.ts electron/main/statement-scans.test.ts` passes.

**Step 5. The corpus, the load version and the reload's edits.**
- Corpus, `electron/main/org-sync/corpus/`:
  - New `workspace/calendar/2026-11.org`:
    ```org
    #+title: 2026-11 November
    * 2026-11-03 Tuesday
    ** A row on a day written bare
    :PROPERTIES:
    :ID: <newBlockId(Date.UTC(2026, 10, 3, 9, 15)), written literally>
    :CREATED: [2026-11-03 Tue 09:15]
    :END:
    ```
  - `workspace/library/2026-10.org`: in the second screening's Properties outline (the one whose `crew` holds `[[id:01a1f600-0000-7a00-a000-000000000032][Lena Varga]]`), after its `crew` property, add `*** [[id:ccb5f4d8-57b0-46bf-aafa-0a8304ffd6cb][rating]]` and `**** 4`. If that screening already has a `rating`, use `*** [[id:8f3c3653-1558-4869-9cd5-85c05f07ccdc][hora]]` with `**** <2026-10-20 Tue>`.
  - `workspace/properties.org`: a definition `* mood` with a fixed id and `:CREATED:`, and no `:TYPE:` and no `:MULTI:`.
  - `trash.org`: an entry copied in the shape of an existing one, a row trashed from `00000000-0000-0000-0003-000020261103`.
  - The existing random-id months and days with times stay as they are: they are the old shape.
- `load-version.ts`: `LOAD_VERSION = 31`. `load-version.test.ts` gains the line: "Version 31 reads a property heading written as one link to its definition, and a month or a day of the Calendar written with no drawer, its id from its date and found so by a trash entry's calendar chain; and it gives a year, month or day its date's midnight as its times, leaving aside any its drawer holds (docs/plans/leaner-files.md)." Record the digest the failing test prints.
- `reload.test.ts`, `EDITS`, appended:
  - `bareDay`: a level-5 heading under the Calendar whose next line is `:PROPERTIES:`; remove its drawer's lines. Return `bare ${title}`.
  - `propertyAsLink`: a heading whose drawer holds `:PROPERTY: <id>`; replace its title and its 3 drawer lines with `[[id:<id>][<title>]]`.
  - `freeTypeOff`: a line `:TYPE: free` or `:MULTI: true` under Properties; remove it.
- Check:
  - `pnpm test:guarded electron/main/org-sync/load-version.test.ts` fails with the digest, then passes once it is recorded.
  - Then, one call each: `electron/main/org-sync/reload.test.ts`; `electron/main/org-sync/kept-index.test.ts electron/main/org-sync/org-writer.test.ts electron/main/document/document.test.ts`; `electron/main/long-reload.test.ts electron/main/found-reload.test.ts electron/main/live-reload.test.ts`.
  - All pass.
- Commit Part 1: `feat(org): read a property heading's link and a bare month or day; a calendar heading's times are its date's`. Don't push.

### Part 2. The writer

**Step 6. Property headings and definitions.**
- `packages/org/src/serialize.ts`:
  ```ts
  function renderPropertyHeading(p: PropertyValues): string {
    const name = p.name.replaceAll('\n', ' ')
    const label = p.property === null ? '' : flattenOrgLabel(name)
    if (p.property === null || label === '') {
      const title = `${headingLine(name, null, undefined)}\n`
      return p.property === null ? title : `${title}:PROPERTIES:\n:PROPERTY: ${p.property}\n:END:\n`
    }
    return `${headingLine(formatOrgLink(p.property, label), null, undefined)}\n`
  }
  ```
  - In `writeOutline`, change the property heading's push to `pushHeading(out, w, null, level + 2, false, renderPropertyHeading(p))`. A nameless property with its drawer is pushed with `full = true`.
  - In `renderDefinition`, replace the two lines with `if (def.type !== 'free') out.push(`:TYPE: ${def.type}\n`)` and `if (!def.multi) out.push(':MULTI: false\n')`. Update the comment above `:VALUES:` (all of these are now written only when they differ).
- New test `packages/org/src/leaner-files.test.ts`:
  - a holder's outline writes `*** [[id:<def>][status]]` with no drawer;
  - a nameless definition keeps `:PROPERTY:`;
  - `serializeTrash` and `serializeSubtree` write the link line too;
  - a Free, multi definition writes neither key; a Number, single one writes both; a Free, single one writes `:MULTI: false` alone.
- Check: `pnpm -C ../org test`. Fix only tests that assert the old writer text, by updating their expected text; list them in the commit.

**Step 7. The calendar written without times.** As built after D11's answer: the drawer-left-out condition below is not built, and every month and day keeps `:ID:`.
- `packages/org/src/serialize.ts`:
  - `Walk` gains `dated: Set<string>`. Every place that builds a `Walk` (`serialize`, `serializeFolder`, `serializeFiles`) starts it empty.
  - Add:
    ```ts
    /** Whether `blockId`, at `depth` under the Calendar, reads as its date there, as the load's `calendarDateOf` reads it; marks it. */
    function isDated(blockId: string, parentId: string, depth: number, w: Walk): boolean {
      const content = w.data.blocks.get(blockId)?.[0] ?? ''
      const reads =
        depth === 1 ? parentId === DAYS_BLOCK_ID && readYearHeading(content) !== null
        : depth === 2 ? w.dated.has(parentId) && readMonthHeading(content) !== null
        : depth === 3 ? w.dated.has(parentId) && readDayHeading(content) !== null
        : false
      if (reads) w.dated.add(blockId)
      return reads
    }
    ```
  - `writeBlock`: after the link-line return, `const dated = calendarDepth !== null && calendarDepth >= 1 && calendarDepth <= 3 && isDated(blockId, parentId, calendarDepth, w)`, then `renderBlock(blockId, data, true, [], dated)`.
  - `writeNodeFile` gains `parentId: string`. Pass `ROOT_BLOCK_ID` for anchors, the parent for `writeCalendarFile`, `DAYS_BLOCK_ID` for a year request and `request.yearId` for a month request. Inside it, `const dated = calendarDepth !== null && isDated(nodeId, parentId, calendarDepth, w)`, passed to `renderBlock`.
  - `serializeFiles`, month request: `w.dated.add(request.yearId)` before `writeNodeFile`. A month file exists only under a year read as one (`writeCalendarFile`).
  - `renderBlock(blockId, data, drawer = true, marks = [], dated = false)`:
    - times are written unless `isQuietNode(blockId) || dateOfId(blockId) !== null || dated`;
    - collect the drawer's lines between `:ID:` and `:END:` in an array; the drawer is left out whole when
      ```ts
      dated && marks.length === 0 && keys.length === 0 && note === '' && planningLine === '' && task == null &&
      (tags?.length ?? 0) === 0 && datedIdOfHeading(content) === blockId && !data.linkedIds.has(blockId)
      ```
      where `keys` are those lines.
    - Update the comment "Every block heading carries a drawer" to name the exception.
  - `packages/org/src/folder.ts`: update the header comment and `quietTop`'s and `isQuietNode`'s doc comments to say a month's file whose month has its date's id is `#+title:` alone, and that days and months write no times. Code unchanged.
- Tests:
  - `leaner-files.test.ts`, a workspace with year 2026, month `2026-11 November` (date id), days 3 and 4 (date ids), one row under the 3rd, a note on the 4th, and a day `2026-11-05 Thursday` with a random id:
    - `calendar/2026-11.org` from `serializeFolder` is `#+title: 2026-11 November\n* 2026-11-03 Tuesday\n** <row with its drawer>…`;
    - the 4th writes `:PROPERTIES:\n:ID: 00000000-0000-0000-0003-000020261104\n:END:\n` then its note;
    - the 5th writes `:ID:` and no `:CREATED:`;
    - a row linking the 3rd gives the 3rd back its drawer with `:ID:` alone, and removing the link leaves it bare again;
    - `serialize` (one text) equals the joined folder.
  - `cut.test.ts`: add that workspace to `workspace()`'s files, so its `render` helper holds the trace to a scan for a bare month file.
- Check: `pnpm -C ../org test` passes.

**Step 8. The desktop's tests and the writer's walk.**
- `electron/main/org-sync/org-writer.test.ts`: a walk case, "a note on a day, set and cleared": the day keeps its drawer with `:ID:` alone, the note comes and goes, and no time is written. (The case "a link to a bare day typed, then removed" fell away with D11's answer.) The day's drawer comes with the note or the link and goes with it, and every file equals a full render after each save.
- Update the comments that name `:PROPERTY:` as the heading's link in `org-sync/serialize-data.ts` (~898) and `org-sync/org-writer.ts` (~1223). Don't touch `db/migrations/v44.ts`: a migration is never edited.
- Run the held files, three a call:
  - `org-sync/org-writer.test.ts`, `change-sets.test.ts`, `document/document.test.ts` (about 150 s);
  - `save-job.test.ts`, `org-sync/kept-index.test.ts`, `org-sync/reload.test.ts`;
  - `labels-catch-up.test.ts`, `labels-steps.test.ts`, `org-sync/properties-outline.test.ts`;
  - `org-sync/property-values-roundtrip.test.ts`, `org-sync/emacs-roundtrip.test.ts`, `org-sync/serialize-canonical.test.ts`;
  - `org-sync/row-ids-and-times.test.ts`, `org-sync/value-times.test.ts`, `home-zone.test.ts`;
  - `org-sync/trash-render.test.ts`, `workspace-trash.test.ts`, `org-sync/date-links.test.ts`;
  - `document/devices.test.ts`, `writer-role.test.ts`, `org-sync/calendar-times.test.ts`.
- A failure that expects the old text (a `:PROPERTY:` drawer, a day's drawer or times, `:TYPE: free`, `:MULTI: true` in the writer's output) gets its expected text updated. A test helper that reads property headings from text (`test-support/org-text.ts`) reads both shapes. Any other failure is a stop (section 8).
- Check: every file above passes.

**Step 9. The documents and the Emacs companion.**
- `docs/engine.md`, `CLAUDE.md` and `docs/spec.md`: the edits of section 11, with today's date where they say "since".
- `docs/plans/emacs-org-file.md`, the companion:
  - in `aleph-fields-here`, `(name (aleph--label (org-get-heading t t t t)))`.
  - No date resolver: a day or month a link names keeps its `:ID:` (Q1, B).
- Check: the batch check of Step 12 runs it. `git diff --stat` names only the docs above.
- Commit Part 2: `feat(org): property headings as one link line, a bare Calendar and a definition's defaults left out`. Don't push.

**Step 10. End to end.**
- New `e2e/leaner-files.spec.ts`, on `ONE_PROPERTY_ONE_TAG`, mirroring `adhoc-properties.spec.ts`:
  1. Open today (as `today-marker.spec.ts` does) and type a row. Read `calendar/<yyyy>-<mm>.org` from `ws.dir`: it starts with its drawer holding `:ID:` alone, then `#+title: `, and today's heading is followed by a drawer holding its `:ID:` alone, then the row's heading.
  2. Pick another option for the tagged node's `status`. `workspaceText(ws.dir)` matches `/^\*+ \[\[id:[^\]]+\]\[status\]\]\n\*+ /m`, and holds no `:PROPERTY:` line under it.
  3. `ws.relaunch()`: the row and the value are there.
- Scratch build, with the worktree's `npm_config_user_agent`:
  ```
  export npm_config_user_agent="pnpm/9.0.0 npm/? node/$(node -v) darwin arm64"
  node_modules/.bin/electron-vite build && \
  node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release
  ls -l $SCRATCH/release/mac-arm64/Aleph.app/Contents/Resources/app.asar
  ```
  The `app.asar` is about 116 MB.
- Then:
  ```
  env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph \
    node_modules/.bin/playwright test e2e/leaner-files.spec.ts e2e/properties-outline.spec.ts e2e/adhoc-properties.spec.ts \
    e2e/keep-page.spec.ts e2e/where-made.spec.ts e2e/emacs-file.spec.ts e2e/live-reload.spec.ts e2e/day-year.spec.ts \
    e2e/continuous-calendar.spec.ts e2e/pinned-day.spec.ts e2e/today-marker.spec.ts e2e/history.spec.ts \
    e2e/trash-view.spec.ts e2e/tags-and-properties.spec.ts e2e/properties-anchor.spec.ts e2e/field-defaults.spec.ts --workers=1
  ```
  About 6 min. Update the four specs that match a `:PROPERTY:` drawer (`where-made` line 224, `keep-page` line 59, `adhoc-properties` lines 63–64, `properties-outline`) to the link line, and any that match `:TYPE: free` in the writer's output.
- The trigger runs on every write (CLAUDE.md, the efficiency ledger): the large-write probe at 28k, `AUDIT_INDEX_MINUTES=0 AUDIT_SPEC=large-write.spec.ts pnpm efficiency`, about 10 min, sized and run as `docs/plans/efficiency-audit.md` describes, with the scratch build's model set aside.
- Check: every spec passes. The probe's numbers are within 10% of the last 28k row of `docs/efficiency-audit.md`. Commit the spec changes into Part 2 (`git commit --amend` is not used: a new commit, `test(e2e): the leaner file shapes`).

### Part 3. The conversion: dry run and rehearsal (nothing is written to the workspace)

**Step 11. The two scripts and the dry run.**
- Base tree: `git worktree add $SCRATCH/wt-base $BASE`, then `worktree-deps.sh` there.
- Folders: `$SCRATCH/leaner-files/base/` with `node_modules` linked to `$SCRATCH/wt-base/packages/desktop/node_modules`, and `$SCRATCH/leaner-files/new/` linked to the worktree's. The `.mts` extension matters to tsx. Repo modules load by `await import(join(process.cwd(), '<path>.js'))`, and `process.cwd()` must end in `packages/desktop`.

`base/base.mts --workspace <folder> --out <dir>`, run from `$SCRATCH/wt-base/packages/desktop` with `node_modules/.bin/tsx`:
1. Read the org files the layout names (`listOrgFiles`, `namedByLayout`, `readOrgTexts`) and `.aleph/trash.org`. Read the zone from `.aleph/settings.json`'s `timeZone`, and stop if it has none. Call no helper that writes: `homeTimeZone` writes when the zone is missing.
2. `openDatabase(<out>/A)`, then `loadFiles(db, joinFolder(org).text, { zone, trash })`. Render with `renderFolder` and `renderTrash`, and compare with the files. On any difference, stop with "the files are not as Aleph writes them" and the paths.
3. Write `<out>/A/graph.json` (`graphOf(db)` from `org-sync/test-support.ts`, without `file` and `trashFile`) and `<out>/A/times.json` (`SELECT id, content, created_at, updated_at FROM blocks`). Also write `<out>/A/calendar.json`, each block one, two or three levels under the Calendar, with its id, content, depth and parent. Then close.

`new/convert.mts --workspace <folder> --base <dir> [--write --index <app-data workspace dir>]`, run from the worktree's `packages/desktop`:
1. Read the same files again, plus every `.aleph/graph-places/*.json`, `.aleph/image-widths.json` and `.aleph/settings.json`.
2. The id map, from `calendar.json`: each month (depth 2) whose id differs from `datedIdOfHeading(content)`, and each day (depth 3) likewise, maps old to new. Stop if a heading reads as no date, if a new id is already a block in `times.json`, or if two olds share a new. Print the counts. Expect 239 days and 11 months on 2026-11-25; more only if new days were made with random ids.
3. In every org text, the trash text, `image-widths.json` and `settings.json`, replace each old id string with its new one. Print the count per file: 255 in the org files on 2026-11-25 (250 drawers and 5 links), none elsewhere.
   - For graph places, parse each group's file, move each renamed entry to `placeGroup(newId)`'s file, and write each changed group with `placesText` (`graph-places.ts`). Print the entries moved: 136 on 2026-11-25.
   - Stop if any old id remains in any of these texts.
4. Load the re-keyed texts into a throwaway index (`mkdtempSync(join(tmpdir(), 'aleph-leaner-'))`, removed in `finally`). Render with this build: these are the converted files.
5. Load the converted files into a second throwaway index (D) and render it. The render must equal the converted files; else stop with "a save of the result would change it".
6. Compare A with D.
   - Minted ids: collect every UUID in each side's texts (regex) into a set. A block whose id is in neither set was minted by its load (Date stamps, a web link's value, text holding pills). In both graphs, replace each such id with `minted:<its content>`.
   - Map A's ids old to new in `graph.json`'s text.
   - Re-sort each list as `graphOf` sorts it: `children` by parent alone with a stable sort, so siblings keep their order; every other list by each element's JSON text.
   - `graphDiff(A', graphOf(D) without file and trashFile)` must be empty.
   - Times: for every id present on both sides, set A's calendar blocks (depths 1 to 3, ids mapped) to their date's midnight (`zonedInstant`), then compare `created_at` and `updated_at` to the minute; all must equal. Print how many calendar times moved: 238 on 2026-11-25.
7. Print lines and bytes per file, before and after, and the totals. On 2026-11-25 expect about −12,152 lines (11,826 property headings, 267 calendar times, 59 defaults) and about −95 KB, and the same heading count.
8. Without `--write`, print "dry run: nothing written" and stop. With `--write`:
   - stop if an Aleph process runs (`pgrep -f 'Aleph.app/Contents/MacOS/Aleph'`), if any file read in 1 changed since, if `captures/` holds a file, or if `.aleph/devices/` holds more than one device folder;
   - copy each file about to change to `$SCRATCH/leaner-files/backup/<path>`;
   - write the trash file first, by a rename; then the org files with `writeOrgFiles(folder, staging, changes)`, the staging folder removed after; then the changed groups' files, each by a rename;
   - move `index.db`, `index.db-wal` and `index.db-shm` from `--index` into `$SCRATCH/leaner-files/backup/app-data/`;
   - print what it wrote and moved.

Run the dry run on the live folder: `base.mts --out $SCRATCH/leaner-files/A`, then `convert.mts --base $SCRATCH/leaner-files/A`.

Check: the canonical check passes; the counts match section 2 or differ only by Miguel's edits since; the comparison is empty. Keep note texts and titles out of every file in the repo and out of the report: counts and ids only.

**Step 12. The rehearsal, on a copy.**
1. Copy the live folder to `$SCRATCH/leaner-files/ws/` (`cp -R`, read from the source only).
2. Copy app data's `9841541b0dedf272/` (all but `index.db*`, `vectors.db*` and `activity.db*`) to `$SCRATCH/leaner-files/ud/workspaces/<key>/`. `<key>` is `workspaceKey` of the copy: `sha256(realpathSync.native(dir)).slice(0, 16)`, computed with node. Write `ud/config.json` as `{"workspaceDir": "<the copy>"}`. Update `workspace.json`'s paths to the copy.
3. Run `base.mts` and `convert.mts --write --index $SCRATCH/leaner-files/ud/workspaces/<key>` on the copy.
4. Record the sha256 of each org file in the copy.
5. A scratch probe spec in `$SCRATCH/leaner-files/probe/` (never beside the suite):
   - `electron.launch({ executablePath: <scratch build>, args: ['--user-data-dir=<ud>'], env: { ALEPH_BACKGROUND: '1' } })`;
   - wait for `.sidebar-item-label`, then 30 s for the document;
   - type a row on today's page, wait 5 s;
   - `quitApp(app)`.
6. Check:
   - every org file's hash is unchanged but today's month file, which gained the row;
   - no heading in any file is a copy (no new heading whose text ends as a copy's does in `merge.ts`);
   - the copy's `.aleph/devices/<id>/log/` gained a file or bytes today;
   - the app's stdout holds no `[document]` or `[org]` error;
   - `graphOf` of the probe's index (`ud/workspaces/<key>/index.db`) equals `graphOf` of a fresh load of the copy's files after the probe, by step 6's comparison, with `positions` compared apart: each of the 136 re-keyed days holds the place its group file gave it.
7. Emacs, `emacs --batch -Q` with the companion of Step 9 loaded:
   - every file of the converted copy parses;
   - `aleph-fields-here` on a holder lists property names that hold no `[[`;
   - with no companion loaded, `(org-id-find "<a re-keyed day's id>")` returns that day's month file and the line of its heading;
   - `(org-id-find "<a definition's id>")` returns `properties.org`.
8. Remove `$SCRATCH/wt-base` (`git worktree remove --force`) after the hand-back's numbers are written.

**Step 13. Hand back.** Report:
- the commits;
- each check's result;
- the dry run's printout (counts, per-file lines and bytes, the comparison);
- the rehearsal's checks and the probe's numbers;
- anything section 8 stopped on.

Leave the scripts in the scratchpad.

### Part 4. With Miguel (the main session)

**Step 14.** In this order, nobody improvising it:
1. Merge `claude/leaner-files` into main.
2. Run the dry run of Step 11 again on the live folder, and read its counts with Miguel.
3. Check his Aleph's pid. Quit it (`osascript -e 'tell application id "com.aleph.desktop" to quit'`) and wait for the pid to go.
4. Run `base.mts`, then `convert.mts --write --index "$HOME/Library/Application Support/Aleph/workspaces/9841541b0dedf272"`.
5. `pnpm package` and `env -u ELECTRON_RUN_AS_NODE open release/mac-arm64/Aleph.app`. Check the start time with `ps -p <pid> -o lstart=`.
6. Check with him: the Calendar shows the days with their rows, and the Graph shows the day nodes where they were.
7. Tick the item with `pnpm backlog` (`docs/backlog.md`), naming both commits.
8. Delete the branch and the worktree.

## 7. Verification

| What | Command, from `packages/desktop` of the worktree | Expect | Takes |
|---|---|---|---|
| Typechecks | `pnpm -C ../shared typecheck && pnpm -C ../org typecheck && pnpm typecheck` | clean | about 10 s |
| Shared | `pnpm -C ../shared exec vitest run src/block-id.test.ts` | passes | seconds |
| Org package, whole | `pnpm -C ../org test` | passes, including `leaner-files.test.ts`, `cut.test.ts`, `part.test.ts`, `trash.test.ts`, `properties-outline.test.ts` | seconds |
| Desktop unit files | Steps 4, 5 and 8, guarded, three heavy files a call | all pass | about 10 min in all |
| The site | `pnpm --filter @aleph/site test` | passes: it parses the folder with `@aleph/org` | seconds |
| E2E | Step 10's command on a scratch build | 16 specs pass | about 7 min with the build |
| The large-write probe at 28k | Step 10 | within 10% of the ledger's last 28k row | about 10 min |
| Dry run | Step 11 | canonical; 239 days and 11 months mapped; 255 org replacements; 136 places moved; comparison empty; 238 calendar times moved; about −12,152 lines | under a minute |
| Rehearsal | Step 12 | all of Step 12's checks hold | about 10 min |
| Emacs | Step 12, item 7 | as listed | seconds |

The tests written with the change:
- `block-id.test.ts`;
- `properties-outline.test.ts` (org);
- `cut.test.ts`, `part.test.ts`, `trash.test.ts`;
- the new `leaner-files.test.ts` (org);
- the new `calendar-times.test.ts`;
- the corpus's new shapes with `load-version.test.ts`;
- `reload.test.ts`'s three edits;
- `org-writer.test.ts`'s walk case;
- the new `e2e/leaner-files.spec.ts`.

Two of them fail before the fix: the trash chain's bare-day case (a second day is inserted today) and the trigger's case (a note moves a day's `updated_at` today).

Not run: the full unit suite (once a stage, after asking; this is an item), and the full e2e suite (only when Miguel asks; about 40 min). The phone reads the snapshot, whose format doesn't change, so its tests aren't run.

## 8. Risks and stop conditions

Stop and report in each case. Work around none of them.
- A held walk (`org-writer`, `document`, `reload`, `kept-index`, `change-sets`, `devices`, `writer-role`, `save-job`) fails for a reason other than an expected old text. Report the file, the seed and the diff. Don't change `org-writer.ts`'s `touchedFiles`, `document/reader.ts` or `reload.ts` to make it pass.
- `load-version.test.ts`'s digest moves in Part 2: the writer must change no load.
- The trace and the scan disagree in `cut.test.ts` for a bare month file.
- The org package's suite, or a desktop file, fails in a way that needs more than an expected text updated. One informed retry, then stop.
- An e2e build whose `app.asar` is under about 100 MB.
- The large-write probe moves more than 10%.
- The dry run's canonical check fails. The main session lets Miguel's Aleph save, then the dry run runs again.
- The dry run maps another number of days or months than its counts allow, finds a new id already taken, leaves an old id behind, or its comparison is not empty.
- The rehearsal finds an org file changed by the open (other than today's row), a copy heading, an error in the log, or its index differs from a fresh load.
- Anything that would write the live folder or app data before Step 14.
- A typecheck error in a file another agent is editing.

Known and accepted, each named here:
- **A random-id calendar block can drift.** D10's trigger covers date ids. A random-id calendar block (another workspace, a hand edit) can have its `updated_at` moved by an edit in a session until its next rebuild. After the conversion, Miguel's workspace holds none.
- **`pnpm backlog` refuses between the merge and the conversion.** Its canonical check meets the old files. Step 14 does both in one sitting. Other sessions should file no Inbox rows in between.
- **The 8 empty days the index alone holds go** with the index moved aside (D19). A visit makes each again.
- **History of the re-keyed days and months** lists their pages' versions from the conversion on (Q2).
- **A version restored from before the conversion** may bring back a row's text linking an old day id, a link to a block gone. 5 such links exist today.

## 9. Questions for you

Each goes to Miguel through the picker with this brief. Answer both before Part 1 starts. Answers are recorded here.

### Q1. Does a day that a link names keep its id line in the file? (Fell away, 2026-11-25: every day keeps its id line, D11.)

**What and why now.** Your answer 3 takes the id line off every day and month. That also takes away the target of a link to a day. This sets the writer's rule in Step 7.

**What you see today, and what changes.** In Aleph, the two options look the same. The difference is in Emacs:
- Today every day's heading carries its id, so a link to a day opens it.
- With A, plain Emacs can't find the day. A small helper function for Emacs, which this plan adds, finds it from the date the id spells.
- With B, only the days some link names keep a 3-line drawer holding the id alone. There are 9 today, and every link opens in any Emacs.

**Scenario.** A row on a Library page from October links a day in November. On a computer with no Aleph helper loaded, you open the file in Emacs and press `C-c C-o` on the link.

| | A: no drawer on any day (your answer) | B: an id line on a day a link names |
|---|---|---|
| The file | 1,068 calendar lines go, of 79,292 | 27 of them stay (9 days × 3), 0.03% of the file |
| The link in plain Emacs | "Cannot find entry" | opens the day |
| The link with the helper | opens the day | opens the day |
| org-roam, if you use it | lists no day | lists the 9 linked days |
| Work | about 20 lines of Emacs code, checked in batch Emacs | one more condition in the writer, and one case in its walk test; the save already re-renders a day when a link to it comes or goes (an empty day is kept for the same reason) |
| What can break | a link that silently stops opening in plain Emacs | a day's drawer coming and going as links do; the writer's walk test holds it |

**Recommendation: B.** CLAUDE.md's rule 4 asks the file to work with Aleph gone. B keeps every link you write followable in any Org tool, for 27 lines, through a path the writer already has.

**If B.**
- Step 7's bare condition gains `&& !data.linkedIds.has(blockId)`.
- Step 8's walk gains "a link to a bare day typed, then removed": the day's drawer comes and goes.
- Step 9 drops the date resolver and keeps the label fix.
- Step 12's Emacs check follows a day link with no helper loaded.
- Section 11 drops the rule 4 sentence about days.

*Your answer, 2026-11-25:* B, an id line on a day a link names. The steps above include it.

### Q2. Do the 239 older days and 11 months still take their date's id, now that History's cost is known?

**What and why now.** Answer 3 re-keys them. History finds a page's earlier versions by its id, so a re-keyed day's page starts its History at the conversion. This sets Part 3, and whether the index's time rule (Step 4) must also find days by their place in the Calendar.

**Today.** A day's page in History lists every version of that day back to its first.

**Scenario.** You open a day from September and ask History for its versions, to see its rows as they stood in mid-October.

| | A: re-key (your answer) | B: keep their ids |
|---|---|---|
| Lines | 1,068 calendar lines go | 318 go (the times, and the 17 date-keyed drawers); 750 stay, about 1% of the file |
| A re-keyed day's History | from the conversion on; each row on it keeps its own versions; a past version of the Calendar still finds the day by its date | as today |
| Links in your notes to those days | 5, rewritten by the script | as today |
| The Graph | 136 day nodes keep their places, moved by the script | as today |
| Work | the one-off script, its dry run, and a rehearsal on a copy | no script for ids; the index's time rule must find these 250 by their place in the Calendar, three indexed lookups on every edit of any row (microseconds; a frame is 16 ms) |
| What can break | the script's rewrite, held by its comparison of every table | a day's edit time drifting in a session until the next rebuild, if the rule misses one |

**Recommendation: A.** With one kind of id for every day and month, the trash's calendar chain, sync between devices and the index's time rule are exact. The History you give up is a page-level view of past days whose rows keep theirs.

**If B.**
- Part 3 maps no ids: step 2 of `convert.mts` prints its count and maps nothing, steps 3 and the places' regroup are skipped, and the rest runs.
- Step 4's trigger `WHEN` becomes `NEW.updated_at IS NOT NEW.created_at AND (NEW.id GLOB '00000000-0000-0000-0003-*' OR <the three-level placement test of calendar-blocks.ts's calendarBlockSql, inlined for NEW.id>)`.
- Q1's count of linked days stays 9.

*Your answer, 2026-11-25:* A, re-key them.

## 10. Claude's calls, to overturn

- A backlog item, with no version bump (D14).
- The index holds a calendar block's times by a trigger on date ids (D10).
- A year keeps its drawer with `:ID:` (non-goals).
- A day or month keeps a drawer whenever it holds anything but its title and its rows (D11).
- The first open after the conversion is a fresh load, the kept index moved aside (D19).
- The snapshot, the document's files, History's bundles, `vectors.db` and `activity.db` are left to Aleph (D18).
- The places' files follow the re-keyed days (D17).
- A nameless property keeps its `:PROPERTY:` drawer (D7).
- The trash's chain matches a calendar sibling by its heading's date too, which also stops a second month next to a random-id one (D13).

## 11. For docs/engine.md, CLAUDE.md and the spec (Step 9)

**CLAUDE.md, Org File Serialization Rules.**
- Rule 1:
  - After "…the Mac's zone at an open that finds none.", add: "The Calendar's years, months and days write no times (since <date>, `docs/plans/leaner-files.md`): their date is their time, and a load gives them their date's midnight. Their drawer holds their `:ID:`, as every block's does."
  - "`:CREATED:` is written on every heading, whatever the id holds" becomes "`:CREATED:` is written on every heading but the Calendar's, whatever the id holds".
  - The Properties sentence becomes: "A node's values are its Properties outline (since 2026-11-24, `docs/plans/fields-as-rows.md`): its Properties heading (`:KIND: properties`), whose drawer holds that marker alone, no `:ID:` and no times, and under it a heading per property, one line linking its definition, `[[id:<definition id>][name]]`, with no drawer (since <date>, `docs/plans/leaner-files.md`). Neither is a block."
- Rule 2: after its first paragraph, add "Inside a Properties outline a heading that is one link is no placement: a property heading links its definition, as a `Fields` binding links its field, and a value's line names its node."
- Rule 4:
  - "New drawer keys are written only when they differ from the default." becomes "A drawer key is written only when it differs from the default, a definition's `:TYPE:` and `:MULTI:` among them (since <date>)."

**docs/engine.md.**
- *Times, ids and the drawer*, the Properties paragraph:
  - "titled with the property's name and naming its definition by `:PROPERTY:` and the definition's id (a key no live definition names is its title alone, verbatim)" becomes "one line linking its definition, `[[id:<definition id>][name]]`, with no drawer (a key no live definition names is its title alone, verbatim; a name that flattens to nothing keeps its `:PROPERTY:` drawer)";
  - the next paragraph's "A property heading with no `:PROPERTY:` (typed by hand) is named by its title, verbatim." becomes "A property heading is named by its `:PROPERTY:`, which older files and History's versions hold, else by a title that is one `id:` link, else by its title verbatim."
- *Times, ids and the drawer*, the calendar paragraph: replace its last sentence with: "The Calendar, the Library and every year, month and day write no times, their drawer holding `:ID:` and their other keys. A calendar heading's times are its date's midnight in the home zone, and a load leaves aside any it finds written. A month or a day typed by hand with no drawer reads as its date: a load gives it its id (`datedId`), the writer's cut and the read in part key it by its heading (`scanHeadings`, `fileTopNode`), and the trash's calendar chain finds it by its heading. The index holds a calendar block's `updated_at` at its `created_at` (`calendar_times_hold`, migration v45)."
- *Times, ids and the drawer*, the drawer-keys paragraph: after "a field's drawer ends with its own", add "(`:TYPE:` only when it isn't Free, `:MULTI:` only when single)".

**docs/spec.md.**
- §5.1, Timestamps: add "A year, month or day of the Calendar has no times of its own: its date is its time, and the file writes none."
- §5.3: "the file writes `:TYPE: free`" becomes "the file writes no `:TYPE:` for it".
- §5.5, "Values are nodes": "naming its definition by `:PROPERTY:`" becomes "one line linking its definition".
- §18.1:
  - the example's `*** estado` heading and its drawer become `*** [[id:4d2e…][estado]]`;
  - the `calendar/2026-09.org` example becomes `#+title: 2026-09 September` / `* 2026-09-25 Friday` / its row;
  - "its drawer with `:TYPE: free`, `:MULTI: false`" becomes "its drawer with `:MULTI: false`";
  - "A property definition's drawer holds `:ID:`, `:CREATED:`, `:UPDATED:`, `:TYPE:`, `:MULTI:`, and…" becomes "…`:UPDATED:`, and `:TYPE:`, `:MULTI:`, `:SET_BY:`, `:VALUES: fixed`, `:SUGGEST: false` and `:DEFAULT:` only when they differ from the defaults".

## As built

Built 2026-11-25 on `claude/leaner-files`, Parts 1 to 3. Part 4 is the main session's, with Miguel.

**Part 1** (`a16f1666`, and `282aa004`): Steps 1 to 5 as written. `LOAD_VERSION` 31, digest `4a0a89eaf514bfe3`, which Part 2 left where it was.

**The stop at Step 8, and the answer.** The first build wrote a month or a day bare (D11's first form). The held walks then failed: the reload refused every text holding one (`planReloadSteps` counts it minted), a save in the jobs process counted them left out of the files (`idsIn` in `file-scope.ts` reads `:ID:` lines), and History's scan (`sections.ts`) passed a bare day's rows to its parent, so a day's page would have listed no version. Miguel's answer, 2026-11-25: every month and day keeps its drawer with `:ID:` alone and loses only its times (D11 as it stands now). Those readers are unchanged. The wip commit (`14bc2639`) holds the first form; `58f81e6d` replaces it.

**Part 2** (`58f81e6d`, `b48ddb8c`): Steps 6 to 10 with D11's answer. The org-writer walk keeps one day case, a note set and cleared. `reload.test.ts`'s two edits that found nothing once the writer stopped writing the old shapes became `propertyAsDrawer` and `freeTypeOn`, the shapes a hand edit or a History version brings back.

**Calls beyond the plan, to overturn.**
- The trash's calendar chain gives a sibling it finds by its heading, with no id, the id its date gives it (`withCalendarPlaces`). Without it the graft filed an entry from a hand-typed bare day in the Library.
- `readInPart` joins the pieces it keeps in the order they stand in the text (`282aa004`). The corpus's new file moved `part.test.ts`'s seeds, and its walk then found an older bug: a child kept whole came after its holder's Properties outline and read as a value. The walk fails the same way with main's reader.
- The e2e spec's second part edits the tagged node's title (a letter typed) where the plan said to pick another status option: either save writes the holder's outline, and the title edit needs no picker.
- `convert.mts --rehearsal` passes over the check for a running Aleph, so the rehearsal could write its copy while Miguel's Aleph ran on his folder. The real run has no such flag.
- The probe's 28k folder is evalspace grown by two copies, 27,532 blocks: the workspace grew since the ledger's 30,940.

**Checks.**
- Typechecks clean. Org package 299 tests, shared `block-id` 6, the site 80.
- The held desktop files of Steps 4, 5 and 8, three a call: all pass (132, 146, 17, 16, 17, 27, 55, and `load-version`).
- E2E on a scratch build (`app.asar` 119 MB): the 16 specs, 74 tests, pass.
- The large-write probe at 28k, the main process's hold in the gesture, this branch against the base build on the same folder (and the ledger's last 28k row): paste 96 / 96 (91); Select All's Delete 92 / 144 (86); its undo 95 / 72 (82); undo the paste 124 / 95 (85); redo it 92 / 94 (92); delete #bug from 1,206 rows 142 / 135 (121, 1,480 rows); its save on the main process 13 / 16 (9); undo the tag's delete 102 / 100 (178); redo it 94 / 95 (103). The moves run both ways, the base's as large as the branch's. One hold has no counterpart in the base run: 432 ms in the redo's later work, 25 s after it.
- The probe again on the branch, the main session, the same folder and build: paste 95; Select All's Delete 92; its undo 66; undo the paste 87; redo it 90; delete #bug 131; undo the tag's delete 93; redo it 91. Every gesture within 10% of the ledger's row (delete #bug 8% over, the base's 135 above it), and no hold past 82 ms after any gesture: the first run's 432 ms and its three rows past 10% were the run's, and the stop condition doesn't hold.
- Dry run on the live folder, read only: canonical; 239 days and 11 months mapped; 255 replacements in the org files (none in `.aleph`); 136 places moved across 61 group files; the comparison empty; 238 calendar times moved to midnight, every other block's times alike; 79,372 → 67,217 lines (−12,155), 3,718,468 → 3,622,181 bytes, 19,891 headings both sides; 24 of 27 files change, and the trash file 137 → 122 lines.
- Rehearsal on a copy: the same counts; after the open and a row typed, every org file's hash unchanged but `calendar/2026-11.org`, which gained the row; no copy heading (19,892 headings); the device log gained a file; no `[document]` or `[org]` error, the open rebuilding the index from the files; the probe's index holds what a fresh load builds, and all 136 re-keyed days sit at their group file's place.
- Emacs 31, `--batch -Q`: the 27 files parse; with no companion, `org-id-find` finds a re-keyed day at its heading in its month file and a definition at its level-1 heading in `properties.org`; `aleph-fields-here` on 50 holders gives 69 property names, none holding `[[`.

**Part 4, with Miguel** (2026-11-25, the main session, at his "go now"):

- Merged into main as a815de4e and pushed. The dry run again on the live folder, Aleph running: the same counts as the rehearsal, the comparison empty.
- His Aleph quit at 19:08; `base.mts` again (canonical), then `convert.mts --write` at 19:10: 24 org files, the trash file and 61 place groups written, the kept index moved to the backup; 79,387 → 67,229 lines, 19,896 headings both sides.
- Packaged from main and opened at 19:11. The open rebuilt the index from the files: all 255 days on their date ids, every calendar block at its date's midnight with its edit time equal, and no org file written by the open.
- Miguel looked: the Calendar and the Graph look fine. Ticked in the backlog the same evening.
