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

Part 3's queue is complete (2026-09-26). The queue now follows Part 1's
order in [`docs/roadmap.md`](docs/roadmap.md). Each stage is one PR,
planned in `docs/plans/` first.

1. **Part 1, Stage 4 — Reference property type, scoped to a tag** (M). Planned in [`docs/plans/tagged-reference-values.md`](docs/plans/tagged-reference-values.md).
   - [x] [FEATURE] A value is a link to a block, optionally one carrying a given tag (`task.project` must be a `#project`).
     Status: shipped 2026-09-26. A third Values choice, Nodes tagged: pick it, pick the tag, and the row reads "Values · Nodes tagged #project". The cell lists that tag's nodes and keeps only a pick; a new name is offered as `+ New #project "…"`, which makes a node with the tag (the Library files it) and picks it, as one undo step. Double-click a value's bullet to open its node. Values linked to a block without a tag worked already: an @-mention in any value.
2. **Part 1, Stage 6 — Required fields + apply-tag prompt** (S). Planned in [`docs/plans/required-fields-prompt.md`](docs/plans/required-fields-prompt.md).
   - [x] [FEATURE] Tagging a block prompts at once for its missing required fields.
     Status: shipped 2026-09-26. The flag and the "Required" marker were already there; the row stayed shut, so nobody saw them. Now a tag that leaves a required field empty opens the row and puts the caret on the field's + row: type the value, or press Escape to go back to the row's text. Same on a hoisted title. A tag applied to a selection opens each row that misses a field and leaves the caret. A tag with nothing required changes nothing.
3. **Part 1, Stage 5 — Inline inverse relations on the referenced block** (S). A `#project` shows the tasks that point at it as a named section ("Tasks: …"), where today they sit in the generic "Appears as property" group. Plan first in `docs/plans/`.

After the queue:

- **Part 1, tag & property layer** (stages 7–9):
  - [ ] [FEATURE] A tag turns its nodes into tasks, and the checkbox maps onto one of the tag's field values, the way Tana does it (Stage 9, after O8).
- **Part 2, publishing**: not started.
- **Part 4, semantic search**: planned in [`docs/roadmap.md`](docs/roadmap.md) from a design brief; not sequenced, with five decisions to take first.
- **Ledgers**: open items in [`architecture-audit.md`](docs/architecture-audit.md) (R3, R4, R5, R6, R9, R12) and [`design-system.md`](docs/design-system.md).

## Open

### Outliner

- [ ] [BUG] Tagging by typing keeps the space before the tag in the text: "Ana Costa #pessoa" saves "Ana Costa " (`*** Ana Costa   :pessoa:` in the file, three spaces). Found 2026-09-26.
- [ ] [BUG] Link portal: in `showoff.org`, on the 25 September 2026 day node, Alt+click "Mark Gerlach" to open its portal, then Alt+click "Rafael". The properties table updates; the node's text still reads "Mike".
- [ ] [BUG] Link portals don't work in references.
- [ ] [BUG] Shift+Tab on a row nested under a bound field in a tag's `Fields` loses the caret about four times in five. Tab reifies the field into a wrapper and Shift+Tab moves the row back: the move lands, the focus doesn't. Likely `requestFocus` racing the remount. Predates the Fields picker.
- [ ] [BUG] A row holding a long link pill and several tags squeezes its text into a narrow column, a word or two per line. Seen on a search result and on an ordinary row.
- [ ] [BUG] Clicking an empty "+" row: its highlighted background moves down with the "+", then back up to where the caret lands.
- [ ] [BUG] Backspace skips a mention while the row has focus. In `showoff.org`, on today's node: @-mention Rafael (#pessoa), type a space and more text, then hold Backspace. Expected: the text goes, then the mention, then the caret moves to the row above. Actual: the mention stays and the caret jumps over it to the row above. Once the row loses focus, the mention deletes normally. Same surface as the pill caret rework (plan before code there).
- [ ] [BUG] Cmd+Right doesn't expand all the way when a properties table is open. Seen on the 25 September 2026 day node in `showoff.org`.
- [ ] [BUG] Cmd+Right blanks the outline below a point. In the calendar, start with 2026 collapsed and press Cmd+Right four times: everything below "Friday, 25 September" goes blank; scrolling a few pixels brings it all back. Maybe anywhere a large outline is fully expanded. Same gesture as the item above.
- [ ] [IMPROVEMENT] A click anywhere on a title's line places the caret, including past the end of the text. On a short title you have to hit the end of the last word to add to it.
- [ ] [IMPROVEMENT] ArrowDown on the last row, with the caret mid-text, should first move the caret to the end of that row, before leaving for the references below. It makes adding a row below by keyboard easier.
- [ ] [QUESTION] Should calendar year, month and day titles get the row's right-click menu? O4 left them out: they use the main sections' title style, and Calendar opens on Today.
- [ ] [QUESTION] Unintentional duplicates: auto-merge a duplicate that has no children? A cleanup routine you run?
- [ ] [FEATURE] Random node.
- [ ] [FEATURE] Stacking headings while scrolling a long outline, the way VS Code does for Markdown: as you scroll down, headings stick to the top under their parents and are replaced by their siblings. Design it together with the sticky breadcrumbs below; both claim the top of the view.
- [ ] [FEATURE] Sticky horizontal breadcrumbs at the top of every outline view, as in Tana. On load the trail runs up to the title's parent; once the title scrolls out of view, it joins the trail as the last level.
- [ ] [QUESTION] What starts the breadcrumb trail: a root label, an icon, an image? Raised with the sticky breadcrumbs above.
- [ ] [FEATURE] Honour the OS text expansion shortcuts and the spellchecking that work out of the box in other Electron apps. Four editors set `spellcheck=false` today, with no recorded reason.
- [ ] [FEATURE] Pills and links inside a note, counted as references like a row's. Left out of O6 by decision.
- [ ] [IMPROVEMENT] Feedback when a gesture does nothing on purpose (Backspace at the start of a top-level Library row, Enter there, Tab on a first row): a visual bell such as the row wiggling, maybe with a short message that doesn't get in the way, a toast at the bottom right or a status-bar line. Most of these no-ops came with O7. A toast or a status bar is a new visual primitive, so it starts in `design-system.md`.

