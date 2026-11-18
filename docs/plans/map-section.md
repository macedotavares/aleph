# The Map section

The backlog's item of 2026-11-17 ("a map section (beside Home, Calendar and
Graph) where the user can see his notes", with "clustering while zooming",
"search" and "check the Atlante prototype" under it), with your answers of
2026-11-17 written under it. A fourth section, Map, draws your places on a
map of the world. Each place is a pin holding its notes; pins group as you
zoom out; a search finds your places and the world's, and adds one of those
to yours.

## Decided, 2026-11-17

1. **What a pin holds**: the notes made at the place, and the notes that
   name it (a link in their text, or the place as a field's value).
2. **What the search finds**: your places, then places in the world, with
   "Add to my places".
3. **Where the drawing comes from**: the web, asked once and kept on disk,
   with a coarse world built into the app, so countries, coasts and big
   cities draw with no network.

Settled by the data, with no question asked: **a pin is a place**. A note
records the place it was made in and holds no coordinates of its own
(`docs/plans/where-made.md`), so the 7 notes made at Casa share Casa's one
point. Pins number as your places do, a few thousand at most, however many
notes there are.

## What it does

- **The section**: Map, fourth in the sidebar's top group, after Graph,
  with Fluent's `map` icon. It fills the main column as the Graph does.
  Cmd+7 opened it at first, the digits following the sections that had
  them (part 1). Since 2026-11-18, your order: Cmd+4 opens it, the digits
  following the sidebar (Library 5, Tags 6, Properties 7, Trash 8).
- **Every place of yours is on it.** A place holding notes draws a pin with
  their count. A place holding none (one added a minute ago, or Porto,
  which the lookup made only to hold Aleixo) draws a small dot with no
  number. In your workspace today: Casa 7, Acme 13, and dots for Aleixo,
  Porto and Portugal.
- **The count** is the place's own: notes made there, plus notes that name
  it, each note once. A place within it (Aleixo within Porto) is none of
  its notes. Notes of the places within it stay on their own pins, so the
  numbers on screen never count a note twice.
- **Grouping**: pins that would touch at the current zoom join into one
  group pin showing the sum of their counts. Zooming in only splits groups
  and zooming out only joins them, so nothing reshuffles. A click on a
  group moves the map in to where it splits. Places that share one point
  never split: a click on that group lists them.
- **A click on a pin** selects it and opens the place's page in the side
  pane, the map staying where it is. The selected pin takes the accent and
  shows the place's reach as a soft circle (Casa's 150 m, Aleixo's 1 km).
  A double click opens the page in the main view, as in the Graph, and
  Back returns to the map as it was left.
- **The place's page lists what was made there.** A section, Made here,
  under its content, beside References, read the way References is and
  hidden when empty. The notes that name the place are in References
  already. The pin's count is what those two list. This also keeps
  where-made's promise that a place's page lists what was made there, which
  today only a search by place does.
- **The search**, a field at the map's top left. Your places come first, at
  once, matched by the same rule every search in Aleph uses, each with the
  places above it ("Casa · Aleixo, Porto"). Places in the world come under
  them a beat later (about 0.3 s), each with its kind and town
  ("City · Japan"), and never push yours down. Picking one of yours moves
  the map to it and selects it. Picking one of the world's moves the map
  there and marks it, with its name and **Add to my places**.
- **Adding a place** makes it as Places makes one: a node in the Library
  with the places' tag, its coordinates, and the places above it made once
  each (Tóquio within Japão), named by the same lookup Places uses, in your
  system's language. A city, a neighbourhood or a street takes its kind's
  reach; anything else (a restaurant, a station) takes 150 m, as a place
  you name where you stand. A pick that falls on a place you have, by name
  or by one of its other names, selects that one and makes nothing. It is
  one undo step.
- **The first open** fits all your places on screen. After that the map
  opens where you left it, kept with the window as other view state is.
- **With no places**, the world shows, with a card: turn on Places to
  record where notes are made, or search for a place to add.

## The drawing

- **Engine**: MapLibre GL, the open-source map library Atlante uses, drawing
  vector data on the GPU. About 1 MB.
- **Detail from the web**: OpenFreeMap's public tiles (OpenStreetMap data,
  free, no key, no account, no cookies; their page, read 2026-11-17). Their
  terms page is read in part 1, before any request.
- **Asked once.** The first open shows the built-in world and a card:
  "Draw streets and detail from the web? Each area you look at is asked of
  OpenFreeMap, which sees it and your internet address. Your notes and
  your places never go." Either answer is kept and changed in Settings ›
  Places › Map. Until a yes, nothing about the map reaches the web. Kept in
  this computer's preferences (`app-preferences.json`, `map`), beside
  Places' own switch (part 1): it says what this computer sends, and the
  main process, which fetches, reads it there; a second computer asks
  again at its first open.
