# Quick capture holds a draft until Enter

Built 2026-10-11.

A follow-up to W2 ([`tabs-and-windows.md`](./tabs-and-windows.md)), from
the `[ASK FIRST]` item in TASKS.md (App & settings): "quick-add sends text
to Aleph in real time while it's being typed. no need for that. only on
enter should it commit the new entry to the day node."

## Decisions (Miguel's answers, 2026-10-11)

- **The capture lands only on Enter or the Add button.** Until then it is a
  draft that lives in the capture window. Nothing else sees it: the day,
  search, the @ menu, References, the Library, the graph, the file.
- **The draft lives in the window**, through the row primitive. The other
  way was a real block kept out of today, hidden everywhere by hand, where
  each place missed would show a half-typed draft.
- **Escape keeps the draft**, as a click elsewhere does. Emptying the text,
  or the menu's Delete, throws it away.
- **A quit or a crash keeps it.** The draft is saved with the app as it is
  typed, in app data (never the workspace file), and the next capture
  brings it back.

## What the person sees

- The capture window opens on the draft, empty or as it was left.
- Text, `@` mentions, `#` tags, a note (Option+Enter) and a checkbox
  (Cmd+Enter) work as on any row. A tag's fields, and what its settings
  bring (a template, a task box, a default), come when the row lands.
- Enter or the Add button lands it at the end of today, today made if
  needed, as one write. A blank draft lands nothing.
- Escape, Cmd+W or a click elsewhere puts the window away and keeps the
  draft. The menu's Delete, or Cmd+Backspace, throws it away.
- One thing still happens at once: `@` "Create new block" makes its node
  when picked, as anywhere, since the link needs a target.

## How

- **Shared** (`types/capture.ts`): `CaptureDraft` (`id`, `content`, `note`,
  `tags`, `task`, `createdAt`), `newCaptureDraft`, `isBlankDraft`,
  `isCaptureDraft` (reading the saved file back). `CaptureRow` goes.
- **The draft's answers** (`services/capture-draft.ts`, the capture window
  only): the calls that name the draft's id are answered from the draft at
  the IPC call (`answerLocally` in `lib/ipc.ts`), before the main process:
  its block, tags, note, checkbox, text, and no fields, children or other
  places. Every other call goes to the main process as before. The data
  service, the history and every hook above the call run as for any row, so
  the row primitive never knows it edits a draft (rule §10 holds:
  `OutlineItem` draws it). The calls a capture row makes were read from a
  probe of the live window (2026-10-11): `get_block`, `update_block`,
  `settle_labels`, `get_block_tags`, `add_tag`, `get_block_properties`,
  `get_missing_required_props`, `get_children`, `get_children_of`, the three
  counts, `set_block_note`, `set_task_state`.
  - First built one layer up, replacing the data service's methods for the
    draft. That skipped what those methods do after a write: the topics
    they bump (`block:`, `tags:`) and a tag's wave. Cmd+Enter set the
    draft's checkbox and the row didn't redraw until the window opened
    again (Miguel's report, 2026-10-11). Answering at the call keeps them.
- **Landing** (`services/quick-capture.ts`, `fileCapture`, data channel
  `file_capture`, logged as a new row): in one transaction, a row at the
  end of today, then its text through `updateBlock` (links, labels and the
  Library's filing as typing does), its tags through `addTag` (templates,
  fields, task settings), its note and its checkbox. `startCapture`,
  `endCapture`, `resumeCapture` and `isBlankCapture` go: no row exists
  before Enter, so none is left blank at a close or at quit.
- **Saving the draft** (`capture-window.ts`): `<userData>/workspaces/<key>/
  capture-draft.json`, one per workspace, beside its index. The window
  saves it 300 ms after a change and at once when it is put away; a blank
  draft, or one that landed or was thrown away, removes the file.
  `aleph:capture_draft` reads it, `aleph:save_capture_draft` writes it.
  `capture_row` and `endOpenCapture` go.
- **The window** (`useQuickCapture`, `CaptureApp`): Enter and Add land;
  Escape, Cmd+W and a click elsewhere keep; Delete throws away. After a
  landing or a throw-away the window's undo history is cleared, since its
  steps name a draft that is gone. Backspace on an empty draft does
  nothing (the window holds one row).

## Tests

- `quick-capture.test.ts`: a draft lands at the end of today with its text,
  tags, note and checkbox, today made if needed; a blank one lands nothing.
- `capture-draft.test.ts`: the draft's service answers for the draft and
  passes every other call through.
- `e2e/quick-capture.spec.ts`: nothing reaches the main window or the file
  before Enter; Enter and Add land; Escape and a click elsewhere keep the
  draft; Delete throws it away; a relaunch brings a draft back.
