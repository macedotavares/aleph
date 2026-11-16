# The Library out of paths

**Naming, since 2026-10-07**: this plan calls the breadcrumbs above a page
"the trail". TR1 gave that word to trail nodes ([`trails.md`](../archive/trails.md)),
so the breadcrumbs are now the page's **path**, in the spec and the code:
`trailFrom` is `pathFrom`, `jumpTrailFrom` is `jumpPathFrom`,
`seenTrailFrom` is `seenPathFrom`. The text below is left as written.

From `TASKS.md`, Outliner: "In one further step towards hiding the
Library" with your note of 2026-10-06. It closes "What the breadcrumbs
mean" (Outliner), and ships "Following a link to a tagged node opens its
page with Library in the breadcrumbs" (Outliner) and "Opening the search
node Tarefas from the sidebar's Pinned section shows a Favorites
breadcrumb" (Sidebar). It takes in the audit's R5 (V5, one breadcrumb
primitive): dropping the Library from every path is one rule, and it
belongs in one renderer. Size M. Renderer, plus one main-process query. No
schema change, nothing new in the file.

**Status: shipped 2026-10-06.** The three questions at the end were
answered the same day: a link click shows no trail; a path in a list names
the node's place outside the Library; and a pin goes with the node's last
place. Where the build differs from the design is under "As built".

## The rule

The Library is a page the user opens from the profile menu. Nothing
outside it names it. Two halves:

1. **The trail above a page is the way you came through the outline.** A
   gesture with no "from" shows no trail, and Back returns to the page you
   left (your answers of 2026-10-05).
2. **A path shown beside a node says where it lives, and never names the
   Library.** A path that starts "Library › X › …" reads "X › …"; one that
   is the Library alone is not drawn (your note of 2026-10-06). That covers
   References entries, Cmd+F, the @ picker, Move to… and the search
   clause's node picker.

## What the app does today

- **The view's `hoistStack` has three jobs** (`AppView` in
  `NavigationContext.tsx`). It is the trail on screen. Its first entry is
  the root, which picks the outline that draws the page, the section the
  sidebar or profile menu marks, the section that remembers the view, and
  the collapse state. Its last entry is the parent the page is seen
  through: the title's row menu (Move to…, Delete) acts on the placement
  under it, and References leaves that place out.
- **A row hoist takes the row's path**, which is the way you came.
- **Every other gesture takes the home path**, `getBlockAncestors` or
  `getBlockBreadcrumbs` in `placements.ts`, which walk the canonical parent:
  the Library first, Pinned last. That covers a link or pill click
  (`useLinkClickHoist`), Cmd+F (`GlobalSearch`), the graph, a pin
  (`SidebarPinnedTree`), a crumb on a References entry
  (`navigateAbsolute`), a value's bullet (`PropertyValueOutlineItem`), and
  Cmd+. with no row. A tagged node's home is its Library entry, so these
  show "Library". A node pinned and placed nowhere else shows "Favorites"
  and lands in the Library's section.
- **Paths in lists** come from `buildAncestorPaths` (the same canonical
  order) and are drawn three times: `ListedBlockEntry` and
  `ClonedBlockEntry` (the same markup twice, V5) and `SuggestionRow` (a
  string).
- **The profile menu's Library** returns to the Library's last view, which
  can be a node a link opened. With the trail gone, that page would offer
  no way back to the Library's list.
- **One dialog names the Library outside it**: deleting several Library
  entries selected among a search node's results asks "Delete 3 Library
  nodes?".

## Design

### 1. The trail is the walked end of the stack

`AppView`'s block view gains `trailFrom`: the index in `hoistStack` where
the walk you made begins. The stack keeps its structural meaning, so the
title's row menu, tag pages, day pages and the root behave as they do
today.

- **A walk** (a row hoist, Cmd+. on a row, a crumb) keeps `trailFrom`.
- **A jump** (a gesture with no "from") takes the home path as today, with
  `trailFrom` at its end: the stack is there, the trail is empty.
- **A path you can see**, a References entry's: a crumb on it, or a hoist
  from the row under it, sets `trailFrom` to 0. You came by that path, and
  you saw it. `navigateAbsolute` keeps the path the entry showed; today it
  swaps in the crumb's home path.
