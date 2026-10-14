# T9 — Tag-driven tasks

`docs/roadmap.md`, phase 1, T9: "A tag can mark every node carrying it as a
task, so `#task` turns a plain block into a checkbox block. The checkbox maps
onto one or more values of one of the tag's fields, the way Tana does it:
ticking the box sets `status = Done`, unticking restores the prior value."
`TASKS.md`, Next up: "A tag turns its nodes into tasks, and the checkbox maps
onto one of the tag's field values, the way Tana does it." Planned
2026-09-30, on O8's checkbox (`docs/plans/o8-task-blocks.md`) and T7's
lineage (`docs/plans/t7-tag-inheritance.md`).

**Status: shipped 2026-09-30.** All seven questions were answered the same
day, the last four as recommended: an untick always sets Not done; the box
goes with the tag; a field with Fixed options or a Boolean can be mapped;
the keyword wins over the field after an edit outside Aleph. Checked by
`services/tag-tasks.test.ts` (14 cases) and `e2e/tag-tasks.spec.ts`. Where
the build differs from the text below is under As built, at the end.

## Answered (Miguel, 2026-09-30)

1. **Unticking with no earlier value** sets the field to the tag's
   not-done value: "whatever has been defined as the state for unticked",
   the field's first option until someone picks another.
2. **One block can stop being a task and keep the tag.**
3. **The nearest tag decides**: a tag that extends another overrules it,
   as with a field's Required flag.

## What it is

A tag's settings gain task rows, under Colour and Extends:

```
◦ Task · On
◦ Checkbox sets · status
◦ Done · Done
◦ Not done · Todo
```

- **`◦ Task`** makes every block carrying the tag, or a tag below it, a
  task: O8's checkbox, Org's `TODO` / `DONE` keyword in the file.
- **`◦ Checkbox sets`** maps the checkbox onto one of the tag's fields, own
  or inherited, or onto nothing (a checkbox alone).
- **`◦ Done`** and **`◦ Not done`** name the two values. Not done defaults
  to the field's first option (answer 1).
- **Both ways.** Ticking sets the field to Done, unticking to Not done.
  Picking Done in the field ticks the box; picking anything else, or
  clearing it, unticks it.

A child tag with no task rows of its own takes its parent's, shown as
`◦ Task · From #task`; setting any of them on the child overrules the
parent's whole set (answer 3).

## The model: the tag gives the box, the block keeps it

The same shape as T7's fields and templates: the tag seeds, and what it
seeded is the block's.

- **Given** when the tag is applied, and to every block the tag reaches at
  once when it starts making tasks (its own `◦ Task`, a parent's, or an
  Extends change that brings one in). An unticked box, or a ticked one when
  the field already holds Done.
- **Kept** as the block's own keyword, as O8 keeps it. "Remove checkbox"
  takes it off one block and leaves the tag (answer 2). The file then holds
  the tag and no keyword, which is how that block stays a plain row: the
  loader gives no box.
- **Taken away** when the tag comes off, or its tasks are turned off,
  unless another of the block's tags makes it a task (Q5). The field keeps
  its value.

## Decide first

**Q4. Unticking a box that was ticked from another value.** `status` was
Doing; a tick sets Done; an untick sets… The roadmap wrote "restores the
prior value". To survive a relaunch, the value before the tick has to be
written in the block's drawer, a line of its own (`:TASK_BEFORE: Doing`).
The other answer: an untick always sets Not done, and undo, straight after,
gives Doing back.
Recommended: always Not done. It is what Tana does, and what your answer 1
names; the drawer stays clean. **Answered 2026-09-30: always Not done.**

**Q5. When the tag comes off a block, or the tag's tasks are turned off.**
(a) The box goes, unless another of the block's tags makes it a task; a
ticked box goes too, and the field keeps its value. (b) The box stays, as
template rows stay.
Recommended: (a). The box came with the tag, and a tag's tasks turned off
should leave no boxes behind on hundreds of blocks. **Answered 2026-09-30:
(a).**

**Q6. Which fields the checkbox can set.** (a) A field with Fixed options,
and a Boolean (ticked is `true`). (b) Fixed options only.
Recommended: (a). A Boolean `done` is the simplest status there is.
**Answered 2026-09-30: (a).**

**Q7. An edit outside Aleph that leaves the keyword and the field
disagreeing** (Emacs toggles `TODO` to `DONE` and leaves `:status: Todo`,
or the reverse). (a) The keyword wins, and the field follows at the next
load. (b) The field wins.
Recommended: (a). The keyword is what Emacs's own commands and its agenda
change. **Answered 2026-09-30: (a).**

Decided here, as the plan's default: a mapped field with several values
takes one on a tick or an untick. Done replaces what it held, as a single
pick does.

## The org file

A tag's drawer gains four keys after `:EXTENDS:`, only when set:

```org
**** task
:PROPERTIES:
:ID: …
:CREATED: …
:UPDATED: …
:COLOR: teal
:TASK: on
:TASK_FIELD: [[id:5e1…][status]]
:TASK_DONE: [[id:7a2…][Done]]
:TASK_TODO: [[id:7a3…][Todo]]
:END:
```

- `:TASK:` is `on` or `off`; `off` is a child overruling a parent.
- The field and the two options are links, so a rename follows; the writer
  gives each its current name. A Boolean field has no `:TASK_DONE:` or
  `:TASK_TODO:`.
