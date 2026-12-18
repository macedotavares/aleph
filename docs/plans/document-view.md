# The document view, and its export

Backlog macedotavares/aleph-backlog#133 and #137, from the brainstorm of
2026-11-26 ("yes" to both):

- **#133**: a document view reads a node's rows as continuous text,
  headings from depth, clones from anywhere included, and edits made in it
  reach the rows.
- **#137**: the document view exports as a typeset PDF, Markdown or Word,
  and prints.

**Status: parts 1 to 4 built 2026-12-12** (desktop, with the layout in
the phone's snapshot; parts 3 and 4 are #137, see Built, export). Part 5
(the phone) waits.
The three questions were answered on 2026-12-12 (below); the reading of a
search node's results is the one question still open (Search results as a
document).

## What exists

- **A list's view is a block in the file** (`BlockView`, `@aleph/shared`'s
  `types/view.ts`): sort, group, hide done, shown fields, path, filter,
  each a drawer key on the node (`docs/plans/views.md`). It is set in
  View…, in line under a page's title since D147.
- **T8, the table view, is parked** (roadmap, Parked in phase 1). You want
  views that apply anywhere in the outline, which would come back as a
  view layer. #49, tabs for a hoisted page's first level, is the first
  alternative view a list takes. This plan is the second, so the two share
  one way to choose a layout.
- **Export (X1)** waits for phase 3 with import: org, Markdown, OPML and
  HTML for any subtree.
- **Rule §7**: a new view type is a new renderer over the same query.
  **Rule §10**: a row has one rendering primitive, and a context's look is
  a decoration on it.

## Decided (the cloud's, 2026-12-09; each yours to change)

