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

Part 3's queue is complete (2026-09-26). The queue now follows Part 1's
order in [`docs/roadmap.md`](docs/roadmap.md). Each stage is one PR,
planned in `docs/plans/` first.

Nothing queued: Stage 5 was parked 2026-09-27 (see Parked).

After the queue:

- **Part 1, tag & property layer** (stages 7–9):
  - [ ] [FEATURE] A tag turns its nodes into tasks, and the checkbox maps onto one of the tag's field values, the way Tana does it (Stage 9, after O8).
- **Part 2, publishing**: not started.
- **Part 4, semantic search**: planned in [`docs/roadmap.md`](docs/roadmap.md) from a design brief; not sequenced, with five decisions to take first.
- **Ledgers**: open items in [`architecture-audit.md`](docs/architecture-audit.md) (R3, R4, R5, R6, R9, R12) and [`design-system.md`](docs/design-system.md).

## Open

### Outliner

- [x] [BUG] Tagging by typing keeps the space before the tag in the text: "Ana Costa #pessoa" saves "Ana Costa " (`*** Ana Costa   :pessoa:` in the file, three spaces). Found 2026-09-26.
  Status: fixed 2026-09-27, on rows and on hoisted titles: the space before a typed `#tag` goes with it when it would end the text or sit beside another space. Headings saved before keep their extra space until edited: the writer keeps spaces before tags on purpose, since that is how an Emacs-aligned file survives a save.
- [x] [BUG] Link portal: in `showoff.org`, on the 25 September 2026 day node, Alt+click "Mark Gerlach" to open its portal, then Alt+click "Rafael". The properties table updates; the node's text still reads "Mike".
  Status: fixed 2026-09-27. The portal reused its row for the new target, and an editor seeds its text on mount; the row is now remade for each target. (Mike and Rafael rest as pills, which read their text live, so the showoff case showed it only while editing; two plain nodes showed it every time.)
- [x] [BUG] Link portals don't work in references.
  Status: not reproduced 2026-09-27: Alt+click on a link in a References entry opens its portal under the entry, in "Mentioned in" and in a property's "Appears as" group alike (checked in a copy of `showoff.org` and in a test workspace). `e2e/link-portal.spec.ts` keeps it working.
- [x] [BUG] Shift+Tab on a row nested under a bound field in a tag's `Fields` loses the caret about four times in five. Tab reifies the field into a wrapper and Shift+Tab moves the row back: the move lands, the focus doesn't. Likely `requestFocus` racing the remount. Predates the Fields picker.
  Status: not reproduced 2026-09-27, in five runs out of five: the wrapper forms and dissolves as described, and the caret stays on the row through both. `fields-typing.spec.ts` case 9 keeps it that way.
- [x] [BUG] A row holding a long link pill and several tags squeezes its text into a narrow column, a word or two per line. Seen on a search result and on an ordinary row.
  Status: fixed 2026-09-27. A row's text keeps at least half the row (at most 24em); tags that don't fit beside it wrap onto a line below, right-aligned in the column tags use on every row. Rows with room for their tags look as before.
- [x] [BUG] Clicking an empty "+" row: its highlighted background moves down with the "+", then back up to where the caret lands.
  Status: fixed 2026-09-27. The "+" slides down with a transform, and the pointer stayed on it, hovered, for the whole slide. From a click until the slide ends it now lets the pointer through and shows no wash, so the wash appears only on the new row, where the caret is.
  Refined 2026-09-27 on your note that the wash still went out and came back: Chromium re-checks hover under a still pointer only when the slide ends, so the new row stayed unlit for about 200ms. Now the + keeps its wash until the new row exists and hands it over in that same frame; the new row holds it until real hover reaches it. Logged frame by frame, the wash never leaves the spot under the pointer.
