# The tips again

Backlog #72: Settings has an option that puts the tips Aleph ships with back
in the workspace, for someone who deleted them and wants them again. Planned
and built in a cloud session on 2026-12-10, at the user's word to plan and
build without stopping ("Plan and build everything you can by yourself").
Each call below that the item left open is the plan's, the user's to
overturn.

## What there is

The tips are the template `electron/main/first-run.org`, filled by
`firstRunOrg` (`first-run.ts`) when the Welcome screen makes the first
workspace on a Mac (`docs/plans/first-run-tips.md`). They sit flat under
Home, the Notebook, a row a tip, each followed by its demo: a row tagged
`idea`, Dune tagged `book` with an `author`, a link to Dune, a link to
today, a task, a search node for `idea`, a note. Nothing offers them again.

## The calls

- **Where they land: under one row titled Tips, at the end of the
  Notebook** (the item asked: the Library, Home or today). The Notebook is
  where they began and where the Library files their tagged rows from.
  Flat at its end, as on first run, they would mix with the person's own
  rows; one row keeps them together and is one thing to delete when done.
  The first run keeps its flat layout, whose reason was that a nested tip
  opens folded: here the press opens the Tips row's page, where every tip
  shows at once.
- **A second press makes a fresh copy** (the item asked: a copy, or a jump
  to it). The tips once put back hold no mark that finds them again, and a
  mark (a role, a stored id) would be one more thing for a rename or a
  delete to keep right, for a rare press. Each copy is a step ⌘Z takes
  back, and its page opens, so a press that wasn't wanted is seen at once
  and undone at once.
- **How it reads in Settings: a group Tips in Settings › Workspace, last,
  with one row**: label *Tips*, the line *Puts the tips Aleph ships with
  back in the Notebook.*, a button *Put back*. The workspace's group,
  because what it changes is this workspace's notes. The words are the
  item's own, for the copy pass on the Mac (`docs/copy-audit.md`, rows 459
  and 460): this cloud session drafts no strings.
- **The tags and the field are the workspace's own**, matched by name, as
  any paste of text matches them: a workspace that still has `idea`,
  `book` and `author` gets its rows tagged with those; one that has lost
  them gets the tags made again, and Dune's `author` as a field of Dune
  alone (an ad-hoc field), which the tip still shows. No definition or
  binding is made: the template's Tags and Properties stay with the first
  run.
- **Today's link is to the workspace's own today**, made if missing
  (`getOrCreateToday`). The template's day rows (today's welcome) are left
  out: they speak of a first launch.

## How

- `tipsOrg(title, dayId)` in `first-run.ts` cuts the Notebook's rows out of
  the filled template, one level up, under `* <title>`: text a paste reads.
  The ids `{{id:…}}` makes are fresh at each call, so the copy's search node
  and links point inside the copy.
- `services/tips.ts`, `tipsText(ctx, title)`, the IPC channel `tips_text`,
  read through the renderer's workspace service (`workspaceService.tipsText`,
  beside `create`, which writes the tips on first run): today's day id, then
  `tipsOrg`. It reads; it writes nothing but today's
  day when it is missing, as `get_or_create_today` does.
- The renderer pastes the text with `pasteRows` at the end of Home, inside
  one `historyStore.batch('paste-rows', …)`: the same write and the same undo
  step as ⌘V of that text on the Notebook's page. It is a paste, already in
  the efficiency catalogue, so no new gesture or budget.
- `hooks/usePutTipsBack.ts` runs it, closes Settings and opens the Tips
  row's page (`jumpToBlock`, via `link`).

## States and motion

- **Idle**: the button.
- **Working**: the button disabled, from the press to the paste's answer
  (a few rows: well under a second).
- **Done**: Settings closes as its close button closes it (its own leave),
  and the Tips page opens as a jump opens one (the view's cross-fade).
- **Failed**: the row's line reads *The tips couldn’t be put back.* until
  the next press; the reason goes to the log. No motion of its own.

## Tests

- `first-run.test.ts`, *tipsOrg, the tips put back (#72)*: the text holds
  every tip of the template under one row, one level up; pasted into a
  first-run workspace it makes one Tips row under Home with the tips under
  it, the tags and the search node again, and links to the existing day.
- `e2e/tips-again.spec.ts`: Settings › Workspace › Put back closes Settings
  and opens the Tips page with its tips (Dune tagged `book`, the search
  node); the Notebook ends with Tips; ⌘Z takes it away.
