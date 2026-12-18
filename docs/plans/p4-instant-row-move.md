# P4 — The instant row move

Backlog item 90279f8a (Performance), Next Up row 32: planned with you right
after EA7 and built before EA8, inside the efficiency refactor's order
(your answer of 2026-10-25). Your answer on the item the same day: **the
row moves at once**, in the window, and the main process's answer confirms
it. Your rule of 2026-10-24 stands behind it: "basic interaction with a row
(tab, shift+tab, typing, etc.) MUST always feel instantaneous."

Size L–XL, in two PRs: the keyboard's gestures first, then the drops,
pastes of whole rows, and undo and redo. No schema change.

**Status: planned 2026-10-25. Decide first answered 2026-10-26, each as
recommended** (at the end): every row gesture, undo and redo included; the
window's own edits on the lists it holds; a read ahead when the caret
settles; configuration rows keep today's path, filed (backlog, Performance).
**Built and measured 2026-10-26** (As built and Measured, at the end).

## The problem

A row's structural gesture writes first and paints after. Tab asks whether
the row above is a clone (`is_clone_placement`), reads that row's rows
(`get_children`), then moves (`move_placement`), each call waiting for the
one before, and the row moves when the move's change set lands (`handleTab`,
`components/OutlineItem.tsx`). EA6's probe (`<size>-ea6d`, 2026-10-24) timed
the first commit after its reset, in ms:

| Gesture | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| Tab | 15 | 12 | 17 | 55 |
| Shift+Tab | 25 | 27 | 48 | 35 |
| Enter, a new row | 21 | 14 | 12 | 14 |
| A paste of three lines | 26 | 59 | 28 | 81 |
| A drag's drop | 51 | 54 | 53 | 67 |
| Delete a row | 15 | 17 | 16 | 26 |
| Undo | 23 | 23 | 20 | 24 |
| Redo | 15 | 19 | 18 | 44 |

The clock takes in the harness's own steps and the key's way through the
main process, which the probe tells apart from bc01a78a on (`input`). The
main process's share grows with the workspace (`move_placement` takes 4 ms
at 6k and 10 ms at 100k), and each round trip runs on the main process's
thread, which every key crosses on its way to the window. A paste of lines
makes its rows one write at a time: four round trips for three lines. The
tick, which the catalogue lacks, waits for its write as Tab does.

Found while planning, read from the code, to confirm with the build's first
probe:

- **A key pressed while its row's gesture is in flight is lost.**
  `isProcessing` holds the row until the landing remounts it, so two Tabs
  pressed within one gesture's round trip (12 to 55 ms by the probe) move
  the row once.
- **An open row that moves loses its rows for a round trip.** Tab and
  Shift+Tab remount the row under its new parent. Its open lists mount again
  with nothing stashed for them and read for themselves, so the rows under
  it land a commit later, or the row Tab opens around it waits for them, up
  to 200 ms (`RevealGate`).

## The target

- **A row's gesture paints its whole result in the commit its key makes**,
  before the next frame, at every size: the probe's `firstCommit − input`
  within one frame (8 ms at 120 Hz) at 6k, 25k, 50k and 100k, and at a
  million by construction, since nothing on its way to the screen reads.
