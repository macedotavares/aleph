# Opening the services import loop at its root (backlog #1414)

The blocks.ts split ([`split-blocks.md`](split-blocks.md)) stopped at step 5:
each module it makes imports `services/context.ts`, and context.ts sits in
the main process's large import loop, so every new module joins the loop and
the gate's count of known cycles rises. This plan opens that loop at its two
roots first, so the split resumes with no `ratchet:` commit. Scoped
2026-12-07, read-only, then run on the Mac by the gates session
(`ALEPH_GATES_OVERRIDE` set).

Nothing a person sees changes: no state, no motion, no string, no gesture.
The cuts move types and one pure string function. No statement moves.

## What the known list holds (step 0, measured 2026-12-07 on `2c0d2fde`)

`pnpm depcruise` on main passes, and `.dependency-cruiser-known-violations.json`
holds 261 entries with none stale: 162 `no-circular`, 81
`components-not-services`, 12 `components-not-ipc`, 6 `hooks-not-components`.

Two other places give other numbers, and neither gap touches the cycles:

- [`docs/quality/gates.md`](../quality/gates.md) (Frozen, and the gate's row)
  says 251, the count of the gate's first run, with 71 components importing
  the data service. The renderer splits since then moved those imports into
  new component files, and the file now lists 81. The cycle count, 162, is
  the same in both. The line is stale history.
- [`docs/quality/baseline.json`](../quality/baseline.json) (`07-architecture`)
  counts 164, 85, 13 and 6 on an older tree, without `--ignore-known`, so it
  reads every violation of that day, listed or not.

How the tool counts a cycle matters for every number below. dependency-cruiser
marks each import edge that lies on a loop as circular, and its violation list
keeps one entry per distinct loop, with one path. An edge whose loop the list
already holds through another edge gets no entry of its own:
`value-labels.ts` to `placements.ts` is marked circular on main and has no
entry.

## The edges that hold the most loops

Counted over the 162 loop paths the file lists.

| Edge or file | Loops it sits in | What the import is for |
|---|---|---|
| `services/context.ts`, as a file | 106 | Each of its loops leaves context.ts through a type import of a class that itself imports context.ts. The gate counts type-only edges (`tsPreCompilationDeps: true`). |
| context.ts to `history/version-indexes.ts` | 69 | Type: `Ctx`'s `versions` field. |
| version-indexes.ts to `db/index.ts` | 68 | Values: `runMigrations`, `seedIfNeeded`. Sound in itself; it closes a loop only because context.ts reaches it. |
| `db/index.ts` to `db/migrations/index.ts` to `db/query-functions.ts` | 72 each | Opening a database registers its SQL functions. Sound in itself. |
| query-functions.ts to `services/value-labels.ts` | 72 | The SQL functions' bodies: `labelFollows`, `nodeValueLabel`. |
| value-labels.ts to `services/placements.ts` | 74 | One value: `stripOrgLinks`, a 30-line pure string function inside the 3,000-line placements.ts. |
| placements.ts to blocks.ts | 57 | The hub the blocks.ts split takes apart. |
| context.ts to `list-filter.ts`, `semantic-search.ts`, `search-kept.ts`, `list-kept.ts`, `unlinked-kept.ts`, `holders-kept.ts`, `write-line.ts` | 37 together | Types: `Ctx`'s `filters`, `semantic`, `searches`, `lists`, `unlinked`, `holders` and `line` fields. |

Two roots follow from the table.

- **Root A.** context.ts names eight concrete classes by type. Cutting those
  imports takes context.ts out of 106 of the 162 loops, 69 of the 72 database
  chain's among them, and every module that imports context.ts from then on
  stays out of the loop through it.
- **Root B.** `stripOrgLinks` lives in placements.ts. It ties value-labels.ts,
  views.ts and field-defaults.ts to placements.ts, which closes the database
  chain and part of the placements hub.

What the services ask of those classes is small: `ctx.semantic` three methods
in five files, `ctx.searches` one (`ids`), `ctx.lists` two, `ctx.holders` one,
`ctx.unlinked` one, `ctx.filters` four, `ctx.line` three, `ctx.history` one,
`ctx.versions` two, `ctx.activity` three, plus what the tests call.

## Cut A: context.ts owns its ports

`Ctx` is the shape of what a service needs from the open workspace. It names
what it needs as small interfaces, ports, and knows nothing of the classes
that provide them. Each field's type is a port in context.ts listing the
members its callers use, tests included. The classes declare
`implements <Port>`, so the arrow runs one way: class to port. context.ts
imports nothing from `services/` or `history/` but the leaf `names.ts`, which
imports nothing.

- Callers don't change: the session assigns the real objects as before, and
  TypeScript checks the shape. A call that needs a member outside its port is
  a type error at once, and the port gains the member on purpose.
- A type a port names moves out of the class's file: into context.ts when
  only the services read it (`WriteSteps`, `KeptOrder`, `HolderEntry`,
  `HistoryEntry`), into `@aleph/shared` when the semantic worker reads it too
  (`RankInput`).
- A filter's kept state names the search compiler's types, so its port shows
  a narrow view of it: the rows by id, the count matched, and where each row
  shows.
- `ActivityLog` and `SemanticIndex` were already interfaces. The activity
  log's members all move to its port, and `ActivityLog` stays as the port's
  other name, since the session's files use it. `SemanticIndex` extends its
  port with what only the session calls (`changed`, `saved`, `reopened`,
  `stop`).

## Cut B: `stripOrgLinks` in a leaf

A pure string function belongs with the org-text readers. New leaf
`services/org-links.ts` holds it, with no imports. Every importer outside the
save path takes it from there: value-labels.ts, views.ts, field-defaults.ts,
drawer-fields.ts and library-dissolve.ts, which took nothing else from
placements.ts, and blocks.ts, paste-rows.ts, connection-tools.ts and
field-from-parent.ts, which keep their other names from it. placements.ts
keeps `export { stripOrgLinks } from './org-links.js'`, one way, for the three
importers the save-path session holds (`document/applier.ts`,
`document/reader.ts`, `org-sync/load.ts`), which stay untouched. `pnpm find-similar
stripOrgLinks` runs first: reader.ts and applier.ts rebuild the same label
rule, and a later step can let them call `nodeValueLabel`.

## Cut D: the search query store in a leaf (2026-12-07)

Found at the split's step 5, after Cuts A and B landed. The step's modules
(property-definitions.ts, block-properties.ts) call `sourceOf` in
node-sources.ts, and node-sources.ts took `getSearchQuery` and
`setSearchQuery` from search.ts, 1,689 lines that reach placements.ts and
blocks.ts. blocks.ts imports the step's modules back, so each closed new
loops: step 5 measured 52 cycles to 58, with new edges.

The two functions, 58 lines that read and write a search node's JSON row,
move as they are to the new leaf `services/search-queries.ts`, which imports
only `@aleph/shared` and context.ts. Its 18 importers outside the save path
take them from there (`ipc/registry.ts` with a namespace of its own).
search.ts takes `getSearchQuery` from the leaf and keeps
`export { getSearchQuery, setSearchQuery } from './search-queries.js'`, one
way, for the eight importers the save path holds: `document/document.test.ts`
and, in `org-sync/`, `snapshot.ts` and the tests `serialize-canonical`,
`property-value-modes`, `snapshot`, `kept-index`, `options-from-search` and
`search-tag-clause`. They take the leaf at step 4.

Measured: cycles 52 to 51, entries 151 to 150, none re-recorded. With step 5
on top (a trial): cycles 48, entries 147, two loops re-recorded, all of old
edges.

## Cut C, later: the database layer stops importing services

`db/query-functions.ts` imports `services/value-labels.ts`, a database module
reaching up. After Cut B, value-labels.ts imports nothing from services, so it
can move to `db/`. It lowers no count by itself, and it changes importers the
save-path session holds, so it waits for their release.

## Outside this plan

The blocks.ts and placements.ts hub (about 15 files after the two cuts)
belongs to the split plans. The renderer's loops (OutlineItem's 15 files, the
data version's 8) are a separate job.

## Steps

Each step is a commit that leaves the app working. No number a gate holds may
rise. An entry whose import goes is deleted from the known list with the
tool's own `--baseline --baseline-mode shrink-only`. Steps 1 and 2 landed as
one `ratchet:` commit, for the reason in Cuts A and B, measured, below.

| Step | Commit | Tests that hold it | Files other sessions hold |
|---|---|---|---|
| 0 | Measure the known list on main (above). | none | none |
| 1 | Cut A: the ports, `implements` on the classes, the moved types. | `pnpm typecheck`; the keepers', the filters', the write line's, the activity log's, History's and the semantic index's tests; the save-path walks | none: the session's files see the same shapes |
| 2 | Cut B: `org-links.ts`, nine importers, the re-export. Closes #1414. | value-labels, placements, views, `document/document.test.ts`, the load tests | `document/*`, `org-sync/load.ts` untouched |
| 3 | Cut D: the search query store in a leaf, 18 importers, the re-export. | the query store's importers' tests, the held org-sync tests through the re-export, the walks | `document/*`, `org-sync/*` untouched |
| 3b | The blocks.ts split resumes at step 5, with no rise of the loop count. | the split's own | the split's note |
| 4 | Once the save path is released: the held importers take `stripOrgLinks` and the query store from their leaves, both re-exports go, and Cut C. | `document/document.test.ts`, the devices walks, `org-sync/reload.test.ts` | `document/*`, `org-sync/*`, `session/*` |

Step 4 ran 2026-12-07, beside the two splits' last steps, once the save
path's session released its files. `document/applier.ts`,
`document/reader.ts`, `org-sync/load.ts` and `services/placements.test.ts`
take `stripOrgLinks` from `org-links.ts`, and its re-export went with
`placements.ts` (`split-placements.md`, step 7). The query store's eight
importers, `document/document.test.ts`'s dynamic import among them, take
it from `search-queries.ts`, and `search.ts` drops its re-export and five
lines. The known list stays at 136 entries and 37 cycles. Cut C waits for
a step of its own.

## Predicted and measured counts

The scoping simulated each cut on the `import` lines of `packages/desktop`,
read with a pattern. The compiler's resolution went unused, so its absolute
numbers carry about 10 entries of spread. The direction and the scale of the fall are
firm: Cut A removes by construction the 106 loop paths that leave context.ts.

| After | Predicted `no-circular` (162 on main) | Predicted file total (261) | Measured |
|---|---|---|---|
| Cut A | about 85, from 75 to 95 | about 185 | 73 cycles, 172 entries |
| Cuts A and B | about 60, from 50 to 70 | about 160 | 52 cycles, 151 entries |
| The split's steps | no rise | falls with the split | |

What the simulation leaves after both cuts: the placements and blocks hub,
the OutlineItem loop, the data version loop, and four two-file pairs.

### Cuts A and B, measured

The cycles fall from 162 to 73, and the file from 261 entries to 172. The
other three rules keep their 99.

19 of the 73 cycles are listed by a path the file did not hold. Each edge on
those 19 paths lies on a path the file held before: they are loops of main,
listed by another of their edges once the edge the file used went. The gate
matches an entry by its path, so it fails on 17 of them, and the ratchet,
whose key holds the whole path, reads 19 additions. The scoping did not
predict this.

Cut B on top of Cut A leaves 52 cycles and 151 entries. Most of Cut A's
re-listed loops ran through `value-labels.ts` to `placements.ts` and go with
that edge. Four loops of the placements and blocks hub stay listed by a new
path, all of old edges, and the gate fails on 3 of them. So the two cuts land
as one commit, which re-records those 4 loops and no other:

- blocks.ts > node-sources.ts > search.ts > placements.ts > blocks.ts
- blocks.ts > take-away.ts > placements.ts > blocks.ts
- place-pins.ts > own-roles.ts > blocks.ts > field-from-parent.ts > placements.ts > place-pins.ts
- placements.ts > place-pins.ts > own-roles.ts > blocks.ts > placements.ts

### Re-recording a known loop

The ratchet reads a loop listed by a new path as an addition, so a commit that
re-records one starts with `ratchet:`. The user's word of 2026-12-07 covers
it for this plan and for the blocks.ts split's later seams when three things
hold: the known list's total falls or stays; every edge of every re-recorded
loop already lay on a path the list held at the commit's parent; and the
commit message names each re-recorded loop. A new edge in a loop, a rise of
the total, or a size ceiling raised by more than one line in a file at a seam
stops the work for the user's word.
