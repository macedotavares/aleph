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

- 

## Next up

**Critical, before the queue:**

- [x] [BUG] [CRITICAL] In `showoff.org`, on the 25 September 2026 day node: after adding a date to a node tagged `diário` and clicking the date, the outline disappeared. On every visit back to that day, the original content briefly animated out of view, moving to the bottom right and scaling down. A workspace reload cleared it; the cause is unknown. Track it down and fix it.
  - Status: fixed 2026-09-25. Expanding the date value rendered the day's rows a second time inside the properties table, with the same motion `layoutId`s; motion made the copies the leads, so the real rows flew into the value cell and faded out. Rows under a value cell or listing entry now carry no `layoutId`.

The outliner queue, in order. Each stage is one PR, planned in `docs/plans/`
first.

1. **O5 — Value serialization & mixed-content values** (M)
   - [ ] [BUG] Multi-values are joined with single spaces in the org file, which breaks any value containing a space. One `:KEY:` line per value. Part 1 Stage 3 needs this first.
   - [ ] [BUG] A value holding text and a pill loses the pill on restart: the org file only carries the `[[id:…][label]]` reference. Decided 2026-08-27: promote mixed content only.
   - [ ] [BUG] A value can hold a pill or text, never both ("Directed by @Chen Ka-wing"). Typing beside a pill works within a session since 2026-09-25, and is lost on restart until the item above lands.
2. **O6 — Block notes** (M)
   - [ ] [FEATURE] Workflowy-style notes, Tana-style descriptions. Plain body text under the heading in the org file; shown under the node's text, smaller and subdued, visible when collapsed; added with a shortcut (e.g. Shift+Enter) or from the context menu. Useful for instructions on configuration nodes.
3. **O7 — Orphaned Library copies made visible** (S)
   - [ ] [IMPROVEMENT] Tagging clones a node into the Library. Deleting every tagged instance elsewhere leaves that copy behind, looking like a live clone. Decided 2026-08-27: keep the copy, make it read as orphaned.
4. **O8 — Task blocks** (M)
   - [ ] [FEATURE] A checkbox on any block, persisted as an org TODO keyword. Parents show child completion (3/7).

After the queue:

- **Part 1, tag & property layer** (stages 3–9):
  - [ ] [FEATURE] A property type for picking from a list, single and multi (Stage 3).
  - [ ] [FEATURE] A tag turns its nodes into tasks, and the checkbox maps onto one of the tag's field values, the way Tana does it (Stage 9, after O8).
- **Part 2, publishing**: not started.
- **Ledgers**: open items in [`architecture-audit.md`](docs/architecture-audit.md) (R3, R4, R5, R6, R9, R12) and [`design-system.md`](docs/design-system.md).

## Open

### Outliner

- [ ] [BUG] Link portal: in `showoff.org`, on the 25 September 2026 day node, Alt+click "Mark Gerlach" to open its portal, then Alt+click "Rafael". The properties table updates; the node's text still reads "Mike".
- [ ] [BUG] Link portals don't work in references.
- [ ] [BUG] Shift+Tab on a row nested under a bound field in a tag's `Fields` loses the caret about four times in five. Tab reifies the field into a wrapper and Shift+Tab moves the row back: the move lands, the focus doesn't. Likely `requestFocus` racing the remount. Predates the Fields picker.
- [ ] [BUG] A row holding a long link pill and several tags squeezes its text into a narrow column, a word or two per line. Seen on a search result and on an ordinary row.
- [ ] [QUESTION] Should calendar year, month and day titles get the row's right-click menu? O4 left them out: they use the main sections' title style, and Calendar opens on Today.
- [ ] [QUESTION] Unintentional duplicates: auto-merge a duplicate that has no children? A cleanup routine you run?
- [ ] [FEATURE] Random node.

### Properties & tags

- [ ] [FEATURE] Date becomes Datetime: date, time, or both. The open question from Part 1 Stage 1: a new `datetime` type, or a flag on `date`. The recommendation on file is a flag.
- [ ] [FEATURE] Default values and system variables in properties.
- [ ] [FEATURE] Custom tag tint, on the tag and on the node's bullet.
- [ ] [FEATURE] Editors for `image`, `file` and `location` values: a file picker that copies into an `assets/` folder beside the org file.
- [ ] [IMPROVEMENT] Locale-aware display of numbers in read-only views.

### Search

- [ ] [IMPROVEMENT] The node picker (node clause, Move to…) is empty until you type. Offer recent or nearby nodes.
- [ ] [FEATURE] Clauses relative to the search node ("this node's parent", "the page this sits on"), so a search node in a tag template works on every tagged block.
- [ ] [FEATURE] Shape clauses: has no tags, has children or none, placed in more than one spot.
- [ ] [IMPROVEMENT] Global search: fuzziness, weighting and grouping of results, and inserting a link from a result.

