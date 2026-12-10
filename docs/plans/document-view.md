# The document view, and its export

Backlog macedotavares/aleph-backlog#133 and #137, from the brainstorm of
2026-11-26 ("yes" to both):

- **#133**: a document view reads a node's rows as continuous text,
  headings from depth, clones from anywhere included, and edits made in it
  reach the rows.
- **#137**: the document view exports as a typeset PDF, Markdown or Word,
  and prints.

**Status: planned 2026-12-09** (cloud, `claude/ecstatic-hamilton-n6gj8c`).
Not built. Three questions come before code.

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

## States and motion

- **Choosing Document in View…** cross-fades the list into the document,
  as views cross-fade (U3b). Back to Outline the same.
- **A row being edited** shows the caret and nothing else: no row band, no
  bullet. A selected row (a sweep) shows the selection band behind its
  paragraph.
- **Print and export** open the system's dialogs. A long export shows the
  status line's progress (D145), and its end says where the file went.
- **An empty node in Document** shows its title and an empty paragraph to
  type in.

## Parts

1. **The layout, and the document read**: the shared type and drawer key;
   View…'s Layout row; the renderer as a decoration of the rows, read
   only. Tests: the round trip of `:LAYOUT:`; `e2e/document-view.spec.ts`
   (headings by depth, a clone's text, a sorted view).
2. **Editing in place**: the rows' editors in the dress; Enter, Backspace
   and Tab; the sweep. Tests: every edit's row write and undo.
3. **Print and PDF** (#137).
4. **Markdown and Word** (#137), with X1 if it comes first.
5. **The phone**: reading a node in Document, in its own row drawing.

## Questions before code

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
