# The part-of field, and inverse relations

Two TASKS.md items under Properties & tags, planned as one at your word
(2026-10-18): T5, inverse relations, parked since 2026-09-27; and a field
whose value is the whole its holder is part of, Tana's "part of".

## Your answers

- **Inverse relations** (2026-10-16): a node that property values point at
  shows what points at it, under a name: a section under Properties, the
  name set on the definition (`:INVERSE: People`), unfiltered. (T5's second
  shape; the first, a search node in the pointed-at tag's Template, stays
  possible with what FD2 built.)
- **Part of** (2026-10-16): it chains (a district of Lisbon is part of
  Portugal); the whole lists its parts in a section under Properties, T5's
  shape, which T5 takes with it; a search clause finds parts through the
  chain to a depth the clause sets, 3 by default (a clause with no depth
  to set goes through the whole chain); in the graph, as any field value's
  edge.
- Both join phase 1, one plan (2026-10-18).

Planned 2026-10-18 by the autopilot; questions at the end.

## In the file

Two keys on a field's definition, last in its drawer (after `:DEFAULT:`),
each written only when set, so a definition without them gains no line
(CLAUDE.md, rule 1):

- `:INVERSE: People`: the name the pointed-at node lists its holders under.
- `:PART_OF: t`: the holder is part of its value. A part-of field's
  inverse name defaults to "Parts" when `:INVERSE:` is unset.

Emacs reads both as plain properties of the definition's heading. Nothing
changes on the holders' or the values' headings: the relation is the value
already in the file.

## In the index

