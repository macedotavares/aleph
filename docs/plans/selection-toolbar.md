# Selection toolbar

From `TASKS.md`, Outliner, "floating toolbar on text selection" (filed
2026-10-11), and your answers of 2026-10-12. Two parts: highlight, E1's
fifth style ([`inline-emphasis.md`](./inline-emphasis.md)), then the
toolbar that offers it with the others.

**Status: planned and built 2026-10-12** (As built, below).

## Decided (2026-10-12)

- **Buttons**: bold, italic, underline, strikethrough, inline code,
  highlight; Link; Clear formatting and Search. A web link with a label
  (`[[https://…][text]]`) is a link form Aleph doesn't read yet, filed on
  its own.
- **Highlight**: `==text==` in the file (your answer of 2026-10-11), a
  yellow marker, Cmd+Shift+H.
- **When it shows**: a mouse selection inside one row or title: a drag, a
  double-click, a triple-click. A selection made from the keyboard shows
  none; the shortcuts are there.
- **A highlight over a link** is split around the link in the file, so the
  link still opens in Emacs.

## Highlight

**What Emacs reads** (Org 9.8.7, batch):

| Text | Org reads |
|---|---|
| `==hi==` | verbatim `=hi=` |
| `*==x==*` | bold holding verbatim `=x=` |
| `==*x*==` | verbatim `=*x*=` |
| `==see [[id:x][Ana]] now==` | verbatim, the link inside as text |
| `=a==b=` | verbatim `a==b` |

So highlight nests innermost (last in `EMPHASES`): `*==x==*`, and Emacs
shows the bold. Verbatim takes everything inside it as text, which is why
links come out of it.

**The reader** takes `==…==` as highlight ahead of C2's `=…=` code, by
Org's rule with a two-character marker: `==` after whitespace, the start
or a `-('"{`, no whitespace just inside, a closing `==` before whitespace,
the end or a `-.,:!?;'")}[`. Its contents read as any emphasis's. Where no
closing `==` fits, the `=` reads as before. Any `==x==` already in a file
was code holding `=x=` and reads as highlight from now on; that is the
syntax you chose.

**Links.** The writer takes the highlight off a link and the spaces beside
it, so `==see [[id:x][Ana]] now==` is written `==see== [[id:x][Ana]]
==now==`. The reader puts it back: two highlights with nothing between them
but spaces and links read as one, the links and spaces included. Two costs,
both accepted: a link at a highlight's very start or end stays
unhighlighted, and two highlights with only a link between them read back
as one. The editor applies the same rule when you highlight, so what you
see is what the file reads back.

**Code written with `=`** (verbatim from Emacs) whose text starts or ends
with `=` would read as highlight; the writer writes it with `~`.

**Typing** `==x==` styles it when the second closing `=` is typed, as the
other markers do.

**Look**: a new token, `--highlight`, a yellow wash as a `light-dark()`
pair, under the text with its ink unchanged, `--ink` on it at 4.5:1 or
more in both themes. Square, and as tall as the selection band and the
caret (your look of 2026-10-12): the glyph box grown by half the leading
either side, as the caret grows (D47). The selection band (D39) lays over
it.

**Shortcut**: Cmd+Shift+H, `text.highlight` in the catalog, so Settings ›
Shortcuts can change it.

## The toolbar