### Properties & tags

- [ ] [FEATURE] Date becomes Datetime: date, time, or both. The open question from Part 1 Stage 1: a new `datetime` type, or a flag on `date`. The recommendation on file is a flag.
- [x] [BUG] Right-click → Add tag → picking a tag does nothing.
  Status: fixed 2026-09-26. Enter worked; a click on a suggestion closed the input before the pick landed, because the list sits in a portal outside the input's wrapper. Mouse picks work on rows and on hoisted titles.
- [ ] [BUG] On a node with two or more tags, removing one left its properties in the suggestion tray until the outline was reloaded. Seen once, not reproduced.
- [ ] [IMPROVEMENT] Property tables sit too far in under their Properties heading: bring them about 8px left, keeping the right edge where it is.
- [ ] [FEATURE] Default values and system variables in properties.
- [ ] [FEATURE] Tag colours: each tag takes one of 12 curated, distinct colours that adapt to the chrome's tint, for looks and for legibility, shown on the tag and on the node's bullet. Plan it. (Merges the earlier "custom tag tint" entry.)
- [ ] [FEATURE] Editors for `image`, `file` and `location` values: a file picker that copies into an `assets/` folder beside the org file.
- [ ] [IMPROVEMENT] Locale-aware display of numbers in read-only views.
- [ ] [FEATURE] A property definition's note shown as help text in its value cells, as Tana does with field descriptions. Follows O6.
- [ ] [IMPROVEMENT] When a tag in use is deleted, the warning offers to replace it with another tag. Plan it: a replace is a merge, so it needs answers for nodes that already carry the other tag, for the fields the old tag bound, and for saved queries, which a rename rewrites and a delete leaves alone ([`docs/plans/tag-deletion.md`](docs/plans/tag-deletion.md)).

### Search

- [ ] [IMPROVEMENT] The node picker (node clause, Move to…) is empty until you type. Offer recent or nearby nodes.
- [ ] [FEATURE] Clauses relative to the search node ("this node's parent", "the page this sits on"), so a search node in a tag template works on every tagged block.
- [ ] [FEATURE] Shape clauses: has no tags, has children or none, placed in more than one spot.
- [ ] [IMPROVEMENT] Global search: fuzziness, weighting and grouping of results, and inserting a link from a result.
- [ ] [FEATURE] Global search finds text in notes, through an index of its own (the shared one would make "Link this" offer matches inside notes). Left out of O6 by decision.

### Graph

- [ ] [BUG] Dragging a node fast makes the tooltip flash in and out, and the node and its edges drop to their inactive colour for a moment before going back to accent.
- [ ] [IMPROVEMENT] More contrast between nodes, edges and the background. Remove the node outlines.
- [ ] [IMPROVEMENT] Count a node's children's links (one level deep) as the node's own: a link from a child very likely ties its parent to the destination. Assess the pitfalls first: a day node would link to everything written under it, a clone's links would be counted under each of its parents, and an edge would stop saying which block holds the link.

### Calendar & dates

- [ ] [FEATURE] Natural-language date input, auto-linked to the day node.
- [ ] [FEATURE] A mentions section on day pages, as other hoisted nodes have.
- [ ] [QUESTION] A date property's value still expands into the whole day under its bullet, the way a clone does. Should it stay a plain link, like a date @-mention?
- [ ] [QUESTION] Day clones made before 2026-09-25 stay clones (`showoff.org`: the `25` row in 26 September). Convert them to date links on load?

### Sidebar

- [ ] [FEATURE] Reorder pinned nodes by dragging from anywhere on the item, animated live. The search clause rendering work is the reference.

