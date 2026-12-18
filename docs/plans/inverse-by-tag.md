# A field's heading and part-of switch, per tag

TASKS.md, Properties & tags: "On a project's page, a meeting that names it
shows under Appears as projecto, and only its initiatives under
Iniciativas, as its parts." Planned 2026-11-13 by the autopilot, beside
[`part-of-and-inverse.md`](./part-of-and-inverse.md), which built the
field-wide `:INVERSE:` and `:PART_OF:` this refines.

## Your answers

- **2026-11-13**: a heading and a part-of switch per tag that carries the
  field. On `projecto`, #iniciativa's holders are listed as Iniciativas and
  are part of their projecto; #reunião's as Reuniões, and no part. Command
  Center's page then lists its initiatives and its meetings apart, and a
  search for what is part of it leaves the meetings out.
- **Taken as, 2026-11-13** (Claude, under the item): the field's own
  heading and switch stay its default, for a tag that sets neither and for
  one that takes the field later, so today's `:PART_OF: t` means every tag
  until one is switched off; per-tag lines in the definition's drawer,
  written only where a tag differs, read in batch Emacs; the settings a
  small table in the field's settings, a row per tag that carries it;
  evalspace's fields keep their meaning with no conversion.

## Today

- `property_definitions.inverse_name` and `part_of` (v7, v8), from
  `:INVERSE:` and `:PART_OF: t` on the definition's heading.
- `namedSections` (`services/placements.ts`) groups a value's holders by
  their field's section name (`inverseSectionName`: the name, or "Parts"
  for a part-of field); `getBlockReferences` leaves those fields out of
  "Appears as".
- `partOfSql` and its re-test form (`services/search.ts`) walk the chain
  through every value of a field with `part_of = 1`.
- The definition's rows: "Listed on the value as" and the switch, "A
  #iniciativa or #reunião is part of its projecto" (`PropertySettingsRows`).

## In the file

Two keys on the definition's heading, after `:PART_OF:`, each written only
while a tag differs from the field's own setting, each one line, a tag by
its name with `#` and then its setting, in the order the tags first carried
the field:

```org
** projecto
:PROPERTIES:
:ID: …
:TYPE: search-result
:INVERSE: Iniciativas
:PART_OF: t
:INVERSE_FOR: #reunião "Reuniões"
:PART_OF_FOR: #reunião nil
:END:
```

- `:INVERSE_FOR:` pairs a tag with its heading, quoted as org-roam quotes
  `:ALIASES:` (a heading may hold spaces); `""` says none, the holders
  staying in References' "Appears as".
- `:PART_OF_FOR:` pairs a tag with `t` or `nil`.
- A tag that sets neither takes the field's own `:INVERSE:` and
  `:PART_OF:`. A tag's line goes when it matches them again.
- Emacs reads both as plain properties. Checked in batch Emacs on
  2026-11-13 (`emacs -Q`, Org as bundled): `org-entry-get` gives
  `#reunião "Reuniões de equipa" #ideia ""` and `#reunião nil`, and
  `split-string-and-unquote` splits the first into `("#reunião" "Reuniões
  de equipa" "#ideia" "")`, the accented tag, the space and the empty
  heading kept.

## In the index

A table of its own, one row per field and tag that differ (a forward
migration): `tag_field_settings (property_id, tag, inverse_name, part_of)`,
`inverse_name` null for "as the field", `''` for none; `part_of` null for
"as the field", 0 or 1. The load reads the keys into it; the writer writes
them back, which makes the table a writer table, with its triggers in
`org-writer.ts` and its rows in `org-writer.test.ts`; the document between
devices keeps it (`document/reader.ts`, `document/triggers.ts`, held by
`document.test.ts`); `change-sets.ts` names its writes (the definitions'
global). `LOAD_VERSION` rises, a load reading keys it didn't.