- [ ] [BUG] Backspace skips a mention while the row has focus. In `showoff.org`, on today's node: @-mention Rafael (#pessoa), type a space and more text, then hold Backspace. Expected: the text goes, then the mention, then the caret moves to the row above. Actual: the mention stays and the caret jumps over it to the row above. Once the row loses focus, the mention deletes normally. Same surface as the pill caret rework (plan before code there).
  Reproduced 2026-09-27 in a test workspace, typed: "@Rafa", Enter, " more", then Backspace nine times. The text goes letter by letter down to "Rafael "; the next Backspace changes nothing (the space after the pill stays); the one after it jumps to the row above, pill intact. The first of those two presses is where it goes wrong: the space should go, then the pill. Left for the planning pass the note asks for.
- [x] [BUG] Cmd+Right doesn't expand all the way when a properties table is open. Seen on the 25 September 2026 day node in `showoff.org`.
  Status: fixed 2026-09-27. A properties table's key cells are rows with placements, so they counted as the outline's deepest level and every press "expanded" them. The shortcuts now count only the outline's own rows (not a properties table, the References panel or a search node's setup). In a copy of `showoff.org` the fifth press from the calendar root now opens the next level; it used to stop at 32 rows.
- [ ] [BUG] Cmd+Right blanks the outline below a point. In the calendar, start with 2026 collapsed and press Cmd+Right four times: everything below "Friday, 25 September" goes blank; scrolling a few pixels brings it all back. Maybe anywhere a large outline is fully expanded. Same gesture as the item above.
  Not reproduced 2026-09-27 in the hidden test window (its screenshots paint afresh, so a paint glitch may not show there). The fourth press is the one that opens the first properties tables, right below "Friday, 25 September": worth watching whether it still happens now the item above is fixed.
- [x] [IMPROVEMENT] A click anywhere on a title's line places the caret, including past the end of the text. On a short title you have to hit the end of the last word to add to it.
  Status: done 2026-09-27. A click on a hoisted title's line past its end puts the caret at the end. The title keeps its width (the hoist morph measures it); the space beside it takes the click.
- [x] [IMPROVEMENT] ArrowDown on the last row, with the caret mid-text, should first move the caret to the end of that row, before leaving for the references below. It makes adding a row below by keyboard easier.
  Status: done 2026-09-27. On the outline's last row (nothing below it, or only the references), ArrowDown first puts the caret at the end; the next one leaves as before. Any other row leaves at once, as it did.
- [ ] [QUESTION] Should calendar year, month and day titles get the row's right-click menu? O4 left them out: they use the main sections' title style, and Calendar opens on Today.
- [ ] [QUESTION] Unintentional duplicates: auto-merge a duplicate that has no children? A cleanup routine you run?
- [ ] [FEATURE] Random node.
- [ ] [FEATURE] Stacking headings while scrolling a long outline, the way VS Code does for Markdown: as you scroll down, headings stick to the top under their parents and are replaced by their siblings. Design it together with the sticky breadcrumbs below; both claim the top of the view.
- [ ] [FEATURE] Sticky horizontal breadcrumbs at the top of every outline view, as in Tana. On load the trail runs up to the title's parent; once the title scrolls out of view, it joins the trail as the last level.
- [ ] [QUESTION] What starts the breadcrumb trail: a root label, an icon, an image? Raised with the sticky breadcrumbs above.
- [ ] [FEATURE] Honour the OS text expansion shortcuts and the spellchecking that work out of the box in other Electron apps. Four editors set `spellcheck=false` today, with no recorded reason.
- [ ] [FEATURE] Pills and links inside a note, counted as references like a row's. Left out of O6 by decision.
- [x] [IMPROVEMENT] Leave a node's Library placement out of its reference count and out of its References lists. It is an automatic consequence of cloning, not a user action; the Library should become a mostly out-of-sight, functional part of Aleph. Filed 2026-09-27. Two things built so far count it, and would follow: the Shape criterion's "is in more than one place" (2026-09-27, chosen to match the clone bullet), and the clone bullet itself, which a tagged node in Home shows only because of its Library entry.
  Status: done 2026-09-27, with the clone item in Next up. The Library entry leaves the reference badge, "Cloned in", "Mentioned in" and Shape's "in more than one place". The clone bullet follows the placement's kind, so a tagged node in Home shows a round one.
