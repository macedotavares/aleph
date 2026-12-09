// A node holds one field row per definition (backlog #1374,
// docs/plans/trashed-field-names.md, decision 6). The index made a row's name
// unique on its node, `UNIQUE(block_id, key)`, and a field in the Trash keeps
// its name on its rows: a new field of that name was refused on them, and a
// rename onto it failed with SQLite's own error. Uniqueness is now by
// identity: a row bound to a definition is one per node and definition, and a
// loose row (no definition) one per node and name. That a node holds one
// live field of a name is kept in code (`ensureFieldRow`, the two renames,
// `fieldsOfGoneDefinitions`).
//
// The old index already held a node's rows of one definition to one, since
// they share its name; a row whose name drifted from its definition's could
// still make two, and the new index would refuse to build on them. Such a
// row's values join the first row, after its own, and the row goes. The new
// indexes were measured at 194 ms for 300,000 field rows and 2.3 s for
// 3,000,000, once (the plan); the search for such rows adds about 85 ms at
// 300,000 (2026-12-09, in memory).

import type { Database } from 'better-sqlite3'

export function v51(db: Database): void {
  const twins = db
    .prepare(
      'SELECT bp.id, (SELECT MIN(o.id) FROM block_properties o WHERE o.block_id = bp.block_id AND o.property_id = bp.property_id) AS keep ' +
        'FROM block_properties bp WHERE (bp.block_id, bp.property_id) IN ' +
        '(SELECT block_id, property_id FROM block_properties WHERE property_id IS NOT NULL GROUP BY block_id, property_id HAVING COUNT(*) > 1)',
    )
    .all() as Array<{ id: string; keep: string }>
  const last = db.prepare('SELECT COALESCE(MAX(position), -1) FROM block_property_values WHERE property_id = ?').pluck()
  const join = db.prepare('UPDATE block_property_values SET property_id = ?, position = position + ? WHERE property_id = ?')
  const drop = db.prepare('DELETE FROM block_properties WHERE id = ?')
  for (const { id, keep } of twins) {
    if (id === keep) continue
    join.run(keep, (last.get(keep) as number) + 1, id)
    drop.run(id)
  }
  db.exec(`
    DROP INDEX IF EXISTS uq_block_properties_block_key;
    CREATE UNIQUE INDEX IF NOT EXISTS uq_block_properties_block_field ON block_properties(block_id, property_id) WHERE property_id IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS uq_block_properties_block_adhoc_key ON block_properties(block_id, key) WHERE property_id IS NULL;
  `)
}
