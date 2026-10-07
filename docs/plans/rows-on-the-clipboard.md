# Rows on the clipboard

From `TASKS.md`, Outliner: "Rows on the clipboard: copy and cut of selected
rows with their structure and links, a paste of Org or indented text that
keeps its hierarchy (stars and indentation paste as text today), and a
second Cmd+A that selects every row. Also Duplicate (Cmd+D); the row menu
takes a Duplicate entry when it is built." All four were in Draft 18. Size
L. No schema change: every write lands in tables the org writer already
watches.

**Status: built 2026-10-07.** The four questions at the end were answered
the same day, each as recommended. The seam between renderer and main
process is typed in `packages/shared/src/types/rows-clipboard.ts`. Where the
build differs from the design is under "As built".

## What exists today

- **Inside one row**, copy and cut keep links (A3, 2026-10-02; cut
  2026-10-06): a selection holding a pill or a chip goes to the clipboard as
  canonical Org (`[[id:…][label]]`), and a paste of that text lands live.
  Only `text/plain` is ever written or read.
- **A multi-line paste** makes flat sibling rows. `pasteLines` strips each
  line's indentation and drops blank lines before anything else sees the
  text, which is where hierarchy is lost. `handleMultiLinePaste` then makes
  one `create_block` IPC call per line, in one history step, with no
  transaction: a refusal halfway leaves half a paste that undo can't reach.
- **A row selection** copies nothing. Selecting rows blurs the editor, so
  focus sits on `<body>`, and nothing listens for copy, cut or paste there.
  The selection is a set of placement ids (`SelectionContext`), and batch
  actions take the top-most selected rows (`topMostSelected`).
- **The Edit menu** holds the native cut, copy, paste, paste-and-match-style
  and select-all roles. On macOS a menu accelerator is handled before the
  page sees the key (`menu.ts`), so no keydown handler can catch Cmd+A, C, X
  or V in the real app. Copy, cut and paste still arrive as DOM events, from
  the menu and from the e2e harness alike; Cmd+A has no event.
- **Four routines copy blocks** (template seeding's `deepCopySubtree`,
  `broadcastTemplate`, the Library dissolve's `copyChildren`, and the
  loader, which gives a second heading with a known `:ID:` a fresh one).
  None copies a whole block: tags, field values, search queries, task state
  and other names stay behind.
- **Draft 18** had: Cmd+A twice selects every block in the view; Cmd+D
  duplicates a block and its children as its next sibling; "paste org
  content … Hierarchy is preserved … Block IDs are stripped and regenerated
  — pasted blocks are always new independent copies"; and a confirmation
  before deleting selected rows that have children. The current spec
  dropped the confirmation; undo is the safety net (an open question under
  Outliner).

## The design

### 1. One representation: the file's own text

The clipboard carries a selection as the org file would write it: headings
with their drawers, links as links, a clone as a bare placement line. A
paste reads it as a load reads the file, under rule 3: a heading whose
`:ID:` is already in the workspace becomes a copy with a fresh ID, and one
whose ID isn't keeps it. One reader then serves Aleph's own copies, a
subtree copied from the file in Emacs, and a copy from another workspace.

Everything the user makes reaches the file (CLAUDE.md), so the file's text
is a complete record of a subtree. What it leaves behind is what the file
leaves behind: graph positions, pins and the trash, the local conveniences.

### 2. What goes on the clipboard

- **Aleph's own flavour**, a custom type `application/x-aleph-rows`: JSON
  with a version, the workspace key, copy or cut, the full Org, the source
  rows (placement and block ids) and their open or closed state. Chromium
  keeps a custom type on the macOS pasteboard where only Chromium apps read
  it, and Aleph reads it back after a relaunch.
- **`text/plain`** for other apps and Emacs: question 3.
- **`text/html`**, a nested list of the rows' text with links as their
  labels, for Mail, Notion, Docs and Slack.

The copy event has to set its data before it returns, and the subtree
(collapsed children, fields, values) lives in the main process. So the
renderer asks the main process for the three flavours through one
synchronous IPC call, the app's first, and sets them in the event.
Serialising a normal selection takes milliseconds. The paste event reads
its flavours at once and hands them to the main process asynchronously.

### 3. Copy and cut

- **Which rows.** The top-most selected rows, each with its whole subtree,
  collapsed children included (read from the index; they aren't in the
  DOM).