- **Nothing it causes moves a row afterwards.** The main process's answer
  and its change set land with every list equal to what the window shows:
  no row moves, and none renders again. The probe counts the rows whose
  place in the layout changed after the first commit (their offsets, which a
  travel's transform leaves alone): none.
- **What it changes elsewhere lands with its change set**, as today:
  References, search nodes, Related, the Library's filing, a template's
  copies on its tagged nodes. None of it moves the rows being worked in.

## The approach

Recommended throughout; Questions 2 and 3 are its choices.

### 1. The window lands its own edit at the key

`DataVersion` keeps every list on screen as its hooks show it
(`shownRows`). A gesture computes its edit from those lists and lands the
lists it changes in one commit, from its key's handler, before anything
awaits: the layouts' snapshot first, then every list stashed and notified
together, the travel topic with them, and the rows that arrive and leave
(`rowPresence`), as `fetchAndNotify` lands a read today. A list the gesture
opens (Tab's target) and the open lists of a row that moves are stashed in
the same go, so they mount full.

Then it sends the edit, one call per gesture (§3), in the order the keys
came. A second key acts on the lists as the first left them, and
`isProcessing` goes from these gestures.

### 2. The rules as pure functions in `@aleph/shared`

`outline-edits.ts` holds each gesture's rule as a function of the rows the
window holds: the row, its list, the row above and its list, the parent's
list and the grandparent's. Each returns an edit: the placements it moves,
the rows it makes (their ids made in the window, by a `newId()` that EA12
turns to UUIDv7 with every other new id), a wrapper put in a clone's place
or a clone in an emptied wrapper's, and the facts it changes on the rows
that show them (a parent's children and tasks, for its bullet and its
"2/5"). The window applies the edit to its lists, and the main process the
same edit to the index (§3).

What decides moves there with it, used by both: the clone rule's wrapper
and its label (`reifyPlacementToWrapper`), a tag's Template taking a row
Tabbed onto the tag (`routeUnderTag`), a sorted or grouped list's place for
a row (`placeInView`), the child tags a new row takes (`applyChildTags`), a
merge's check (`canMergeAway`, from the counts, tags and fields the row
carries), a repeat's next dates (`repeatOrgDates`, there already), and what
the main process refuses: a row inside itself, into the Library, out of a
tag's Fields or Template, under a calendar month. The tags' settings these
read (child tags, task settings) come with the tag colours' read, one small
map the change sets keep current.

### 3. The main process applies the edit it is given

`apply_outline_edit(edit)` runs the edit's writes in one transaction,
through the services that make them today: `movePlacement`, `createBlock`
with the window's block id, placement id and time, `reifyPlacementToWrapper`
with the window's wrapper id, `convertToClone`, `trashBlock`,
`setTaskState`, `updateBlock`. Their upkeep stays where it is: the
Library's filing, the tags' Fields, the template's copies, the org writer,
the change set. It checks that the rows the edit names stand where the edit
found them, and refuses the edit whole when they don't, or when a write
would break an invariant, so nothing is left half done. Its answer carries
the change set's sequence (`upTo`), and the reason of a refusal.

### 4. The answer lands as nothing

The landing that follows reads the lists its change set names on screen, as
today, and each comes back equal to what the window shows:
`keepUnchangedRows` keeps every object, the travel topic stays where it is
(a landing whose lists all came back unchanged moves none), and nothing
renders. That holds when the window built each row as the main process
reads it back, facts and times included: §2's functions build them, and the
property test (Tests) holds each to the main process's read. The window's
check (`lib/shown-check.ts`, under `ALEPH_VERIFY_CHANGES`) keeps checking
after every landing.

### 5. A read from before an edit

A read sent before an edit and answered after it would land its lists as
they were, and the row would go back and come again. Each edit carries a
number in the order made, and each read notes the last one sent before it:
when the read lands, the edits made since that touch its lists are applied
to it first. The main process answers calls in the order they came, each
running whole on its thread, so a read sent after an edit holds it already.

### 6. A refused edit

The window refuses at the key what §2's rules refuse, with the bell, as
today. An edit the main process refuses all the same (a change from
elsewhere in the same instant, or a rule the window lacks, which is a bug
the property test exists to catch) takes the window's edits from it onward
back: the lists on screen read again, the row travels back to where the
main process keeps it, the bell rings on it, and their history steps go.

### 7. What the window hasn't read (Question 3)

Three cases need rows the window doesn't hold:

- **Tab under a closed row that has rows.** The row opens, and its rows show
  above the moved row. A closed row reads no list (EA6); its facts say how
  many rows it has, and with none, Tab needs nothing.
- **A row going into a list sorted or grouped by a field.** Its place there
  depends on its value for that field, which a row's read doesn't bring.
- **The last row out of a wrapper.** The wrapper becomes a clone of its
  node, and the row shows the node's own text, tags and counts.

Recommended: read ahead when the caret settles in a row, beside the graph
membership's read (`useGraphMembershipUpkeep`): that row's case alone, one
read, and only when the next gesture from it would need it.

### 8. Undo and redo (Question 1)

A step of these gestures records its edit and the edit's inverse, the rows a
removal took included, so undo applies the inverse at the key and redo the
edit, by the same path. A step of any other kind lands as it does today.

### 9. Where it sits

- **EA10** reshapes how the window holds a long list, as a length and the
  windows it has read. §1's lists are read and changed through one
  interface, which EA10 implements over windows.
- **EA13** makes the main process's change sets the CRDT's operations. An
  edit reaches the document as any write does, through §3's services.
- **M7** edits on the phone with the same rules: §2's functions, with their
  tests as the cases a Swift port must pass.

## The gestures

| Gesture | Its edit | Read today before it paints | What the window needs |
|---|---|---|---|
| Tab | The row goes last under the row shown above, which opens | `is_clone_placement`, the row above's rows | The row above's clone mark (on the row) and its rows: shown when open; none, by its facts; read ahead when closed with rows (§7) |
| Tab under a clone | A wrapper takes the clone's place, the row under it | The same, and the reify | The clone's text, for the wrapper's label |
| Tab on the Tags page | The row goes into the tag's Template | The Template's rows | The tag's list |
| Shift+Tab | The row goes after its parent, in the grandparent's list | The grandparent's rows | That list, on screen since it holds the parent |
| Shift+Tab, a wrapper emptied | The wrapper becomes a clone of its node | The wrapper's block and rows, then the swap | The node's row (§7) |
| Enter | A new row after, before, or first under the row, with the tail; a task's box carried; the parent's child tags | `create_block` | The tail; the parent's tags and their child tags |
| Enter on an empty row | Shift+Tab, or the task's box off | — | — |
| Shift+Enter | A new first row under it, a wrapper first under a clone | The clone mark, the row's rows | As Tab |
| Backspace on an empty row | The row goes; a wrapper it empties as above | The delete, the wrapper's reads | Its counts, on the row |
| Backspace and Delete, a merge | The text joined (at the key already), the row to the trash, its rows under the one it joins | `canMergeAway`'s four reads, the note, two lists | The counts, tags and fields on the row, its note, the lists |
| Cmd+Shift+↑/↓ | The row swaps with the one above or below | — | The list |
| A selection's Tab and Shift+Tab | Each row's move | The lists | As Tab |
| Duplicate | Copies after the rows: the open ones' rows built in the window, a closed copy's by the main process | `duplicate_rows` | The rows, and their open lists |
| The tick | The box, the parents' counts, a repeat's dates, a tag's field the box maps onto | `set_task_state` | The row's state and dates, the tag's task setting |
| A drag's drop | Each row's move | The moves | The lists |
| A paste of lines | The row's head joined, a row for each line | `update_block`, then `create_block` a line at a time | The lines |
| A paste of whole rows | Rows built from the clipboard: Aleph's own, an indented outline, Paste as Clones | `paste_rows` | The payload, parsed in the window (`@aleph/org`); a clone's counts come with the answer |
| Undo, redo | The step's inverse, or its edit | The replay | The step |

## What you see

- **At the key**: the row travels from its old box to its new one on the
  spring rows travel on, from the key's frame. A row Tab opens grows on its
  tween with its rows already in it. Rows that arrive (Enter's, a paste's)
  fade in as today, a split's tail with none (`still`); rows that leave
  close their space.
- **The answer**: nothing moves, and nothing fades.
- **A refusal at the key**: the bell, and nothing moves, as today.
- **A refusal from the main process**: the rows travel back on the same
  spring, and the bell rings on the row.
- **Undo and redo**: the same travels, at the key.

## Tests

- `outline-edits.test.ts` (shared): each rule's cases, from the table.
- **The prediction, held to the main process** (a main-process test): random
  outlines on the workspace fixture, with clones, wrappers, tasks, sorted
  and grouped lists, tags with child tags and Templates, and random gestures
  on them. For each, the lists the window would hold are read, the edit is
  computed and applied to them, `apply_outline_edit` applies it to the
  index, and every list it touched is read again: equal, row for row, facts
  and times included. Every new write path a gesture takes joins it.
- `e2e/one-commit-edits.spec.ts` grows: each gesture's result in its key's
  commit (a frame sampler, as the Graph's probe has), three Tabs pressed
  fast land three levels in, an open row moves with its rows, an edit the
  main process refuses (by a test hook) travels back with the bell, undo at
  the key.
- **The probe**: `firstCommit − input` for each gesture, and the rows moved
  after the first commit, none. Three gestures join its catalogue: three
  fast Tabs, a merge, the tick.

## Order

One commit each, on main:

1. The path: `apply_outline_edit`, the window's landing of an edit, reads
   from before an edit, a refusal (§1, §3, §5, §6); `outline-edits.ts` with
   Tab and Shift+Tab; the property test.
2. Tab and Shift+Tab whole: the clone rule, the wrapper's collapse, the
   Tags page, a sorted list, the moved row's open lists, keys pressed in a
   row, the read ahead (§7).
3. Enter, Shift+Enter, Enter on an empty row, a paste of lines, child tags.
4. Backspace and Delete, Cmd+Shift+↑/↓, a selection's Tab, Duplicate, the
   tick.
5. Drops and pastes of whole rows; undo and redo. A second PR, if Question
   1 takes them.
6. The probe at four sizes, the ledger's "To check" closed, the roadmap, the
   backlog.

## Risks

- **The window's rules and the main process's drift apart** as features
  come. The property test fails on the first difference, and the window's
  check runs in every e2e run.
- **An edit waits behind a slow call** (a reload's rebuild, a large paste).
  The window shows it meanwhile, later edits queue behind it in order, and a
  reload's refresh of everything reads after them.
- **EA10 replaces how lists are held**: §9.

## Decide first

Answered 2026-10-26, each as recommended.

1. **How wide is the stage?** Recommended: every gesture that changes rows,
   the drops, pastes of whole rows, and undo and redo of them included, in
   two PRs, the keyboard's first. Or the keyboard's gestures and undo, the
   drops and whole-row pastes keeping their 25 to 80 ms; or the four named
   (Tab, Shift+Tab, Enter, a paste of lines), the rest filed.
   **Your answer: every row gesture**, in two PRs.
2. **Where the window keeps what it shows.** Recommended: its own edits on
   top of the lists it holds (§1, §5), a small change that EA10 reshapes with
   the lists. Or a store of rows in the window, every block and placement it
   has read, each list a run of ids, the edits applied there: a rewrite of
   `useChildren` and every list now, ahead of EA10, which would build on it.
   **Your answer: the edits on its lists.**
3. **Rows the window hasn't read** (§7). Recommended: read ahead when the
   caret settles, one read and only when needed. Or those three cases wait
   for their read, 15 to 55 ms as today, and every other case paints at the
   key. **Your answer: read ahead.**
4. **Configuration rows**: a tag's row on the Tags page, a tag's Fields,
   Properties' definitions. Recommended: they keep today's path, filed:
   their writes reshape fields and schemas the window doesn't hold, and
   they're seldom edited. Or they answer at the key too, their rules (a
   definition's unique name, one binding a field, a definition's place)
   moved to shared as well. **Your answer: today's path, filed.**

## As built (2026-10-26)

Built on main: 53e7102e (the path, Tab and Shift+Tab, the read ahead),
b0444129 (every other gesture), 32016ca6 and 3223b75e (fixes the full suite
and the probe found), and the docs with the probe's numbers. The keyboard's
gestures and the drops, pastes and undo landed together: their rules share
one file and one test, so the second PR became the same commit.

**The path** (§1 to §6), as planned. `apply_outline_edit`
(`electron/main/services/outline-edit.ts`) runs an edit's ops in one
transaction through the services that make each write, which take the
window's ids and times (`createBlock`, `reifyPlacementToWrapper`,
`convertToClone`, `updateBlock`, `setTaskState`, `setBlockNote`), and
refuses the edit whole when a row isn't where the window found it or a
write lands somewhere else. `DataVersion.landEdit` lands an edit in one
commit; the edit log brings a read sent before an edit up to it
(`reapply`); a refused edit's lists are read again (`settleEdit`), and its
step goes. `services/outline-edit.ts` records the step and sends the edit;
an undo or redo of a step made at the key replays at the key
(`replayAtKey`), and goes the main process's way when the window can't.

**The rules** (`@aleph/shared`, `outline-edits.ts`): `indentEdit`,
`outdentEdit`, `splitEdit`, `childEdit`, `linesEdit`, `swapEdit`,
`removeEdit`, `mergeEdit`, `tickEdit`, `indentRunsEdit`, `outdentRunsEdit`,
`dropEdit` and `rowsEdit`, landed by `applyOutlineOps`. Each returns null
for a case it can't make exactly, and the gesture goes the main process's
way, as before. `movesInsideItself` and `movesDoneOutOfSight` are the
window's own refusals. A row's content kind is the SQL rule ported
(`content-kind.ts`, held to it by `content-kind-sql.test.ts`).

**The read ahead** (§7, `hooks/useReadAhead.ts`, `readAheadAround`), 60 ms
after the caret settles in a row: a closed row's rows, the row above's and
its own, up to 500 rows; what a row made beside it or under it takes
(`child_tags_under`); the node an emptied wrapper becomes; and a move into
a list a view orders (Tab into the row above, Shift+Tab out of the parent),
the list read as the main process lists it with the row in it
(`preview_outline_edit`, the edit written and rolled back), landed as read
(`EditLanding.overrides`).

**At the key**: Tab and Shift+Tab (under a clone, out of a wrapper, into
and out of lists a view orders, three pressed at once), Enter (a split, a
row above, a first row), Shift+Enter, Enter on an empty row, a paste of
lines, Backspace on an empty row, Backspace and Delete merges,
Cmd+Shift+↑/↓, the tick, a selection's Tab and Shift+Tab, a drop, a paste
of whole rows, Duplicate, and undo and redo of each.

**What keeps today's path**, the rule's null: a configuration row's
gestures (Decide first 4, filed 2520b573), but for those at the key since
2026-11-20 (Configuration rows, below); Enter, a paste or a Duplicate under a block
whose tags give its rows a tag where the tags tick the row, where the row
brings a box they don't give, where a row it makes would open on rows its
tag's Template seeds, or where a pasted or copied row holds rows of its own
while the tag seeds rows or gives a tag in turn (Rows made under a block
whose tags give its rows a tag, below); a tick, Enter, a merge or a paste in a list
a view orders (the write may move the row there); a repeating task's
tick; a done task put under a parent whose view hides done tasks, or under
one no list on screen shows; a wrapper with other places; a merge of a
file's row, or of a row whose view hides done tasks; a paste of a cut, of
Paste as Clones, of another workspace's rows, of rows with tags, fields, a
kind, a view, dates or links to nodes, of Org whose headings carry IDs, or
onto an empty page; a Duplicate of rows the copy below refuses (Duplicates
copied whole, below), or of rows whose rows the window hasn't read. A paste
and a Duplicate at the key make
every row with a fresh ID, a copy's text, note, box and `CLOSED:` time
kept (`RowFacts.dated` tells a row with planning dates, which a copy
keeps, apart).

**What lands with the change set**, as the target says: a clone made a
wrapper (its node's other rows' clone marks and counts); a link alone on a
row made or taken away (the same, for the node it names; since 2026-11-20,
`docs/plans/exact-clones.md`); the mention counts
and link tints of the nodes a written, made or trashed text links to;
labels following a rename; the Library's filing (a stand-in filed under its
new parent, the Library's own row); a write pointing a link at the node its
target stands for (`canonicalizeContentLinks`, the label kept); a list a
view orders showing a block whose text, note or box changed, or a row
changed elsewhere; a task opened again under a parent hiding done tasks.

**Rows made under a block whose tags give its rows a tag (2026-11-20,
backlog, Performance).** As the caret settles in a row, the window reads
ahead what a row made under the row's parent and under the row itself
takes, once per block (`made_under`, `MadeUnder | null`, null where it
takes nothing): the main process makes a row with no text last in the
list, gives it the child tags, reads it back alone and rolls it back in a
savepoint. The read takes 0.7 to 1.9 ms of the main process's time (2.4 ms at
the 95th percentile, 9 ms cold) at 8,333 and 57,506 blocks, flat between
them, and reads none of the block's rows (`statement-scans.test.ts`). Enter, a paste of lines, a paste of rows and Duplicate then
make their rows at the key, each dressed with that read (`madeRow(op,
links, under)`): its tags, their box, its fields, the count of rows its
Template seeds, its places. The row keeps its own text, ids and time, and
the main process keeps that time where the row took child tags
(`applyCreate`). A row its Template seeds is made closed; the seeded rows
come with the change set. The main process's way stays where the read
hasn't answered and in the cases listed above (`takesUnder`, `rowsEdit`).
A change set naming a tag, a tag's settings, a global setting, the block's
fields or a block the read depends on (`MadeUnder.reads`) forgets the
read, and the latest reads are made again at once (`lib/child-tags.ts`).
Held by four cases in `outline-edits.test.ts`, the walk in
`outline-edit.test.ts` (seed 0x9ab3, a sixth of its steps leaning toward
blocks whose tags give a tag), and five first-frame cases in
`e2e/at-key.spec.ts`, undo and redo among them.

