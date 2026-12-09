# Keep plain copies keeps what a row keeps

Backlog macedotavares/aleph-backlog#63, from the decision round of
2026-11-20, your words: "what i want to understand is what all this would
mean for a real user. I don't want to recover nodes that i deleted
intentionally; i want to identify and fix invisible side effects, if any."

**Status: planned 2026-12-09** (cloud, `claude/ecstatic-hamilton-n6gj8c`).
Not built: question 1 comes first, and part 1's check is written onto the
item before code.

## Your answer, 2026-11-20

A plain copy keeps what a row keeps when its tag is taken off: its fields
left behind, its task box, its dates and other names. The rows under it
move under the copy as they are, same identity, task state and dates, so
links to them still lead to them. Only the tags and the Library entry go,
and the dialog says so. The values that named the node stay plain values of
their own (the duplicates clean-up merges look-alikes, phase 3).

## What it does today

`dissolveLibraryNode` (`services/library-dissolve.ts`), the Delete dialog's
Keep plain copies button. For each place the node holds outside the
Library:

- a new block holding the node's text and note alone, made now;
- the place's row repointed to it;
- `copyChildren` making each row under the node again, text and note alone,
  with new ids. A row in more than one place is shared and placed under
  the copy instead.

Then each row that stood for the node takes its text; each mention keeps
its label as plain text; each value that named the node gets a plain block
holding its name. The node goes to the Trash whole, and the receipt undoes
it all.

What a copy loses today: tags (meant), field values, the task box and its
state, other names, a list's view, a search node's query or a code block's
kind, where it was made, and its dates. The rows under it lose the same,
and their ids, so a link to one of them leads to the original, in the
Trash.

## Decided (the cloud's, 2026-12-09; each yours to change)

- **One place takes the node's rows**: its home place, the one the file
  writes it in full at (rule §3). The rows under the node move under that
  copy, placements and all, so their ids, links, tasks, dates and the rows
  under them hold.
- **Each copy keeps the node's record but its tags**: kind and its
  settings (a search's query, a code block's language), task box and
  state, dates, other names, a list's view, where it was made, and its
  field values, written as the copy's own. A field that came from a tag
  stays as a field of the copy's own, as removing a tag leaves it
  (`removeTag`, `services/tag-edits.ts`).
- **Every other place** gets a copy made the same way, with copies of the
  rows under the node (new ids, each keeping its record but its tags,
  shared rows placed rather than copied, as today). Only one place can take
  rows that keep their identity. Most nodes have one place outside the
  Library.
- **Mentions, rows that stood for the node and values** do as today: the
  label as plain text, the text taken, a plain value each.
- **The dialog** names what goes: its tags and its Library entry. Its words
  go to the copy pass.
- **Undo** puts back every move and every copy through the receipt. The
  node goes to the Trash as today, now without the rows that moved, which
  undo moves back.

## Parts

1. **The check your answer asked for, before code**: on a test workspace,
   delete a Library node with Keep plain copies and read what each of
   these shows after:
   - a saved search's clause that names it;
   - a list's filter that names it;
   - a field whose source names it;
   - its pins and its Recent entry.

   The findings are written onto the item, and anything that misleads
   joins part 2 or becomes an item of its own. A test of the current
   behaviour holds each (`library-dissolve.test.ts`).
2. **The copies keep the record, and the home copy takes the rows**:
   `copyChildren` and the copy's insert in `library-dissolve.ts`, the
   receipt, `undissolveLibraryNode`. Tests: `library-dissolve.test.ts`
   (each kept field, the moved rows' ids, a link to a moved row resolving,
   undo putting the node back whole), and `e2e/keep-plain-copies.spec.ts`
   (a page before the delete, after it, and after its undo).
3. **The dialog's words**, after the copy pass.

## Questions before code

1. **The node itself at its home place**: the home place could keep the node
   itself, untagged and out of the Library, rather than a copy of it. Its
   own id would then hold, and with it links to the node and its History.
   Only its other places would take copies. Its mentions would keep their
   link rather than become plain text. That is the fewest side effects, but
   it is no longer a delete, so the button becomes "Keep it where it is". Or
   should it stay a copy at every place, as your answer reads?
2. **The other places' rows**: should copies at the other places take copies
   of the rows, as planned, or only the copy's own text, with the rows at
   the home place alone?

## Not in this plan

Delete everywhere, which keeps its behaviour. Merging the plain values the
copies leave: the duplicates clean-up, phase 3.
