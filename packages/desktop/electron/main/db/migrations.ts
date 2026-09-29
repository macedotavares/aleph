// Migration runner — a faithful port of src-tauri/src/db/mod.rs `init_db`.
//
// Structure mirrors the Rust exactly: V1-V13 are gated on the stored schema
// version, V14-V18 are unconditional column probes (SQLite has no
// IF NOT EXISTS for ALTER TABLE), and several unconditional repair passes run
// every startup because some development databases had their version bumped
// past a gate before that migration's body existed.
//
// Most of the data-migration bodies are dead code against a fresh database,
// which is what Electron always starts with — the SQLite index is derived and
// rebuilt from the org file. They are ported anyway: rule §6 says migrations
// are forward-only and never edited, and keeping them means an old database
// still upgrades correctly if one is ever pointed at.

import type { Database } from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import * as schema from './schema.js'

const PROPERTIES_BLOCK_ID = '00000000-0000-0000-0000-000000000005'
const LIBRARY_BLOCK_ID = '00000000-0000-0000-0000-000000000002'

function nowMs(): number {
  return Date.now()
}

/** Does `table` have a column called `column`? */
function hasColumn(db: Database, table: string, column: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>
  return rows.some(r => r.name === column)
}

/** Add a column only when it is missing. SQLite has no ALTER … IF NOT EXISTS. */
function addColumnIfMissing(db: Database, table: string, column: string, ddl: string): void {
  if (!hasColumn(db, table, column)) db.exec(ddl)
}

function blockPropertiesSql(db: Database): string {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='block_properties'")
    .get() as { sql?: string } | undefined
  return row?.sql ?? ''
}

/** Rebuild block_properties so its CHECK constraint admits 'trashed'. */
function rebuildBlockProperties(db: Database): void {
  db.exec('PRAGMA foreign_keys=OFF;')
  db.exec(schema.REBUILD_BLOCK_PROPERTIES)
  db.exec('PRAGMA foreign_keys=ON;')
}