- **Kept on disk**: every piece fetched is saved in app data
  (`map-pieces.db`, never in the workspace folder, which syncs), so an area seen once draws again with no
  request and with no network. The store holds 500 MB at most, about
  10,000 pieces, a few hundred areas at several zooms; past that the pieces
  unused longest go. A piece older than 30 days is asked again when there
  is a network, the kept one shown meanwhile. Settings › Places › Map says
  what is kept and clears it.
- **The built-in world**: OpenFreeMap's own tiles for zooms 0 to 5 (the
  whole world down to a country filling the window), 1,365 pieces, inside
  their rule for offline copies (3,000 pieces or 50 MB a download). A
  script fetches them into one archive in the app's resources, with the
  label fonts for Latin, Greek and Cyrillic and the style's small icons.
  Estimated 20 to 60 MB on an app of 596 MB; the script prints the size,
  and past 60 MB it comes back to you with numbers before anything ships.
  It is refreshed by running the script again at a release.
  **Measured in part 1**: 58.6 MB as served, gzipped, mostly place names
  (a zoom-2 tile holds 11,000 state labels, each in about 70 languages).
  A tile of zoom 0 to 4 is drawn only until the next zoom, so the build
  keeps the features some layer of the style draws there, by the style's
  own filters, and the look is unchanged: zoom 2 goes from 6.7 to 1.4 MB,
  zoom 4 from 12.9 to 7.3. Zoom 5 stays whole, since past it the map draws
  it larger. The world ships at **42.2 MB**. The script keeps what
  OpenFreeMap served (`build/map/served.db`), so a change of the style
  builds the world again with no second download.
- **One source, one look.** The built-in world is cut from the same tiles
  the web serves, so the map's style has one source and no seam where two
  would meet. The window asks Aleph's main process for every piece; it
  answers from the built-in world, then from the kept store, then from the
  web when you said yes. The window itself reaches no web address, and its
  security policy gains none.
- **Deeper than the built-in world, with no network and nothing kept**
  (part 5): the main process cuts the missing piece from the built-in
  piece above it, on a thread of its own, so the coast and the borders
  still draw, coarse, under your pins. Taken as wanted, since your answer
  chose a map that draws with no network; it costs about half a day beyond
  the half day the brief named, and the plan stands without it.
- **The look**: two styles, light and dark, built by a script from
  OpenFreeMap's "positron" base and a map palette added to Aleph's tokens
  (land, water, park, road, border, label), each label checked at 4.5:1
  against the land. The ground stays neutral; pins take the accent. The
  palette, the pin and the credit join `docs/design-system.md` as entries
  of their own.
- **The credit**: "© OpenStreetMap" at the map's bottom corner, small, in
  the faint ink, unfolding to the full line (OpenFreeMap, © OpenMapTiles,
  © OpenStreetMap). OpenStreetMap's licence asks for it, for the built-in
  world too.

## What reaches the web

| What | Goes to | When | Asked |
|---|---|---|---|
| The areas you look at, your internet address | OpenFreeMap | each piece neither built in nor kept | the card at the first open |
| What you type in the map's search, the map's centre to about 1 km, your internet address | Photon (komoot) | each pause in typing | a line in the search, the first time |
| The point of a place you add | OpenStreetMap's Nominatim, as Places does | on Add to my places | the same line |

Your notes, your places' names and your own position never go. Requests
carry a generic client name. Each of the two switches sits in Settings ›
Places › Map and works alone: the search with the built-in world, or the
web's detail with a search of your places only.

## From Atlante

| Atlante's | Becomes | Changed |
|---|---|---|
| `src/lib/map/clusters.ts` | the window's grouping (`src/lib/map/clusters.ts`) | a member is a place with its count; the split by network, the price zoom and the sparse-zoom shortcut go; levels every eighth of a zoom, the quarter-step margin and the 4 ms slices stay |
| `src/components/map/markerMotion.ts` | the pins' motion | Aleph's motion tokens |
| `src/components/map/MapView.tsx` | the map's canvas | no Next, no Tailwind; the theme from Aleph's |
| `scripts/build-map-styles.mjs` | `pnpm map:styles` | Aleph's palette; one local source |
| `src/lib/places.ts` (Photon) | a main-process service | every country, the map's centre as "near" |
| `MapCredit.tsx` | the credit | Aleph's type and ink |

## Where it lives

