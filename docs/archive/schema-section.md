# Plan: the Schema section

One sidebar entry — **Schema** — replaces the Tags and Properties
entries, and the org file grows a `Schema` anchor that owns both. Tags
and Properties stop being top-level siblings of Library, and schema
blocks stop being filed in the Library as entries of their own.

Target shape:

```
* Root
** Library
** Calendar
** Schema
*** Tags
*** Properties
** Favorites
```

---

## 1. Why

Two problems, one cause: tags and property definitions are configuration,
and the workspace has no place for configuration.

**The sidebar.** Tags and Properties are two entries for one concern.
Neither is a place the user keeps content; both are places they define the
shape of content.

**The Library.** Binding a property into a tag's `Fields` container goes
through `convertToClone`, which grants the referenced block Library
citizenship unconditionally (`services/placements.ts:578`). So
`difficulty` and `company` sit under `** Library` in the real workspace,
as direct children, between `Varatojo` and `Ethan Sorel`. The Library's
child list is where the user's entries live. Those two are definitions.

Hiding them would be the wrong fix: a property still has to appear in
every properties table, including on blocks that live under Library. What
ends is the standalone Library **placement** — the entry in the Library's
own child list. Placements are filing; property tables read
`block_properties` / `property_definitions` and are untouched by this.

## 2. Decisions

| # | Question | Decision |
|---|---|---|
| D1 | Where do Tags and Properties live? | Under a new `Schema` anchor, `…0007`, at Root position `a2`. Tags `a0`, Properties `a1` within it. |
| D2 | Is Schema a navigable view? | No. Like Root, it structures the tree and is filtered out of every ancestor path, so `rootId` stays Tags / Properties and no `Schema ›` crumb appears. |
| D3 | The switcher | Fixed chrome at the top of the Schema screen, visible at every depth — including when a tag or definition is hoisted. |
| D4 | Scope of the Library de-pollution | Tag blocks, property definitions, and `fields` / `template` containers never take a Library placement. Option blocks keep theirs: a fixed property's options are value nodes, and the user expects to find them in the Library. |
| D5 | Existing workspaces | Re-parented on load, one-way. The org file is rewritten on the next save. No data is lost: every re-parented block keeps its subtree, and every dropped Library placement is a *second* placement of a block that keeps its canonical one. |

## 3. Work

### 3.1 Constants — one declaration

`ROOT/LIBRARY/DAYS/TAGS/PROPERTIES/FAVORITES_BLOCK_ID` are declared four
times today: `shared/constants`, `org/types.ts`, `db/seed.ts`,
`org-sync/load.ts`. A seventh anchor added four times is a drift waiting
to happen, so the three copies collapse onto the shared one first.

- `shared/constants`: add `SCHEMA_BLOCK_ID`, extend `ANCHOR_BLOCK_IDS`,
  add `NON_NAVIGABLE_ANCHOR_IDS = {Root, Schema}`.
- `org/types.ts`: re-export from `@aleph/shared` (it already does this
  for the container kinds).
- `seed.ts`, `load.ts`: import, delete the local copies.

### 3.2 The anchor

- `seed.ts` — `CHILD_ANCHORS` gains a parent column. Each anchor is
  forced to exactly one placement at its canonical parent: create when
  missing, **move** when found elsewhere (this is the migration), delete
  any other. Empty anchor content is backfilled with the label, which is
  what gives a brand-new `Schema` block its name.
- `load.ts` — Schema joins the pre-created anchor set, and the pass-9
  Library-citizenship exclusion list.
- `serialize.ts` — no change. The `Tags` and `Properties` branches key
  off block id; level never enters it, so they already write correctly
  one level deeper.
- `block-role.ts` / `BlockRole` — `anchor: 'schema'`.
- `graph.ts` — Schema is an anchor, so it is not drawn as a node.

### 3.3 Schema blocks never enter the Library

New `services/schema-blocks.ts`:

- `isSchemaBlock(db, id)` — a tag block (placed under Tags), a property
  definition, or a `fields` / `template` container.
- `dropSchemaBlocksFromLibrary(db)` — repair pass 12, run on every load.
  Only removes a Library placement when the block has another one, so a
  block can never be orphaned by it.

Callers: `blocks.ts:ensureLibraryPlacement` and
`placements.ts:convertToClone` both consult `isSchemaBlock` before
filing.

### 3.4 The screen

- `Section` becomes `calendar | library | schema | graph`; the section
  view carries `segment: 'tags' | 'properties'`.
- `sectionForRoot` maps Tags, Properties and Schema to `schema`, so the
  sidebar highlights correctly from a hoisted tag.
- `SchemaSwitcher` renders above the outliner in `AppContent`, outside
  the `Outliner` (which is keyed by `rootId` and would otherwise remount
  the switcher on every segment change). Sticky under the chrome band.
- New primitive: `<SegmentedControl>` — see `design-system.md`.
- `BreadcrumbBar.ROOT_LABELS` gains `Tags`, which was missing and made
  the Tags root crumb hit the "unknown anchor" warn.

## 4. Tests

- `org-sync/schema-anchor.test.ts` — a legacy-shaped file loads, gains
  the anchor, re-parents, serializes to the new shape, and is stable on a
  second pass. Definitions, options, tag bindings and property values all
  survive.
- same file — a definition carrying a legacy Library placement loses it,
  and still resolves as a property value on a Library block.
- `placements.test.ts` — binding a definition into a `Fields` container
  adds no Library placement.
- `block-role.test.ts` — the Schema anchor's role.
- e2e — `gotoSection(page, 'Tags')` becomes `gotoSchema(page, 'Tags')`.

## 5. Not in scope

- Option blocks under a definition keep their Library placements (D4).
- `Favorites` stays a direct child of Root. It is a sidebar affordance.
- The graph's `isAnchor` still omits Favorites — a pre-existing gap,
  untouched here.