- [ ] [IMPROVEMENT] Feedback when a gesture does nothing on purpose (Backspace at the start of a top-level Library row, Enter there, Tab on a first row): a visual bell such as the row wiggling, maybe with a short message that doesn't get in the way, a toast at the bottom right or a status-bar line. Most of these no-ops came with O7. A toast or a status bar is a new visual primitive, so it starts in `design-system.md`.

### Properties & tags

- [ ] [FEATURE] Date becomes Datetime: date, time, or both. The open question from Part 1 Stage 1: a new `datetime` type, or a flag on `date`. The recommendation on file is a flag.
- [x] [BUG] The "Add field" popover (the Fields picker on a tag page) stays open when you expand a neighbouring field that already existed.
  Status: fixed 2026-09-27. A press anywhere outside the row and its list closes the list, as Escape does; typing brings it back. A bullet keeps the caret in the row, so focus alone never closed it.
- [x] [BUG] On a node with two or more tags, removing one left its properties in the suggestion tray until the outline was reloaded. Seen once, not reproduced.
  Status: not reproduced 2026-09-27: the removed tag's field leaves the table and the tray at once. The likely cause, a node's other renderings not hearing a tag change, was fixed on 2026-09-26. `e2e/tag-removal.spec.ts` keeps it fixed.
- [x] [IMPROVEMENT] Property tables sit too far in under their Properties heading: bring them about 8px left, keeping the right edge where it is.
  Status: done 2026-09-27. 8px left, measured in the app; the right edge is where it was.
- [ ] [FEATURE] Default values and system variables in properties.
- [ ] [FEATURE] Tag colours: each tag takes one of 12 curated, distinct colours that adapt to the chrome's tint, for looks and for legibility, shown on the tag and on the node's bullet. Plan it. (Merges the earlier "custom tag tint" entry.)
  Added 2026-09-27: a node with more than one tag tints its bullet with a blend of its tags' colours, keeping the lightness unchanged.
- [ ] [BUG] Making a `Fields` row by hand under a tag and adding fields under it doesn't work as expected, and the tag shows twice in the Tags list. Filed 2026-09-27.
- [ ] [FEATURE] Editors for `image`, `file` and `location` values: a file picker that copies into an `assets/` folder beside the org file.
- [ ] [IMPROVEMENT] Locale-aware display of numbers in read-only views.
- [x] [FEATURE] A property definition's note shown as help text in its value cells, as Tana does with field descriptions. Follows O6.
  Status: done 2026-09-27. An empty value cell shows its definition's note in faint ink after the caret position: the first line, cut short if long. It goes once the cell holds a value.
- [ ] [IMPROVEMENT] When a tag in use is deleted, the warning offers to replace it with another tag. Plan it: a replace is a merge, so it needs answers for nodes that already carry the other tag, for the fields the old tag bound, and for saved queries, which a rename rewrites and a delete leaves alone ([`docs/plans/tag-deletion.md`](docs/plans/tag-deletion.md)).

### Search

- [x] [IMPROVEMENT] The node picker (node clause, Move to…) is empty until you type. Offer recent or nearby nodes.
  Status: done 2026-09-27, with recent ones: before anything is typed both pickers list the blocks edited most recently (twelve, by the same rules as a search: no anchors, schema or calendar structure). Move to… keeps Today and Home at the top. Nearby nodes weren't tried; say if you'd rather have those.