- **What a paste of them makes.** Question 1. The recommendation: a row
  that shows as a clone pastes as a clone, and every other selected row
  pastes as a copy. Inside a copied row, a node that also lives elsewhere
  stays the same node: a tagged node (the Library files every one) or a
  node placed in two spots goes into the copy as a placement line. The rest
  is copied. "Elsewhere" counts the clone rule's places plus the Library;
  a pin doesn't count.
- **Rows that aren't content.** A References entry, a search result and a
  Library entry each copy as a clone of their node. A calendar day copies
  as a row holding its date link, the shape a load gives a day's clone.
  Years, months, tags, definitions and value rows don't copy; a selection
  of nothing else rings the bell.
- **Cut.** Question 2. The recommendation: copy, then the selection's
  delete, as one step (the Library dissolve's confirmation included). A
  paste of that cut in the same session puts the same rows at the paste
  point. A trashed node is restored and its placement moved; a removed
  clone gets its placement back. IDs, tags, fields and backlinks come back
  whole. A second paste of the same cut makes copies.

### 4. Paste

- **Reading.** Aleph's flavour first. Otherwise `text/plain`: Org when a
  line starts with stars in its first column (a fragment parse), indented
  text and Markdown otherwise (`-`, `*`, `+`, `1.` items, `#` headings,
  `[ ]` and `[x]` boxes as checkboxes), and today's flat lines when nothing
  is indented or marked. `text/html` from other apps isn't read, as today.
- **IDs.** A copy: a heading whose ID is in the index, live or trashed,
  gets a fresh ID; an ID the index doesn't have is kept. A cut: the same,
  except an ID this cut trashed, which is restored and moved.
- **Placement lines** become placements of the live node, through
  `createPlacement`'s guards (no cycle, one placement per parent). A node
  missing from this workspace becomes a row holding its label. A node
  already under the target parent rings the bell for that row: no second
  placement, and no silent duplicate.
- **What a copy carries.** Text, note, tags, field values (a free-text
  value gets a value block of its own; a value that is a node stays
  shared), kind (a code block with its header and lines, a search node with
  its query), task state as it was, and template marks when they come with
  their tag, so a tagged copy's template rows stay its template copies and
  the tag doesn't seed them twice. Left behind: other names, since a second
  node answering to the same name would make mentions ambiguous. A copy
  gets new `:CREATED:` and `:UPDATED:` times; a moved row, or one from
  another workspace, keeps its own.
- **Links.** A link between copied rows keeps pointing at the original, as
  the loader's duplicate-ID path leaves it. A link to a node this workspace
  doesn't have becomes its label: a load would otherwise make a stub node
  for it in the Library.
- **Tags from outside.** Org heading tags become tags, making tag blocks
  for new names, as a load does. A `#word` in plain or Markdown text stays
  text: pasted text opens no menus today, and "C#" and "issue #42" stay
  safe.
- **Where it lands.** With the caret in a row: question 4. With rows
  selected: after the last top-level selected row, and the pasted rows
  become the selection. With nothing focused or selected: at the end of the
  page. On an empty page: its first rows. Beside a collapsed row, the paste
  goes after it and the row stays closed.
- **Where rows can't land**, today's rules hold. The Library's top level,
  the hoisted title, a value cell, a note and a code block take the text,
  joined or as typed; a search node's results take it as text. Under a tag
  the rows go into its Template (`routeUnderTag`). Under Properties,
  Calendar, a year or a month, a paste of rows rings the bell.
- **The insert** is one main-process service in one transaction, through
  the guards and follow-up passes `createBlock`, `createPlacement` and
  `addTag` run: Library filing, task boxes, template seeding where copies
  are missing, the template broadcast inside a tag subtree, full-text
  indexing. A refused paste leaves nothing behind. It returns a receipt.
- **Undo** is one step: a history command holding the receipt, on the
  Library dissolve's model. Undo trashes the new rows, removes the new
  placements and puts restored rows back where the cut left them. Redo
  restores the same IDs.
- **After.** One bump of every list it touched, so the paste lands in one
  commit (U3a), and the rows fade in through `BlockRowShell`. Pasted rows
  keep the open or closed state they had where they were copied; outside
  text arrives open. The caret goes to the end of the last new row, the
  spec's rule for a multi-line paste.

### 5. Paste as clones (Shift+Cmd+V)

Places the copied rows themselves, each top-level row a placement of its
node, through the same guards. Rows from outside Aleph paste as Cmd+V
would. The Edit menu's Paste and Match Style goes: Aleph pastes plain text
only, so it does what Paste does. Its shortcut becomes Paste as Clones.

### 6. Duplicate (Cmd+D)

- Copies the row being edited, or the selected rows, by the same rules as
  a paste. Each sibling run's copies go right after the run, in order
  (A B C becomes A B C A′ B′ C′). A clone row duplicates as a copy, since a
  node sits under a parent once.
- From a row, the caret moves to the copy at the same offset. From a
  selection, the copies become the selection.
- The row menu takes "Duplicate", or "Duplicate N blocks", where the
  placeholder was, after Show in graph. It isn't offered on anchors,
  calendar years and months, tags, definitions or Fields and Template
  containers (the gates in `useBlockMenuActions`).
- One main-process call, `duplicate_rows`, through the paste service, with
  no clipboard involved.

### 7. Select all (Cmd+A)

- The Edit menu's Select All becomes Aleph's own item, which tells the
  window, as Settings… does. Any other focused field gets the native
  select-all from the renderer.
- In a row, the first press selects its text, as now. A press when the
  row's text is already all selected, in an empty row, or on a pill selects
  every row of the page. With rows selected, it selects every row. "Every
  row" is the page's rows, with References and the Properties table left
  out; collapsed rows come along with their parents. Escape clears, as now.
- A pill's Cmd+A (`PillWidget`'s key handler) moves to the same path. A
  real keyboard never reaches that handler today, since the menu takes the
  key first; the e2e reaches it over CDP, which skips the menu. To check in
  the packaged app before the change.