### App & settings

- [ ] [BUG] macOS Mission Control: the window renders correctly at first, but dragged to another Desktop space it turns blank (invisible, transparent), with only its shadow showing.
- [ ] [FEATURE] Settings pane, with a sidebar of sections that leaves room for later additions. Start with Appearance: theme (dark / light / auto) and accent colour. The theme switch lives in the profile menu today and moves here. Suggest and plan other settings that are easy and relevant at this phase.
- [ ] [FEATURE] UI translation, starting with Portuguese (PT) and French, built so another language is a data change. Chosen in the settings pane.

### Styling

- [ ] [IMPROVEMENT] The clone pill's outline sits too close to its text and looks cramped. Give it more room around the text, keeping the text's position and alignment exactly as they are; only the outline may fall out of line with its neighbours.
- [ ] [IMPROVEMENT] Style the tooltips.
- [ ] [FEATURE] A subtle tint for the app's chrome, picked with hue and saturation sliders. Aleph sets the lightness, and probably derives the accent colour too. Plan if needed.

### Org file & data integrity

- [ ] [BUG] Aleph writes tags Org can't read: typed names are sanitised to dashes (`nova-etiqueta`), and an Org tag allows letters, digits, `_`, `@`, `#` and `%` only, so Emacs and uniorg read `:nova-etiqueta:` as part of the heading's title. Found 2026-09-26 by the uniorg cross-check on `ACME.org` (heading 1246, "isto   :nova-etiqueta:"), which fails on `main` since.
- [ ] [BUG] A link label ending in `]` or holding `]]` (a mention of a block titled "Q1 [draft]") should break like drawer values did: `walkLink` ends a label at its first `]]`, and the editor's link pattern admits no `]` in a label. Read from the code, not reproduced. O5 fixed drawer values with Org's own convention (`escapeOrgLabel`); the same helper needs to reach the 71 places that build link syntax. Found 2026-09-25.
- [ ] [BUG] Children under a property value (Shift+Enter in a value cell) are never written to the org file: the value's block has no placement, so the writer never reaches it from Root, and a restart drops them. Read from the code during O5, not reproduced. Found 2026-09-25.
- [ ] [BUG] A calendar block gains a Library placement on load. `por este rio acima`, a Sep-22 day block tagged `#album` with three ref-valued properties, comes back from a load and serialize with an extra `*** [[id:…]]` line at the end of the Library. Reproduces headlessly, so it's in `load.ts`'s repair passes (likely resurrection or the tag-template broadcast). Settles after one pass. Found 2026-09-22.
- [ ] [BUG] `removePlacement` undo → redo → undo drifts: the undo recreates the placement with a fresh id, so the redo removes nothing. `reifyPlacementToWrapper` handles this by updating its command after redo; `removePlacement` and `convertToClone` don't. Found 2026-09-24.
- [ ] [FEATURE] Live reload: pick up edits made to the org file outside Aleph (Emacs, `git pull`) without a restart. The archived sketch targets the Rust backend; its gotchas still apply (watch the directory, ignore our own writes, reload in one transaction, debounce). Notes: `docs/archive/fixes-and-improvements.md:285–346`.
- [ ] [IMPROVEMENT] One SQLite index per workspace, so returning to a recent workspace skips the full rebuild and needs no relaunch. Notes: `docs/archive/fixes-and-improvements.md:267–283`.

### Tests & tooling

- [ ] [CHORE] `pnpm test` passes but reports 8 unhandled rejections: `SearchClauseRow`'s tests mock `localDataService` without `getOptionsContainer` and `getPropertyValueCounts`, which `loadPropertyValueEntries` calls. Found 2026-09-26.
- [ ] [CHORE] Tier 3 editor tests for the blur-cleanup ladder, in `OutlineItem` and in a value's `RowGestures.onBlur`: an empty block is trashed; one with children, tags or other renderings is kept; a sole link becomes a clone. Needs a small `renderInOutliner` mock factory. Notes: `docs/archive/fixes-and-improvements.md:202`.
- [ ] [CHORE] Performance tests for the org → SQLite pipeline: parse, load and serialize at 1k and 5k blocks, and round-trip counts. The archived sketch targets Rust; its matrix applies to `packages/org`. Notes: `docs/archive/fixes-and-improvements.md:350–399`.

## Parked

Deferred on purpose, each with what would bring it back.

- [ ] [IMPROVEMENT] Virtualize the outliner. Trigger: thousands of Library items, or a slow first paint. Foundation first: DnD state out of per-row hooks, selection that survives unmount, a hoist morph whose source row isn't mounted. Notes: `docs/archive/fixes-and-improvements.md:198`.
- [ ] [IMPROVEMENT] Hoist animation: the title morphing from the row's position. Three attempts failed; the next starts by measuring the morph's first-frame transform. Notes: `docs/archive/fixes-and-improvements.md:39–58`.