Built 2026-11-13 (step 2): the tag by its name, as `tag_properties` and the
drawer name it (migration v29, after a v28 keyed by the tag's block that a
working build applied: a tag renamed in its file outside Aleph unlinked the
row on a reload, while a load of the same files kept the line by its name).
A rename in Aleph carries the rows to the new name, outside the relabel, so
the document records it as the field's change. A tag deleted or replaced
leaves its lines in the field's drawer, by its name, as the file keeps them:
the undo needs nothing, and a tag made again with that name takes them. The
rows keep the drawer's order, the tags with a heading first, then those with
a switch alone, which a load numbers them by.

## Which tag a holder answers to

A holder's setting comes from the first of its tags, in the order the
block got them, that carries the field in its `Fields`, as a field's bullet
takes its colour (D-entry of field bullets); a holder whose tags carry the
field none of them (a value typed on a block with no such tag) takes the
field's own setting.

## The reads

- **The sections** (`namedSections`): each holder lands in the section its
  tag's heading names, or in References' "Appears as" when its heading is
  none. Two tags with one heading make one section, as two fields with one
  name do.
- **References** (`getBlockReferences`): "Appears as projecto" lists the
  holders whose heading is none, a field's holders now split across both
  places by tag.
- **Part of** (`partOfSql`, the re-test form, `kept-counts` where the
  clause reads one): a link in the chain counts only where its holder's
  setting is on, its tag's or the field's. The holder's tag joins the
  recursive query as one more join on `block_tags` and the new table, and
  `search-kept.test.ts`'s walk gains tag changes on holders.
- **The rows' check** (`useInverseRelations`'s one check per pause): any
  field or tag setting naming a section.

Built 2026-11-13 (step 3): one rule in SQL, `holderSettingSql`
(`services/tag-field-settings.ts`), read only for a field some tag sets, so
every other field costs one probe. "The order the block got them" is
`block_tags.created_at`, then the tag's name, as the Graph lists a row's
tags; a load gives a block's tags one time, so a holder with two such tags
answers to the first by name after a rebuild. The trail graph names a
field's way back by the same rule. A definition carries its tags' settings
(`PropertyDefinition.tagSettings`), which the rows' check and the settings
table read. The kept search runs a Part of clause whole when a holder's
tags change while any field sets one per tag. Held by
`inverse-by-tag.test.ts`.

## On the definition

*2026-11-24:* unchanged; the table shows wherever "Listed on the value as" does, now every Free field and fixed options ([one-field-type-for-writing.md](./one-field-type-for-writing.md)).

In the field's settings, under "Listed on the value as" and the switch, a
small table, a row per tag whose `Fields` hold the field: the tag's chip,
its heading (typed in place, its placeholder the field's own), and its
switch (On, Off, or "as the field"). One undo step each, as every
definition setting. Through the definition's own rows (`PropertySettingsRows`,
rule §10): the tags as rows, the two settings as their cells.

The switch's line, "A #iniciativa or #reunião is part of its projecto",
names only the tags it holds for.

## Motion

None new: the table's rows show with the settings rows, and the sections
fold as a References group folds.

## Tests

- Org: both keys read and written, only while a tag differs; a heading
  with a space; `nil`; batch Emacs reads them.
- The load and the writer: `org-writer.test.ts` (the table's rows),
  `kept-index.test.ts`, `load-version.test.ts` (raised), `document.test.ts`
  (the table kept), `reload.test.ts` (an edit of a key outside Aleph).
- `inverse-relations.test.ts`: Command Center lists Iniciativas and
  Reuniões apart; a tag with no heading leaves its holders in References; a
  holder with both tags answers to its first.
- `part-of.test.ts`: the chain skips #reunião's holders, at a depth and
  whole; `search-kept.test.ts`'s walk with tags added and taken off holders.
- `e2e/inverse-relations.spec.ts`: the table on `projecto`, Command
  Center's page, the Part of clause, the file after each.

## Order of the build

1. The keys in `packages/org` and the batch Emacs check.
2. The table, the load, the writer, the document and the reload, with
   their walks.
3. The reads: sections, References, part-of and its re-test.
4. The settings table.
5. The spec (§ fields, inverse relations), design-system's settings rows.
