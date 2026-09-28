# Tasks

The one list of bugs, ideas and what's next for Aleph. Write anything in the
**Inbox**, in any form. Claude files each entry under its area when you ask
what's next, and moves finished items to [`docs/archive/done.md`](docs/archive/done.md)
once you've read their status.

Tags: **[BUG]** broken · **[IMPROVEMENT]** works, could be better ·
**[FEATURE]** new · **[QUESTION]** needs your decision · **[CHORE]** tests,
tooling, cleanup. Add **[CRITICAL]** to jump the queue. The order behind Next
up, and each stage's design notes, live in [`docs/roadmap.md`](docs/roadmap.md).

## Inbox

## Next up

- [x] [BUG] [CRITICAL] Two clones of one node behave differently. In `showoff.org`, "clone pill inconsistency" is in Home and in 27 September; its children hold the description, in context. In Home, Enter and Tab after the pill add a child to the node; in the day, the same keys make a link-only node. Explain why before touching any code. Filed 2026-09-27.
  Status: fixed 2026-09-27 (`docs/plans/library-home-clones.md`). The two rows were two kinds of placement drawn alike: the one in Home is where the node was written, so Tab there adds to the node; the one on the day was an @-mention clone, where Tab makes a local wrapper. The look follows the kind now: a clone draws as a pill with a diamond bullet, and the node's own rows draw as the node. A filed node's full heading is written in the Library. Merging keys no longer swallow a node's own row. `library-home.test.ts` and `library-home.spec.ts`.
  Follow-up 2026-09-27, on your note: only the Library entry is special. Once a node has two or more places outside the Library, every one of them is a clone, the row where it was written included: a pill with a diamond bullet, and Tab, Shift+Enter or a multi-row indent under it makes a local wrapper. With one place outside the Library, that row is the node. A place that became a wrapper still counts, so the node's other rows stay clones. Property definitions keep the older rule: their Fields bindings are clones, their row under Properties is the definition.

Part 3's queue is complete (2026-09-26). The queue now follows Part 1's
order in [`docs/roadmap.md`](docs/roadmap.md). Each stage is one PR,
planned in `docs/plans/` first.

Nothing queued: Stage 5 was parked 2026-09-27 (see Parked).

After the queue:

- **Part 1, tag & property layer** (stages 7–9):
  - [ ] [FEATURE] A tag turns its nodes into tasks, and the checkbox maps onto one of the tag's field values, the way Tana does it (Stage 9, after O8).
- **Part 2, publishing**: not started.
- **Part 4, semantic search**: planned in [`docs/roadmap.md`](docs/roadmap.md) from a design brief; not sequenced, with five decisions to take first.
- **Part 5, interaction polish**: the plan is written ([`docs/plans/ui-polish.md`](docs/plans/ui-polish.md), 2026-09-28), with six questions before U2. Not sequenced; the plan recommends U2 now.
- **Ledgers**: open items in [`architecture-audit.md`](docs/architecture-audit.md) (R3, R4, R5, R6, R9, R12) and [`design-system.md`](docs/design-system.md).

## Open

### Outliner

