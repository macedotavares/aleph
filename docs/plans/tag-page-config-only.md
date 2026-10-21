# A tag's rows hold its configuration alone

The backlog item (Properties & tags, filed 2026-10-20 from your Inbox):
"Enter on Fields always creates children"; "Template is always shown,
even if empty. enter there always creates children"; "no typing is
allowed outside of places that effectively change the tag's config";
"un-nesting children rings."

## Your answers

- 2026-10-20: the page draws Template and Fields on every tag while they
  are empty, and the file stays as it is, a container heading written once
  a row is typed in it. `+ Add field` and `+ Add template content` stay,
  the mouse's way to add, as every list ends in a `+` row.
- 2026-10-21: Enter at the end of a tag's own row (its page's title, or an
  open tag on the Tags page) makes nothing and rings. Fields and Template
  are drawn while empty everywhere a tag's settings show, on its page and
  under each opened tag on the Tags page. Each `+` row ends its own list,
  inside Fields and inside Template.

This revises C1 to C3 of `tag-property-creation.md` (C3 had already gone
on 2026-10-13, but for a row typed "Template").

## What there is today

- Every tag has its Fields from the load on (`load.ts`, "a tag the file
  gives no Fields takes them at load"), so only Template is ever missing.
- A tag's own page draws `+ Add field` after Fields and `+ Add template
  content` at its foot while there is no Template (`Outliner.tsx`). An
  opened tag on the Tags page draws neither.
- Enter on Fields or Template makes a first child only while it is open
  with rows; closed or empty, a row on the tag (`handleEnter`). Enter at a
  tag's end makes a row on the tag. That row, left with a name, goes into
  Template (`settleTagChild`, C2); one named "Template" makes Template.
- Shift+Tab out of Template, and a field out of Fields, ring
  (`movePlacement`); an empty row in Fields, before it names a field,
  leaves for the tag.

## The design

1. **Template drawn while it is not there.** A tag's rows, on its page and
   under it on the Tags page, end in a Template row drawn from no block
   (`unwritten:template:<tag>`, as TQ5 draws a path's rows): the
   container's bullet and name, read-only, with no menu, drag or hoist,
   reachable by the arrows and never selected (a key cell's place in the
   rows model). One function lists a tag's rows with it
   (`lib/tag-slots.ts`), and both renderers call it.
2. **Each `+` row ends its list.** A Fields or Template row under a tag,
   written or drawn, ends its rows with its `+` row while open:
   `+ Add field`, `+ Add template content` (`addTagSlotRow`, which makes
   Template on first use, as today). A decoration of the container row,
   so the two surfaces get it from `OutlineItem` alone; the tag page's own
   two `+` rows go.
3. **Enter on Fields or Template makes a first row inside**, open or
   closed, empty or not, the caret anywhere in it; it opens the container.
   The drawn Template has no editor to take Enter: its `+` row is a stop
   the arrows reach, and makes Template with its first row.
   A Fields or Template with no rows is open whatever its state, its `+`
   row being all it holds; one with rows folds as any row does.
4. **Enter at a tag's end rings**, on its page's title and on an open tag
   on the Tags page. A closed tag on the Tags page still makes the next
   tag.
5. **Shift+Tab out of Fields or Template rings** for every row, named or
   not (`movePlacement`).
6. **No row is typed on a tag**, so what settled one goes: `settleTagChild`
   and its undo, their IPC and history kinds, and `routeUnderTag`'s
   exception for an empty row. A row pasted, dragged or Tabbed onto a tag
   still goes into Template at once (`routeUnderTag`); a Tab on the Tags
   page opens that Template so the caret follows the row.

## States and motion

- A tag closed, then open: its rows arrive on the disclosure's tween
  (motion rule 2), the drawn Template among them. Nothing new.
- The drawn Template, then written: its `+` row makes the container and
  its first row in one step, and the written Template appears in the drawn
  one's place, in place, with no travel (a row a view puts in place,
  motion rule 2). Undo trashes both and the drawn row is back.
- A `+` row: the outline's `.outline-item-add-row`, as today.
- A refused Enter or Shift+Tab: the row's bell (`ringRowBell`), as every
  refused key.

## Tests

- `tag-authoring.test.ts`: C2's settle cases go; a plain row moved onto a
  tag goes into Template whatever its text; Shift+Tab out of Fields is
  refused for an unnamed row.
- `e2e/tag-authoring.spec.ts`: Template drawn on a tag without one, on its
  page and on the Tags page; its `+` row and Enter make it; Enter on a
  closed Fields makes a first field inside; Enter at the tag's title
  rings; Shift+Tab out of Fields rings.
