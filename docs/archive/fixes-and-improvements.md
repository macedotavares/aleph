- [x] in the focused block UI, hide ids from links  and show only `[[label]]`
- [x] clicking a tag’s bullet in the tags screen immediately hoists it. That’s inconsistent.
- [x] remove emoji from property keys
- [x] when hoisting a block and clicking the placeholder text “click to start writing”, the focus is lost and I need to click the empty space again in order to star typing
- [x] i am able to add children to the calendar root, years and months. i am not supposed to — only days can hold user content.
- [x] The Tags and Properties sections are titled “Library” and show the same content. Content added there appears under the Library heading in the org file. The “Library” section  has no title, but the displays the correct content (the one that shouldn’t appear in Tags and Properties.)
- [x] when a block reference is the only content of a block, make that a clone of the referenced block. According to the spec, that means that a “canonical” block is created in the library, and both the referenced block and the one that only contains that reference become true clones of the one in the library. Clones have a distinct bullet icon: a diamond (a small square rotated 45 degrees.) optically the same size as the default round bullet. 
- [x] the UI should treat the properties table as a child of the block it belongs to. So:
	- [x] properties are only shown when the block is hoisted or expanded.
	- [x] collapsed blocks with properties should have the differentiated bullet that’s already used to signal hidden children.
- [x] place breadcrumbs *above* the title
- [x] remove # from tag name. Keep it only in the tag pill as a UI marker.
- [x] persist expanded/collapsed state of blocks
- [x] don’t add org property drawers to blocks until it’s necessary, e.g. when a block is linked and needs an ID.
- [x] implement consistent “backlinks” blocks across all views. Make the lists of backlinks visually and functionally similar to the outliner. Show results collapsed by default.
	- [x] blocks show which other blocks link to them
	- [x] clones show other clone instances
	- [x] tags show which blocks are tagged with them
	- [x] properties show which tags use them
- [ ] Use notes as block descriptions, like Workflowy’s “Add Note” or Tana’s “Add Description”. Org file implementation is plain body text under the node heading. Especially useful to add instructions and context to configuration nodes. These notes appear under the node’s main text, in considerably smaller font-size (12px?) and subdued color; always visible, regardless of collapsed state.
	- [ ] descriptions are added via shortcut (e.g. Shift+Enter) or contextual menu.
- [x] bug: when collapsing a properties block under a referenced node (backlinks block), all other properties blocks collapse as well.
	- [x] related change: make all referenced nodes in backlinks collapsed by default when displaying the list.
- [x] allow editing a node’s text when hoisted.
- [x] change the icon of the app. Use ./icon.png
- [x] make the default bullet smaller. From ~8px to 6px
- [x] make the sidebar prettier and more modern. Use macOS’ Finder as reference.
- [x] ellipsis button that appears on hover next to nodes is transparent and lets the line show through. give it a white opaque background
- [x] empty nodes inside value fields aren’t getting deleted automatically on blur.
- [x] Moving blocks with Cmd+shift+arrow
	- currently, moving a block up and down ignores its original nesting level, progressively promoting it until it’s at the root. Subsequent moving makes it jump over siblings. I want to mimic Workflowy’s behaviour: blocks can only move if they’re able to maintain their current nesting level.
- [x] increase font size to 16px
	- [x] make sure bullets still align
	- [x] adjust line height accordingly
- [x] allow tagging of hoisted blocks, either via menu or # shortcut
	- [x] additionally, show the tag next to the title of hoisted blocks as well