### Graph

- [ ] [BUG] Dragging a node fast makes the tooltip flash in and out, and the node and its edges drop to their inactive colour for a moment before going back to accent.
- [ ] [IMPROVEMENT] More contrast between nodes, edges and the background. Remove the node outlines.
- [ ] [BUG] A mouse wheel only zooms with Cmd held since trackpad pinch-to-zoom landed. That was the change's recorded trade-off: Chromium sends a wheel notch and a two-finger swipe as the same event, so wheel-pans was the price of swipe-to-pan. A fix has to guess the device from the deltas (mice send large whole steps, trackpads small fractional ones), and smooth-scrolling mice defeat the guess.

### Calendar & dates

- [ ] [FEATURE] Natural-language date input, auto-linked to the day node.
- [ ] [FEATURE] A mentions section on day pages, as other hoisted nodes have.
- [ ] [QUESTION] A date property's value still expands into the whole day under its bullet, the way a clone does. Should it stay a plain link, like a date @-mention?
- [ ] [QUESTION] Day clones made before 2026-09-25 stay clones (`showoff.org`: the `25` row in 26 September). Convert them to date links on load?

### Sidebar

- [ ] [FEATURE] Reorder pinned nodes by dragging from anywhere on the item, animated live. The search clause rendering work is the reference.

### Styling

- [ ] [IMPROVEMENT] The clone pill's outline sits too close to its text and looks cramped. Give it more room around the text, keeping the text's position and alignment exactly as they are; only the outline may fall out of line with its neighbours.
- [ ] [IMPROVEMENT] Style the tooltips.

### Org file & data integrity

- [x] [BUG] An @-mention of a day, alone on its row, cloned the day and filed it in the Library. The Library placement counted as canonical: opening the day from a pill landed on "Library › 25", and the next save moved the day's body under the Library. Found 2026-09-25.
  - Status: fixed 2026-09-25. A date mention stays a link, labelled with the day's title, and the row keeps a drawer so a reload keeps it a link. Each load drops a Library placement a calendar block carries.
- [ ] [BUG] A calendar block gains a Library placement on load. `por este rio acima`, a Sep-22 day block tagged `#album` with three ref-valued properties, comes back from a load and serialize with an extra `*** [[id:…]]` line at the end of the Library. Reproduces headlessly, so it's in `load.ts`'s repair passes (likely resurrection or the tag-template broadcast). Settles after one pass. Found 2026-09-22.
- [ ] [BUG] `removePlacement` undo → redo → undo drifts: the undo recreates the placement with a fresh id, so the redo removes nothing. `reifyPlacementToWrapper` handles this by updating its command after redo; `removePlacement` and `convertToClone` don't. Found 2026-09-24.
- [ ] [FEATURE] Live reload: pick up edits made to the org file outside Aleph (Emacs, `git pull`) without a restart. The archived sketch targets the Rust backend; its gotchas still apply (watch the directory, ignore our own writes, reload in one transaction, debounce). Notes: `docs/archive/fixes-and-improvements.md:285–346`.
- [ ] [IMPROVEMENT] One SQLite index per workspace, so returning to a recent workspace skips the full rebuild and needs no relaunch. Notes: `docs/archive/fixes-and-improvements.md:267–283`.

### Tests & tooling

- [ ] [CHORE] Tier 3 editor tests for the blur-cleanup ladder, in `OutlineItem` and in a value's `RowGestures.onBlur`: an empty block is trashed; one with children, tags or other renderings is kept; a sole link becomes a clone. Needs a small `renderInOutliner` mock factory. Notes: `docs/archive/fixes-and-improvements.md:202`.
- [ ] [CHORE] Performance tests for the org → SQLite pipeline: parse, load and serialize at 1k and 5k blocks, and round-trip counts. The archived sketch targets Rust; its matrix applies to `packages/org`. Notes: `docs/archive/fixes-and-improvements.md:350–399`.

## Parked

Deferred on purpose, each with what would bring it back.

- [ ] [IMPROVEMENT] Virtualize the outliner. Trigger: thousands of Library items, or a slow first paint. Foundation first: DnD state out of per-row hooks, selection that survives unmount, a hoist morph whose source row isn't mounted. Notes: `docs/archive/fixes-and-improvements.md:198`.
- [ ] [IMPROVEMENT] Hoist animation: the title morphing from the row's position. Three attempts failed; the next starts by measuring the morph's first-frame transform. Notes: `docs/archive/fixes-and-improvements.md:39–58`.
