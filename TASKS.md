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

- you said regarding the caret styling (3px wide, round corners) that those can't trivially be changed, but i see that it already happens around pills (minus the round corners). can't we reuse some of that, round them, and finally make sure the carets match?

## Next up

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

- [x] [BUG] Unhoisting a node hoisted from today's page goes to its Library placement. Reported 2026-09-28, with the new hoist animation.
  Status: fixed 2026-09-28. Older than the animation: every hoist built its breadcrumbs from the block's home placement, and since 09-26/27 a tagged or cloned node's home is its Library entry, so the hoist moved you into the Library path and the unhoist stayed there. A hoist now keeps the path of the row it came from (or the path a References entry names); the home path is left for hoists with no row behind them (Cmd+., the properties table) and for property values with no place of their own. Same for Home and every other page. `e2e/hoist-return.spec.ts`.
  Your follow-up the same day: still happening, with Cmd+. and Back. Cmd+. passed no path, so it took the home path; it now takes the focused row's, read from the rows around it, and the title flies in from that row. Back (Cmd+[) returns to the page before, as it did.
- [ ] [BUG] [NOTE from Miguel: Can't reproduce anymore.] Backspace skips a mention while the row has focus. In `showoff.org`, on today's node: @-mention Rafael (#pessoa), type a space and more text, then hold Backspace. Expected: the text goes, then the mention, then the caret moves to the row above. Actual: the mention stays and the caret jumps over it to the row above. Once the row loses focus, the mention deletes normally. Same surface as the pill caret rework (plan before code there).
  Reproduced 2026-09-27 in a test workspace, typed: "@Rafa", Enter, " more", then Backspace nine times. The text goes letter by letter down to "Rafael "; the next Backspace changes nothing (the space after the pill stays); the one after it jumps to the row above, pill intact. The first of those two presses is where it goes wrong: the space should go, then the pill. Left for the planning pass the note asks for.
  Claude, 2026-09-28, on your note: still reproduces on tonight's build in a hidden test window, with the same keys (a `#pessoa` node Rafael, a new row under Today, "@Rafa", Enter, " more", Backspace). It has changed since 09-27. Backspace 4 leaves "Rafael " (pill and space). Backspace 5 selects the pill, caret hidden, with the space still there: the two-step pill delete skips the space. Backspace 6 deletes the pill, and the row, now empty, goes with it; the caret lands at the **start** of the row above, where deleting an empty row puts it at the end everywhere else. So Backspace 7 merges that row into the one before it: here "Today" joined the tagged node, which became "RafaelToday". The build from before tonight's caret fix does the same. If your repro differs (real keyboard, `showoff.org`), the difference is worth a look.
  Claude, 2026-09-28, later: diagnosed, and half fixed. Deleting the row put the caret at the start of the row above, which is what turned a further Backspace into a merge; the general delete now puts it at the end, as Backspace on an empty row does. The skipped space is the pill surface: a row that trims to a sole link runs as a pill, and its Backspace selects the pill from anywhere to its right, space or no space. The fix is ten lines, planned in [`docs/plans/pill-backspace.md`](docs/plans/pill-backspace.md), with one question; it waits for your go, per the note above.
- [x] [IMPROVEMENT] Progressive expand and collapse move to Cmd+Opt+→/←, so plain Cmd+→/← move the caret to the ends of the line again, as in every Mac text field. Asked 2026-09-28.
  Status: done 2026-09-28. Cmd+↑/↓ still open and close the focused row. `e2e/progressive-expand.spec.ts` covers both the new keys and the caret keys.
- [x] [QUESTION] Other keys Aleph takes from the Mac's text habits. Audited 2026-09-28, each confirmed in the app:
  1. Cmd+Backspace (and Cmd+Delete) deletes the whole row; on the Mac it deletes to the start (end) of the line. With the caret after the "s" of "second row", the row went. Proposed: Cmd+Shift+Backspace deletes the row, as in Workflowy, and Cmd+Backspace edits the text. A pill row needs its own answer (pill surface, plan first).
  2. Plain ↑/↓ leave a wrapped row from any line: from the first of nine lines, ↓ went to the next row. Proposed: leave only from the first or last visual line.
  3. Shift+↑/↓ and Opt+↑/↓ leave the row and drop the selection; on the Mac they extend the selection by a line, or move by paragraph. Proposed: native inside the text; whether Shift+↑/↓ at the edge starts a row selection is your call.
  4. Every shortcut takes Cmd or Ctrl, so on the Mac Ctrl+F opens search (it moves the caret one character forward) and Ctrl+Y redoes (it pastes back what Ctrl+K cut). Proposed: Cmd on the Mac, Ctrl elsewhere, through one helper.
  Kept, as outliner habits: Cmd+↑/↓ collapse and expand, Cmd+Shift+↑/↓ move the row, Cmd+. hoists, Shift+Enter makes a first child, Cmd+F opens Aleph's search.
  Your answer, 2026-09-28: all four, by best judgement.
  Status: done 2026-09-28. (1) Cmd+Shift+Backspace (or Delete) deletes the row. Cmd+Backspace deletes to the start of the line, and at the start of a row joins it to the row above, as Backspace does. On a pill row, Cmd+Backspace takes the pill from its right, Cmd+Delete from its left. (2) ↑/↓ go through a wrapped row a line at a time and land on the next row's nearest line at the same x, which a run of presses keeps past short rows. (3) Shift+↑/↓ select text; at the start or end of the text, the next press selects the row, and from there Shift+↑/↓ grow or shrink the selection a row at a time, as in Tana and Logseq. Opt+↑/↓ go by paragraph, a row being one. (4) Cmd on the Mac, Ctrl elsewhere, and a Ctrl+click on the Mac is a right-click. Also: Cmd or Opt+←/→ go to either side of a pill in one press. `e2e/mac-text-keys.spec.ts`.
  Your follow-up the same day, on (3): shift-select across several nodes, bring the caret back to the first, and the arrows move inside it, but the whole block reads as selected and typing overwrites its text. Two causes, both reproduced. The row selection stayed on when the caret came back (↑, ↓ or Enter resume on the row it started from), and its keys still acted on every selected row: Backspace deleted them all. And the text the first Shift press selected stayed in the DOM, ready to come back whole with focus. Fixed: the caret going back into a row ends the row selection, as in Tana and Logseq, and the hand-off to rows drops the text selection, as a mouse marquee does.
- [ ] [BUG] Cmd+Right blanks the outline below a point. In the calendar, start with 2026 collapsed and press Cmd+Right four times: everything below "Friday, 25 September" goes blank; scrolling a few pixels brings it all back. Maybe anywhere a large outline is fully expanded. Same gesture as the item above.
  Not reproduced 2026-09-27 in the hidden test window (its screenshots paint afresh, so a paint glitch may not show there). The fourth press is the one that opens the first properties tables, right below "Friday, 25 September": worth watching whether it still happens now the item above is fixed.
  The gesture is Cmd+Opt+Right since 2026-09-28.
- [ ] [QUESTION] Should calendar year, month and day titles get the row's right-click menu? O4 left them out: they use the main sections' title style, and Calendar opens on Today.
- [ ] [QUESTION] Unintentional duplicates: auto-merge a duplicate that has no children? A cleanup routine you run?
- [ ] [FEATURE] Random node.
- [ ] [FEATURE] Stacking headings while scrolling a long outline, the way VS Code does for Markdown: as you scroll down, headings stick to the top under their parents and are replaced by their siblings. Design it together with the sticky breadcrumbs below; both claim the top of the view.
- [ ] [FEATURE] Sticky horizontal breadcrumbs at the top of every outline view, as in Tana. On load the trail runs up to the title's parent; once the title scrolls out of view, it joins the trail as the last level.
- [ ] [QUESTION] What starts the breadcrumb trail: a root label, an icon, an image? Raised with the sticky breadcrumbs above.
- [ ] [FEATURE] Honour the OS text expansion shortcuts and the spellchecking that work out of the box in other Electron apps. Four editors set `spellcheck=false` today, with no recorded reason.
- [ ] [FEATURE] Pills and links inside a note, counted as references like a row's. Left out of O6 by decision.
- [x] [IMPROVEMENT] Feedback when a gesture does nothing on purpose (Backspace at the start of a top-level Library row, Enter there, Tab on a first row): a visual bell such as the row wiggling, maybe with a short message that doesn't get in the way, a toast at the bottom right or a status-bar line. Most of these no-ops came with O7. A toast or a status bar is a new visual primitive, so it starts in `design-system.md`.
  Status: done 2026-09-28, the shake. A gesture refused on purpose shakes its row: Tab on a first row; Enter, Backspace or Delete at the top of the Library; Shift+Tab at the root or out of a day; a move past either end of a list. Under reduced motion, a brief tint instead. The very top of the outline stays silent, so holding Backspace doesn't shake the first row. The message half isn't built: a toast or a status line is a new primitive, for `design-system.md` first (D25). `e2e/row-bell.spec.ts`.

### Properties & tags

- [ ] [FEATURE] Date becomes Datetime: date, time, or both. The open question from Part 1 Stage 1: a new `datetime` type, or a flag on `date`. The recommendation on file is a flag.
- [ ] [FEATURE] Default values and system variables in properties.
- [ ] [FEATURE] Tag colours: each tag takes one of 12 curated, distinct colours that adapt to the chrome's tint, for looks and for legibility, shown on the tag and on the node's bullet. Plan it. (Merges the earlier "custom tag tint" entry.)
  Added 2026-09-27: a node with more than one tag tints its bullet with a blend of its tags' colours, keeping the lightness unchanged.
- [x] [BUG] Making a `Fields` row by hand under a tag and adding fields under it doesn't work as expected, and the tag shows twice in the Tags list. Filed 2026-09-27.
  Status: fixed 2026-09-28. Two causes, both reproduced. (1) A tag whose name holds `_` shows it as a space, and Enter at the end of its row saved the spaced text as the tag's name: fields made then bound to a name nothing carried, and the next launch made a second, empty block for the real one, so the tag showed twice. A tag block's name is now always stored in Org form, and loading repairs a workspace already hit: the spaced block takes its name back with its fields, and the empty twin goes (a twin holding anything stays; that is a merge, for you). (2) A row typed "Fields" at tag level and Tabbed under a tag fell into Template, and its rows were copied onto every tagged node; it now stays on the tag and becomes its Fields when you leave it, as a row typed there does. `org-sync/tag-display-name.test.ts`, `tag-authoring.test.ts`, `e2e/tag-display-name.spec.ts`.
- [ ] [QUESTION] Hand-made `Fields` rows, the two cases left from the item above. A row typed "Fields" inside a tag's Template stays template content ("Turn into Fields" does the promotion). A row typed "Fields" on a tag that already has Fields goes into Template, and its rows are copied onto tagged nodes. Refuse it, merge its rows into the existing Fields, or keep it as now?
- [ ] [FEATURE] Editors for `image`, `file` and `location` values: a file picker that copies into an `assets/` folder beside the org file.
- [ ] [IMPROVEMENT] Locale-aware display of numbers in read-only views.
  Claude, 2026-09-28: no read-only view shows a number value today; every value cell is an editor. This needs a display form in cells that aren't focused, formatted for the OS locale, swapped for the raw form on focus, and the formatted text must never be saved. M. Worth it now?
- [ ] [QUESTION] When adding new (untagged) values to tag-scoped properties, Aleph automatically adds the expected tag. I like it, but find it slightly intrusive. Wouldn't it be better to show a "tag as #tag" button? Filed 2026-09-28.
  Claude, 2026-09-28: this reopens Q2 of [`docs/plans/tagged-reference-values.md`](docs/plans/tagged-reference-values.md) (2026-09-26), which chose to create the name as a tagged node. The trade-off: the property's options are the search for its tag, so a value left untagged is not among them. The next cell won't offer it, and the value doesn't meet the property's own scope. A button keeps that choice with you, at one more step per new value.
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
  Claude, 2026-09-28, read from the code (reproducing it needs a drag in Mission Control): the window is transparent under a `sidebar` vibrancy (design-system D17). Chromium stops producing frames for a window macOS reports as covered, and a transparent window with no frame shows only its shadow, which matches. Two candidate fixes: keep painting covered windows (the `disable-backgrounding-occluded-windows` switch, a battery cost while covered), or repaint when the window is shown or focused again (`webContents.invalidate()`, free, and it may miss a window that comes back without focus). Either needs you to try the drag.
- [ ] [FEATURE] Settings pane, with a sidebar of sections that leaves room for later additions. Start with Appearance: theme (dark / light / auto) and accent colour. The theme switch lives in the profile menu today and moves here. Suggest and plan other settings that are easy and relevant at this phase.
- [ ] [FEATURE] UI translation, starting with Portuguese (PT) and French, built so another language is a data change. Chosen in the settings pane.

### Styling

- [x] [IMPROVEMENT] Style the tooltips.
  Status: done 2026-09-28. Every `title` in the app now shows in the app's own tooltip, the graph's inverted one, after a 600ms rest (at once while moving along a row of controls), and the native one never appears (`TooltipLayer`, design-system D26). No call site changed. `e2e/tooltip.spec.ts`.
- [x] [IMPROVEMENT] Make the text caret pulse smoothly and elegantly; today it blinks harshly. Filed 2026-09-27.
  Claude, 2026-09-27: the caret in an editor is the browser's own. CSS sets its colour, and the blink is the system's. Electron 44's Chromium likely supports `caret-animation: manual`, which stops the blink and lets a keyframed `caret-color` fade it in and out; check that first. The pill's caret is drawn by `PillWidget` and would take the same keyframes. A caret style is a visual token, so it starts in `design-system.md`.
  Status: done 2026-09-28. The caret breathes in the accent colour: it fades to 12% and back over 1.2s, and holds solid while you type or move it. Native carets use `caret-animation: manual`, the pill's drawn caret fades on opacity, both from the same tokens (`design-system.md` D24). Under reduced motion it blinks as the system draws it. `e2e/caret-look.spec.ts`.
- [ ] [IMPROVEMENT] Style the caret: 3px wide, fully rounded corners, accent colour. Filed 2026-09-28.
  Claude, 2026-09-28: this changes the caret recommendation in [`docs/plans/ui-polish.md`](docs/plans/ui-polish.md) §3. The accent colour is `caret-color` on the native caret, like the pulse above. Width and rounded ends are beyond it: Chromium 152 offers `caret-shape` (bar, block, underscore), none with a width. A 3px rounded caret has to be drawn (option B there, M–L), with the risks the plan lists. Question 5 in the plan.
  Claude, 2026-09-28: the accent colour is in, with the pulse above. The width and the rounded ends wait on the plan's question 5.
- [x] [IMPROVEMENT] Hoist animation: the title morphing from the row's position. Three attempts failed in May 2026, all on Tauri's WKWebView; back from Parked 2026-09-27 to be tried on Chromium, with Part 5 of the roadmap. The next attempt starts by measuring the morph's first-frame transform. Notes: `docs/archive/fixes-and-improvements.md:39–58`.
  Status: done 2026-09-28. Measured first: motion read the source row only after React had removed the rows above it, so the title started 124px above the row, on Chromium as on WebKit. The morph is now a FLIP from a recorded origin (`lib/hoist-morph.ts`, `BlockTitleText`): a hoist records the row's text box before anything moves and the title slides in from it over 280ms; an unhoist records the title and its row slides back into place. It survives a hoist that remounts the outliner (a clone or tagged node routes to the Library). The outgoing title now leaves the layout at once (a forwardRef for `popLayout`), so the incoming one no longer lands a line low and jumps. Motion's shared-layout ids and their timers are gone. Under reduced motion the title just appears.
- [ ] [FEATURE] Allow the user to choose a different subtle tint for the app's chrome (currently blue), picked with hue and saturation sliders. Aleph sets the lightness, and probably derives the accent colour too. Plan if needed.

### Org file & data integrity

- [x] [BUG] A link label ending in `]` or holding `]]` (a mention of a block titled "Q1 [draft]") should break like drawer values did: `walkLink` ends a label at its first `]]`, and the editor's link pattern admits no `]` in a label. Read from the code, not reproduced. O5 fixed drawer values with Org's own convention (`escapeOrgLabel`); the same helper needs to reach the 71 places that build link syntax. Found 2026-09-25.
  Reproduced 2026-09-27 in the editor's own functions: `[[id:…][Q1 [draft]]]` draws a pill reading "Q1 [draft" with the last `]` outside it as text, and a label holding `]]` is cut the same way. The stored text survives a round trip (the pill and the stray `]` write back the same string), so nothing is lost yet; the display is wrong and Emacs reads it the same way. Fewer builders than feared: 11 template literals build `[[id:`/`[[ref:` links. Plan: one `formatOrgLink(scheme, id, label)` in `packages/org` that escapes, used by those 11 and by `serializeEditorDOM`; the editor's link pattern accepts a `]` followed by the zero-width space; every label reader (`renderEditorHtml`, `contentToPlainText`, `flattenOrgLabel`, `parseOrgLink`) unescapes. Legacy unescaped labels can't be told apart and stay as they are. The pill surface carries "plan before code", so this waits for a planning pass.
  Status: fixed 2026-09-28 ([`docs/plans/link-label-escaping.md`](docs/plans/link-label-escaping.md)). Content holds a label escaped the way Org writes one, a zero-width space after any `]` that would end the link, and every reader shows it whole: a mention of "Q1 [draft]" reads "Q1 [draft]" in the pill and in Emacs. The helper moved to `@aleph/shared` as `formatOrgLink`, used wherever a link is built. Edit label keeps brackets now. Labels written raw before stay as they read until their target is renamed, which rewrites them escaped. `e2e/link-label.spec.ts` and unit tests in `org`, `shared` and `editor-dom`.
- [x] [BUG] Children under a property value (Shift+Enter in a value cell) are never written to the org file: the value's block has no placement, so the writer never reaches it from Root, and a restart drops them. Read from the code during O5, not reproduced. Found 2026-09-25.
  Status: fixed 2026-09-28, as a guard. Reproduced: children under a text value showed in the app and in SQLite, and the next launch dropped them; the first one was also hidden, so typing went on into the value. No workspace holds any: they were never written. Shift+Enter on a value that is no node of its own now rings the bell and makes nothing. A value that points at a node still adds to that node, which is written where it lives. `e2e/value-children.spec.ts`. Whether values should keep children is the question below.
- [ ] [QUESTION] Should a property value keep children? Found 2026-09-28 with the item above. Two shapes: (a) write them, under the block that holds the value, in a heading the loader knows by `:KIND: value`, beside the drawer line that keeps the value (O5's decision stands; CLAUDE.md's reserved kinds gain `value`; a value several blocks point at needs a rule for where its heading goes); (b) keep the refusal. `docs/plans/o5-value-serialization.md` has the drawer decision; `property-value-fold.md` turned down values as child headings; in (a) the value stays on its drawer line.
- [ ] [FEATURE] Live reload: pick up edits made to the org file outside Aleph (Emacs, `git pull`) without a restart. The archived sketch targets the Rust backend; its gotchas still apply (watch the directory, ignore our own writes, reload in one transaction, debounce). Notes: `docs/archive/fixes-and-improvements.md:285–346`.
- [ ] [IMPROVEMENT] One SQLite index per workspace, so returning to a recent workspace skips the full rebuild and needs no relaunch. Notes: `docs/archive/fixes-and-improvements.md:267–283`.
  Claude, 2026-09-28: the loader rebuilds the whole index from the org file at every launch (`org-sync/load.ts`), so keeping one index per workspace saves nothing on return until the loader can catch up on what changed, which is the larger piece of work. The switch without a relaunch stands alone and needs no per-workspace index: close the current context, open the other file into the one index, reload the renderer. S–M. Want that part on its own?
- [x] [IMPROVEMENT] Assess how Emacs-friendly the org file is. Find ways to make it as compatible and readable as possible, noting where the product's features force a concession and where Aleph could adapt. Filed 2026-09-27.
  Claude, 2026-09-27: one recent trade-off to weigh here. Since today a filed node is written in full in the Library (`docs/plans/library-home-clones.md`, D1), so in Emacs a tagged person's heading and children sit under `** Library`, and the place where the user wrote it holds a link line. O7 had turned that layout down as "a layout change nobody asked for"; it came back as your decision.
  Status: assessed 2026-09-28 in [`docs/plans/emacs-org-file.md`](docs/plans/emacs-org-file.md): feature by feature, what Aleph writes, how Org reads it, and what a feature forces. The file is valid Org; the `ref:` link type breaks in Emacs as written (an elisp companion in the doc teaches it), and some Emacs edits are lost on Aleph's next save (the next item). Tags with Org's `@`, `#` and `%` (`:work:@home:`) were one of them, and read and keep those characters now. The rest is filed below.
- [ ] [BUG] Some Emacs edits are lost on Aleph's next save. Read from the parser and confirmed by running a copy of it (`docs/plans/emacs-org-file.md`, "What breaks after an Emacs edit"): lines before the first heading (`#+title:`, `#+startup:`) are dropped; any `:END:` is taken for the property drawer's, so a `:LOGBOOK:` drawer keeps its lines as note text and loses its `:END:`; `SCHEDULED:` and `DEADLINE:` lines become note text, written after the drawer where Org no longer reads them as planning; an indented property drawer (Emacs's `org-adapt-indentation`) reads as note text. The doc's changes 1–3 fix them: keep the preamble in a one-row table; end only the property drawer on its `:END:` and store planning lines raw; read an indented drawer. Found 2026-09-28.
- [ ] [IMPROVEMENT] The smaller Emacs fixes from the same doc (changes 5–8): a link-only heading that has children loads as a wrapper, keeping them; calendar days, months and years in date order; a user property key that matches one of Org's or Aleph's reserved names, in any case, takes the `slug@…` form; `:REQUIRED:` names drawer keys. Each changes a few lines of the file once.
- [ ] [QUESTION] Emacs, the decisions in `docs/plans/emacs-org-file.md`: the Library layout; `:CREATED:` in local time (a whole-file diff); datetree names for the calendar (`2026-09-24 Thursday`), so `org-capture` can file into it; keeping any `:ID:` read from the file (serves links from other files, conflicts with the lazy-ID rule); `:key+:` for a property's later values; Org's one-space rule before tags; a scheme of Aleph's own for `ref:`, if you use org-ref.
- [ ] [FEATURE] Import from Obsidian, Tana, Workflowy and Notion. Filed 2026-09-27. The spec plans exports to Markdown and OPML (§15.2) and an Obsidian vault (§15.3, post-MVP); import is the reverse, and each source needs its own reader into the org file.

### Tests & tooling

- [x] [CHORE] Tier 3 editor tests for the blur-cleanup ladder, in `OutlineItem` and in a value's `RowGestures.onBlur`: an empty block is trashed; one with children, tags or other renderings is kept; a sole link becomes a clone. Needs a small `renderInOutliner` mock factory. Notes: `docs/archive/fixes-and-improvements.md:202`.
  Status: done 2026-09-28, as e2e in `e2e/blur-cleanup.spec.ts`: an empty plain row goes; an emptied row with children, or with a tag, stays. The sole-link case was already `library-home.spec.ts`; a value cell's ladder, `property-value-editing.spec.ts` and `value-children.spec.ts`. The jsdom mock factory wasn't built: `OutlineItem` needs six contexts mocked before it renders, and the real app tests the same ladder without them. Not covered: an emptied clone (a pill row, which edits in its own mode).

## Parked

Deferred on purpose, each with what would bring it back.

- [ ] [FEATURE] Part 1 Stage 5, inverse relations: a node that property values point at shows what points at it, under a name (Lardo, the `company` of several `#pessoa`, shows "People: …"), for any property that points at nodes. Today they sit in the References panel as "Appears as company". Parked 2026-09-27. Two shapes were on the table: a live search node ("company is this node") in the Template of the pointed-at nodes' tag, Tana's way, size M, which needs a "this node" clause and templates that copy a search node's query; or a named section under Properties, set as `:INVERSE: People` on the definition, size S, unfiltered. Brings it back: choosing a shape.

- [ ] [IMPROVEMENT] Virtualize the outliner. Trigger: thousands of Library items, or a slow first paint. Foundation first: DnD state out of per-row hooks, selection that survives unmount, a hoist morph whose source row isn't mounted. Notes: `docs/archive/fixes-and-improvements.md:198`.
