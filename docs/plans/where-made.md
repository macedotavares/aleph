# Where a node was made

The backlog's item of 2026-11-04 ("record location"), with your answers of
2026-11-04 and 2026-11-14 written under it. Each node records where it was
made, on the Mac and on the phone, as a link to a place node: the finest
place it was written in, at the precision you choose, places chained by
part-of up to the country; your named places first, each linking its notes
or recording nothing; a setting turns it on or off.

## What it does

- **Off until you turn it on**, in Settings › Places (taken as: a section of
  its own, D92): the switch, the precision (Neighbourhood by default, about
  1 km, "Alvalade"; Address, about 50 m; City, about 10 km), and your named
  places, each with what notes made inside it do: link to it, or record
  nothing.
- **Where a node was made**, never where it's edited: a row made by typing,
  a paste, a capture on the phone. The reading is taken when the row is
  made; a reading older than ten minutes is none.
- **The place**: a node in the Library tagged `#place` (taken as: one tag
  Aleph makes once), its coordinates and radius in its drawer, part of the
  place above it by a part-of field (`docs/plans/part-of-and-inverse.md`):
  Alvalade part of Lisboa, Lisboa part of Portugal. The first note in a city
  makes the city's and the country's nodes it needs, each linked to the next
  and none to the note.
- **Near-duplicates never made**: a reading inside an existing place's
  radius takes it, and a place the lookup names as one you have
  ("Alvalade, Lisboa") is that one. The rest merge by hand (the duplicates
  clean-up, phase 3).
- **Named places come first**: Home and Work are place nodes with a radius,
  made where you stand or from a node you have ("Make it a place": the name
  looked up, the match confirmed on a map), part of the place the lookup
  gives there. A reading inside a named place takes it ahead of anything
  the lookup names, or records nothing, as that place says.
- **In the file**: a line on the node, `:MADE_AT: [[id:…][Alvalade]]`
  (taken as: a key of its own, so Org's `:LOCATION:`, an event's venue,
  stays free for a venue you type), written only when recorded. A place's
  drawer holds `:GEO: 38.7369,-9.1427` and `:RADIUS: 1000` (meters).
- **How it shows**: not on the row, where it would crowd every line; on the
  node's page, under its title with its times ("Made in Alvalade, Lisboa"),
  the place a link. A place's page lists what was made there (its
  References), and the Graph draws the links as any field's.
- **A search by place** is the field clause Aleph runs ("made at Lisboa",
  following part-of); "within 2 km" needs the coordinates indexed, a later
  stage.

## The lookup, on each system

| | The reading | The name |
|---|---|---|
| iPhone | Core Location, while the app is open | Apple's `CLGeocoder` |
| Mac | a small native helper (Core Location), asked once by macOS | `CLGeocoder` in the same helper |
| Windows | `Windows.Devices.Geolocation`, through the same helper's port | OpenStreetMap's Nominatim, one request a second |
| Linux | GeoClue | Nominatim |

Either sends your location out, so the first lookup asks a yes of its own,
as link previews ask per site (MD3), kept in the workspace's settings. The
helper is bundled per platform; Windows and Linux come with the ports
(`6a01994e`). The name's grain follows the precision; its language the
system's ("Lisboa").

## Privacy

The file syncs through your folder service. Home's coordinates sit in its
drawer; phase 3's publishing leaves `:MADE_AT:` and `#place` nodes out
unless you publish them.

## States and motion

| State | What shows | Motion |
|---|---|---|
| Off | Settings › Places, the switch off | none |
| First use | macOS's or iOS's own location prompt, then Aleph's yes for the lookup | the systems' own |
| Recorded | "Made in Alvalade, Lisboa" on the node's page | none: it lands with the row's first write |
| A named place that records nothing | nothing on the node | none |

## Tests

- `where-made.test.ts`: a reading inside a place's radius taking it, a new
  neighbourhood making its city and country once, a named place first, one
  recording nothing, part-of chained; `:MADE_AT:`, `:GEO:`, `:RADIUS:`
  round-tripped (LOAD_VERSION rises with the new keys).
- The phone's captures carrying the reading (`captures/<id>.json`'s version
  rises, M2).

## As built (2026-11-16, autopilot)

- **The reading**: the window's own `navigator.geolocation` (Chromium's
  location, Core Location on the Mac, which macOS asks about once in the
  words of `NSLocationUsageDescription`), every five minutes and on focus
  while Places is on (`usePlaceReadings`), handed to the main process
  (`places.ts`); a reading over ten minutes old is none. Taken as: no
  native helper, since Chromium already reads Core Location.