**Configuration rows, 2026-11-20** (backlog, Performance, filed from
Decide first 4). On a tag's row on the Tags page, a definition in
Properties, a tag's Fields or Template, and the rows directly in them
(`configRowOf`), three gestures go at the key. The Tab and Shift+Tab the
main process always refuses ring in the key's frame and send nothing
(`configMoveRefused`): a definition's, Fields' and Template's own, and
Shift+Tab out of Fields or Template. Enter makes an empty row
(`configSplitEdit`): above a field or a tag, or after it with the caret at
its end, the tag in a Tags list in your order. Enter on Fields or Template
makes its first row inside (`slotEdit`). The rest keeps the main process's
way: a Tab the main process makes (a tag into the Template of the tag
above, a field under the field above), Enter that splits a name in a
tag's Fields (a rename every row carrying it reads, which another's name
refuses), Enter on a
definition (the window draws one from its read of the definitions), on a
row of a Template, or in a list a view orders, and every other gesture on
these rows. A row made in a tag's subtree brings the tag's Template to each
block carrying it: those copies land with the change set. Held by
`outline-edits.test.ts`, a walk of its own in `outline-edit.test.ts` (seed
0xc0f1, 600 steps), and five first-frame cases in `e2e/at-key.spec.ts`.

**Duplicates copied whole, 2026-11-20** (backlog, Performance;
`docs/plans/every-paste-at-the-key.md`, stage 1). A Duplicate of rows with
tags, fields holding values, planning dates, a view, Template copies, a
clone row or links to nodes paints at the key: the window builds each copy
from its source row (`copyEdit`, `copiedRow`), its text as its heading reads
back (`@aleph/org`'s `headingAsLoaded`), and sends one `CopyOp`, which the
main process runs through the paste's own code (`copyRowsAt`) with the
window's ids, positions and time. Plain rows keep `rowsEdit`. It stays the
main process's way for a row with a kind, a clipping or a code block, a row
below the top with other places, a row whose tag fields show empty, a view
with rows, a link to a node gone, and under a block whose tags give its rows
a tag. Held by `outline-edits.test.ts`, a walk of its own in
`outline-edit.test.ts` (seed 0xd0c5, 500 steps, 282 copies), and a
first-frame case in `e2e/at-key.spec.ts`.

**Enter inside a name, 2026-11-21** (backlog, Properties & tags, your
answer of 2026-11-20). Enter with the caret inside a tag's name on the Tags
page, or a field's name in Properties, rings in the key's frame and sends
nothing (`configSplitRefused`); it used to rename the row alone, its
carriers keeping the old name, and make a second tag of the tail with no
Fields. At the name's start or end Enter keeps making an empty row above or
after it, and a name is changed by typing in its row. `applyOutlineEdit`
refuses an edit that writes such a name and makes a row holding text, so no
other caller splits one. Held by `outline-edits.test.ts`, the walk above
(every split inside a tag's or a definition's name refused, nothing
written) and three more first-frame cases in `e2e/at-key.spec.ts`.

**Found on the way.** A row moved by Tab or Shift+Tab remounts under its
new parent, and its editor took the caret in a timeout: the second of
three Tabs pressed at once fell on the page. The caret now goes in a
microtask, after the commit's effects and before the next key
(`OutlinerContext.registerBlock`). Three bugs both paths share, filed:
emptying a wrapper that has other places trashes it from all of them; a
row whose view hides done tasks keeps them out of the gestures that take
its rows (a merge leaves them under the row it trashes, Backspace on it
trashes them, and a row made at a list's end can take a hidden task's
position); and a merge whose leaving row holds a node already under the
row above half-happens on the main process's way (at the key it rings and
changes nothing).

