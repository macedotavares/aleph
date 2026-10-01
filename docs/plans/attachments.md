# Attachments: paste, drop and pick a file into any block

Planned 2026-10-01, from the TASKS.md item under Properties & tags
("Attach a file to any block…"). The property types decision
(`docs/plans/property-types.md`, 2026-09-29) removed the Image and File
value types and reframed a file as content, available in every block.
This plan is that content: how a file gets in, where it lives, and how
it draws.

The trigger is the newcomer's gesture. A casual note taker pastes a
screenshot in their first session; today Cmd+V is plain text only
(`useBlockEditor.ts`, `insertFromPaste`), and an image paste drops
nothing.

## The model

A file is an org link in a block's text, and the bytes live beside the
org file:

```
workspace.org
assets/
  pasted-2026-10-01-09-30-12.png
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
asset write sits outside the undo history by design (see lifecycle,
question 2).

## Getting a file in

- **Paste** (`useBlockEditor`): when the clipboard holds a file or an
  image and no text, save it and insert the link. A clipboard holding
  both text and an image keeps today's behaviour, text wins.
- **Drop** onto a row: same path, from the dragged file's path. The
  outline has no file-drop handling today; rows gain a drop target with
  the caret-position insert dropped text would get.
- **Pick**: "Attach file…" in the row's right-click menu, through the
  OS file dialog.

## Rendering (rule §10: a decoration, no parallel row)

Two parts, both keyed off `[[file:…]]` links found in the row's text by
`render-links.ts`:

- **In the text, a chip**: the file's label with a type icon (Fluent),
  drawn by the same inline-widget machinery as pills and URL links.
  Click opens the file in the OS default app (images open in a
  lightbox, below). The chip is the editing handle: it selects,
  deletes and copies as one unit, as a pill does.
- **Under the text, an image preview**, for image extensions (png,
  jpg, jpeg, gif, webp, svg, heic): a bounded-height thumbnail in a row
  slot, the way `BlockNote` mounts in the note slot. Click opens it
  full size in a lightbox overlay (frosted glass, D38). A row with
  several image links previews each in order. Non-image files get the
  chip alone.

The preview loads through a custom `aleph-asset://` protocol registered
in the main process and scoped to the open workspace's `assets/`
folder: the dev build loads over HTTP, so `file:` URLs are out, and the
scope keeps the renderer unable to read arbitrary paths.

Value cells render the same chip once the renderer path is shared; the
preview slot stays a row affordance. Staging below.

## Lifecycle

An edit never deletes bytes. Removing the link (backspace over the
chip, trashing the row) leaves the file in `assets/`: the trash can
restore the row, undo can restore the text, and a version of the org
file from before the edit still names the file. Cleanup is explicit: a
"Clean up unused attachments" command (File menu) lists the files in
`assets/` that no block names and offers to delete them, to the OS
trash.

## Stages

1. **A1 — the pipe.** `services/assets.ts`, the IPC channel, the
   `aleph-asset://` protocol, paste of a clipboard image into a row,
   the chip rendered in text, the image preview slot. The newcomer's
   gesture works end to end.
2. **A2 — the other doors.** Drop onto a row, "Attach file…" in the row
   menu, non-image chips opening in the OS app, the lightbox.
3. **A3 — hygiene.** The cleanup command, chips in value cells, copy of
   a row keeping its file links (meets the existing clipboard bug's
   fix).

## Tests

- `assets.test.ts`: first write creates `assets/`, collisions suffix,
  a path never escapes the folder.
- Org round-trip: a block whose text is only `[[file:…]]` loads as a
  block and serializes unchanged; one with the link mid-text likewise
  (`packages/org`).
- Paste path: a clipboard image becomes a saved file plus the link at
  the caret; undo removes the link and keeps the file.
- e2e: paste an image into a row in the packaged app, see the preview,
  relaunch, see it still.

## Questions before the code

1. **Where an image shows.** Recommended: chip in the text plus a
   preview under the row. The alternative, a thumbnail inline in the
   text, fights the contentEditable caret the way pills used to, and
   the one-line row model.
2. **Lifecycle.** Recommended: edits never delete bytes; the cleanup
   command is the one deleter. The alternative, deleting when the last
   link goes, breaks undo and old file versions.
3. **Names.** Recommended: a paste is named by its moment
   (`pasted-2026-10-01-09-30-12.png`); a drop or pick keeps the
   source's name; collisions suffix. The alternative, content-hash
   names, dedups identical bytes and makes `assets/` unreadable to a
   human.
4. **Preview size.** A bounded height (proposal: 280px, a
   design-system token), click for full size. Or full width always,
   which makes a screenshot-heavy outline mostly image.
