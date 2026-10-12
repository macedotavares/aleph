# E1 — Inline emphasis

From `TASKS.md`, Outliner, "Inline emphasis in block text" (filed
2026-10-01), and your answers of 2026-10-08. One stage, in phase 1's queue
after DT3. It follows C2's pattern for markers
([`code-and-type.md`](./code-and-type.md), C2).

**Status: planned 2026-10-09, overnight; bold, italic, underline and
strikethrough shipped the same night** (As built, below). Highlight
shipped 2026-10-12 with the selection toolbar, as `==text==`
([`selection-toolbar.md`](./selection-toolbar.md)).

## Your answers (2026-10-08)

- Bold, italic, strikethrough (`+strike+`), underline (`_underline_`) and
  highlight (`==text==`, Obsidian's syntax, "which Emacs shows as plain
  text").
- Typed with the shortcuts, Cmd+B, Cmd+I, Cmd+Shift+X and Cmd+U, and Org's
  markers turn styled as the closing one is typed, as backticks do for
  code, by Org's rule.
- The marks stay hidden in the row, as C2's are.

## What Org reads

Checked in Org 9.8.7 (`org-element-parse-secondary-string` in batch Emacs):

| Text | Org reads |
|---|---|
| `*/x/*` | bold holding italic |
| `*a /b/ c*` | bold: `a `, italic `b`, ` c` |
| `*bold [[id:x][Ana]]*` | bold holding a link |
| `*~code~*` | bold holding code |
| `un*bold*s` | text |
| `un​*bold*​s` (zero-width spaces) | text, bold, text |
| `*a*/b/` | text |
| `==h==` | **verbatim**, `=h=` |

## The design

**In the file**, Org's markup: `*bold*`, `/italic/`, `_underline_`,
`+strike+`, nested as Org nests them, around links and code as Org allows.
One reader in `packages/shared` finds emphasis by Org's rule (C2's: a
marker after whitespace, the start or `-('"{`, no whitespace just inside, a
closing marker before whitespace, the end or `-.,:!?;'")}[`; inside an
emphasis its contents' edges count as the start and the end), with links
found first and kept whole. Code spans keep C2's reading.

**The model** is flat: every character, code span and link carries the set
of styles on it. The writer makes Org's nesting from it, closing and
reopening where two styles overlap without nesting (`*a /b/* /c/`), and puts
a zero-width space wherever Org's rule would read the text otherwise: an
emphasis inside a word, a marker after a closing one, a closing marker
inside the text, and text that would read as emphasis where none was meant.
It checks its output with the reader and escapes until they agree, as C2's
writer does. Spaces at an emphasis's edges can't be written in Org (`* x*`
isn't bold), so they move outside it.

**In the editor**, a styled run is one `span.em` with its styles as
classes, holding text, code and pills. No mark characters: emphasis has no
ground, so C2's narrowed marks would show as gaps beside a bold word, and
the caret inside or outside an edge would look the same. So:

- **Typing** a closing marker at the caret, when Org's rule reads a span
  ending there, styles it and the markers go (`*bold` + `*`). Only at the
  caret: a pasted `*x*`, or one read from the file as text, stays text.
- **The shortcuts** on a selection add the style to every character, pill
  and code span in it, or take it off when all of them have it. With no
  selection they set the style for what is typed next, as Notes and Pages
  do: typing at the end of a bold run stays bold, and Cmd+B there leaves it.
- **The structure is the truth**, as in C2: after an input the editor reads
  its runs in text order, and rebuilds the canonical DOM when the browser
  has nested or split them.
- Copy gives the text without markers; Aleph's own row copy carries the
  content, markers and all.

**Plain text** (a pill's label, a breadcrumb, search, the semantic index)
reads emphasis as its text.

**Look**: bold a step bolder than the line around it (`bolder`, so a
semibold title's bold still shows), italic, underline and line-through in
the text's own colour; a pill or code inside takes the style too.

## Highlight (decided 2026-10-11, built 2026-10-12)

Your answer: way 1, `==text==`, as Obsidian writes it. Its design and as
built are in [`selection-toolbar.md`](./selection-toolbar.md). What
follows is the question as it was put.

`==text==` is not plain text to Emacs: Org reads it as verbatim, `=text=`
in Org's code face, and so does Aleph's own reader today (C2 reads `=…=`
as inline code). Writing highlight that way would show in Emacs as code
with an `=` at each end. Three ways:

1. `==text==` anyway, as Obsidian writes it, and Emacs shows verbatim.
2. A syntax Emacs shows as plain text, such as an export snippet
   (`@@html:<mark>@@text@@html:</mark>@@`), noisy in Emacs.
3. No highlight in the file: highlight waits for a syntax.

The other four ship without it.

## Tests

- `packages/shared`: the reader against the table above; the writer's
  escapes; a property test of random styled runs through write and read.
- The editor: building and reading runs, the repair, a typed closing
  marker, the shortcuts on a selection and at the caret.
- e2e: typing `*bold*`, Cmd+B on a selection and at the caret, the file
  line, a reopen.

## As built (2026-10-09)

- **The reader and the writer** are `packages/shared/src/org-inline.ts`
  (`readStyled`, `writeInline`, `plainInline`, `textToContent`), over C2's
  primitives in `org-code.ts`, which now exports Org's rule (`isPre`,
  `isPost`) and the code body's escape. `InlinePiece` gained `em`. Callers
  hand links in as atoms: `tokenize` in the renderer and `flattenOrgLabel`
  in the org package read the text around the links together, so an
  emphasis can hold a link.
- **The writer** closes and reopens a style where two overlap without
  nesting, moves a style off the spaces at its run's edges (and off a space
  a reopened style would start on), escapes an emphasis inside a word, a
  marker after a closing one, an early closing marker inside a span, and
  text that would read as emphasis, then reads its output back until it
  agrees. Tests: Org's own answers, the escapes, and 3,000 random styled
  runs read back with every character's styles, besides C2's 4,000.
- **The editor** (`lib/editor-dom.ts`): `span.em` runs, read with the
  styles of the run they sit in, a run nested in a run, two of one style
  side by side, an empty one, or one holding a typing anchor's zero-width
  space, rebuilt. `closeTypedEmphasis` runs in the input repair, before the
  rest; `toggleEmphasis` is the shortcuts', in the row and the title. The
  helpers that walked the editor's children (code ranges, the composition
  anchor, live web addresses, the `#` after a pill) look inside a run too.
- **Look**: `--weight-emphasis: bolder`, a role token beside the three
  weights, since the type test takes weights from tokens; the styles in
  `outliner.css`.
- Tests: `org-inline.test.ts`, `inline-emphasis.test.ts`,
  `e2e/inline-emphasis.spec.ts`.
