# Code and type: typography tokens, inline code, code blocks

From the backlog (2026-10-05): "Inline code and code blocks, with syntax
highlighting; a block has a copy button. In IBM Plex Mono." Your answers the
same day: code blocks allow line breaks; IBM Plex Mono, yes, "just remember
to tokenize typography as well. I want it flexible, scalable and efficient."

**Status: C1 and C2 shipped 2026-10-05, C3 2026-10-06.** Three stages, one PR each: C1 the type
tokens and the code face, C2 inline code, C3 code blocks. The four
questions at the end were answered the same day: C1 now, then U3c, then C2
and C3; the type roles as proposed; backticks for inline code; and a code
block as a row of its own, with no caption, since a parent or a child row
gives it context.

## What the app has today

Measured in the code on 2026-10-05.

**Type tokens** (`styles/tokens.css`) exist but are only half used:

- Every size has two names for one value: `--text-xs` and `--text-micro`
  (12 px), `--text-sm` and `--text-small` (12 px), `--text-md`, `--text-read`
  and `--text-base` (15 px), `--text-xl` and `--text-section` (19 px),
  `--text-2xl` and `--text-title` (26 px). Weights too: `--weight-bold` and
  `--weight-semibold` (600). The CSS uses both sets.
- `--weight-regular` is used once and defined nowhere, so that rule falls
  back to whatever weight it inherits.
- 13 font sizes are written as literal pixels, seven of them sizes the scale
  doesn't have (11, 13, 14, 16, 18, 22, 24 px); 3 weights as `600`; 24 line
  heights as literals (`1`, `1.4`, `28px` and others); 7 letter spacings.
- The design system's Typography table lists the alias names, with values
  that no longer match.
- `--font-mono` is the system's monospace, used once.

**Rows and notes.** A row holds one line of text. Its note (Alt+Enter) holds
one line in the app, though the file can carry several: the serializer
writes a note as body lines under the heading (`packages/org/src/note.ts`).
There is no inline formatting of any kind: text, links, pills and file
chips.

## C1 — Type tokens and the code face (M)

**One set of names, by role.** The sizes, weights, line heights and
tracking become one set named for what they do: `--type-caption` (counts,
chips, metadata), `--type-body` (rows, controls), `--type-heading`
(section headings), `--type-title` (the page title), `--type-code` (code,
inline and in blocks). Each role is one token per property:
`--type-body-size`, `--type-body-leading`, `--type-body-weight`,
`--type-body-tracking`. The alias names go, and every use moves to the
role names.

**Flexible.** Each role's size derives from one base and a ratio:
`--type-base: 15px` and `--type-ratio`, with the steps computed
(`calc(var(--type-base) * var(--type-ratio))`). Changing the base or the
ratio retunes every size at once, keeping their proportions.

**Scalable.** One multiplier, `--type-scale: 1`, sits under the base. A
text-size setting later (Settings › Appearance, "Text size") sets that one
value, and every size, line height and gutter that should follow it does;
nothing is written twice. C1 adds the multiplier; the setting is a later
entry.

**Efficient.** No literal sizes, weights, line heights or tracking left in
the CSS; each of the 47 literals maps to a role, or to a named line height
(`1` for the boxes of icons and buttons). The seven sizes the scale
doesn't have snap to the nearest role, which moves those spots by 1 to 3 px:
each one is listed in the PR with a screenshot before and after, for your
review. A unit test reads the CSS and fails when a literal comes back, as
`chrome-metrics.test.ts` does for the titlebar.

**The code face.** IBM Plex Mono, regular and medium, bundled with the app as
two woff2 files (the font is under the SIL Open Font License; their size is
measured in the PR), loaded by `@font-face` in `tokens.css`. `--font-code` names it
first, the system monospace after. The app makes no network request for it.

**Docs.** The Typography section of `design-system.md` is rewritten from
`tokens.css`, a new entry (D46) records the roles and the face, and the
backlog's typography entry closes.

## C2 — Inline code (S–M)

- **Typing.** Text between two backticks becomes inline code as the closing
  backtick is typed, the way a link becomes a pill: `` `npm install` ``.
  Inside it, typing stays text. Cmd+E toggles it on a selection.
- **Look.** `--type-code` on a faint tinted ground, rounded, the same
  height as the line around it.
- **In the file.** Org's own markup for code, `~npm install~`, so Emacs
  shows it as code too. The parser reads `~…~` and `=…=` back as inline code.
- **Elsewhere.** Search matches the text inside; copy gives the text with its
  backticks; a link inside inline code stays text.

