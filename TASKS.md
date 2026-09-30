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

Phase 1's queue, local single player, from [`docs/roadmap.md`](docs/roadmap.md) (set 2026-09-29). Each stage is one PR, planned in `docs/plans/` first.

1. **T7**, tag inheritance.
   - [ ] [FEATURE] A tag extends another and inherits its fields and template; the child's field wins on a name collision.
2. **T9**, tag-driven tasks.
   - [ ] [FEATURE] A tag turns its nodes into tasks, and the checkbox maps onto one of the tag's field values, the way Tana does it.
3. **X1**, export.
   - [ ] [FEATURE] Export any block or subtree to org, Markdown (Obsidian-flavoured), OPML and HTML (spec §15.2).
4. **S1–S4**, semantic search.
   - [ ] [QUESTION] Semantic search, before S1: ship the model in the installer or download it on first run; accept EmbeddingGemma's license (the Gemma Terms of Use); one hybrid search box or a separate semantic mode.
   - [ ] [CHORE] For you, any time before S1: 20–30 queries against your real graph, each with the node or nodes it should bring back. Portuguese, English, cross-language pairs, slang and idioms, and very short notes. S1's evaluation runs on them.
   - [ ] [FEATURE] Search by meaning: local embeddings, hybrid with keyword search, in Cmd+F (S3) and as a search-node criterion (S4).
5. **U3b**, the polish plan's deeper items left: row entrances and exits, undo showing what it changed, view transitions, collapse without the wait.
   - [ ] [QUESTION] The polish plan's question 2, before U3b: collapse on the first click at once, or keep the 250 ms wait. Question 5, the caret's shape, is the Styling item "Style the caret".

Alongside, at any point: the ledgers ([`architecture-audit.md`](docs/architecture-audit.md): R3, R4, R5, R6, R9, R12; [`design-system.md`](docs/design-system.md): D8, D10), A8 from the Electron port, and the open items below. Bugs and improvements below belong to phase 1; a `[FEATURE]` joins when you pick it.

After phase 1: the mobile companion (phase 2, six questions before M1), publishing and the first public release (phase 3), multiplayer (4) and the federation network (5), all in [`docs/roadmap.md`](docs/roadmap.md).

## Open

### Outliner

- [ ] [QUESTION] Undo, two questions left from the undo fixes ([`docs/plans/undo-gestures.md`](docs/plans/undo-gestures.md), "Left open"). Filed 2026-09-28.
  1. How small is a typing step? Today one visit to a row is one step, so everything typed there in one go undoes at once, corrections included. A Mac text field also starts a new step when the caret moves by a click or an arrow key, so an edit made elsewhere in the row undoes alone. Recommended: do the same, S. A pause or a switch from typing to deleting could start one too; the Mac doesn't.
  2. A field typed or picked into a tag's Fields undoes to the row as it was typed ("not", "age"), then to the empty row, then to nothing: three presses, faithful to what happened. Leaving the typed row after the first press binds it again, as leaving it would have before. Keep, or have the first press take the row too?
- [ ] [IMPROVEMENT] A mention's clone keeps the diamond with one place outside the Library. Your note, 2026-09-28: "Bruno" in today's node has a diamond bullet, and hoisting it lists no references. You assumed the Library placement, which you asked not to count, and suggested no diamond for a node with one place beside the Library. Push back if needed, and warn of pitfalls.
  Claude, 2026-09-28, filing: it isn't the Library placement, which the rule leaves out. Bruno's row in `showoff.org` is `[[ref:…][Bruno]]`, written by an @-mention, and D5 ([`docs/plans/library-home-clones.md`](docs/plans/library-home-clones.md), revised 2026-09-27) keeps a mention's clone a clone even as the only place: "a mention's clone stays a clone". That came from "Creating a node by @-mention places plain text" (archived 2026-09-28): without it, leaving the row turned the lone mention into the node's own row, and the pill became plain text. The pitfall is the same: without the diamond the row is the node, so its text renames Bruno and anything typed under it becomes Bruno's children, on every page that shows Bruno. The References panel lists nothing because it leaves out the Library and the place you hoisted from, and those are Bruno's only two. If the diamond reads wrong there, the question is what a lone mention should look like, since the row still behaves as a clone.