- [ ] [FEATURE] Clauses relative to the search node ("this node's parent", "the page this sits on"), so a search node in a tag template works on every tagged block.
- [x] [FEATURE] Shape clauses: has no tags, has children or none, placed in more than one spot.
  Status: done 2026-09-27. "+ Shape" in a search node: has children / has no children / is in more than one place / is in one place. "In more than one place" counts every placement, a Library entry included, so it finds what the clone bullet marks. "Has no tags" was already there, as the Tag criterion's "has no tag".
- [ ] [IMPROVEMENT] Global search: fuzziness, weighting and grouping of results, and inserting a link from a result.
- [ ] [FEATURE] Global search finds text in notes, through an index of its own (the shared one would make "Link this" offer matches inside notes). Left out of O6 by decision.

### Graph

- [x] [BUG] Dragging a node fast makes the tooltip flash in and out, and the node and its edges drop to their inactive colour for a moment before going back to accent.
  Status: fixed 2026-09-27. The node follows the pointer a tick behind, so a fast drag slipped off it and the hover handlers fired over and over. While a node is pressed they stand down: it keeps its highlight through the drag, the tooltip hides once and comes back on release.
- [x] [IMPROVEMENT] More contrast between nodes, edges and the background. Remove the node outlines.
  Status: done 2026-09-27. Nodes are one ink step darker (tagged `--ink-faint`, untagged `--ink-ghost`), edges are at full strength, and blocks have no outline. A tag keeps its ring, a step darker: it has no fill, so the ring is the node itself.
- [ ] [IMPROVEMENT] Count a node's children's links (one level deep) as the node's own: a link from a child very likely ties its parent to the destination. Assess the pitfalls first: a day node would link to everything written under it, a clone's links would be counted under each of its parents, and an edge would stop saying which block holds the link.
  Assessed 2026-09-27 on copies of the workspaces. `ACME.org` (599 nodes, 844 edges) gains 128 edges (+15%): 16 from calendar nodes, 9 counted again through clones, 53 from parents the graph doesn't show (the Library anchor alone, 7), and the busiest new hubs are container rows ("Notes": 7, "6. Stakeholders": 4). `showoff.org` (46 nodes, 44 edges) gains 15 (+34%), 7 of them from day nodes. So the three pitfalls are real, plus two more: anchors, and plain container rows turning into hubs. If you want it: off by default behind a panel toggle, leaving out anchors and calendar nodes, a clone's links counted once under its home placement, and only from children that aren't nodes of their own in the graph. Your call.

### Calendar & dates

