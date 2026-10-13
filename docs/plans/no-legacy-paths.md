# No legacy paths

Miguel's rule of 2026-10-13: **we shall not shape the product around
development-stage test files.** Aleph has no users; every org file that
exists is a development artefact. Code whose only job is to read, repair or
migrate what an older build wrote goes, and the working file
(`~/Documents/showoff/showoff.org`) is converted once, by a script run on
the file. Reading what *Emacs* writes stays: that is product.

The test: would a brand-new user, with a brand-new workspace, ever reach
this path, by using Aleph or by editing the file in Emacs?

**Shipped 2026-10-13**, in five commits and a sweep (9cd0773e … 3767840e),
and the live file converted the same day.

## What the live file held (scan of 2026-10-13, 21,033 lines)

Nothing for almost every reader below. Three things, converted by a script
run once on the file (a backup kept), checked first by loading the
converted copy with the new build: every count matched the live index
(3,551 blocks + 9 Fields − 2 dead values, 823 − 2 values, 29 bindings, 24
definitions), and a second load wrote the file unchanged.

| What | Count | Conversion |
|---|---|---|
| Tags with no Fields | 9 | none needed: the load gives any tag its Fields, as it does one typed in Emacs |
| Date values linking to a block that doesn't exist (`[[id:X][]]`) | 2 | the drawer line goes (`hora` on "comi noodles", `prazo` on "New task") |
| A clause saved as "Edited after today" | 1 | `"op":"on","date":"today"`, what it read as |

## Goes (only an old Aleph file reaches it)

**Tags**
- "Turn into Fields" / "Turn into Template", the typed name "Template"
  making its container (C3), and the promotion behind them
  (`promoteTagChild`, `tagChildPromotions`, the `promoted` receipt): every
  tag has its Fields, and a typed row goes into Template.
- The binding encodings before containers: `:SCHEMA:`, `:SCHEMA_KEYS:`,
  the child-link form, and `ensureTagContainers` making Fields from them.
- `:REQUIRED:` by definition id.
- `foldSpacedTagBlocks`, `renameTagsOrgCannotRead`: repairs of names old
  builds stored.
- Pass 3c: copies cloned from a system container (a fixed bug's leftovers).
- Retired tag colour names (`LEGACY_TAG_COLOR_NAMES`).

**Fields and values**
- `:TYPE: created` / `edited` read as a Date set by it, and v47's row
  conversion (added today; the column stays).
- Retired types read as Text (`url`, `image`, `file`, `location`).
- `:VALUES: tagged` and `migrateToSearchResult`.
- A day link as a Date value (before DT1), in `settleDateValues`.
- Pass 14, relabelling empty value labels.
- Labels written before escaping (`labels.ts`).
- Several references on one drawer line, and the stray `]` run
  (`property-values.ts`).
- `prop@<uuid>` drawer keys and plain keys before change 7 (`slugify.ts`).
- Epoch-millisecond `:CREATED:` (`timestamp.ts`).

**Searches**
- The single `tag` clause shape, clauses naming a property by id, and
  "before / after today" on Created, Edited and Done, in the reader, the
  rename rewrite and the panel.

**Outline**
- A level-1 `* Tags` or `* Properties` heading with no `:ID:` read as the
  anchor.
- `CollapseContext`'s cleanup of the old per-tag storage key.

**App data**
- A pre-V1 config (`workspacePath`), a `workspace.org` in the app data
  folder, and the shared `aleph.db` before P1 (`adoptLegacyIndex`), with
  the adoption flow they feed.

**Found in the sweep**
- The tree loader dropping a sole-link heading directly under a tag (the
  pre-Stage-2 binding form).

## Stays (product: a new user reaches it, or Emacs writes it)

- Un-trashing a heading the file has again; a tag typed in Emacs taking a
  colour; a heading typed under a tag in Emacs going into Template; a
  missing anchor recreated; the Library filing itself.
- A sole-link heading with a drawer becoming a placement, and a day placed
  outside its month becoming a link (`clone-repairs.ts`): the same rule the
  app applies to what is typed, and Emacs can write either.
- Template self-heal when a source heading was deleted in Emacs (pass 2).
- Reading Org timestamps, keywords and drawers as Emacs writes them, and a
  drawer line holding several links.
- Passes 12 and 13 (no Library entry for a schema or calendar block) and
  13b (the calendar in date order), the seed putting every anchor at its
  place, and an anchor recreated when the file lacks it: rules held against
  any file, a placement line, a day or an anchor moved in Emacs included.
  Their comments said "an older file"; they now say what they hold.
- `prop@<uuid>`, still the key written for a name with no slug.
- The default collapse key cleared as the renderer starts: live behaviour,
  so state with no key of its own lasts one session.

## For Miguel to decide

- **The index's migration chain** (`db/migrations`, v1–v47). The index is
  derived and rebuilt from the file at will; the chain exists so a kept
  index survives an update. With no users it could become one schema and
  a rebuild whenever the schema changes. CLAUDE.md rule 6 says migrations
  are forward-only and never edited, so this is your call.
- **Old versions in history.** H2 opens past versions of the file through
  today's loader. Versions from before a removed format will read without
  it (a `:SCHEMA:` tag with no fields, say). All of them are development
  versions. *Answered: as is.*
- **Pass 3**, trashing empty template copies. *Checked: it stays.* A row
  added to a Template is copied to every tagged node as it is created,
  still empty, and emptying a template row empties its unedited copies.