- [ ] [QUESTION] Should calendar year, month and day titles get the row's right-click menu? O4 left them out: they use the main sections' title style, and Calendar opens on Today.
- [ ] [QUESTION] Unintentional duplicates: auto-merge a duplicate that has no children? A cleanup routine you run?
- [ ] [FEATURE] Random node.
- [ ] [FEATURE] Stacking headings while scrolling a long outline, the way VS Code does for Markdown: as you scroll down, headings stick to the top under their parents and are replaced by their siblings. Design it together with the sticky breadcrumbs below; both claim the top of the view.
- [ ] [FEATURE] Sticky horizontal breadcrumbs at the top of every outline view, as in Tana. On load the trail runs up to the title's parent; once the title scrolls out of view, it joins the trail as the last level.
- [ ] [QUESTION] What starts the breadcrumb trail: a root label, an icon, an image? Raised with the sticky breadcrumbs above.
- [ ] [IMPROVEMENT] Highlight the path to the active row. Check <https://github.com/pengx17/logseq-plugin-bullet-threading> for a Logseq plugin that does this. Filed 2026-09-29.
  Claude, 2026-09-29, filing: the outline already draws a guide line under every expanded row (`.outline-item-children::before`, `outliner.css:456`), so this lights up the guide lines of the focused row's ancestors; the plugin also draws a curve from the line into each bullet on the path. Two things to settle in the plan. Each ancestor's whole line, which CSS does alone (`:has()` on the focused row), or only the stretch from the parent's bullet down to the child on the path, which needs a segment per row. And whether a selection of several rows shows a path. The highlight colour is a visual token, so it starts as a `design-system.md` entry; as ambient state it switches instantly or over `quick` (the polish plan's motion rule 6).
- [ ] [FEATURE] Honour the OS text expansion shortcuts and the spellchecking that work out of the box in other Electron apps. Four editors set `spellcheck=false` today, with no recorded reason.
- [ ] [FEATURE] Pills and links inside a note, counted as references like a row's. Left out of O6 by decision.
- [ ] [BUG] Undoing a Tab or a drop under a clone brings the place back as a reference placement (`[[ref:…]]`), where it was the node's own placement (`[[id:…]]`). The undo of a wrapper calls `convertToClone`, which always writes a reference; the command doesn't record which the place was. Found 2026-09-29 by U3a's drop test.
- [ ] [BUG] Shift+Enter and Cmd+Enter on a resting clone pill act as Enter: they make a sibling row, where a row makes a first child and cycles the checkbox. `PillWidget` ignores modifiers on Enter. Found 2026-09-29 by the spec audit, confirmed in the app.
- [x] [BUG] The `@` and `#` menus have no word boundary and never close on their own. Any `@` earlier in the row (an email address) reopens the mention menu at each keystroke after it, and while open it takes ↑, ↓ and Enter: Enter with no match creates a node from the rest of the line. The same for `#`. Found 2026-09-29 by the spec audit, read from the code.
  Your report, 2026-09-30: a pasted `https://oklch.com/#0.4559,…` link opened "+ Create #0 4559 0 1949 271 06 100", and neither Escape nor a click outside closed it.
  Status: done 2026-09-30, on the `tag-colours` branch. A trigger opens its menu only where a word starts (`lib/trigger-query.ts`): a `#` in a URL's fragment and an `@` in an email address are text. The tag menu closes at the first space after the name; a mention's query still spans words ("@Ana Martins"). A paste opens nothing. Leaving the row closes an open menu, which is what stuck your popover: Escape reaches the editor alone, so once the click outside had blurred the row nothing could close it. Enter with no match still creates from the query, now only while one is being typed.
- [ ] [BUG] An @-mention of an ancestor becomes a clone under its own descendant: `convertToClone` has no ancestor check, where moves refuse a cycle. The outline tolerates the cycle (the row renders collapsed), so nothing breaks visibly. Found 2026-09-29 by the spec audit, read from the code.
- [ ] [BUG] A place that became a local wrapper (children typed under a clone) stops looking like a clone: round bullet, plain inline link. Filing and the clone rule still count it as one of the node's places, and References lists it under "Mentioned in". D4's one clone rule, for look and behaviour, breaks there. Found 2026-09-29 by the spec audit, read from the code.
- [ ] [BUG] A pasted line with leading spaces shows them on screen and loses them after a reload, the Org rule the Enter fix of 2026-09-28 handled; and blank lines in a multi-line paste become empty rows that stay. Found 2026-09-29 by the spec audit, read from the code.
- [ ] [BUG] Copying a row that holds a pill loses the link: there is no copy handler, so the clipboard gets the label alone. Found 2026-09-29 by the spec audit, read from the code.
- [x] [BUG] A URL typed into a row stays plain text. It becomes a link (underlined, opens on Cmd-click) only once the row is drawn again: another section and back, or a relaunch. URLs are wrapped when a row's content is rendered (`renderEditorHtml`, `setEditorContent` in `lib/editor-dom.ts`), and typing goes into the editor directly, so nothing wraps it afterwards. Wrapping the row's text when the editor loses focus would leave the caret alone. Your screenshot, 2026-09-29, confirmed with a probe against the packaged app. You asked for the link as soon as the URL is done, with the caret still in the row, and a tooltip with the Cmd-click hint.
  Status: done 2026-09-29. A typed URL becomes a link when its word ends (a space, Enter, or leaving the row), a pasted one at once, in rows and in the page title (`syncAutoLinks`, `lib/editor-dom.ts`). Every link's tooltip reads "⌘-click to open". Checked in the packaged app: the caret stays put and the file keeps plain text.
