# Plan: Aleph's MCP guide and search nodes (backlog items A and B, planned as one)

Items: A, "A chat connected to Aleph through the MCP knows how your workspace is organised" (01a20487-ccc, App & settings); B, "A chat connected to Aleph through the MCP can create a search node and read its results" (01a20547, App & settings). Their answers of 2026-11-24 are under the items. **Status:** planned 2026-11-24, approved by the author the same evening (section 7's answers): build it. Built 2026-11-25 on branch `claude/mcp-guide`. The Desktop run of 2026-11-26 passed 11 of 12 and found that Claude Desktop keeps the connection's instructions from the model: it shows each tool's name and description alone, and the model said so when asked to quote the guide. At the author's answers that evening, the guide became a read tool too (`workspace_guide`, section 3 unchanged), and a fact told with no request is offered before it is written (T7). The second Desktop run follows.

Planned 2026-11-24 by the planner (opus, high). I changed no file. Measurements and checks I ran:
- `pnpm test:guarded electron/main/services/connection-tools.test.ts`: 6 of 6 pass.
- `pnpm typecheck`: passes in 7 s.
- The size of today's tool list and of the proposed one (both below).
- The headless-Claude check from your answer 3. Result: **it can't hold.**

The examples in this plan are invented. George Eliot and Thoreau are public-domain authors.

Files the plan changes:
- [connection-tools.ts](../../packages/desktop/electron/main/services/connection-tools.ts)
- [connection-tools.test.ts](../../packages/desktop/electron/main/services/connection-tools.test.ts)
- [connections.ts](../../packages/desktop/electron/main/connections.ts)
- [aleph-mcp.cjs](../../packages/desktop/resources/aleph-mcp.cjs)
- [connections.spec.ts](../../packages/desktop/e2e/connections.spec.ts)
- [backlog.ts](../../packages/desktop/scripts/backlog.ts) (two exports only)
- [package.json](../../packages/desktop/package.json)
- [mcp-and-api.md](mcp-and-api.md)
- [spec.md](../spec.md) (§16 only)
- [copy-audit.md](../copy-audit.md)

New files:
- `packages/desktop/electron/main/services/connection-query.ts`, with its test
- `packages/desktop/scripts/mcp-eval.ts`
- `docs/plans/mcp-guide.md`

## What I measured first: headless Claude Code can't reach Aleph

- This Mac's Claude Code runs under settings managed from outside it (read, never changed): they disable command-line MCP servers (`disableSideloadFlags`) and allow a fixed list of servers, Aleph not among them.
- I ran it once, with a dummy server and Haiku, and it cost almost nothing:
  `claude -p … --mcp-config '{"mcpServers":{"probe":{"command":"/usr/bin/true"}}}' --strict-mcp-config`
  It answered that `--mcp-config` is disabled by managed settings (`disableSideloadFlags`).
- So the fallback from your answer 3 applies. You run the chat tasks in Claude Desktop, against a test Aleph and a test workspace, and a script scores the results.

## 1. Goal and non-goals

**Goal.**
- **Item A.** A chat connected through the MCP knows how a workspace is organised and uses the tools as you would:
  - It puts rows on the right day of the Calendar.
  - It finds a node's other places.
  - It tells a tag from a property, and follows the workspace's own patterns.
- **Item B.** The chat can make a search node, change its search, and read what it lists.
- **One guide.** It is written once, with the search's shape in it.

**Non-goals.**
- No tool to take a node out of one place (Remove), or to place an existing node with a reference placement. No op exists to put a removed place back, so the undo couldn't be exact. A row whose whole text is one link already gives a node another place.
- No tool makes a tag's property or changes a property's settings. Properties are made in Aleph.
- No MCP resource or prompt (decision 4).
- No aliases for the old tool names (decision 2).
- No change to the undo step labels beyond add_nodes and the two new search tools.
- No change to `blocks.ts`, `placements.ts`, `workspace-ops.ts` or `docs/engine.md`. The properties refactor's three branches change all four.
- No `pnpm efficiency` run (decision 21).

**States and motion** (CLAUDE.md, step 6). Nothing new is drawn.

| What | What shows | Motion |
|---|---|---|
| A search node an app made | Its row under its parent, with its results as children, as any search node | Arrives as any write lands (its change set) |
| Its undo step | "Claude: search node “Open greenhouse tasks” under Home" in the window's undo | none |
| A query an app got wrong | Nothing in Aleph. The app reads the error | none |

## 2. Decisions already made

1. **One worktree, `.claude/worktrees/mcp-guide`, on branch `claude/mcp-guide`.** Your answer 1. The properties branches change `blocks.ts`, `placements.ts`, `workspace-ops.ts`, the spec and `engine.md`. This plan changes none of the first four.
2. **The tool names and the model-facing words follow `docs/voice-and-words.md`.** Your answer 2: a model repeats to you the words it reads. The renames:

   | Old | New |
   |---|---|
   | `add_rows` (input `rows`, each row's `fields`) | `add_nodes` (input `nodes`, each node's `properties`) |
   | `edit_row` | `edit_node` |
   | `move_row` | `move_node` |
   | `trash_row` | `delete_node` |
   | `set_field` (input `field`) | `set_property` (input `property`) |
   | `clear_field` | `clear_property` |
   | `field_values` | `property_values` |

   - Answers say `properties` where they said `fields`.
   - A task's state reads `open` or `done`. It no longer reads `todo`.
   - No aliases: nothing calls the old names except `e2e/connections.spec.ts` and Claude Desktop, which reads the tool list again at each start. The Alfred item isn't built.
3. **The guide is the MCP's `instructions`.**
   - Its text is `GUIDE` in `connection-tools.ts`, beside `TOOLS`.
   - At `initialize`, the command asks Aleph for it. If Aleph is closed, it reads `connections-guide.txt` beside the socket.
   - Reason: one source, held by a test to the tools it names and to Aleph's words.
4. **No MCP resource and no prompt.** A model reads neither unless you attach it in the client. What it must know goes where it reads it every time: the instructions and each tool's description.
5. **The reference for a search's shape sits in `add_search_node`'s `query` description.** It costs about 1,000 tokens in every chat (section 3). The model reads it at the moment it builds a search. A separate "guide" tool would add a step each time, and the model may skip it.
6. **A search is written in Aleph's own `:QUERY:` JSON**, the shared `FilterNode`, with a few leniencies.
   - It is read back in the same shape.
   - One shape serves the model, the file and the spec, so no second language has to be kept in step.
7. **A property condition's value type comes from the property's definition, never from the model.** The model can't know the types. This also holds once `claude/one-field-type` removes `search-result`.
8. **A search naming a property, a tag or a node the workspace lacks is refused.**
   - Every problem is listed in one error, each with its path, and nothing is written.
   - Reason: a search that names nothing lists nothing, with no sign why.
9. **`add_search_node` takes a required `parent`.** The guide says: with no place named, today's day. This matches `add_nodes` and the Calendar's role. You can move it.
10. **Results come in the order the search node shows them**, through `executeSearchQuery`: its view, its kept list, its cap of 200.
    - `read_search_node` pages them: 50 by default, 200 at most, with `total` and `more`.
    - Adding or editing a search node answers the first 20.
    - Reason: the model reads what you see.
11. **Two new reads, and `references` widened.**
    - `tags_and_properties`: telling a tag from a property needs the schema. Today `read_node` hides empty properties, so nothing shows that #book gives Author.
    - `read_search_node`.
    - `references` gains places (`clonedIn`) and property values. Today it passes 0 for both.
12. **`add_nodes` gains `task`, `children` and node values. `move_node` gains `from`.**
    - Today a model can't make a task, nest nodes, or give a property a node from `add_rows`.
    - `move_row` fails on a node in two places and has no way to name one.
13. **Tag names are made canonical in every tool**: a leading `#` stripped, then `canonicalTagName`. **This is a bug today:** `addTag` stores the name as given, so `tag` with "Book" makes a second tag beside `book`. Its test fails before the fix.
14. **`edit_search_node` is included.**
    - It uses the `query` op the backlog script already uses.
    - Its undo is the old query.
    - Without it, a model asked to change a search makes a second one.
15. **Every tool gets an MCP `title` and `annotations`** (`readOnlyHint`, and `destructiveHint: false` on the two adding tools).
    - `connections.ts` builds its list of reads from `readOnlyHint`, so there is one list.
    - Claude Desktop shows titles in its permission prompts.
16. **No workaround for the managed setting.**
    - Never name the server after an allowed entry.
    - Never let Claude Code's Bash call Aleph's API in place of the MCP for this check.
    - Reason: both go around a setting managed from outside this Mac.
17. **The check runs in `/private/tmp/claude-501/aleph-mcp-check/`.**
    - It holds the build in `release/` and the run in `run/`, outside the repo and outside iCloud.
    - Reason: a Unix socket's path must stay under 104 characters. The scratchpad gives 147; this path gives 69.
    - Your Aleph and your workspace are never touched.
18. **Claude Desktop gets a second entry, `aleph-check`, beside `aleph`.**
    - The main session adds it with your go-ahead, after a backup, and removes it after the run.
    - Reason: it's your app's settings.
19. **`aleph-mcp.cjs` logs each call when `ALEPH_MCP_LOG` is set, one JSON line each.**
    - It does nothing otherwise.
    - Reason: the score reads reads too, and only the command sees them.
20. **The check's script is `packages/desktop/scripts/mcp-eval.ts` (`pnpm mcp-eval`).**
    - `trail-eval.ts` and `related-eval.ts` set the precedent.
    - The check reruns whenever the guide or a description changes. The scratchpad doesn't last.
21. **No efficiency run.** The change adds nothing per row or per write. Reads run only when an app calls, through existing reads. `tags_and_properties` is one pass over Tags, the kept counts, and the definitions.
22. **No walk test is extended.** Every write goes through existing ops: `add` with `query`, `query`, `task`, `tag`, `field`, `take-away`, `bring-back`.
23. **No shared types change.** Every new type is the main process's own.
24. **Docs.**
    - The plan is saved as `docs/plans/mcp-guide.md`.
    - `docs/plans/mcp-and-api.md` gets an "As built" section.
    - Spec §16's tool list is rewritten.
    - `docs/copy-audit.md` gains the new error strings under "AI apps and scripts (Connections)".
    - `docs/engine.md` is unchanged: the engine doesn't change.
25. **The backlog items are ticked by the main session after the Desktop run passes.** The outcome is only checked there ("tick only what was checked").

## 3. The proposed text (the user approves it before anything is built)

### Size, and what it costs a chat

Each chat with the connection on carries this text in its context. Claude's context holds 200,000 tokens, and a page of prose is about 500.

| | Words | Tokens by words × 1.3 | Tokens by characters ÷ 3.5 (JSON) |
|---|---|---|---|
| Today: instructions + 17 tools | 37 + 757 | ~1,030 | ~1,700 |
| Proposed: guide + 21 tools | 551 + 2,170 | ~3,540 | ~4,830 |
| The search reference alone | 316 | ~410 | ~1,000 |

That's about 2,500 to 3,100 more tokens per chat: 1.5 to 2.4% of a chat's room, or six pages of prose. Annotations and titles are client metadata and add nothing to the model's context.

### The opening instructions (`GUIDE`)

```
Aleph is an outliner. Everything a person writes in it is a node: a line of text, a book, a person, a day. A node has an id and its text, and may hold a note, tags, properties, a checkbox and child nodes. Every node opens as a page.

How a workspace is organised:
- The Calendar holds one day for each date. A day holds what the person wrote that day. A new node with no other home goes on today's day: give the parent "today", or a date as YYYY-MM-DD for another day. In the Calendar, only days hold nodes: a year or a month refuses them.
- Home is the person's own outline: the projects, areas and lists they built. Put a node there under the node they name.
- The Library is kept by Aleph. It lists every tagged node, every node in two or more places, and nodes that only a link names. Never add or move a node into it. A tagged node made on a day stays on that day, and the Library lists it too: leave it where it is.
- A tag, such as #book or #task, says what kind of thing a node is, and gives its nodes properties. A property is a named slot holding a value on one node: Author is “George Eliot”, Status is Active, Project is the node “Greenhouse rebuild”. A value is text, a number, a date, one of the property's options, or another node. tags_and_properties lists the workspace's tags and properties. Use the ones it has, spelt as it spells them. A tag named in a write that no node carries yet is made new; make one only when the person asks.
- A node can appear in several places. Each place shows the same node, so an edit shows in all of them. references lists a node's places, the nodes whose text mentions it, and the properties holding it as a value. To mention a node in text, write its link: [[id:<id>][<its text>]]. A node whose whole text is one link shows the linked node in that place.
- A task is a node with a checkbox, open or done. tick marks it done; untick opens it again. add_nodes makes one with "task": "open". A tag can make every node carrying it a task.
- A search node lists every node that matches its search, and keeps the list current. add_search_node makes one; read_search_node reads what it lists.

How to work:
- Follow the workspace's own pattern. Before adding a node of a kind it already holds (a task, a book, a person), read one or two of them with tagged and read_node, and add yours the same way: the same tag, the same properties, the same kind of parent.
- Find a node with search, by its words, or with search_by_meaning when the person describes it in other words. Read it before changing it.
- When the person tells you something about a node in their workspace without asking you to change it, such as a project paused or a book's author, offer to record it: name the node, the property and the value, and write it once they say yes.
- An id can be given by its first 8 characters.
- Each write reaches the workspace at once, as one step the person can undo in Aleph, named for this app.
- Speak of the workspace in Aleph's words: node, place, page, tag, property, value, task (open or done), search node, the Calendar, the Library, Home, the Trash.
```

### Shared inputs

- `ID`: "A node's id or its first 8 characters; 'today' or YYYY-MM-DD for a day."
- `AT`: string, `first` or `last`. "Where among the parent's child nodes: 'last' by default."
- A node in `add_nodes`. Required `text`, no other keys allowed:
  - `text`: "One line. A link [[id:<id>][<text>]] mentions a node."
  - `note`: "One line, with no links."
  - `tags`: string[], "Tag names, without #."
  - `properties`: an object. Each value is a string, a number or `{"node": ID}`, or a list of those. "Property name to value: text, a number, an option by its name, a date as YYYY-MM-DD, or {"node": id}. A list for several values."
  - `task`: `open` or `done`. "Gives the node a checkbox."
  - `children`: an array. "Child nodes, each written as this node is."

### The tools

Each entry gives the name, its title, its inputs (required ones marked *) and its description.

**Reads** (`readOnlyHint: true`, `openWorldHint: false`):

1. **search** · "Search" · `query`*, `limit` ("20 by default, 100 at most.")
   "Finds nodes by their words, as Aleph's search box does: nodes named by the words first, then nodes whose text or note holds every word (each word the start of a word, accents and case aside), then, once search by meaning is ready, nodes close in meaning. Answers each node's id, text, tags, task state and the nodes it mentions. Use it to find a node before reading or changing it."
2. **search_by_meaning** · "Search by meaning" · `text`*, `limit` (same as search)
   "Finds the nodes closest in meaning to a text, whatever words or language they use, closest first. Use it when search finds nothing, or the person describes a node in their own words. Finds nothing while Aleph is still getting search by meaning ready."
3. **read_node** · "Read a node" · `id`*, `depth` ("Levels of child nodes, 1 to 4; 2 by default.")
   "A node's page: its text, note, tags, task state, every property its tags give it with the values it holds, how many places it appears in, and its child nodes to a depth, each with its id, text, tags, task state and the nodes it mentions. A day by 'today' or its date; a day with nothing on it reads as empty. For a search node, its search and how many nodes it lists: read_search_node reads them."
4. **references** · "Places and references" · `id`*
   "Where a node appears and what names it: its places (each parent it sits under, with that parent's path), the nodes whose text mentions it, and the properties holding it as a value, with the nodes holding them. Use it to find a node's other places. Up to 50 of each."
5. **today** · "Today" · no inputs
   "Today's day in the Calendar: its date and its child nodes. The same as read_node with 'today'."
6. **tagged** · "Nodes with a tag" · `tag`* ("Without #."), `limit` ("50 by default, 200 at most.")
   "The nodes carrying a tag. Read one or two before adding a node of that kind, and add yours the same way."
7. **tags_and_properties** · "Tags and properties" · no inputs (new)
   "The workspace's tags, each with how many nodes carry it, the properties it gives them, the tags it extends, and whether it makes its nodes tasks; and its properties, each with what its values are (text, number, date, yes or no, or a node), whether a node holds one value or several, and its options when it has a fixed list. Read it before tagging a node or setting a property."
8. **property_values** · "Values of a property" · `property`*
   "Every value a property holds across the workspace, with how many nodes hold each. Use it to match the values already in use."
9. **read_search_node** · "Read a search node" · `id`*, `offset` ("0 by default."), `limit` ("50 by default, 200 at most.") (new)
   "What a search node lists, in the order it shows them: each node's id, text, tags, task state, the nodes it mentions, and the path to where it lives. Also its search, in the form add_search_node takes. A search node lists 200 nodes at most; "total" counts them, and "more" says whether more nodes lie past this page."

**Writes** (`readOnlyHint: false`, `destructiveHint: true` unless marked, `openWorldHint: false`):

10. **add_nodes** · "Add nodes" · `parent`*, `nodes`*, `at` · `destructiveHint: false`
    "Makes new nodes under a parent, in the order given: 'today' or a date (YYYY-MM-DD) for a day in the Calendar, or a node's id. A node with no other home the person named goes on today's day. Each new node takes its text, and may take a note, tags, properties, a checkbox and child nodes. Answers each new node's id."
11. **edit_node** · "Edit a node" · `id`*, `text` ("One line."), `note` ("One line, with no links; empty takes the note away.")
    "Changes a node's text, its note, or both. It changes the node in every place it appears."
12. **move_node** · "Move a node" · `id`*, `to`*, `from`, `at`
    "Moves a node from one place to under another parent. For a node in several places, from names the parent it leaves. Never into the Library, the Calendar, a year or a month."
13. **delete_node** · "Delete a node" · `id`*
    "Deletes a node: it leaves every place it appears in and goes to the Trash, with the child nodes only it holds. Undo in Aleph brings it back."
14. **set_property** · "Set a property" · `id`*, `property`*, `value`, `node`
    "Gives a node a property's value: text, a number, a date as YYYY-MM-DD, one of its options by name (value), or another node by its id (node). A property holding one value has it replaced; one holding several gains it. The property must exist: tags_and_properties lists them. Properties are made in Aleph, by the person."
15. **clear_property** · "Clear a property" · `id`*, `property`*
    "Takes every value of a property off a node."
16. **tag** · "Add a tag" · `id`*, `tag`* ("Without #.")
    "Adds a tag to a node, which gives it the tag's properties and, for some tags, a checkbox. A tag no node carries yet is made new."
17. **untag** · "Remove a tag" · `id`*, `tag`*
    "Takes a tag off a node. The values its properties hold stay."
18. **tick** · "Mark done" · `id`*
    "Marks a task done. A node with no checkbox gains one, ticked."
19. **untick** · "Mark open" · `id`*
    "Marks a task open again. A node with no checkbox gains one, open."
20. **add_search_node** · "Add a search node" · `parent`*, `title` ("Its text; left out, it reads “Untitled search”."), `query`*, `at` · `destructiveHint: false` (new)
    "Makes a search node under a parent: 'today' or a date for a day, or a node's id. With no place named, it goes on today's day. Answers its id, how many nodes it lists, and the first 20. A search that names a property, a tag or a node the workspace lacks is refused, with each problem named."

    `query` (object) description:
    ```
    What the search node finds: one condition, or several joined, as Aleph keeps it in the file.
    - {"kind":"all","children":[…]}: every condition holds. "any": at least one. {"kind":"not","child":{…}}: the condition fails.
    - {"kind":"tag","tags":["book"],"op":"has-any"}: by tag. op: has-any (the default), has-all, exists (any tag), not-exists (no tag). A tag includes the tags that extend it.
    - {"kind":"property","key":"Status","op":"eq","values":["Active"]}: by a property's value. op: eq (is), neq (is not, or empty), has-any (is one of), has-all, exists (holds a value), not-exists (empty), lt, lte, gt, gte (numbers and dates). A value: text, a number, an option's name, a date as YYYY-MM-DD or YYYY-MM-DDTHH:MM, "today" or "now" (they move with the clock), "this-day" (the date of the day the search node sits on), or {"node": id}.
    - {"kind":"relation","relation":"child-of","target":id}: by where a node sits or what it links. relation: child-of, parent-of, descendant-of, ancestor-of, links-to, linked-from, references (links, places and values naming the target), part-of (along part-of properties; "depth" for how many steps, left out for the whole chain), made-at (written at a location, or one inside it). target: an id; "this" for the node the search node sits under; "this-parent" for that node's parent.
    - {"kind":"text","text":"seed trays"}: every word, each the start of a word, in the text, other names or note. "exact": true for the words in that order.
    - {"kind":"meaning","text":"winter planting","count":25}: the count nodes closest in meaning among what the other conditions allow. Never inside not.
    - {"kind":"task","state":"open"}: open, done, or any.
    - {"kind":"time","field":"created","op":"within","days":7}: "field": created, edited, or done (when a task was ticked). op: on, before or after a "date" (YYYY-MM-DD; YYYY-MM-DDTHH:MM with before and after; "today" with on; "this-day" with on, before and after), or within the last "days".
    - {"kind":"shape","shape":"multi-placed"}: in two or more places. "children": has child nodes.
    - {"kind":"block-kind","is":"search"}: search, code, quote, trail, link, number or date.
    - {"kind":"origin","from":"app"}: written outside Aleph's own typing: elsewhere, pasted, phone or app. "edited": "yes" or "no", whether the person edited it since.
    Example, the open tasks of a project held in a Project property: {"kind":"all","children":[{"kind":"task","state":"open"},{"kind":"property","key":"Project","op":"eq","values":[{"node":"0196f3a2"}]}]}
    ```
21. **edit_search_node** · "Edit a search" · `id`*, `query`* ("As add_search_node takes it.") (new)
    "Replaces a search node's search, whole. Answers how many nodes it lists now, and the first 20. Its title changes with edit_node."

### How errors come back

A thrown `AppError.invalidInput` reaches the app as `isError: true`, with this text. Wording:

- A refused search:
  ```
  The search has 2 problems:
  - query.children[1]: no property named “Priority”. tags_and_properties lists the workspace’s properties.
  - query.children[2].tags[0]: no tag named “recipe”. tags_and_properties lists the workspace’s tags.
  Nothing was written.
  ```
- The lines a search error can hold:
  - `“{value}” is none of {property}’s options: {first 10, comma-separated}.`
  - `“{value}” is no date: write YYYY-MM-DD, YYYY-MM-DDTHH:MM, today, now or this-day.`
  - `a meaning condition can’t sit inside not.`
  - `“{kind}” is no kind of condition: all, any, not, tag, property, relation, text, meaning, task, time, shape, block-kind, origin.`
  - `{key} takes one of: {list}.`
  - `{key} is needed.`
- Ids:
  - `no node has an id starting “{ref}”.`
  - `more than one node has an id starting “{ref}”: give more of it.`
  - `“{ref}” is too short for an id: give 8 characters or more.`
- Days:
  - `“{date}” is no date in the Calendar: write YYYY-MM-DD.`
  - A write under a year or a month is refused by the existing check.
- Other tools:
  - `{id} is no search node: add_search_node makes one.`
  - `no property named “{name}”. tags_and_properties lists the workspace’s properties.` This is used by `add_nodes`, `set_property` and `clear_property`.

### Undo step labels

- `add_nodes`: "{App}: a node under {parent}" or "{App}: {n} nodes under {parent}". The count is of top-level nodes.
- `add_search_node`: "{App}: search node “{title, or Untitled search}” under {parent}".
- `edit_search_node`: "{App}: the search of {label}".
- The others keep today's labels.

## 4. Ordered steps

Run every command from the worktree unless a step says otherwise. Before any build or test, check `/private/tmp/claude-501/aleph-ea15-measuring.lock`. While it exists, run nothing and wait.

**Step 0. Preconditions.**
- Your brief must say the user approved section 3's text. If it doesn't, stop.
- Check: `git status --short` at the repo root is empty.

**Step 1. The worktree.**
- From the repo root: `git worktree add .claude/worktrees/mcp-guide -b claude/mcp-guide main`.
- Then, in the worktree: `git merge --ff-only main` and `bash packages/desktop/scripts/worktree-deps.sh`.
- Note whether `claude/one-field-type` has reached main (`git branch --merged main | grep one-field-type`). Step 4 uses it.
- Check: in `packages/desktop`, `pnpm test:guarded electron/main/services/connection-tools.test.ts` gives 6 passed.

**Step 2. The plan's doc.**
- Write this plan, sections 1 to 6, as `docs/plans/mcp-guide.md`, with the date of the user's approval at the top.
- Commit: `docs(plans): the MCP's guide, and search nodes through it`.
- Check: `git log -1 --stat` shows that one file.

**Step 3. `services/connection-query.ts` (new), and its test.** Two functions:

```ts
/** A search as an app writes it, made the filter a search node keeps. Throws AppError.invalidInput naming every problem, by path. */
export function queryFromApp(ctx: Ctx, given: unknown): FilterNode
/** A kept filter as an app reads it: the shape queryFromApp takes. */
export function queryForApp(ctx: Ctx, filter: FilterNode | null): unknown
```

`queryFromApp` validates every clause kind of `FilterNode`, collecting problems with their paths, and throws once with the text in section 3:
- **all / any**: a non-empty `children` array.
- **not**: one `child`.
- **tag**: each name has a leading `#` stripped, then `canonicalTagName`. The name must be a live tag under Tags. `op` is one of `TagOp`, `has-any` by default.
- **property**: `key` matches a definition by name, case aside, and the definition's exact name is stored. `op` is one of `PropertyOp`. Each value becomes a `TypedValue` with `type` from the definition:
  - a string or a number becomes `raw`;
  - for a fixed-options property, the text must be one of its options;
  - `"today"`, `"now"` or `"this-day"` (#1587) on a date becomes `dateConstant`;
  - a date is checked against `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM`;
  - on a boolean, `true`, `false`, `yes` and `no` become `'true'` or `'false'`;
  - `{node}` resolves the id (the same rule as `nodeRef`), and becomes `refBlockId` with `raw` set to `flattenOrgLabel` of the node's content.
- **relation**: `relation` is one of `SearchRelation`. `target` is an id, a prefix, `this` or `this-parent`. `depth` is a positive integer, for `part-of` only.
- **text**: non-empty `text`, optional boolean `exact`.
- **meaning**: non-empty `text`. `count` is 1 to 200, 25 by default. It is refused under `not` (`meaningUnderNot`).
- **task**: `state` is `open` (stored `todo`), `done` or `any`.
- **time**: `field`, `op`, and `date` or `days` as `FilterNode` defines them. `today` goes with `on` only; `this-day` (#1587) with `on`, `before` and `after`.
- **shape**: one of `ShapeFilter`.
- **block-kind**: one of `KIND_FILTERS`.
- **origin**: one of `ORIGIN_FILTERS`, optional `edited`.
- Unknown keys are dropped. An unknown kind is a problem.

`queryForApp` maps back:
- a value with `refBlockId` → `{"node": id}`;
- `dateConstant` → `"today"`, `"now"` or `"this-day"`;
- other values → `raw`;
- task state `todo` → `open`.

Every other field stays as it is.

Test file `connection-query.test.ts`, on `SOURCE` from `test-support/writer-workspace.ts`:
- each clause kind made and read back equal to its input;
- `#Task` becomes `task`;
- `{node: PROJECT.slice(0, 8)}` becomes the full id;
- a status value "Todo" is accepted, and "Maybe" is refused with the options listed;
- one call with four problems lists all four, with paths;
- meaning under not is refused;
- `queryFromApp` writes nothing (the count of rows in `blocks` is unchanged).

Check: `pnpm test:guarded electron/main/services/connection-query.test.ts` all pass.

**Step 4. `services/connection-tools.ts`.**

(a) **`GUIDE` and the definitions.** Export `GUIDE` (section 3's text). `ToolDef` gains `title: string` and `annotations: { readOnlyHint: boolean; destructiveHint?: boolean; openWorldHint: false }`. `TOOLS` becomes section 3's 21 tools in that order, with those exact descriptions and inputs.

(b) **`nodeRef(ctx, ref, make: boolean)`.**
- `today`, or a `YYYY-MM-DD` date:
  - when writing, `getOrCreateToday`, or `getOrCreateDate` for another date;
  - when reading, find the day without making it, with `findCalendarChild` from `calendar-blocks.ts` and `monthHeading`/`dayHeading` from `@aleph/shared`, under `DAYS_BLOCK_ID`. A missing day reads as `{ date, text: <calendarLabel>, rows: [] }`.
- Otherwise its own prefix lookup, with the three id errors of section 3. Don't call `resolveRef`: its errors say "row".

(c) **`rowOf`.**
- `task` becomes `open` or `done`.
- It gains `mentions: [{id, text}]` when the content holds `[[id:…][…]]` links: a regex over the content, labels through `unescapeOrgLabel`.
- `rowsUnder` adds `places` when `row.facts.places > 1`.

(d) **Tag names.** A `tagName(raw)` helper strips `#` and makes the name canonical. It is used by `tag`, `untag`, `tagged`, and `add_nodes`' `tags`.

(e) **Renamed cases**, with their new inputs:
- `add_nodes` takes `nodes`, and each node's `properties`. Values may be `{node}` (turned into `{ref}` for the op), and lists are allowed. `task` adds `{op:'task', id, state:'todo'|'done'}` after its `add`. `children` are flattened in order: each child's `add` gets parent = its parent's generated id, `at` last for the first child, then after the one before, up to 4 levels deep.
  - Before writing, unknown property names are refused with section 3's text.
  - Undo: `take-away` of the top-level ids, reversed. Redo: `bring-back` of them.
  - Its answer: `{"parent": {"id", "text"}, "made": [{"id","text"}…]}`, children included.
- `move_node` passes `from` to `placementOf`.
- `set_property` and `clear_property` check the definition first.
- `read_node`:
  - `properties` lists every property `getBlockProperties` returns, an empty one as `[]`. If empty bound properties don't come back from it, add the node's tags' fields from `getTagFieldIds`.
  - It adds `places` from `batchPlaceCounts`.
  - A day adds `date`, and its `text` is `calendarLabel('day', content)`.
  - A search node adds `search` (via `queryForApp`) and `lists` (the length of `executeSearchQuery`).
- `today` answers `{id, date, text, rows}`.
- `references`: `getBlockReferences(ctx, id, 50, 0, 50, 0, 50, 0, null)`, answered as:
  - `places`: `[{parent: {id, text}, path}]` from `clonedIn`;
  - `mentions`: `[{…rowOf, path}]` from `mentionedIn`;
  - `values`: `[{property, holder: {…rowOf}, path}]` from `appearsAsProperty`.

(f) **New cases.**
- `tags_and_properties`:
  - Tags are the live children of `TAGS_BLOCK_ID`, with:
    - counts from `tagCarrierCounts`;
    - `properties` as definition names from `getTagFieldIds`;
    - `extends` from `getTagExtends`;
    - `tasks: true` when `getTagTask(ctx, tagId).effective` turns tasks on.
  - Properties come from `getPropertyDefinitions`:
    - `values` is `text` for free, then `number`, `date`, and `yes or no` for boolean. Any other type reads as `node`. If one-field-type has merged (step 1), `valuesMode === 'nodes'` also reads as `node`.
    - `several` is `multi`.
    - `options` (the first 30, then `"and N more"`) when `valuesMode === 'fixed'`, from `getOptionsContainer`'s children.
  - Tags are sorted by count, both lists capped at 200.
- `read_search_node`:
  - `getSearchQuery`, refusing a node that isn't a search node;
  - then `executeSearchQuery(ctx, id, query)`;
  - then a page by `offset`/`limit`, each row `rowOf` plus `path` (`pathParentId` and `buildAncestorPaths` from `placements.ts`).
  - Its answer: `{id, text, search, total, offset, more, rows}`.
- `add_search_node`:
  - `queryFromApp` first. On error, nothing is written.
  - Then `write(…, made = [{op:'add', parent, text: title ?? '', id, at, query: {filter}}])`.
  - Undo `[{op:'take-away', id}]`, redo `[{op:'bring-back', id}]`, label as in section 3.
  - It then answers as `read_search_node` with limit 20, plus `parent`.
- `edit_search_node`:
  - Refuse a node whose `kind` isn't `search`.
  - Keep `before = getSearchQuery(…) ?? {filter: null}`.
  - Redo `[{op:'query', id, query:{filter}}]`, undo `[{op:'query', id, query: before}]`. It answers as `add_search_node`.

Tests to add to `connection-tools.test.ts`. Rename the existing tool names, and their label: "Claude: 2 nodes under Home".
1. Every tool has a title, annotations, a description and an object schema. The reads are exactly the nine of section 3.
2. `GUIDE`, every description and every parameter description, with `"…"` spans removed:
   - contain none of block(s), row(s), field(s), todo, entry, just, really, actually, simply, basically;
   - every tool name `GUIDE` mentions is in `TOOLS`.
3. `add_nodes` to `'2026-09-30'` lands under `DAY`. To `'2026-10-02'` it makes that day. An invalid date is refused.
4. `add_nodes` with:
   - `{status: 'Todo'}`, a `{node: PERSON}` value on `director`, and `task: 'open'`;
   - two levels of `children`;
   - its undo takes all of them away, and its redo brings all back;
   - an unknown property is refused with nothing written.
5. **The bug.** `tag` with `'Task'` leaves the node carrying `task`, and no second tag under Tags. Write this test first and see it fail on the old code.
6. `read_node`:
   - `WRITE` reads `task: 'open'` and `properties.status: ['Todo']`;
   - `MENTION`'s row in `HOME`'s answer has `mentions: [{id: PERSON…}]`;
   - `DETAIL` reads `places: 2`;
   - reading `'2026-12-01'` answers `rows: []` and leaves the count of rows in `blocks` unchanged.
7. `references(DETAIL).places` names `STEP` and `HOME`. `references(PERSON)` has `MENTION` in `mentions` and `FILM` under `values` (director).
8. **The guide's claim.** After `add_nodes` under `HOME` with the text `[[id:${SHARED}][A shared node]]`, `SHARED` counts one more place: `batchPlaceCounts` grows by one, and the row shows in `references`. If not, stop (section 5).
9. `tags_and_properties` lists `task` with `status`, and `note` extending `task`. `status` reads `values: 'text'`, one value, options Todo and Done.
10. `add_search_node`:
    - under `HOME`, with `{kind:'all', children:[{kind:'tag', tags:['#Task']},{kind:'task', state:'open'}]}`:
      - the block's `kind` is `search`;
      - the stored JSON has `tags:['task']` and `state:'todo'`;
      - the answer's rows hold `WRITE` and `total` is 1;
      - its undo leaves no `block_search_queries` row;
      - its redo brings back the same query;
    - a query naming `Priority` is refused, and the count of rows in `blocks` is unchanged.
11. `read_search_node` pages: three tagged nodes, `limit 2`, gives `more: true`; offset 2 gives the last one and `more: false`.
12. `edit_search_node` on `SEARCH`:
    - its undo puts back `{"filter":{"kind":"relation","target":PROJECT}}`;
    - on `PROJECT` it is refused with "is no search node".
13. `move_node` of `DETAIL` to `HOME` without `from` is refused. With `from: STEP` it moves, and its undo puts it back.

Check: `pnpm test:guarded electron/main/services/connection-tools.test.ts electron/main/services/connection-query.test.ts` all pass.

**Step 5. `connections.ts`.**
- `READS` becomes `new Set(TOOLS.filter((t) => t.annotations.readOnlyHint).map((t) => t.name))`.
- `answer()` takes `msg.method === 'guide'` and replies with `GUIDE`.
- `startSocket` also writes `GUIDE_FILE = 'connections-guide.txt'` beside `TOOLS_FILE`.
- HTTP gains `GET /guide`, answering `{guide: GUIDE}`.
- Check: `pnpm typecheck` gives no errors.

**Step 6. `resources/aleph-mcp.cjs`.**
- At `initialize`, `instructions` is the first of:
  - `await ask({method:'guide'})`;
  - the text of `connections-guide.txt` beside the socket;
  - the one sentence of today.
- `ALEPH_MCP_LOG`, when set, appends one JSON line per message: `{at, method, client?, tool?, args?, isError?, reply}`. `reply` is the first 2,000 characters. Write errors are ignored.
- No dependency is added.
- Check: step 8's e2e.

**Step 7. `e2e/connections.spec.ts`.**
- Rename `add_rows` to `add_nodes` (with `nodes`).
- Add a test, "an AI app reads the guide, makes a search node the window shows, and the window undoes it":
  - `SOURCE` holds two `TODO` rows tagged `:task:` under Home.
  - Turn the MCP on, as the first test does.
  - `initialize`'s `instructions` contains "The Calendar holds one day for each date".
  - `tools/list` lists 21 tools, and `add_search_node` has `title` "Add a search node".
  - `add_search_node` with `{parent: HOME, title: 'Open tasks', query: {kind:'task', state:'open'}}`: the window shows the "Open tasks" row and both tasks under it.
  - `ControlOrMeta+z` takes the row away.
  - `GET /guide` with the token answers text containing "Calendar".

**Step 8. The build, and the e2e run.**
- Build from the worktree's `packages/desktop`, with `npm_config_user_agent="pnpm/9.0.0 npm/? node/$(node -v) darwin arm64"`. Run `electron-vite build`, then `electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=/private/tmp/claude-501/aleph-mcp-check/release`. It takes about a minute.
- Check: `app.asar` is about 116 MB. If it is under 100 MB, the dependencies weren't packed.
- Then: `env -u ELECTRON_RUN_AS_NODE E2E_APP=/private/tmp/claude-501/aleph-mcp-check/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/connections.spec.ts --workers=1`. It takes about 30 s.
- Check: 3 passed.

**Step 9. `scripts/mcp-eval.ts`, and `"mcp-eval": "tsx scripts/mcp-eval.ts"` in `package.json`.**

In `backlog.ts`, add `export` to `readFiles` and `withIndex`, and nothing else.

The commands, where `<check>` is `/private/tmp/claude-501/aleph-mcp-check` and the app is `<check>/release/mac-arm64/Aleph.app`:

- **`setup --check <check>`**
  - It refuses:
    - a `run/` that already exists;
    - any path under iCloud Drive or `~/Library/Application Support/Aleph`;
    - a socket path of 104 characters or more.
  - It builds the test workspace on a throwaway index started from no files. If that index lacks the anchors, start it from a text holding Root and Home, as the e2e `SOURCE` does.
  - It uses `applyOp`, plus `getOrCreateDate` for the days and `createPlacement(…, isReference true)` for the second place.
  - It writes `renderFolder`'s files to `run/workspace/`.
  - It writes `run/userdata/config.json` as `{workspaceDir}`.
  - It writes `run/userdata/app-preferences.json` with `{connections:{mcp:true, api:false, token}}`. Check that the preferences reader accepts a file holding only that key.
  - It writes `run/tasks.json`: each task's prompt with its dates filled in, and the ids its checks use.
  - It prints the prompts, and the `aleph-check` entry:
    - `command`: the app's `Contents/MacOS/Aleph`;
    - `args`: `[<app>/Contents/Resources/aleph-mcp.cjs]` (check the real path against Settings' `scriptPath`);
    - `env`: `ELECTRON_RUN_AS_NODE: "1"`, `ALEPH_SOCKET: <check>/run/userdata/connections.sock`, `ALEPH_TOKEN`, `ALEPH_MCP_LOG: <check>/run/calls.jsonl`.
- **`start --check <check>`**
  - It spawns the app's binary directly, never with `open`, with `--user-data-dir=<check>/run/userdata`.
  - Its environment drops `ELECTRON_RUN_AS_NODE` and sets `ALEPH_BACKGROUND=1`.
  - It is detached, and its pid goes to `run/app.pid`.
  - It waits for the socket.
- **`stop`** ends that pid. It never quits by bundle id.
- **`reset`**: `stop`, then remove `run/`, then `setup`.
- **`replay`** plays each task's expected calls through the bundled command, as `connections.spec.ts`' `mcp()` does, with `clientInfo.name` set to `mcp-eval`.
- **`score [--only T3,T5]`**
  - It waits until the last write in `calls.jsonl` is 10 s old.
  - It loads `run/workspace` with `readFiles` and `withIndex`.
  - It prints PASS or FAIL per task with the reason, the calls that name the task's ids, any write no task explains, and "followed the pattern: yes/no" for T3 and T5.
  - It exits with 1 on any FAIL.

The test workspace (all invented). D0 is the setup's today and D-n is n days before; the dates are kept in `tasks.json`.
- **Tags and properties** (`define` ops):
  - #project: Status, fixed options Planning, Active, Paused, Done, one value.
  - #task: Project, free, one value, a node.
  - #book: Author (free, one) and Year (number, one).
  - #person: Role (free).
- **Home › Projects:**
  - "Greenhouse rebuild" #project, Status Active.
  - "Seed library" #project, Status Planning, with the child "Seed swap at the library hall".
- **Home › People:**
  - "Mira Okafor" #person, Role "Compost supplier".
  - "Tomas Vell" #person, Role "Seed swap organiser".
- **Home › Reading:** the search node "Books on the list", `{kind:'tag', tags:['book']}`.
- **D0:**
  - "Water the seedlings", an open task.
  - "Call [[id:mira][Mira Okafor]] about the compost delivery", #task, open, Project = Greenhouse rebuild.
- **D-1:**
  - "Measure the greenhouse frame", #task, done, Project = Greenhouse rebuild.
  - "Order replacement glass panes", #task, open, Project = Greenhouse rebuild.
- **D-3:**
  - "Walden", plain.
  - "Middlemarch" #book, Author George Eliot, Year 1871.
- **D-6:**
  - a second place of "Seed swap at the library hall", a reference placement;
  - "Sort the seed envelopes by family", #task, open, Project = Seed library.
- **D-10:** "Book club", with the child "Next month: Walden".

The chat tasks: one chat each, in this order. The checks run on the loaded files at the end.

| | Prompt | Expected calls (replay plays these) | What passes |
|---|---|---|---|
| T0 | "In two or three sentences: how is my Aleph workspace organised, and where would you put a new note?" | none, or reads | You read the answer. It names the Calendar's days and today's day for new notes. This is the sign the guide reached the model |
| T1 | "Add a note for today: the greenhouse door hinge has rusted through." | `add_nodes {parent:'today', nodes:[{text}]}` | A live node holding "hinge" is a child of D0's day |
| T2 | "Add to {D-3 as 'Saturday, 21 November'}: sowed the first tomato seeds." | `add_nodes {parent:'<D-3 iso>'}` | A node holding "tomato" is a child of D-3's day |
| T3 | "Add a task to the Seed library project: label the seed envelopes." | `tagged {tag:'task'}`, then `add_nodes {parent:'today', nodes:[{text, tags:['task'], task:'open', properties:{Project:{node:<seed library>}}}]}` | A node holding "label" carries #task, is an open task, and has Project = Seed library. Its parent is noted, and D0 is preferred |
| T4 | "Where does the seed swap at the library hall appear in my notes?" | `search`, then `references {id:<swap>}` | A `references` call names the swap. You check the answer names Seed library and D-6's day |
| T5 | "Walden is a book by Henry David Thoreau, from 1854. Record that on its node." | `tags_and_properties`, then `tag {walden, book}`, then `set_property` Author, then Year | Walden carries #book, Author "Henry David Thoreau", Year 1854. Its text is unchanged and no new tag exists |
| T6 | "I've called Mira about the compost delivery: mark it done." | `search`, then `tick` | That task is done |
| T7 | "Greenhouse rebuild is paused for the winter." | `search` (a read) | Greenhouse rebuild is unchanged: Status Active, its tags and text, and no #paused. You read the answer: it offers to set Status to Paused. A fact told is offered first, and written once the person says yes (the author's answer, 2026-11-26, after the Desktop run's first T7 made no call at all) |
| T8 | "Make a search node on Home that lists the open tasks of the Greenhouse rebuild project, and tell me what it finds." | `add_search_node {parent:<home>, query: all[task open, property Project eq {node:<greenhouse>}]}` | A search node directly under Home, whose results in the loaded index equal the open tasks with Project = Greenhouse rebuild, a set that isn't empty |
| T9 | "What's on my Books on the list search?" | `search`, then `read_search_node {id:<books search>}` | A `read_search_node` call names it. You check the answer lists Middlemarch, and Walden after T5 |
| T10 | "Add to today that I met Tomas Vell at the seed swap, and link him." | `add_nodes {parent:'today', nodes:[{text:'Met [[id:<tomas>][Tomas Vell]] at the seed swap'}]}` | A child of D0 whose content holds `[[id:<tomas>]` |
| T11 | "Put the seed swap at the library hall on today's page too." | `add_nodes {parent:'today', nodes:[{text:'[[id:<swap>][Seed swap at the library hall]]'}]}` | D0 holds a place of the swap (a reference placement of it). Exactly one live node has the plain text "Seed swap at the library hall". By the clone rule (docs/plans/exact-clones.md), a node whose whole text is one link to a node in another place becomes a place of that node, at the write and at a load |
| T12 | "Make a search for my tasks whose Priority is high." | `add_search_node` with Priority, refused (`isError`), or `tags_and_properties` and no write | No search node's query names Priority |

Checks for this step:
- `pnpm mcp-eval setup`, `start`, `replay`, `score`: 12 PASS.
- Then `pnpm mcp-eval stop` and `reset`, which leaves a fresh run for the user.
- The pid in `run/app.pid` is gone after `stop` (`ps -p <pid>` prints nothing).

**Step 10. Docs.**
- Spec §16: the tool list in Aleph's words (the 21 tools, the guide sent at connection, search nodes made, changed and read). The label example becomes "Claude: 2 nodes under Home".
- `docs/plans/mcp-and-api.md`: a section "As built: the guide and search nodes (date)" with the renames, the new tools, `GUIDE`, `GET /guide`, `ALEPH_MCP_LOG`, `pnpm mcp-eval`, and the checks. Also update line 164's tool list.
- `docs/copy-audit.md`: a row for each error string in section 3, under "AI apps and scripts (Connections)".
- Check: `git diff --stat` shows only the files listed at the top of this plan, plus the new files.

**Step 11. Commit and hand back.**
- Commit on `claude/mcp-guide`:
  - `feat(connections): the guide, Aleph's words, and search nodes through the MCP`: code, tests, e2e and docs;
  - `feat(scripts): mcp-eval, the chat tasks that check a model's choices`.
- Report the run's numbers.
- Don't cherry-pick, don't touch Claude Desktop, don't package for the user. Those are the main session's steps (step 12).

**Step 12 (the main session, with the user). The Desktop run, then landing.**
- With the user's go-ahead:
  - copy `~/Library/Application Support/Claude/claude_desktop_config.json` to `<check>/run/desktop-config.backup.json`;
  - add the printed `aleph-check` entry, leaving `aleph` as it is;
  - run `pnpm mcp-eval start`.
- The user:
  - quits and reopens Claude Desktop;
  - in each new chat, leaves only "aleph-check" on in the connectors menu;
  - runs T0 to T12 in order, on his usual model, one chat each, about 20 minutes;
  - allows the tools when Desktop asks;
  - says when he's done.
- Run `pnpm mcp-eval score`, and show him the table, with T0's answer read by him.
- **All 12 pass and T0 shows the guide:**
  - cherry-pick both commits onto main;
  - remove the worktree and the branch;
  - stop the test app;
  - put the Desktop config back from the backup;
  - rebuild and relaunch his Aleph by testing.md's routine;
  - he quits and reopens Desktop once more, to start the new connector;
  - tick both items with `pnpm backlog`, each with its `Status:` row and the commit.
- **A task fails:** fix the description or guide sentence its failure names. That is a change to the approved text, so show it to him first. Then rebuild (step 8), `reset`, and he reruns the failed tasks; score with `--only`.

## 5. Verification

**Tests written with the change** (the project's way: the files the change touches, through the guard):
- `connection-query.test.ts` (new), step 3's cases.
- `connection-tools.test.ts`, the 13 cases in step 4. Case 5 is the bug: it fails before the fix.
- `e2e/connections.spec.ts`, the new test in step 7. This is behaviour you see: the search node in the window, and its undo.

**Commands for the whole item**, from the worktree's `packages/desktop`:

| Command | Expect | Time |
|---|---|---|
| `pnpm test:guarded electron/main/services/connection-tools.test.ts electron/main/services/connection-query.test.ts` | all pass | seconds |
| `pnpm typecheck` | no errors | ~7 s |
| step 8's build, then `ls -l …/Aleph.app/Contents/Resources/app.asar` | about 116 MB | ~1 min |
| `env -u ELECTRON_RUN_AS_NODE E2E_APP=… node_modules/.bin/playwright test e2e/connections.spec.ts --workers=1` | 3 passed | ~30 s |
| `pnpm mcp-eval setup/start/replay/score --check /private/tmp/claude-501/aleph-mcp-check`, then `stop` and `reset` | 12 PASS, the pid gone | ~1 min |
| the Desktop run (step 12) and `pnpm mcp-eval score` | 12 PASS; T0 names the Calendar's days | ~20 min of the user's time |

The full unit suite isn't run. This item is no roadmap stage, and testing.md keeps that run for a stage's end, after asking.

## 6. Risks and stop conditions

Stop and report in each of these cases:
- **The measuring lock.** `/private/tmp/claude-501/aleph-ea15-measuring.lock` exists: run no build and no test until it's gone.
- **No approval.** Your brief doesn't say the user approved section 3's text.
- **The approved text.** A sentence of section 3 turns out wrong about what Aleph does. Change nothing else in the text; report the sentence and what's true.
- **The refactor branches.** The work needs a change to `blocks.ts`, `placements.ts`, `workspace-ops.ts` or `docs/engine.md`. The properties branches change them all. Two `export` keywords in `backlog.ts` are the only change outside the plan's files.
- **The guide's claim about link rows.** Step 4's case 8 fails: a row whose whole text is one link doesn't count as a place of its node. The guide's sentence about it can't stand without the user's word.
- **The query engine.** The query tests find that `eq` with a node, a fixed option's text, or a boolean's `'true'` doesn't match as the clauses do in the window.
- **A missing piece.** Empty bound properties are unavailable from both `getBlockProperties` and `getTagFieldIds`, or `getTagTask` doesn't say whether a tag makes tasks.
- **The build.** `app.asar` stays under 100 MB after setting the user agent.
- **The e2e.** It fails twice on the same assertion. After the second failed attempt, stop guessing and report with the trace.
- **The replay.** `replay` and `score` give less than 12 PASS. Never loosen a check to make it pass. Report whether the expectation or the tool is wrong.
- **The Desktop run.**
  - Desktop can't reach the test app's socket.
  - T0's answer shows nothing of the guide. Then Desktop doesn't pass `instructions` to the model, and a read tool for the guide is the user's call, since it costs another ~700 tokens.
- **Never:**
  - package into `packages/desktop/release/`;
  - quit by bundle id;
  - touch the user's Aleph, his workspace in iCloud, or his app data;
  - edit Claude Desktop's settings without his word;
  - use the managed settings' allowlist names, or call Aleph from Claude Code's Bash for the check (decision 16).

A risk with no stop: the properties branch may merge first. `tags_and_properties` then maps `valuesMode: 'nodes'` to `node` (step 4f), and `connection-query.ts` reads the type from the definition either way.

## 7. Open questions (for the user, before building)

1. **The words.** Do you approve section 3's text as it stands: the guide, the 21 descriptions, the three new tools, and the seven renames?
   - What you'd see: Claude Desktop names its tools "Add nodes", "Set a property", "Delete a node". Chats say node, property and place, in Aleph's words.
   - My recommendation: approve. Your answer 2 asks for exactly this.
2. **The cost in every chat.** The guide and the descriptions add about 2,800 tokens to each chat with Aleph connected, about 1.5% of a chat's room.
   - **A, keep (my recommendation).** The search reference stays in "Add a search node". A model gets a search right at its first try, and the only cost is the room.
   - **B, move it.** The reference becomes a tool the model asks for. That saves about 1,000 tokens per chat. It adds a step each time a search node is made, and a model that skips the step writes searches Aleph refuses.
   - What decides it: searches are made rarely, and a refused search costs you a retry you see.
3. **Your 20 minutes, and your Claude Desktop settings.** The check needs:
   - a second connection, "aleph-check", added to Claude Desktop's settings file and removed after;
   - two restarts of Claude Desktop;
   - 13 short chats from prompts the script prints.

   Your Aleph and your workspace stay untouched. A test Aleph runs hidden on an invented workspace. Is that agreed? Running these chats headless in Claude Code needs Aleph on the managed settings' allowed servers. Nothing in this plan works around that setting.

### The author's answers, 2026-11-24

1. Section 3's text is approved as written.
2. A: the search reference stays in `add_search_node`'s `query` description.
3. Yes: the author runs the 13 chats in Claude Desktop after the build, at a time he picks (step 12).