### 8. Where the code goes

- `packages/shared`: the clipboard payload, the paste target, the receipt,
  the duplicate request. Types first (rule 3).
- `packages/org`: `parseFragment` (a fragment into a tree with levels
  rebased, gaps folded by the loader's parent-stack rule), `serializeSubtree`
  (the writer's heading and placement-line renderers for chosen roots, with
  drawers or without), and a reader for indented text and Markdown into the
  same tree. Pure, with table tests.
- `electron/main/services`: copying a selection into its flavours, and the
  paste service (insert, receipt, undo and redo inverses), which Duplicate
  calls too.
- `electron/main`: registry entries, the synchronous copy channel in the
  IPC dispatcher and the preload, and the menu's Select All and Paste as
  Clones items.
- Renderer: the clipboard listeners, Cmd+D and Select All beside the
  selection's other actions (`canvasHooks.ts`); the editor's paste routing
  structured pastes to the service (`useBlockEditor.ts`); the history
  command; Duplicate in `BlockContextMenu` and `useBlockMenuActions`;
  carried open or closed state through `CollapseContext`.
- Docs: spec §11.4 (shortcuts), §11.7 (paste; its "a copied pill yields its
  label alone" has been stale since A3), §11.8 (selection); `TASKS.md`; this
  plan's As built.

### 9. Tests

- `packages/org`: fragment parse and subtree serialise round-trips; the
  indented-text and Markdown reader.
- Main process: per row kind, what a paste makes; rule 3 on live, trashed
  and missing IDs; a cut's paste keeping IDs and backlinks; clones (the
  cycle guard, the bell under a parent that holds the node); the Library,
  Calendar and tag guards; value blocks fresh or shared; no double template
  seeding; task boxes and filing; links to missing nodes as labels; undo
  and redo back to the exact state; a refused paste leaving nothing.
- `org-writer.test.ts` cases for paste and Duplicate (each save equal to a
  full render), and `kept-index.test.ts` sessions with paste, a cut's
  paste, Duplicate and their undos (the kept index equal to a rebuild).
- History: the new command.
- E2E in the packaged app, window hidden: copy and paste rows, a cut's
  paste with a mention elsewhere still resolving, an Org paste with
  drawers, an indented and a Markdown paste, Duplicate by key and by menu,
  the second Cmd+A, each one undo step, and a reopen proving the file. The
  clipboard events come from `webContents.copy()` and `paste()`, and Select
  All from the menu item: the calls the menu itself makes.

### 10. Outside this stage

- Asking before deleting rows with children (the Outliner question). Cmd+A
  then Backspace empties a page in two keys; one undo brings it back.
- Reading `text/html` lists from Notion or Docs; Logseq's `key:: value`
  properties; `#word` as a tag in plain text.
- Copy as Markdown or Org as menu entries; X1, export (parked).
- Folding `deepCopySubtree` and the dissolve's `copyChildren` into the new
  copier. Each has behaviour its own tests pin down to the byte, so it's a
  follow-up.

## As built

- **Where the code went.** `packages/org`: `parseFragment` and
  `serializeSubtree` (the writer's renderers, the plain flavour being the
  heading with no drawer). `@aleph/shared`: the reader for indented text and
  Markdown, with the structure check the renderer makes, and `textToContent`,
  moved there from the renderer so a paste in the main process makes
  backticks into code as typing does. Main process: `rows-clipboard.ts`
  (the copy) and `paste-rows.ts` (paste, Paste as Clones, Duplicate, undo,
  redo). Renderer: the selection's handlers in `canvasHooks.ts`, the row's
  in `useBlockEditor` and `OutlineItem`, the landing in `useRowsClipboard`,
  the Edit menu's items in `lib/edit-menu.ts`.
- **The copy reads the writer's own model.** `OrgWriter.currentData()`
  brings the model up to the index the way a save does, with no save, so a
  copy costs what a save costs. The writer's `render()` now runs the same
  refresh first. The random walk in `org-writer.test.ts` copies through it,
  among its other steps, and every save there still equals a full render.
- **The caret after a paste** goes to the end of the last top-level row
  made. §4 said the last new row; in document order that one can sit
  inside a closed row, where no caret can go.
- **Paste as Clones places references** (`[[ref:…]]` in the file), as a
  mention's clone is, so the rows stay clones once the original goes.
- **A cut takes tree rows only.** A selection holding a References entry, a
  search result, a Library entry or a value row rings the bell on Cmd+X; a
  copy of it still works. A Library entry's delete dissolves the node, which
  a cut has no business doing.
- **A pill's first Select All** goes through the pill's own handler, sent as
  its key. The pill's Cmd+A handler (2026-10-06) was reached only over CDP
  in the e2e; with a real keyboard the menu took the key first.
- **Indentation now means depth.** The 2026-09-30 rule (a pasted line drops
  its leading spaces, since a heading can't start with one) holds for text
  with no depth; text with depth reads its indentation first, then drops it.
- **Tests.** `fragment.test.ts` and `paste-outline.test.ts` for the
  readers; `paste-rows.test.ts` (19 cases) for the services;
  `kept-index.test.ts` and `org-writer.test.ts` for pastes, cuts, clones,
  Duplicate and undo, the writer's walk among them (it fails if fewer than
  100 clipboard steps go through); `history-store.test.ts` for the command;
  `e2e/rows-clipboard.spec.ts` (7 cases) in the packaged app, Select All and
  Paste as Clones clicked in the menu, as the OS does with their keys.

## Questions before code

1. **What a paste of copied rows makes.** Recommended: copies, with what
   they hold staying shared, as §3 describes; Shift+Cmd+V pastes clones.
   Alternatives: shared nodes stay shared at the top level too (a copied
   tagged row, a task included, pastes as a clone of it); or every paste
   makes clones, and Duplicate is the way to copy.
   **Answer: copies, with what they hold staying shared.**
2. **Cut.** Recommended: the rows leave at once, and a paste moves them
   back in with their IDs. Alternative: they stay in place, dimmed, until
   a paste moves them (Finder's way); Escape cancels.
   **Answer: they leave at once, and a paste moves them.**
3. **`text/plain`.** Recommended: Org headings without drawers (stars, tags
   as `:tag:`, links as `[[id:…][label]]`), which Emacs reads as Org; rich
   apps take the HTML list. Alternative: an indented `- ` list, valid
   Markdown and an Org plain list, with tags and fields left out.
   **Answer: Org headings.**
4. **A paste with the caret in a row.** Recommended: whole rows, with the
   row's text untouched: after the row, before it from the row's start, in
   its place if it's empty. Flat lines keep today's rule. Alternative: as
   typing would, the first row's text joining at the caret and the tail
   ending the last row.
   **Answer: whole rows.**