- [ ] [IMPROVEMENT] Undo doesn't cover pinning and unpinning, graph positions, "Remove from this block" on a key in a block's Properties (a live path, `BlockPropertiesSection.tsx:143–150`, through the unrecorded `removeBlockProperty`), a pill's automatic rename, or choosing a tag's colour (2026-09-29). Found 2026-09-29 by the spec audit.
- [ ] [FEATURE] Rows on the clipboard: copy and cut of selected rows with their structure and links, a paste of Org or indented text that keeps its hierarchy (stars and indentation paste as text today), and a second Cmd+A that selects every row. Also Duplicate (Cmd+D), shown disabled in the row menu beside Complete. Found 2026-09-29 by the spec audit; all four were in Draft 18.
- [ ] [QUESTION] Deleting a row with children, alone or in a selection, asks nothing; one undo brings it all back. Draft 18 asked first. Keep undo as the safety net, or ask above some size? Found 2026-09-29 by the spec audit.
- [ ] [QUESTION] What the breadcrumbs mean. A hoist from a row or a References entry shows where you came from; a pill click, Cmd+. with no row, and a value with no place show where the node lives (its home path). Pick one meaning everywhere, or keep both by gesture? Found 2026-09-29 by the spec audit.
- [x] [BUG] Rows travelled across the outline when nothing had moved them. Back on Home, the rows below José Alves slid down as his children and Rafael's Properties arrived; a date link opened a day whose rows slid in from above as its header mounted; the Library's All/Orphans switch glided the one row both lists share from its old place to its new one. Your recordings `shifting1–3.mov`, 2026-09-29.
  Status: done 2026-09-29. Rows travel only in the commit of an edit (`useRowTravel`, each row's `layoutDependency`); the day header takes its full height before its blocks load. Measured on a copy of `showoff.org`: the three cases and typing move no row, while Tab, Shift+Tab, Cmd+Shift+↑/↓, Enter and Backspace still travel.
- [x] [BUG] Collapsing a hoisted search node's Search panel sent its result row and the References rows travelling on their own, over the References heading and at different speeds, where the panel's shrinking should push them. Your recording `drift4.mov`, 2026-09-29; the fix above had made every row travel on a collapse.
  Status: done 2026-09-29. A collapse lets no row travel. The Search, Properties and References disclosures now shrink and grow on the tween a row's children use (`CollapsibleBody`), so what sits below is pushed, and the References section travels as one piece with the rows above it.
- [ ] [IMPROVEMENT] Make the tags wrap below the text earlier on. Today the text area is allowed to get too small. Filed 2026-09-30.
- [ ] [IMPROVEMENT] Allow tagging from title via "#" and not only through the right-click menu. Filed 2026-09-30.
  Claude, 2026-09-30, filing: the hoisted title has a `#` menu of its own (`HoistTitle` in `Outliner.tsx`), so the first thing is to find where it fails.
- [ ] [IMPROVEMENT] Rows in a Properties table snap when an edit moves them, where they used to slide: the table fetches in an effect, a commit after the bump that carries the travel topic. A search node's results and a References list take the same path, read from the code. Landing those lists with the bump, as children lists do, would let them travel. Filed 2026-09-29.

### Properties & tags

- [ ] [IMPROVEMENT] Hide ref count from fields in property tables. Filed 2026-09-30.
  Claude, filing: the number beside a field's name is its definition's count of other places ("Referenced in 1 other place"), a decoration of the name's row; the table can drop it the way it drops the name's note.
  Miguel: remove it from the Schema→Tags outline as well
- [ ] [IMPROVEMENT] Add ref count (number of tagged items) to Tag list in Schema. Filed 2026-09-30.
- [ ] [IMPROVEMENT] Make the clone pill's fill match the node's tag (if it is tagged, of course). Filed 2026-09-30.
  Claude, 2026-09-30, filing: read as the tag chip's wash (`--tag-wash`, design-system D33), and for a node with several tags the blend its bullet takes.
- [x] [IMPROVEMENT] In properties tables, allow keyboard navigation from the field name to the value. Filed 2026-09-30.
  Status: done 2026-09-30. → and Tab on a field's name land at the start of its first value, or on the + row of an empty field, where typing starts one (`onNextCell`). Before, → reached a value only when one existed, skipped an empty field, and Tab went to the reference count.
  And back, as you asked the same day: ← at the start of any value, from the left of a value's pill, or from an empty field's + row, and Shift+Tab, select the field's name (`onPrevCell`).
- [x] [IMPROVEMENT] Property types: Text, Number, Date, Boolean and a new Search result, whose values are the nodes a search finds. URL, Image, File and Location go (formats belong to the renderer), and so does Values · Nodes tagged, whose clash with Type started this. Planned in [`docs/plans/property-types.md`](docs/plans/property-types.md), decided 2026-09-29.
  Status: done 2026-09-29. Type · Search result asks for a tag and writes the search under the definition; with no search, any node. Fixed options hold values only. A file with the old types or Nodes tagged loads into the new shape. Checked by unit tests and 18 e2e specs.
- [ ] [FEATURE] Default values and system variables in properties.
- [x] [FEATURE] Tag colours: each tag takes one of 12 curated, distinct colours that adapt to the chrome's tint, for looks and for legibility, shown on the tag and on the node's bullet. Plan it. (Merges the earlier "custom tag tint" entry.)
  Added 2026-09-27: a node with more than one tag tints its bullet with a blend of its tags' colours, keeping the lightness unchanged.
  Added 2026-09-29, from the Inbox: colour tagged nodes in the graph with their tag's colour, and draw each edge as a gradient from one node's colour to the other's.
  Status: done 2026-09-29, [`docs/plans/tag-colours.md`](docs/plans/tag-colours.md). Twelve named OKLCH hues at one lightness per theme (`:COLOR: teal` on the tag block), assigned in file order so the first twelve tags differ, chosen on a `◦ Colour` settings row on the tag. Shown on every tag chip, on a tagged row's bullet (several tags blend in oklab), and in the graph: discs and rings in the tag's colour, edges a gradient between their ends. Undo doesn't cover the choice (the undo item below).
- [ ] [QUESTION] Hand-made `Fields` rows, the two cases left from the item above. A row typed "Fields" inside a tag's Template stays template content ("Turn into Fields" does the promotion). A row typed "Fields" on a tag that already has Fields goes into Template, and its rows are copied onto tagged nodes. Refuse it, merge its rows into the existing Fields, or keep it as now?
- [ ] [FEATURE] Attach a file to any block, a property value included: dropped or picked, copied into an `assets/` folder beside the org file, written as an org link, and drawn as an image or a file chip. Replaces "Editors for `image`, `file` and `location` values" (2026-09-29): those types go ([`docs/plans/property-types.md`](docs/plans/property-types.md)), and a file is content, available in every block.
- [ ] [IMPROVEMENT] Locale-aware display of numbers in read-only views.
  Claude, 2026-09-28: no read-only view shows a number value today; every value cell is an editor. This needs a display form in cells that aren't focused, formatted for the OS locale, swapped for the raw form on focus, and the formatted text must never be saved. M. Worth it now?
- [ ] [QUESTION] When adding new (untagged) values to tag-scoped properties, Aleph automatically adds the expected tag. I like it, but find it slightly intrusive. Wouldn't it be better to show a "tag as #tag" button? Filed 2026-09-28.
  Claude, 2026-09-28: this reopens Q2 of [`docs/plans/tagged-reference-values.md`](docs/plans/tagged-reference-values.md) (2026-09-26), which chose to create the name as a tagged node. The trade-off: the property's options are the search for its tag, so a value left untagged is not among them. The next cell won't offer it, and the value doesn't meet the property's own scope. A button keeps that choice with you, at one more step per new value.
  Claude, 2026-09-29: still open under the new Search result type, where "+ New" gives the node the search's tag.
- [ ] [IMPROVEMENT] When a tag in use is deleted, the warning offers to replace it with another tag. Plan it: a replace is a merge, so it needs answers for nodes that already carry the other tag, for the fields the old tag bound, and for saved queries, which a rename rewrites and a delete leaves alone ([`docs/plans/tag-deletion.md`](docs/plans/tag-deletion.md)).
- [ ] [QUESTION] Ad-hoc keys. There's no gesture to give a block a key none of its tags binds, and search nodes query definitions only, so an ad-hoc key (one typed in Emacs, or left when a binding went) can't be searched; under "Match all" with a tag clause, even a field those blocks carry ad hoc can't be. Draft 18 had both. Add them, or record ad-hoc keys as leftovers only? Found 2026-09-29 by the spec audit.
- [ ] [QUESTION] Types on blocks. Draft 18 inferred a type from each block's content (a URL, a number, a date); nothing does now, `blocks.type` is always empty, and search has no type criterion. Bring it back, or drop it with the column? Found 2026-09-29 by the spec audit.
  Claude, 2026-09-29: the property types decision ([`docs/plans/property-types.md`](docs/plans/property-types.md)) puts formats like URLs in the renderer, which recognises them in any text. By that rule, dropping the column is the consistent answer.
- [x] [BUG] The "Pessoas" search node has 4 unlinked mentions, two of which come from the field called "pessoas". Fields must be excluded from the unlinked mention suggestions. Filed 2026-09-29.
  Status: done 2026-09-30, autopilot. Unlinked mentions leave out property definitions (`getUnlinkedMentions`, `placements.ts`); the field came in once per place it has, under Properties and as its binding in a tag's Fields, which was your two. Checked by `unlinked-mentions.test.ts`.

### Search

- [ ] [FEATURE] Clauses relative to the search node ("this node's parent", "the page this sits on"), so a search node in a tag template works on every tagged block.
- [ ] [IMPROVEMENT] Global search: fuzziness, weighting and grouping of results, and inserting a link from a result.
  Claude, 2026-09-29: semantic search's S3 (phase 1) takes this in, so global search is reworked once, there.
- [ ] [FEATURE] Global search finds text in notes, through an index of its own (the shared one would make "Link this" offer matches inside notes). Left out of O6 by decision.
- [x] [BUG] Search nodes on Home all show 1 reference each, but clicking one only shows its search configuration panel. Filed 2026-09-29.
  Claude, 2026-09-29, filing: all four are pinned in the sidebar, and the reference count counts pins, which References never lists (the item below). Likely the same cause; not checked in the app.
  Status: done 2026-09-30, autopilot. That was the cause: a pin counted as a place. Every reference count now takes out the placements References never lists, the Library entry and the pin (`batchUnlistedPlacements`, `placements.ts`), live and in row snapshots, search results and tag listings alike. Checked by `reference-count.test.ts`.
- [ ] [IMPROVEMENT] Places are counted three ways. The reference count counts pins that References never lists, so it can read "Referenced in 1 other place" over an empty list; the Shape criterion "is in more than one place" counts pins and trashed parents and leaves out stand-ins, the opposite of the clone rule on all three. Found 2026-09-29 by the spec audit, read from the code.
  Claude, 2026-09-30, autopilot: the reference count's half is done with the bug above. Left: the Shape criterion.

### Graph

- [ ] [IMPROVEMENT] Graph View: add a toggle for "Show tags" (off on first load). Filed 2026-09-30.
  Claude, 2026-09-30, filing: it hides the tag rings and their dashed edges, as "Show untagged" hides untagged blocks, by CSS with the layout untouched. With tags hidden, a tagged block linked to nothing else floats alone, held in place by an edge you can't see.
- [ ] [IMPROVEMENT] Count a node's children's links (one level deep) as the node's own: a link from a child very likely ties its parent to the destination. Assess the pitfalls first: a day node would link to everything written under it, a clone's links would be counted under each of its parents, and an edge would stop saying which block holds the link.
  Assessed 2026-09-27 on copies of the workspaces. `ACME.org` (599 nodes, 844 edges) gains 128 edges (+15%): 16 from calendar nodes, 9 counted again through clones, 53 from parents the graph doesn't show (the Library anchor alone, 7), and the busiest new hubs are container rows ("Notes": 7, "6. Stakeholders": 4). `showoff.org` (46 nodes, 44 edges) gains 15 (+34%), 7 of them from day nodes. So the three pitfalls are real, plus two more: anchors, and plain container rows turning into hubs. If you want it: off by default behind a panel toggle, leaving out anchors and calendar nodes, a clone's links counted once under its home placement, and only from children that aren't nodes of their own in the graph. Your call.

- [ ] [BUG] A block with no `:ID:` loses its saved graph position at every load (it gets a new UUID), and the orphaned position rows are never trimmed, though the migration's comment says they are. Found 2026-09-29 by the spec audit, read from the code.
  Claude, 2026-09-29: the first half is fixed with the row IDs above: every block keeps its ID, so its position survives a reload. Left: position rows for deleted blocks are never trimmed.

### Calendar & dates

- [ ] [FEATURE] Natural-language date input, auto-linked to the day node.
- [ ] [FEATURE] Calendar continuous scrolling mode. As an alternative to the paged view currently implemented, users will be able to choose to view their day nodes in one continuous "page". Previous/Next day should be kept along with jump to day (calendar picker), but sticky. Consider performance issues of loading a potentially gigantic number of days: virtualization may be needed, and lazy loading. Animating the jump to day, while ensuring near-immediate availability of previous and following days, is also important. Plan if you think it's warranted here. Filed 2026-09-28.
  Claude, 2026-09-28, filing: a plan, yes. It needs what the parked "Virtualize the outliner" item lists as its foundation (drag state out of per-row hooks, a selection that survives unmount, a hoist morph whose source row isn't mounted), and its sticky day controls claim the top of the view that the sticky breadcrumbs and stacking headings under Outliner claim too.
- [ ] [IMPROVEMENT] Date rendering: in the graph, day nodes are displayed with just the day number. I believe in some other places too, although i wasn't able to find them. Please make sure that day nodes' names appear in the same format everywhere (Friday, 25 September). Filed 2026-09-28.
  Claude, 2026-09-28, autopilot: the graph is done: day nodes read "Friday, 25 September" in their labels, tooltips and the graph's search, from one formatter now in `@aleph/shared`. Two other places found, both from one cause, left open: a day with a second placement (a pin in Favorites) shows "25" in global search and in the pinned sidebar. Those surfaces take the day's path from its "canonical" placement, and the rule (the Library first, then the oldest) meets a tie after every load, since the loader stamps every placement with the load time; here it picked Favorites. The day's one home is under Calendar (`services/calendar-blocks.ts`), so the rule should put that placement first. The rule is written out in eight queries (`placements.ts`, `blocks.ts`, `search.ts`), `pickCanonicalPlacement` among them, which is past this item's size and touches placement code, so it stopped there. The fix: one shared ordering fragment, with the calendar placement after the Library one.
- [ ] [IMPROVEMENT] Related to the previous item: when the date being referenced isn't in the current year, add it to the name (Friday, 25 September 2027). Filed 2026-09-28.
  Claude, 2026-09-28, filing: a date mention's label is written into the file as the link's text (`[[id:…][Saturday, 26 September]]`), and a label that depends on the current year changes meaning when the year turns: a stored "Friday, 25 September" from 2026 would need its year from 1 January 2027. So the year belongs on screen, added when the day's year isn't this one, with the stored label left as it is (Emacs keeps reading it), or in every stored label, always. Which one?
- [ ] [QUESTION] A date property's value still expands into the whole day under its bullet, the way a clone does. Should it stay a plain link, like a date @-mention?
- [ ] [QUESTION] Day clones made before 2026-09-25 stay clones (`showoff.org`: the `25` row in 26 September). Convert them to date links on load?
- [ ] [BUG] Today's node is chosen by the UTC date (`chronoToday`, commented "Keep it that way"), while its title, the Today button and search's `today` use local time, so near midnight they disagree. Found 2026-09-29 by the spec audit, read from the code.

### Sidebar

- [ ] [BUG] Cycling through the three sidebar sections makes their heights change slightly and shift up and down a few pixels. Filed 2026-09-29.
- [ ] [FEATURE] Reorder pinned nodes by dragging from anywhere on the item, animated live. The search clause rendering work is the reference.
  Looked at 2026-09-27, not built: the pinned tree draws its own rows (`PinnedNode`), the parallel renderer the audit files as R4, and CLAUDE.md §10 says to consolidate before building next to one. The move itself is ready (a pin is a placement under Favorites, and `recordMovePlacement` undoes it). Two ways: R4 first, so the rows are `OutlineItem`s and drag comes with them; or drag on `PinnedNode` now, knowing R4 redoes it. Your call.

### App & settings

- [ ] [IMPROVEMENT] Add Cmd+<1|2|3> as shortcuts for the different sections of the app.
  Claude, 2026-09-29, filing: read as the sidebar's order, Home, Calendar and Graph. Nothing binds Cmd+digit today. The Library and Schema open from the profile menu; Cmd+4 and Cmd+5 would reach them the same way, if you want them.
- [ ] [FEATURE] Settings pane, with a sidebar of sections that leaves room for later additions. Start with Appearance: theme (dark / light / auto) and accent colour. The theme switch lives in the profile menu today and moves here. Suggest and plan other settings that are easy and relevant at this phase.
- [ ] [FEATURE] UI translation, starting with Portuguese (PT) and French, built so another language is a data change. Chosen in the settings pane.
- [ ] [IMPROVEMENT] The window's size and position aren't remembered; it opens at 1200 × 800 every time. Found 2026-09-29 by the spec audit.

### Styling

- [ ] [IMPROVEMENT] Style the caret: 3px wide, fully rounded corners, accent colour. Filed 2026-09-28.
  Claude, 2026-09-28: this changes the caret recommendation in [`docs/plans/ui-polish.md`](docs/plans/ui-polish.md) §3. The accent colour is `caret-color` on the native caret, like the pulse above. Width and rounded ends are beyond it: Chromium 152 offers `caret-shape` (bar, block, underscore), none with a width. A 3px rounded caret has to be drawn (option B there, M–L), with the risks the plan lists. Question 5 in the plan.
  Claude, 2026-09-28: the accent colour is in, with the pulse above. The width and the rounded ends wait on the plan's question 5.
  Your note, 2026-09-28: you said regarding the caret styling (3px wide, round corners) that those can't trivially be changed, but I see that it already happens around pills (minus the round corners). Can't we reuse some of that, round them, and finally make sure the carets match? Read as the answer to question 5: the shape still matters, so B.
  Claude, 2026-09-28: the pill's look carries over: width, rounded ends, the breath's tokens. Its placement doesn't. The pill caret is an inline bar in the widget's own layout, placed by the browser beside the pill; a caret in text goes wherever the selection is, so a drawn one is placed from the selection's box on every change, which is B's cost. Tonight's ↑/↓ work already measures that box (`lib/caret-lines.ts`, by the character after the caret, so it agrees with itself at a wrap), which takes part of B's risk. Left: the end of a wrapped line after Cmd+→, which is the same offset as the next line's start (drawn by that rule, the caret would drop a line); IME composition; a text selection, which shows no caret; scroll and zoom. Revised to M, as its own U3 item, with one caret component drawn by both the text and the pill so the two match.
- [ ] [IMPROVEMENT] UI polish: add Apple-like glass transparency and blur effects to every popup, popover, picker, etc. Filed 2026-09-28.
  Claude, 2026-09-28, filing: every overlay paints through one primitive, `.overlay-surface` (design-system D15), so this is one change, and it starts there as a D entry: a material is a visual token. The trade-off to settle: legibility of small menu text over a busy outline, which is why macOS menus blur heavily and tint. It sits with Part 5 (`docs/plans/ui-polish.md`), whose inventory lists the overlays.
- [ ] [FEATURE] Allow the user to choose a different subtle tint for the app's chrome (currently blue), picked with hue and saturation sliders. Aleph sets the lightness, and probably derives the accent colour too. Plan if needed.

### Org file & data integrity

- [ ] [QUESTION] Should a property value keep children? Found 2026-09-28 with the item above. Two shapes: (a) write them, under the block that holds the value, in a heading the loader knows by `:KIND: value`, beside the drawer line that keeps the value (O5's decision stands; CLAUDE.md's reserved kinds gain `value`; a value several blocks point at needs a rule for where its heading goes); (b) keep the refusal. `docs/plans/o5-value-serialization.md` has the drawer decision; `property-value-fold.md` turned down values as child headings; in (a) the value stays on its drawer line.
- [ ] [FEATURE] Live reload: pick up edits made to the org file outside Aleph (Emacs, `git pull`) without a restart. The archived sketch targets the Rust backend; its gotchas still apply (watch the directory, ignore our own writes, reload in one transaction, debounce). Notes: `docs/archive/fixes-and-improvements.md:285–346`.
- [ ] [IMPROVEMENT] One SQLite index per workspace, so returning to a recent workspace skips the full rebuild and needs no relaunch. Notes: `docs/archive/fixes-and-improvements.md:267–283`.
  Claude, 2026-09-28: the loader rebuilds the whole index from the org file at every launch (`org-sync/load.ts`), so keeping one index per workspace saves nothing on return until the loader can catch up on what changed, which is the larger piece of work. The switch without a relaunch stands alone and needs no per-workspace index: close the current context, open the other file into the one index, reload the renderer. S–M. Want that part on its own?
The smaller Emacs fixes from the same doc (changes 5–8), filed 2026-09-28 as one item and split into four by the backlog autopilot the same day. Each changes a few lines of the file once.

- [ ] [IMPROVEMENT] A user property key that matches one of Org's or Aleph's reserved names, in any case, takes the `slug@…` form (change 7).
  Claude, 2026-09-28, autopilot: in `ACME.org` this rewrites 15 lines. Your `priority`, `deadline` and `file` properties match Org's special properties (Emacs's `org-entry-get` returns Org's value for them, not yours), so each `:priority: …` line would become `:priority@1a2b3c4d: …`: right for Emacs, harder to read everywhere else. The doc also leaves open which of Org's names count (its special properties, or also `CATEGORY`, `EFFORT` and the other keys Org gives meaning). Worth the hashed keys, and with which list?
- [ ] [QUESTION] Emacs, the decisions in `docs/plans/emacs-org-file.md`: the Library layout; `:CREATED:` in local time (a whole-file diff); datetree names for the calendar (`2026-09-24 Thursday`), so `org-capture` can file into it; keeping any `:ID:` read from the file (serves links from other files, conflicts with the lazy-ID rule); `:key+:` for a property's later values; Org's one-space rule before tags; a scheme of Aleph's own for `ref:`, if you use org-ref.
  Claude, 2026-09-29: two are settled by the row IDs (`docs/plans/row-ids-and-times.md`): `:CREATED:` is in local time, and every `:ID:` read from the file is kept, since every row has one now.
- [ ] [FEATURE] Import from Obsidian, Tana, Workflowy and Notion. Filed 2026-09-27. The spec plans exports to Markdown and OPML (§15.2) and an Obsidian vault (§15.3, post-MVP); import is the reverse, and each source needs its own reader into the org file.
- [ ] [QUESTION] Trash past the session. A trashed block leaves the file within a second and is gone at the next launch; undo is the only recovery, and there's no Trash view (`listTrash` is wired to IPC and unused). Keep it so, or keep trashed blocks recoverable, with a Trash view? Found 2026-09-29 by the spec audit.
- [ ] [CHORE] Three writers produce invalid fractional keys: V5's `a${i}`, the legacy `:SCHEMA_KEYS:` loader, and the resurrection pass's `z${uuid.slice(0,4)}` (`load.ts:1039`). `positionAfterLast` falls back to a sibling count when the library rejects one. Found 2026-09-29 by the spec audit, read from the code.

### Tests & tooling

- [ ] [CHORE] `org/uniorg-crosscheck.test.ts` fails on `ACME.org`, before any change of 2026-09-28's: heading 1246 is `isto   :nova-etiqueta:`, and Org reads no `-` in a tag, so uniorg keeps it in the title where Aleph reads a tag. The file was last saved 2026-09-25, before the load pass that renames `-` names to `_`; opening `ACME.org` once in Aleph rewrites it and the test passes. Found 2026-09-28 by the backlog autopilot.
- [ ] [CHORE] Upgrade Vite to 6 or 7, and Vitest with it. electron-vite 5 imports a Vite 6+ type that Vite 5.4 doesn't export, so its build options type as unknown. Deferred out of the Electron port into A4, and still on Vite 5 (`packages/desktop/package.json`). Moved here from the roadmap 2026-09-29.
- [ ] [CHORE] Tauri and Supabase leftovers: `packages/desktop/vite.config.ts` (the `TAURI_` env prefix, port 1420, `chrome105`), still used by the package's `build` and `dev` scripts; `shared/types/commands.ts` ("mirrors Rust structs", no importers); empty `src-tauri/` folders on disk; `docker-compose.yml` building a Dockerfile that doesn't exist, with Supabase variables; the API's config requiring Supabase env, its Bearer-token stub, and `.env.example`. The API's part goes with phase 3's N3. Found 2026-09-29 by the spec audit.
- [ ] [CHORE] Code with no caller (CLAUDE.md, "No Orphaned Code"): the `aleph:toggle_maximize` channel; the `listTrash` and `getBacklinks` IPC; the value-row paths in `useOutlinerDnD`, unreachable since value rows can't be dragged. Found 2026-09-29 by the spec audit.
- [ ] [CHORE] Stale comments and plan text: `canvasHooks.ts:92` (a Cmd+click on a bullet "navigates"; it folds), `load.ts:348` (`:SCHEMA:` "current encoding"), the REAL→TEXT note on `V3_MIGRATION` in `schema.ts` (it was V2), `useEditLinkLabel.ts` (brackets "dropped"; they're kept), `o6-block-notes.md` D2 (a note by Shift+Enter; it's Alt+Enter), `ui-polish.md` (undo's caret "goes to the end, never back"). `SCHEMA_VERSION` stopped at 16 while migrations went on to V25. Found 2026-09-29 by the spec audit.

## Parked

Deferred on purpose, each with what would bring it back.

- [ ] [FEATURE] Date becomes Datetime: date, time, or both. The open question from Part 1 Stage 1: a new `datetime` type, or a flag on `date`. The recommendation on file is a flag.
  Parked 2026-09-29: Date stays a day for now ([`docs/plans/property-types.md`](docs/plans/property-types.md)). Brings it back: something that needs a time of day, such as reminders or calendar sync.
- [ ] [FEATURE] T8, table view in search nodes: a search node scoped to one tag shows its results as a table, the tag's fields as columns, cells editable in place, sort by column, a row added at the bottom. Parked 2026-09-29: it needs more planning than it's worth now, and it isn't a priority. Your comment: "i will want other views eventually, even besides table. but they will be applicable everywhere in the outline, not just search nodes." So it comes back as views for any part of the outline, the table one of them, a larger stage than T8. Brings it back: your call, when those views become a priority. The old write-up is in `docs/archive/roadmap-shipped.md`.

- [ ] [FEATURE] Part 1 Stage 5, inverse relations: a node that property values point at shows what points at it, under a name (Lardo, the `company` of several `#pessoa`, shows "People: …"), for any property that points at nodes. Today they sit in the References panel as "Appears as company". Parked 2026-09-27. Two shapes were on the table: a live search node ("company is this node") in the Template of the pointed-at nodes' tag, Tana's way, size M, which needs a "this node" clause and templates that copy a search node's query; or a named section under Properties, set as `:INVERSE: People` on the definition, size S, unfiltered. Brings it back: choosing a shape.

- [ ] [BUG] macOS Mission Control: the window renders correctly at first, but dragged to another Desktop space it turns blank (invisible, transparent), with only its shadow showing.
  Claude, 2026-09-28, read from the code (reproducing it needs a drag in Mission Control): the window is transparent under a `sidebar` vibrancy (design-system D17). Chromium stops producing frames for a window macOS reports as covered, and a transparent window with no frame shows only its shadow, which matches. Two candidate fixes: keep painting covered windows (the `disable-backgrounding-occluded-windows` switch, a battery cost while covered), or repaint when the window is shown or focused again (`webContents.invalidate()`, free, and it may miss a window that comes back without focus). Either needs you to try the drag.
  Parked 2026-09-28: you can't reproduce it any more, and nothing was changed for it. Brings it back: the blank window again; the two fixes above are ready to try.

- [ ] [IMPROVEMENT] Virtualize the outliner. Trigger: thousands of Library items, or a slow first paint. Foundation first: DnD state out of per-row hooks, selection that survives unmount, a hoist morph whose source row isn't mounted. Notes: `docs/archive/fixes-and-improvements.md:198`.
