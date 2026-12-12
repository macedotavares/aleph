# Keep it where it is

Backlog macedotavares/aleph-backlog#63, from the decision round of
2026-11-20, your words: "what i want to understand is what all this would
mean for a real user. I don't want to recover nodes that i deleted
intentionally; i want to identify and fix invisible side effects, if any."

**Status: built 2026-12-12**, to your answers of 2026-12-12 (below). The
plan of 2026-12-09 (cloud, `claude/ecstatic-hamilton-n6gj8c`) asked two
questions; this is the plan rewritten to their answers, with part 1's check
run on today's code before any code changed.

## Your answers

**2026-11-20.** What the button leaves keeps what a row keeps when its tag
is taken off: its fields, its task box, its dates and other names; the rows
under it stay as they are, so links to them still lead to them. Only the
tags and the Library entry go, and the dialog says so. The values that
named the node stay plain values of their own (the duplicates clean-up
merges look-alikes, phase 3).

**2026-12-12**, revising the first where it read "a copy at every place":

1. The node itself stays at its home place, untagged and out of the
   Library, with its id, its links and its History. Its mentions keep their
   link. The button becomes "Keep it where it is". Only its other places
   take copies.
2. A copy at another place takes copies of the rows under the node: new
   ids, each keeping its record but its tags.

## What it did until now

`dissolveLibraryNode` (`services/library-dissolve.ts`), the Delete dialog's
Keep plain copies button. For each place the node held outside the
Library, a new block holding the node's text and note alone, made now, the
place's row repointed to it, and `copyChildren` making each row under the
node again, text and note alone, with new ids (a row in more than one place
shared, placed under the copy). Each row that stood for the node took its
text; each mention kept its label as plain text; each value that named the
node got a plain block holding its name. The node went to the Trash whole.

## Part 1: what reads the node after (run 2026-12-12, before code)

Run on a test workspace on today's code (a probe beside
`library-dissolve.test.ts`, deleted once read): a node tagged `client`,
holding a field `status: Open` and one row, placed on Home and under a
second row, named by a meeting's `client` field and mentioned once, pinned.
Each search below is a clause of the one query engine a saved search, a
list's filter and a field's source all run (`compileQuery`, `matchBlocks`;
a list's filter is the list's `where`, a field's source the search under
its definition), so each finding holds for all three.

| What reads it | Before | After Keep plain copies, until now | After Keep it where it is |
|---|---|---|---|
| "Child of" the node | its row | nothing: the node and its row are in the Trash | its row |
| "Links to" the node | the mention | nothing: the mention is plain text | the mention |
| "client is" the node | the meeting | nothing: the value names a plain block | nothing: the value names a plain block |
| "Tagged client" | the node | nothing | nothing (meant: the tags go) |
| Its pin | the node | gone from the sidebar: the pin names a node in the Trash | the node |
| Recent (a picker's list) | the node | three blocks reading "Alpha" (two copies and the plain value) and two copies of its row, the node gone | the node, the copy at the other place, its row's copy, and the plain value |
| The copy's fields | `status: Open` | none: a copy took text and note alone | the node keeps `status`; the copy at the other place keeps it too |

So until now every saved search, list filter and field source that named
the node found nothing after it, and its pin went, with no word in the
dialog. Keeping the node at its home place keeps all of them but one: a
clause that matches a field holding the node ("client is Alpha") stops
finding the holders, since each value becomes a plain block of its own.

That one changes what you see, and taking it the other way would need your
choice, so it is an open question on the item (below). Built: the values
become plain values, as your answer of 2026-11-20 has them and as "only its
other places take copies" reads for a value, which is one of the node's
places (`docs/engine.md`, Where a node stands). Kept naming the node, a
value is a second place, and a node with a row in two places is filed in
the Library (`library-filing.ts`, the clone term), which your answer takes
it out of.

## The design

- **The home place keeps the node.** Its home place is its first place
  outside the Library and Favorites in the order the file writes it in full
  at (`CANONICAL_ORDER`, rule §3). Its tags come off (the task box, the
  fields and every value stay, as `removeTag` leaves them, the box kept as
  your answer has it), and a home place made with @ becomes an ordinary
  row, so the filing takes the Library entry away (`reconcileLibraryFiling`).
  Its id, its rows, their ids, its links, its pin and its History hold.
  Mentions keep their link.
- **Every other place takes a copy**, made as Duplicate makes one: the node
  written as the file writes it (`nodeText`) and read back as a paste reads
  it (`insertNode`), so the copy keeps its record (kind and its settings, a
  search's query, a list's view, the task box, the fields and their values,
  the note) with a new id, and the rows under the node come with it, each a
  copy with a new id and its record. A row that lives elsewhere too (a
  tagged row, a node placed twice) is placed under the copy, as before. The
  tags come off every copied heading. The copies keep the source's times
  and other names (`Run.keepRecord`). The place's row is repointed to the
  copy, so the place keeps its position.
- **A row that stood for the node** (a row whose whole text is one link to
  it) takes its text, as before: a bare one would otherwise become a second
  place of the node at the next load (`convertSoleLinkWrappers`).
- **Each value that named it** gets a plain block holding its name, as
  before.
- **A node with no row of its own outside the Library** (its places are rows
  that stand for it) has no home to keep it: it goes to the Trash as before,
  its mentions made plain, and its stand-ins take its text.
- **Undo** is one step through the receipt: the copies back to the Trash
  and their places to the node, the tags back on with their times, the home
  place's @ back, the values and the stand-ins back, then the filing puts
  the Library entry back. Redo runs the button again.
- **What a window draws.** A place pointed at another block (the copy, and
  the node again on undo) names that block's row in the change set
  (`change-sets.ts`, `REPOINTED`): the undo writes no row of the node, so
  until now a window kept drawing the copy there.

## The dialog

The button reads **Keep it where it is**. Its sentence, for one node:
"Keep it where it is takes off its tags and its Library entry, and keeps
everything else where it is." With more places than one: "Each other place
gets a copy of it, with copies of the nodes under it." The mention sentence
says which button turns mentions into plain text. Words written with the
ux-writing skill and `docs/voice-and-words.md`; the copy audit's row 194
follows them.

## Tests

- `services/library-dissolve.test.ts`: part 1's table as it reads now; the
  home place keeping the node with its id, its rows, its field and its task
  box, untagged and out of the Library; the copy at another place keeping
  the field and the times, with a copy of the row; a link to a row under the
  node still leading to it; a home place made with @; a node held only by
  stand-ins; undo putting the files back as they were.
- `services/library-filing.test.ts`: the dissolve cases moved to the new
  behaviour.
- `test-support/scenarios.ts`: the tagged row with two places, its checks
  renamed.
- `e2e/home-and-library.spec.ts` and `e2e/keep-plain-copies.spec.ts`: the
  dialog's words, the page after the button, and after its undo.

## Open

- **A clause naming the node through a field.** A saved search, a list's
  filter or a field's source that matches "client is Alpha" stops finding
  the holders: their values become plain blocks of their own. The other
  way keeps the values naming the node, which then stays in the Library as
  a node in more than one place. Yours to choose.

## Not in this plan

Delete everywhere, which keeps its behaviour. Merging the plain values the
button leaves: the duplicates clean-up, phase 3.
