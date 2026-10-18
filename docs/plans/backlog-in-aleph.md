# The backlog in Aleph

Aleph's backlog moves from `TASKS.md` into the live workspace, under
🔘 Aleph (#projecto) › ✅ Tasks, which you made on 2026-10-19 with Inbox,
Next Up, Open, Parked and Done. You write in its Inbox in Aleph; Claude
files and keeps it there with tags, fields and search nodes, writing the
org file from outside. The backlog becomes Aleph's standing test of its
tasks, its fields, the org round trip, and live reload
([`live-reload.md`](./live-reload.md), LR1).

Your answers, 2026-10-19:

- Live reload first. Until LR1 ships, Claude writes the file only with
  Aleph quit; the port is such a write.
- A Claude Code session you direct writes as you do, like a script you
  run: rule §11 gains a line saying so, and History keeps each version.
- An item's type is a tag; its area is its place under Open. Critical, Ask
  first and their kind are flags, kept in one multi-option field.
- `TASKS.md` becomes a pointer to the workspace.
- During a session, a watch on the file wakes Claude when a row lands in
  the Inbox, and Claude files it then.

## The model

```
🔘 Aleph                       #projecto
  ✅ Tasks
    Inbox                      you write here
    Next Up                    numbered rows, each mentioning an item
    Open
      Outliner                 one node per area
        <the outcome sentence> #bug, Flags: Critical
          Filed 2026-10-18, from your Inbox ("…")
          Claude, filing: …
          Your answer, 2026-10-19: …
    Parked
      <the outcome sentence>   #feature, Brings it back: …
    Done
      2026-10-19, <the batch>  shipped items, moved at each filing
    Waiting on you             search nodes
    Open bugs
    Shipped this week
```

**Tags.** `#backlog` extends `#tarefa`, so every item takes its task box
(`estado`, ticked as `terminado`, T9). Five tags extend `#backlog`, one per
type: `#bug`, `#improvement`, `#feature`, `#question`, `#chore`, each with
its own colour.

**Fields on `#backlog`**, each written only when set:

| Field | Type | Holds |
| --- | --- | --- |
| Flags | text, several values, fixed options | Critical, Ask first |
| Plan | text | the plan's path in the repo |
| Commit | text, several values | the commits that shipped it |
| Brings it back | text | on a parked item, what brings it back |

**An item** is a row whose text is the outcome sentence. Its children are
rows, in order: the Filed line with your words, then each note with its
label, as in `TASKS.md` (`Claude, filing:`, `Your answer, <date>:`,
`Claude, <date>:`, `Status:`). A note holds one line (rows hold the rest),
so each `TASKS.md` note line is one row. A ported item's `:CREATED:` is its
Filed date.

**Text.** Backticks become inline code (`~code~` in the file, C2), bold
becomes Org's `*bold*` (E1), and a Markdown link to a plan becomes the
path as code, with the plan also in the item's Plan field.

**Next Up** holds numbered rows, each a mention of an item with words
beside it (`[[id:…][VZ3]], the rows inside a day windowed`): a row that
is a link and nothing else would be a clone, whose home moves to the
Library.

**Done** holds shipped items under a dated row per filing, as
`docs/archive/done.md` holds them under dated headings.

**Views.** Three search nodes under ✅ Tasks: Waiting on you (a
`#question`, or Flags holding Ask first, open), Open bugs (`#bug`, open,
grouped by area where V1's grouping reaches it, sorted by date otherwise),
Shipped this week (`#backlog`, done, changed in the last 7 days).

## The port

A one-off script, kept in the scratchpad: it reads `TASKS.md` and writes
the subtree, the six tags and the four fields into a copy of
`showoff.org`.

1. Built and run against the copy, loaded hidden in the packaged build
   (`ALEPH_BACKGROUND=1` and a throwaway `--user-data-dir`, the probe
   that measured LR1).
2. Checked there: the tags, the fields and every item load; the number of
   open items in `TASKS.md` equals the items under Open and Parked; the
   first save writes the copy back unchanged, which is the round trip.
3. Then the live file: Aleph quit, the file compared with the copy's
   source (`cmp`), backed up, written, Aleph opened. Auto mode refuses
   writes to `showoff.org`, so this step runs in Manual mode, or as one
   command you paste in Terminal.app.

What moves: the open items of every area, Parked, and the current Next
up queue. What stays in the repo: `TASKS.md` whole, moved verbatim to
`docs/archive/tasks.md`, with its dated ordering decisions, and
`docs/archive/done.md`, both frozen. `TASKS.md` at the root becomes a
pointer: where the backlog lives, its `aleph://` link, and the archive.

## Working the backlog after the port

- **Reading**: the file, at any time. Aleph saves a second after each edit.
- **Writing**: a dev script in the repo, run as `pnpm backlog …`, as
  `pnpm walks` is: list the Inbox, move a row under an area, add a child
  row, set a field, add a tag, tick an item. It edits the text as an Emacs
  user would, every heading with its full drawer, writes the file whole
  (to a temporary file, then renamed), and refuses when the file changed
  while it worked. Before LR1, it refuses while Aleph runs.
- **The Inbox watch**: `pnpm backlog watch` prints each row that lands in
  the Inbox; run under the Monitor tool during a session, each line wakes
  the session to file it.
- **Shipping**: the commit ships the code; the tick, the Status row and
  the Commit field follow it in the workspace. That pair takes the place
  of "ticked in the same commit".
- **CLAUDE.md**: the backlog section names the node and the script; rule
  §11 gains its line; the `backlog` skill's routine holds (filing, the
  picker, the labels), with the workspace in place of `TASKS.md`; the
  autopilot reads the workspace too. The memory follows.

## Order

1. LR1, planned in [`live-reload.md`](./live-reload.md), its own PR.
2. The port, after LR1, so the first filing after it lands live.
3. The script and the watch, with the port.

## Decide first

1. **Tag names.** Recommended: English, `#backlog`, `#bug`,
   `#improvement`, `#feature`, `#question`, `#chore`, as the items and the
   repo are. The other way: Portuguese, as the workspace's other tags are
   (`#tarefa`, `#projecto`, `#reunião`).
2. **The Filed line.** Recommended: the first child row, so your words
   stay under the item. The other way: fields (Filed, a date; Source;
   Your words), searchable, with the quote in a field.
3. **Items waiting for a later phase.** Many open items carry "waits for
   phase 3". Recommended: a Waits for field (phase 2 to 5), so "phase 1's
   open items" is a search node. The other way: the answer row alone, as
   today.
4. **Done's shape.** Recommended: a dated row per filing, as `done.md`
   has. The other way: shipped items flat under Done, with Shipped this
   week as the view.
