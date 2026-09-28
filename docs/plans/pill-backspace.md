# Backspace beside a mention

The `TASKS.md` bug "Backspace skips a mention while the row has focus",
diagnosed 2026-09-28. The pill surface carries "plan before code", so this is
the plan.

**Status: shipped 2026-09-28.** The question below was answered by the
report: the row goes with the pill.

## What happens

Typed in a test workspace: a new row, "@Rafa", Enter (the mention of
`Rafael` becomes a pill), " more", then Backspace. The text goes letter by
letter down to "Rafael " (the pill and a space). The next Backspace selects
the pill, caret hidden, with the space still there. The one after deletes
the pill, and the row with it.

That last step used to land the caret at the start of the row above, so a
further Backspace merged that row into the one before it (in the repro,
"Today" joined the tagged node "Rafael"). Fixed 2026-09-28 in the general
delete path (`handleDeleteBlock`), which now puts the caret at the end, as
Backspace on an empty row does. What's left is the skipped space.

## Cause

`usePillModeEditor` runs a row as a pill when its content, trimmed, is a
sole link. "Rafael " trims to the link alone, so from the moment the text
is down to the pill and a space, the row is a virtual pill. Its keydown
then applies rule 4:

```ts
if (e.key === 'Backspace' && !caretIsAtPillLeft()) {
  e.preventDefault()
  setIsPillSelected(true)
  return
}
```

"Not left of the pill" is taken to mean "right beside it". A caret after the
trailing space is right of the pill with a character between them, and that
space is never deleted. `Delete` and the arrows use the same test from the other side.

## The change

- **Adjacency means nothing between.** A helper, `caretBesidePill(side)`,
  true when the text between the caret and the pill, on that side, is empty
  once the zero-width caret anchor is removed.
- **Rule 4 uses it.** Backspace selects the pill only when the caret is
  directly after it; Delete only when directly before it; ArrowLeft and
  ArrowRight likewise. Otherwise the key falls through to the editor,
  which deletes or moves by one character as in any row.
- **Unchanged:** the two-step delete (select, then delete) when the caret
  is beside the pill; Cmd+Backspace from the pill's right (Cmd+Delete from
  its left, Cmd+Shift+Backspace from either, since 2026-09-28); a lone pill
  with no text around it.

About ten lines in `usePillModeEditor.ts`.

## Tests

- e2e: the typed repro. Backspace takes " more", then the space, then
  selects the pill, then removes the row; the caret ends at the end of the
  row above.
- e2e: a pill with a leading space (" Rafael" at the row's start), Delete
  from the start takes the space first.
- The pill specs that exist (`pill-to-editor`, `library-home`,
  `link-portal`) run unchanged.

## Question

When the pill goes from a row that held only the pill and a space, should
the row go too (as now, through the pill's detach), or stay as an empty row
holding the caret? The report expects it to go: "the text goes, then the
mention, then the caret moves to the row above".
