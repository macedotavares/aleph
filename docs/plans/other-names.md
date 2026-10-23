# Other names

A node can go by more than one name. Its text is its main name, and it can
have other names: "Marta Pereira" on her page, "marta" in the journal. A
mention keeps the name it was written with, and `@marta` still finds her.
Filed 2026-10-06 from a rename that rewrote every mention of a person,
mid-sentence included. Size M. One migration, new IPC, both processes.

**Status: shipped 2026-10-06.** Where the build differs from the design
below, "As built" at the end says how.

Decided on 2026-10-06:

1. **Other names only.** No prompt when a rename touches mentions: typing
   in the title renames everywhere, as today, and a name you want kept is
   an other name.
2. **A drawer key, `:ALIASES:`.** Org-roam's format for `:ROAM_ALIASES:`:
   names separated by spaces, a name holding a space, a `"` or a `\` in
   quotes with those two escaped. Written only when the node has one.
3. **"Also" on screen.** The line under a page's title reads "Also marta ·
   Sofi"; the menu entry is "Other names…".
4. **Not for tags, field definitions or days.** A tag's or a field's name is
   schema, and a day's name is its date.

## What the app does today

A mention is `[[id:uuid][label]]`. Nothing in it records whether the label
follows the node: a label equal to the node's text follows, any other is
custom (`updateBlock`, `services/blocks.ts`). The editor saves every 300 ms
while you type, and each save rewrites every `[[id:X][old]]` in the index
to the new text, and every value labelled with it. Two consequences:

- **A rename sweeps up custom labels.** It passes through every state the
  typing passes through. Renaming "marta" to "Marta Pereira" passes through
  "Marta", and a mention labelled "Marta" by hand follows from there on.
- **Mounted editors rename on their own.** `useAutoRenamePills` classifies
  each pill once, at first sight, and renames the ones that track their
  target as the target's saves arrive, then saves the row. Per pill, so it
  sweeps nothing.

## The model

A node has a main name, its text, and other names: plain strings, trimmed,
none empty, none equal to the main name, no two alike.

- **A label equal to the main name follows renames of the main name.**
  Unchanged, except that it now happens once, when the edit ends (below).
- **A label equal to another name follows edits of that name.** Editing
  "sofi" to "Sofi" in the names editor relabels the mentions that said
  "sofi". Removing a name leaves its mentions as they are, as custom labels.
- **Make main swaps two names, and no mention changes.** "Marta Pereira"
  becomes the text and "marta" an other name; every mention keeps its words.
- **The main name taking another name's place drops that one.** Typing the
  title to "marta" while "marta" is another name leaves one "marta", the
  main one, and its mentions follow it from then on.

Values (`block_property_values.value`) follow the same rules as mentions.

## Labels settle when the edit ends

The typing save no longer relabels. `updateBlock` takes `labelsLater`; the
editor's 300 ms save passes it, and the main process records the label the
block had before the first such save. `settleLabels(id)` relabels from that
label to the current one, once. The editor calls it on blur and on unmount,
after the last save (the main process takes calls in order). Any other
write of the block's text (Enter, a merge, a paste, undo) settles first, so
it relabels from the recorded label. Closing the workspace settles every
block still pending, before the final save.

On screen nothing changes: `useAutoRenamePills` still renames mounted pills
as the saves arrive. It learns one thing: a pill whose label is one of the
target's other names doesn't track the main name, so Make main leaves
mounted pills alone.

What's left: an app that dies mid-rename keeps the index as it was, with
mentions under the old label, which then read as custom. The file and the
index agree, and renaming again doesn't reach them. Accepted, as rare.

## In the file

```org
** Marta Pereira
:PROPERTIES:
:ID: …
:CREATED: …
:UPDATED: …
:ALIASES: marta "Marta T."
:END:
```

After `:UPDATED:`, before `:KIND:`. `ALIASES` joins the reserved keys, so a
hand-written `:ALIASES:` becomes the node's other names, trimmed to the
names kept. On a tag or a calendar block the loader drops them, and the
next save leaves them out: a tag's and a definition's headings are
synthesised and write none. In Emacs the names are readable, and inert
unless the companion learns them.

## In the index

V37: `blocks.aliases`, a JSON array, NULL when there are none, and a partial
index on blocks that have them. A column on `blocks`, so the writer's
existing trigger on `blocks` records a change and `kept-index` needs
nothing new: a load rebuilds it from the file.

## Where you set them

One editor, `OtherNamesEditor`, a popover on `PortaledAutocomplete` (the
link label editor's primitive, D15's floor). The main name on top, read
only. Then a line per other name: edited in place; × removes it; "Make
main" on hover. An empty last line adds one. Enter saves every line at once
and keeps the add line open for the next. Escape or a click outside closes,
keeping what was typed. Each change is one undo step.

Three ways in:

1. **The page.** Under the hoisted title, "Also marta · Sofi" at the
   caption size, "Also" in `--ink-faint` and the names in `--ink-muted`.
   Hidden when there are none. A click opens the editor under it.
2. **The row menu**, "Other names…", on any row whose block may have them
   (`useBlockMenuActions`: not a tag, a definition, a day, a container, a
   code block or a protected block). The editor opens under the row.
3. **A link's label.** When "Edit label" holds a label that is none of the
   target's names, the editor offers "Add as another name". It saves the
   label and adds the name, one undo step.

## Where they're used

- **The `@` menu.** `searchBlocks` matches other names too, by word prefix,
  case and accents aside, as the index matches text. A node found either
  way is one result, carrying `matchedNames`, the other names the query
  matched where the node's own name didn't. The menu lists the node's row,
  then a row per matched name: "Mãe" with "Marta Pereira" in `--ink-faint`
  beside it. Picking that row writes `[[id:…][Mãe]]`. A node whose own name
  matches too is its own row alone: "bruno" lists Bruno Dutra once, though
  Bruno is one of his other names (your answer of 2026-10-22, "only the
  first should show"). The other pickers show one row per node.
- **Unlinked mentions** match every name, whole word. "Link this" links the
  first name the row holds, longest first where two start at one place,
  with the word as written. The renderer no longer sends a label.
- **Cmd+F** finds a node by any name, ranked with the phrase matches.

## Shared types first

- `Block.aliases?: string[]`, filled by `toBlock` and every block read.
- `BlockWithPlacement.matchedNames?: string[]`.
- `LocalDataService`: `setOtherNames(id, names, renamed)`,
  `makeMainName(id, name)`, `restoreNames(id, content, names)` (undo),
  `settleLabels(id)`; `updateBlock(…, { labelsLater })`;
  `linkUnlinkedMention(source, target)`.

## Tests

- `packages/org`: the drawer line both ways, quotes and escapes, the key's
  place, nothing written for none.
- `org-writer.test.ts`: a save after a name change equals a full render.
- A main-process suite: typing saves defer and `settleLabels` relabels
  once; a custom label equal to an in-between state survives; Enter and
  undo settle first; an other name's edit relabels its mentions; Make main
  relabels nothing; the main name taking another's drops it; values alike.
- `searchBlocks`, unlinked mentions and the link, with names.
- `e2e/other-names.spec.ts` against the packaged app: add a name from the
  row menu, see the Also line, `@` finds the node by it and writes its
  label, Make main leaves that mention as written.

## Docs

Spec §7.4 (link labels), §10.2, §11.10, §11.12, §11.13, §11.14, §13.5;
`CLAUDE.md`'s drawer rule; `docs/plans/emacs-org-file.md`; TASKS.md.

## As built

- **Which blocks.** `mayHaveOtherNames` also refuses a block with no place
  (a value's own block, written on its holder's drawer line). The row menu
  decides without asking the main process: not protected, not an anchor, a
  tag, a definition, a container, a code block or a day, and a placement of
  its own on that surface (`useBlockMenuActions`, `namesFixed` for a day's
  page).
- **Two editors defer.** The row editor (`useBlockEditor`) and the hoisted
  title, its own renderer (audit R12), both save with `labelsLater` and
  settle on blur and on unmount, only when their typing deferred something.
- **Mounted pills.** `useAutoRenamePills` tells a swap from a typed rename
  by the names: the old text becoming an other name it wasn't before is a
  swap, and pills saying it stop tracking. An other name edited in place
  (one position changed) relabels the mounted pills that said it, as the
  main process does for the rest.
- **Undo.** `setOtherNames` records the names before and after and the
  renames, inverted on undo; Make main records `restoreNames` with the text
  and names on both sides, and repaints the editors showing the text.
- **Tests.** `packages/org/src/aliases.test.ts`,
  `services/other-names.test.ts` (16), a case in `org-writer.test.ts`
  (and Make main and names in its random walk), `e2e/other-names.spec.ts`
  (4).

