# Attachments: paste, drop and pick a file into any block (A1 ✅, A2 ✅, A3 ✅ 2026-10-02)

Planned 2026-10-01, answers 2026-10-02 (user). From the TASKS.md item
under Properties & tags ("Attach a file to any block…"). The property
types decision (`docs/plans/property-types.md`, 2026-09-29) removed the
Image and File value types and reframed a file as content, available in
every block. This plan is that content: how a file gets in, where it
lives, and how it draws.

The trigger is the newcomer's gesture. A casual note taker pastes a
screenshot in their first session; today Cmd+V is plain text only
(`useBlockEditor.ts`, `insertFromPaste`), and an image paste drops
nothing.

## The model

A file is an org link in a block's text, and the bytes live in
`assets/` inside the workspace folder — the vault decided 2026-10-02
(`docs/plans/workspace-vault.md`), which ships first as V1:

```
Notes/
  Notes.org
  assets/
    pasted-2026-10-02-09-30-12.png
    relatório-q3.pdf
```

- **The link** is `[[file:assets/NAME][LABEL]]`, standard Org. Emacs
  follows it with `C-c C-o` and shows an image in place with
  `org-toggle-inline-images`, so the file stays legible outside Aleph.
- **The path is relative** to the org file, so the workspace moves as a
  folder: the org file and `assets/` together.
- **The bytes are a copy.** A drop or a pick copies the source file;
  the original is never touched or moved. A paste writes the
  clipboard's bytes.
- **SQLite stores nothing new.** The link is block text, as `[[id:…]]`
  links are; the index and the kept index carry it as text. A load and
  a save round-trip it untouched: the placement-line rule keys on
  `[[id:` and `[[ref:` (`links.ts`), so a heading whose whole text is
  one `[[file:…]]` link loads as an ordinary block.

## The write path

1. The renderer hands the main process the bytes (a paste) or the
   source path (a drop or a pick), through a new IPC channel.
2. A new main service, `services/assets.ts`, writes the file into
   `assets/` beside the org file, creating the folder on first use, and
   returns the relative path. Collisions take `-2`, `-3`…; nothing is
   overwritten.
3. The renderer inserts `[[file:assets/NAME][LABEL]]` at the caret
   through the ordinary text-edit path, so undo, the debounced flush
   and the org file all see a plain text edit. LABEL is the file's
   name.

Undo of the insert removes the link text and leaves the bytes: the
asset write sits outside the undo history by design (see Lifecycle).

## Getting a file in

- **Paste** (`useBlockEditor`): when the clipboard holds a file or an
  image and no text, save it and insert the link. A clipboard holding
  both text and an image keeps today's behaviour, text wins.
- **Drop** onto a row: same path, from the dragged file's path. The
  outline has no file-drop handling today; rows gain a drop target.
- **Pick**: "Attach file…" in the row's right-click menu, through the
  OS file dialog.

## Rendering (rule §10: decorations on the one row primitive)

Two modes, decided 2026-10-02, both keyed off `[[file:…]]` links found
in the row's text by `render-links.ts`. Which mode draws depends on
whether the link is the row's whole text.

**A link amid other text — a chip.** Type icon (Fluent), a very small
thumbnail when the file is an image, and the filename, drawn by the
same inline-widget machinery as pills and URL links; it selects,
deletes and copies as one unit. Clicking an image chip expands a
preview under the row and clicking again closes it, the way a pill's
portal peeks (`PortalContext`): ephemeral, one per host, gone on
reload. A non-image chip opens the file in the OS default app.

**A sole link in a row — the image is the row.** A paste into an empty
row, or a drop, leaves the link as the row's whole text, and an image
draws in place of text. It starts at a default size, its height capped
by a design-system token (280px) so a tall image doesn't push the
outline down. Hovering shows a small menu (Show full screen, Open in
Finder, Delete) and a thumb on the right edge that drags the width
between a minimum and the row's full width. Show full screen opens a
frosted-glass lightbox (D38). A sole non-image link draws the chip.
The row stays a block throughout: bullet, selection, right-click menu,
children — the image is the content render of the same row primitive.

The preview loads through a custom `aleph-asset://` protocol registered
in the main process and scoped to the open workspace's `assets/`
folder: the dev build loads over HTTP, so `file:` URLs are out, and the
scope keeps the renderer unable to read arbitrary paths.

Value cells render the chip once the renderer path is shared; the
image-row mode stays an outline affordance. Staging below.

