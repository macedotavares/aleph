# System variables

Your ask of 2026-10-13: Created and Last edited seemed out of place as types
of their own, since both are dates. In the same breath, the direction:
"eventually, we should have an expandable set of SYSTEM variables that could
be used in (default) fields and replaced live." This stage builds the first
set and the two places they're used, shaped so new variables and new uses
are additions to one table.

## What a system variable is

A value Aleph knows without the user typing it, named once in
`packages/shared/src/system-variables.ts`:

| Id | Label | Yields | Live | Default |
|---|---|---|---|---|
| `created` | Block created | a date with its time | ✓ | ✓ |
| `edited` | Last edited | a date with its time | ✓ | |
| `done` | Task done | a date with its time, or nothing | ✓ | |
| `today` | Today | a date | | ✓ |
| `now` | Now | a date with its time | | ✓ |

Each entry says which field type it fills, whether a field can show it
**live**, and whether a **default** can copy it. Last edited copied once
would be the moment the tag went on, which Now already says, so it offers
no default. Today shown live would be every block's today, which says
nothing about the block, so it offers no live field. `resolveSystemVariable`
turns one into a value from the block's times and the clock, one function
for both uses.

## The two uses

**Live: a field set by a variable.** A Date field's settings gain a row,
`Set by · You | Block created | Last edited`. Set by a variable, the cell
shows its value, read only, and nothing is written to the block: the drawer
already holds `:CREATED:` and `:UPDATED:`. Multi and Default go, as they
did for the two types. The Type list is five: Text, Number, Date, Boolean,
Search result.

**Copied: a default.** A Date field's Default offers None and every
variable a default can copy that fills a date: Today, Now, Block created.
The value is copied when a tag binding the field is added (FD4's rule) and
is an ordinary value from then on.

## In the file

The format follows the product (the rule of 2026-10-13: today's file is no
reason to keep a shape):

- `:TYPE: date` and `:SET_BY: created` (or `edited`) on the definition,
  `:SET_BY:` written only when set, after `:MULTI:`.
- `:DEFAULT:` holds a variable's id for a date (`today`, `now`, `created`),
  as it held `today`.
- The index keeps it in `property_definitions.set_by` (migration v47). No
  reader for `:TYPE: created` or `edited`: the working file is converted
  once (`docs/plans/no-legacy-paths.md`).

## Later uses, on the same table

- A variable inside a text default (`Meeting on {today}`), copied when the
  tag goes on. The `{…}` syntax keeps a typed word from being read as a
  variable.
- More variables: the block's tags, its parent, its author once the
  published graph has authors. (The day a task was done is built, below.)
- A search clause on a live field reads as the variable's own clause: a
  field set by Block created compares as Created does.

## Checks

- Unit: the registry's resolver; `:SET_BY:` reads and writes; a default of `now` and of `created` writes
  the time, `today` the day; a field set by a variable takes no default.
- E2E: Set by · Block created shows the block's time read only and writes
  nothing to the block; Default · Now writes a stamp with a time.

## Task done (2026-10-19)

Built for the backlog in the workspace, where `#tarefa` gains a `concluída`
field set by it: the moment the block's task was ticked, its `CLOSED:`
line (`blocks.closed_at`), empty while the task is open or the block is
no task. Live only: copied as a default it would always be empty, since a
tag goes on an open task. `:SET_BY: done` on the definition; the block
carries `closedAt` beside `task` from `getBlock` and `getChildren`, so the
cell paints with its row. A search reads the same time through the Done
clause.

Checks: `system-variables.test.ts` (the value, and none while open),
`field-defaults.test.ts` (`:SET_BY: done` read and written, `closedAt` on a
tick and gone on an untick), `e2e/field-defaults.spec.ts` (the day of the
tick, then empty again while the section stays mounted).

Since 2026-12-11 (backlog #1558) a field set by Task done shows
nowhere while its task is open: no row in the table and no chip in the
tray, since there is nothing to type. The tick brings its row
(`lib/property-tray.ts`).
