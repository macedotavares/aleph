# O8 — Task blocks: a checkbox, and a count of what's done

Roadmap Part 3, Stage O8. The item under "Next up" in `TASKS.md`.

**Status: shipped 2026-09-26.** The four questions were answered the same
day, each with the recommended option. What the build changed or added is
under "Built" at the end.

## What it is

Any content block can be a task: a checkbox on its row, unticked or ticked,
kept across restarts. A row with tasks directly under it shows how many are
done ("2/5"). This is the outline half of tasks; the tag half (a tag that
makes its nodes tasks, a checkbox mapped onto a field) is Part 1 Stage 9 and
builds on this.

## Design

### The org file

Org's own keywords on the heading, as the roadmap decided:

```
*** TODO Buy milk
*** DONE Call the plumber  :home:
```

- **Read.** After the stars, a heading that starts with `TODO` or `DONE`
  (upper case, then a space or the end of the line) is a task in that state,
  and the keyword is not part of its text. `todo`, `Todo`, and a keyword
  anywhere else in the heading stay text. Other keywords (`NEXT`, `WAIT`,
  `#+TODO:` lines) stay text too: richer states belong to a tag's field in
  Stage 9.
- **Write.** The keyword goes between the stars and the text, before the
  tags. A task earns no drawer of its own: the keyword is on the heading.
- **Emacs's `CLOSED:` line.** Org can write a `CLOSED: [date]` line under a
  heading when a task is done. Aleph writes none; one written by Emacs reads
  as the first line of the note, as any body text does today.
- **A row whose text starts with "TODO ".** The file cannot tell it from a
  task, so it reloads as one (Q4).

### Storage

A new column, `blocks.task_state` (`NULL` · `'todo'` · `'done'`), in a new
migration (V22). The org file stays the source of truth; the loader fills
the column from the keyword. Shared type first: `TaskState = 'todo' |
'done'`, `Block.task?: TaskState`, and on a row `taskCount?: { done: number;
total: number }` for its direct children.

### The row (rule §10)

A decoration on `OutlineItem`, keyed off the block, so the checkbox appears
wherever the row does: outlines, references, search results, clone pills.

- **Where it may appear:** content blocks. Anchors, calendar years, months
  and days, tag blocks, property definitions, their containers, search nodes
  and value cells take no checkbox (`decoration.task: boolean`, false for
  those roles).
- **The checkbox** sits between the bullet and the text. Clicking it ticks
  and unticks without moving the caret. The bullet stays the custom SVG.
- **Done** (Q2): the text is struck through and muted. Children are left as
  they are.
- **The count** (Q3): "2/5" after the text, on any row with tasks directly
  under it, open or collapsed. Only direct children count, as the roadmap
  says.
- **The hoisted title** of a task shows its checkbox too. `HoistTitle` is
  still its own renderer (audit R12), so it gets the same component; no
  second implementation of the state.

### Gestures

- **Cmd+Enter** (Q1). Today it falls through to Enter.
- **The row menu:** "Add checkbox", or "Remove checkbox" on a task.
- **A selection:** Cmd+Enter ticks every selected task, or unticks them all
  when all are ticked; plain rows in it become tasks. One undo step (O3).
- **Typing** (Q4): at the start of a row, `[] ` makes a task, as `? ` makes
  a search node.
- **Undo:** one command, `setTaskState { blockId, before, after }`.

### Main process

`setTaskState(ctx, blockId, state | null)` in `services/blocks.ts`: refuses
a block that may not be a task, writes the column, requests a sync.
`getChildren` adds `taskCount` with one grouped query over the children's
children. `serialize-data.ts` gathers `taskStates`; `packages/org` reads and
writes the keyword.

## Questions (decided 2026-09-26, user)