## Lifecycle (decided 2026-10-02)

An edit never deletes bytes. Removing the link (backspace over the
chip, the hover menu's Delete, trashing the row) leaves the file in
`assets/`: the trash can restore the row, undo can restore the text,
and a version of the org file from before the edit still names the
file. Cleanup is explicit: a "Clean up unused attachments" command
(File menu) lists the files in `assets/` that no block names and
offers to delete them, to the OS trash.

## Names (decided 2026-10-02)

A paste is named by its moment (`pasted-2026-10-02-09-30-12.png`); a
drop or a pick keeps the source's name; collisions suffix `-2`, `-3`.
The folder stays readable to a human and to Emacs.

## Stages

V1, the workspace folder (`docs/plans/workspace-vault.md`), lands
first; `assets/` is created inside it.

1. **A1 — the pipe** (✅ shipped 2026-10-02). `services/assets.ts`, the
   `aleph:save_asset` channel, the `aleph-asset://workspace/…` protocol
   (handled at app-ready, gated by `resolveAssetPath`), paste of a
   clipboard file, the chip with its mini thumbnail, and the capped
   preview under the row. The newcomer's gesture works end to end:
   `e2e/attachments.spec.ts` pastes a PNG, sees the chip and the
   preview, reads the link from the org file, and relaunches onto it.
   One staging call: a row whose whole text is one image link renders
   in A1 as chip + preview below; the in-place image-as-the-row swap
   sits on the pill machinery and joins A2's hover menu and resize
   thumb, where the rest of that interaction lives.
2b. **A2 refinements** (✅ shipped 2026-10-02, your eight notes of the
   morning). Every image link is a chip, a sole one included — the chip
   stays on top, so any image row collapses down to it — and the figure
   below is the one `AttachmentImage` everywhere (§10): hover menu
   (Show in Finder, Delete the link), the resize thumb, widths keyed by
   block AND path (V33) so two images in one row resize apart. The
   figure opens and closes through `CollapsibleBody`, the motion a
   portal rides. Since the review of 2026-10-09 a figure starts closed,
   opens as its file lands (a paste, a drop, Attach: an image or a PDF
   alike, your second look), and each placement remembers what you set,
   in the collapse store with the rows' collapse (`figure:<row>:<path>`,
   per view, out of the file); before, a sole image's opened by default
   and the state lived per mount. The image is its own
   lightbox trigger: magnifier pointer, click anywhere on it. File
   drags gained one geometric controller on the canvas
   (`useFileDrop`): a row's middle is the target, highlighted with row
   DnD's drop-on box, and the drop appends chips at the end of its text
   through the editor's DOM — the row's authority while mounted; a
   row's top or bottom edge is the gap, drawn with row DnD's accent
   rule, one new sibling row per file; empty space and the + row insert
   at the bottom. Figures and chips are exempt from the marquee, whose
   shield ate their clicks. The open staggered at first — the grow
   measured its height while the width and the image were still arriving,
   the very trap BlockRowShell's asyncBelow note describes — so a figure
   now opens prepared: width fetched and image decoded first, then one
   clean grow (measured monotonic to a stable height, frame by frame).
   And the ninth note: Delete on the figure of
   a row that holds nothing else — no text beside the link, no
   children, no note — deletes the row, one undoable step; children
   keep their parent, a note keeps its row. Then the tenth and
   eleventh: the chip shows a pointer cursor, and a double-click or the
   row menu's "Rename file…" edits the label in place (stem selected,
   extension kept), renaming the file on disk through `renameAsset` —
   collisions suffixed, the width row following the path — while the
   chip's single click waits out the double-click window so a rename
   never flickers the figure. A rename is one row edit to undo; the
   file on disk keeps its new name, as the bytes sit outside history.
   Revised 2026-10-06 ([`clones-pills-links.md`](./clones-pills-links.md)):
   that undo left the link naming a file that was gone. A rename now moves
   every link to the file, in any block, and is its own undo step, which
   renames the file back.

