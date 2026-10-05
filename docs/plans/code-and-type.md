# Code and type: typography tokens, inline code, code blocks

From the backlog (2026-10-05): "Inline code and code blocks, with syntax
highlighting; a block has a copy button. In IBM Plex Mono." Your answers the
same day: code blocks allow line breaks; IBM Plex Mono, yes, "just remember
to tokenize typography as well. I want it flexible, scalable and efficient."

**Status: C1 shipped 2026-10-05; C2 and C3 planned.** Three stages, one PR each: C1 the type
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
