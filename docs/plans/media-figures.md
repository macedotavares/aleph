# MD1–MD3 — Figures for PDFs, audio and video; PDF annotation; web embeds

From `TASKS.md`, Outliner: "Figures for PDFs, audio and video" (filed
2026-10-07), "Annotate a PDF" (filed 2026-10-08) and "Web embeds" (filed
2026-10-07), with your answers of 2026-10-08. Three stages, in order: the
figure brings pdf.js in, annotation is the step on top, and web embeds are
apart.

**Status: MD1 and MD3 planned and shipped 2026-10-09, overnight; MD2 planned and shipped 2026-10-15, its two choices answered 2026-10-13** (As built, below).

## Your answers

- MD1: a PDF's figure is its first page, and a click opens Chromium's
  viewer in place, Escape closes; audio and video play with native
  controls; the open-or-closed rules are an image's (2026-10-08).
- MD2: a passage selected in an open PDF becomes a quote block, linked to
  its place in the PDF; a click on the block opens the PDF there. Each
  clipping is a quote block under the row that holds the PDF, in page
  order, as org-noter keeps them (2026-10-08). The viewer is Aleph's own,
  replacing Chromium's everywhere, with search, zoom and thumbnails built
  in MD2 itself; print is left out (print from Finder or Preview). The
  quote is an empty heading with the passage in a `#+begin_quote` block,
  its page and place as `:NOTER_PAGE:` in the drawer (2026-10-13).
- MD3: a link to a video, a post or a page shows under its row as a player
  or a preview card; asked once per site ("Show previews from
  youtube.com?"), the answer kept in Settings; nothing is fetched before a
  yes (2026-10-08). Revised 2026-10-16: the page is read before the site is
  asked, so the question comes only with something to show, a setting that
  can be turned off (MD3, the offer after the commit, below).

## MD1 — the figures

- **Which files**: PDF; audio (mp3, m4a, wav, ogg, oga, flac, aac, opus);
  video (mp4, m4v, webm, mov, ogv). Any other file stays a chip that opens
  in the OS.
- **One figure** (rule §10): the image's, with its frame, hover menu (Show
  in Finder, Delete) and resize thumb; its media is the file's kind.
- **A PDF** shows its first page, drawn with pdf.js (Mozilla, Apache-2.0)
  at the figure's width, on paper white in either theme. A click opens the
  whole PDF in Chromium's viewer, in the lightbox's place; Escape, its close
  button or a click beside it closes.
- **Audio and video** play with the platform's controls, which take their
  own clicks: nothing enlarges.
- **Open or closed**: an image's rules. Since the review of 2026-10-09
  (`attachments.md`): a figure starts closed, opens as its file lands,
  and each placement remembers what you set. Before: a sole link's figure
  was open, one amid text opened on its chip, per mount.
- **Sizes**: until resized, a PDF is 420px wide, audio 360px, video 480px;
  the resize thumb and the saved width are the image's.

## MD2 — annotating a PDF (planned 2026-10-15)

Read from the code before planning. The two choices of 2026-10-13 settle
the viewer and the file; what follows is the shape of each, the gesture,
and the tests.

### In the file

A clipping is a quote block, C3's pattern with Org's quote block in place
of the source block, and its place in org-noter's property:

```
** [[file:assets/paper.pdf][paper.pdf]]
:PROPERTIES:
:ID: …
:CREATED: …
:UPDATED: …
:NOTER_DOCUMENT: assets/paper.pdf
:END:
***
:PROPERTIES:
:ID: …
:CREATED: …
:UPDATED: …
:KIND: quote
:NOTER_PAGE: (3 . 0.4213)
:END:
#+begin_quote
The passage, as one paragraph.
#+end_quote
```

- **`:KIND: quote`**, a new block kind. The heading stays empty; the
  passage is the block's content, one paragraph on one line, which the
  plain row editor edits (links, pills and emphasis included). Reading
  joins the block's lines with a space and drops blank ones, so a
  paragraph filled in Emacs (`M-q`) reads back as the one line it was. A
  line that would read as structure (`*`, `#+`, `:` first) takes the
  note's escape, as a note's lines do.