2. **A2 — the hands** (✅ shipped 2026-10-02). A file dragged from the
   OS drops onto a row at the pointer's caret, through the paste path
   (the reorder drag is mouse-event based, so the two never meet).
   "Attach file…" in the row menu copies each pick into `assets/` and
   appends its link, one recorded edit. A sole image link draws the
   image as the row — the hidden editable beside it stays load-bearing,
   the typed-cell pattern — with the hover menu (Show full screen, Show
   in Finder, Delete), the right-edge resize thumb (80px to the row's
   width, persisted in `asset_widths`, V32: a local convenience beside
   graph positions, kept across loads and carried into a rebuilt
   index), and double-click opening the link as editable text. An image
   chip amid text toggles a preview below on click, remembered per
   placement since 2026-10-09 (it was ephemeral like a pill's portal); a
   chip for any other file opens it in the OS app; a
   preview or Show full screen opens the frosted lightbox (D38), closed
   by Esc or a click.
3. **A3 — hygiene** (✅ shipped 2026-10-02). The cleanup lives in
   Settings › Storage (your placement, "a Storage that will hold other
   stuff in the future"): the section counts `assets/` and lists what no
   block names — content links and literal value lines both counting,
   and a TRASHED block still counting, since a restore must bring a
   working image back — with "Clean up…" moving the unused to the OS
   trash after a confirm, the list recomputed main-side at action time.
   Chips in value cells had landed with the twelfth note. Copy keeps the
   links: a selection holding a pill or a chip goes to the clipboard as
   its canonical syntax (real Org in Emacs), and pasting that syntax
   into any row or cell lands live pills and chips
   (`insertContentAtCursor`); plain selections keep the native copy, and
   the structural multi-row clipboard stays its own backlog item. Also
   closed on the way: a filename carrying square brackets would have
   ended its own link's syntax — `safeName` bends them to parentheses.

## Tests

- `assets.test.ts`: first write creates `assets/`, collisions suffix,
  a path never escapes the folder.
- Org round-trip: a block whose text is only `[[file:…]]` loads as a
  block and serializes unchanged; one with the link mid-text likewise
  (`packages/org`).
- Paste path: a clipboard image becomes a saved file plus the link at
  the caret; undo removes the link and keeps the file.
- e2e: paste an image into a row in the packaged app, see the image
  row, relaunch, see it still.

## Decided

0. **Value cells take every image action** (user, 2026-10-02, "allow all
   the outliner image actions inside value fields"). Paste, drop, chips,
   figures, rename and delete work in a property value cell the way they
   do in the outline — the fold's dividend (rule §10): the cell IS an
   `OutlineItem`, so the one divergence was its paste override, which now
   takes files first. A value whose links are file-only stays a
   **literal** (your call, over the block-model alternative of filing its
   draft in the Library, which flipped the cell into a pick-pill): the
   drawer line carries the content verbatim — `:captura:
   [[file:assets/x.png][x.png]]` — through `ownLine`
   (org-sync/serialize-data.ts), whose gate widened from "holds an id
   link" (O5's mixed text-and-pill case) to "holds an id or file link".
   Found by the e2e on the way: a plain draft value lives only in its
   drawer LABEL, and labels flatten links, so without the literal line
   the image died at the next load. The figures also now follow the
   editor's live serialization (`editorLiveContent` in OutlineItem):
   nothing bumps `block:` topics for the editor's own saves, so a
   dropped chip's figure state reads the DOM-fresh content and lets the
   store reclaim it when it catches up. Delete on a sole-image VALUE
   removes the value — `onDeleteRow` is the cell's own gesture there.
   The follow-up (your screenshot, the same day): "+ then Backspace"
   leaves the field's + row holding the caret, whose right-click offered
   nothing. An add-row with an `onAttachFiles` owner now carries "Attach
   file…" on right-click and is a file-drop target of its own (the drop
   hands the saved files over through an `aleph:attach-files` event, with
   row DnD's drop-on highlight): an empty field's + makes one value
   holding the chips, and the outline's + makes one row per file at the
   end — the shapes a paste and an empty-space drop already make.

1. **Where an image shows** — both modes, by context (user,
   2026-10-02): the chip with a small thumbnail and the filename when
   the link sits amid text, expanding below on click like a link
   portal; the image as the row when the link is the row's whole text,
   capped default size, hover menu, right-edge resize thumb.
2. **Lifecycle** — edits never delete bytes; the cleanup command is
   the one deleter.
3. **Names** — timestamp for pastes, source names kept, suffixes on
   collision.
4. **Preview cap** — 280px height, a design-system token; full size in
   the lightbox.

5. **Where a resized width persists** (user, 2026-10-02) — a local
   convenience in SQLite beside graph positions. View layout; the org
   file stays clean Org, and a full index rebuild returns images to the
   default size.