- **Q1. Cmd+Enter. Decided: add, then tick; changed the same day (user) to Org's cycle, below.** on a plain row it adds an unticked box;
  on a task it ticks and unticks; the menu's "Remove checkbox" takes it off
  (Tana's model). The alternative is Org's cycle: plain → unticked → ticked
  → plain, one key for everything, where a third press removes the box.
- **Q2. What a finished task looks like. Decided: struck and muted.** struck through and
  muted. Alternatives: muted only, or struck through only.
- **Q3. The count. Decided: a word, on any parent.** a muted "2/5" after the text, on any row
  with tasks directly under it. Alternatives: only on rows that are tasks
  themselves, or as a chip.
- **Q4. Typing a task. Decided: `[] ` and `TODO `.** both `[] ` and `TODO ` at the start of
  a row make a task, so what you see is what the file reloads. The
  alternative is `[] ` only, where a row typed as "TODO call mom" stays text
  until the next reload makes it a task.

## Out of scope

Hiding or sorting finished tasks; search clauses for tasks (filed with the
shape clauses under Search); due dates and Org planning lines; priorities
(`[#A]`); the tag-driven half (Stage 9).

## Tests

- **`packages/org`:** `TODO` / `DONE` read and written, with tags, with
  empty text, with a note; `todo`, `NEXT` and a mid-heading `TODO` stay
  text; byte identity on a round trip.
- **Main process:** the loader fills `task_state`; `setTaskState` refuses a
  structural block; `taskCount` counts direct children only; the file
  carries the keyword after a toggle; undo.
- **E2E, new `task-blocks.spec.ts`:** Cmd+Enter adds and ticks; a click
  ticks; the row reads done; the parent shows "1/2"; the state survives a
  restart; the same block in a references panel shows its checkbox; the
  menu removes it; `[] ` makes one.

## Docs

SPEC gains a task section (§5 or §11); `design-system.md` records the
checkbox and the count (a new visual primitive); the CLAUDE.md drawer rules
need no change, since a task earns no drawer.

## Built (2026-09-26)

- **The count is computed in the renderer.** Every row already loads its
  own children, so "2/5" is counted from them; `taskCount` on the row type
  and its grouped query were not needed. It is drawn as `::after` on the
  row's text (from `data-task-count`, passed down as `--task-count`), so it
  follows the last word and wraps with it. Shown first at the row's right
  edge with the tags and the reference badge, it read as detached from the
  text Q3 put it after.
- **A task whose text is a sole link keeps a drawer** (`TODO [[id:…][Plato]]`):
  written bare, it would reload as a placement of Plato and lose the
  keyword, the same reason a noted link keeps one. For the same reason a
  task row is never folded into a clone on blur.
- **The main process refuses a box on structure** (`setTaskState`): anchors,
  calendar years, months and days, schema blocks, search nodes, containers,
  and a block with no placement. Taking a box off is never refused. It
  returns the parents the block sits under, so each one's count refreshes,
  clones' other parents included.
- **Cmd+Enter on a selection:** all plain rows each get a box; otherwise the
  rows with a box are ticked, or all taken off when every one already is
  ticked, and plain rows in a mixed selection stay as they are. One undo
  step.
- **`[ ] `** (with a space) makes a task too, next to `[] `, for the Markdown
  habit.
- **Typing a prefix in the hoisted title** makes a task too (user, 2026-09-26).
- **A day row in the calendar** shows the count of tasks written in that day.
- **Empty template copies with a box** are kept by the loader's ghost
  cleanup, as copies with a note are.

### Changed after review (user, 2026-09-26)

- **Cmd+Enter cycles** like Org's own key: plain → unticked → ticked →
  plain. A click still ticks and unticks; the menu still adds and removes.
- **Enter on a task makes another task**, from the row's text or its note,
  in the same undo step as the new row.
- **Enter on an empty task takes its box off** and leaves the row where it
  is; the next Enter outdents it, as Enter on any empty row does.

### Changed again (user, 2026-11-14)

- **Enter on an empty task does what Enter on an empty row does**: the row
  outdents with its box, and at a page's top level the bell rings and
  nothing changes. **Backspace on an empty task takes its box off** and
  leaves the row; the next Backspace removes it. Ending a checklist stays
  one key, and deleting an empty task takes two.
