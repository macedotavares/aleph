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
