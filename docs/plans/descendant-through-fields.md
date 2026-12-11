# Search's Descendant of passes through a field (backlog #97)

Filed 2026-11-26 from the index stage (`docs/plans/values-as-places.md`, For the
backlog 1). Planned and built in a cloud session, 2026-12-11.

## The gap

A node with no row of its own lives in its field: its holders are its parents,
and a walk up or down passes through that field (values-as-places, decision 4;
`docs/engine.md`, Where a node stands). Paths, crumbs, the Trash, Delete for good,
History's count and Related all walk so. Search's relations don't: `BELOW_SQL`,
`ABOVE_SQL` and `ABOVE_ROW_SQL` in `services/search.ts` follow `placements` alone.
So a film's typed summary, and the row under it, are no descendants of the film,
while the twin row under a row of the film is one.

## The call (the plan's call, yours to overturn)

**Descendant of and Ancestor of pass through a field to a node with no row of
its own, and only to one.** The walks take the arms `node-places.ts` already
writes for every other walk: `ownFieldsBelowArm` down, `fieldAboveArm` up. A node
with a row of its own is, in a field, one more place: no walk passes through the
field to it, as no other walk does. Its rows are reached through its rows.

- **Both directions.** Descendant of a film finds the row under its summary;
  Ancestor of that row finds the film. A search that agreed one way and not the
  other would contradict itself.
- **The value itself is no result.** A search lists rows, each at a place
  (`searchRows`), and a node with no row of its own has none: no clause lists
  it today. The rows under it are rows, and they are listed.
- **Child of and Parent of stay with rows.** They name the outline's direct
  rows, and a holder's value is no row of it: the item, and decision 4, are about
  reach.
- **Cycles.** The recursive walks use `UNION`, which drops repeats, so a value
  whose row leads back to its holder ends as a row cycle ends. No depth limit is
  added; none of the walks had one.
- **The kept searches.** A write to a value names the value's node among the
  change set's `places` (`change-sets.ts`: a field that holds a node is one of
  its places), so a kept Descendant of already re-tests the moved node and the
  rows under it (`rowsBelow`), climbing from each with `ABOVE_ROW_SQL`. The
  climb gains the field arm up; `rowsBelow` gains the field arm down, so a row
  moved under X brings the values that live in its fields, and their rows, into
  the re-test. `aboveMoved`, Ancestor of's check past its blocks, climbs
  `ABOVE_SQL`, which gains the arm with the rest. One builder, `walkSql` in
  `search.ts`, writes every one of these walks, so they cannot drift apart.

What it costs: the walk down probes `block_properties` by holder for each node
it passes, one index probe more a node, most nodes having no fields. The walk up
tests the climbed node for a row before the join, 0.3 ms from a node 106,470
holders name (values-as-places, section 0). `statement-scans.test.ts` holds the
plans to their indexes. Its re-test check counted a walk up from one block as
its rows' parents alone; the field arm's lookups (a value by the node it names,
its field by key) are the same walk, a field being a place, and the check now
counts them so, and reads every table a recursive `WITH` names. A table scan
planted in the walk still fails it. `pnpm efficiency` on the Mac measures
Descendant of X, which the ledger records at about 2.5 ms a thousand rows
under X.

## States and motion

No UI changes. A search node's results gain the rows under the values that
live in its target's fields, in its usual list. Motion: none new.

## Tests

- `value-parity.test.ts`: Descendant of the film lists the row under its value
  as it lists the row under its row, and not the row under a picked node, which
  has a row of its own; Ancestor of the row under the value lists what Ancestor
  of its twin lists, the row aside.
- `statement-scans.test.ts`: a re-test of Ancestor of still builds no list from
  the tables.
- `search-kept.test.ts`: a kept Descendant of gains the row under a value made
  in a field under its target, and loses it when the value is taken away, each
  time equal to a fresh run.

## Left for the Mac

`pnpm efficiency`, Descendant of X at the four sizes, after the merge.