- [ ] [BUG] [NOTE from Miguel: Can't reproduce anymore.] Backspace skips a mention while the row has focus. In `showoff.org`, on today's node: @-mention Rafael (#pessoa), type a space and more text, then hold Backspace. Expected: the text goes, then the mention, then the caret moves to the row above. Actual: the mention stays and the caret jumps over it to the row above. Once the row loses focus, the mention deletes normally. Same surface as the pill caret rework (plan before code there).
  Reproduced 2026-09-27 in a test workspace, typed: "@Rafa", Enter, " more", then Backspace nine times. The text goes letter by letter down to "Rafael "; the next Backspace changes nothing (the space after the pill stays); the one after it jumps to the row above, pill intact. The first of those two presses is where it goes wrong: the space should go, then the pill. Left for the planning pass the note asks for.
  Claude, 2026-09-28, on your note: still reproduces on tonight's build in a hidden test window, with the same keys (a `#pessoa` node Rafael, a new row under Today, "@Rafa", Enter, " more", Backspace). It has changed since 09-27. Backspace 4 leaves "Rafael " (pill and space). Backspace 5 selects the pill, caret hidden, with the space still there: the two-step pill delete skips the space. Backspace 6 deletes the pill, and the row, now empty, goes with it; the caret lands at the **start** of the row above, where deleting an empty row puts it at the end everywhere else. So Backspace 7 merges that row into the one before it: here "Today" joined the tagged node, which became "RafaelToday". The build from before tonight's caret fix does the same. If your repro differs (real keyboard, `showoff.org`), the difference is worth a look.
- [ ] [BUG] Cmd+Right blanks the outline below a point. In the calendar, start with 2026 collapsed and press Cmd+Right four times: everything below "Friday, 25 September" goes blank; scrolling a few pixels brings it all back. Maybe anywhere a large outline is fully expanded. Same gesture as the item above.
  Not reproduced 2026-09-27 in the hidden test window (its screenshots paint afresh, so a paint glitch may not show there). The fourth press is the one that opens the first properties tables, right below "Friday, 25 September": worth watching whether it still happens now the item above is fixed.
- [x] [BUG] Tab and Shift+Tab move the caret to the end of the row. SPEC §11.3: the caret stays where it was. Measured 2026-09-28 in a test workspace: caret after "Gam" in "Gamma three", Tab, and the caret is after "three"; Shift+Tab does the same. Cmd+Shift+↓ keeps it in place. Found while planning Part 5 ([`docs/plans/ui-polish.md`](docs/plans/ui-polish.md)).
  Status: fixed 2026-09-28. The row remounts under its new parent, and the focus request that brings the caret back now carries its column (`forcePendingFocus(id, col)`), read before the move. `e2e/caret-continuity.spec.ts`.
- [x] [BUG] Enter in the middle of a row puts the caret at the end of the new row. SPEC §11.3 and §11.5: at its start. Measured 2026-09-28: "Delta four" split after "Del" makes a row "ta four" with the caret after "four", so what you type next lands after the moved text. Found with the item above.
  Status: fixed 2026-09-28. The new row takes the caret at column 0, so typing goes before the moved text. Same spec.
- [ ] [QUESTION] Should calendar year, month and day titles get the row's right-click menu? O4 left them out: they use the main sections' title style, and Calendar opens on Today.
- [ ] [QUESTION] Unintentional duplicates: auto-merge a duplicate that has no children? A cleanup routine you run?
- [ ] [FEATURE] Random node.
- [ ] [FEATURE] Stacking headings while scrolling a long outline, the way VS Code does for Markdown: as you scroll down, headings stick to the top under their parents and are replaced by their siblings. Design it together with the sticky breadcrumbs below; both claim the top of the view.
- [ ] [FEATURE] Sticky horizontal breadcrumbs at the top of every outline view, as in Tana. On load the trail runs up to the title's parent; once the title scrolls out of view, it joins the trail as the last level.
- [ ] [QUESTION] What starts the breadcrumb trail: a root label, an icon, an image? Raised with the sticky breadcrumbs above.
- [ ] [FEATURE] Honour the OS text expansion shortcuts and the spellchecking that work out of the box in other Electron apps. Four editors set `spellcheck=false` today, with no recorded reason.
- [ ] [FEATURE] Pills and links inside a note, counted as references like a row's. Left out of O6 by decision.
- [x] [IMPROVEMENT] Leave a node's Library placement out of its reference count and out of its References lists. It is an automatic consequence of cloning, not a user action; the Library should become a mostly out-of-sight, functional part of Aleph. Filed 2026-09-27. Two things built so far count it, and would follow: the Shape criterion's "is in more than one place" (2026-09-27, chosen to match the clone bullet), and the clone bullet itself, which a tagged node in Home shows only because of its Library entry.
  Status: done 2026-09-27, with the clone item in Next up. The Library entry leaves the reference badge, "Cloned in", "Mentioned in" and Shape's "in more than one place". A tagged node with one place outside the Library shows a round bullet there.
- [x] [BUG] Creating a node by @-mention places plain text: the popover offers to create it, but Enter or a click leaves only the typed name. Reported 2026-09-27.
  Status: fixed 2026-09-27. The node was made, and leaving the row turned the lone mention into its only place; O7's filing then let its Library entry go, so the row became the node, a plain row that looked like typed text. A build from before today did the same. Now a node made or mentioned by @ keeps its Library entry while a mention's clone is one of its places, and that clone is a pill with a diamond, even as the only place (`docs/plans/library-home-clones.md`, D5). The rows you tried ("bruno", "novo node") were real nodes, and you have deleted them.
  Your second note, the same day: Enter right after the pill made it a regular node, and text before or after the mention avoided it. Same cause: Enter leaves the row, and only a lone mention is turned into a placement. Checked on a copy of `showoff.org`: the pill stays.
- [x] [BUG] Right after creating a node by @-mention, `#` doesn't tag it: the tag works only after leaving the row and coming back. Reported 2026-09-27.
  Status: fixed 2026-09-27. Until the row is left, it is only a link, and `#` there went to the pill's tag query, which read the link from the row's saved text; that was still empty, so the `#` was dropped and the rest of the query stayed as text. Now `#` on such a row opens the editor's own tag query, and a tag picked there goes to the link's target, the node; the row shows the node's tags while the caret is still in it. Leaving the row makes it a clone, as before. An e2e test in `library-home.spec.ts` tags `Zeferino` straight after creating it.
- [ ] [IMPROVEMENT] Feedback when a gesture does nothing on purpose (Backspace at the start of a top-level Library row, Enter there, Tab on a first row): a visual bell such as the row wiggling, maybe with a short message that doesn't get in the way, a toast at the bottom right or a status-bar line. Most of these no-ops came with O7. A toast or a status bar is a new visual primitive, so it starts in `design-system.md`.

### Properties & tags

- [ ] [FEATURE] Date becomes Datetime: date, time, or both. The open question from Part 1 Stage 1: a new `datetime` type, or a flag on `date`. The recommendation on file is a flag.
- [ ] [FEATURE] Default values and system variables in properties.
- [ ] [FEATURE] Tag colours: each tag takes one of 12 curated, distinct colours that adapt to the chrome's tint, for looks and for legibility, shown on the tag and on the node's bullet. Plan it. (Merges the earlier "custom tag tint" entry.)
  Added 2026-09-27: a node with more than one tag tints its bullet with a blend of its tags' colours, keeping the lightness unchanged.
- [ ] [BUG] Making a `Fields` row by hand under a tag and adding fields under it doesn't work as expected, and the tag shows twice in the Tags list. Filed 2026-09-27.
- [ ] [FEATURE] Editors for `image`, `file` and `location` values: a file picker that copies into an `assets/` folder beside the org file.
- [ ] [IMPROVEMENT] Locale-aware display of numbers in read-only views.
- [ ] [IMPROVEMENT] When a tag in use is deleted, the warning offers to replace it with another tag. Plan it: a replace is a merge, so it needs answers for nodes that already carry the other tag, for the fields the old tag bound, and for saved queries, which a rename rewrites and a delete leaves alone ([`docs/plans/tag-deletion.md`](docs/plans/tag-deletion.md)).

### Search

- [ ] [FEATURE] Clauses relative to the search node ("this node's parent", "the page this sits on"), so a search node in a tag template works on every tagged block.
- [ ] [IMPROVEMENT] Global search: fuzziness, weighting and grouping of results, and inserting a link from a result.
- [ ] [FEATURE] Global search finds text in notes, through an index of its own (the shared one would make "Link this" offer matches inside notes). Left out of O6 by decision.

### Graph

- [ ] [IMPROVEMENT] Count a node's children's links (one level deep) as the node's own: a link from a child very likely ties its parent to the destination. Assess the pitfalls first: a day node would link to everything written under it, a clone's links would be counted under each of its parents, and an edge would stop saying which block holds the link.
  Assessed 2026-09-27 on copies of the workspaces. `ACME.org` (599 nodes, 844 edges) gains 128 edges (+15%): 16 from calendar nodes, 9 counted again through clones, 53 from parents the graph doesn't show (the Library anchor alone, 7), and the busiest new hubs are container rows ("Notes": 7, "6. Stakeholders": 4). `showoff.org` (46 nodes, 44 edges) gains 15 (+34%), 7 of them from day nodes. So the three pitfalls are real, plus two more: anchors, and plain container rows turning into hubs. If you want it: off by default behind a panel toggle, leaving out anchors and calendar nodes, a clone's links counted once under its home placement, and only from children that aren't nodes of their own in the graph. Your call.

### Calendar & dates

- [ ] [FEATURE] Natural-language date input, auto-linked to the day node.
- [ ] [QUESTION] A date property's value still expands into the whole day under its bullet, the way a clone does. Should it stay a plain link, like a date @-mention?
- [ ] [QUESTION] Day clones made before 2026-09-25 stay clones (`showoff.org`: the `25` row in 26 September). Convert them to date links on load?

### Sidebar

- [ ] [FEATURE] Reorder pinned nodes by dragging from anywhere on the item, animated live. The search clause rendering work is the reference.
  Looked at 2026-09-27, not built: the pinned tree draws its own rows (`PinnedNode`), the parallel renderer the audit files as R4, and CLAUDE.md §10 says to consolidate before building next to one. The move itself is ready (a pin is a placement under Favorites, and `recordMovePlacement` undoes it). Two ways: R4 first, so the rows are `OutlineItem`s and drag comes with them; or drag on `PinnedNode` now, knowing R4 redoes it. Your call.

### App & settings

- [ ] [BUG] macOS Mission Control: the window renders correctly at first, but dragged to another Desktop space it turns blank (invisible, transparent), with only its shadow showing.
- [ ] [FEATURE] Settings pane, with a sidebar of sections that leaves room for later additions. Start with Appearance: theme (dark / light / auto) and accent colour. The theme switch lives in the profile menu today and moves here. Suggest and plan other settings that are easy and relevant at this phase.
- [ ] [FEATURE] UI translation, starting with Portuguese (PT) and French, built so another language is a data change. Chosen in the settings pane.

### Styling

- [ ] [IMPROVEMENT] Style the tooltips.
- [ ] [IMPROVEMENT] Make the text caret pulse smoothly and elegantly; today it blinks harshly. Filed 2026-09-27.
  Claude, 2026-09-27: the caret in an editor is the browser's own. CSS sets its colour, and the blink is the system's. Electron 44's Chromium likely supports `caret-animation: manual`, which stops the blink and lets a keyframed `caret-color` fade it in and out; check that first. The pill's caret is drawn by `PillWidget` and would take the same keyframes. A caret style is a visual token, so it starts in `design-system.md`.
- [ ] [IMPROVEMENT] Style the caret: 3px wide, fully rounded corners, accent colour. Filed 2026-09-28.
  Claude, 2026-09-28: this changes the caret recommendation in [`docs/plans/ui-polish.md`](docs/plans/ui-polish.md) §3. The accent colour is `caret-color` on the native caret, like the pulse above. Width and rounded ends are beyond it: Chromium 152 offers `caret-shape` (bar, block, underscore), none with a width. A 3px rounded caret has to be drawn (option B there, M–L), with the risks the plan lists. Question 5 in the plan.
- [ ] [IMPROVEMENT] Hoist animation: the title morphing from the row's position. Three attempts failed in May 2026, all on Tauri's WKWebView; back from Parked 2026-09-27 to be tried on Chromium, with Part 5 of the roadmap. The next attempt starts by measuring the morph's first-frame transform. Notes: `docs/archive/fixes-and-improvements.md:39–58`.
- [ ] [FEATURE] Allow the user to choose a different subtle tint for the app's chrome (currently blue), picked with hue and saturation sliders. Aleph sets the lightness, and probably derives the accent colour too. Plan if needed.

### Org file & data integrity

- [ ] [BUG] A link label ending in `]` or holding `]]` (a mention of a block titled "Q1 [draft]") should break like drawer values did: `walkLink` ends a label at its first `]]`, and the editor's link pattern admits no `]` in a label. Read from the code, not reproduced. O5 fixed drawer values with Org's own convention (`escapeOrgLabel`); the same helper needs to reach the 71 places that build link syntax. Found 2026-09-25.
  Reproduced 2026-09-27 in the editor's own functions: `[[id:…][Q1 [draft]]]` draws a pill reading "Q1 [draft" with the last `]` outside it as text, and a label holding `]]` is cut the same way. The stored text survives a round trip (the pill and the stray `]` write back the same string), so nothing is lost yet; the display is wrong and Emacs reads it the same way. Fewer builders than feared: 11 template literals build `[[id:`/`[[ref:` links. Plan: one `formatOrgLink(scheme, id, label)` in `packages/org` that escapes, used by those 11 and by `serializeEditorDOM`; the editor's link pattern accepts a `]` followed by the zero-width space; every label reader (`renderEditorHtml`, `contentToPlainText`, `flattenOrgLabel`, `parseOrgLink`) unescapes. Legacy unescaped labels can't be told apart and stay as they are. The pill surface carries "plan before code", so this waits for a planning pass.
- [ ] [BUG] Children under a property value (Shift+Enter in a value cell) are never written to the org file: the value's block has no placement, so the writer never reaches it from Root, and a restart drops them. Read from the code during O5, not reproduced. Found 2026-09-25.
- [x] [BUG] A block under a day that is also filed in the Library swaps which of the two carries its full heading on the second load. In a copy of `ACME.org`, the first pass writes `elsa marchesi` in full under its day (with an empty child row) and as `*** [[id:…]]` in the Library; the second pass writes it the other way round; the third changes nothing. Nothing is lost, but a file that has just been saved changes on the next launch. Found 2026-09-27.
  Cause (read from the code): the writer gives the full heading to the placement inserted first (`serialize-data.ts` step 7), assuming that is the one first in the file. A placement added during a session breaks the assumption: here the loader's Library filing adds erika's Library entry after its day placement, and the Library comes earlier in the file, so the next load reads the link first and makes it the home. Plain file order is no fix: it would move every node under a day into the Library top level, the layout change O7 turned down ("a node filed in the Library keeps its full heading where the user put it"). Proposed: rank placements (not directly in the Library and not a reference, then not a reference, then any) and take the first in document order within the best rank, decided by the writer's own walk so no block can be written nowhere. Plan it before code: this is the source-of-truth writer.
  Status: fixed 2026-09-27, with the clone item in Next up: the full heading goes to the Library entry, so a second save writes the same file. A unit test in `library-home.test.ts` loads the `elsa marchesi` shape and saves twice.
- [ ] [FEATURE] Live reload: pick up edits made to the org file outside Aleph (Emacs, `git pull`) without a restart. The archived sketch targets the Rust backend; its gotchas still apply (watch the directory, ignore our own writes, reload in one transaction, debounce). Notes: `docs/archive/fixes-and-improvements.md:285–346`.
- [ ] [IMPROVEMENT] One SQLite index per workspace, so returning to a recent workspace skips the full rebuild and needs no relaunch. Notes: `docs/archive/fixes-and-improvements.md:267–283`.
- [ ] [IMPROVEMENT] Assess how Emacs-friendly the org file is. Find ways to make it as compatible and readable as possible, noting where the product's features force a concession and where Aleph could adapt. Filed 2026-09-27.
  Claude, 2026-09-27: one recent trade-off to weigh here. Since today a filed node is written in full in the Library (`docs/plans/library-home-clones.md`, D1), so in Emacs a tagged person's heading and children sit under `** Library`, and the place where the user wrote it holds a link line. O7 had turned that layout down as "a layout change nobody asked for"; it came back as your decision.
- [ ] [FEATURE] Import from Obsidian, Tana, Workflowy and Notion. Filed 2026-09-27. The spec plans exports to Markdown and OPML (§15.2) and an Obsidian vault (§15.3, post-MVP); import is the reverse, and each source needs its own reader into the org file.

### Tests & tooling

- [ ] [CHORE] Tier 3 editor tests for the blur-cleanup ladder, in `OutlineItem` and in a value's `RowGestures.onBlur`: an empty block is trashed; one with children, tags or other renderings is kept; a sole link becomes a clone. Needs a small `renderInOutliner` mock factory. Notes: `docs/archive/fixes-and-improvements.md:202`.

## Parked

Deferred on purpose, each with what would bring it back.

- [ ] [FEATURE] Part 1 Stage 5, inverse relations: a node that property values point at shows what points at it, under a name (Lardo, the `company` of several `#pessoa`, shows "People: …"), for any property that points at nodes. Today they sit in the References panel as "Appears as company". Parked 2026-09-27. Two shapes were on the table: a live search node ("company is this node") in the Template of the pointed-at nodes' tag, Tana's way, size M, which needs a "this node" clause and templates that copy a search node's query; or a named section under Properties, set as `:INVERSE: People` on the definition, size S, unfiltered. Brings it back: choosing a shape.

- [ ] [IMPROVEMENT] Virtualize the outliner. Trigger: thousands of Library items, or a slow first paint. Foundation first: DnD state out of per-row hooks, selection that survives unmount, a hoist morph whose source row isn't mounted. Notes: `docs/archive/fixes-and-improvements.md:198`.
