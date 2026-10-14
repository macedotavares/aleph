# Keyboard focus continuity

TASKS.md item 4 (2026-09-24): after deleting a node, pressing Escape, or
switching between Library and Calendar, the keyboard is "locked out". The
user has to click or tab repeatedly before typing or arrowing works again.
The requirement: the outliner never gets into a state where the user can't
type or move the cursor.

Also covers `docs/archive/fixes-and-improvements.md:226` ("make sure something always
has focus when viewing an outline, even after deletion, hoisting, etc.").

## Why it happens

Row navigation lives in each editor's `onKeyDown` (`useBlockEditor`). With
`document.activeElement` on `<body>` (or on a sidebar button), no editor
receives the key, so nothing moves. Focus ends up there in three ways:

1. **The focused row unmounts.** Delete, the tag input closing, a remount after
   a data bump. Chromium runs the focus fixup rule and focus falls to `<body>`.
   The delete handlers try to focus the previous editor, but they capture the
   DOM node before the bump (it may be replaced by then) and do nothing when
   there is no previous editor (first row, or a pill widget above).
2. **Something blurs on purpose.** Escape in an editor calls `el.blur()`. The
   marquee start blurs too, but that one is deliberate and stays.
3. **The outline is replaced.** A section switch remounts the whole `Outliner`
   (`key={root:…}`). The sidebar's buttons for the Library, the Tags and
   Properties section and the Graph take focus on mousedown, so
   activeElement lands on the button.

## Design

One hook, `useFocusKeeper(containerRef)`, mounted by both shell canvases next
to `useOutlinerShortcuts`. It does two things.

### A. It remembers the last row that had focus

On `focusin` inside the container, if the target is a row focusable (the same
selector `OutlinerContext.getFocusables` uses), store
`{ el, placementId, blockId, index }`. `placementId` comes from the enclosing
`.outline-item-row[data-placement-id]`, which is unique per rendering. A clone
rendered twice shares a block id, so the block id alone can't pick the row.

### B. It restores focus when focus was lost by accident

A `MutationObserver` on the container (childList, subtree), plus a `focusout`
listener, schedule a check for the next frame. The check restores focus when:

- `document.activeElement` is `<body>` (or null), and
- the last blur wasn't deliberate: no Escape-blur, and no pointerdown in the
  last 300 ms (a click somewhere is the user choosing where focus goes; the
  marquee start is one of these), and
- no overlay owns the keyboard (an open `.overlay-surface`, a dialog, an
  autocomplete).

The restore target, in order:

1. the remembered element, if still connected;
2. a focusable in the row with the same `placementId` (the row re-rendered);
3. a focusable with the same `blockId`;
4. the focusable at `index - 1` (the row above the deleted one), else at
   `index` (the row that moved up into its place), caret at the end.

The + of an empty outline is a focusable here, as it is for the arrow keys
(2026-10-07). Without it, undoing the only row of a day, which has no title
row above, put the caret at the end of the first row of the day's References.

This fixes every delete path at once (Backspace on empty, Cmd+Shift+Backspace, the
context menu's Delete, a tag input closing) without touching each handler.
The handlers' own `prevInfo.el.focus()` calls stay. When they land, activeElement
isn't body and the keeper does nothing.

### C. It routes navigation keys when nothing holds focus

A window `keydown` listener. When activeElement is `<body>`, or a non-text
button outside the outline (sidebar, titlebar), and no overlay is open:

- **ArrowUp / ArrowDown / Enter** (no modifiers): focus the remembered row if
  it is still in the outline, else the first row (ArrowUp: the last row).
  Caret at the end. `preventDefault`, so the key only resumes; a second press
  moves. Enter on a focused button keeps its native meaning.
- **Printable characters are not routed.** A letter typed into whatever row
  the keeper picks would edit a node the user didn't choose. After Escape or
  a section switch, one arrow press brings the caret back.

Escape therefore means "stop editing": the caret leaves, and ArrowUp/Down or
Enter resumes on the same row.

### D. Sidebar buttons don't take focus on click

The buttons for the Library, the Tags and Properties section and the Graph
get `onMouseDown={e => e.preventDefault()}`, the
same as the Calendar item already has. Keyboard Tab still reaches them.
The effect is that focus falls to `<body>` after a section switch, and C
covers it.

## Not in scope

- Marquee-delete focus: the selection is deliberately focus-free. After
  deleting a selection, C resumes on the next arrow press.
- Auto-focusing the first row on every navigation: that puts a caret where
  the user didn't ask for one. C makes the first keypress enough.

## Verification

Probe (packaged app, hidden window) each path, reading `document.activeElement`
after the action and after one ArrowDown:

- Backspace on an empty first row, on an empty middle row, and below a pill row
- Context-menu Delete, Cmd+Shift+Backspace
- Escape, then ArrowDown, then typing
- Library → Calendar via the sidebar, then ArrowDown
- `#tag` + Enter on a clone row (the tag input closes)
- Marquee drag still blurs and stays blurred