- **`BreadcrumbBar`** draws `hoistStack.slice(trailFrom)`, with Pinned
  and the non-navigable anchors left out, and the Library only on a walk
  from the Library page (see "As built").
- **Unhoist** (Cmd+Shift+., deleting the title) goes up the stack while
  the trail has an entry, which can be the Library page when you came from
  it. On a page with no trail, it goes Back.
- **References** leaves out the place you came through only when that
  place is on the trail. On a jump it leaves out nothing. Today, a jump to
  a node in Home › People hides that place from References, and with the
  trail gone nothing on the page would show it.
- **Sections.** No section remembers a jump, so the profile menu's
  Library and Home's sidebar row return to where you walked in them.
  `isSameView` compares `trailFrom` too. A jump whose root is the Library
  or Pinned marks no section, so the profile menu's Library is unmarked on
  a tagged node's page. A jump whose root is Home or Calendar marks it, as
  today.

### 2. The gestures

| Gesture | Trail |
|---|---|
| A row's bullet, Cmd+. on a row, a search result's bullet | The page's trail, the page, and the row's ancestors on it (as today) |
| A crumb | The trail up to the crumb (as today) |
| A References entry's crumb, or a hoist under the entry | The entry's path, Library left out |
| A link or pill in any row's text (question 1) | None |
| Cmd+F, the graph, a pin, a value's bullet, Cmd+. with no row | None |
| A row hoisted from the Library page | Library (see "As built"); unhoist returns to the Library page |
| A tag's or a property's page | Tags or Properties (decided 2026-10-05; one section until 2026-10-14) |
| A day's page, from anywhere | Calendar › year › month: the Calendar's frame |
| The title's Move to… | The path to where you moved it, Library left out (as today) |

One trade-off to see: a link to a node that lives in Home › Projects shows
"Home › Projects" today, and will show nothing. Its places stay on the
page, each with its path, in References.

### 3. Paths in lists

- **One primitive** for the crumbs (R5): the markup and its CSS from
  `BreadcrumbBar`, with a compact form for References entries.
  `ListedBlockEntry` and `ClonedBlockEntry` use it; their copies go.
- **One labelling function** for a path: anchor names, day labels, tag
  names, the Library left out. The crumbs and `SuggestionRow`'s line both
  read it, so the rule lives in one place.
- **Which place a path names**, for a node in the Library and somewhere
  else: its place outside the Library, the oldest if it has several, and
  Pinned last of all (question 2). This changes the walk in
  `buildAncestorPaths` only. The canonical order stays as it is for the
  file, for links, for the home placement, and for a jump's stack, so a
  jump's root and its title's row menu behave as they do today.
- **Pinned is left out of paths too**, with the Library: Pinned is never
  the top of a trail (the Sidebar entry).

### 4. Smaller pieces

- The search clause's node picker stops offering the Library
  (`searchBlockItems`). A saved clause that names it keeps working and
  keeps its chip.
- The dissolve dialog for several entries says "Delete 3 nodes?".
- ~~The Favorites anchor's label reads "Pinned"~~: see "As built".

### 5. A pin goes with the node's last place (question 3)

A pin is a bookmark: it already counts as no place (`placesOutsideLibrary`),
so deleting the last row of a pinned node that nothing keeps trashes it,
and the trash hides its pin. The gap is a node something keeps: a tagged
node, a clone, a link target. Its last row goes, the node stays, and its pin
stays in the sidebar, pointing at a node with no place. An untagged link
target is worse off: the pin is its only placement, so the Library never
files it, and it opens under "Favorites".

`deleteRendering` takes the pin off in the same step when the delete
leaves the node with no place outside the Library, then files it as
before. The result carries the pin's placement, and `recordDeleteRendering`
records both removals as one undo step, so Undo puts the row and the pin
back together. A pin that is already alone when this ships stays until
it's taken off by hand: no launch-time sweep.

## Tests

- `NavigationContext`: a jump has an empty trail; a walk from a jump
  starts its trail at the jumped page; unhoist on a page with no trail goes
  Back; no section remembers a jump; the profile menu's Library returns to
  the Library's list after a link opened a tagged node.
- `BreadcrumbBar`: the Library is never a crumb.
- `placements.test.ts`: `buildAncestorPaths` walks to the place outside
  the Library, and to the Library only when it's the only one.
