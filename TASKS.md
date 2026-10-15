# Tasks

The one list of bugs, ideas and what's next for Aleph. Write anything in the
**Inbox**, in any form. Claude files each entry under its area when you ask
what's next, and moves finished items to [`docs/archive/done.md`](docs/archive/done.md)
once you've read their status.

Tags: **[BUG]** broken · **[IMPROVEMENT]** works, could be better ·
**[FEATURE]** new · **[QUESTION]** needs your decision · **[CHORE]** tests,
tooling, cleanup. Add **[CRITICAL]** to jump the queue. **[ASK FIRST]** marks
an item that waits for you: Claude asks before starting it and plans it with
you when it needs a plan, and the backlog autopilot never takes one. The order
behind Next up, and each stage's design notes, live in
[`docs/roadmap.md`](docs/roadmap.md).

## Inbox

## Next up

**Order, your answer of 2026-10-13** (after the interrogation round that answered the open items): the small answered items first (the active row's path, labelled web links, row details in a sorted list, Shift+Tab's bell on a value, filling a new default, field colours, `DONE` kept without a task tag, Cmd+F's highlights and its graded query set, a doubled search node run once, result paths, the key glyphs, the datetree names, the graph canvas, A8), then the stages: DT4 → MD2 → VZ2. Building a tagged row's text from its fields is planned next and waits for your go-ahead on the plan.

Left of that order on 2026-10-14: ~~labelled web links~~ ✅ and ~~row details in a sorted list and result paths~~ ✅ (one drawer key, `:SHOW:`) done the same day, ~~the datetree names~~ ✅ (the live files converted the same day), the graph canvas, A8, then MD2 → VZ2.

**Your Inbox of 2026-10-14** ✅ done the same day, with the drag across panes: all six entries are in [`docs/archive/done.md`](docs/archive/done.md).

Phase 1's queue, local single player, from [`docs/roadmap.md`](docs/roadmap.md) (set 2026-09-29). Each stage is one PR, planned in `docs/plans/` first.

1. **C1** ✅ shipped 2026-10-05, typography as one set of role tokens, and IBM Plex Mono as the code face ([`docs/plans/code-and-type.md`](docs/plans/code-and-type.md)). Its entry, "Typography fully tokenized", is in [`docs/archive/done.md`](docs/archive/done.md).
2. **U3c** ✅ shipped 2026-10-05, the drawn caret: 3 px, rounded ends, the accent, one caret drawn by text and pills alike ([`docs/plans/u3c-drawn-caret.md`](docs/plans/u3c-drawn-caret.md)). Its entry, "Style the caret", is in [`docs/archive/done.md`](docs/archive/done.md).
3. **C2** ✅ shipped 2026-10-05, inline code: backticks or Cmd+E, `~code~` in the file ([`docs/plans/code-and-type.md`](docs/plans/code-and-type.md)).
4. **C3** ✅ shipped 2026-10-06, code blocks: rows of kind `code`, an Org source block in the file, coloured, with a copy button ([`docs/plans/code-and-type.md`](docs/plans/code-and-type.md)). The Outliner entry "Inline code and code blocks" below.
5. **TR1** ✅ shipped 2026-10-07, the trail node: `:KIND: trail`, walked with previous and next, its junctions in References, a tag setting that joins new trails, a Kind criterion, and the breadcrumbs' "trail" renamed "path" ([`docs/plans/trails.md`](docs/plans/trails.md), TR1 as built). The Outliner entry "Trails" below.
6. **TR2** ✅ shipped 2026-10-07, recording: walks logged locally in `walks.db` beside the index, Settings › Trails › Record walks to turn it off, and `pnpm walks` to print the log; nothing else on screen ([`docs/plans/trails.md`](docs/plans/trails.md), TR2 as built). TR3's numbers are first guesses: your sessions while Aleph is being built aren't real use (your word, 2026-10-07).
7. **TR3** ✅ shipped 2026-10-07, Came by and Keep: the walk rules as data, a Walks section on each day's page, the "Came by" line under a node's title, and a kept walk as a trail on the day it was walked ([`docs/plans/trails.md`](docs/plans/trails.md), TR3 as built). The Outliner entry "Trails" below.

8. **H1** ✅ shipped 2026-10-08, the history store: every version of the org file, committed to a git repo of Aleph's own in app data by the git the app ships (3.4 MB); each names the blocks and pages it changed and who made it (Aleph, an edit outside it). Nothing on screen yet ([`docs/plans/history.md`](docs/plans/history.md), H1 as built).
9. **H2** ✅ shipped 2026-10-08, a node's history: "History" on a row's menu and the title's, the page as it was at each version, read-only, under a bar; Restore stays inside the page, a node that also lives elsewhere coming back as a copy ([`docs/plans/history.md`](docs/plans/history.md), H2). The Org file entry "Time travel and a block's history" below. H3, time travel, is Parked.

The rest of the queue comes from the decision round of 2026-10-08 and 09, on every `[ASK FIRST]` and `[QUESTION]` item (the roadmap's Gaps against other tools). Its order is yours, with Datetime first at your word ("real soon"). Each stage below names the entries it takes.

10. **DT1** ✅ shipped 2026-10-09, Datetime: a flag on Date, a duration as one range, every Date value an Org timestamp (Properties & tags, "Date becomes Datetime"). Then **DT2** ✅ shipped 2026-10-09, natural-language dates in the @ menu and Date cells (Calendar & dates), and **DT3** ✅ shipped 2026-10-09, Org's repeaters honoured on a tick (Calendar & dates, "Recurring tasks").
11. **E1** ✅ shipped 2026-10-09, inline emphasis: bold, italic, strikethrough, underline; highlight waits for your call on its syntax (Outliner).
12. **K1** ✅ shipped 2026-10-09, the command palette on Cmd+K, and `/` in a row (App & settings). Then **K2** ✅ shipped 2026-10-09, custom shortcuts as a section in Settings, with the Portuguese layout's Cmd+[ and Cmd+] (App & settings; the bracket fix waits for you to try it).
13. **TV1** ✅ shipped 2026-10-09, the Trash view, with Library, Schema and Trash folded at the sidebar's bottom (Org file & data integrity; Sidebar; [`docs/plans/trash-view.md`](docs/plans/trash-view.md)).
14. **ST1** ✅ shipped 2026-10-09, the sticky trail that grows as you scroll, starting with the section's icon (Outliner, three entries; [`docs/plans/sticky-trail.md`](docs/plans/sticky-trail.md)).
15. **V1** ✅ shipped 2026-10-09, sort, filter and group, hiding completed tasks as its first filter (Outliner; [`docs/plans/views.md`](docs/plans/views.md)).
16. **FD** ✅ shipped 2026-10-09, all five stages (FD1–FD5, [`docs/plans/fields.md`](docs/plans/fields.md)) Fields: defaults and system fields, "this node" in clauses, a mention into a field value, a clause on content kind, and a value's children (Properties & tags; Search; Org file). Its plan splits it into stages.
17. **MD1** ✅ shipped 2026-10-09, figures for PDFs, audio and video ([`docs/plans/media-figures.md`](docs/plans/media-figures.md)). Then **MD2**, annotating a PDF, waiting on two choices (Outliner), and **MD3** ✅ shipped 2026-10-09, web embeds (Outliner).
18. **W1** ✅ shipped 2026-10-09, tabs and a second window ([`docs/plans/tabs-and-windows.md`](docs/plans/tabs-and-windows.md)). Then **W2** ✅ shipped 2026-10-09, quick capture, and **W3** ✅ shipped 2026-10-09, split view (App & settings).
19. **E2** ✅ shipped 2026-10-09, text settings: three faces, a size, a width (Styling; [`docs/plans/text-settings.md`](docs/plans/text-settings.md)).
20. **VZ1** ✅ shipped 2026-10-09, virtualizing the outliner. Then **VZ2**, the calendar's continuous scrolling (Outliner; Calendar & dates). Planned 2026-10-09 ([`docs/plans/virtualization.md`](docs/plans/virtualization.md)), with measurements; its two questions answered 2026-10-09: the page's top-level rows, with `@tanstack/react-virtual`. Four stages: the typing cost (the Outliner bug, ✅ shipped 2026-10-09), the visible-rows model (✅ built 2026-10-09), windowing the top level (✅ built 2026-10-09: a page of 5,000 rows opens in 157 ms on 22 MB, from 2.1 s on 1 GB), then VZ2.

The exit stays your call on feel, after the queue.

Alongside, at any point: the ledgers ([`architecture-audit.md`](docs/architecture-audit.md): R4, R6, R12; [`design-system.md`](docs/design-system.md): D8, and D10, decided 2026-10-09), A8 from the Electron port, and the open items below. Bugs and improvements below belong to phase 1; a `[FEATURE]` joins when you pick it, and each one the round placed says where. An item tagged `[ASK FIRST]` waits for your go-ahead.

After phase 1: the mobile companion (phase 2, every question answered 2026-10-14; it opens with V2, the self-contained workspace, then M1 to M5), publishing and the first public release (phase 3), multiplayer (4) and the federation network (5), all in [`docs/roadmap.md`](docs/roadmap.md).

## Open

### Outliner

- [ ] [IMPROVEMENT] A web link's label shows an "external link" icon beside it. Filed 2026-10-14, from your Inbox ("Web Links: 1. add an "external link" icon next to the label").
  Claude, filing: a labelled link is drawn as its label in a web address's look, its address in the tooltip ("A web link with a label", done 2026-10-14, in `docs/archive/done.md`). The icon would be Fluent's `open` after the label, drawn by CSS (a masked `::after`), so it stays out of the editor's text and the caret at the label's edges works as it does now. One question: on a bare address too, or on a labelled link alone, whose label hides where it goes?
  Your answer, 2026-10-14: both, on a bare address and on a labelled link.
  Claude, 2026-10-15, autopilot: left for you, two things before code. (1) Every icon is a Fluent icon drawn by `<Icon>` (`docs/design-system.md`, Icons); inside the row's editor an element would join the text the row saves, so the icon would be drawn from CSS, a mask of the Fluent glyph on `::after`, a second way to draw an icon for the design system to take or refuse. (2) Where the caret stands at a link's end, before the icon or after it, and that what is typed there lands where the caret stands, is the feel of editing at the label's edge, which the labelled link was built with you near.
- [ ] [IMPROVEMENT] A link made by pasting an address has no label to edit. Filed 2026-10-14, from your Inbox ("2. no way to edit labels on links created by pasting a URL").
  Claude, filing: an address pasted with nothing selected is written bare (`https://…`), Org's plain link: its text is the address, and a label exists only in `[[https://…][label]]`. Two ways, to choose: the paste writes `[[https://…][https://…]]`, which Emacs shows the same and whose label is then edited in place, as any labelled link's; or the bare address stays, and the Link picker inside it gains a label field. The first keeps one rule for every link, and each pasted address is written twice in the file.
- [ ] [FEATURE] Unintentional duplicates: auto-merge a duplicate that has no children? A cleanup routine you run?
  Your note, 2026-10-05, with the Trash view: the Trash merges exact duplicates from the same place; consider the same merge everywhere later.
  Your answer, 2026-10-08: a clean-up you run. A list of nodes that share a name and a tag, each merged on your say (links, fields and children joined, one undo step), and "Merge into…" on the row menu. Nothing merges on its own: two "Notes" rows in two places aren't duplicates.
  Your answer, 2026-10-09: waits for phase 3, with import, which brings duplicates in bulk from Tana or Workflowy; the clean-up is its other half.
- [ ] [FEATURE] A copy that remembers its source: pinned, as a citation of a node as it was ("Copy as of now"), or following the source until someone edits it, with a mark when the source has changed since. F1's local half, from the 2026-10-05 brainstorm ([`docs/roadmap.md`](docs/roadmap.md), Beyond the other tools).
  Your answer, 2026-10-05: embed modes live on remote embeds (phase 3), and locally on copies that remember their source.
  Claude, 2026-10-05, filing: a clone stays the node (spec §2), so a pin lives on a copy. Template copies already work this way: a copy with `:TEMPLATE_SOURCE:` that follows its source while nobody edits it (spec §7.1). This takes that to any node. The copy keeps its text in the file, so it outlives a lost history (the Emacs test, CLAUDE.md). Showing what changed in the source needs versioning's history (roadmap, Versioning and history). Phase 3's forks (F3) and pinned remote embeds (F1) are the same copy with a remote source, so one design serves all three.
  Your answer, 2026-10-08: waits for phase 3, with pinned remote embeds (F1) and forks (F3): one design serves the three.
- [ ] [FEATURE] Block styles: headings, quotes, dividers and callouts, as Workflowy, Obsidian and Notion have them. Code blocks are the only block style today. Filed 2026-10-07, from the comparison with other tools.
  Claude, 2026-10-07, filing: the plan starts with how each lands in the file so Emacs still reads it (the Emacs test, CLAUDE.md). A quote fits C3's pattern: `:KIND: quote` in the drawer, and Org's `#+begin_quote` after it. A heading level and a callout need a drawer key. Each is a decoration on the row (rule §10).
  Your answer, 2026-10-08: waits for phase 3, the first release, with the switchers' day-one set (R1's Decide first).
- [ ] [FEATURE] Annotate a PDF, as Logseq does: a passage selected in an open PDF becomes a quote block, linked to its place in the PDF, and a click on the block opens the PDF there. Filed 2026-10-08, from your answer on PDF figures: "If the clippings can be solidly linked to the PDF and persisted in the .org, this would be worth exploring."
  Claude, 2026-10-08, filing: they can. Logseq renders with pdf.js (Mozilla, Apache 2.0) and keeps each highlight as a block with its page and position. Org has a convention for the same link: org-noter keeps a note's place as `:NOTER_PAGE:` in its drawer, so a clipping's page and position as drawer keys reads in Emacs too. A new dependency (pdf.js), which the figure above can share.
  Your answer, 2026-10-08: joins phase 1, after the PDF figure. Each clipping is a quote block under the row that holds the PDF, in page order, as org-noter keeps them.
  Claude, 2026-10-09, autopilot: left for you, two choices before code. (1) The viewer: a passage selected in Chromium's PDF viewer, which MD1 opens as you chose, can't be read by the app (the viewer is a plugin in its own process). Clipping needs Aleph's own viewer, drawn by pdf.js with a text layer, which MD1 already ships: it would replace Chromium's in place, losing its toolbar (search, zoom, print, thumbnails) unless rebuilt; or both stay, Chromium's to read and Aleph's opened by "Clip from this PDF". (2) The quote in the file: a heading whose text is the passage, with `:NOTER_PAGE: (3 . 0.42)` (org-noter's page and height) in its drawer; or an empty heading with the passage in a `#+begin_quote` block under it, as a code block keeps its code (C3), which Emacs folds and reads whole. Recommended: both viewers, and the `#+begin_quote` form.
  Your answers, 2026-10-13: (1) Aleph's viewer alone, replacing Chromium's everywhere, with search, zoom and thumbnails built in MD2 itself ("right now"); print left out (your answer, same day: print from Finder or Preview). (2) The `#+begin_quote` form, its page and place as `:NOTER_PAGE:` in the drawer.
- [ ] [IMPROVEMENT] On a windowed page (200 top-level rows or more, VZ1 stage 3), Select All, the progressive expand and collapse (Cmd+Opt+→/←), a selection's actions and the undo wash reach the mounted rows, which are the rows around the view. Cmd+A on the Library then Delete would delete a window's worth, which is what the user would see selected. Filed 2026-10-09 by Claude, from stage 3.
  Claude, filing: the model lists every top-level key already (`lib/visible-rows.ts`, a list's keys), so the step is rows the model knows without an element, their facts from the page's entries, for Select All and the actions that read a row's placement and parent; the undo wash and the expand that reads a row's box stay on mounted rows. `docs/plans/virtualization.md`, stage 3's limits.
  Claude, 2026-10-10, autopilot: looked at and left. A row the window leaves unmounted has its key in the model and nothing else (`RowsModel` holds a row's facts once the row registers), and every selection action reads a row's element (`VisibleRow.el`, required): Select All, delete, the moves, Move to…, copy. The step is the window registering facts for every entry from the page's entries, and an element that may be null through each action. That is a change to plan with VZ2, too wide for a quiet session. Stopped before code.

### Properties & tags

- [ ] [FEATURE] [ASK FIRST] "Build tagged row text from fields. Like Tana. grill me with questions and plan." Filed 2026-10-10, from your Inbox.
  Claude, 2026-10-10, autopilot, filing: in Tana a supertag can set a node's title from its fields (a title expression such as `${name} · ${date}`), so a tagged row's text is built and kept current as the fields change. Here the text is the heading in the file, so the plan settles what the file holds (the built text, as a plain heading, so Emacs reads it; the expression on the tag, a drawer key), what a row whose text is built does when typed into, and how a rename of a value flows into every heading built from it. Waits for your session: questions first, then a plan in `docs/plans/`.
  Your answers, 2026-10-13, the grilling (example: a meeting tag building "Irene Duarte · 16 Oct" from `participantes` and `data`). (1) Typing: the expression can hold the row's own typed text as a token, `{text} — {participantes} · {data}`, so "Kickoff" is typed and the rest stays built; with no `{text}` in it, the text is read-only and a click opens the fields. (2) An expression set on a tag already in use rebuilds every tagged row, and no row's original text is lost: it is kept, and can be put back or used as `{text}`. (3) Two tags with expressions on one row: the first tag added builds it; the other's is ignored there, said in the row's tag menu. (4) An empty field drops out with its separator. (5) In the file the heading holds the built text, for Emacs, and the row's typed text (the original a rebuild replaced included) is a drawer key, `:TEXT:`, written only on a built row. (6) A built heading edited in Emacs: the edit wins at the next load and building stops for that row; `:TEXT:` keeps the typed part, and "Build text from fields" on the row's menu turns it back on. (7) Dates are written as the cell shows them ("16 Oct"). (8) The building tag removed from a row: its text goes back to `:TEXT:`, the key goes, one undo step with the removal. Next: the plan in `docs/plans/`, then your go-ahead.
- [ ] [IMPROVEMENT] When a tag in use is deleted, the warning offers to replace it with another tag. Plan it: a replace is a merge, so it needs answers for nodes that already carry the other tag, for the fields the old tag bound, and for saved queries, which a rename rewrites and a delete leaves alone ([`docs/plans/tag-deletion.md`](docs/plans/tag-deletion.md)).
  Your answer, 2026-10-08: a replace merges as a rename does. A node that already has the other tag keeps one; values move to the new tag's fields of the same name, and the rest stay as ad-hoc keys (Properties & tags, now a feature of their own); saved queries are rewritten as a rename rewrites them.
- [ ] [FEATURE] Ad-hoc keys. There's no gesture to give a block a key none of its tags binds, and search nodes query definitions only, so an ad-hoc key (one typed in Emacs, or left when a binding went) can't be searched; under "Match all" with a tag clause, even a field those blocks carry ad hoc can't be. Draft 18 had both. Add them, or record ad-hoc keys as leftovers only? Found 2026-09-29 by the spec audit.
  Your answer, 2026-10-08: both, as Draft 18 had them: a gesture to give any block any key, and search clauses over any key in the file. Fields no longer come from tags alone.
  Your answer, 2026-10-09: waits for phase 3, with import: an Obsidian note's frontmatter is a set of ad-hoc keys, and import needs them to land anywhere.

### Search

- [ ] [IMPROVEMENT] Cmd+F's order and highlight for a phrase. "porque é que deixei" lists "E ganhei uma coisa que não esperava: escrevo mais, porque deixei de ter d…" first, and the node "Porque é que deixei de organizar notas em pastas" (`:artigo:`) second. Your words, 2026-10-15, with a screenshot: "this query should return the tagged node above the others. for one, because it's tagged, and tagged items should be prioritized in case of a tie. but especially because the first result here isn't as close to the query as the second one. and a third point: the second result matches the query exactly, but the "é" was left out of the highlight."
  Claude, filing: why it reads so today (`rankOneList`, `search-rank.ts`; `word-match.ts`). Both results hold every word of the query of three letters or more ("porque", "que", "deixei"), so the word lift (`sharedWordShare`, 0.1 × the share) is equal, and the meaning score decides; it ranked the long sentence higher. Only a block whose whole text is the query is put first (`pinned`): a title that starts with the query, or holds it as a phrase, gets nothing for it. A tag plays no part in the order. The highlight leaves out words under three letters beside longer ones (`meaningfulWords`), so "é" goes unmarked even inside an exact phrase. Three changes, then: the query found as a phrase (its words in order, accents and case aside) lifts a result, a title most; a tag breaks a tie; and a phrase found whole is highlighted whole, its short words included. To measure on your 21 marked searches (`pnpm test:cmdf`) before and after, so the order they settled doesn't slip.

### Graph

- [ ] [IMPROVEMENT] Render the graph on a canvas, for 60fps zoom at real size. The SVG view repaints ~2,800 elements a frame on `showoff.org`, so zoom runs near 30fps. Filed 2026-10-01, by Claude, from the hover fix above.
  Your answer, 2026-10-13: Canvas 2D by hand: d3-force and d3-zoom kept, nodes, edges and labels drawn on one canvas, hover and click by hit-testing, no new dependency.
  Claude, 2026-10-14, autopilot: sized, not started. `GraphView.tsx` (1,950 lines) draws more than nodes, edges and labels: the semantic zoom's per-label fades, tag rings and the tag glyph, gradient edges, a hovered node raising its neighbours, d3-drag with undoable positions, search and focus highlights, the tuning panel; `tag-colours.spec.ts` and the graph specs read its SVG. A stage of its own, with a look at the result side by side.

### Calendar & dates

- [ ] [FEATURE] Calendar continuous scrolling mode. As an alternative to the paged view currently implemented, users will be able to choose to view their day nodes in one continuous "page". Previous/Next day should be kept along with jump to day (calendar picker), but sticky. Consider performance issues of loading a potentially gigantic number of days: virtualization may be needed, and lazy loading. Animating the jump to day, while ensuring near-immediate availability of previous and following days, is also important. Plan if you think it's warranted here. Filed 2026-09-28.
  Claude, 2026-09-28, filing: a plan, yes. It needs what the parked "Virtualize the outliner" item lists as its foundation (drag state out of per-row hooks, a selection that survives unmount, a hoist morph whose source row isn't mounted), and its sticky day controls claim the top of the view that the sticky breadcrumbs and stacking headings under Outliner claim too.
  Your answer, 2026-10-08: joins phase 1, after virtualizing the outliner (Outliner), its foundation. Its sticky day controls are designed with the sticky breadcrumbs, which claim the same top of the view.
  Claude, 2026-10-09, autopilot: waits on VZ1's two questions; its stage is the last in `docs/plans/virtualization.md`.
  Your answers, 2026-10-13, for VZ2's plan: every day shows, an empty one as a heading you can type under (which makes it, as a day is made today); newest first, today at the top and the past below, future days above it; the mode is a setting in Settings › Calendar, with no toggle in the day controls; each day shows everything its page shows (its rows, Walks, references).

### Sidebar

- [ ] [FEATURE] Reorder pinned nodes by dragging from anywhere on the item, animated live. The search clause rendering work is the reference.
  Looked at 2026-09-27, not built: the pinned tree draws its own rows (`PinnedNode`), the parallel renderer the audit files as R4, and CLAUDE.md §10 says to consolidate before building next to one. The move itself is ready (a pin is a placement under Favorites, and `recordMovePlacement` undoes it). Two ways: R4 first, so the rows are `OutlineItem`s and drag comes with them; or drag on `PinnedNode` now, knowing R4 redoes it. Your call.
  Your note, 2026-10-07, from the Inbox: allow reordering of pinned nodes.
  Claude, 2026-10-07, filing: the roadmap has since settled the order above (phase 1, "Alongside"): R4 first, then dragging. As `OutlineItem`s the pins would also take the rows' move keys, Cmd+Shift+↑ and ↓, so they could reorder from the keyboard as soon as R4 lands.

### App & settings

- [ ] [FEATURE] The app icon in light and dark, made in Icon Composer: you make the `.icon`; electron-builder 26.15.3 here builds it (`mac.icon` pointing at it, compiled by `actool`), which needs Xcode 26 installed. macOS then renders it with its own effects in each appearance, in the Dock, Finder and Launchpad, open or closed, following the macOS appearance. Filed 2026-10-07, from the session: "I'll eventually create it with Icon Composer."
  Your answer, 2026-10-13: not ready; `icon dark.png` and `icon light.png` at the repo root are drafts.
- [ ] [FEATURE] UI translation, starting with Portuguese (PT) and French, built so another language is a data change. Chosen in the settings pane.
  Your answer, 2026-10-08: waits for phase 3, the first release: others first see the app then, and phase 1's strings still change daily.
- [ ] [FEATURE] Sync between your own devices, built into Aleph, as Workflowy, Tana and Notion have and Obsidian sells as Sync. Today you bring your own sync (spec §4.3), safe while one machine runs Aleph at a time. Filed 2026-10-07, from the comparison with other tools.
  Filed as parked 2026-10-07: bring-your-own sync is the design on record (spec §4.3), and phase 4's Decide first asks whether its collaboration machinery becomes sync between the author's devices (`docs/roadmap.md`). Brings it back: that question, or a conflict between two machines.
  Your answer, 2026-10-08: out of Parked, waits for phase 4, multiplayer, whose machinery it shares (its Decide first, "The author's own devices").
- [ ] [FEATURE] Allow different windows to load different workspaces. Filed 2026-10-09, from your Inbox.
  Claude, filing: today the main process opens one workspace (its index, its writer, its history repo: `workspace-index.ts`), and every window and tab shows it (W1, [`docs/plans/tabs-and-windows.md`](docs/plans/tabs-and-windows.md)); the switcher changes the workspace of the whole app. Two ways, to decide before a plan: the one process holding several workspaces at once, every IPC call and every bump naming its workspace, which touches the whole main-process surface; or a process per workspace, each with its own windows, which keeps the services as they are and has the switcher open a second instance. Quick capture, the palette's actions and the sidebar's pins would each need to know which workspace they address.
  Your answers, 2026-10-13: one app, a workspace per window: the main process opens each workspace once and serves each window from the one it shows, quick capture landing in the workspace of the main window used last. Waits for phase 3, the first release.

### Styling

- [ ] [IMPROVEMENT] I feel that the chrome and accent color picking mechanism still doesn't allow as much expression as it could. Even at the top of the band, accent colors look to bland, and reducing the saturation of chrome in light makes everything near-white. Let's consider two 1D Hue pickers, and one 1D vibrancy/lightness control, their limits being whatever accessible contrast rules enforce. I'm open to challenges and suggestions as always. Filed 2026-10-06, from the Inbox.
  Claude, 2026-10-06, filing: this reopens two decisions of 2026-10-01 ([`docs/plans/appearance-settings.md`](docs/plans/appearance-settings.md)): one 2D pad per colour (hue × saturation), and Aleph fixing the lightness, which is why the label on the accent (`--accent-on`) never flips. A lightness control needs that label to flip by the colour's lightness, which the selected pill's fill now does (design-system D51), so it's within reach. The bland top of the band is the cap on `--accent-c` (the guardrails keep the accent readable on the tint); the near-white light chrome is D42's `--light-drop`, which only buys lightness above the default saturation. For the plan: whether the vibrancy control drives chroma, lightness or both, per theme or one for both, and what contrast floor bounds it (text on the accent, the accent on the chrome).
  Your answer, 2026-10-09, the design: two 1D hue pickers, and a third control that drives chroma, with lightness yielding wherever contrast would fail; one setting for both themes, mapped into each theme's range. The floor is WCAG AA: 4.5:1 for text on the accent, 3:1 for the accent on the chrome.
- [ ] [FEATURE] Icons: an emoji or an icon on a node or a tag, shown beside its title and in its pills, as Notion's page icons are. A tag has a colour today. Filed 2026-10-07, from the comparison with other tools.
  Claude, 2026-10-07, filing: in the file, a drawer key (`:ICON:`), written only when set.
  Your answer, 2026-10-08: waits for phase 3, the first release: a Notion switcher's habit, designed then with the tag colours.

### Org file & data integrity

- [ ] [FEATURE] Where a block came from: `:ORIGIN:` in its drawer when it wasn't typed in Aleph (pasted, written in Emacs, captured on the phone; later, copied from another author or forked), and a search criterion over it. F6 from the 2026-10-05 brainstorm (provenance).
  Claude, 2026-10-05, filing: the brainstorm's payoff, "AI-written blocks I haven't edited", waits on AI, which is parked and undecided (spec §16). Without it the origins are the ones above. The key is written only when it differs from the default, the way an empty field writes nothing, so a typed block's drawer gains no line. Two things for its plan. Whether an Emacs edit counts as an origin: P2 knows the file changed outside Aleph, and a load can tell which headings changed. And whether "edited since" is tracked, or read from `:UPDATED:`. Whether a published block carries its origin is phase 3's (roadmap, Open decisions).
  Your answer, 2026-10-08: waits for phase 2, with the phone's captures, the first origin worth marking.
- [ ] [FEATURE] Import from Obsidian, Tana, Workflowy and Notion. Filed 2026-09-27. The spec plans exports to Markdown and OPML (§15.2) and an Obsidian vault (§15.3, post-MVP); import is the reverse, and each source needs its own reader into the org file.
  Claude, 2026-10-07: every switcher needs it on day one. R1's Decide first asks whether import is part of onboarding (`docs/roadmap.md`, phase 3), and each source's reader is its own plan.
  Your answer, 2026-10-08: waits for phase 3, the first release: a switcher needs it on day one (R1's Decide first).
- [ ] [FEATURE] Live reload: pick up edits made to the org file outside Aleph (Emacs, `git pull`) without a restart. The archived sketch targets the Rust backend; its gotchas still apply (watch the directory, ignore our own writes, reload in one transaction, debounce). Notes: `docs/archive/fixes-and-improvements.md:285–346`.
  Claude, 2026-09-30, from P1's plan: at 100,000 blocks a rebuild takes 11.5 s, so live reload needs two things P1 leaves to it. A catch-up per heading: parse the file (0.3 s), compare it with the text Aleph last wrote by `:ID:`, and apply the headings that changed through the load's rules, with a test holding that equal to a rebuild. And the load in a worker, so a rebuild runs behind an open window. P1's recorded hash also lets the flusher see an edit made while Aleph runs, which the next write overwrites today (spec §3.2).
  Parked 2026-10-07, at your word: defer it until everything about local single player is fleshed out. Brings it back: phase 1's exit, since phase 2's capture filing needs the same watcher (`docs/roadmap.md`, phase 2's notes); or an outside edit lost to a save.
  Your answer, 2026-10-08: out of Parked, waits for phase 2: M2 files the phone's captures as they arrive through the same watcher, so one build serves both (phase 2's Decide first, question 2).
- [ ] [FEATURE] X1, export: any block or subtree to org, Markdown (Obsidian-flavoured), OPML and HTML (spec §15.2). Parked 2026-09-30, at your word ("Defer this"). Brings it back: your call; import (Org file & data integrity) is its reverse, and the two fit the first release's onboarding (phase 3, R1). The write-up is in `docs/roadmap.md`, Parked in phase 1.
  Claude, 2026-10-07: the comparison with other tools adds printing and a PDF export, which Notion and Obsidian offer; X1's HTML could feed both.
  Your answer, 2026-10-08: out of Parked, waits for phase 3, the first release, with import: the onboarding pair (R1's Decide first).

### Tests & tooling

- [ ] [CHORE] `e2e/view-fade.spec.ts`, "a hoist runs no fade of the view, and its rows fade in under the title's morph": the first frame with the title shows the rows at opacity 0.6 where under 0.6 is expected, about one run in two: once in the whole suite (594 of 596 passed), 2 of 6 alone on today's build and 3 of 6 on the build before the session (5526c7be), so not a regression. A frame-timing bound at its edge. Filed 2026-10-15 by Claude, autopilot.
- [ ] [CHORE] `e2e/sidebar-return.spec.ts`, "Home returns to its own view of a node a link opened from the Library", failed once in the full suite (566 of 569 passed, the other two a spec the `:key+:` change had left behind, fixed) and passed 4 of 4 alone. Filed 2026-10-13 by Claude, from the autopilot's suite run. If it shows again, take its failure output first.
- [ ] [CHORE] `e2e/value-pick-focus.spec.ts`, "a pick keeps the caret in its cell, right of the new pill, and Enter adds the next value": the pill reads `data-slot="selected"` where `caretRight` is expected, about one run in two. Filed 2026-10-10 by Claude, from the autopilot's suite runs.
  Claude, 2026-10-10, autopilot: not a regression of the day's work: on the session's starting build 1 of 1 passed, on a build from mid-session 2 of 3 failed, on the day's last build 2 of 2 failed and then 3 of 3 passed; the same race the fix of 2026-10-09 named, where the keeper's 60 ms restore lands after `onPicked` placed the caret, and the widget, focused a second time with no slot hint, reads `selected`. Stopped there: the fix is in the keeper or the widget's focus, a choice for a session with you, and the spec passes often enough that the suite's full run is still the check.
  Claude, 2026-10-11, autopilot: the same on tonight's build: once in the whole suite (546 of 547 passed), 2 of 4 alone.
  Claude, 2026-10-12: 3 of 10 alone, both with the stuck-list fix (Properties & tags) and on the build before it, so that fix leaves it as it was.
  Claude, 2026-10-14: once in the whole suite on the datetree names build (592 of 596 passed), 1 of 3 alone on it, and 2 of 4 alone on the build before it.
- [ ] [CHORE] `e2e/code-blocks.spec.ts`, "Backspace in an empty code block makes it a plain row; undo brings the code back": the two Cmd+Z after the Backspace bring the block back empty, 2 runs in 4 on the code before VZ1's stage 2 and 2 in 3 on it (2026-10-09), so it is a race in the undo of a typing run closed by a kind change, there before the stage. Filed 2026-10-09 by Claude, from stage 2's suite run.
  Claude, 2026-10-10, autopilot: tried to reproduce on the day's build: 4 of 4 alone, 2 of 2 runs of its file with `inline-code.spec.ts`, and once more in the whole suite (528 tests), all passing; stopped because there was nothing to fix against. Read from the code, the one race left is in the editor: the row's typing run is still open when the kind batch records, so the two steps' order depends on when the 300 ms save fires. If it shows again, that is where to look.
  Claude, 2026-10-14, autopilot: failed once in a run of three code specs (13 of 14 passed), then passed alone; and once in the whole suite the same night (582 of 583 passed).
- [ ] [CHORE] Tauri and Supabase leftovers: `packages/desktop/vite.config.ts` (the `TAURI_` env prefix, port 1420, `chrome105`), still used by the package's `build` and `dev` scripts; `shared/types/commands.ts` ("mirrors Rust structs", no importers); empty `src-tauri/` folders on disk; `docker-compose.yml` building a Dockerfile that doesn't exist, with Supabase variables; the API's config requiring Supabase env, its Bearer-token stub, and `.env.example`. The API's part goes with phase 3's N3. Found 2026-09-29 by the spec audit.
  Claude, 2026-10-05, autopilot: the desktop part is gone. `vite.config.ts` went, and the package's `build` and `dev` scripts run electron-vite, as `package` already did; `shared/types/commands.ts` went with its re-export. Left: `src-tauri/` is not empty, it holds 2.8 GB of untracked Rust build output (`target/`) and a `.claude` folder, so deleting it is yours to do; the API's part goes with N3.
  Claude, 2026-10-09, decision round: `src-tauri/` is gone from disk (checked), so nothing here waits on you. Left: the API's part, with phase 3's N3.

## Parked

Deferred on purpose, each with what would bring it back.

- [ ] [FEATURE] Shift+Enter makes children in quick capture's draft, the box growing to the window's height and scrolling past it. Filed 2026-10-11, from the session: "i'd like Cmd+Enter and Shift+Enter to work in the quick-add bar too." (Cmd+Enter was the bug above.)
  Claude, 2026-10-11: the growing box is no problem; the draft is. Each child is another draft row, and the outline's keys under it (Enter for a sibling, Tab, Backspace merging, moving, a paste of lines) are main-process writes. Three ways: a scratch index of the draft's own in app data, where the same services run, landed in today through the rows clipboard (recommended); a copy of the outline's logic for drafts in the window (duplicated logic, against rules §1 and §2); or the draft tree in the real index, hidden from every reader. Keys: Enter in a child makes the next child, Enter on the top row or Add lands the tree.
  Your answer, 2026-10-11: "Let's park the extra features for now. There are important bugs." Brings it back: your word.
- [ ] [QUESTION] Glass for quick capture's menus, and maybe its box. Filed 2026-10-11 by Claude, from item 6 of your look at quick capture's window (App & settings). A backdrop filter can't reach the app behind a see-through window, so the menus there are opaque for now, the glass as it reads over a blank page. Real glass over the app behind needs macOS's own material: a small native window under each menu (and the box), placed and sized as the menu moves, its corners matched to the menu's. Worth it, or opaque is fine?
  Your answer, 2026-10-11: "nevermind the glass for now." Brings it back: your word.
- [ ] [IMPROVEMENT] A backdrop behind the graph: something subtle and far away that moves with pan and zoom in parallax. Besides the eye-candy, it gives the graph a more material existence and somewhere to live, gives subtle context for the motion being made, and a notion of a "fixed" reference frame. A pattern of dots, a faint glow, or something else Claude suggests. Filed 2026-10-07, from the Inbox.
  Claude, 2026-10-07, filing: pan and zoom are d3-zoom's transform on the SVG (`GraphView.tsx`). A backdrop painted as a CSS background on the graph's container, its offset a fraction of the pan and its scale a damped power of the zoom, adds no SVG elements, so it costs nothing against the ~30fps zoom the canvas item below is about. Suggested: a sparse dot grid with a faint glow at the graph's centre of mass, so the glow says where the graph is when you pan away. It's a visual token, so it starts as a `design-system.md` entry; with Reduce Motion on, the backdrop moves 1:1 with the graph.
  Your answer, 2026-10-09: the suggestion, a sparse dot grid and a faint glow at the graph's centre of mass.
  Parked 2026-10-11, at your word ("not a fan of the calendar backdrop. can you stash it, so that it's out of the code, but still recoverable"; the graph's, since the calendar has none): built the night before as ea12af0, a dot grid and a faint glow at the graph's centre of mass, in parallax, by transform alone (design-system D84). Taken out by a revert commit. Brings it back: your call, with a look in mind; `git cherry-pick ea12af0` restores it whole, tests and docs included.

- [ ] [IMPROVEMENT] "about special nodes bullets. I like it better now, but it's possible that the chosen color for resting bullets doesn't ensure enough contrast with the circle. we may need to revise our choice of colors for all the bullets." Filed 2026-10-10, from your look, with a screenshot: a collapsed search node's magnifier and a collapsed row's dot, each resting in its halo.
  Claude, filing: the halo is the glyph's own colour, faint (D30: `.outline-item-bullet-halo`, the fill at a low alpha), so a glyph resting one step lighter sits in a disc of the same hue a step lighter still, and the two come close in the dark theme. A revision would set the ladder's steps for the glyph and its halo together, in both themes, against a contrast floor: a design pass over D30's table, for your eye, with the tinted and the untinted glyphs and the clone diamond in one sheet.
  Parked 2026-10-13, at your word: "they don't look too bad right now." Brings it back: a bullet you can't read against its halo. The plan then: a 3:1 floor between glyph and halo in both themes, and one sheet of every bullet for your eye.

- [ ] [IMPROVEMENT] Locale-aware display of numbers in read-only views.
  Claude, 2026-09-28: no read-only view shows a number value today; every value cell is an editor. This needs a display form in cells that aren't focused, formatted for the OS locale, swapped for the raw form on focus, and the formatted text must never be saved. M. Worth it now?
  Parked 2026-10-08, at your word. Brings it back: a read-only view that shows numbers, such as group labels (Sort, filter and group) or T8's tables.

- [ ] [FEATURE] Edges named by their field: a value's edge carries its field's name (on hover, and as a label once zoomed in), points from the block to the value, and can be filtered by field. Today every link draws as the same plain, undirected line (spec §12.3). F4's graph half, filed 2026-10-05 with "Turn a mention into a field value" (Properties & tags).
  Parked 2026-10-08, at your word, with the local graph and graph filters (Parked), since a filter by field is one of them. Brings it back: those coming back.

- [ ] [FEATURE] Cover images: an image across the top of a hoisted page, as Notion's covers are. Attachments already bring images in (spec §4.2a). Filed 2026-10-07, from the comparison with other tools.
  Parked 2026-10-08, at your word: a page decoration with little use in an outline. Brings it back: a page you want to dress.

- [ ] [FEATURE] Themes and custom CSS: a stylesheet of your own on top of the app, as Obsidian's themes and CSS snippets are. Light and dark exist today, with the tint and accent pads (spec §13.4). Filed 2026-10-07, from the comparison with other tools.
  Claude, 2026-10-07, filing: the design system's tokens (`docs/design-system.md`) are the surface to open; a stylesheet aimed at raw selectors breaks with each release.
  Parked 2026-10-08, at your word: the tokens still change (D8 and D10 are open), and every token opened is a promise to keep. Brings it back: the tokens settling, or a switcher who asks.

- [ ] [FEATURE] Vim mode for the text in rows, as Obsidian offers. Filed 2026-10-07, from the comparison with other tools.
  Claude, 2026-10-07, filing: rows are plain contenteditable (spec §10.1), so a modal layer on them is its own design. On the Mac, Ctrl chords already go to the text as Emacs keys.
  Parked 2026-10-08, at your word. Brings it back: a switcher who asks.

- [ ] [FEATURE] An API: a way for scripts and other apps to read the workspace and add to it (a local endpoint, a URL scheme, or an MCP server), as Tana's Input API, Notion's API and Obsidian's URI scheme offer. Filed 2026-10-07, from the comparison with other tools.
  Claude, 2026-10-07, filing: rule §11 asks the same question as for plugins: whether what a caller writes waits for approval each time, or a caller you trust writes directly.
  Parked 2026-10-08, at your word, except the URL scheme, which joins phase 1 (App & settings). Brings it back: a script or an app you want to read the workspace or add to it, or Claude through an MCP server; each write waits for your approval.

- [ ] [FEATURE] Plugins: extensions written by others and loaded by Aleph, as Obsidian's community plugins are. Nothing plans one; Functions (spec §6.8) and its extensibility path come closest. Filed 2026-10-07, from the comparison with other tools.
  Claude, 2026-10-07, filing: a plugin that writes content is an outside writer, so rule §11 holds: its writes wait for your approval. Rule §1 keeps it off the database; it would go through the data service, as components do.
  Parked 2026-10-08, at your word: a stable surface, a security model, and others to write them, none of which exist before the release. Brings it back: outside code already using Aleph's API (Parked).

- [ ] [FEATURE] A web clipper: a browser extension that saves a page, a selection or a link into the workspace, as Notion's and Obsidian's clippers do. Filed 2026-10-07, from the comparison with other tools.
  Claude, 2026-10-07, filing: a new package (CLAUDE.md). The extension reaches a running Aleph, or drops a file Aleph files later, as phase 2's captures do.
  Parked 2026-10-08, at your word: a new package and a browser store listing for a habit nobody has asked for yet. Brings it back: a page you wanted to keep and couldn't; phase 2's capture filing (M2) would be its backend.

- [ ] [FEATURE] Reminders: a notification at a date and time, for a task or any block, as Notion's reminders do. Filed 2026-10-07, from the comparison with other tools.
  Claude, 2026-10-07, filing: three things meet here. A time of day needs Datetime (Parked), whose trigger is reminders. A due date can already be a Date field on a tag, and Org's own `SCHEDULED:` and `DEADLINE:` are kept from Emacs, read-only (spec §5.1), so the plan picks what a reminder reads. And a notification needs Aleph running, or a helper that is.
  Parked 2026-10-08, at your word, with Datetime (below), which it stands on. Brings it back: a reminder you set somewhere else for want of one here, or Datetime coming back.
  Your answer, 2026-10-09: stays parked, though Datetime has joined phase 1; a notification also needs Aleph running, or a helper.

- [ ] [FEATURE] A local graph and graph filters: the graph around one node, to a depth you pick, and filters by tag and date, as Obsidian's local graph and its filters do. Spec §12.7 lists filtering by tag, depth or date as not built; "Show in graph" on a row finds it in the whole graph today. Filed 2026-10-07, from the comparison with other tools.
  Parked 2026-10-08, at your word. Brings it back: your call, or a graph too dense to find a node's neighbours in.

- [ ] [FEATURE] Find and replace: find a word or a phrase across the workspace, or in the open view, and replace it everywhere at once, in one undo step, as Obsidian does within a note. Cmd+F finds blocks today; nothing replaces. Filed 2026-10-07, from the comparison with other tools.
  Claude, 2026-10-07, filing: a replace edits many blocks through the data service, so the plan settles what it leaves alone: pill labels (they follow their node), code blocks, tag names and field values.
  Parked 2026-10-08, at your word: of the four tools only Obsidian has it, within one note, and pills already follow renames. Brings it back: a change you had to make by hand across many rows.

- [ ] [FEATURE] Formulas and rollups: a field computed from other fields, or from the blocks a search finds (a count, a sum), as Notion and Obsidian's Bases have. This is Functions (spec §6.8, designed in Draft 18, in the roadmap's Unscheduled list), whose block-query primitives include `count` and `sum`. Filed 2026-10-07, from the comparison with other tools.
  Claude, 2026-10-07, filing: spec §6.8 lists three things built since Draft 18 that its design would meet as written (tags filing in the Library, templates, tasks as Org keywords), so it needs a planning pass before any code.
  Parked 2026-10-08, at your word: Draft 18's design needs a full planning pass against what's built, and the roadmap keeps Functions in Unscheduled. Brings it back: a count or a sum you keep doing by hand.

- [ ] [FEATURE] Tables in the outline, as Obsidian's Markdown tables and Notion's simple tables. Org has a table syntax of its own, which Emacs edits natively. Filed 2026-10-07, from the comparison with other tools.
  Claude, 2026-10-07, filing: a table spans several lines and a note holds one, so a table would be a block kind, as a code block is (C3). It is separate from T8's table view (Parked), which shows a search's results with fields as columns.
  Parked 2026-10-08, at your word. Brings it back: wanting a table in the outline, or an import (phase 3) that brings tables from Obsidian or Notion.

- [ ] [FEATURE] Math: LaTeX inline and as a block, rendered, as Obsidian and Notion do. Org reads `\(…\)` and `\[…\]` as LaTeX fragments. Filed 2026-10-07, from the comparison with other tools.
  Claude, 2026-10-07, filing: rendering takes a library (KaTeX, MIT), a new dependency.
  Parked 2026-10-08, at your word: nothing in your use asks for it yet, and it adds a dependency. Brings it back: writing a formula.

- [ ] [FEATURE] Diagrams: a Mermaid code block drawn as its diagram, as Obsidian and Notion do. Filed 2026-10-07, from the comparison with other tools.
  Claude, 2026-10-07, filing: C3's code blocks already keep `#+begin_src mermaid` as written. This adds a rendering of the block, a decoration (rule §10), and a dependency (Mermaid, MIT).
  Parked 2026-10-08, at your word: Mermaid is a large dependency for a decoration nothing asks for yet. Brings it back: writing a mermaid block you want to see drawn.

- [ ] [FEATURE] H3, time travel: the outline and search nodes as of a date, opened from a day's page or the history bar's calendar ([`docs/plans/history.md`](docs/plans/history.md)). Parked 2026-10-08, at your word, while H2 was planned. Brings it back: your call. H2's past pages already keep links in the past, so most of it would be a way to pick a date.

- [ ] [FEATURE] Never record a block: a setting that keeps a block's visits out of the walk log (TR2, [`docs/plans/trails.md`](docs/plans/trails.md)). Parked 2026-10-07, at your word: sharing's privacy features cover what leaves the machine, and the log holds IDs and times of nodes already on the same disk. Brings it back: a walk you'd rather Aleph hadn't kept.

- [ ] [FEATURE] Pills and links inside a note, counted as references like a row's. Left out of O6 by decision. Parked 2026-10-01, at your word ("i'd do fine without links in notes"). Brings it back: wanting a link in a note, or an import that brings notes with links.
  Claude, 2026-10-07: the comparison with other tools counts it for Workflowy, whose notes hold links, so a Workflowy import is the second trigger above.
  Your answer, 2026-10-08: stays parked, on the triggers above.

- [ ] [FEATURE] T8, table view in search nodes: a search node scoped to one tag shows its results as a table, the tag's fields as columns, cells editable in place, sort by column, a row added at the bottom. Parked 2026-09-29: it needs more planning than it's worth now, and it isn't a priority. Your comment: "i will want other views eventually, even besides table. but they will be applicable everywhere in the outline, not just search nodes." So it comes back as views for any part of the outline, the table one of them, a larger stage than T8. Brings it back: your call, when those views become a priority. The old write-up is in `docs/archive/roadmap-shipped.md`.
  Claude, 2026-10-07: the comparison with other tools names the views a switcher expects: table, board, calendar, gallery and list (Notion and Tana; Workflowy's boards; Obsidian's Bases).
  Your answer, 2026-10-08: stays parked; sort, filter and group (Outliner) join phase 1 first, group's headers included, and the views come back once those have been lived with.

- [ ] [FEATURE] Part 1 Stage 5, inverse relations: a node that property values point at shows what points at it, under a name (Lardo, the `company` of several `#pessoa`, shows "People: …"), for any property that points at nodes. Today they sit in the References panel as "Appears as company". Parked 2026-09-27. Two shapes were on the table: a live search node ("company is this node") in the Template of the pointed-at nodes' tag, Tana's way, size M, which needs a "this node" clause and templates that copy a search node's query; or a named section under Properties, set as `:INVERSE: People` on the definition, size S, unfiltered. Brings it back: choosing a shape.
  Claude, 2026-10-09, autopilot: FD2 built what the first shape needed, a "this node" value and Template copies that carry a search node's query: a search node "company is this node" in #empresa's Template lists, on each company, the people whose company it is. Only the choice is left.
  Claude, 2026-10-07: Notion users know this as a two-way relation, a property that shows on both ends.
  Your answer, 2026-10-08: stays parked, though clauses relative to the search node (Search) join phase 1, which the first shape needs.

- [ ] [BUG] macOS Mission Control: the window renders correctly at first, but dragged to another Desktop space it turns blank (invisible, transparent), with only its shadow showing.
  Claude, 2026-09-28, read from the code (reproducing it needs a drag in Mission Control): the window is transparent under a `sidebar` vibrancy (design-system D17). Chromium stops producing frames for a window macOS reports as covered, and a transparent window with no frame shows only its shadow, which matches. Two candidate fixes: keep painting covered windows (the `disable-backgrounding-occluded-windows` switch, a battery cost while covered), or repaint when the window is shown or focused again (`webContents.invalidate()`, free, and it may miss a window that comes back without focus). Either needs you to try the drag.
  Parked 2026-09-28: you can't reproduce it any more, and nothing was changed for it. Brings it back: the blank window again; the two fixes above are ready to try.

- [ ] [FEATURE] Generative AI: ask, summarise and fill fields, as Notion AI and Tana's AI do. Filed 2026-10-07, from the comparison with other tools.
  Parked 2026-09-29 with the plan: no phase plans it, and spec §16 keeps it undecided (`docs/roadmap.md`, Unscheduled). Rules §8 (one provider-agnostic interface) and §11 (its writes wait for your approval) bind it whenever it comes. Semantic search already runs locally, with no generation. Brings it back: your call.
  Your answer, 2026-10-08: stays parked, undecided (spec §16).