### C2 design (2026-10-05)

Measured in the packaged app before any code (a scratch probe on a row's
editor): how the caret moves, where typed text lands, where a click puts the
caret, and what a copy holds.

**In the editor, a code span keeps its backticks, hidden.** The DOM is
`<code class="inline-code">` holding a `.code-mark` backtick, the code, and a
second `.code-mark` backtick. The marks are real characters, drawn
transparent and narrowed to about 3px (`--tracking-code-mark`), so they are
the code's side padding. Every caret position then draws where it means:
before the code, inside its start, inside its end, after it (measured: x =
445, 448, 473 and 476 around a three-letter span). An arrow steps across each
mark, so the caret can sit inside or outside each edge, with a visible 3px
step between. A click on the left or right half of a mark lands on that side.
A native copy gives `` `npm` `` with no copy handler. The alternative, marks
at zero font size with CSS padding, broke the drawn caret (U3c) at every mark
position.

**The structure is the truth; the text order fixes what the browser
scrambles.** The browser puts a character typed beside a mark inside the
mark's text node (measured, both edges). After every input outside a
composition, the editor reads its pieces (text, code, link) from the DOM in
text order: a character before the opening mark's backtick is before the
code, one after it is the code's first, and so on. Where the DOM isn't the
canonical form, it rebuilds it from the pieces and puts the caret back at its
piece and offset. The same read serializes, so a save mid-composition loses
nothing. A deletion across an edge keeps the rest of the code as code (the
missing mark comes back); a code emptied of text goes.