- A tagged block is written as O8 writes a task: the keyword on the heading,
  and its field value on its drawer line as today.
- The four keys join the reserved names in `org/src/types.ts`; CLAUDE.md's
  rule 1 gains them beside `:COLOR:` and `:EXTENDS:`.

## The index

V29, `tag_tasks(tag_id PK → blocks, mode 'on' | 'off', field_id,
done_id, todo_id)`, keyed by the tag block's id as `tag_colors` and
`tag_extends` are; a trashed tag keeps its row, for undo. A tag's
effective task setting is the nearest tag up its lineage with a row
(`lineageOf`, T7), read through the cached tag graph. A block's mappings
are its tags' effective settings, one per field.

## Services

- **`setTagTask(ctx, tagId, patch)`** (`services/tag-tasks.ts`): writes the
  row, then gives or takes boxes on every block the tag reaches, set-based,
  and returns a receipt (the blocks whose box it changed, with their state
  before) for undo.
- **`setTaskState`** (O8): after the keyword, each mapping sets its field
  (a tick sets Done; an untick sets Not done). Taking a box off changes no field.
- **The field's writes** (`addPropertyValue`, `removePropertyValue`,
  `rebindPropertyValueRef`, and `updateBlock` on a Boolean value's block)
  end in `syncTaskFromField(holder)`: a mapped field holding Done ticks, any
  other value or none unticks, on a block that has a box.
- **`addTag`** gives the box (Model, Given); **`removeTag`** takes it away
  by Q5.
- **The loader** gives and takes no box (the file's keywords are the
  truth), and reconciles a disagreement by Q7. Until 2026-10-14 it took the
  box off a tagged block no tag made a task, dropping a `DONE` typed in
  Emacs (TASKS.md, your answer of 2026-10-13: keep it).
- **Undo**: `setTagTask` as one step with its receipt; a tick that sets the
  field is one step (O8's `setTaskState` command, with the values it
  replaced).

## The tag's page

`TagSettingsRows` gains the four rows, as `SettingRow`s (D13):

- `◦ Task · Off | On`, or `From #task` first when a parent sets it.
- `◦ Checkbox sets`: Nothing, and the tag's fields, own and inherited, of
  the types Q6 allows.
- `◦ Done`, `◦ Not done`: the field's options (its `Options` container).
  Shown for an options field; a Boolean needs neither.

## Search

O8b's task criteria read the keyword, so a tag-driven task is found as any
task is. A search for `status is Done` and one for "Task is done" agree,
since the two stay in step.

## Tests

- **File**: the four keys round-trip, links follow a rename of the field
  and of an option, byte-stable; a tag with none saves as before.
- **Services** (`tag-tasks.test.ts`): applying a task-making tag gives an
  unticked box, a ticked one when the field holds Done; a tick sets Done,
  an untick Not done (first option by default); picking Done ticks, another
  value unticks; "Remove checkbox" on one block keeps the tag and survives a
  reload; a child's `off` overrules its parent; the nearest mapping wins;
  turning tasks on reaches every block below; Q5's rule; Q7's rule.
- **E2E** (`tag-tasks.spec.ts`), the roadmap's verification: `#task` with
  `status` options Todo, Doing, Done, made task-making; tick a block and
  `status` reads Done, in the file too; untick and it reads Todo; pick Done
  in the field and the box ticks.

## Docs

Spec §5.4 (tags) and the task section; CLAUDE.md rule 1; roadmap T9 marked
shipped and archived; `TASKS.md` ticked.

## Size

M, as the roadmap has it: storage and the loader (S), the services and the
two-way sync (M, most of the risk: every value write path ends in the sync),
the settings rows (S), tests (S–M).

## As built

- **Done defaults to the field's last option**, as Not done defaults to its
  first, until someone picks. A tag mapped onto a field with no options maps
  nothing.
- **Setting a task keeps the two values it resolves to** (2026-10-09,
  `pinned` in `tag-tasks.ts`): `:TASK_DONE:` and `:TASK_TODO:` are written
  whenever a task is set on a field with options. A Done left to the default
  moved when "em curso" was added at the end of #tarefa's estado, and the
  next load would have set 92 done tasks to it (`TASKS.md`). A tag written
  with none keeps the defaults; a Boolean needs none.
- **A child's page** offers `From #task · On` first on `◦ Task` when a tag
  above it has a setting (`TagTaskInfo.parent`); any pick on a child that
  follows makes a setting of its own, starting from the parent's.
- **Changing Extends gives and takes boxes** too, by the same rule, and its
  receipt carries them for undo; so do taking a tag off a block and deleting
  a tag (`removeTag`, `DeletedTag.tasks`). The undo of each puts every box
  back in its state and every field as it was (`undoTagTask`).
- **A tick's undo is exact**: `setTaskState` returns the mapped fields as
  they were, and the undo puts them back (`restoreTaskFields`), Doing and
  all.
- **Both directions redraw.** A tick bumps the block's properties; a field
  emptied, or a Boolean edited, bumps the holder's row, since a value cell
  can't name the block that holds it.
- **The loader's pass** (8b) puts every mapped field in step with its
  keyword, and skips the work in a workspace where no tag makes tasks.