`property_definitions` gains `inverse_name TEXT` and `part_of INTEGER NOT
NULL DEFAULT 0`, a forward migration; the load reads the keys, the writer
writes them (the definition's row is already a writer table), and
`org-writer.test.ts` and `kept-index.test.ts` hold both.

## On the definition

*2026-11-24:* the two rows show on every Free field, whatever its Values choice, and on fixed options; a holder counts when its value names the node itself, a value with words beside a mention staying under Appears as ([one-field-type-for-writing.md](./one-field-type-for-writing.md)).

Two settings rows on a node-valued field (type `search-result`, fixed
options included), after Multiple, in the definition's rows
(`PropertySettingsRows`, D13):

- **Listed on the value as** · a name, or None: a text value edited in
  place, as a field's name is.
- **Holder is part of this** · On or Off, its line built from the field and
  its tag as a sentence reads ("A #city is part of its Country"), which
  speaks from the holder's side, where Tana's naming confused (your
  Inbox, 2026-10-16).

## On the pointed-at node

Under its Properties, a section per named relation that points at it:
"People" with the holders' rows, through `OutlineItem` as References'
entries are (rule §10; the compact path above each, D93), folding as a
References group folds. The holders of a field with a name move out of
References' "Appears as company" into the section, so no holder is listed
twice; a field with no name stays in References as today.

A part-of field's section lists the direct parts; each part's row opens
to its own parts, so the chain reads as an outline (question 1).

## In search

A clause **Part of** · a node · within N levels (3 by default, a number in
the clause, as the time clause's "within N days" has one), a relation
clause beside `descendant-of`: `{ kind: 'relation', relation: 'part-of',
target, depth? }`, so `:QUERY:` holds it as it holds the others. It matches
the blocks whose part-of values reach the node through at most N links,
read with a recursive query over `block_property_values` on the part-of
fields. A clause with no depth set goes through the whole chain, cycles
cut by a visited set. It sits with the relation clauses in
`SearchClauseRow`.

## In the graph

As any field value's edge, already drawn (spec §12.3). Named edges wait
with the parked "Edges named by their field".

## Motion

The section folds on the disclosure's tween, as a References group does
(motion rule 2); nothing else moves.

## Questions before code

1. **The whole's list of parts**: direct parts, each opening to its own
   (recommended: the outline is the chain), or every part down the chain
   in one flat list.
2. **A named field's holders in References**: moved into the section
   (recommended), or listed in both places.
3. **A part-of field's default name**: "Parts" (recommended), or none
   until you name it, its holders staying in References meanwhile.
4. **The search clause's depth control**: a number field in the clause
   (recommended), or a few fixed choices (1, 3, all).

**Your answers, 2026-10-18**: (1) the direct parts, each opening to its
own; (2) a named field's holders move out of References into the
section; (3) a part-of field's section is "Parts" until you name it;
(4) the depth is a number typed in the clause, empty for the whole chain.

**Your answers, 2026-10-18, second round**: two fields with one name make
one section, their holders together (`#pessoa`'s and `#contractor`'s
`company`, both "People", one People on Lardo); a part opened from a
whole's Parts shows what any row opened shows, its fields with its own
Parts among them, then its rows; the switch's line names every tag the
field is on, "A #city or #region is part of its Country", and "A block"
when it is on none.

## Tests

- Org: `:INVERSE:` and `:PART_OF:` read and written, only when set.
- `property-definitions` service: the settings set and cleared; the
  section's query (holders by named field, unfiltered); the chain query
  with a depth, a cycle and a clone.
- `e2e/inverse-relations.spec.ts`: Lardo's "People" from `#pessoa`'s
  `company`; a #city's Country part-of, Portugal listing Lisbon and,
  opened, its district; the Part of clause at depth 1 and 3; the file
  after each.

## Inverse relations, as built (2026-10-19, autopilot)

The first half, its own item in `TASKS.md`.

- **In the file**: `:INVERSE: People` last in a definition's drawer,
  written only when set (`packages/org`, parse, serialize, reserved keys).
- **In the index**: `property_definitions.inverse_name`, migration v7; the
  load reads it, the writer's data carries it.
- **The read**: `getInverseRelations(blockId)` (`placements.ts`), the
  holders of each named field, grouped by name, one row per holder, from
  the query References' "Appears as" reads (`fieldHolders`, shared);
  `getBlockReferences` leaves those fields out.
- **On the node**: `InverseRelationsSection`, under the Properties on the
  node's page and in an open row, each name a References group
  (`ReferenceSubsection`, exported for it), the holders `OutlineItem` rows
  through `ListedBlockEntry` (rule §10), at `RANK.inverse` for the
  visible-rows model. No row asks for its sections while no field has a
  name (`useInverseRelations`, one check per pause in the writes). A row
  with no children and no properties shows no section, since it doesn't
  open: its page does.
- **On the definition**: "Listed on the value as · None", typed in place,
  on search-result fields and fixed options; one undo step, as every
  definition setting.
- **Motion**: the groups fold as a References group folds; nothing else
  moves.
- **Tests**: `inverse-relations.test.ts` (the section, two fields of one
  name, References without them, the file); `e2e/inverse-relations.spec.ts`.

## The part-of field, as built (2026-10-19, autopilot)

- **In the file**: `:PART_OF: t` after `:INVERSE:`, written only when on
  (`packages/org`, parse, serialize, reserved keys).
- **In the index**: `property_definitions.part_of`, migration v8; the load
  reads it, the writer's data carries it. A definition also carries its
  `onTags`, the tags whose `Fields` hold it, read with it, for the switch's
  line.
- **On the definition**: after "Listed on the value as", the switch's line,
  "A #city is part of its country · Off", every tag named ("A #city or
  #region", "A block" with none), On and Off picked as Suggest saved's are.
  With it on, the name's field shows "Parts" where it showed "None". One
  undo step.
- **On the whole**: `inverseSectionName` (`@aleph/shared`) names a
  definition's section, its own name or "Parts", for the read
  (`getInverseRelations`, References) and for the rows' check alike. The
  parts are the section's rows, and a part opened shows its own Parts: the
  sections already show in an open row.
- **In search**: `{ kind: 'relation', relation: 'part-of', target, depth? }`,
  the select's "part of", then "within [N] levels" beside the node, on one
  line, the node at its own width (`.search-clause-depth`). A new clause
  holds 3; an empty field saves no depth, the whole chain. The query is a
  recursive CTE over the part-of fields' values (`partOfSql`), ids alone
  without a depth so a loop ends, with a level column under one; a holder
  in the Trash ends its branch.
- **In the graph**: unchanged, as planned.
- **Motion**: none new; the sections fold as a References group folds.
- **Tests**: `part-of.test.ts` (the key both ways, Parts and a named
  field's own name, the clause at 1, 2, 3 and the whole chain, a loop, a
  part with two places, the Trash); `search-query-roundtrip.test.ts` (the
  clause with and without a depth); `e2e/inverse-relations.spec.ts` (the
  switch, Portugal's Parts with Lisbon opening to Alfama, the clause at 1,
  3, 2 and empty, the file after each); screenshots of the row and the
  clause in both themes.