- **`:NOTER_PAGE:`**, right after `:KIND:`, as org-noter writes a note's
  location: the page alone (`3`), the page and the height down it as a
  fraction (`(3 . 0.4213)`, what Aleph writes, four decimals), or with the
  width across (`(3 0.42 . 0.11)`). Kept as written (`clip_place`), as a
  code block's header is, so an Emacs edit survives a save; a shared
  reader (`noterPage`) parses the three forms, and a value it can't read
  shows no page.
- **`:NOTER_DOCUMENT:`** on the PDF's row, the path the row's link holds,
  written while a clipping with a place stands under it. Derived at the
  save from the children, never stored: the parser treats the key as
  reserved, so one typed in Emacs becomes no ad-hoc value. With it, and
  org-noter installed, `M-x org-noter` on the row in Emacs opens the PDF
  beside the notes and follows each clipping to its page.
- Only under a `:KIND: quote` heading is the first `#+begin_quote` …
  `#+end_quote` read as the quote; anywhere else one stays note text, as
  today. What Emacs alone writes is kept, as for code: text on the
  heading opens the note, other body lines are the note, and a quote
  heading with no quote block holds its heading text as the quote.
- Checked in batch Emacs (30, Org 9.8.7) before the build: the block
  parses as a `quote-block`, the two keys read as properties, and
  `(3 . 0.4213)` reads as the cons org-noter expects.
- The kind is in place for phase 3's block styles, which add the gesture
  to make a quote by hand; a quote block with no place is then a plain
  quote.

### The index

- `blocks.clip_place TEXT`, one forward migration. `BlockKind` gains
  `quote` (`QUOTE_KIND`); `Block.clipPlace` travels with `getBlock` and
  `getChildren`, as `codeHeader` does.
- The loader inserts it; the serializer's data carries `clipPlaces` and
  the derived `noterDocuments`; the writer's temp triggers watch tables,
  so the column needs no new trigger. `org-writer.test.ts` (a clipping's
  save equals a full render) and `kept-index.test.ts` (a clipping made in
  the session equals a rebuild) are extended; `reserved-keys.test.ts`
  takes `:NOTER_DOCUMENT:`.
- A copy keeps the kind and the place (`blocks.ts`'s copy, the paste of
  rows); `setBlockKind` keeps `clip_place` for a quote alone, as it keeps
  the header for code. The Kind criterion gains `quote` (`KIND_FILTERS`).

### The clip

- **The service** (`clippings.ts`, main): `clipPassage(hostId, passage,
  place)` makes the quote block under the host, the row whose viewer was
  open, in page order among its children: after the last clipping at or
  before the place; with none before and some after, before the first;
  with none at all, last. One transaction; the renderer records it as a
  `createBlock`, so undo trashes it and redo restores it.
- **The passage** (`passageText`, shared): the selection's lines joined
  with spaces, a hyphen at a line's end mended when the next line goes on
  in lowercase, runs of spaces collapsed, the ends trimmed. Empty after
  that, nothing is offered.
- **The place**: the page of the selection's first rectangle, and its top
  over the page's height, both read from the page's element, so the
  zoom plays no part. A selection across pages clips as one passage at
  the page it starts on.

### The viewer

Aleph's own, in the lightbox's place for a PDF (`PdfViewer`, from
`AttachmentLightbox`), pdf.js's component viewer under Aleph's chrome:

- **pdf.js** (`web/pdf_viewer.mjs`: `PDFViewer`, `EventBus`,
  `PDFLinkService`, `PDFFindController`) draws the pages as they scroll
  into view, with the text layer (selection, search) and the annotation
  layer (a PDF's own links). The document is the figure's (`loadPdf`).
  The rules it needs, the text layer, the annotation layer's links and
  the pages, are kept as a vendor sheet (`assets/pdfjs/`), Aleph's rules
  over it for the ground, the pages, the highlight colours and the
  selection. Thumbnails are not
  in the component build, so Aleph draws them (`lib/pdf.ts`'s page
  drawing, at the rail's width, each as it scrolls into view).
- **The sheet**: `min(1280px, 100vw - 96px)` wide, the window's height
  less 48px, on the frosted backdrop; the pages on `--surface-sunken`,
  paper white with the image's shadow; the close button where it is
  (D70). A toolbar across the top: the thumbnails toggle, the find field
  with its count and up/down, the page ("3 / 12", typed into), zoom (−,
  the percentage, which resets to fit width, +). A rail of 180px on the
  left while thumbnails show, the current page marked, a click going
  there.
- **Keys** while it is open, captured at the window as Escape is today:
  Cmd+F to the find field, Enter and Shift+Enter through the matches,
  Cmd+= / Cmd+− / Cmd+0 for zoom, Escape closes (in the find field, it
  clears the field first). The scroll's own keys page.
- **Search**: `PDFFindController`, every match in `--highlight`, the
  current one in the accent's wash; "2 of 14" beside the field; nothing
  found, the field's text in `--ink-faint`.
- **Zoom**: fit width at open; the steps the viewer's own; pinch
  (Ctrl+wheel) steps too.
- **Clip**: a selection in the pages pops one button at its end, D86's
  toolbar with one button (Fluent's `text_quote`, "Clip"). A click clips,
  the button shows a tick for a moment (the copy button's), and the
  viewer stays open: the clipping is under the host row when the viewer
  closes. The selection stays.
- **Open there**: opened with a place and a passage, the viewer scrolls
  the page to the fraction, then, once that page's text layer is drawn,
  finds the passage's first words in it and washes its spans in
  `--highlight` for a moment; not found (the text was edited), the
  scroll alone.
- Chromium's viewer goes with everything that served it: `plugins: true`
  on the window, the asset scheme's frame allowance in the CSP.

### The quote row

- Rule §10: a decoration. `getBlockRole` gives `{ role: 'quote' }` for
  the kind; the row carries `is-quote-block`: a 3px left rule and the
  text set in from it, the plain editor inside. A new design entry.
- **The page mark** (`QuoteBlockTools`, the code tools' place at the
  row's end): "p. 3" at the caption size in `--ink-faint`, `--ink` under
  the pointer, always shown since it carries information; a quote with no
  place shows none. A click opens the viewer there: the PDF is the
  nearest row above whose text holds a PDF link (org-noter's walk to the
  document's heading), read on the click through `getBlock`, so a
  clipping can sit under a heading of your own under the PDF; that row
  is the host for clips made from there. No PDF above: the tooltip says
  so, and nothing opens.
- Names, labels, search: the quote's text is one line, so every reader
  of a row's name works unchanged.

### Tests

- `packages/org`: `quote-block.test.ts`: the round trip; the three
  `:NOTER_PAGE:` forms; a filled paragraph read back as one line; text
  on the heading to the note; a quote heading with no block; a
  `#+begin_quote` under a plain heading left as note text; the escape.
- `packages/shared`: `noter-page.test.ts`, `passage-text.test.ts`.
- `org-sync`: the writer and kept-index cases above; `:NOTER_DOCUMENT:`
  derived, reserved, dropped when the last clipping goes.
- `services/clippings.test.ts`: the order among siblings (before, between,
  after, beside plain rows), the host's path, a copy keeping the place.
- `e2e/pdf-annotation.spec.ts`: a two-page PDF with text; the viewer
  opened from the figure with its text layer; a selection by range, the
  Clip button, the quote row under the PDF's row with "p. 1"; the file
  holding the quote block, `:NOTER_PAGE:` and `:NOTER_DOCUMENT:`; a
  second clipping from page 2 landing after, a later one from page 1
  between; the mark opening the viewer on its page with the passage
  washed; the find field counting its matches; zoom changing a page's
  width; the rail with two thumbnails; Escape closing.

### Out of MD2

Print; highlights as rectangles (an image clipping); editing a clipping's
place in Aleph (Emacs can); the by-hand quote (phase 3's block styles).

## MD2b — the clipping carries its PDF, pills, highlights (2026-10-15)

Your five points at the first look, the same day, "one step further (or
two)":

1. **Highlights that stay.** Every time a PDF opens, the viewer marks the
   passages of every clipping of that PDF, wherever the clippings are:
   boxes over the page where the passage's text is found in the page's
   text layer (exact ranges, whitespace and hyphenation aside), in the
   marker's yellow thinned, multiplied so the ink stays; the clipping the
   viewer opened on pulses. A passage no longer found (the quote was
   edited) draws no box. A new clip paints at once. The marks are drawn
   from the org file's clippings and never written into the PDF, which is
   the user's document; writing real annotations into the file (pdf.js
   can save them, and Preview would show them) rewrites that document, so
   it waits for your word.
2. **A quote row is a pill.** One click selects it whole, Enter or a
   double-click edits its text, two Backspaces delete it; typing beside it
   does nothing. Tab and Shift+Tab, the moves, Enter for a sibling,
   Alt+Enter for a note stay the row's. The left rule stays on the pill.
   *Revised 2026-10-18* (TASKS.md, your answers): the quote pill works as
   a clone pill, the caret beside it and typing beside it making the row a
   block that links the clipping, which files in the Library.
3. **The clipping carries its PDF.** `:NOTER_DOCUMENT:` in the clipping's
   own drawer, after `:NOTER_PAGE:` (org-noter honours the key on any
   heading); `blocks.clip_document`. The mark opens the PDF from it
   wherever the row is; a clipping from before this (no key of its own)
   and an org-noter note still find the PDF up the tree. A heading's own
   key is kept as read, on any heading, so an org-noter root's survives a
   save, and the row a clipping is made under takes its PDF's path once,
   when its text links it. Nothing is derived at the save any more: the
   kept index must equal a rebuild, and a key derived at the save came back
   from the file as the row's own. Clips made from a viewer opened at a
   moved clipping land under
   the nearest row above holding the PDF, else the PDF's file node, else
   the clipping's parent.
4. **The mark aligns with the reference count**: the count's placement
   (the first line's centre, a 20px box at the row's right), before it.
5. **The mark is an arrow**, Fluent's `arrow_up_right`, the tooltip naming
   the file and the page; the page number meant little once the clipping
   left the PDF's row.
6. **A hoisted PDF lists its clippings as references**, wherever they are
   (your sixth point, the same hour): a Clippings group in References,
   each clipping as its row, in page order, read from `:NOTER_DOCUMENT:`
   and, for a clipping from before it carried one, its place under the
   PDF's row.

### MD2b, as built (2026-10-15)

- `blocks.clip_document` (V4), `Block.clipDocument`, `OrgBlock.clipDocument`;
  the parser reads `:NOTER_DOCUMENT:` on any heading and the serializer
  writes a block's own, after `:NOTER_PAGE:` on a quote. `clipPassage`
  stores the path on the clipping and, once, on the host when its text
  links the PDF; `listClippings(path, hostId)` lists a PDF's clippings for
  the viewer; `getBlockReferences` adds the `clippings` group for a block
  whose text holds a PDF link.
- The viewer draws every clipping's mark on its page as the page's text
  layer renders (`paintPage`): the page's text is the spans joined by line
  breaks, `findPassage` (`lib/pdf-passage.ts`) finds the passage in it
  whatever the line breaks and hyphenation, and a `Range` over each
  span's share gives the boxes, drawn into `.pdf-clip-layer` under the
  text layer in page fractions, so a zoom keeps them until the page draws
  again. Measured in the probe: a box equals the text node's rectangle to
  the pixel. The clipping the viewer opened on pulses; a new clip paints
  at once.
- The quote row takes the pill widget with no typing handler, which makes
  it read-only at rest; the mark (`QuoteBlockTools`) stands before the
  reference count with its placement, resolves the PDF from the clipping's
  own document first (the host for further clips: the nearest row above
  holding it, else the PDF's file node, else the row's parent), and walks
  the rows above when there is none.
- Tests: `pdf-passage.test.ts`; `clippings.test.ts` (the document stored,
  the listing, the references group); the org round trip of the clipping's
  own key and an org-noter root's; the writer and kept-index cases; the
  e2e spec drives a clip by a real drag, the pill, a clipping placed
  elsewhere with its own key opening the PDF at its page, the marks on
  both pages, and the hoisted PDF's Clippings.

## MD3 — web embeds

- **Which links**: a row whose whole text is one web link, as a sole
  file link's figure. A link amid text stays a link. (Revised 2026-11-17,
  your word, `docs/plans/web-link-pill.md`: a link amid text has its card
  among the row's figures, opened from its toolbar; and the question under
  a link gave way to one switch in Settings › Previews, off by default.)
- **A player** for YouTube (watch, youtu.be, shorts) and Vimeo, in a 16:9
  frame, YouTube's privacy-enhanced address; **a card** for any other
  page, a bookmark: title, two lines of description, the site, the image
  on the right; a click opens the page.
- **Asked once per site**, by host without `www.`: "Show previews from
  youtube.com?" under the row, Show or Don't show. Kept in app data
  (`previewSites`), and since V2 in the workspace's settings
  (`docs/plans/v2-self-contained-workspace.md`); Settings › Previews lists
  them, to change or forget.
- **Nothing fetched before a yes** (until 2026-10-16: the page is now read
  before the question, unless turned off; see MD3, the offer after the
  commit): the main process checks the answer before it reads anything, reads a card's page and image itself (6 s, 1
  MB, 2 MB) and hands the image over as a data URL; a player's frame loads
  only once shown.
- **The file** keeps the link alone.

## As built (2026-10-09)

- `figureKindOf` and `hasFigure` in `@aleph/shared`; every place that
  asked `isImageFileName` to open a figure asks `hasFigure`.
- `AttachmentFigure` (the image's figure, renamed) draws the kind's media;
  `lib/pdf.ts` loads a PDF once, reads its first page's shape before the
  figure opens (so the grow measures its height), and draws it at the
  screen's pixel ratio. A video's size is read before it opens.
- `AttachmentLightbox` opens a PDF in an iframe, Chromium's viewer
  (`plugins: true` on the window).
- The asset protocol: fetch and CORS privileges and an allow-any-origin
  header (pdf.js reads the bytes by fetch from the renderer's origin), and
  the request's headers passed on, for Range.
- The CSP allows `aleph-asset:` for media, frames and fetch, and workers
  from the app.
- pdf.js is a dev dependency: the renderer's bundle carries it, and the
  app's node_modules don't (as a dependency it packed its optional native
  canvas, 27 MB). Its licence is in `packages/desktop/licenses/`.
- Tests: `e2e/media-figures.spec.ts` (a generated PDF and WAV; the page's
  text inked on the canvas; the viewer opened and closed).

### MD2, as built (2026-10-15)

As planned above, with these particulars:

- `@aleph/shared`: `QUOTE_KIND`, `Block.clipPlace`, `noterPage` and
  `formatNoterPage` (`noter-page.ts`), `passageText`; the Kind clause
  takes `quote`.
- `packages/org`: `quote-block.ts`; the parser reads `:NOTER_PAGE:` and a
  quote heading's first quote block, and treats `:NOTER_DOCUMENT:` as
  reserved; the serializer writes `:NOTER_PAGE:` after `:KIND:` and
  derives `:NOTER_DOCUMENT:` (`noterDocument`) from a row's link and its
  children at every save.
- The index: `blocks.clip_place`, migration V3. The serializer's model
  marks a clipping's parents dirty in `patch` (before the drop and after
  the read, and every parent whose child list changed while a clipping
  stands in it), so the row's own lines render again with or without the
  key. Copies, pastes and `setBlockKind` keep the place for a quote alone.
- Main: `services/clippings.ts` (`clipPassage`, `clipPosition`), the
  `clip_passage` channel, logged on the host in the walk log.
- Renderer: `PdfViewer` on pdf.js's `PDFViewer`, `PDFFindController`,
  `PDFLinkService` and `EventBus` (the container must be absolutely
  positioned; with no locale link it falls back to its built-in English
  strings; its stylesheet was imported whole at first, and its `:root`
  declared `--sidebar-width`, which Aleph's layout reads, so the content
  moved off the sidebar's edge, your report of 2026-10-15: the text layer,
  the links and the pages are a vendor sheet now, `assets/pdfjs/`, its
  root variables scoped to the pane); the fit to the pane's width is
  computed at `pagesinit` and re-applied by a `ResizeObserver` when the
  rail opens or the window resizes; thumbnails drawn by `lib/pdf.ts`'s
  `drawPage` as they scroll into view. `AttachmentLightbox` hands a PDF to
  it with `hostId`, `place`, `passage` and `onClipped`; `OutlineItem`
  expands the host row on a clip (a child made under a row in the
  default-collapsed state stays hidden otherwise, as a Shift+Enter child
  would) and draws `QuoteBlockTools` with the trailing chips; the `quote`
  role takes the regular decorations.
- Chromium's viewer went with `plugins: true` on the window and the
  `aleph-asset:` frame allowance in the CSP.
- Found while building: pdf.js declares its match colours on the match
  element itself, so an override lands there; a wash over the text layer
  covers the page's ink, so the washes are thinned.
- Your first look, 2026-10-15, two reports with one lesson: a portal under
  the body is outside the outliner, and two of the app's window-wide
  mechanisms took it for the page. A drag over the text layer selected
  nothing: the outliner's row sweep starts on any press that is not on a
  clickable element and clears the selection on every move; it now leaves
  a dialog alone, as it leaves a popover. The toolbar's buttons worked on
  their lower half alone: the sheet starts 24px from the top, inside the
  titlebar's drag band, and `-webkit-app-region` is a union of rectangles
  that ignores stacking, so a press on a button's upper half dragged the
  window; the lightbox is `no-drag` while open. The spec's first clip is
  now a drag of the mouse; the drag band is beyond a hidden window's
  synthetic presses, so that one is checked by hand.
- Tests: `noter-page.test.ts`, `passage-text.test.ts` (shared);
  `quote-block.test.ts` (org); `clippings.test.ts`; the writer's and the
  kept index's clipping cases, and the writer's random walk clips too;
  `e2e/pdf-annotation.spec.ts`; `e2e/media-figures.spec.ts` opens the
  viewer. Design entry D94.
- Since (2026-10-18, TASKS.md): a link to a clipping ends in a quote mark
  (design-system D102); a clipping's own page holds the arrow after its
  passage, in the title (D94); Settings › PDFs › Clippings picks the tag every new
  clipping takes, `:CLIPPINGS: on` on that tag's drawer (`tag_clippings`,
  index v5), added by `clipPassage` in the clipping's own write
  (`clippings.test.ts`, `e2e/clippings-tag.spec.ts`); and the quote row
  works as a clone pill: a click beside it puts the caret there, Enter by
  side, Shift+Enter a first child, and typing beside it reifies the row
  into a block holding the link and the text, as a clone pill's does
  (`reifyPlacementToWrapper`), the clipping filed in the Library with its
  rows and its PDF (`e2e/clipping-row.spec.ts`).

### MD3, as built (2026-10-09)

- `previewSiteOf`, `playerUrlOf` and `LinkPreview` in `@aleph/shared`.
- `electron/main/link-preview.ts`: the fetch, gated on the answer,
  cached for the session; `previewSites` in `app-preferences.json`; the
  channels in `ipc/index.ts` and the preload.
- YouTube's player refuses a frame whose page sends no referrer, and a
  page loaded from a file sends none: its requests carry
  `https://aleph.local/` (`session.webRequest`). The CSP frames only the
  two players.
- Renderer: `WebEmbed` under the row (the row's under-text slot, with the
  figures), `lib/preview-sites.ts` (the answers, shared by every row and
  Settings), `PreviewsSection`, Fluent's `globe` in the Settings rail.
- Tests: `link-preview.test.ts` (shared), `e2e/web-embeds.spec.ts` (a local
  server stands in for the web, and counts that nothing is read before
  Show). The player was checked by hand against YouTube.

### MD3, the offer after the commit (2026-10-16)

Your Inbox of 2026-10-16: the offer showed while the address was still
being typed, before Aleph knew whether the page had anything to show.
Your answer: "Read first", behind a setting that can be turned off.

- **After the commit**: the embed reads the row's text as of when it was
  last left (`OutlineItem` holds the text its editor had on focus,
  `editingFrom`), so nothing shows, and nothing is read, while a link is
  typed or pasted; the offer comes once the row is left (Enter, the
  arrows, a click away). An embed already showing stays while the row is
  edited, and follows the new link once the row is left. Quick capture's
  draft is always being edited, so it shows none: its commit is Enter,
  which files it.
- **Read first** (`linkOffer` in `link-preview.ts`, the `link_offer`
  channel): for a site not yet answered, the main process reads the page
  (the same read and cache as a card's, image included) and the question
  shows only when the page has a title or a description; a video site's
  player is known from the address, so it asks with no read. A site said
  no to is never read. After Show, the card comes from the cache.
- **The setting**: Settings › Previews › Read pages before asking, a
  switch, on by default (`previewReadAhead` in `app-preferences.json`).
  Off, the question shows once the row is left, the page unread, and
  nothing is fetched from a site before a yes, as before. The page's lead
  no longer promises that.
- **Which links**: a link in Org's form alone on the row, whatever its
  label, counts as an address does (`soleWebLink`), since a pasted
  address is written as one (the same day).
- Tests: `e2e/web-embeds.spec.ts` (the read before the question, a page
  with nothing to show never asking, nothing shown or read while typing,
  the setting off, an answer in one window reaching another).