**Tests.** `outline-edits.test.ts` (shared, 29 cases); the prediction
(`electron/main/services/outline-edit.test.ts`): a 600-step walk over the
writer's workspace with views set as it goes, every gesture above on
random rows, every list read back equal to the window's, row for row,
facts and times included, and every refusal foreseen; checked over a
hundred seeds while it was built. `row-facts.test.ts` (`repeats`,
`dated`), `plain-paste.test.ts`, and `e2e/at-key.spec.ts`: each gesture's
first frame is its settled outline.

## Measured (2026-10-26)

The probe at 32016ca6 (`<size>-p4` in `audit/results/`), with three
gestures added to its catalogue (three Tabs and three Shift+Tabs pressed
at once, the tick, a merge). Each cell is the time from the key's event to
the first commit it causes, in ms (`firstCommit − input`), on the probe's
day, 14 rows at every size. EA6's run predates the key's stamp, so its
column counts from the counters' reset, a few ms earlier:

| Gesture | 6k | 25k | 50k | 100k | EA6, from the reset |
|---|---|---|---|---|---|
| Tab | 6 | 9 | 13 | 27 | 15 / 12 / 17 / 55 |
| Shift+Tab | 12 | 11 | 7 | 29 | 25 / 27 / 48 / 35 |
| Three Tabs at once | 7 | 8 | 41 | 14 | |
| Three Shift+Tabs at once | 9 | 9 | 13 | 21 | |
| Enter, a new row | 14 | 14 | 13 | 15 | 21 / 14 / 12 / 14 |
| The tick | 3 | 6 | 6 | 21 | |
| A merge | 14 | 14 | 17 | 22 | |
| A drag's drop | 23 | 22 | 32 | 52 | 51 / 54 / 53 / 67 |