- `delete-rendering` test: the last row of a pinned, tagged node takes the
  pin; a row with another place left keeps it; an untagged link target
  lands in the Library with no pin.
- e2e: your steps from the tagged-node bug (José Silva linked from today:
  no trail, Back returns to today), and a pinned search node opened from the
  sidebar (no trail).

## As built

- **`trailFrom`** is on `AppView`'s block view and in the `Outliner`'s
  state. `hoist` tells the three ways in apart by what it is handed: a
  References entry's path (seen, 0), a row's ancestors (a walk, keeps the
  trail's start), or nothing, or a path through the block itself (a jump).
  `jumpToBlock` in `NavigationContext` is the jump for gestures outside an
  outline: Cmd+F, the graph and its preview, a pin, a node picked in a
  search clause. A row in a link's Alt+click peek jumps too: the peek's rows
  carry the target's home path, which you never walked. `jumpTrailFrom`
  holds the two frames.
- **A value's bullet is a jump**, as a link is. A value with no place of its
  own used to show its holder's path with the field's name as a last,
  unclickable crumb; it shows no trail now, and References still names the
  holder. The suffix had no other reader, so `propertyContext` went from the
  view, the `Outliner`, `BreadcrumbBar` and `getBlockBreadcrumbs`.
- **The Favorites anchor keeps its name.** `ANCHOR_LABELS` is also the
  anchor's text, which the writer puts in the file as its heading, so
  renaming it would rewrite `** Favorites` in every workspace. It is left
  out of paths with the Library (`isLeftOutOfPaths`), so the name shows
  nowhere.
- **Where a listed path starts**: `pathParentId` (`placements.ts`). A search
  hit, a tag's listing and a References entry keep their canonical
  placement, which Delete on a result row acts on; when that placement is
  the node's Library entry or its pin, the path starts at its place outside
  the Library. `buildAncestorPaths` walks up in `LOCATION_ORDER`, and skips
  a trashed parent.
- **The primitive's classes**: `.crumbs` and `.crumb`, with `.crumbs--compact`
  for a References entry; the page's trail alone carries `.breadcrumb-bar`,
  so a selector for the trail never finds an entry's path.
- **The profile menu's Library returns to the last page walked to in
  it**, as Home and Calendar do. Briefly it opened on its list every time
  (from your report the same day: with no Library crumb on that page, the
  list was out of reach); the crumb below made that unnecessary, and you
  asked for the memory back.
- **A walk from the Library page starts its trail with "Library"** (your
  word, the same day: "the back button and the user menu item are not
  elegant alternatives"). This reverses "one with Library alone
  disappears" for the trail, and only there: you came through the
  Library, so the trail says so. A path in a list still leaves it out, and
  a path you saw there (a References entry's, the place Move to… sent a
  block) starts its trail past a Library or Pinned at its head
  (`seenTrailFrom`), so the crumb appears only after the Library page.
  `isLeftOutOfTrail` is the trail's rule, `isLeftOutOfPaths` the lists'.
- **After Move to… from the title**, the trail is the path to the
  destination (the menu hands it over), so a tagged node moved into "Ideas"
  reads "… › Ideas"; its home path would have named the Library.

## Questions before code, answered 2026-10-06

1. **A link or pill click.** No trail, as your answer of 2026-10-05 put
   it, which listed it among the gestures with no "from"? My filing note
   under the tagged-node bug said "the trail is today's page", which
   contradicts that. Recommended: no trail. The page that holds the link
   isn't the node's parent, so a crumb for it would make "up" and the
   title's row menu act on a place the node isn't in.
   **Answer: no trail.**
2. **Which place a path in a list names**, for a node in the Library and
   somewhere else. (a) Recommended: its place outside the Library, the
   oldest if it has several. José, tagged and placed in Home › People,
   reads "Home › People" in Cmd+F and in References. (b) The canonical
   path with the Library dropped: José shows no path, and his children
   show "José".
   **Answer: (a), its place outside the Library.**
3. **Orphaned pins** (Sidebar, filed from your 2026-10-05 note). Which pin
   is orphaned? A pin whose node is in the trash is already hidden, and the
   next launch drops it from the file. The other reading is a pin left as
   the node's only place outside the Library once its row is removed
   everywhere else. Removing that pin leaves the node in the Library only.
   This one can ship with the plan or after it.
   **Answer: the node's last place too, shipping with the plan** (§5).

## Revised 2026-10-10: a jump through a node's one place

Miguel's answer of 2026-10-08 (TASKS.md, Outliner) reopens rule 1 for the
case it reasoned about a page that only links to the node: a node with
**one place outside the Library and the pins** opens through that place on
every jump (a link, Cmd+F, the graph, a pin), tagged or not, with the
place as the trail, so "up" and the title's menu act on a parent the node
is in. A node with none, or several, keeps no trail, as before.
`getBlockBreadcrumbs` returns the path through that place as `solePlace`
beside the home path, and `jumpToBlock` takes it with the trail from its
root. The pinned search node Tarefas, placed in Home alone, opens with
Home as its trail; José, in Home › People besides the Library, with
"Home › People"; Zeferino, in the Library alone, with none.
`sole-place.test.ts`; `e2e/library-out-of-paths.spec.ts`.

Revised 2026-10-19 (TASKS.md, Outliner: a row of Kickoff opened from
Recent with no path): a parent whose own path runs through the Library is
read through its own one place outside it, so a row under Kickoff, filed in
the Library with a link line under its day, opens under the day and
Kickoff; a parent with none, or several, still leaves no path. The rule is
one function, `jumpPlace` (`NavigationContext.tsx`), which every jump
takes: `jumpToBlock` did, and a link clicked in a row, a row hoisted from a
portal and the side pane's first open read the home path with no path until
then.

## Revised 2026-10-29: a node the Library holds opens with no path

Miguel's answer of 2026-10-28 (the backlog, Outliner: Command Center,
opened from a meeting's projecto, showed Calendar › 2026 › October ›
Monday, 26 October › pedido da Marta Miranda › Projectos desde Outubro de
2025, the row it was first made under, "precisely the kind of arbitrary
'original placement' from Tana that I wanted to avoid"): a node the Library
holds opens with no path on every jump (a value, a link, Cmd+F, the graph, a
pin, Recent), whatever its other places, and a path stops at the nearest
node the Library holds, so a row under Kickoff opens under Kickoff alone. A
node outside the Library keeps opening through its one place, as Tarefas
does under Home. This replaces the revision of 2026-10-10 for nodes the
Library holds (José now opens with no path), and the one of 2026-10-19 for a
row under one (Helena opens under Kickoff, where she opened under the day
and Kickoff). `getBlockBreadcrumbs` leaves `solePlace` out for a node the
Library holds, and gives `solePathFrom`, where the path starts in
`solePlace`, when it stops at one; `jumpPlace` takes it. A walk keeps the
way it came. `sole-place.test.ts`; `e2e/library-out-of-paths.spec.ts`.

## Revised 2026-11-16: the Library before a page it holds alone

Miguel's question of 2026-11-16, two Trash entries under a parked backlog
item whose paths began at the item: "why do these two nodes' breadcrumbs
begin at a regular node … and not home, library or calendar?". His answer,
once the rule was named: "Let's change the rule, and show the library icon
in front of those." Rule 2 changes for a path beside a node: a path whose
first page lives in the Library alone starts with the Library, drawn as
its icon as Home and the Calendar draw theirs. A list's path already walks
through a node's places outside the Library first (`buildAncestorPaths`),
so it reaches the Library only through such a page: a row under José, who
also lives in Home › People, still reads "Home › People › José". A path
that is the Library alone, a node the Library holds itself, still draws
nothing, but in the Trash (the answer of 2026-11-15). In Cmd+F, the @
picker and Move to…, whose paths are text, it reads "Library › Zeferino".

The path above a page (rule 1) is unchanged: it stops at the nearest node
the Library holds, which can be a tagged node with a place in Home too, so
a Library crumb there would say the wrong place. `pathCrumbs`
(`lib/paths.ts`); `isLeftOutOfPaths` went, and `isLeftOutOfPath` (Pinned
and Root) is the one predicate. The Library's icon starts nearer its box's
edge than Home's (x = 1 on Fluent's 16 grid, where Home's starts at 2), so
the path's first icon reads its bearing from `SECTION_ICON_BEARING` to
stand over the row's first letter. `lib/paths.test.ts`;
`e2e/library-out-of-paths.spec.ts`, `e2e/trash-links-and-paths.spec.ts`.
