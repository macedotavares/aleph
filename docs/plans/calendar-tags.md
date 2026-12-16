# Calendar tags

Backlog macedotavares/aleph-backlog#59, from your Inbox of 2026-11-19: in
Settings › Calendar, a tag of your choosing for each level (year, month,
day), carried by every node of that level, past ones included, so that days
can carry useful searches in their tag's Template (tasks, reminders,
ongoing projects). Taken off, the tag leaves its fields and Template rows
behind.

**Status: parts 1 and 2 built 2026-12-12** (the setting, the implied tag,
the properties on days, Settings › Calendar's three rows), **part 3 built
2026-12-16 for days** (the Template's rows drawn on a day) and **part 4**
(its searches run while the day is on screen). Part 5 (the phone) is not
built: see What is built, at the end. Planned 2026-12-09
(cloud, `claude/ecstatic-hamilton-n6gj8c`).

## Your answers so far (2026-11-20)

1. **The tag is implied by the setting.** Every day shows the tag's fields
   and its Template's rows. Nothing is written for a day until you fill
   one of its fields or change one of its rows, so empty days stay out of
   the files and nothing grows with the years. This is a second way for a
   node to carry a tag, and every reader of tags learns it.
2. **No chip.** A level's own tag draws no chip on its days, months and
   years. It is managed in Settings › Calendar.
3. **One tag a level**, with three pickers. A tag that extends others
   combines them.

Taken as, the same day: days never file in the Library, tagged or not; a
day made later carries the tag from its making; the phone shows a day's
fields and Template rows as it does for any tagged node.

## Your answers of 2026-12-12

1. **A written day in Emacs**: its heading carries no tag in the file.
2. **"Due on this day"**: an item of its own, outside this plan.
3. **Undo of the setting**: choosing or clearing a level's tag takes no undo
   step.

## What exists

- **Tags in the index**: `block_tags`, which 75 files of the main process
  read (search by tag, the Tags page's counts, the fields a tag gives, the
  Library's filing, the snapshot, the clone rule and more).
- **A tag's Template** is copied onto each node it is on, and the rows you
  delete from a copy are remembered (`:TEMPLATE_DELETED:`,
  `docs/plans/template-rows-you-delete.md`).
- **Rows drawn from no block**: a tag's page draws its Template while it
  has none (`lib/tag-slots.ts`, `unwritten:template:<tag>`), and its + row
  or Enter makes it. TQ5 draws a path's rows the same way.
- **The Library files every tagged node** (`services/library-filing.ts`).
- **Empty calendar nodes stay out of the files** (EA12c).
- **Kept searches** (P5, EA8): every search node is kept current after
  every write.
- **Settings › Calendar** (`CalendarSettingsSection.tsx`): Continuous
  scrolling today.

## Decided (the cloud's, 2026-12-09; each yours to change)

- **The setting names each tag by its id** (`calendarTags: { year, month,
  day }` in `.aleph/settings.json`, kept in the index like every setting).
  A tag you rename keeps its level (rule §12). A tag sent to the Trash
  leaves its level empty. Restored, it takes the level back.
- **The implied tag is a row of the index, marked as implied.**
  `block_tags` gains `implied` (a migration). For each existing node of the
  level, one row says the setting gives it the tag. Every reader that only
  reads tags sees it with no change: search by tag, the Tags page, the
  fields a tag gives, extends. The places that must tell implied tags
  apart learn the mark:
  - the files write no implied tag;
  - the chips draw none;
  - the Library's filing skips calendar nodes altogether;
  - the snapshot sends it, so the phone shows the fields;
  - the document between your devices leaves it out, since each device
    derives it from the setting it already shares.

  A load adds the rows from the setting after reading the files, so the
  index stays what a load builds. Changing the setting swaps the level's
  rows in one statement, past nodes included. That is a few thousand rows
  over years of days, read and written once.
- **Fields**: a day shows the fields its level's tag gives, empty. Filling
  one writes the value as any value is written, in the day's Properties
  outline. The day is then written to its file, its heading carrying no
  tag. Removing the tag later leaves the value where it is, a field of the
  day's own, as removing any tag does today.
- **Template rows**: on a calendar node, the tag's Template rows are drawn
  from no block (`unwritten:calendar-template:<node>:<row>`), as a tag's
  page draws its Template. They show where a copy would stand, and are
  never written. Changing one makes its copy, the rows above it in the
  Template first so the order holds, in one undo step: editing its text,
  ticking it, adding a row under it, or moving it. Deleting a drawn row
  records it in `:TEMPLATE_DELETED:`, which writes the day. Taking the tag
  off removes the drawn rows and leaves the copies that were made.
- **Searches in a day's Template** stay drawn, and run only while their day
  is on screen, through `executeSearchQuery`, never kept by P5. A thousand
  days of a Template search then cost nothing until you look at one. A
  search you change on a day becomes that day's own search node, kept like
  any other.
- **Months and years** work the same as days, each with its own tag.

## States and motion

- **Settings › Calendar** gains three rows, Year, Month and Day, each with
  a tag picker and a × to clear it (the settings layout's rows, D13). A
  change applies at once, with no motion of its own; a day on screen
  redraws in place.
- **A day's drawn Template rows** look like the rows they will become,
  with no mark of their own, as a tag page's drawn Template does. A drawn
  row becomes a real one in place, with no motion. Whether they need a mark
  is for the first look on the Mac.
- **A level's tag removed**: its drawn rows leave as a view's rows leave,
  at once. Fields and rows you filled stay.

## Parts

1. **The setting and the implied tag**: the settings key; the migration;
   the load's rows; the setting's swap; no chip; the Library's skip; the
   files' skip; Settings › Calendar's three pickers. Tests:
   - `calendar-tags.test.ts`: a load equals the index after the setting
     changes, past days included;
   - a rename keeps the level (rule §12, joining `places.test.ts`'s
     renames);
   - the Tags page counts days;
   - search by tag finds days;
   - `e2e/calendar-tags.spec.ts`.
2. **Fields on days**: the day's fields table shows the tag's fields;
   filling one writes the day. Tests: the file after a filled field, and
   after the tag is taken off.
3. **Template rows drawn on calendar nodes**, made on change, deleted into
   `:TEMPLATE_DELETED:`. Tests: an empty day writes nothing; a changed
   row writes the day with its copy; undo takes the copy and the day's
   heading back.
4. **Searches in the Template**, run on screen only. Its efficiency step:
   "a day with a Template search, opened" at 100k blocks.
5. **The phone**: shows the fields and the drawn rows, from the snapshot.

## Questions before code

1. **A written day in Emacs**: once a day is written (a field filled), should
   its heading carry the tag in the file, so plain Emacs shows why it has
   the field? The plan says no: the setting implies it, and the value stands
   on its own.
2. **"Due today" searches**: your example, days surfacing tasks or
   reminders, needs a clause that reads the date of the day the search sits
   on ("due on this day"). Should that clause be part 4, or an item of its
   own?
3. **Undo of the setting**: should choosing or clearing a level's tag be one
   undo step, as a tag's other changes are? Settings take no undo today.

## Settled while building (2026-12-12)

What the plan left open, taken from the design a fresh build would choose.
The first seven change what you see against the plan's words.

1. **A search lists no day for the tag.** Searches list no year, month or
   day, whatever they carry (the rule every search keeps). The Tags page's
   count and the tag's own page do include them. The plan's "search by tag
   finds days" is left out.
2. **None clears a level.** The row is the one Settings › PDFs uses for its
   default tag, whose picker offers None. It has no × of its own.
3. **A replaced tag leaves its level empty.** The setting names the tag by
   its id. A tag replaced by another, or a restored tag joined into a live
   tag of its name, no longer exists under that id. Choose the new tag in
   Settings › Calendar.
4. **What the level's tag gives, and what it leaves out.** It gives the
   tag's properties, the Tags page's count, the tag's page list, the Graph's
   link from each day to the tag, and the tag for new children (a tag's
   Children setting) to rows made in a day. It gives no chip, no default
   values, no checkbox, no colour on links to the day, no copy of the
   Template (part 3 draws its rows), and search by meaning reads the day
   without it.
5. **The same tag added by hand on one day** becomes that day's own tag:
   it shows its chip and is written in the file. Removed there, the level's
   tag stands again. A level's tag cannot be removed from a single day.
6. **A filled property after its level is cleared** reads "No tag gives
   this field any more" until the workspace is next opened, as after any
   tag's removal. From then it is the day's own property.
7. **The phone** shows a day's filled values, which the snapshot holds as
   any value. It shows no empty property for the level's tag and no chip:
   the snapshot leaves the implied tag out of a node's tags, since the
   phone draws every tag it is given as a chip. The plan's "the snapshot
   sends it" waits for part 5, which needs a build of the phone app.
8. **The key** is `calendarTags` at the settings' top level, a leaf for
   each level, so two devices changing two levels both keep theirs.
9. **Upkeep is by explicit settles**, with no SQL trigger:
   `settleCalendarTags` for the whole Calendar (a load, an open on the kept
   index, the setting's change, the level tag's Trash and restore, another device's change to any of
   them; a rename rewrites the rows' name as it does every tag row's) and
   `settleCalendarTagsOf` for the nodes one write touches (a day made, a
   reload, another device's rows, a tag removed by hand, a version
   restored). With no level naming a tag, a write pays one cached lookup.
10. **A real tag row of the same name stands alone.** The index holds one
    row a node and tag name, real or implied.

## Settled while building part 3 (2026-12-16)

What part 3's words left open, taken from the design a fresh build would
choose. The first two wait for your word.

1. **Days only.** A row straight under a year or a month is read as a
   month or a day by its place, in Aleph and in the files. A year's or a
   month's Template rows have nowhere to be written until that changes,
   which is a change to the files' format. Not built: your call.
2. **A drawn row carries its copy's ids.** The plan named the drawn rows
   `unwritten:calendar-template:<node>:<row>`. The window gives each one
   the ids its copy will take. The copy then lands in the drawn row's
   place with nothing redrawn and the caret kept, which the plan's "in
   place, with no motion" and the first-frame rule for rows both ask.
3. **One undo takes back the gesture and the copy it made**, whatever
   the gesture: typing, Enter, Tab, a tick, a move, a delete, a tag, a
   property, a paste.
4. **Opening a drawn row's page makes its copy**, as an undo step. A page
   shows a block.
5. **Which rows are made with a row.** The row, the drawn rows it stands
   under, and the drawn rows above it in its list. A row you put among
   drawn rows makes those before its place and the one after it. A delete
   makes its row alone.
6. **A deleted drawn row passes through the Trash.** Its copy is made and
   trashed in one step, as a deleted copy is on any tagged node, so the
   Trash lists it and an undo brings it back.
7. **The main process answers which rows a day draws** by running the
   Template's copying for that day and rolling it back. One rule then
   decides the copies and the drawn rows. The cost is one pass over the
   day's own rows, each time the day is read.
8. **A long day** (read in parts) shows its drawn rows as a group above
   its rows.
9. **A day carrying the tag from its level** is the node its copies
   belong to, so a copy deleted under it is recorded on the day.

10. **A drawn search's results follow your writing a second late.** No
    result is kept for a drawn search, so nothing tells the window when a
    new row starts to match. It runs again when a row it lists changes,
    when the Template search's query changes, and once you have stopped
    writing for a second. A search kept like any other updates at once.
11. **"This node" in a Template search** is the day, on a drawn search and
    on its copy alike.

## What is built (2026-12-16)

Parts 1 to 4, for days. The engine's description is `docs/engine.md`, The
Calendar's level tags. The tests: `calendar-tags.test.ts`,
`drawn-template.test.ts`, `document/devices-calendar-tags.test.ts`,
`org-sync/reload-calendar-tags.test.ts`, `src/services/drawn-edits.test.ts`,
`e2e/calendar-tags.spec.ts`, `e2e/calendar-template.spec.ts`. Part 4's
efficiency step is `audit/day-template-search.spec.ts`, its numbers in
`docs/efficiency-audit.md`. The budget for
"choose a Calendar level's tag" is in the catalogue (#1590).

Still to build:

- **A year's and a month's Template rows** (item 1 above).
- **Part 5**, the phone.

## Not in this plan

- A search clause for "due on this day" (your answer of 2026-12-12: an item
  of its own).

- Tags for weeks, or for a calendar of your own.
- Moving existing day content under the tag's Template.