- **Shared types first** (`@aleph/shared`, `map.ts`): a place as the map
  draws it (id, name, coordinates, reach, the two counts, the place above),
  a place of the world's, the map's two settings, and the change set's new
  part.
- **The counts are kept**, never counted at open: a table of each place's
  two counts, moved by triggers as a note is stamped, trashed, brought
  back, or gains or loses a link to a place, through the log and settle
  that `services/kept-counts.ts` runs. Opening the Map reads the places, a
  few thousand rows at most, at any size of workspace. Each change set
  names the places whose pin changed (`ChangeSet.pins`, since `places`
  already named a block's placements), and the window's one map lands
  them, so a note written beside an open Map moves its count.
  **As built (part 2)**: migration v37 keeps `place_notes`, a row for each
  live note made at a place or naming it (`how`: 1 made, 2 naming, 3 both),
  and `place_pins`, each place's counts; its triggers log into
  `pin_changes`, which `services/place-pins.ts` settles before every read
  and change set. A place is a block with a point (`geo`), and is no note
  of another. A load rests the triggers and fills both, as the kept counts
  do; `place-pins.test.ts` holds them to a count from scratch over a walk,
  and the walks that compare a kept index with a rebuild hold them too. The
  load's digest moved with no raise of `LOAD_VERSION`: v37 fills them
  itself.
- **The lookup's centre**: a place the lookup makes takes the lookup's own
  centre for it. Today Portugal, Porto and Aleixo all sit on Casa's exact
  point, since each took the reading that made it. Your three are corrected
  once by a script from the scratchpad.
  **As built (part 2)**: `placeFor` asks Nominatim for the centre of each
  place it is about to make, at that grain's zoom (country 3, city 10,
  neighbourhood 16), one request a second as Nominatim asks; a street
  address stands at the reading. Your three are left as they are: the
  overnight run that built part 2 writes nothing of your places, so their
  correction waits for a session with you.
- **The page's section**: Made here is a decoration on the one page, keyed
  off the block being a place, its rows through the one row primitive,
  read by window as any long list (`docs/architecture-audit.md` read first,
  rule §10).
  **As built (part 2)**: Made here is the first group of the page's
  Relations, the inverse relations' own section, on a place's own page
  (`getInverseRelations(…, withMade)`), newest first, read by window as
  `{ kind: 'made' }` in SQL by the `made_at` index, its length the kept
  count. Under an open row it doesn't show.
- **Renamed** (rule 12): the places' tag and field are found by their
  roles, as today; nothing new is made by name.
- **The phone**: the section is Desktop. Made here changes what a page
  shows, which the phone draws itself; its half is filed when part 2 ships.
- **The spec** gains the section in the commit that builds it.

## States and motion