- **A layout is part of the view**: `BlockView.layout`, which is `outline`
  (the default, writing nothing), `document`, or (with #49) `tabs`. It is
  written as `:LAYOUT: document` in the node's drawer, and chosen in View…
  as a row of its own, Layout. It applies to the node's own page and to
  the node opened as a row; the Calendar's days take it too.
- **How rows read as a document**: the node's title is the document's
  title. Under it, each row in your order, after the view's sort and filter:
  - a row with rows under it is a heading at its depth (depth 1 a section
    heading, depth 2 a subsection, depth 3 the smallest heading);
  - a row with none is a paragraph;
  - a task keeps its box;
  - a code block, a quote, a figure, a PDF's page and a web link's card
    keep their own look;
  - a clone or a reference placement reads as its node's text, with its
    rows, as on the outline.

  No bullets, no indentation, no fold triangles. Spacing is the type roles'
  (C1), and the title is the page's serif title (D141).
- **Each paragraph and heading is the row's own editor**, in the
  document's dress (`useBlockEditor`, a decoration keyed off the layout).
  An edit is the row's own write: undo, History, saves and live reload as
  everywhere, and no text is held anywhere but in the row. Keys:
  - Enter makes the next row;
  - Backspace at the start joins the row above, as the outline's merge;
  - Tab and Shift+Tab move the row in or out a level, so a paragraph
    becomes a heading's text or a heading becomes a paragraph by what is
    under it.

  A drag from one paragraph into the next selects rows, as the outline
  does (`useMarqueeSelection`), and a copy of them is their text. No
  editable surface spans two rows, which is where text could be lost.
- **Print and export** come from the view itself:
  - **Print** (Cmd+P while a document shows) and **PDF** render the
    document in a print stylesheet (page margins, the text face, page
    breaks avoided after a heading) through Electron's `webContents.print`
    and `printToPDF`.
  - **Markdown** writes `#` headings by depth, paragraphs, `- [ ]` tasks,
    fenced code, `>` quotes, and figures as links to the files (copied
    beside the `.md` file, asked first).
  - **Word** writes the same structure through the `docx` library (MIT),
    which gets a line in `docs/dependencies.md`.
  - Each export asks where to save, through the system's dialog, and
    writes only that file. The Markdown and Word writers live in a package
    of their own (`packages/export`), as a new capability does, and X1's
    export takes them up when it comes.

## Built (2026-12-12)

- **The setting**: `BlockView.layout`, `ViewLayout` in `@aleph/shared`'s
  `types/view.ts`: `outline | document | tabs | cards`, every one drawn
  since 2026-12-12 (tabs and cards: `docs/plans/page-layouts.md`;
  `BUILT_LAYOUTS`; a layout this build lacks is kept as
  written and drawn as the outline, `viewLayout`). Absent for the outline,
  which writes nothing. `block_views.layout` (migration v54), `:LAYOUT:` in
  the drawer after `:SHOW:` (LOAD_VERSION 40, the corpus's Project). #49's
  tabs and #1583's cards add their renderer and a segment in View…'s
  Layout row; nothing else changes shape.
- **View…**: Layout, Outline or Document, last on the options' line so
  Sort and Group keep theirs (the 2026-11-20 layout). Not on the Library,
  which files itself. The chip names it "Document". The switch
  cross-fades the list (`crossFade`, which now waits for an async switch
  until the rows show in their new dress, or 300 ms).
- **The dress** is a decoration of `OutlineItem` (rule §10):
  `contexts/DocumentLayoutContext.tsx` names the node laid out as a
  document; each row of the tree under it reads its depth from its path
  and takes classes on its item (`doc-row`, `doc-heading doc-depth-N` or
  `doc-paragraph`, `outliner.css`). A row in a document is open whatever
  its fold, and its rows show at once (no grow, under the fade). What a row
  shows besides its rows (its fields, references, a portal) stands in no
  document. A row whose own view is Document starts a document of its own
  for its rows, on a page or opened as a row; a page's rows take the
  page's (`OutlinerInner`), a day's page as any other (by the same path; no
  test walks a day yet).
- **Headings past depth 3** (your answer 1): 23, 21, 19 and 17 px at the
  base size, then the body's size, semibold. The lines are whole pixels
  so a task's box centres on the heading's capitals (measured 0.25 px, and
  0.5 px on a paragraph, both themes; bound 0.75).
- **Editing** is the row's own: typing, Enter, Backspace's merge, Tab and
  Shift+Tab, the sweep, undo, saves, all unchanged. A Tab that gives a
  paragraph rows turns it into a heading at once.

## Built, export (2026-12-12, backlog #137)

- **The package**: `packages/export` (`@aleph/export`), pure functions over a
  plain tree (`ExportNode`, `ExportRow`, `InlineRun`): `readDocument` is the
  one reading of the rows (a row with rows is a heading at its depth, without
  end; a row with none a paragraph; a task keeps its box; code, quote and
  figure rows keep their block; a note is a paragraph after its row),
  `toMarkdown` and `toDocx` (the `docx` library) write it. X1 takes the
  package up as it is.
- **The reading of Aleph's rows**: `electron/main/services/document-export.ts`
  builds the tree from the index, rows in the view's order, clones with their
  rows, a search node's results as its view reads them (a paragraph each, its
  rows closed, a group's head over its results). It is the same list the
  window reads (`getChildren`, `readSearchResults`).
- **Markdown**: the title as `#`, rows' depth 1 as `##`, down to `######`
  (deeper rows keep six); `- [ ]` and `- [x]` for a task paragraph,
  `## [ ] Title` for a task heading; fenced code with its language; `>`
  quotes; a figure as `![label](path)` to the file's address in the
  workspace. **Word**: Title, then Heading 1 to 6 (deeper rows keep Heading
  6), a task's box as a ballot box before its text, code lines in Courier
  New, a quote indented in italics, a figure as its label.
- **Print and PDF**: the page in front, in `styles/print.css` (`@media
  print`): the chrome, side pane and References are left out, the column
  takes the paper's width, the colours are the light theme's whatever the
  window shows, a heading keeps with the text after it. A long page is drawn
  through a window of its rows on screen, so for the length of a print the
  window opens and a list held in part reads its rest (`lib/print-page.ts`,
  `useWholeForPrint`). `webContents.printToPDF` for the PDF, `print` for
  Print.
- **Where they sit**: File menu (Print… with Cmd+P, Export as PDF…, Markdown…
  and Word…) and the palette's App group (Print page…, Export page as
  PDF…, as Markdown…, as Word…). Each acts on the page in front: any node's
  page or Home, whatever its layout; the graph, the Map and the Calendar say
  "Open a page to export it." Each asks where to save through the system's
  dialog and writes only that file; the toast names it ("Exported to
  Essay.md").
- **Not built**: figures are not copied beside the Markdown file (the brief
  keeps each export to the one file chosen); Word holds a figure as its label,
  no picture. Tests: `packages/export/src/export.test.ts`,
  `electron/main/services/document-export.test.ts`,
  `e2e/document-export.spec.ts` (the PDF's text read with pdf.js).

## Search results as a document (the open question)

Your answer 3 put search nodes' results under Layout too. Results come
from many places and share no hierarchy, so the from-scratch reading taken
(the session's, 2026-12-12) is: **each result is a paragraph of its own
text**, in the search's order, its rows left closed (a result is where its
node stands; open it to read it whole); when the view groups the results,
each group's head reads as a section heading over the results it heads.
The results stay editable, each its row's own editor. What you'd see: a
search for "point" reads as a short column of paragraphs, one a match.
The other way, each result as a section with its own rows under it, reads
more of each node but can open a whole subtree per result, which a search
of hundreds of results would draw at once. This is yours to confirm or
change.

## States and motion

- **Choosing Document in View…** cross-fades the list into the document,
  as views cross-fade (U3b). Back to Outline the same.
- **A row being edited** shows the caret and nothing else: no row band, no
  bullet. A selected row (a sweep) shows the selection band behind its
  paragraph.
- **Print and export** open the system's dialogs. A long export shows the
  status line's progress (D145), and its end says where the file went.
- **An empty node in Document** shows its title and an empty paragraph to
  type in. Built as the outline's + row under the title, which takes the
  first keystroke.
- **Built**: the switch both ways cross-fades as above; a row's text, a
  heading made by Tab and a paragraph made by Enter change in place at once
  (motion rules 1 and 6), and rows arriving and leaving by Enter, Backspace
  or a Tab keep the outline's own motion; the dress itself has no motion.
  Reduced motion takes the fade at `quick`, as every view fade.

## Parts

1. **The layout, and the document read**: the shared type and drawer key;
   View…'s Layout row; the renderer as a decoration of the rows, read
   only. Tests: the round trip of `:LAYOUT:`; `e2e/document-view.spec.ts`
   (headings by depth, a clone's text, a sorted view).
2. **Editing in place**: the rows' editors in the dress; Enter, Backspace
   and Tab; the sweep. Tests: every edit's row write and undo.
3. **Print and PDF** (#137).
4. **Markdown and Word** (#137), with X1 if it comes first.
5. **The phone** (built 2026-12-18, backlog #1588): reading a node in Document, in its own row drawing. `Outline.document` reads the rows as the desktop does (a row with rows a heading at its depth, every row open; a search node's results paragraphs with their rows closed), `DocumentRowView` draws them with no bullet or indent, the titles' serif for depths 1 and 2, Geist semibold below, a task keeping its box; any other layout is still drawn as the outline. Tests: `OutlineTests.swift`; seen in the simulator in both themes.

## Questions before code

Answered 2026-12-12 (macedotavares/aleph-backlog#133): 1, still headings,
ever smaller; 2, the app's own faces; 3, search results too (read as
above, Search results as a document).

1. **Headings past depth 3**: should rows deeper than three levels read as
   headings too (smaller and smaller), or as a bulleted list under the
   heading above them?
2. **The typeset PDF**: the app's own type (its text face and serif titles),
   as planned, or a classic book page (a serif text face, justified, with
   page numbers)?
3. **One layout for all of Aleph's lists?** Should Layout apply to search
   nodes' results too (a document of the rows a search finds), or only to a
   node's own rows?

## Not in this plan

- The table view (T8): it would take its place in the same Layout row.
- A document that keeps its own text apart from the rows.
- Footnotes and citations.