- [x] fix: empty unlinked mentions blocks appear by default and disappear when user tries to expand them.
- [x] when a cloned node is hoisted, include other clones of the same node i the references section.
- [ ] enter plan mode: let’s introduce meaningful transition animations that make events and flows clearer to the user. For example: 1) when hoisting a node, make it move from its initial position in the tree to the title position while animating size and font weight change. 2) when expanding or collapsing a node, make its contents animate in and out of the parent. Again, these are just examples. Explore all the opportunities to introduce some delight via micro-animations. Consider using an animation library. Everything must feel fluid, polished and modern.
	- Current state: expand/collapse animates (height + opacity in `BlockRowShell`); Tab indent / Shift+Tab dedent slide the row between parents on its `layoutId` morph alone, with the parent's children container appearing and leaving silently (the container's presence animation is gated on collapse, and the `aleph-expand` CSS entrance is scoped to the containers motion doesn't drive); hoist title fades in/out (`HoistTitle` wrapped in `AnimatePresence` with `popLayout`). Foundation: `motion` package installed, `MotionConfig reducedMotion="user"` in `main.tsx`, motion timing tokens in `lib/motion.ts` + CSS variables in `styles/global.css` with `prefers-reduced-motion` override.
	- [ ] hoist FLIP (text morph from row position to title position) deferred — third attempt.
		- What's already in place from this attempt (kept on `main`):
			- `BlockTitleText` wrapper around the row's contentEditable AND the title's contentEditable. Tags are siblings outside it, so tag reflow can't perturb the morph.
			- `getChildren` (and the search-results query) eagerly load tags via `GROUP_CONCAT`, so rows arrive tagged at first paint — kills the (b) "stretch then compress" regression at the source.
			- `useTags(blockId, initialTags?)` accepts the seeded list and skips the initial fetch when provided.
			- `useChildren` tags items by their parentId so a render where the prop just changed doesn't leak the previous parent's children for one frame (this was causing duplicate rows during the morph).
			- Hoist + un-hoist callbacks prefetch the destination's children and stash via `setChildrenOverride` before flipping `hoistedBlockId`, so source unmount and destination mount land in the same React commit.
			- `morphSourceId` state on `OutlinerWithHoisting` carries the hoist source's `placement.id`. Title and the source row share `layoutId={`hoist:${placement.id}`}` — keyed on placement (not blockId), so clones / cycle copies / search-result rows of the same block don't collide. `morphSourceId` clears 600ms after navigation.
			- `BlockTitleText` uses `layout="position"`, not full `layout`, to avoid `transform: scale` stretching glyphs across the font-size boundary.
		- What's still wrong: on hoist, the title still appears to fly in from somewhere off — user described it as "top right". Mexico-clone duplicate is fixed; the title-source-bbox issue isn't. Three diagnose-and-fix rounds in this session didn't land it.
		- Next attempt should START by collecting data — don't guess. Specifically, on a hoist click, capture the `transform` style on the `.hoist-title-morph` div at frame 0 of the animation. The translate(x, y) value tells you exactly which bbox motion captured as the source. Working hypotheses to test against that data:
			1. Motion is connecting to the *previous* `HoistTitle` (the one for the previously-hoisted block) instead of to the source row, despite our intent that it connect via `morphSourceId`. Check whether old and new `HoistTitle` instances share a layoutId via React reconciliation across the `key={hoistedBlockId}` change.
			2. The DOM-query for `sourcePlacement` (`document.querySelector('[data-row-block-id=…][data-placement-id]')`) is returning a row that isn't the one the user clicked — e.g. the FIRST match in document order, which on a clone could be a different placement than the user actually saw the bullet of.
			3. Motion's bbox capture happens before our `setChildrenOverride` lands, so by the time the source row unmounts its layoutId-tagged element has already been rendered to a stale parent.
		- Alternative architectures to consider if the layoutId path keeps fighting back:
			- Custom FLIP: capture the source row's `getBoundingClientRect()` at click time, store with the morph state, then in `HoistTitle` use motion's `initial={{ x, y, scaleX, scaleY }}` / `animate={{ x:0, y:0, scaleX:1, scaleY:1 }}` derived from that snapshot. No `layoutId` involved.
			- Render the morph as an OVERLAY: a position-fixed motion element on top of the page that owns the animation; the underlying title and row both get their own opacity transitions to hide them while the overlay flies.
			- Drop the morph entirely on hoist (just fade the title in) and only do FLIP on un-hoist where the destination is more obviously known (the row in the prefetched children list).
- [x] Add a global search modal. Start with a basic search triggered by Cmd+F that has auto-suggestions and allows user to open a result.
	- [x] disable auto-correct suggestions
	- [ ] later: discuss fuzziness, weighing, prioritisation, and grouping of results. Allow link insertion from there.
	- [x] show breadcrumbs over results
- [x] Plan: make better use of main window’s app bar.
	- [x] move sidebar show/hide button there
	- [x] move navigation arrows there
	- [x] add a placeholder user profile/settings menu on the right side
	- [x] remove the app name
	- [x] swap sidebar left-chevron for a proper sidebar icon. If available, use different versions of the icon according to sidebar state.
- [x] Day nodes should only be created once they’re needed, i.e. once content is added or links are made to them. 
- [ ] improve date handling. Natural language input and auto-link to day node. Add mentions section to day pages (same as other hoisted nodes)
- [x] remove vertical line from the left of properties block (it’s not needed because the properties table has its own outlines.)
- [x] bugs: 1. I can’t see “Jorge Luis Boorges” in the Library, but that’s where the breadcrumbs in the corresponding page tell me the node is. 2. if I’m in “Jorge Luis Borges” and I hoist “Ficções” from the references, I get duplicate breadcrumbs — Root>Library>Root. 3. Hoisting “Invisible Cities” shows “Home” as the root of the breadcrumbs. “Home” should never be exposed. Nor “Root”.
- [x] add a “+” bullet at the end of lists as a clearer affordance, and so that the user doesn’t need to click the end of the last bullet and press enter in order to create a new node. Apply this logic everywhere (e.g. also inside value fields, replacing “empty” node)
- [x] Undo is broken in multiple ways. Enter plan mode, write debugging code and ask me for assistance if needed.
- [x] increase spacing between nodes, so that we have at least 2px between their bounding boxes.

- [x] Marcus rivera appears as “cloned in” “Recipe sharing feature” but it isn’t
- [x] make properties more human-readable
- [x] fix: nodes in Value fields have clone bullet icons. I understand that this is because everything we enter in there is going to be automatically cloned in the Library. I don’t want that anymore. Nodes in value fields are to be treated like in a regular outline. Users can still create clones or mentions if they want to. It’s just not default. This is yet another instance of bringing the outliner UI components closer in their behaviour. Push back or ask for clarification if needed.
- [x] Selection doesn’t work inside value fields.
- [ ] orphan value blocks with pill-content (mixed text + pill) won't preserve the pill across an app restart. The org file only encodes the [[id:VALUE][label]] reference — the orphan block has no separate heading to carry the pill source — so on reload the resurrect pass rebuilds the value with content = label (plain text), and the pill is gone. Three options:
	- **Decided 2026-08-27**: promote mixed text+pill content only; sole-link values unchanged. Scheduled as roadmap Stage O5.
	1. Accept it — most uses of pills in values will be sole-link, which my rebind logic already handles correctly.
	2. Auto-promote: when a value block's content contains a pill, give it a Library placement so its content survives serialization.
	3. Pretend it doesn't matter for now and revisit if it bites you.