**Where**: a row's editor (code blocks excepted) and a page's title (a
tag's title excepted, whose name takes no styles). Link only in a row, the
one place `@` on a selection makes a link today. Not in quick capture,
whose window is the draft's height.

**When it shows**: a mouse press inside an editor, then its release with a
selection in that editor holding more than spaces. It goes on any key
without Cmd or Ctrl (typing, Shift+arrows: the keyboard took over), a
press anywhere outside it, the selection collapsing or leaving the editor,
and the window losing focus. Escape takes it away and keeps the
selection; the next Escape leaves the row, as it does today. Cmd chords
keep it (Cmd+B updates its state; Cmd+C copies).

**Where it stands**: centred above the selection, flipping below near the
top of the view (floating-ui, `flip` and `shift` with the chrome inset,
as every popup), following the selection as the page scrolls.

**What it is**: one row of icon buttons on the overlay surface (D15's
floor, D38's glass). A button shows on while the whole selection has its
style (bold over bold text). Buttons never take focus (the press is
prevented), so the selection stays put through a click. Tooltips name the
action and its keys.

**What the buttons run**: the palette's actions (K1), by id, so the
toolbar, the palette and Settings › Shortcuts are one set:

- `text.bold`, `.italic`, `.underline`, `.strike`, `.code`, and the new
  `text.highlight`: each presses its keys in the editor, as the palette
  does.
- `text.link`, "Link to a node…": the picker `@` opens on a selection, the
  selected text the link's label, its "+ Create" for a new node.
- `text.clear`, "Clear formatting": every style and code off the selected
  text, links kept, one undo step; the bell when there was none.
- `text.search`, "Search for the selection": Cmd+F's box with the selected
  text as its query, holding no row.

The last three have no keys, so they reach the editor by an event
(`TEXT_COMMAND_EVENT`); the palette offers them while a selection is up.

**Motion**: it appears with the overlays' pop (`popFrom`, the floor's
`aleph-pop`), and leaves at once, since a click on its button or a key
already moved on.

## Tests

- `packages/shared`: the reader against the table; highlight nested with
  each style; the split around links and the join; code with `=` edges;
  the random styled-runs test with highlight.
- The editor: `==x==` typed; Cmd+Shift+H on a selection and at the caret;
  the link rule; Clear formatting; the selection's styles.
- e2e, `e2e/selection-toolbar.spec.ts`: a drag shows it and Shift+→ shows
  none; a button styles and shows on; Escape keeps the selection; typing
  takes it away; Link opens the picker; Search opens the box with the
  query; a title has no Link; `==x==` in the file.

## As built (2026-10-12)

- **The reader and the writer** (`packages/shared/src/org-inline.ts`):
  `highlight` joins `Emphasis`, last in `EMPHASES`, its marker `==`. The
  scanner tries `==…==` before C2's `=…=` at a `=`; `settleHighlight`
  joins a highlight split around links, and the writer takes highlight off
  every link, its edge-space rule taking it off the spaces beside.
  `codeMarkFor`: verbatim whose text starts with `=` is written `~…~`
  (its marker and that `=` would open a highlight that any later `==`
  could close). `emphasisClosedAt` closes on the second `=`.
- **Found on the way**, E1's writer: code whose text starts with the
  marker of a style around it and a closing character (strike over `+-`)
  was written `+~+-~+` with a zero-width space just inside the code's
  marker, the only place an escape fit, which ends the code. Org can't
  hold that style there; `codeStyles` finds which styles code can carry,
  following the escapes as they cascade back through the code's text, and
  the writer leaves the others off it. 600,000 random styled runs read
  back, besides the tests' 7,000.
- **The editor** (`lib/editor-dom.ts`): `toggleEmphasis` settles
  highlight around pills and judges "all of it" by the text alone;
  `clearFormatting`, `selectionStyles` and `selectedText` share the char
  units `toggleInlineCode` now builds through `charUnits` and
  `piecesOfUnits`. Cmd+Shift+H in `lib/keys.ts`.
- **The actions**: `text.highlight`, `text.link`, `text.clear` and
  `text.search` in the catalog. The keyless ones reach the editor through
  `TEXT_COMMAND_EVENT` (`lib/text-commands.ts`); a row's editor
  (`useBlockEditor`) and a page's title (`Outliner.tsx`) mark themselves
  with `data-formats` (`links` on a row with mentions) and listen. Search
  is App's, which seeds `GlobalSearch`'s query.
- **The toolbar**: `useSelectionToolbar` (when) and `SelectionToolbar`
  (what), mounted once in the main window; not in quick capture.
- **Your look, 2026-10-12**: the highlight lost its round ends and grew to
  the line (`--font-text-box`, each face's glyph box in ems, measured);
  the icons draw at `--icon-md`, which `.btn`'s caption size had overruled
  (12px); the bar's padding measured even, 5px from every button box to
  the edge, and stays; and the link picker closes on a press outside, by
  the popover rule (`useDismiss`, D49), where it closed only on its
  field's blur, which a press on a row never caused.
- Tests: `org-inline.test.ts`, `org-code.test.ts`,
  `inline-emphasis.test.ts`, `e2e/selection-toolbar.spec.ts`.