**The keys.** Backspace right after the code deletes its last character,
and Delete right before it its first: the marks are never deleted alone.
Backspace at the code's inside start and Delete at its inside end act on the
text beside the code (a merge of rows at the row's edge, as anywhere else).
Cmd+E on a selection makes it code, or makes it text again when every
selected character is code; with the caret inside a code span and no
selection, it makes that span text. A selection holding a pill or a chip
can't become code: the row rings its bell. Enter inside code splits it, and
both rows keep their half as code. Inside code, `@` and `#` open no menu, a
URL stays text, and a paste lands as text, links included.

**Reading.** One scanner (`packages/shared/src/org-code.ts`), used by the
editor, the static renderers and `flattenOrgLabel`: Org's own rule for
`~code~` and `=verbatim=` (a marker after whitespace, the start or `-('"{`,
no whitespace just inside, a closing marker before whitespace, the end or
`-.,:!?;'")}[`, the first one that fits), with a zero-width space counted as
whitespace, as Emacs counts it. `uniorg-parse`, the dev oracle the org
package already crosschecks against, agrees on every case in the test. A
pair of backticks in a heading also reads as code: a row typed before C2
holds them literally (`evalspace.org` has one). Links are found first, so code
never spans a link.

**Writing.** A code span writes as `~code~`, or `=code=` when it was read
as verbatim, so a file edited in Emacs keeps its markers. Where Org's rule
would read the text otherwise, a zero-width space goes in, the escape Org's
manual gives: between a code span and a letter beside it (`foo​~bar~​s`),
before a marker inside the code that would end it early, between a `[[`
inside the code (so no scanner reads a link there), and after the first
marker of text that would read as code where none was meant (`~5~` typed as
text stays text, in Aleph and in Emacs). The reader drops those spaces, so
the editor never holds them. Spaces at a code span's edges can't be written
in Org (`~ x~` isn't code), so they move outside the span when it is saved.
The writer checks its own output with the reader and escapes until they
agree; a property test over random runs holds that.

**Plain text.** A pill's label, a breadcrumb, global search and the
semantic index read code as its text, with no markers (`flattenOrgLabel`,
`contentToPlainText`). The caret arithmetic that measures the editor's text
(`contentToVisibleText`) counts the two marks.

**Not in C2.** Notes are a plain text field (O6) and keep no inline code.

## C3 — Code blocks (L)

- **A block of its own.** A code block is a row whose kind is `code`, so it
  moves, nests, takes tags and can be referenced like any row (everything is
  a block). Its text is the code, over as many lines as it needs.
- **Making one.** Typing ```` ``` ```` at the start of an empty row, or
  "Turn into code block" in the row's menu.
- **Editing.** Enter adds a line inside the block, Tab indents the line, and
  Shift+Tab outdents it; Cmd+Enter or Escape leaves the block, and the next
  Enter outside makes a new row. Undo takes typing in steps as it does in a
  row.
- **Highlighting.** The browser's highlight API (`CSS.highlights`) paints
  the colours over the text without changing it, so the caret, selection,
  accented characters and undo behave as in any row. A tokenizer
  (highlight.js's core with a dozen common languages, its size measured
  before it goes in) finds the ranges. Colours are tokens, for light and dark.
- **Language.** Detected from the code, and settable from the block's menu
  (Python, TypeScript, Shell, SQL and the rest of the bundled dozen).
- **Copy.** A copy button at the block's top right, on hover, copying the
  code alone.
- **In the file.** Under the row's heading, as an Org source block:

  ```
  *** 
  :PROPERTIES:
  :ID: …
  :KIND: code
  :END:
  #+begin_src python
  def greet(name):
      return f"hello, {name}"
  #+end_src
  ```

  The heading's own text stays empty: a code block has no caption (your
  answer, 2026-10-05); its parent and its children give it context. Emacs
  reads the block as code. Lines that would read as structure get
  Org's comma escape, as a note's do.
- **Tests.** The parser and serializer round trip (`packages/org`), the
  writer equal to a full render (`org-writer.test.ts`), the kept index equal
  to a rebuild (`kept-index.test.ts`), and e2e for typing, highlighting,
  copy and undo.

### C3 design (2026-10-06)

Read from the code before building; what the packaged app shows goes in
"As built".

**The data.** `kind = 'code'`, and `content` holds the code, newlines and
all: the editor, the autosave, undo, full-text search and the semantic index
already work on `content`. A new column, `code_header` (V36), holds what
follows `#+begin_src`: the language first, then any switches and header
arguments Emacs added (`python :results output`), as written, so an Emacs
edit survives a save. Null means no language: the app detects one to colour
the code and writes none. A guess never goes into the file.

**In the file.** The heading stays empty, the drawer carries `:KIND: code`,
and the source block follows it, its lines as typed (trailing spaces and
blank lines included) with Org's comma escape: a line whose first
non-blank text is `*` or `#+`, after any commas, gets one more comma
(`org-escape-code-in-string`). The note, if any, comes after `#+end_src`.
Empty code writes no lines between the markers.

Reading, only under a `:KIND: code` heading: the first `#+begin_src` …
`#+end_src` (any case, any indent) is the code, inside it nothing is a
heading or a drawer, and the begin line's own indent comes off each line
that has it. What Emacs alone writes is kept: text on the heading becomes
the note's first line, other body lines are the note, and a code heading
with no source block holds its heading text as the code. Only a code
heading reads a source block as code; anywhere else one stays note text,
as today.

**Editing.** One row editor, in a code mode (`data-code` on the editable,
the `code` flag on `useBlockEditor`). Enter adds a line. Tab indents the
selected lines, or inserts an indent at the caret; Shift+Tab outdents. The
indent is the block's own (tabs, or the smallest run of leading spaces),
else 4 spaces for Python and 2 for the rest. Cmd+Enter leaves for a new row
after the block, Escape leaves as it does any row, and ↑/↓ leave from the
first and last line. Backspace in an empty block makes it a plain row
again; Backspace at the start of a block with code, and Delete at its end,
ring the bell (no merge). A paste lands as typed, newlines kept. A code
block holds no links, pills, chips, inline code, URLs or menus: `@`, `#`,
`?`, a typed task box and Cmd+E do nothing there. Tags still come through the tag
input and the menu, since they live on the heading. Long lines wrap.

**Making and unmaking.** ```` ``` ```` typed on an empty plain row makes it
a code block, the caret inside. "Turn into code block" in a plain row's
menu turns its text into code (a link reads as its label). A code block's
menu has "Language", with Auto and the bundled languages, and "Turn into
text", which keeps the first line in the row and makes a row after it of
each further line that holds text. Each is one undo step.

**Look.** The code face on the code ground, rounded, padded; the bullet on
the first line. On hover, at the top right, the language (dim, "auto"
when detected) and a copy button, which copies the code alone and shows a
tick for a moment.

**Highlighting.** highlight.js's core and sixteen grammars (Bash, C, C++,
CSS, Emacs Lisp, Go, Java, JavaScript, JSON, Markdown, Python, Rust, SQL,
TypeScript, XML/HTML, YAML), mapped to Org's names (`sh`, `C`,
`emacs-lisp`, `js`). Its scopes fold into eight colour tokens, light and
dark. The ranges go to `CSS.highlights`, one `Highlight` per colour shared
by every block. Detection (`highlightAuto` over the bundle) runs when the
block mounts and after typing rests; below a relevance floor the code
stays uncoloured.

**Names.** A code block is named by its first line with text: pill labels,
breadcrumbs, link labels in the file, the graph. Content with a newline is
a code block, so the label readers (`flattenOrgLabel`,
`contentToPlainText`) take its first line, and nothing else has to know
the kind. Search (Cmd+F, full text, meaning) reads the whole code.

**Code holds no links.** The scanners that read `[[id:` out of content
skip code blocks: mention counts, backlinks, the graph's edges, unlinked
mentions, label renames, link canonicalising on save, the sole-link
stand-in at the writer, and the clone dressing in the row. A code block
can still be mentioned, cloned and tagged.

**Elsewhere.** The hoisted title of a code block shows the code, read-only;
it is edited as its row. A template copy keeps the kind and the header.

## The rules

- **Org is the source of truth.** Inline code and code blocks are written
  in Org's own syntax, readable in Emacs, and read back the same.
- **§10, one primitive.** A code block is an `OutlineItem` with a `code`
  decoration; no parallel component.
- **The design system.** C1's roles and the face start as D46; C2 and C3's
  colours as tokens in the same entry.

## Questions

1. **Where they go.** Recommended: C1 now, before U3c, since the drawn
   caret's height and thickness read the type tokens; then U3c, which ends
   phase 1's queue; then C2 and C3. *Answered 2026-10-05: yes.*
2. **Type roles.** Five roles (caption, body, heading, title, code) on one
   base and ratio, with a scale multiplier for a future text-size setting,
   and the seven odd sizes snapped to the nearest role with before-and-after
   screenshots for you. Or keep today's sizes and only rename and dedupe.
   Recommended: the roles. *Answered 2026-10-05: yes.*
3. **Inline code.** Backticks to type it, `~code~` in the file.
   Recommended: yes. *Answered 2026-10-05: yes.*
4. **Code blocks.** A row of its own, kind `code`, written as an Org source
   block under its heading, with the heading's text as an optional caption.
   Recommended: yes. *Answered 2026-10-05: a row of its own, with no
   caption; users use parents and children for that.*

## As built

**C1, type tokens and the code face** (2026-10-05). As planned, with three
details the inventory found. Twelve of the thirteen literal font sizes were
icons, which draw at the surrounding font size: they went to the icon scale,
which gained `--icon-xs` (12px) and `--icon-xl` (24px) and follows
`--type-scale` too, so a larger text size takes the icons along. The title's
line is one height for both titles, 36px: the hoisted title had 36px, a
section's title 33.8px, so a section's content now sits 2px lower. And the
search chips' typed "×" became Fluent's dismiss icon, as the tag chip's is.

The steps round to whole pixels (`round()`), and the title is base × ratio
to the 2.5 (`pow()`), so today's sizes come out exactly: 12, 15, 19 and
26px (measured in the packaged app). At `--type-scale: 1.2` they are 14,
18, 23 and 31px, the icons 18px at `--icon-sm`, and a row renders at 18px.

The face is `@fontsource/ibm-plex-mono` (OFL), regular and medium, imported
in `main.tsx`; the browser fetched the Latin subsets of both from the app's
own files and nothing else (measured).

What moved, by a pixel diff of nine screens taken before and after on the
packaged app (two runs of the same build differ by nothing, so every pixel
the diff found is a change): the section title's line (content 2px lower),
the search box (text 19px from 18, magnifier 20px from 22), the date
picker's weekday row (3px shorter), the References heading's and the graph
controls' title's tracking (0.04em), and the tag input (1.5px shorter).
Elsewhere nothing moved by more than a screen pixel.

`type-tokens.test.ts` holds it: no literal size, weight, line height,
tracking or face outside `tokens.css`, every type and icon token used is
defined, each role is whole, and every size derives from the base and the
scale. `row-metrics.test.ts` names the new tokens; `search-tag-clause.spec.ts`
reads a chip's label without the "×".

**C2, inline code** (2026-10-05). As designed above, with what the packaged
app showed on the way:

- **A composition beside a mark.** Chrome composes into the text node it
  picks for the caret, and from the code's inside start, from just after
  the code, and before a code with no text in front, that is a hidden mark,
  whatever DOM position the caret is given (measured with CDP's
  composition): an accent's dead key, or a whole input-method composition,
  would be drawn transparent until committed. At `compositionstart` the
  caret moves onto a zero-width anchor on its side of the mark (measured:
  the composition then lands there and shows), and at `compositionend` the
  anchor's space goes and the repair runs.
- **The line's height.** At the code role's line height (1.5) a row with
  code stood 0.2px taller than a plain one (26.70 against 26.50); inline
  code takes `--leading-none`, and the rows match (26.5).
- **The weight.** A title's semibold drew code in a synthesized bold, since
  only the regular and medium faces are bundled; `font-synthesis-weight:
  none` takes the medium.
- **Merges and pastes** join content as pieces (`joinContent`), since
  `~a~` and `b` concatenated read as text; pasted lines read as typed text
  (`textToContent`), so backticks make code there too.
- **Pill labels** follow their target's plain text (`useAutoRenamePills`
  compared the raw content, so a target holding code or a link never
  matched).

Tests: `org-code.test.ts` (the reader, the writer's escapes, and a
4,000-case round trip), `inline-code-crosscheck.test.ts` (against
`uniorg-parse`, with the one quirk of uniorg's that Emacs doesn't share
left out), `inline-code.test.ts` (the editor: drawing, the repairs, Enter,
Cmd+E, the marks' Backspace and Delete, the composition anchor), and
`e2e/inline-code.spec.ts` (typing, the caret at each edge, the keys,
Cmd+E and its undo, Enter, copy, the menus, a composition, and the file
read back).

**C3, code blocks** (2026-10-06). As designed above. What the packaged app
showed on the way, and what the design didn't say:

- **The editor's shape.** One text node and a trailing `<br>`, as designed.
  The caret lands on every line, an empty one included, and ↑/↓ step
  through the lines, a wrapped one's two halves too, and leave from the
  first and last (measured on each line's start). A caret placed after
  the `<br>` would start a text node of its own, so the editor never puts
  one there (`setCursorAtEnd`), and reading the code ignores every `<br>`:
  the editor writes each line break as a `\n` and blocks the browser's.
- **One source for the kind and the text.** The row read its kind from
  the live block, falling back to its list, and its text from the live
  block alone; for a moment the kind said code while the text was the
  row's, and the editor took that text as code ("Turn into code block"
  showed a link's raw syntax; undoing "Turn into text" showed one line).
  Both now come from one block. A typing run opened on the editor's text
  before it switched shape starts from the text the switch writes
  (`restartTextEdit`): without it, two undos after a run of conversions
  brought back the first line alone.
- **Enter on a line of indent alone** leaves that line empty and carries
  the indent on, as editors do, so a run of Enters leaves no trailing
  spaces.
- **Detection.** highlight.js's relevance on short code is low and noisy:
  a two-line TypeScript snippet scored 8 as CSS, a line of prose 3 as CSS.
  A guess counts at 3 and up, and only a point clear of the runner-up,
  JavaScript and TypeScript, and C and C++, counting as kin. A wrong guess
  on a tiny snippet is still possible; the label says "auto", and one pick
  fixes it in the file.
- **A clone** of a code block stays a code block, with the diamond bullet
  (the `code` role is not pillable), editable in every place.
- **A heading with no text and tags** (`***   :tag:`) lost its tags at
  load: the parser trimmed the space that opens the two before them. A
  tagged code block's heading is exactly that, so the parser now finds the
  tags first. Older than C3; any empty tagged row had it.
- **Writes that would have edited code.** The template follow-ups copied a
  source's text into copies of any kind, which would have put code in a
  plain row's heading; copies now follow only within their kind, and follow
  their source into code and out of it. Leaving code makes the text one
  heading line. And the writer never puts a line break in a heading,
  whatever reaches it.
- **Measured.** highlight.js's core and the sixteen grammars, 85 KB
  minified (27 KB gzipped), bundled. Typing in a 600-line block keeps to a
  frame per key (median 17.5 ms with the frame's wait). ``` finishes through
  a composition too, since a backtick is a dead key on a Portuguese
  keyboard.

Tests: `src-block.test.ts` (the escape, the round trip of code that reads
as structure, what Emacs writes, uniorg reading the block), `code-block.test.ts`
in shared (languages, headers, the title), `code-blocks.test.ts` (the
index: loads, no link scanned, template copies, the header),
`org-writer.test.ts` (a directed case and code in the random walk),
`kept-index.test.ts` (code blocks made, given a language, tagged, cloned,
copied by a template and turned back), `code-edit.test.ts`,
`code-highlight.test.ts`, `code-editor.test.ts`, and
`e2e/code-blocks.spec.ts` (```, lines and indent, Cmd+Enter, the file
read back; the caret on each line and ↑/↓; colours, detection, the
picker and the copy; the menu's conversions and undo; Backspace in an
empty block).
