# Undo, gesture by gesture

> The critical undo item in `TASKS.md`, filed 2026-09-28. Tests:
> `packages/desktop/e2e/undo-gestures.spec.ts`. The previous pass,
> [`undo-coverage.md`](./undo-coverage.md), audited the data service's
> mutations; this one drives the gestures.

Written 2026-09-28, after the fixes.

---

## How the suite works

Each test does a gesture in a disposable workspace, then Cmd+Z, Cmd+Shift+Z
and Cmd+Z again, so a command that drifts on its second run shows. It reads
the outline off the screen as indented lines (a pill as `[label]`, a tag as
`#tag`), and ends by quitting and reopening the app: the org file is the
source of truth, and an undo that reached only the screen, or only the
index, reads differently after a reload.

## What was broken

Against the old build, once the suite's own mistakes were out, 16 cases
failed. Six more were found by reading the code, and are marked so below:
their tests pass now, and were not run on the old build. Almost every failure had one cause. Typing in a row is one step per
visit, held open by the text-edit coalescer and committed on blur. A key
that acted on the row recorded its own step while the typing was still
open, and the typing landed afterwards, on top of it, or went into the
key's step, or was committed with stale text.

| Gesture | What Cmd+Z did |
|---|---|
| Type, then Enter mid-text | Put the typed text back in the first half and kept the second: the row's text twice |
| Type, then Enter or Tab | Undid the key and the typing together |
| Type, then Shift+Tab | Undid the typing first, then the outdent, the opposite of Tab (read from the code) |
| Delete at the end of a row | The first undo looked like it deleted the row below |
| Empty a row, Backspace it away | The first undo did nothing visible |
| Paste several lines | Put the first line back and left the pasted rows |
| `#tag` picked from the menu | The first undo did nothing; redo wrote `#pes` into the text |
| `@mention` picked | Redo wrote the query (`@Rafa`) where the pill had been |
| `@mention` that made a new node | Took the pill and left the node in the Library |
| Undo, then type, then undo | Went back to the text before the first undo |
| Enter, type, undo twice, redo twice | Redo did nothing: the undone row's blur cleanup recorded a step, which emptied the redo stack |
| A field picked or typed into Fields | The first undo brought back the blank row the pick opened |
| Delete mid-word, undo | The caret went to the end of the row |
| A new tag made with `#` | Undo left the tag in Tags |
| A tag with a Template | Undo left the Template's rows on the node (read from the code) |
| Renaming a tag in the Tags outline | Two steps; after the first, the row showed the new name and the nodes the old (read from the code) |
| `#tag` picked in a hoisted title | As in a row (read from the code) |
| `[] ` typed at the start of a row | Undo showed `[]` as text (read from the code) |
| A link made from selected text, to a new node | Took the pill and left the node (read from the code) |
| A note typed, undone, redone, undone | The redo's note took the caret, so the next Cmd+Z went to the textarea's own undo (O6 gives it native undo) and the note stayed (found after the fixes) |

Plus one found by reading the code: Enter left the 300ms autosave pending,
so a split right after typing could write the whole old text over the first
half. A test covers it now.

## The contract now

- **Typing is one step per visit to a row.** The visit closes on blur,
  before an undo or redo, and before any key that acts on the row: Enter in
  every form, a Backspace or Delete that joins or removes rows, Tab, a move,
  a delete, a paste of several lines, a tag picked, `?`, `[] `. The pending
  save goes at the same moment. Undo then takes the key's step first and the
  typing after it, in the order they happened (`settleTextEdit`, called from
  `useBlockEditor`'s `closeTypingRun`). Since 2026-10-05 a step also ends
  where a Mac text field ends one: a caret moved by a click or an arrow key,
  and a switch between typing in and deleting (`breakTextEdit`,
  `noteTextEditInput`, through `useTypingStepBreaks` in a row and the title).
- **The `#` and `@` queries are never text.** A tag picked closes the
  typing on the row without its query. A mention is part of the typing, and
  so is a node it makes (`attachToTextEdit`): one undo takes both.
- **A step's own write, or an undo's, is the baseline of the next typing**
  (`rebaseTextEdit`). A structural key that shows its text ahead of its
  write (a merge) opens no step of its own.
- **A blank row that a step made and nobody used goes with that step**
  (`historyStore.cleanUpCreation`). Enter left empty and blurred leaves no
  history; the blank a Fields pick opens goes with the pick. It reaches back
  past later steps that never touched the row, and stops at one that did.
- **A field added to a tag's Fields is one step**: the row, the name typed
  into it and the bind, whether picked or typed and left
  (`historyStore.absorbRow`, the user's answer of 2026-10-05). The row's
  creation comes out of the step that made it, as when the last pick opened
  it.
- **A row an undo took away does not clean itself up on its way out**: its
  block is in the trash already (`handleBlur`).
- **Tagging returns a receipt** (`AddedTag`, from the main process): the
  tag's block when the tag was new, and the Template rows it seeded. Undo
  takes them away with the tag. Undoing an untag trashes any Template the
  re-tag seeds afresh, since taking a tag off keeps its rows.
- **A tag row's new name is one rename step** (`replaceTyping`), and a
  replayed rename sets the row's text.
- **The caret goes where the text changed**: after what an undo put back.
- **A note that closes drops its focus request** (`useNoteSlot`), so one a
  redo brings back leaves the caret where it was.

The snapshot pair (`snapshotActiveTextEdit`, `pushSnapshot`) that Tab and
the moves used to order typing against themselves is gone; closing the
visit before the key does that for every key.

## Left open

- **How small a typing step is.** One visit is one step, so ten minutes in
  one row undo at once. A Mac text field also breaks the step when the caret
  moves by a click or an arrow key. That is a question for the user.
  Answered 2026-10-05: as a Mac does, and a switch between typing and
  deleting, and a pause, too. The pause is two seconds (answered the same
  day), measured between inputs and checked at the next one, with no timer.
- **Fields rows undo to what was typed.** Undoing a picked field gives back
  the row reading what was typed ("not"), and a field made by typing a name
  and leaving it undoes to the typed row: faithful, and three presses to
  clear. Leaving that row again binds it again, as it would have before.
  Answered 2026-10-05: one press takes the row (the contract above).
- **A heading can't start with a space in Org.** Enter before a space
  leaves the second half reading " for May" on screen and "for May" after a
  reload. Not an undo bug; filed. Fixed 2026-09-28: the second half drops
  the space when the row splits.
- **The `#` menu can pick a stale match.** Typed fast, `#trip` then Enter
  tagged `#pessoa`: Enter acted on the results for an earlier query. Filed.
  Fixed 2026-09-28 (`e2e/tag-menu.spec.ts`).