- **The name**: OpenStreetMap's Nominatim on every system, asked with a
  generic client name in the system's language (`lookupPlace`); turning
  Places on is the yes the plan asked for, its words in the settings.
  Taken as: Nominatim on the Mac too, where the plan named CLGeocoder.
- **The places** (`services/places.ts`): a reading inside a place takes the
  one with the smallest radius, so a named place comes before the
  neighbourhood; a quiet one records nothing. Outside, the lookup's
  country, city, neighbourhood and street are made once each, in the
  Library tagged #place, each part of the one above by the places' own
  field, "within" (`:within:`), made once, marked part-of and bound to
  #place ("part of" would write its key `:part_of@…:`, beside the
  definition's own `:PART_OF:`). Radii:
  50 m, 1 km, 10 km, 500 km. Changed 2026-11-17: the first build took any
  field marked part-of, and chained your places by your project field
  (`projecto`); a field of yours is never taken now.
- **The stamp**: after a gesture that makes rows (`create_block`,
  `apply_outline_edit`, `paste_rows`, `duplicate_rows`), its new rows (none
  of the workspace's own structure, none a place) take the place,
  `blocks.made_at`, once the place is named.
- **In the file**: `:MADE_AT: [[id:…]]` (bare: a label would read another
  block's text, which the writer would then have to follow), `:GEO:`,
  `:RADIUS:`, `:QUIET: t` (migration v33, LOAD_VERSION 16, kept by the
  devices' document).
- **Settings › Places**: the switch, how finely (Address, Neighbourhood,
  City), your places with a switch each (link notes made here, or record
  nothing), and "Name where you are…", which makes one at 150 m, part of
  the neighbourhood the lookup names there. Taken as: no map to confirm on.
- **The page**: "Made in Alvalade, Lisboa, Portugal" under its title, each
  place opening its page.
- **The row** (2026-11-17, your word): its bullet's tooltip says it under
  the times, "Made in Casa, Aleixo, Porto, Portugal". A row's read brings
  its place's id (`RowFacts.madeAt`); the window reads each place's names
  once (`get_place_chains`, `lib/place-lines.ts`) and again when a change
  set names a place of the chain.
- **A search by place** (2026-11-17): + Place in a search node's or a
  view's filter adds "Node made at …", the relation `made-at`, which takes
  the rows made at the place or at any place part of it, by the places'
  field (`relationSql`, kept by `search-kept.ts` as a part-of read).
- **When the system won't tell** (2026-11-17, from your report that macOS
  never asked): Settings › Places says, while it's on, what the window
  knows of where you are ("to within about 20 metres", or that the system
  keeps it from Aleph or couldn't tell), with Open location settings to the
  system's pane (`LOCATION_SETTINGS_URL`); naming a place reads again first
  and says why it can't. Why macOS didn't ask stays open: the usage
  descriptions are in the app's Info.plist.
- **The grain you chose** (2026-11-17, found while testing renames): a
  reading takes a place you named, or a place the lookup made at the
  precision you chose; a coarser place never stands in. Before, the
  smallest place around a reading took it whatever its grain, so once
  Alvalade, Lisboa and Portugal existed, a note in Areeiro recorded
  "Lisboa" and a note in Porto "Portugal". At City, a reading inside
  Alvalade takes Lisboa (`placeAround`).
- **Renamed** (2026-11-17, CLAUDE.md rule 12,
  `docs/plans/own-tags-and-fields.md`): #place and "within" are found by
  their roles (`:ALEPH_ROLE: places`, `place-within`), so you can call them
  anything; a place you rename keeps its old name among its other names,
  which the lookup's answer matches.
- **The place alone** (2026-11-17, your word): the page's line and the
  bullet's tooltip say "Made in Casa", the place a note was made in, named
  or the lookup's; the places above it are followed from its own page, by
  its field.
- **Settings › Places, folded** (2026-11-17, your Inbox): what's under the
  switch (Where you are, How finely, Your places) shows only while it's
  on, growing in and out as a fold does; while the system keeps your
  location from Aleph, Where you are is a warning row, on the warning
  wash with its icon (`SettingsRow`'s `warning`).
- **Not built**: the phone half (its captures carrying their reading);
  filed.
- Checks: `places.test.ts`, `row-facts.test.ts`, `load-version.test.ts`,
  `document.test.ts`, `e2e/where-made.spec.ts` (emulated location, a
  stand-in lookup), `e2e/search-criteria.spec.ts` (the place clause).
