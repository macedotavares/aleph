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
- **One command registry** (your answer of 2026-12-01,
  [`programmability.md`](./programmability.md), sixth round): the palette,
  shortcuts, the URL scheme, the MCP, the API and later scripts call the
  same commands, and `workspace-ops.ts` is the registry's first half. Each
  command takes what it acts on as arguments, says whether an outside
  caller may call it, and keeps a stable id.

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
  phone, edited"); nothing for a block you typed. Revised 2026-11-18 (below,
  Where a block came from, revised): the words moved to the bullet's
  tooltip, and the mark went.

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
| A block from elsewhere | Its words in the bullet's tooltip (a faint mark until 2026-11-18) | none |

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
  (`RowFacts.origin`, `changedBy`), until 2026-11-18 (below).
- Not built: an edit in Emacs adding `, edited` (a reload writes what the
  file says).
- Checks: `origin.test.ts`, `row-facts.test.ts`, `load-version.test.ts`,
  `e2e/origin.spec.ts`.

## Where a block came from, revised (2026-11-18)

Your Inbox of 2026-11-18 found both halves short: a filter for pasted rows
listed none, and the mark on a phone capture stood in the way ("i want
origin info recorded, but not displayed at all times").

- **No mark on the row.** Its words join the bullet's tooltip, under the
  times and where the node was made (`bulletTitle`, `place-lines.ts`). The
  three icons only the mark used (`bot`, `phone`, `clipboard_paste`) left the
  icon set. The Origin criterion is how a person finds such rows.
- **Every paste marks.** The main process's paste marked text from outside,
  and the window's ways of pasting never reached it. Now each row whose text
  the paste alone wrote is `pasted`: a line into an empty row (the editor's
  one-line paste, a step of its own, `savePasted` in `useBlockEditor.ts`),
  lines that split a row (`linesEdit`, `pastedOrigins`, and its fallback),
  rows with depth at the key (`rowsEdit`, a `CreateOp`'s `origin`). A paste
  into your own text, and the row that takes your text after the caret,
  stay yours. A link to one of your nodes is yours, wherever its text was
  copied. A copy of your own rows keeps each row's origin, at the key as in
  the main process.
- **Undo.** A text write can set the origin exactly (`updateBlock`'s
  `origin`, a `TextOp`'s, an `updateBlock` command's), and its undo puts
  back the one before, so an empty row a paste filled is yours again after
  Cmd+Z.
- Checks: `outline-edit.test.ts` (the lines and rows pastes' rules against
  the main process's read), `e2e/origin.spec.ts` (each way of pasting
  through the window, the Pasted search listing the rows, the undo and redo,
  and the bullet's tooltip).

## As built: the MCP and the API (2026-11-16, autopilot)

- **Settings › Connections** (`ConnectionsSection.tsx`, this Mac's, in its
  preferences): "Let AI apps connect" and "Let scripts connect", each off
  until turned on; the lines to paste into an MCP app's settings, with Copy;
  the API's address; one token for both, with Copy and New token.
- **The MCP**: `resources/aleph-mcp.cjs`, bundled (extraResources) and run
  by Aleph's own binary as Node, so nothing needs installing. It speaks MCP
  on stdio (initialize, tools/list, tools/call, ping) and passes each call
  to the running Aleph over `connections.sock` in app data, with the token;
  with Aleph closed it lists the tools Aleph left beside the socket and
  answers a call that Aleph must be open. The app's name comes from its
  `clientInfo` ("claude-ai" is Claude). Taken as: no MCP library, since the
  protocol's part used here is a few JSON-RPC methods.
- **The API**: HTTP on 127.0.0.1:7316 (`ALEPH_API_PORT` names another, as
  the e2e harness does for each test's app; since 2026-11-20 a port another
  app holds shows in Settings › Connections, the switch off), `GET /tools`, `POST /tools/<name>`
  with the token as a bearer, `X-Aleph-App` naming the caller. Taken as: the
  `aleph://` URL scheme's actions stay out, since any web page could call
  them and a link can't carry the token safely.
- **The tools** (`services/connection-tools.ts`; renamed and extended on
  2026-11-25, below): search, search_by_meaning, read_node, references,
  today, tagged, tags_and_properties, property_values, read_search_node;
  add_nodes, edit_node, move_node, delete_node, set_property,
  clear_property, tag, untag, tick, untick, add_search_node,
  edit_search_node. A
  write runs through the workspace's ops with the app as `ctx.actor`, so a
  row it makes carries `:ORIGIN: mcp <app>` and its edit of yours
  `:CHANGED_BY:`. Each answers with its step: the ops that undo it (a row
  made is taken away for good, `take-away`; a trashed one brought back,
  `bring-back`) and the ops that make it again.
- **Undo**: the step reaches every window (`aleph:connection-step`), which
  records it in its history (`connectionStep`); Cmd+Z runs its undo ops as
  you, Cmd+Shift+Z its redo as the app (`apply_connection_ops`). The activity
  log records each write and each undo or redo under that channel.
- Checks: `connection-tools.test.ts`, `workspace-ops` through the backlog
  script, `e2e/connections.spec.ts` (the real command against the app: a row
  added, its mark, Cmd+Z; the API with and without the token).
- **A script of yours, against the API** (backlog #66, 2026-12-10):
  `packages/desktop/scripts/alfred-log-search.py`, an Alfred workflow's Run
  Script step that logs each search under a row in today's day, made at the
  end of today when there is none, with `today` and `add_nodes` as
  `X-Aleph-App: Alfred`. Its setup is its header. A search made while Aleph
  can't be reached waits in the workflow's cache folder and lands with the
  next; a `[[` in it takes a zero-width space so it stays text. Checked by
  `e2e/alfred-log-search.spec.ts`, which runs it as Alfred does against the
  test's app.

## As built: the guide and search nodes (2026-11-25)

Plan: [mcp-guide.md](mcp-guide.md), section 3's words approved by the author
on 2026-11-24. Backlog items 01a20487-ccc and 01a20547.

- **The renames**, in Aleph's words (`docs/voice-and-words.md`): `add_rows`
  is `add_nodes` (input `nodes`, each node's `properties`), `edit_row`
  `edit_node`, `move_row` `move_node`, `trash_row` `delete_node`,
  `set_field` `set_property` (input `property`), `clear_field`
  `clear_property`, `field_values` `property_values`. Answers say
  `properties`, and a task reads `open` or `done`. No aliases.
- **New tools**: `tags_and_properties`, `read_search_node`,
  `add_search_node`, `edit_search_node`. `references` lists places
  (`clonedIn`) and the properties holding the node as well as its mentions.
  `add_nodes` takes `task`, `children` (4 levels) and node values;
  `move_node` takes `from`. A day is named by `today` or its date: a write
  makes it, a read finds it without making it.
- **Titles and annotations**: every tool has an MCP `title` and
  `annotations` (`readOnlyHint`, `destructiveHint: false` on the two adding
  tools, `openWorldHint: false`). `connections.ts` builds its reads from
  `readOnlyHint`.
- **`GUIDE`** (`connection-tools.ts`): the MCP's `instructions`. The command
  asks Aleph for it at `initialize` (the socket's `guide` method), reads
  `connections-guide.txt` beside the socket while Aleph is closed, and falls
  back to one sentence. The API serves it at `GET /guide`. Claude Desktop
  keeps a server's instructions from its model and shows it each tool's
  name and description alone (the Desktop run, 2026-11-26), so the guide is
  also a read tool, `workspace_guide`, whose description asks the model to
  read it once in a chat before its first write. A fact the person tells
  about a node, with no request, is offered before it is written (the
  author's answer, 2026-11-26).
- **A search from an app** (`services/connection-query.ts`): written in the
  `:QUERY:` shape with leniencies (a tag's `#` and capitals, a property by
  its name in any case, `{"node": id}`, `open`), each value typed from the
  property's definition, the whole search refused with every problem by its
  path and nothing written.
- **Canonical tag names**: every tool strips a leading `#` and makes a tag's
  name canonical. Before, `tag` with "Book" made a second tag beside
  `book`.
- **The clone rule at the write**: a new top-level node of `add_nodes` whose
  whole text is one link, with nothing under it, becomes a place of the
  linked node (`convertToClone`) when the rule allows it, as the blur and the
  load make it (docs/plans/exact-clones.md). Before, the index held a link
  row the next load replaced. Its undo removes that place; its redo adds the
  link row again, which the next load or blur makes a place. A nested child
  node is left to the load.
- **Errors without their kind**: `connections.ts` strips the "InvalidInput: "
  that `AppError` puts before a message, so an app reads the refusal's own
  words.
- **`ALEPH_MCP_LOG`**: with it set, `aleph-mcp.cjs` appends one JSON line for
  each message it answers (`at`, `method`, `client`, `tool`, `args`,
  `isError`, the reply's first 2,000 characters).
- **`pnpm mcp-eval`** (`scripts/mcp-eval.ts`): `setup`, `start`, `stop`,
  `reset`, `replay`, `score`, with `--check <folder>`. It builds an invented
  workspace, runs a test Aleph hidden on it, and scores 13 chat tasks from
  the files and the call log.
- **Error lines outside section 3**, for the author's review:
  - “{date}” is no date: write YYYY-MM-DD, YYYY-MM-DDTHH:MM with before and
    after, or today with on. (a time condition, where "now" isn't taken)
  - depth takes a whole number of 1 or more, with part-of alone.
  - count takes a whole number from 1 to 200.
  - a value is text, a number or {"node": id}.
  - value takes one of: true, false, yes, no.
  - exact takes one of: true, false.
  - task takes one of: open, done.
  - children go 4 levels deep at most.
  - nothing is on {date} yet.
  - text or note is needed. / value or node is needed. (today's, with a
    full stop)
  - The fallback instructions say "with its child nodes" where they said
    "with its rows".
- Checks: `connection-query.test.ts` (5), `connection-tools.test.ts` (20),
  `connections.test.ts` (3); `e2e/connections.spec.ts` (3, against a
  scratch build); `pnpm mcp-eval` setup, start, replay, score: 12 PASS and
  T0 to read. The Desktop run is the main session's, with the author.
