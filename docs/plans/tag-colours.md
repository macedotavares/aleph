# Tag colours

`TASKS.md`, Properties & tags: "Tag colours: each tag takes one of 12
curated, distinct colours that adapt to the chrome's tint, for looks and for
legibility, shown on the tag and on the node's bullet", with its addition of
2026-09-27 (a node with several tags blends them on its bullet, lightness
unchanged) and the Inbox entry of 2026-09-29 (the graph colours tagged nodes
with their tag's colour, and an edge runs a gradient from one end's colour to
the other's). Planned 2026-09-29; revised the same night after a three-lens
review (visual, architecture, org format) whose measurements set the numbers
below.

**Status: shipped 2026-09-30**, on the `tag-colours` branch, as planned.
Checked in the packaged app by `e2e/tag-colours.spec.ts` (the assignment
and the file, the chip and the bullet at first paint, the Colour row and a
reopen, the graph's disc and a gradient edge) and by eye in both themes.
What differs from the text above: the Colour row's names are capitalised
(Red, Teal), like the sibling rows' choices; `--graph-disc-mix` lives in
`graph.css` on `.graph-view`, since it is the graph's alone; the
`url(#…)` inside a custom property resolves in Electron 44, so the gradient
edge goes through the same `--edge-stroke` seam as a plain colour and the
inline-stroke fallback stays off (`GRADIENT_VIA_VAR`); and the graph's
build effect tints what it makes itself (`applyTagTints`), so a rebuild
for any reason paints coloured from its first frame.

## What it is

Every tag has a colour, one of twelve. It shows in four places:

1. **The tag chip**, wherever a tag chip is drawn: the name and the tag glyph
   in the colour, a wash of it behind. `TagChip` is the one chip; the
   suggestion row's hand-rolled read-only chip becomes its `readOnly`
   variant, so the colour reaches every surface that draws a tag. The chips
   of a search clause are `ChipPicker` chips and keep the accent (a chosen
   value, D21).
2. **The bullet of a tagged row.** Today every tagged row's bullet is the
   accent's edge colour. It becomes the tag's colour at the same weight:
   solid glyphs (dot, diamond) one step lighter at rest, line glyphs (tag,
   search, field icons) full; hover and the focused row one step up, as D30
   and D32 have them. A row with several tags blends them in **oklab**: the
   lightness holds, and opposed hues desaturate toward the ink ramp, so a
   two-tag row reads as "several tags" and can't impersonate a third tag
   (an oklch mix of red and cyan lands on violet's own hue). A
   template-seeded row (`.template-tinted`) takes its source tag's colour
   at the same steps; a row's own tags win over its template tint.
3. **The tag's own row bullet** (the tag glyph, under Tags and anywhere the
   row appears). The hoisted title draws no bullet; there, the chips carry
   the colour.
4. **The graph.** A block's disc fills with its first tag's colour, a tag's
   ring strokes in it, and an edge whose two ends differ runs a gradient
   between the two; an edge with one untagged end fades from its colour to
   the edge's own grey. All at rest weights that land on today's ink steps
   (below), so the canvas stays a calm topology with colour in it. Hover
   lifts a tinted node and its edges to the full colour, the label too;
   untinted nodes and edges keep the accent highlight. The tooltip's tag
   glyph takes the colour through the same seam as the chip.

Unchanged: the pinned sidebar's rows (R4 territory), search-clause chips.

Choosing it: a **Colour** settings row on the tag (D13's synthesised rows):
`◦ Colour · ● teal`, the dot drawn in the tint before the word. It sits
under the tag's row wherever the row is expanded, and on the hoisted tag
title, the same places a definition's Type row sits. The word opens a
popover of twelve swatches, each a dot beside its name. No picker beyond
that; twelve is the point.

Assignment: a tag with no colour gets one when it comes to exist: at load,
or when the app makes it. Tags are walked in their **placement order under
Tags** (file order, what the loader numbers from and the writer emits in;
`findOrCreateTagBlock` appends), blank rows left out. The cursor is the
last colour seen, read or assigned; a tag without one takes the least-used
colour, ties broken by walking the palette from the colour after the
cursor. So the first twelve tags are all distinct, the thirteenth repeats
the least-used hue, and the walk is deterministic from the file alone
(`:CREATED:` has minute precision and ties, so creation time is not the
order). The assignment is written to the tag, so it never shifts
afterwards: deleting a tag changes no other tag's colour.

## The org file

The colour is a drawer key on the tag block, after its times:

```text
** pessoa
:PROPERTIES:
:ID: 8d6e…
:CREATED: [2026-09-20 Sun 10:12]
:UPDATED: [2026-09-29 Tue 23:40]
:COLOR: teal
:END:
```

- `COLOR` joins `RESERVED_KEYS`, and the drawer chain gets a `:COLOR:` arm
  before the generic branch (a reserved key with no arm is dropped
  unread), into `OrgBlock.color: string | null`. Today the line loads as an
  ad-hoc `COLOR` property on the tag block and the tag writer drops it at
  the next save.
- The value is one of the twelve names, validated in `@aleph/shared`.
  Anything else reads as unset, and the next save writes the assigned
  name. A `:COLOR:` on a block that isn't directly under Tags is ignored
  and not written back. Trade-off, recorded in `emacs-org-file.md` beside
  the other reserved keys: a hand-written `:COLOR:` on an ordinary heading
  (Org's keys are upper case) no longer round-trips as an ad-hoc property.
  A user property named `color` serializes as `:color:` and is safe; the
  check is case-sensitive like every reserved key.
- Written by the tag-block writer in `serialize.ts` from
  `SerializeData.tagColors: Map<tagBlockId, name>`.

Boot runs `syncWorkspace` right after `loadWorkspace` (the "initial sync",
`main/index.ts`), so an assigned name reaches the file in the same launch,
as fresh `:ID:`s and renamed tags do. There is no file watcher; an edit in
Emacs is read at the next launch.

The twelve names, in palette order, with the OKLCH hue each is drawn at:
`red` 20, `orange` 50, `amber` 80, `lime` 110, `green` 140, `teal` 170,
`cyan` 200, `blue` 230, `indigo` 260, `violet` 290, `magenta` 320, `rose`
350. Thirty degrees apart, offset so none sits on the accent (h 272 light,
278 dark; indigo and violet are 12° and 18° off it). The names are hue
labels, chosen from the dark rendering, and are written into the user's
file for good: in the light theme amber renders ochre, lime olive and blue
a teal-blue. Nobody "fixes" the names later.

## The index

`tag_colors (tag_id TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE
CASCADE, color TEXT NOT NULL)`, keyed by the tag block's id: a rename moves
nothing, and a deleted tag keeps its row through the trash (which is what
lets undo bring the colour back; the cascade is a safety net for a hard
delete). The renderer wants the map by tag *name*; the service joins
through the placement under Tags.

- Migration, the convention since V14: one unconditional
  `db.exec('CREATE TABLE IF NOT EXISTS tag_colors (…)')` after the
  `org_preamble` line in `runMigrations`, with a V26 comment. No
  `SCHEMA_VERSION` bump (it has stayed 16 through V25) and nothing in
  `schema.ts`.
- The loader wipes `tag_colors` with the other org-derived tables (the
  wipe runs with foreign keys off, so the cascade does nothing there).
  `loadBlockTree` inserts the row at the placement site when the parent is
  Tags and `block.color` is a known name. `ensureTagColors` runs as a
  repair pass right after `ensureTagContainers`, inside the transaction,
  so a tag typed in Emacs with no drawer gets a colour.
- Every count and lookup is scoped to live tag blocks: placed directly
  under Tags, absent from `trash`, with a name.
- `services/tag-colors.ts`: `listTagColors(ctx)` is a pure read (name, id,
  colour per live tag); `setTagColor(ctx, tagId, name)` writes and requests
  a sync; `ensureTagColors(db)` assigns and returns how many it assigned.
  Assignment happens at the write sites where a tag comes to exist, which
  already request a sync: the loader; `addTag` when it created the tag
  block; the typed-row path, where a blank row under Tags is named
  (`commitTagName` → `renameTag`, and `updateBlock`'s tag-row branch); and
  `restoreBlock` of a tag block whose row is gone. A read never writes.
- IPC `list_tag_colors`, `set_tag_color`; `serialize-data.ts` reads the
  table into `tagColors`.

## The palette

Tokens in `tokens.css`, one per name, per theme, in OKLCH at one lightness
and one chroma so the twelve differ in hue alone:

```text
--tag-l: 0.50; --tag-c: 0.10;             /* light */
--tag-l: 0.72; --tag-c: 0.11;             /* dark */
--tag-red: oklch(var(--tag-l) var(--tag-c) 20);
…
```

Measured (WCAG, sRGB): light text on white 5.4:1 (cyan, the floor) to
6.4:1 (rose); on the chip's 10% wash 4.68 to 5.54. Dark on `--surface`
6.5 to 7.2; on the 14% wash 5.36 to 5.86. The 4.5:1 floor for 12px text
(design-system, "Note text") holds on every surface. At fixed OKLCH
lightness the WCAG spread across the wheel is about 1.0:1, so one
lightness is right and no hue needs its own. C 0.10 keeps all twelve inside
sRGB except cyan, which clips by 0.015 (a note in the token comment); the
accent is C 0.189, and twelve colours that sit on every tagged row stay
quieter than the one accent (direction rule 2). Dark L 0.72 sits just above
the accent (0.70) in the band of the status inks (`--danger` 0.718, `--ok`
0.747), so tags read as the same family.

No mix toward the accent: in oklch a 10% mix rotates the hues 90° from the
accent by 14–17° and leaves the spacing at 27°–63°. The palette adapts to
the chrome's tint through the surface instead: every derived step is a mix
toward `--surface` or `--ink`, so a tinted chrome carries into each wash
and soft step, and the chrome-tint setting on the Styling backlog needs
nothing from the swatches.

The steps, per theme, all mixed in **oklab** (hue-stable toward a
near-neutral; the dark surface is C 0.014 h 279 and an oklch mix would
drag red toward rose):

```text
--tint-soft: 32%;  /* light */  42%;  /* dark */   solid glyph at rest
--tint-press: 22%; /* light */  26%;  /* dark */   line glyph on hover/focus
--tag-wash: color-mix(in oklab, var(--tag-tint, var(--accent)) 10%, var(--surface));  /* 14% dark */
```

- Solid glyph at rest: `color-mix(in oklab, var(--tag-tint, var(--accent))
  var(--tint-soft), var(--surface))`. Today's `--accent-edge` is the accent
  at 31–34% into white (L 0.845), 40–43% into the dark surface.
- Line glyph at rest, and a solid glyph on hover or on the focused row:
  `var(--tag-tint, var(--accent))`.
- Line glyph on hover or focus: `color-mix(in oklab, var(--tag-tint,
  var(--accent)) calc(100% - var(--tint-press)), var(--ink))`. Today's
  `--accent-hover` is 21% of the way from the accent to ink.
- The collapsed halo follows (`currentColor` at 30%).

With `--tag-tint` unset every rule falls back to the accent tokens' own
values, so an untagged surface looks as it does today.

The chip: the wash is one token read by both fills, the resting background
(`primitives.css`, the `.chip, .block-tag` rule) and D27's hover `::before`
layer; the text is `var(--tag-tint, var(--accent))`; the cross stays
`--danger`. The dead colour pair on `.block-tag` in `outliner.css`
(overridden by primitives.css, loaded last) goes.

The graph: edge stops `color-mix(in oklab, tint 26%, var(--surface))` in
both themes (lands on `--rule-strong`'s L 0.87; an edge with one untagged
end runs from that to `--rule-strong`); block disc 70% light, 63% dark
(lands on `--ink-faint`); tag ring the full tint (L 0.50 against
`--ink-muted` 0.46; dark 0.72 against 0.71). Opaque mixes, never
`stroke-opacity`: edges cross and stack where dense, and graph.css records
that 0.7 opacity made them vanish. Highlight: a tinted edge lifts its stops
to the full tint at stroke-width 2; a tinted node lifts its fill or ring to
the full tint and its label takes the tint; subdued stays 0.5 / 0.15.
Rewrite the "Greyscale defaults" comment in graph.css.

The blend, `blendTagTints(tints)` in `src/lib/tag-tint.ts`: nested
`color-mix(in oklab, …)` with weights that give each tag an equal share
(`mix(mix(a, b) 66.67%, c)` for three). CSS does the mixing, so the theme
switch and any later palette change need no code.

## Renderer

- `packages/shared/src/types/tag-color.ts`: `TAG_COLOR_NAMES` (palette
  order, what the assignment walks), `TagColorName`, `isTagColorName()`,
  `TagColor { tagId, tag, color }`. Exported from the shared index. Nothing
  in `block.ts`, `constants/index.ts` or `property-capabilities.ts`, which
  another session is editing.
- `contexts/TagColorsContext.tsx`, a `TagColorsProvider` in `AppShell`
  beside `PropertyDefinitionsProvider`, for the same reason that one
  exists: rows arrive with their tags at first paint (`useChildren` seeds
  `useTags`), so a map that arrives later paints every tagged bullet and
  chip in the accent and flips it one round trip later. It fetches
  `listTagColors` once and renders its children only once that resolved (a
  failed fetch resolves to an empty map). It refreshes on
  `GRAPH_CHANGED_TOPIC` (every main-process write: rename, delete, undo,
  the typed-row path) and on a `tag-colors` topic the picker bumps for
  immediacy. `useTagColors()` gives the name → colour map and the set of
  tag block ids; `useIsTagBlock(id)` the fact.
- `BlockBullet` gains `tint?: string` (a CSS colour expression), set as
  `--tag-tint` on `.outline-item-toggle`; the `.tag-tinted` and
  `.template-tinted` rules read it with the fallbacks above. `OutlineItem`
  computes the tint from its tags and the map, the template tint from
  `templateTag`, own tags first.
- `TagChip` reads its own colour from the provider by name and sets
  `--tag-tint` on itself; parents pass nothing. It gains `readOnly` (no
  remove button, no open), which `SuggestionRow` uses.
- `TagSettingsRows` (a sibling of `PropertySettingsRows`, sharing its
  exported `SettingRow` and `ChoiceButton`; a choice's label may be a node,
  the dot beside the name). In `OutlineItem`, `hasSettingsRows` becomes
  `(isPropertyDefinition || isTagBlock) && decoration.editors`; a tag keeps
  the plain `rowKey` collapse key (the `propdef:` key and the unnamed
  definition's auto-expand stay scoped to definitions, so a tag row being
  named doesn't pop open a Colour row); `hasHiddenContent` is true for
  every tag row, so a tag with no Fields or Template shows the collapsed
  halo, on purpose. The same fact feeds `bulletGlyphFor`'s `isTag`, so a
  tag block drawn in a references panel or a portal takes the tag glyph and
  its rows. `Outliner` mounts the rows on the hoisted tag title as it does
  the definition's. Follow-up: `{ role: 'tag' }` in `BlockRole` once
  `block.ts` is free.
- `GraphView`: the build effect creates a `<defs>` and a `gradientEls`
  array indexed like `lineEls`; `paint()` copies each line's endpoints to
  its gradient (`gradientUnits="userSpaceOnUse"` takes the referencing
  line's user space, the zoom group's transform included). A tint effect
  (deps: the colour map, `simNodes`, `simEdges`), separate from the build
  effect and never touching the simulation, sets `--node-tint` /
  `--node-tint-hi` on each node group and `--edge-stroke` /
  `--edge-stroke-hi` on each line (a colour, or `url(#edge-gradient-N)`
  for an edge whose ends differ), and fills or nulls `gradientEls`. The
  CSS reads `fill: var(--node-tint, var(--ink-faint))` at rest and
  `var(--node-tint-hi, var(--color-accent))` highlighted, the same pair for
  edges and rings, so untinted nodes and edges fall through to today's
  look. A gradient's stops read `--stop-a` / `--stop-b` set on the gradient
  element (rest and full pairs), and `applyHover` toggles `is-highlighted`
  on the gradient as it does on the line, since a `<defs>` element inherits
  from the SVG root and can't read the line's class. The one thing to
  verify in the app before relying on it: a `url(#…)` inside a custom
  property resolving against the document. If it doesn't, gradient edges
  set `stroke` inline instead and their highlight rule changes only the
  width.

Undo doesn't cover choosing a colour (it joins pins and graph positions in
the undo item in `TASKS.md`).

## Tests

- `packages/org`: `:COLOR:` parses on a tag block into `color`, is
  reserved (absent from `properties`), and serializes after `:UPDATED:`;
  a heading elsewhere with `:COLOR:` writes none.
- `org-sync/tag-colours.test.ts`: the loader keeps a file's colours; the
  assignment gives twelve tags twelve colours in placement order, skipping
  the ones already taken and starting after the last seen; an unknown name
  reads as unset; a reload assigns nothing new; the assigned names are in
  the first serialization after load; a trashed tag is out of the count.
- `services`: `addTag` on a new tag assigns; `renameTag` of a blank Tags
  row assigns; `listTagColors` leaves out trashed tags.
- `src/lib/tag-tint.test.ts`: the blend string for one, two and three
  tags, in oklab.
- `e2e/tag-colours.spec.ts`: a tagged row's bullet and chip take the tag's
  computed colour at first paint; the Colour row changes it and a reopen
  keeps it; the graph's disc for the tagged block is that colour and a
  mixed edge carries a gradient.

## Docs

`design-system.md`: D33 (the palette and step tokens, the chip and bullet
rules, the graph's weights), tokens table. `spec.md` §5.4: replace the
"Not built: tag colours" note. `emacs-org-file.md`: the `COLOR` row.
`TASKS.md`: check the item, fold the Inbox entry in, a Status line, and the
undo item's list.

## Revision — Carbon palette (2026-10-01)

The OKLCH wheel shipped above traded distinctness for a uniform text
floor: twelve hues at one lightness left cyan, blue and indigo easily
mistaken for each other in small areas and side by side. On Miguel's
call the swatches are now IBM Carbon's categorical palette, entries
01–12, as fixed hexes per theme in `tokens.css` — Carbon separates
same-hue entries by lightness grade, so every neighbour differs in hue
or in weight. New names, in Carbon's order and shown so in the picker:
purple, cyan, teal, magenta, red, maroon, green, blue, pink, yellow,
aqua, navy. The six retired names (orange, amber, lime, indigo, violet,
rose) read as a bijection onto the six new ones (maroon, yellow, aqua,
navy, purple, pink) at load, so twelve old tags stay twelve distinct
colours, and the next save writes the current names. The trades, taken
knowingly: five light and three dark entries sit at Carbon's 3:1
graphics floor, under the old 4.5:1 text floor, and the palette no
longer rises in chroma with a saturated chrome (`--tag-c` is gone). The
derived steps (`--tint-soft`, `--tint-press`, `--tag-wash-mix`) and the
oklab blend are untouched.

## Revision — the neutral (2026-10-11)

TASKS.md, Styling, filed 2026-10-07: "Replace the navy tag colour with a
neutral one, well harmonised with the app's chrome, that becomes the default
for new tags. Make it the first colour in the tag colour picker." Your
answer, 2026-10-09: the neutral comes first in the walk, so the first tag
takes it and later tags still walk the colours; `:COLOR: navy` reads as the
neutral, as `indigo` read as navy, and the next save writes its name.

- `neutral` heads `TAG_COLOR_NAMES` (shared), navy is gone from it, and
  `LEGACY_TAG_COLOR_NAMES` maps `navy` and `indigo` to it. The walk takes
  the list's order, so nothing else in it changed.
- `--tag-neutral` (tokens.css) is a slate at the chrome's hue, so it sits
  with the chrome whatever hue the chrome takes; the rest of the palette
  stays fixed, as the Carbon revision chose. Deep in the light theme and
  light in the dark one, as navy was: about 7:1 and 6:1 on the surface.
- The session's first save renders the whole file (the writer starts cold),
  so `:COLOR: navy` lines become `:COLOR: neutral` at the next save. In
  `evalspace.org`: pessoa, reunião and empresa.
- The neutral lends a link no colour (design-system D52, revised). Your
  Inbox entry of the same night, "Self-referential links (very common in the
  references) are grey instead of accent. Aliases are grey too", was those
  three tags: every link to a person, a meeting or a company drew in navy's
  near-black ink, and a person's References are all links to them. Kept to
  D52's rule, the neutral would have made them plain grey.
- Tests: `tag-color.test.ts` (shared), `tag-colours.test.ts`,
  `tag-colors.test.ts`, `link-tints.test.ts`, `e2e/tag-colours.spec.ts`.

