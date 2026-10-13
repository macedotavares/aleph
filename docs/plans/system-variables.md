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
- A file with `:TYPE: created` or `:TYPE: edited` loads as the pair above,
  and the next save writes the new shape. The index's rows move the same
  way (migration v47, `property_definitions.set_by`).

## Later uses, on the same table

- A variable inside a text default (`Meeting on {today}`), copied when the
  tag goes on. The `{…}` syntax keeps a typed word from being read as a
  variable.
- More variables: the block's tags, its parent, its author once the
  published graph has authors, the day a task was done.
- A search clause on a live field reads as the variable's own clause: a
  field set by Block created compares as Created does.

## Checks

- Unit: the registry's resolver; `:TYPE: created` loads as Date set by
  created and saves as `:SET_BY:`; a default of `now` and of `created` writes
  the time, `today` the day; a field set by a variable takes no default.
- E2E: Set by · Block created shows the block's time read only and writes
  nothing to the block; Default · Now writes a stamp with a time.