- [x] add shortcuts for
	- [x] expand/collapse node
	- [x] expand/collapse all
	- [x] progressive expansion/collapse (change level across all nodes in view)
- [x] make nodes in value fields appear collapsed by default
- [x] fix/change: some value fields have a “+” empty state below the values present there; some don’t. Let’s simplify these fields and remove the button from them. Keep them in the main outline.
- [x] references section for properties is too different. Make it use the same component as everything else (outline-based instead of inline “#tagname)
- [x] in regular outline, pressing backspace in an empty node correctly moves the cursor to the end of the node above; in value fields, it goes to the start.
- [x] bug: a value picked from Options (Mike's `gender: female`) couldn't be corrected from the keyboard — Backspace and Cmd+Backspace did nothing, only the context menu worked. (✅ 2026-09-25) A value whose block also lives elsewhere rests as a `PillWidget`, and the widget was wired to the tree's handlers, which all no-op on a row with no placement. Now every pill takes the row's own gestures, and the same pass fixed what else went through that gap:
	- Backspace twice, or Cmd+Backspace from any caret slot, removes the value; the caret moves to the value before it (else after it). Cmd+Backspace on a tree clone pill now detaches from a caret slot too.
	- Enter beside a pill value adds a sibling value; Cmd+Shift+↑/↓ reorders the field, and moves a tree clone pill.
	- Reordering values failed in the backend on any swap (`UNIQUE (property_id, position)` checked row by row), which also broke Enter in the middle of a multi-value field. Now written in two phases.
	- Typing beside a pill value made a Library wrapper per keystroke and never showed the text — the wrapper had two renderings, came back as a pill, and the next key reified again. The wrapper is now an orphan like every value block, and keys typed while it is created are held and typed into it. The text + pill survives until a restart; persisting it is [81], Stage O5.
	- Removing a field's last value hands the caret to the field's + row, which draws a caret: Enter or a typed character starts the replacement, Backspace does nothing, ↑/↓ move on. The row above is the key pill, where one more Backspace took the property off the block.
	- Options and saved values filter on what is typed again. The fold of value rows into `OutlineItem` (`e856fdb`) had dropped the live text, so the list filtered on the text the value had when it mounted.
	- An empty field's + row spans the cell, so its hover wash does too.
	- The removed-field tray (`+ Gender`) is a bare chip row: no floating card, chips on the table's left edge, 8px from the label and from the table. Closes the tray half of design-system D16.
- [x] allow creation of node by selecting text and using the “@“ shortcut
- [x] visual graph. Check spec.md (## 12. Visual Graph) for details. It’s marked as post-map, but I’d really like to build that if it doesn’t take too long using claude code.
- [x] search nodes
- [x] pin favorites to the sidebar
- [x] upon clicking the tags> breadcrumb, I’m taken to the properties section. Can’t reproduce predictably.
- [x] bug: faulty breadcrumb navigation. Steps to reproduce:hoist “Friday, 9 January”click “Calendar” in the breadcrumbs~we’re taken to TOday’s node. Wrong.~click “Calendar” again~jumps to the calendar root as expected.
- [x] Add dark mode option (under user avatar menu)
- [x] change: in each outline view, there should be only one “+” (new node affordance button); subsequent levels shouldn’t bet have it. This will reduce clutter and save space.
- [x] nudge the user avatar ~8px to the right
- [x] improve display of property names. capitalisation: either preserve user input or make all caps if that’s unfeasible; spaces: if spaces aren’t allowed in org-mode, keep the added hyphens there, but display spaces as user intended in the UI.
- [x] allow drag&drop in the outline. Both for moving up/down and re-nesting under a new parent. Take special care to make it good-looking, elegant and fluid. Take cues from workflowy, tana or even other unrelated apps that do it well.
- [ ] allow customisation of tag tint (affecting tag itself and node bullet)
- [x] create right-click contextual menu component.
	- [x] first use: replace the “…” that appears on hover to the left of every node in normal outline.
		- [x] activate it for *EVERY* node *EVERYWHERE*
- [x] check reason why I can’t add more than one role or company
- [x] BUG: I created a link to a non-existing node (“this”) and it appeared in the library as expected. Then I deleted it. It disappeared from the library, but it’s still accessible through the “testing this” node that links to it.
- [x] add a graph controls collapsible card to the top right of the screen. Choose an expressive and useful set of controls, but don’t overwhelm the user.
- [x] graph view: remove colouring from node and tag circles. When hovering a circle, highlight it, and all the nodes connected to it (along with the edges), with the accent color.
- [x] prepend “Today, ” to the title of today’s node
- [x] clones and nodes with children should not be deleted automatically when blank.
- [x] when editing clones, show a small warning label along with the cursor and above the text being edited, saying “editing in X places” for a few seconds.
- [x] show reference count next to clones
- [x] when a node only exists as a value and it’s hoisted, show breadcrumbs up to its parent node *AND* property name. Property name is not clickable.
- [x] bug: selecting a clone selects all instances in the view.
- [x] bug: Mexico shows 1 in reference count, despite its references sections showing that it’s actually cloned in Library>Countries and appearing as “country” in four different property fields. 
- [x] reference count of “caldo verde” should be 3, but none appears. 
- [x] show “today” button at every level of the calendar (calendar root, year, month). Same layout as in Today node, just without the other two buttons
- [x] whenever a day node appears in a references block (or anywhere else, for that matter), show its name in the format "Friday, 1 May" instead of just "1".
- [x] Workspace picker: allow Load / Create
- [x] add calendar picker alongside “today” button on “previous day|today|next day” button group
- [x] tags and reference counts are misaligned
- [x] “link this” button in unlinked mentions section is misaligned (half-outside the node’s bounding box)
- [x] add “move to…” to contextual menu. Triggers a pop-over with search (clicking a result sends the node there) and a few default destination nodes (today, library).
- [x] Allow batch operation when multiple nodes are selected.
	- [x] delete, move, indent, outdent, etc.
- [x] allow batch tagging via shortcut or context menu.
- [ ] must we store search queries as json? Doesn’t org-mode have its own search capabilities and syntax? What’s keeping us from leveraging that?
	- **Decided 2026-08-27**: keep JSON, but store the property key instead of the propertyId UUID. Org-native match syntax can't express `matches text` / `links to`. Scheduled as roadmap Stage O2.
- [ ] 
- [x] search: when match mode is “All”, available filtering criteria should always be consistent with filters already in place. For instance, if I select “IS tag album”, it doesn’t make much sense to then be able to add “IS Serves 24”.
- [x] bug: when opening the references panel for “Cinematic Portuguesa” in the library, the “bookmarks” node travels from its original place at the root of the library and into the references list (inside the panel)
	- [x] probably related: when expanding “All the Albuns” in the library, “In Rainbows” travels from its place in the Library and into the search results.
	- [x] allow nesting under clones
	- [x] change library icon.
	- [x] Tags: change sidebar icon to actual tag; replace “#” in tag pills with the same tag icon used in the sidebar. When hovering the tag, replace the tag icon with the “remove” button. Keep shortcut to tag in the label.
	- [x] when turning a search block into a regular node, keep search results as children
	- [x] make sure favourite nodes in the sidebar have their text updated when changed elsewhere
	- [x] align title block to the left, along with breadcrumb and bullet icons. Applicable to calendar nodes, tags and  properties.
	- [x] right-clicking on top of a node’s text (or a sidebar item) will set a text selection. i believe we fixed this previously but for some reason the problem came back. Additionally, let’s disable the browser engine’s default right-click menu, so that only app-specific menus exist.
	- [x] Add a secondary button inside the Calendar sidebar item. Align it to the right and make it icon-only. When clicked, it will take the user to the Today node.
	- [x] when nothing is focused and the user inputs a shortcut (expand, collapse, etc) focus on the topmost node and work from there.
	- [x] rubber band effect when hitting scroll limits: make sidebar and top app bar remain fixed and immune to that motion.
	- [x] use filled icon style in active sidebar items
	- [x] progressive expansion shortcut (Cmd+right) doesn’t work when collapsed nodes are further down the page (and thus out of view)
	- [x] progressive expansion crashes after a couple of levels when in the library. Assuming this is an issue caused by the massive amount of nodes displayed, help me plan the mitigation method.
	- [x] search nodes that are pinned in the side bar should display results (but not query config) when expanded.
	- [x] sidebar items: remove hover state. Make selected bg lighter.
	- [x] When a link pill pointing to a childless node (“Hugo Matos”, for example) is expanded in place via Alt+Click, the bullet inside the panel is clickable and oscillates between the expanded and collapsed icons, as if it had children.
	- [x] allow editing the link labels
	- [x] fix/change drag and drop behaviour
		- [x] make sure the blue line previewing the drop place aligns with the bullets of the actual target siblings. Currently, if I start dragging a node and move strictly upwards, the placement indicator (and actual drop target) is *inside* the node above.
		- [x] dropping inside collapsed nodes should be done by dropping *on top* of target node, and clearly highlighting the target node to signal that *it* is the target. Afterwards, expand the target node, and make sure the dropped node is in view, scrolling there if necessary.
		- [x] when dropping (nesting) somewhere inside expanded nodes, regardless of level relative to the current root, make sure the target placement indicator, the blue line, is cleanly aligned with the target siblings.
		- [x] popup calendar: mark days according to the amount of content inside of them (based on direct child count). Use a dot under the number, and make the dot darker the more content there is inside. Make sure the minimum amount (1 child) is still visible, and grow from there.
		- [x] popup calendar isn’t using the same font as the rest of the app.
		- [ ] style tooltips
		- [ ] Tagging automatically clones to the library, but deleting tagged instances from everywhere *but* the library doesn’t automatically remove it from there. This is an asymmetry that may surprise, confuse and frustrate users.
			- **Decided 2026-08-27**: keep the Library copy (deletion stays explicit, per the tag precedent); surface it as orphaned instead. Scheduled as roadmap Stage O7.
			- Discuss and plan: consider auto-deleting nodes from the library when there are no clones left. Ask for confirmation?
		- [ ] a row holding a long link pill and several tags squeezes its text into a narrow column, a word or two per line: the tags take the width (seen on a search result, 2026-09-25; the ordinary outline row)
		- [x] add new search node criteria (roadmap Stage O2b, 2026-09-25)
			- [x] matches text (“exactly” as an option)
			- [x] links to - show node picker with global search
			- [x] linked from, references (links, clones and property values)
			- [x] child of, parent of, descendant of, ancestor of
			- [x] created / edited before, after, in the last N days
			- [x] property clause values picked from the property’s options and the values in use, with counts
			- [x] a node clause shows its node as a real outline row, and long values wrap inside the panel (2026-09-25)
			- [ ] the node picker (node clause, `move to…`) is empty until something is typed; offer recent or nearby nodes
			- [ ] later: X relative to the search node (“this node’s parent”, “the page this sits on”), so a search node in a tag template works on every tagged block
			- [ ] later: has no tags, has children / has none, placed in more than one spot
		- [x] a new search node’s title starts empty, with “Untitled search” in grey; the first key typed replaces it, and the space in “? ” is dropped (2026-09-25)
		- [x] center the main content container (with the outline) in the available width between the sidebar (or left edge if sidebar hidden) and the right edge.
		- [x] many nodes called “Today” are present across daily nodes. They were part of the mock org file used to test the app. These nodes called “Today”, placed inside the daily nodes, are tagged #journal, and don’t appear cloned in the library. If I create a tagged node, however, it immediately gets cloned to the library as per the spec. Why this inconsistency?
		- [x] close the calendar popup when clicking the calendar button for a second time.
		- [x] reduce the height of property rows
			- [x] center the property name vertically
			- [x] no way to remove empty properties from untagged nodes.
		- [x] visual bug: when double-clicking the Calendar sidebar item, the label text gets selected.
		- [x] references panel overlay: replace with inline expansion panel like the one used for displaying the link pill content portal.
		- [x] auto-scroll when drag-selecting
		- [x] fix scrollbar so that layout doesn’t shift when content grows larger than a screenful
		- [x] make ref counts the rightmost item in node blocks.
		- [x] library takes a while to populate. the bullet icons appear first and then the node contents. (Phase A: contentEditable seeded via dangerouslySetInnerHTML so text + pills paint in the first frame. Phase B: batched FTS for mention counts in `get_children` — one query for the whole list instead of N.)
		- [ ] virtualize the outliner when the library outgrows phase A/B (deferred — option D from the plan). Render only the visible window + buffer. Real work because variable row heights (tags wrap, expanded children), marquee selection, DnD across windows, keyboard nav, and the hoist-FLIP animation all assume the source row is mounted. Foundation work needed before introducing the windowing library: pull DnD state out of per-row hooks; ensure selection state survives unmount; verify motion `layoutId` keeps the hoist morph stable when the source row is virtualized away. Pick this up when (a) the library has thousands of items, or (b) initial paint feels slow even with phase A+B in place.
		- [x] collapsing a node animates ok. expanding is sudden.
		- [x] tags in nodes with no ref count have an unnecessary right margin that prevents them from aligning with the  ref counts in other nodes. 
		- [ ] **`removePlacement` undo→redo→undo drifts.** Found during the 2026-09-24 undo audit, pre-existing and outside the tag & property program. The store's `removePlacement` undo calls `createPlacement`, which mints a FRESH placement id; the command keeps the old one, so a following redo calls `removePlacement` with an id that no longer exists and silently removes nothing. `reifyPlacementToWrapper` handles exactly this hazard by updating its command after redo (see its comment in `history/types.ts`) — `removePlacement` and `convertToClone` do not. Stage 9's `bindTypedFieldRow` sidesteps it with a receipt carrying the original ids, which is the pattern to copy.
- [ ] Tier 3 editor tests: add blur-cleanup invariants for `OutlineItem`, and for the field blur policy a property value supplies through `RowGestures.onBlur` (one ladder each since the 2026-09-24 fold, not two copies of one). Cases to cover: (a) empty plain block on blur → trashed; (b) empty block with children → preserved; (c) empty block with tags → preserved; (d) empty block that's a clone (placementCount > 1 or propValueRefCount > 0) → preserved; (e) block whose content parses as a sole `[[id:…][label]]` link → converted to a clone of the referenced block. These guard the `handleBlur` ladder against regressions. Setup needed: lightweight mocks for `OutlinerContext`, `DataVersionContext`, `SelectionContext`, `NavigationContext`, `useTags`, `useChildren`, and `localDataService` — small mock factory helpers (`renderInOutliner(ui, overrides)`) so subsequent component tests don't re-implement context plumbing. Tier 1 + 2 already shipped (editor-dom round-trip + cursor-jump regression test).
		- [x] Enter plan node: let’s improve Graph view
			- [x] display *ALL* the link (clone or mention) connections between any pair of nodes. Currently, it does so for a first level only. It should traverse the full tree and surface all the nodes that have connections
			- [x] add “show in graph” to the contextual menu of eligible nodes. Open graph view entered on node.
			- [x] add search: highlight matching nodes and zoom to fit around the boundaries of results 
		- [ ] link portals don’t work in references
		- [x] a block could be made a clone of a clone (✅ 2026-09-24). The mention picker matched on block content, and a wrapper's content is the canonical's label inside a link, so `@lara` listed the block and every rendering of it as identical rows. Picking a rendering wrote a link to a rendering. `ACME.org` grew five of them: a wrapper of a wrapper ("Bruno Dutra"), two self-links ("rafael", "erika") and a two-block cycle with no canonical at either end ("lara"). `electron/main/services/canonical.ts` now resolves every link target to an identity, at `updateBlock`, `convertToClone`, `rebindPropertyValueRef`, `linkUnlinkedMention`, `reifyPlacementToWrapper` and the search results themselves. See `docs/plans/canonical-link-targets.md`.
		- [x] repair the five nodes that predate the clone-of-a-clone guard (✅ 2026-09-24). Done in `ACME.org`, the source of truth, with the app closed. `aa4c3652` — the Library half of the "lara" pair — keeps the name and becomes a plain block; `63743d8c` is now an ordinary wrapper of it. `e4b7a66b` retargets from the wrapper `836033f4` to the block `87ef6c69` ("Bruno Dutra"). `aed2287f` and `dfa1aae5` lose their self-links and read `rafael` and `erika`. Labels that had drifted to "lara s" while the canonical carried stray text are back to "lara". A reload leaves no wrapper pointing at a wrapper anywhere in the workspace.
		- [x] a clone-only row wore the app's focus ring when arrowed onto (✅ 2026-09-24). `global.css` excused `[contenteditable]` from the ring when the ring came off editable rows, which missed the one row that has a caret without being editable: a clone-only row renders as `PillWidget`, a focusable div that paints its own caret. Pointer focus never sets `:focus-visible`, so it only showed on arrival by keyboard. Pinned by `e2e/focus-ring.spec.ts`.
		- [x] when on a tag page, clicking the tags breadcrumb takes me to the previous page (either calendar or library)
		- [x] all the tags lost their schemas
		- [x] “tagged blocks” section doesn’t work the same as other reference sections. For instance, nodes are not selectable and “Delete block” from right-click menu no-oops. As with many other cases, this needs harmonising. Check your memory for the roadmap on this type of consistency work.
		- [x] add default content even if node already has children (like Tana). nodes coming from default content have coloured bullets and always appear at the top
		- [x] increase gap between node bullets and text by 4px. Make sure it applies to *ALL* the nodes. Increase padding between container/bg and rightmost element — tag, ref counter, button, etc.) Again, check your memory for the consistency concerns and all the refactoring that is planned around them. 
		- [ ] **A calendar block silently gains a Library placement on load** (found 2026-09-22). `por este rio acima`, a Sep-22 day-block tagged `#album` with three ref-valued properties, comes back from a load+serialize with an extra `*** [[id:…]]` line at the end of the Library. Reproduces headlessly with no renderer involved, so it is in `load.ts`'s repair passes — most likely the resurrection pass or the tag-template broadcast. It is an *addition*, not a loss, and it appears to settle after one pass, but it puts the block in two places without the user asking. Find which pass and why.
		- [ ] **Search nodes everywhere an outline appears** (2026-09-22). Two cases, both about parity between regular outline mode and the outline-*looking* surfaces:
			- [x] a property's accepted values can come from a **search query typed under its configuration node** — i.e. a search node inside the `Options` container, whose results are the option set. **Verified working 2026-09-22** — `org-sync/options-from-search.test.ts` drives the production service calls end to end (including a newly tagged block joining the options, and a write-and-reload of the org file), `onTurnIntoSearch` is offered on any row inside the `Options` container, and every call `resolveOptions` makes exists on the renderer service. It works because the container is rendered by the ordinary outliner.
			- [x] **create a search node as a property value**, the way you can in a regular outline. (✅ 2026-09-23 — `useBlockMenuActions` derives the menu from the block for all three surfaces that render one, so a value cell offers "Turn into search node", pin and "Show in graph" without naming them. Pinned by `e2e/tag-page.spec.ts`. The surface no longer decides which entries a block gets; since the 2026-09-24 fold it does not draw the row either.)
			- Fix belongs in the capability-field refactor, not a one-off prop: what the menu offers has to come from the block's kind, with a surface able to declare a capability it lacks. See `docs/plans/tag-property-outline.md` §10a — these are its acceptance criteria.
		- [x] Search clauses: tag selector component should be the one used for other properties. → “+ tag” pill button triggers same searchable list populated with all the tags on file. Also, instead of just a “is/is not” toggle, there should be other options like “is one of/is all of/is not set” etc. again, same select component as the one used for properties.
		- [x] bug: tags stop existing (or at least disappear from tags page) when no nodes use them anymore. Tags should only be explicitly deleted by the user.
		- [x] in tag page:
			- [x] rename SCHEMA to PROPERTIES
			- [x] replace “+ Add Property” button with a simple “+”, like the one at the end of every outliner block
		- [x] when the active view is the today node, don’t show the “go to today” secondary button in the Calendar sidebar item.
		- [ ] Selection
			- [x] Allow selecting non-consecutive rows by pressing cmd while dragging
			- [x] allow cmd+click to select multiple nodes one by one
			- [x] allow click+shift+click to select everything between two nodes.
			- [ ] allow reordering of pinned nodes in the sidebar. Allow drag start from any part of the node block. Animate reordering in real time. Make it visually polished and rich. Check the work we’ve previously done for the rendering of search clauses.
			- [x] BUG: can’t add new properties to tags, only choose from existing ones. Since this seems to be a regression and we’ve already too long messing around with this, UNLESS YOU’RE ABSOLUTELY SURE ABOUT THE CAUSE, you’d better hook up some logging tools and have me check the console for you.
			- [ ] random node
			- [ ] default values and system variables in properties
			- [ ] brainstorm on how to deal with unintentional duplicates.
				- [ ] auto-merge if no children?
				- [ ] user-initiated cleanup routine?
			- [x] show breadcrumbs over suggestions in any panel that surfaces nodes (globally search, link completion, value nodes, etc.; I may be forgetting some; explore.). Make them as small as possible while keeping them accessible.
			- [x] BUG: double clicking 2026-07-31 (and many other value nodes) in the graph opens an empty page with “Home” as the sole breadcrumb. There’s no “Home” anywhere else. The node with that particular name is actually in Library > Customer Insights Pipeline > Deadline [which is a property]. Double clicking on these value nodes in the graph should take us to the same type of view that we get when we click on them inside value fields.
			- [x] graph pan, zoom, filtering (and all panel options) should persist across visits to the section.
			- [x] when searching the graph, the automatic zoom to fit should take into account the presence or absence of the sidebar. Currently, some matching nodes appear behind it.
			- [x] node titles (✅ 2026-09-25, `docs/plans/o4-titles-as-rows.md`)
				- [x] make them reachable via keyboard (arrow up/down)
				- [x] add contextual right-click menu (except on main sections, of course). allow the same operations. Make sure to use the same component, so that changes propagate to both.
			- [x] make sure something always has focus when viewing an outline, even after deletion, hoisting, etc. so as not to interrupt keyboard navigation. (✅ 2026-09-25, `docs/plans/keyboard-focus-continuity.md`)
			- [ ] when we added preset options to properties, we did that on the “text” type, and now we’re left with no a way to enter free content in value fields.
				- **Narrowed 2026-08-28**: typing free text into an *empty* value field works, and the popup list is advisory (prior values for the same property, not a configured option set). The actual defect: once a value has been bound to an existing block by picking a suggestion, it becomes a clone pill and nothing can be typed alongside it — a value can hold a pill *or* text, never both. Unlike a normal outline row.
				- **2026-09-25**: typing beside the pill now works in the session (see the Options-value bug above). It does not survive a restart until [81] lands in Stage O5, so this stays open.
				- The separate inferred-options trap (a def gaining children silently constrains its `text` property) moved to roadmap Part 1 Stage 3.
				- [ ] let’s keep “text” as it was before — allow the creation or linking of nodes as in normal outline.
				- [ ] create a new property type for selecting from a list (both single and multi)
			- [x] show properties panel expanded by default when expanding a node. Persist user-set state after that.
- [x] bug: anchor blocks get a fresh `:CREATED:` timestamp on every app start, so simply launching the app dirties the org file with no user edit. Observed 2026-08-28: five anchors re-stamped across two launches with nothing else changed. **FIXED 2026-09-11.** Root cause: the loader pre-created the six anchors with the load clock to satisfy foreign keys from property definitions, then the real insert used `ON CONFLICT(id) DO UPDATE SET …` whose list omits `created_at` — so the pre-created value won and the file's own timestamp was discarded. Non-anchors have no pre-create and never hit it. Fixed by seeding the pre-create from the parsed value, in both the Rust and the TypeScript port so the differential harness stays valid. `ACME.org` now round-trips byte-identically, down from 24 diff lines per launch.
- [ ] bug: Shift+Tab on a row nested under a bound field in a tag's `Fields` loses the caret about four times in five. Found 2026-09-24 while pinning `e2e/fields-typing.spec.ts` case 3; reproduced on the build before the Fields picker as well, so it predates S4. Tab under the field reifies it into a wrapper (the row reads `status` + a zero-width marker afterwards), and Shift+Tab puts the row back beside it — the move lands, the focus does not. Likely the `requestFocus` racing the remount when the parent collapses back to a clone.
- [ ] plan for tasks. Starting with a simple checkbox whose state is persisted. Later on:
	- **Scheduled 2026-08-28**: split across the roadmap — checkbox + completion rollup is Part 3 Stage O8 (outline behaviour); tag-driven task conversion + field mapping is Part 1 Stage 9 (schema layer).
	- [ ] parents should be able to display aggregate child completion.
	- [ ] a tag should be able to automatically turn the node into a task
	- [ ] users should be able to map checkbox state to one or more values of one of the tag’s fields. (See how tana does it)
---

## Future work captured before deleting old experimental branches.
Each entry has
enough context to re-implement fresh on current main without consulting the
abandoned branch.

### Per-workspace index

**What it is.** One SQLite index in the app data directory serves whichever
workspace is open. Switching workspaces (the sidebar switcher, shipped
2026-09-24, `docs/plans/workspace-switcher.md`) therefore deletes the index,
relaunches the app and rebuilds from the org file, every time, including when
going back to a workspace opened a minute ago.

**Goal.** Keep one index per workspace, named by a hash of the org file's
canonical path, so returning to a recent workspace opens its existing index
and only has to catch up on what changed in the file. With the index no longer
shared, the switch can also happen in place: close the current `Ctx`, open the
other one, tell the renderer to reload, and skip the relaunch.

**Touches.** `electron/main/index.ts` (bootstrap opens the index), `db/index.ts`
(file naming), `workspace.ts` (`wipeDb`, `restart`), and cleanup of indexes
whose workspace has left the recent list.

### Live reload of the org file

**What it is.** The workspace `.org` file is currently the source of truth, but
edits made to it outside Aleph (in Emacs, in another editor, by `git pull`,
etc.) don't surface in the running app — the user has to restart. Goal: detect
external writes to the file, rebuild the SQLite index, and push a refresh
signal to the UI so all hooks re-fetch.

**Architecture sketch.**

1. **Watcher (Rust).** Spawn a background thread on startup that uses the
   `notify` crate (v6) to watch the *parent directory* of `workspace.org`
   non-recursively. Watching the file directly is unreliable on macOS — atomic
   saves (rename-into-place) replace the inode and the watch dies. Watching the
   directory and filtering by filename is the robust pattern.

2. **Suppress self-induced events.** When *we* flush the org file (the existing
   1-second-debounced background flusher in `lib.rs`), wrap the write in
   set/clear of an `Arc<AtomicBool>` "writing" flag. The watcher checks this
   flag and ignores any event that fires while it's true. Without this, every
   in-app edit would trigger a reload-from-disk feedback loop.

3. **Reload + emit.** When a real external edit lands, the watcher thread:
   acquires the DB connection, calls a new `org::reload_from_file` (read file →
   `org::load_into_sqlite`), then emits a Tauri event `org://reloaded` to all
   windows.

4. **Listener (frontend).** A new hook `useOrgReload()` (mounted once, e.g. in
   `App.tsx`) subscribes to `org://reloaded` via `@tauri-apps/api/event::listen`
   and calls `bump()` from `DataVersionContext` (no topic argument → bumps the
   global topic, which all data hooks subscribe to alongside their specific
   topic). Every hook automatically refetches with the new SQLite state.

**Files to touch.**
- `packages/desktop/src-tauri/Cargo.toml` — add `notify = "6"`
- `packages/desktop/src-tauri/src/lib.rs` — spawn watcher thread inside the
  existing `if let (WorkspaceStatusKind::Ready, ...)` setup block, alongside
  the existing background flusher. Share the `Arc<Mutex<Connection>>` and add
  the `Arc<AtomicBool>` writing flag to `OrgState` (or a new state struct).
- `packages/desktop/src-tauri/src/org/mod.rs` — extract a `reload_from_file`
  helper that reads + calls `load_into_sqlite` + re-runs `seed::seed_if_needed`.
- `packages/desktop/src/hooks/useOrgReload.ts` — new file, ~20 lines.
- `packages/desktop/src/App.tsx` — call `useOrgReload()` once at the top.

**Gotchas to watch for.**
- The current `load_into_sqlite` does `DELETE FROM blocks/placements/...`
  before inserting. While it runs, queries from the UI thread will see an
  empty database. Wrap the reload in a transaction so readers either see the
  old state or the new state, never partial.
- The `notify` v6 watcher emits multiple events per save (Modify+Create on
  some platforms). Debounce inside the watcher thread (e.g. coalesce events
  within 100ms before triggering a reload) to avoid double-loads.
- macOS FSEvents has known latency (200-500ms). Acceptable for "external edit
  appears eventually," but document it.
- The watching thread holds a `notify::RecommendedWatcher`. Bind it to a
  `let _watcher = ...` for the lifetime of the loop — if it drops, the watch
  silently dies.

**Why it's worth doing.** Lets the user keep Emacs/VS Code open alongside
Aleph and see edits propagate. Also enables `git pull` to refresh the running
app without restart. Closes a real feel-bad gap in the "org file is the source
of truth" model.

---

### Performance tests for the org→SQLite pipeline

**What it is.** `CLAUDE.md` lists "Org file → SQLite index sync" as a critical
path that must have tests, but currently has none. The org parser is the
hottest path on app startup (every launch rebuilds the index from disk), so
both *correctness* (round-trip preserves block counts) and *performance*
(scales to large workspaces without UI lag) matter.

**What to test.** A concrete suite of size + time bounds for the parse,
load-into-sqlite, and serialize paths. Suggested matrix:

| Scenario | Target |
|---|---|
| Parse 1000 flat blocks | <500ms |
| Parse 5000 flat blocks | <2s |
| Parse 1000 deeply-nested blocks | <500ms |
| `load_into_sqlite` 1000 blocks | <10s |
| `load_into_sqlite` 5000 blocks | <60s |
| `load_into_sqlite` idempotent (run twice → same row counts) | — |
| Serialize 1000 blocks | <2s |
| Round-trip 1000 flat blocks preserves block / placement / property counts | — |
| Round-trip 500 deeply-nested blocks preserves counts | — |

These thresholds set the *floor*, not the goal — they catch regressions
without locking in perf characteristics that vary across machines.

**How to wire it.**
- Tests live next to `org/mod.rs` in a `#[cfg(test)] mod tests { ... }`
  block — same crate, no extraction needed (the abandoned branch extracted
  org into a standalone `aleph-org` crate; we don't have to do that just for
  tests).
- Generate fixture orgs with helper functions: `make_flat_org(n)`,
  `make_deep_org(n)`, `make_with_properties(n)`. Don't ship fixture files;
  generate at runtime.
- Use `std::time::Instant` for timing; assert with `assert!(elapsed < Duration::from_millis(500), "parse took {elapsed:?}")` so the failure tells you the actual number.
- Use an in-memory SQLite connection (`Connection::open_in_memory()`) seeded
  with the same migrations that `init_db` runs. Extract the migration
  application into a helper if needed.

**Why it's worth doing.** The graph view we just shipped surfaced a real
example: a Rust query held the connection mutex for ~minutes on a 1k-block
workspace because of an N+1. Perf tests at the org layer would have caught
the same class of issue earlier. Also: every architectural change to org
parsing currently relies on hand-testing — having the suite would shorten
that loop dramatically.

**What we explicitly don't need.** The abandoned branch extracted org into a
standalone Cargo crate to host the tests. That's not necessary — Rust's
`#[cfg(test)]` lives in the same crate. Skip the crate split unless there's
an independent reason (e.g. wanting to publish the parser).

- [x] ~~bug: the org round trip is not idempotent across an app relaunch~~ — INVESTIGATED 2026-09-11, not a bug. I first reported this as churn on every launch; that was wrong and this corrects it. Measured across repeated passes: a file already in the current format is byte-stable from the very first save (`ACME.org`: 0, 0, 0). A file written by an older build normalises over two saves and is then stable (`workspace.org`: 476, 113, 0; `ACME.org.bak.org`: 2316, 400, 0). The second-pass change is the canonical placement of a multi-placed block migrating to document order, which settles once and stays settled. That is format migration, not churn, and changing the canonical-selection rule to avoid it would move where content lives in the file for no real gain.