- **Each gesture makes one call, and nothing waits for it.** Every one
  above sends one `apply_outline_edit` (1.4 to 19 ms of the main process's
  time, at 6k and 100k) and paints before its answer; `at-key.spec.ts`
  holds each first frame to the settled outline.
- **The target is met in part.** The plan asked for the first commit
  within one frame, 8 ms at 120 Hz, at every size. The tick makes it up to
  50k (3 to 6 ms), Tab at 6k (6) and the fast Tabs up to 25k (7, 8); Enter,
  Shift+Tab, a merge and a drop take one to two frames at 6k (12 to
  23 ms), and at 100k every gesture's first commit comes 14 to 52 ms after
  its key.
- **What grows is the page, not the workspace's reads.** The probe's day
  shows the same 14 rows at every size, and the other years' same day
  under them (the ledger's To check, "A day's page grows with the years"):
  a Tab renders 46 rows at 6k, 54, 64 and 84 at 100k, every row on screen
  rendering for the travel. That is the likeliest cost, to profile before
  any change (filed, Performance).
- **The paste fell back in this run.** The probe tags its row just before
  the paste, and a tag change forgot what rows made under a block take, so
  the paste's Enter went the main process's way (`create_block`, 16 to
  88 ms). Fixed after the run (3223b75e, a test in `at-key.spec.ts`); the
  next run measures it at the key. Undo, redo and delete in the catalogue
  undo a tag and delete by Cmd+Shift+Backspace, both still the main
  process's way.
- **One outlier**: three Tabs at once at 50k came 41 ms after the key, in a
  run with one 55 ms frame and no long task; 25k and 100k took 8 and 14.
