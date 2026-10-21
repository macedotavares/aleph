# Cmd+Opt+← and → never stall

Your report of 2026-10-21, after two fixes: "i still can't Cmd+Opt+← here",
on the Tags page with every tag open and the caret in pessoa's Template;
"maybe you should plan for it".

## What keeps happening

A level key (`progressive` in `outliner/canvasHooks.ts`) reads the rows on
screen from the rows model, picks the deepest depth that holds an open
row, and folds those rows through the collapse store. It assumes the fold
takes effect. Three times a row's open state was decided by something the
key didn't fold, so the rows stayed open, the next press found the same
depth, and every press after it stopped there:

| When | The row | Why the fold did nothing |
|---|---|---|
| 2026-10-16 (bcb69a7a) | a clone closed in the continuous calendar | its body stayed mounted while another copy was open |
| 2026-10-21 (f9be1e91) | a field under a tag's Fields | it folds under `propdef:`, the key folded its placement |
| 2026-10-21, now | a Fields showing only inherited fields | 6fc629a8 keeps a list with no rows of its own open whatever its state, and it counted own rows alone |

Found on a copy of your workspace with your app's saved open/closed state:
seven such Fields (the tags that extend another), 143 rows before and
after three presses.

## The design

1. **A row says whether a fold reaches it.** A row open whatever its state
   (a day of the continuous calendar, a tag's list with nothing in it)
   reports `foldable: false`, from the same value that keeps it open
   (`OutlineItem`), so the two can't disagree. The level keys and Collapse
   All skip it, and fold the rest by the key each reports (`collapseKey`,
   f9be1e91). `stayOpen` keeps its one other meaning, a calendar day that
   is no row to select (`selection-rows.ts`).
2. **An empty list is one that shows nothing.** A Fields or Template is
   open whatever its state only while it shows no row: none of its own and
   none inherited. With inherited fields it folds as any row does.
3. **A press never stops at a level it couldn't close.** After the fold
   lands, the step reads the rows again. A row it folded that is still open
   is logged (`console.warn`, its key and text, for the next diagnosis) and
   counts as closed for that press, so the press goes on to the level
   above. A wrong key or a row open for a new reason then costs one level,
   and never stalls the key.

## Found while building

Read before its rows had loaded, a list looked empty, so it reported
itself out of a fold's reach, and a second Cmd+Opt+→ pressed at once
passed it by (the earlier Tags test caught it). A list counts as empty
only once its own rows and its inherited fields are read
(`useInheritedTagFieldsLoaded`); a drawn Template, which has nothing to
read, is open from the start.

## Tests

`e2e/progressive-expand.spec.ts`, on one workspace holding every kind of
row the Tags page shows: a tag with its own fields, a tag extending it
(Fields with inherited fields only), a tag with an empty Fields and no
Template (the drawn one), a tag with Template rows, a field opened by its
bullet. From all closed, Cmd+Opt+→ until nothing new opens, then
Cmd+Opt+← until all is closed: each ← closes exactly one level (fewer rows
each press), and the last leaves only the tags. Run with the caret in a
row, as you had it, and with nothing focused. Then the same on a copy of
your workspace with your app's state (the probe that found the three).

## States and motion

Nothing new on screen: a press folds a level on the disclosure's tween as
before (motion rule 2), and a press that had stalled now folds the next.