export function runMigrations(db: Database): void {
  db.exec(schema.CREATE_SCHEMA_VERSION)

  const versionRow = db.prepare('SELECT version FROM schema_version LIMIT 1').get() as
    | { version: number }
    | undefined
  const version = versionRow?.version ?? 0

  if (version < 1) db.exec(schema.V1_MIGRATION)
  if (version < 2) db.exec(schema.V2_MIGRATION)
  if (version < 3) db.exec(schema.V3_MIGRATION)

  if (version < 4) {
    db.exec(schema.V4_MIGRATION)
    // Legacy plain-text values lived on block_properties.value; move them into
    // the new per-value table so existing data survives the upgrade.
    const legacy = db
      .prepare("SELECT id, value, created_at FROM block_properties WHERE value != ''")
      .all() as Array<{ id: string; value: string; created_at: number }>
    const now = nowMs()
    const insert = db.prepare(
      'INSERT OR IGNORE INTO block_property_values ' +
        '(id, property_id, value, ref_block_id, position, created_at, updated_at) ' +
        'VALUES (?, ?, ?, NULL, 0, ?, ?)',
    )
    for (const row of legacy) {
      insert.run(randomUUID(), row.id, row.value, row.created_at, now)
    }
  }

  if (version < 5) {
    db.exec(schema.V5_MIGRATION)
    addColumnIfMissing(
      db,
      'block_properties',
      'property_id',
      'ALTER TABLE block_properties ADD COLUMN property_id TEXT REFERENCES property_definitions(id);',
    )

    // tag_schemas -> property_definitions + tag_properties.
    const uniqueKeys = (
      db.prepare('SELECT DISTINCT key FROM tag_schemas').all() as Array<{ key: string }>
    ).map(r => r.key)
    const now = nowMs()
    const keyToDefId = new Map<string, string>()

    const insertBlock = db.prepare(
      'INSERT OR IGNORE INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
    )
    const insertPlacement = db.prepare(
      'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    const insertDef = db.prepare(
      "INSERT INTO property_definitions (id, type, multi, created_at, updated_at) VALUES (?, 'text', 1, ?, ?)",
    )
    uniqueKeys.forEach((key, i) => {
      const defId = randomUUID()
      insertBlock.run(defId, key, now, now)
      // NOTE: `a${i}` is not a valid fractional-index key for i >= 10 — a10
      // sorts before a2. Ported as-is because rule §6 forbids editing a
      // migration; it only affects databases upgrading through V5.
      insertPlacement.run(randomUUID(), defId, PROPERTIES_BLOCK_ID, `a${i}`, now)
      insertDef.run(defId, now, now)
      keyToDefId.set(key, defId)
    })

    const schemaRows = db
      .prepare('SELECT tag, key, created_at FROM tag_schemas ORDER BY created_at ASC')
      .all() as Array<{ tag: string; key: string; created_at: number }>
    const tagPosition = new Map<string, number>()
    const insertTagProp = db.prepare(
      'INSERT OR IGNORE INTO tag_properties (tag, property_id, position, created_at) VALUES (?, ?, ?, ?)',
    )
    for (const row of schemaRows) {
      const defId = keyToDefId.get(row.key)
      if (defId === undefined) continue
      const pos = tagPosition.get(row.tag) ?? 0
      insertTagProp.run(row.tag, defId, pos, row.created_at)
      tagPosition.set(row.tag, pos + 1)
    }

    const setPropId = db.prepare('UPDATE block_properties SET property_id = ? WHERE key = ?')
    for (const [key, defId] of keyToDefId) setPropId.run(defId, key)
  }

  if (version < 6) {
    // Give every value without a ref_block_id a backing Library block, so the
    // UI always renders outline items rather than bare pills.
    const orphans = db
      .prepare('SELECT id, value FROM block_property_values WHERE ref_block_id IS NULL')
      .all() as Array<{ id: string; value: string }>
    const now = nowMs()
    const insertBlock = db.prepare(
      'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
    )
    const insertPlacement = db.prepare(
      'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    const setRef = db.prepare(
      'UPDATE block_property_values SET ref_block_id = ?, updated_at = ? WHERE id = ?',
    )
    for (const row of orphans) {
      const blockId = randomUUID()
      insertBlock.run(blockId, row.value, now, now)
      // Same note as V5: `z<4 hex>` is not a valid fractional-index key.
      insertPlacement.run(randomUUID(), blockId, LIBRARY_BLOCK_ID, `z${blockId.slice(0, 4)}`, now)
      setRef.run(blockId, now, row.id)
    }
  }

  if (version < 7) db.exec(schema.V7_MIGRATION)

  if (version < 8) {
    db.exec(schema.V8_MIGRATION)
    db.exec("INSERT INTO blocks_fts(blocks_fts) VALUES('rebuild');")
  }

  if (version < 9) {
    // Remove duplicates older builds could insert, then add the UNIQUE indexes
    // that stop them coming back. Order matters: dependent rows are re-pointed
    // BEFORE their parents are deleted, so ON DELETE CASCADE cannot drop
    // legitimate data.
    db.exec(
      'DELETE FROM placements WHERE rowid NOT IN (' +
        ' SELECT MIN(rowid) FROM placements GROUP BY block_id, parent_id' +
        ');',
    )
    db.exec(
      'DELETE FROM block_properties WHERE id IN (' +
        ' SELECT bp1.id FROM block_properties bp1' +
        ' WHERE bp1.property_id IS NULL' +
        ' AND EXISTS (' +
        '   SELECT 1 FROM block_properties bp2' +
        '   WHERE bp2.block_id = bp1.block_id' +
        '   AND bp2.key = bp1.key' +
        '   AND bp2.property_id IS NOT NULL' +
        ' ));',
    )
    const survivors = db
      .prepare(
        'SELECT block_id, key, id FROM block_properties WHERE rowid IN (' +
          ' SELECT MIN(rowid) FROM block_properties GROUP BY block_id, key)',
      )
      .all() as Array<{ block_id: string; key: string; id: string }>
    const repoint = db.prepare(
      'UPDATE block_property_values SET property_id = ?' +
        ' WHERE property_id IN (' +
        '   SELECT id FROM block_properties' +
        '   WHERE block_id = ? AND key = ? AND id != ?)',
    )
    for (const s of survivors) repoint.run(s.id, s.block_id, s.key, s.id)

    db.exec(
      'DELETE FROM block_properties WHERE rowid NOT IN (' +
        ' SELECT MIN(rowid) FROM block_properties GROUP BY block_id, key);',
    )
    db.exec(
      'DELETE FROM block_property_values WHERE rowid NOT IN (' +
        ' SELECT MIN(rowid) FROM block_property_values GROUP BY property_id, position);',
    )
    db.exec(schema.V9_MIGRATION_INDEXES)
  }

  if (version < 10) rebuildBlockProperties(db)

  if (version < 11) {
    // Same intent as V10. V10's body did not run on some databases whose
    // version was bumped before it landed, so this repeats it idempotently.
    if (!blockPropertiesSql(db).includes("'trashed'")) rebuildBlockProperties(db)
  }

  if (version < 12) db.exec(schema.V12_MIGRATION)
  // Unconditional repair: some databases reached version 12 without the table.
  db.exec(schema.V12_MIGRATION)

  if (version < 13) {
    db.exec(schema.V13_MIGRATION)
    addColumnIfMissing(db, 'blocks', 'kind', 'ALTER TABLE blocks ADD COLUMN kind TEXT;')
  }
  // Unconditional repair for the same reason.
  db.exec(schema.V13_MIGRATION)
  addColumnIfMissing(db, 'blocks', 'kind', 'ALTER TABLE blocks ADD COLUMN kind TEXT;')

  // V14-V18: column probes, safe to run on every startup.
  addColumnIfMissing(
    db,
    'placements',
    'is_reference',
    'ALTER TABLE placements ADD COLUMN is_reference INTEGER NOT NULL DEFAULT 0;',
  )
  addColumnIfMissing(db, 'blocks', 'template_tag', 'ALTER TABLE blocks ADD COLUMN template_tag TEXT;')
  addColumnIfMissing(
    db,
    'blocks',
    'template_source_id',
    'ALTER TABLE blocks ADD COLUMN template_source_id TEXT;',
  )
  // V17 is unused — the Stage 3 redesign made options the property def's child
  // placements — but the column is kept to avoid re-migration churn.
  addColumnIfMissing(
    db,
    'property_definitions',
    'options',
    'ALTER TABLE property_definitions ADD COLUMN options TEXT DEFAULT NULL;',
  )
  // V18: required is per-TAG, not per-definition: due-date can be required for
  // #task and optional for #project.
  addColumnIfMissing(
    db,
    'tag_properties',
    'required',
    'ALTER TABLE tag_properties ADD COLUMN required INTEGER NOT NULL DEFAULT 0;',
  )
  // V19/V20: what a property will accept as a value. The declaration
  // replaces an inference — whether the definition happens to have children.
  //
  // Probes rather than a body in V5's CREATE TABLE: rule §6 forbids editing
  // an existing migration, and a fresh database reaches this line too, so
  // the probe is what gives new and upgraded workspaces the same shape.
  //
  // The defaults ARE the migration. Every existing definition becomes
  // freeform + suggest, which is exactly what every property did before the
  // flags existed, so nothing changes behaviour on upgrade. A definition that
  // had acquired stray children stops being a constrained picker, which is
  // the correct outcome — nobody declared it constrained.
  addColumnIfMissing(
    db,
    'property_definitions',
    'values_mode',
    "ALTER TABLE property_definitions ADD COLUMN values_mode TEXT NOT NULL DEFAULT 'freeform';",
  )
  addColumnIfMissing(
    db,
    'property_definitions',
    'suggest_saved',
    'ALTER TABLE property_definitions ADD COLUMN suggest_saved INTEGER NOT NULL DEFAULT 1;',
  )
  // V21: a block's note (O6), the body text under its heading. Empty is "no
  // note", so every existing block starts without one.
  addColumnIfMissing(db, 'blocks', 'note', "ALTER TABLE blocks ADD COLUMN note TEXT NOT NULL DEFAULT '';")
  // V22: a block's task state (O8): NULL on a plain block, 'todo' or 'done'
  // on a task. Every existing block starts plain.
  addColumnIfMissing(db, 'blocks', 'task_state', 'ALTER TABLE blocks ADD COLUMN task_state TEXT;')
  // V23: when a task was ticked (O8b), epoch ms, kept as Org's `CLOSED:`
  // line. NULL on anything that isn't a done task, and on a task ticked
  // before this existed.
  addColumnIfMissing(db, 'blocks', 'closed_at', 'ALTER TABLE blocks ADD COLUMN closed_at INTEGER;')
  // V24: the rest of Org's planning line, `SCHEDULED:` and `DEADLINE:` as
  // Emacs wrote them, so the next save keeps them where Emacs reads them
  // (docs/plans/emacs-org-file.md, change 2). NULL on nearly every block.
  addColumnIfMissing(db, 'blocks', 'planning', 'ALTER TABLE blocks ADD COLUMN planning TEXT;')
  // V25: the lines before the file's first heading (`#+title:`), which
  // belong to no block. One row at most (change 1).
  db.exec('CREATE TABLE IF NOT EXISTS org_preamble (id INTEGER PRIMARY KEY CHECK (id = 1), text TEXT NOT NULL);')
  // V26: a tag's colour (docs/plans/tag-colours.md), keyed by the tag block's
  // id so a rename moves nothing. A trashed tag keeps its row, which is what
  // lets undo bring the colour back; the cascade is a safety net for a hard
  // delete. Rebuilt from the file at every load, like the other org-derived
  // tables.
  db.exec(
    'CREATE TABLE IF NOT EXISTS tag_colors (tag_id TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE, color TEXT NOT NULL);',
  )

  if (version < schema.SCHEMA_VERSION) {
    db.prepare('DELETE FROM schema_version').run()
    db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(schema.SCHEMA_VERSION)
  }

  // Final unconditional repair: V10/V11's ordering problems left some
  // databases unreachable by version-gated migrations. No-op once correct.
  const bpSql = blockPropertiesSql(db)
  if (bpSql !== '' && !bpSql.includes("'trashed'")) rebuildBlockProperties(db)
}
