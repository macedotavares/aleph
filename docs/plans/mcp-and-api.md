# The MCP, the API, and where a block came from

Three backlog items planned together, with your answers of 2026-11-14:
an Aleph MCP (`915fd121`), an API (`36acca9f`), and where a block came
from (`9c486c53`, F6), which ships with them since the MCP's direct writes
rest on it.

## The MCP

- **An AI app you turn on reads your workspace and changes it directly**,
  through the running Aleph; AI stays out of Aleph itself, the MCP its only
  door.
- **Off until you turn it on**, in Settings › Connections (taken as: a
  section of its own, D92), one switch per connection. Turning it on is the
  approval rule §11 asks for, as a Claude Code session you direct is your
  hand: its writes reach the graph directly, with no review list.
- **How an app reaches it**: an MCP client runs a small command, `aleph-mcp`
  (bundled with the app; Settings shows the line to paste into the client's
  config), which speaks MCP over stdio and passes each call to the running
  Aleph over a socket in app data, a token from Settings guarding it. With
  Aleph closed it answers that Aleph must be open.
- **What it offers**, each an MCP tool, through Aleph's own services:
  - read: search by words (S5's rule) and by meaning (S2), a node's page
    (its rows, notes, fields, tags), its references, today's day, a field's
    values, a tag's blocks;
  - change: rows (make, edit, move, delete to the Trash), fields (set,
    clear), tags (add, remove), tick and untick.
- **Every write is a step in Aleph's undo**, named for the app that made it
  ("Claude: 3 rows under Reunião CardAvantaj"), recorded in the activity
  log, and kept by History; the window shows it as any edit lands (its
  change set).

## The API

- **The same door for scripts and other apps**: a local endpoint (HTTP on
  localhost, the same token) and the `aleph://` URL scheme's actions, each
  its own switch in Settings › Connections, starting off. A caller you turn
  on writes directly, as the MCP does.
- **One library both use**: the backlog script's ops (`scripts/backlog.ts`:
  add, move, text, note, tag, field, tick, remove, trash) move into
  `services/workspace-ops.ts`, called by the MCP's tools, the endpoint and
  the script alike (CLAUDE.md, Writing the workspace from outside: "moves
  the ops out of the backlog's script once a second caller needs them").

## Where a block came from (F6)

- **`:ORIGIN:` in its drawer when it wasn't typed in Aleph**, written only
  then (a block typed in Aleph gains no line): `pasted`, `phone` (a capture),
  `mcp Claude` (the app's name). An edit in Emacs is your own edit, no
  origin. Later: `copied @handle`, `forked @handle` (phase 3).
- **"edited"** is added at your first text edit: `:ORIGIN: mcp Claude,
  edited`, tracked exactly, never read from `:UPDATED:`.
- **An MCP app's edit to a block you wrote** is marked until your next edit:
  `:CHANGED_BY: Claude`, which your next edit takes away.
- **A search criterion over it**: Origin is / is not, edited or not ("written
  by Claude and never edited by me").
- **How it shows**: a faint mark at the row's end for an origin other than
  yours, its tooltip the words ("Written by Claude", "Captured on the
  phone, edited"); nothing for a block you typed.

## What changes elsewhere, in this plan's commit

- CLAUDE.md rule §11: a connection the user turns on (the MCP, the API) is
  their approval, its writes reaching the graph directly, each an undo step
  named for it and kept by History.
- Spec §16: AI stays out of Aleph; an AI app reaches the workspace through
  the MCP alone.

## States and motion

| State | What shows | Motion |
|---|---|---|
| Off | Settings › Connections, each switch off | none |
| On | The switch on, the line to paste, the token with Copy | none |
| Aleph closed | the client's tool answers "Aleph must be open" | (in the client) |
| A write lands | The rows as any edit lands, an undo step named for the app | the edit's own (rows arriving) |
| A block from elsewhere | Its faint origin mark, the tooltip | none |

## Tests

- `workspace-ops.test.ts`: the ops as the backlog script runs them today,
  moved, each an undo step.
- `mcp.test.ts`: each tool against a fixture workspace through a fake
  transport; a write's change set and its undo step's name; Aleph closed.
- `origin.test.ts`: `:ORIGIN:` written for a paste, a capture and an MCP
  write, not for a typed row; "edited" at the first edit; `:CHANGED_BY:`
  taken by the next; round trip (LOAD_VERSION rises).

## As built: where a block came from (2026-11-16, autopilot)

- `blocks.origin` and `blocks.changed_by` (migration v32), written as
  `:ORIGIN:` and `:CHANGED_BY:` after `:ALIASES:`, read by the load and the
  paste, kept by the devices' document (`OWN`), LOAD_VERSION 15 with a
  corpus heading holding both.
- **Set**: a paste of text from outside Aleph (`paste-rows.ts`, no rows
  clipboard), a row keeping the origin its text holds; a capture from the
  phone (`fileCapture` with a landing), the Mac's capture window none; a
  row made with `ctx.actor` set, `mcp <app>`, which the connections set.
  Taken as: a paste of Aleph's own rows keeps theirs, since they are yours.
- **Edited**: your first text edit (`updateBlock`, `markTextEdit`) adds
  `, edited` and takes `:CHANGED_BY:` away; an app's edit of a block it
  didn't make sets `:CHANGED_BY:`; its edits of its own change nothing.
- **Found** by the Origin clause (`origin`: not typed here, pasted, the
  phone, an app; edited by you, never, either), `+ Origin` in the criteria.
- **Shown**: the row's faint mark (D126), from the row's facts
  (`RowFacts.origin`, `changedBy`).
- Not built: an edit in Emacs adding `, edited` (a reload writes what the
  file says), and the phone drawing the mark (its rows are its own).
- Checks: `origin.test.ts`, `row-facts.test.ts`, `load-version.test.ts`,
  `e2e/origin-mark.spec.ts`.
