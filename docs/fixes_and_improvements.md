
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
- [ ] Use notes as block descriptions, like Workflowy’s “Add Note” or Tana’s “Add Description”. Org file implementation is plain body text under the node heading. Especially useful to add instructions and context to configuration nodes.
- [x] bug: when collapsing a properties block under a referenced node (backlinks block), all other properties blocks collapse as well.
	- [x] related change: make all referenced nodes in backlinks collapsed by default when displaying the list.
- [x] allow editing a node’s text when hoisted.
- [x] change the icon of the app. Use ./icon.png
- [x] make the default bullet smaller. From ~8px to 6px
- [x] make the sidebar prettier and more modern. Use macOS’ Finder as reference.
- [x] ellipsis button that appears on hover next to nodes is transparent and lets the line show through. give it a white opaque background
- [ ] bug (re-occurrence after fix): when backspacing on an empty node, the cursor should move to the end of the previous one. It currently moves to the start.
- [ ] empty nodes inside value fields aren’t getting deleted automatically on blur.
- [x] Moving blocks with Cmd+shift+arrow
	- currently, moving a block up and down ignores its original nesting level, progressively promoting it until it’s at the root. Subsequent moving makes it jump over siblings. I want to mimic Workflowy’s behaviour: blocks can only move if they’re able to maintain their current nesting level.
- [x] increase font size to 16px
	- make sure bullets still align
	- adjust line height accordingly
- [x] allow tagging of hoisted blocks, either via menu or # shortcut
	- [x] additionally, show the tag next to the title of hoisted blocks as well
- [x] fix: empty unlinked mentions blocks appear by default and disappear when user tries to expand them.
- [x] when a cloned node is hoisted, include other clones of the same node in the references section.
- [ ] refactor: set up and expose tag and property configuration using child nodes. May later be abstracted in the UI layer, but the underlying schema must be part of the node tree just like  regular content. E.g.:
		- tag name
			- extends (optional)
				- [tag clone]
			- properties
				- [property clone]
				- [property clone]
				- [property clone]
			- preset content
				- block 1
				- block 2
				- block 3
	-  Related: Currently there isn’t a way to configure property type. 
- [ ] plan: introduce meaningful transition animations that make events and flows clearer to the user. For example: when hoisting a node, make it move from its initial position in the tree to the title position while animating size and font weight change.
- [x] Add a global search modal. Start with a basic search triggered by Cmd+F that has auto-suggestions and allows user to open a result.
	- [x] disable auto-correct suggestions
	- [ ] later: discuss fuzziness, weighing, prioritisation, and grouping of results. Allow link insertion from there.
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
- [ ] Undo is broken in multiple ways. Enter plan mode, write debugging code and ask me for assistance if needed.
- [x] increase spacing between nodes, so that we have at least 2px between their bounding boxes.

- [x] Marcus rivera appears as “cloned in” “Recipe sharing feature” but it isn’t
- [ ] make properties more human-readable
	- [ ] :PROPERTIES:
	:ID: b1000000-0000-4000-a000-000000000004
	:CREATED: 1772928000000
	:prop@a1000000-0000-4000-a000-000000000009: [[id:71000000-0000-4000-a000-000000000013][Software Engineer]]
	:prop@a1000000-0000-4000-a000-00000000000a: [[id:71000000-0000-4000-a000-000000000016][Acme Corp]]
	
- [x] fix: nodes in Value fields have clone bullet icons. I understand that this is because everything we enter in there is going to be automatically cloned in the Library. I don’t want that anymore. Nodes in value fields are to be treated like in a regular outline. Users can still create clones or mentions if they want to. It’s just not default. This is yet another instance of bringing the outliner UI components closer in their behaviour. Push back or ask for clarification if needed.
- [x] Selection doesn’t work inside value fields.
- [ ] orphan value blocks with pill-content (mixed text + pill) won't preserve the pill across an app restart. The org file only encodes the [[id:VALUE][label]] reference — the orphan block has no separate heading to carry the pill source — so on reload the resurrect pass rebuilds the value with content = label (plain text), and the pill is gone. Three options:
	1. Accept it — most uses of pills in values will be sole-link, which my rebind logic already handles correctly.
	2. Auto-promote: when a value block's content contains a pill, give it a Library placement so its content survives serialization.
	3. Pretend it doesn't matter for now and revisit if it bites you.
- [ ] add shortcuts for
	- [ ] expand/collapse node
	- [ ] expand/collapse all
	- [ ] progressive expansion/collapse (change level)
- [x] make nodes in value fields appear collapsed by default
- [x] fix/change: some value fields have a “+” empty state below the values present there; some don’t. Let’s simplify these fields and remove the button from them. Keep them in the main outline.
- [x] references section for properties is too different. Make it use the same component as everything else (outline-based instead of inline “#tagname)
- [ ] in regular outline, pressing backspace in an empty node correctly moves the cursor to the end of the node above; in value fields, it goes to the start.
- [ ] allow creation of node by selecting text and using the “@“ shortcut
- [ ] visual graph. Check spec.md (## 12. Visual Graph) for details. It’s marked as post-map, but I’d really like to build that if it doesn’t take too long using claude code.