- [ ] [FEATURE] Natural-language date input, auto-linked to the day node.
- [x] [FEATURE] A mentions section on day pages, as other hoisted nodes have.
  Status: already there, checked 2026-09-27 in a copy of `showoff.org`: Saturday, 26 September lists "Mentioned in (1)" (José Alves's row) under References, as any hoisted node does. If you meant something else, such as a day's mentions in the month view, reopen it with that.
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

- [x] [IMPROVEMENT] The clone pill's outline sits too close to its text and looks cramped. Give it more room around the text, keeping the text's position and alignment exactly as they are; only the outline may fall out of line with its neighbours.
  Status: done 2026-09-27. 3px of room on each side and 1px above and below, given back by the margins: measured in the app, the text doesn't move at rest, with the caret on either side, or on a row that is only a link. Corners softened to the inline-pill radius, 4px, on your note (2026-09-27).
- [ ] [IMPROVEMENT] Style the tooltips.
- [ ] [FEATURE] Allow the user to choose a different subtle tint for the app's chrome (currently blue), picked with hue and saturation sliders. Aleph sets the lightness, and probably derives the accent colour too. Plan if needed.

### Org file & data integrity

- [x] [BUG] Aleph writes tags Org can't read: typed names are sanitised to dashes (`nova-etiqueta`), and an Org tag allows letters, digits, `_`, `@`, `#` and `%` only, so Emacs and uniorg read `:nova-etiqueta:` as part of the heading's title. Found 2026-09-26 by the uniorg cross-check on `ACME.org` (heading 1246, "isto   :nova-etiqueta:"), which fails on `main` since.
  Status: fixed 2026-09-27. New tags join words with `_`. On load, a tag with a `-` is renamed to its `_` form, with its carriers, tag block, template copies, fields and saved queries. The cross-check passes on a copy of `ACME.org` run through the loader; the real file follows the next time you open it. A tag whose `_` name is already taken keeps its `-` (none in your workspaces).
  Follow-up 2026-09-27, on your note: the UI shows every `_` as a space (chips, the Tags outline and a tag's page, pickers, search clauses, menus, the graph, the delete dialog), and a tag search treats a typed space as `_`. The file keeps `_`. Renaming a tag from its page title now renames it on its blocks, as the Tags row always did.
- [ ] [BUG] A link label ending in `]` or holding `]]` (a mention of a block titled "Q1 [draft]") should break like drawer values did: `walkLink` ends a label at its first `]]`, and the editor's link pattern admits no `]` in a label. Read from the code, not reproduced. O5 fixed drawer values with Org's own convention (`escapeOrgLabel`); the same helper needs to reach the 71 places that build link syntax. Found 2026-09-25.
  Reproduced 2026-09-27 in the editor's own functions: `[[id:…][Q1 [draft]]]` draws a pill reading "Q1 [draft" with the last `]` outside it as text, and a label holding `]]` is cut the same way. The stored text survives a round trip (the pill and the stray `]` write back the same string), so nothing is lost yet; the display is wrong and Emacs reads it the same way. Fewer builders than feared: 11 template literals build `[[id:`/`[[ref:` links. Plan: one `formatOrgLink(scheme, id, label)` in `packages/org` that escapes, used by those 11 and by `serializeEditorDOM`; the editor's link pattern accepts a `]` followed by the zero-width space; every label reader (`renderEditorHtml`, `contentToPlainText`, `flattenOrgLabel`, `parseOrgLink`) unescapes. Legacy unescaped labels can't be told apart and stay as they are. The pill surface carries "plan before code", so this waits for a planning pass.
- [ ] [BUG] Children under a property value (Shift+Enter in a value cell) are never written to the org file: the value's block has no placement, so the writer never reaches it from Root, and a restart drops them. Read from the code during O5, not reproduced. Found 2026-09-25.
- [x] [BUG] A calendar block gains a Library placement on load. `por este rio acima`, a Sep-22 day block tagged `#album` with three ref-valued properties, comes back from a load and serialize with an extra `*** [[id:…]]` line at the end of the Library. Reproduces headlessly, so it's in `load.ts`'s repair passes (likely resurrection or the tag-template broadcast). Settles after one pass. Found 2026-09-22.
  Status: not reproduced 2026-09-27: three load-and-serialize passes over a copy of `ACME.org` give `por este rio acima` no Library line, and passes two and three are identical. O7's Library filing (2026-09-26) rewrote the passes involved. The same run found the item below.
- [x] [BUG] A block under a day that is also filed in the Library swaps which of the two carries its full heading on the second load. In a copy of `ACME.org`, the first pass writes `elsa marchesi` in full under its day (with an empty child row) and as `*** [[id:…]]` in the Library; the second pass writes it the other way round; the third changes nothing. Nothing is lost, but a file that has just been saved changes on the next launch. Found 2026-09-27.
  Cause (read from the code): the writer gives the full heading to the placement inserted first (`serialize-data.ts` step 7), assuming that is the one first in the file. A placement added during a session breaks the assumption: here the loader's Library filing adds erika's Library entry after its day placement, and the Library comes earlier in the file, so the next load reads the link first and makes it the home. Plain file order is no fix: it would move every node under a day into the Library top level, the layout change O7 turned down ("a node filed in the Library keeps its full heading where the user put it"). Proposed: rank placements (not directly in the Library and not a reference, then not a reference, then any) and take the first in document order within the best rank, decided by the writer's own walk so no block can be written nowhere. Plan it before code: this is the source-of-truth writer.
  Status: fixed 2026-09-27, with the clone item in Next up: the full heading goes to the Library entry, so a second save writes the same file. A unit test in `library-home.test.ts` loads the `elsa marchesi` shape and saves twice.
- [x] [BUG] `removePlacement` undo → redo → undo drifts: the undo recreates the placement with a fresh id, so the redo removes nothing. `reifyPlacementToWrapper` handles this by updating its command after redo; `removePlacement` and `convertToClone` don't. Found 2026-09-24.
  Status: fixed 2026-09-27. A replay that makes a placement again keeps its new id, so the next step acts on it: `removePlacement`'s undo, `createPlacement`'s redo (the same drift, found alongside) and `convertToClone`'s redo. Three unit tests run undo, redo, undo.
- [ ] [FEATURE] Live reload: pick up edits made to the org file outside Aleph (Emacs, `git pull`) without a restart. The archived sketch targets the Rust backend; its gotchas still apply (watch the directory, ignore our own writes, reload in one transaction, debounce). Notes: `docs/archive/fixes-and-improvements.md:285–346`.
- [ ] [IMPROVEMENT] One SQLite index per workspace, so returning to a recent workspace skips the full rebuild and needs no relaunch. Notes: `docs/archive/fixes-and-improvements.md:267–283`.

### Tests & tooling

- [x] [CHORE] `pnpm test` passes but reports 8 unhandled rejections: `SearchClauseRow`'s tests mock `localDataService` without `getOptionsContainer` and `getPropertyValueCounts`, which `loadPropertyValueEntries` calls. Found 2026-09-26.
  Status: fixed 2026-09-27. The mock (in `SearchSetupPanel.save.test.tsx`) answers both with nothing; `pnpm test` reports no errors now.
- [ ] [CHORE] Tier 3 editor tests for the blur-cleanup ladder, in `OutlineItem` and in a value's `RowGestures.onBlur`: an empty block is trashed; one with children, tags or other renderings is kept; a sole link becomes a clone. Needs a small `renderInOutliner` mock factory. Notes: `docs/archive/fixes-and-improvements.md:202`.
- [x] [CHORE] Performance tests for the org → SQLite pipeline: parse, load and serialize at 1k and 5k blocks, and round-trip counts. The archived sketch targets Rust; its matrix applies to `packages/org`. Notes: `docs/archive/fixes-and-improvements.md:350–399`.
  Status: done 2026-09-27, `org-sync/pipeline-perf.test.ts`. The round trips always run (1000 flat, 500 nested, 1000 with a value each: counts kept, a second pass changes nothing). The timings run on demand, `pnpm test:perf`, with the sketch's floors; today 5000 blocks load in about 220ms against a 60s floor.

## Parked

Deferred on purpose, each with what would bring it back.

- [ ] [FEATURE] Part 1 Stage 5, inverse relations: a node that property values point at shows what points at it, under a name (Lardo, the `company` of several `#pessoa`, shows "People: …"), for any property that points at nodes. Today they sit in the References panel as "Appears as company". Parked 2026-09-27. Two shapes were on the table: a live search node ("company is this node") in the Template of the pointed-at nodes' tag, Tana's way, size M, which needs a "this node" clause and templates that copy a search node's query; or a named section under Properties, set as `:INVERSE: People` on the definition, size S, unfiltered. Brings it back: choosing a shape.

- [ ] [IMPROVEMENT] Virtualize the outliner. Trigger: thousands of Library items, or a slow first paint. Foundation first: DnD state out of per-row hooks, selection that survives unmount, a hoist morph whose source row isn't mounted. Notes: `docs/archive/fixes-and-improvements.md:198`.
- [ ] [IMPROVEMENT] Hoist animation: the title morphing from the row's position. Three attempts failed; the next starts by measuring the morph's first-frame transform. Notes: `docs/archive/fixes-and-improvements.md:39–58`.
