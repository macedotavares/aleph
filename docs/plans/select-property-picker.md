# Part 1, Stage 3 — The fixed-options picker

Stage 3 was written as "a select / multi-select property type: options on
the definition, picked from a chip dropdown". Most of it landed elsewhere:

- **The declaration and the options** shipped 2026-09-22
  (`property-value-modes.md`): `:VALUES: fixed` on the definition, and the
  options as blocks in its `:KIND: options` container. The roadmap's
  `options?: string[]` column is superseded.
- **The chip** exists: a picked option is a pill in the value cell, a
  reference to the option's block, which its text can't be typed into.
- **The dropdown** exists: an empty cell lists the options (then saved
  values, with Suggest saved on).

No schema change is left, so the roadmap's "decide before Stage 3"
concerns (PrimitiveType, serialization, signed values, migrations) are
either settled or not triggered.

## What is left: "fixed" doesn't hold

Seen in the packaged app on 2026-09-26, on a `stage` property fixed to
Backlog / Todo / Doing:

1. **Text that matches no option is kept.** Type "Nope": the list closes,
   and Enter or leaving the cell saves `:stage: [[id:…][Nope]]`, a new value
   block.
2. **Typing on a pick adds text to it.** Select the Todo pill and type
   "D": the value becomes `[[id:…][Todo]] D`.
3. **A link is kept.** A cell holding only a link (an @-mention) is rebound
   onto the linked block when the cell is left, whatever that block is.

And the list takes Enter only after an arrow key, so a typed name is never
picked by Enter.

## The picker

In a cell of a fixed property (where `:VALUES: fixed` binds, per
`optionsApply`):

- **Typing filters the list.** Options first, then saved values with
  Suggest saved on (decision 12). The first row is highlighted, and Enter
  picks it with no arrow key needed. With nothing typed, Enter keeps its
  field meaning (a sibling value, or removing an empty one).
- **Text that matches no option** (decided 2026-09-26, user: offer to add
  it): the list ends with `+ Add "Nope" to options`. Choosing it adds a
  leaf to the Options container, at its end, and picks it. It is offered
  while the typed text is not already an option, ignoring case. The
  alternative was to refuse the text.
- **Typing on a pick replaces it.** The typed character starts a fresh
  draft with the list open. Picking swaps the value; leaving without a
  pick puts the old one back. A pill never gains text beside it.
- **Leaving the cell keeps only a pick.** Text that is exactly an option,
  ignoring case, is picked. A link to an option is kept. Anything else is
  dropped: the old pick comes back, or a new value is removed.
- **A pick is one undo step**, and so is an added option with its pick.
  Today a pick is not recorded at all.

A value saved before this stage that is not an option stays as it is
until it is edited. A freeform property is unchanged.

## Out of scope

Renaming or reordering options from the value cell (the Options container
is the place for that); colours on options; the Search side, which already
lists options with counts in its property clause.

## Tests

- **E2E:** typed text is filtered and Enter picks the first match; "Add"
  appears for a new name and adds it to Options, then picks it; typing on a
  pick and leaving restores it, and typing then picking swaps it; text left
  unmatched is dropped; undo takes an added option and its pick back.

## Docs

SPEC's property section (fixed options); the roadmap marks Stage 3
shipped; `TASKS.md` checks the item.

## Built (2026-09-26)

- **A fixed cell's typing is never an undo step.** The text-edit coalescer
  commits a typing run when the editor lets go, which is after the pick,
  so the first Cmd+Z undid the typing into a draft that was about to be
  thrown away. The draft is now untracked (`untrackTextEdits`), and the pick
  is the step. A freeform cell's typing is kept, committed before its pick.
- **Undoing a first pick lands on an empty value**, which leaving the cell
  removes. The draft still holds the typed text, and a fixed property keeps
  none.
- **Enter typed within the swap's few milliseconds is not held.** The keys
  held for a new editor (`held-keys.ts`) are printable ones only. At human
  speed the draft has focus long before the next key; the e2e waits for the
  list before Enter, as a person would.
- **Picks in freeform properties are undoable too**, through the same
  `pickValue`.

## The list is the one picker (2026-10-07)

Found in the packaged app: in a Search result cell sourced from `#colega`,
`@catarina santos` opened the mention list, which offers any node. The pick
(an untagged node, made inline) went in as a link, the field's list kept
reading the `@` text and offered `New #colega "@catarina santos"`, Enter on
the link added a sibling value, and leaving the cell dropped the link, since
it was none of the choices. The value was lost without a word.

Decided with the user: in a cell that keeps only a pick, the field's list is
the one picker.

- **`@` opens no mention list** there (the decoration's `mentions`), and a
  leading `@` is no part of the typed name.
- **A search result whose search asks for a tag lists the nodes outside it**
  that the typed name finds, after its own, each marked `+ #colega`. A pick
  gives the node the tag and picks it, one undo step (`tagAndPick`). The tag
  shows before the pick, which answers the backlog's question about the
  automatic tag feeling intrusive for this case. The block that holds the
  field is left out: it finds itself by name, and is the last updated.
- Fixed options are unchanged.

Beside it, in every cell: a mention fires no input event, so the row now
re-reads itself after one (`rereadRow`), as it did already after a tag.