| State | What shows | Motion |
|---|---|---|
| Entering, leaving the section | the map, as left | the main column's cross-fade, as any change of view; behind the sidebar, which the fade's pictures leave out, the map's backdrop fades with it, as the Graph's does, holding a copy of the map's own last frame so the fade ends on what the sidebar frosts after it (2026-11-18) |
| The first open, unanswered | the built-in world, your pins, the card | the card arrives at `base` |
| Answered | the card gone; on a yes, detail drawing in | the card leaves at `quick`; labels fade at `base` |
| No places | the world and its card | none |
| Zoomed all the way out | one world, never its copies, as wide as the part the sidebar and the side pane leave free; a pan brings either edge out from under them. The panels are the map's padding, kept as they move, the map holding still (`keepChromePadding`, 2026-11-18) | none |
| Pins arriving with the view | pins in place, kept within half the view past its edge, the kept area moving on mid-pan, so they exist before they scroll in (2026-11-18) | one no group held grows and fades in at `quick`, as Atlante's do |
| Under the pointer | the place's name in a tooltip | instant, the tooltip at its usual delay |
| Selected | the pin deeper and larger in an accent ring (pins are the accent at rest since 2026-11-18), the reach circle, the page in the side pane; a click on the map off every pin lets it go, the pane open or not (2026-11-18: the outline's sweep had taken the release) | fill, ring and size change at `quick`; the circle grows from the pin at `base`; the pane opens at once, as it does |
| The zoom crossing a level | groups split or join | a new pin glides out of the group that held it and a leaving one into the group that takes it, on the travel spring (`--motion-travel`, `--ease-spring`; since 2026-11-18: `base`'s ease-out went 42% of the way in the first frame and read as a jump) |
| A group clicked | the map moves in to where it splits | the camera eases over `travel` (400 ms) |
| Searching | your places, then the world's under them | the list opens as popovers do; the world's rows land under yours, a "Searching the world…" line holding their place |
| A place picked | the map moves to it | the camera flies over `mark` (600 ms) |
| A world place marked | a mark with its name and Add to my places | arrives at `base` |
| Added | the mark becomes a dot, selected | a cross-fade at `quick` |
| A count changing while open | the new number | none |
| No network, an area never seen | the built-in world, coarse past zoom 5, and "Offline" by the credit | none |
| Theme changed | the other style | the ground's colours ease over `theme` (400 ms) |
| Reduced motion | the same states | glides off, the camera jumps |

## Tests

- `place-pins.test.ts`: the kept counts equal a fresh count after each
  write of a walk (a stamp, a trash, a bring-back, a link made and removed,
  a place trashed, another device's writes); a note made at the place it
  names counts once.
- `change-sets.test.ts`: the places a change set names are the pins that
  changed.
- `map-tiles.test.ts`: the built-in world first, then the kept store, then
  the web; no request without the yes, held by a stand-in fetch that fails
  the test when called; the store prunes at its cap; a piece cut from the
  one above it decodes, its shapes inside it.
- `clusters.test.ts`: zooming in only splits; no two pins touch at any
  level; a group's count is its members' sum; the margin holds a level.
- `world-places.test.ts` and `places.test.ts`: a pick made into a place
  with its chain, once; a pick on a place you have takes it, by a renamed
  name too (rule 12).
- `e2e/map.spec.ts`, the web blocked: the section from the sidebar, pins
  and their counts, a zoom out joining them, a click opening the side pane
  with Made here, the search finding a place of yours, a stand-in world
  answer added, the card, both themes; the number inside a pin and the
  credit measured from pixels with `e2e/ink.ts`, within 0.75 px.
- `pnpm efficiency`: opening the Map, and a note made beside it, at the
  four sizes; both join `docs/efficiency-audit.md`, with part 2, since
  part 1's map reads nothing of the workspace.

## Parts

One commit each, the item ticked after the last.

| Part | What | About |
|---|---|---|
| 1 | The ground: MapLibre, the main process's tile path, the built-in world and its script, the kept store, the yes, the two styles, the section in the sidebar, the credit. Built 2026-11-18 | a day |
| 2 | The pins: shared types, kept counts, the change set's part, pins, dots and the selected pin, the side pane, Made here, the lookup's centre. Built 2026-11-18 | a day |
| 3 | Grouping and its motion, the group's click. Built 2026-11-18 | half a day |
| 4 | The search, the world's places, Add to my places. Built 2026-11-18 | a day |
| 5 | The coarse cut past zoom 5 with no network. Built 2026-11-18 | half a day |

## Checked in part 1 (2026-11-18)

- **OpenFreeMap's terms** (updated 2026-10-14): an app may let people
  download areas for offline use when each download is at most 3,000 tiles
  or 50 MB, made with at most 4 requests at a time and sent with a
  User-Agent naming the app; "for anything larger, please contact us". The
  main process and the script keep to 4 at a time and send `Aleph/<version>`.
- **The built-in world's size**: 42.2 MB shipped (above). The fetch behind
  it is 1,365 tiles (inside 3,000) but about 56 MB (past 50): a question
  for you, under Decide below.
- **Languages**: the tiles carry about 70 (`name:af` to `name:zh-Hant`),
  with `name:latin`, `name:nonlatin`, `name_en` and `name_int`. Place and
  water names take `name:<system language>` first, Chinese by region or
  script; street names stay as the street says.
- **Memory**: a map that had looked at seven places held about 260 MB in
  the window, hidden, where the Graph of a small workspace held 25 MB. So
  past 15 s hidden it lets go, its camera kept, and is made again on
  return in about half a second (519 ms measured), from the built-in world
  and the kept pieces. A look elsewhere shorter than that finds it whole.

## Decide

- **The world's fetch is past OpenFreeMap's 50 MB a download.** Who
  notices: nobody using Aleph; this is the one download a release's build
  makes, once per machine. Options: (1) write to info@openfreemap.org, as
  their terms ask for anything larger, and keep zooms 0 to 5; (2) build in
  zooms 0 to 4 only, a download of about 29 MB and a world of about
  20 MB, where zoom 5 (a mid-sized country filling the window) draws zoom
  4's pieces larger, coarser, with no network. Recommended: (1), since the
  look stays and the email costs nothing; until the answer, nothing ships.

## As built in part 5

- When the web's detail is on and a piece past zoom 5 can't be fetched
  (the web out of reach, or an error from OpenFreeMap), the main process
  answers a piece cut from the built-in zoom-5 piece above it
  (`map/tile-cut.ts`): its features read as GeoJSON and indexed by
  GeoJSON-VT, MapLibre's own cutter, on a worker thread of the main process
  (`map-cut-worker`), which keeps the last eight parents indexed. A cut
  piece is never kept; it goes out with `Cache-Control: max-age=60`, so
  MapLibre asks for it again a minute later and the web's own piece
  replaces it once the network is back.
- With the web out of reach, the credit says Offline before "©
  OpenStreetMap", in `--ink-muted`; it goes at the first piece the web
  answers. With the web's detail off, MapLibre draws zoom 5's pieces larger
  itself, as in part 1, and nothing is cut.
- `map-pieces.test.ts` cuts a piece over Porto from a built-in piece with a
  sea and a road, and holds its shapes inside it; `e2e/map.spec.ts` draws
  the sea west of Porto at zoom 9 with no network and no piece failing.

## As built in part 4

- The search (`MapSearch.tsx`) ranks your places by `rankByWords`, the
  rule every list held in memory uses, eight at most, each with up to three
  places above it. The world's come from Photon (`map/world-search.ts`)
  300 ms after typing pauses, through the main process, with the map's
  centre to two decimals (about a kilometre) and the client name "Aleph";
  Photon names places in English, German and French, so another system
  language gets each place's own name. A place's kind and where it is
  read from Photon's `type`, else its OpenStreetMap tag ("Train station ·
  Porto").
- The line that asks, the first time: "What you type goes to Photon
  (komoot), with the map's area; a place you add asks OpenStreetMap for the
  places around it", with Not now and Search the world. The answer is this
  computer's, beside the web's detail (`map.world`), and Settings ›
  Places › Map has its switch.
- Add to my places (`addWorldPlace`, `services/places.ts`) takes a place
  you have by its name or one of its other names within 50 km of the pick,
  so a Porto in Brazil is never Portugal's; otherwise the lookup Places
  uses names the places above it at its point (the country above a city,
  the city above a neighbourhood, the neighbourhood above anything finer),
  each made once at its own centre. The pick keeps Photon's name. A street
  takes an address's 50 m, anything finer 150 m. One undo step takes away
  what it made; redo brings it back.

## As built in part 3

- `src/lib/map/clusters.ts` groups by Atlante's rule with a member a place:
  a pin's width follows its number's digits (26px at least since
  2026-11-18, the accent ringed in the surface; 22px and neutral before), a dot is
  10px, a group of dots 14px. `clusters.test.ts` holds that no two markers
  touch at any level, a group's number is its members' sum, and zooming
  out only joins.
- A group's click moves in to where it splits, its places fitted clear of
  the titlebar, the sidebar and an open side pane (`lib/map/chrome-insets.ts`,
  which the first open's fit uses too), over `travel`, or, for places that
  share one point, lists them under it (`PlacesHere`), a press selecting
  one. The selected place keeps a pin of its own, out of its group.
- A group's tooltip names its first three places, the most notes first.
- Until the new pins' levels are built, after a count changed, the markers
  stay as they were, a few frames at most.

## Found in part 2

- A pin draws over the map's own label for its place (Porto's "1" on the
  word Porto): a later part could hide the base's label under a pin.
  **Done 2026-11-18** (the backlog, 01a1ec4c-d1e8), your answer: hide it,
  only while the pin covers it, and show it as soon as it has room. Every
  marker has an invisible box of its size, its ring and the selected one's
  growth included (`markerRoom`, `lib/map/pin-room.ts`), in a symbol layer
  above the map's labels (`usePinRoom`, `aleph-pin-room`). MapLibre places
  the top layer first, so its own placement leaves out any label that
  would overlap a box, at every frame and with its own fade, and brings it
  back once the label has room. Any name the box covers hides, a road's or
  a town's beside the place's own, since a covered name can't be read
  either. The boxes' images are made empty when the map asks for them
  (`styleimagemissing`), so a change of theme or detail carries the layer
  over as it carries the reach. States: a name under a marker, hidden; a
  name clear of every marker, drawn. Motion: the map's label fade, the
  same as when names cross-fade as pieces arrive. `e2e/map.spec.ts`, "a
  name the map writes under a pin hides while the pin covers it, and shows
  once it has room".
- The side pane a click opens covers the map's right, pins under it
  included; the map stays where it is, as planned.

## Left out

- A filter of pins by your notes' words ("where did I write about X?"): a
  later stage, about a day, and a new search to keep fast at a million
  notes.
- The Map on the phone.
- A search "within 2 km", which where-made left for a later stage; the
  kept places make it cheaper to add.
