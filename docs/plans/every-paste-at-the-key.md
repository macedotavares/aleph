# Every paste and every Duplicate at the key

The backlog item (Performance, #improvement, App: Desktop): "Every paste of
rows and every Duplicate paints at its key: rows with tags, fields, dates,
views or links to nodes, Paste as Clones, a cut's rows and another
workspace's."

P4 (`docs/plans/p4-instant-row-move.md`) made a paste and a Duplicate of
plain rows paint in the key's frame: the window builds the rows from what it
shows (`lib/plain-paste.ts`, `rowsEdit`) and sends them as one
`apply_outline_edit`. Everything else a paste or a Duplicate copies goes the
main process's way: the key sends the call, and the rows show once its
answer and the change set land, a few frames later at small sizes and more
at large ones.

## The cases

| What is copied | By | Today, before stage 1 | Stage |
|---|---|---|---|
| Plain rows (text, note, box, `CLOSED:` time) | Paste, Duplicate | At the key (P4) | done |
| Rows with tags, fields holding values, planning dates, a view, Template copies | Duplicate | Main process | 1 |
| A clone row, a row with other places | Duplicate | Main process | 1 (copied as a new node) |
| Rows whose text links to nodes | Duplicate | Main process | 1 |
| The same rows from the clipboard | Paste | Main process | 2 |
| A cut's rows (the rows themselves moved back in) | Paste | Main process | 3 |
| Paste as Clones (the rows themselves placed) | Paste | Main process | 3 |
| Another workspace's rows, Org whose headings carry IDs | Paste | Main process | 3 |

What stays the main process's way after stage 1, each a null from the rule:
a row with a kind (a search node, a trail, a field, Fields or Template), a
clipping or a code block; a row under the copied row's top that has other
places or is a clone (the copy would place that node again); a row whose tag
fields show empty (`facts.fields === 'shown'`: a field may fill from the new
parent or its default as the copy's tags come), or one whose empty field fills
so beside a field holding a value (`facts.fills`, since 2026-11-23: the
copy's box can tick as the field fills); a row with a view and rows
of its own (the view orders the copy's rows), and a row whose view can hide
rows, done tasks or a filter, whatever it shows (`facts.children` counts only
the rows shown, and the copy takes them all); a row whose text links to a node gone (the copy turns the link into its
label); a row whose heading reads back with another box or other tags; a
Duplicate under a block whose tags give its rows a tag (`slot.under`); a
Duplicate of rows the window hasn't read.

## The three stages

1. **A Duplicate copied whole at the key** (2026-11-20, below).
2. **A paste of copied rows at the key**: the clipboard's rows from this
   workspace, with the same rule, the copy op taking the payload's source
   rows where the window still shows them.
3. **A cut's rows, Paste as Clones and another workspace's rows**: rows
   moved or placed, which the window draws from the rows it holds, and rows
   the window has never read.

## Stage 1: a Duplicate copied whole

**Decisions.**

- A new op, `CopyOp { kind: 'copy', sources, parentId, made[], at }`
  (`@aleph/shared`, `types/outline-edit.ts`), run in the main process
  through the paste's own code: `copyRowsAt` in `services/paste-rows.ts`
  writes the sources as a Duplicate writes them (`duplicateText`), makes
  each heading with `insertNode`, giving it the window's ids, parent,
  position and time in the order made (each row, then its rows), and ends
  with the paste's shared tail, `finishPaste` (tags, child tags, filling
  from the parent, the Library's filing, a Template's copies). It refuses
  the edit whole where the copy would make anything the window didn't: a
  source moved or gone, a node placed again, an ID kept, a tag made new, a
  row more or less.
- The plain Duplicate path stays for plain rows. The copy op takes only
  what `copiedNode` refuses, and refuses `slot.under`.
- The window builds each copy from its source row (`copiedRow`): the row's
  own text, note, box, tags, fields, dates, view and counts, with the copy's
  ids, place and time, one place of its own (two when tagged: its Library
  entry), no other names, nothing linking to it, a done task's time to the
  minute.
- The copy's text is its heading as a load reads it back: `@aleph/org`'s
  new `headingAsLoaded` reads the writer's `headingLine` with the parser's
  `readHeadingLine`, both factored out of `serialize.ts` and `parse.ts`
  into `heading-line.ts`. No load changes, so `LOAD_VERSION` stays.
- The refusals are `copiesWhole`'s, listed above.
- Two fixes to every paste, found on the way, each held by a test that
  fails without it (`paste-rows.test.ts`): a paste keeps the Template rows
  its row kept out (`addTag(…, { keepDeclines: true })` in `finishPaste`),
  and a paste writes the row's view (`insertNode`, as `load.ts` does).
- One `pasteRows` undo step per copy op, replayed at the key
  (`history-store.ts`, `replayOps`): undo takes the copy's rows away, its
  rows first; redo brings them back after their row.

**States and motion.** The copies paint in the key's frame, right after
their sources, each closed or open as its source is, the caret on the last
copy, as a plain Duplicate paints. A row its tags' Template gives rows
shows them at once, since the copy brings them. Nothing moves afterward: the
change set lands what the window already shows, and a refused edit reads
its lists again, the copies going in one frame. No new motion.

**Tests.**

- `packages/org/src/heading-line.test.ts`: the line written and read back.
- `packages/shared/src/outline-edits.test.ts`: `copyEdit`'s cases and its
  refusals.
- `electron/main/services/outline-edit.test.ts`: a walk of its own (seed
  0xd0c5, 500 steps) on the writer's workspace with dated tasks added, rows
  tagged, given values, views, boxes and notes as it goes, and a tag whose
  Template seeds rows. Every copy is read back equal to the window's, row
  for row, and none is refused. Floors hold each kind of row met.
- `electron/main/services/paste-rows.test.ts`: the declines and the view,
  and an undo receipt naming the copy's rows under it.
- `src/services/history/history-store.test.ts`: the replay at the key.
- Since the review (2026-11-23): the walk above meets #task making tasks
  with its box taken off some rows, views hiding done rows or filtering
  them, #trip binding a field with a default beside one holding a value, and
  two rows copied at once, and holds every row the rules leave to the main
  process to be one they name; `outline-edit.test.ts`'s case of the walk's
  finding (a box ticked by a status filled from the row above);
  `row-facts.test.ts`, `fills` to the per-block read; `change-sets.test.ts`,
  a field's carriers named when its default or its switch changes.
- `e2e/at-key.spec.ts`: a tagged row with its rows, a dated task and a row
  holding a value, Duplicated: the first frame is the settled outline, one
  call made, and undo and redo the same.

**Measured.** The walk makes 282 copies: 96 tagged, 60 holding a value, 20
dated, 6 with a view, 228 with Template copies, 111 of a clone or a row
with other places, 20 linking to a node, 34 with rows, 6 done. In the
user's activity log from 6 to 20 November, one paste and one Duplicate of
such rows, both undone.

## Review and finish (2026-11-20 to 2026-11-23)

Your answer of 2026-11-20: review, fix, bring in. An agent that didn't
write stage 1 read it, the file-format part first: 40,248 heading lines
read and written alike before and after, so `LOAD_VERSION` stays. Its
three faults are fixed (3efc0bf6, a row whose view can hide rows; 243edc07,
a redo's copy with its rows in the first frame; 92b6ee2d, a row its tags
make a task with its box taken off, left to the main process by a read of
the tags that make tasks, `list_task_tags`, until your answer below).

The walk, extended as the review asked, found two more copies the window
would paint apart from the main process's:

1. A Template copy whose source an undo deleted for good keeps its mark in
   the window. Filed apart (Org file & data integrity).
2. A field that fills from the row above, empty beside a field holding a
   value: the main process's copy fills it, and its box ticks where the
   window's stayed open. Fixed on 2026-11-23 with a fact of the row's,
   `RowFacts.fills` (`row-facts.ts`, `batchFieldFacts`): a field its tags
   bind holds no value, wasn't taken off, and fills as a tag comes, from the
   row above where switched on or from a default, as `addTag` fills it.
   `copiesWhole` leaves such a row to the main process. A row made under a
   tagged block takes the fact from `madeUnder`. A field's default, switch
   or variable changed names its carriers' fields (`fillSetting` in
   `change-sets.ts`), so a window reads the fact again. The fact costs a
   window's read two statements more, only where a tag binds a field that
   fills.

Brought up to date with main on 2026-11-23 (a55bf942): the paste's tail,
`finishPaste`, became steps (`finishPasteSteps`) for main's paste in slices
(EA15b part 3), which a copy runs whole.

**A copy keeps its box as its row has it** (your answer of 2026-11-23: "if
the user duplicates a row with no checkbox, then that's what he expects to
see in the duplicate. keep the checkbox off"). A row its tag makes a task,
with its box taken off, copies with none, where its copy's tags gave it one
before. Aleph's own rows copied keep the box their headings have, as a
load of them builds it: a Duplicate, a paste of rows copied in Aleph, a
copy at the key (`keepBoxes` in `paste-rows.ts`, `addTag`'s `keepBox`).
Text pasted from outside takes the box its tags give, as before. The
window's copy and the main process's now agree on such a row, so it copies
at the key: the read of the tags that make tasks (`list_task_tags`,
`lib/task-tags.ts`) is gone. Held by `paste-rows.test.ts` (fails before:
the copy came back with its box), `outline-edits.test.ts`, the copies walk
(rows with the box off copied at the key and read back with none) and
`e2e/at-key.spec.ts` (the first frame and after, one call).
