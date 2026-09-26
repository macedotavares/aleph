# O6 — Block notes

Roadmap Part 3, Stage O6. The one item under "Next up" in `TASKS.md`:
Workflowy-style notes, Tana-style descriptions.

**Status: shipped 2026-09-26.** D1: Alt+Enter, and Shift+Enter keeps "create
first child". D2, D3, D4 as recommended.

## Where things stand

- **Body text is thrown away today.** `parse.ts` ignores every line under a
  heading that is not a drawer, `OrgBlock` has no field for it, SQLite has no
  column, and the writer never emits one. `parse.test.ts` pins it: "body text
  is discarded entirely". No workspace on this machine has a single body line
  (`ACME.org`, `showoff.org`, `workspace.org`, `Sandbox.org`, both backups), so
  nothing needs migrating.
- **Shift+Enter is taken.** It creates a first child, in rows and in pill edit
  mode (`useBlockEditor.ts:380`), and `docs/SPEC.md` §11.4 lists it. No test
  presses it. The hoisted title swallows every Enter, so it is free there.
- **No block content holds a newline.** Rows cancel line breaks, a multi-line
  paste becomes sibling rows, and the title flattens pastes. A note is the
  first multi-line text Aleph stores.
- **Type tokens disagree.** The roadmap asks for ~12px; `tokens.css` labels
  `--text-read` (15px) "emphasis, notes", and `design-system.md` keeps 12px for
  secondary UI. A note is user content.

## Decisions

### D1. The shortcut

**Decided: Alt+Enter.** Alt+Enter moves between a row and its note (opening
an empty one), on rows, pills and the title. Shift+Enter keeps creating a
first child. SPEC §11.4 gains the Alt+Enter line. (Recommended was taking
Shift+Enter, as Workflowy does.)

### D2. Arrow keys

**Decided: arrows skip notes in v1.** ArrowUp/ArrowDown move from row to
row as today; a note is reached with Shift+Enter or a click, and inside a note
the arrows leave at its first and last line. Moving through notes on the way
down (Workflowy-like) adds a stop per noted row and needs visual-line caret
detection that doesn't exist yet.

### D3. Search

**Decided: notes stay out of search in v1.** The full-text index behind
mentions, backlinks and unlinked mentions covers `content` only; adding notes
to it would make "Link this" offer hits inside notes and splice links into the
wrong text. Searching notes later means a separate index read by global search
alone.

### D4. Links and pills in notes

**Decided: plain text in v1.** Pills in notes need newline support in the
editor's pill serializer and every link consumer (mention counts, backlinks,
auto-rename, the `]` label bug) to read notes too. URLs may still render as
links at rest.

## Design

### Data

- `blocks.note TEXT NOT NULL DEFAULT ''`, added as a column probe like
  `kind` and `template_tag`. `Block.note?: string` in `packages/shared`.
- `getBlock` and `getChildren` carry it; every row already fetches through
  `getBlock` (`useBlock`), so references, search results and portals get it
  without a new call.
- `setBlockNote(ctx, id, note)`: a service of its own, apart from
  `updateBlock` and its content-only side effects. Normalises line endings,
  trailing spaces and outer blank lines, as the parser will. Refuses a block
  with no placement: an unplaced value block has no heading to carry a note.
  Its own IPC channel and history command (`setBlockNote {before, after}`).

### Org file

- The note is plain body text after the drawer (or after the heading when
  there is none) and before the children. Interior blank lines kept, outer
  ones trimmed. A line that would read as a heading or a drawer marker gets
  Org's comma escape (`,* not a heading`), dropped on read.
- **A note earns no drawer.** One exception: a block whose content is a sole
  link needs its drawer, or it reads back as a placement and loses the note
  (the same reason wrappers keep theirs).
- Written once, at the canonical placement; other placements stay one link
  line. Property definitions and tag blocks carry theirs too; a calendar day
  with only a note is no longer pruned.

### Row

- A `note` slot inside `.outline-item-row` in `BlockRowShell`, full width
  under the text, so it shows when the row is collapsed and belongs to the
  row for hover, selection, marquee and right-click.
- A `notes` capability on the decoration: on for every role, off for value
  cells (`propertyValueRow`), property key pills and a node clause's target.
  References entries, search results and portals show notes.
- One `BlockNote` component, mounted by `OutlineItem` (both branches) and by
  `HoistTitle`. The block menu gains "Add note" / "Edit note" through the
  shared `BlockMenu`, so the title and the row stay one menu.

### Editing

- A `textarea` whose height follows its lines (planned as a contentEditable
  `div`; changed while building). Plain text that wraps, and Cmd+Z inside it
  undoes typing natively; leaving it commits the run as one app undo step.
- No line breaks in a note typed in Aleph (user, 2026-09-26): Enter makes a
  new row below, where Enter at the end of the row's text would (under a
  title, a new first row), and a paste joins its lines. Body text written
  over several lines in Emacs keeps them. No focus ring: the note has a
  caret, like the row editors.
- Alt+Enter or Escape returns to the row's text. Backspace in an empty note
  removes it. One undo step per editing run, through the text-edit coalescer.
- A note is content: an empty row with a note is not auto-trashed, a
  sole-link row with a note is not collapsed into a clone, a merge joins the
  two notes, and a template copy starts with its source's note.

### Settled in planning (say if you'd choose otherwise)

- Row notes at `--text-small` (12px) in `--ink-muted`; under the hoisted
  title at `--text-base` (15px). A design-system entry for "note text", and
  the stale `--text-read` comment corrected.
- Long notes show in full.
- A wrapper row shows its own note.
- Out of scope: the sidebar pinned tree, global search rows, graph tooltips.
- A day's page title (`CalendarTitle`) shows the day's note, and edits it,
  but has no editor or menu to open a new one: a day's note is added from its
  row's menu in the month. Calendar titles have no menu yet (open question in
  `TASKS.md`).

### Not in scope

- A property definition's note shown as help text in its value cells, as
  Tana does. A good follow-up once notes exist.

## Verification

- `packages/org`: parse and serialize a note (multi-line, escapes, blank
  lines, CRLF, before a drawer), byte-identical round trip, no drawer for a
  plain note, a drawer for a noted sole link, a clone's note written once, a
  definition's and a tag's note, a day kept by its note.
- `org-sync/notes-roundtrip.test.ts`: load → `getBlock` → save → reload; the
  refusal on an unplaced block; the clone refusal.
- E2E `block-notes.spec.ts`: Alt+Enter opens a note, typing writes a body
  line with no drawer, a restart keeps it, it shows on a collapsed row and in
  a references entry, undo takes it back, Backspace on an empty note removes
  it, a value cell has none. `title-row.spec.ts`: Alt+Enter in the title;
  menu parity already asserted.
- Then `pnpm -r typecheck`, `vitest`, the full e2e suite, and a round trip of
  the real workspaces with no diff.

Done 2026-09-26: 10 round-trip tests, the parser and note-line tests, 9 e2e
tests in `block-notes.spec.ts`; 510 desktop unit tests and 119 e2e pass.
`ACME.org` saves byte-identically before and after. Building it found one
fault the tests now pin: undo mirrored the old note into the textarea's
`textContent`, which a typed-in textarea ignores, so the pending save wrote
the note straight back.
