// Schema constants — a verbatim port of src-tauri/src/db/schema.rs.
//
// Rule §6: migrations are forward-only. Never edit one of these; add a new
// one. The SQL is reproduced character for character so a database built by
// this code is indistinguishable from one built by the Rust.

// The last version-gated migration is V13. From V14 on, each is an
// unconditional, idempotent statement in `runMigrations` (a column probe or a
// `CREATE TABLE IF NOT EXISTS`) that every index runs at every open, so this
// number stopped here while the migrations went on (V26 at 2026-09-30). A new
// migration follows that convention and leaves it alone.
export const SCHEMA_VERSION = 16

export const CREATE_SCHEMA_VERSION = `
CREATE TABLE IF NOT EXISTS schema_version (
    version INTEGER NOT NULL
);
`

export const V1_MIGRATION = `
CREATE TABLE IF NOT EXISTS blocks (
    id          TEXT PRIMARY KEY,
    content     TEXT NOT NULL DEFAULT '',
    type        TEXT,
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS placements (
    id          TEXT PRIMARY KEY,
    block_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
    parent_id   TEXT REFERENCES blocks(id) ON DELETE CASCADE,
    position    REAL NOT NULL,
    created_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS block_tags (
    block_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
    tag         TEXT NOT NULL,
    created_at  INTEGER NOT NULL,
    PRIMARY KEY (block_id, tag)
);

CREATE TABLE IF NOT EXISTS block_properties (
    id          TEXT PRIMARY KEY,
    block_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
    key         TEXT NOT NULL,
    value       TEXT NOT NULL DEFAULT '',
    source      TEXT NOT NULL CHECK(source IN ('tag', 'adhoc', 'trashed')),
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS trash (
    block_id    TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE,
    trashed_at  INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_placements_block_id ON placements(block_id);
CREATE INDEX IF NOT EXISTS idx_placements_parent_id ON placements(parent_id);
CREATE INDEX IF NOT EXISTS idx_block_tags_block_id ON block_tags(block_id);
CREATE INDEX IF NOT EXISTS idx_block_properties_block_id ON block_properties(block_id);
CREATE INDEX IF NOT EXISTS idx_trash_trashed_at ON trash(trashed_at);
`

/**
 * V3: tag schemas, the property names a tag declared (later folded into
 * `property_definitions` and `tag_properties`). The REAL-to-TEXT change of
 * `placements.position` that this comment used to describe is V2's.
 */
export const V3_MIGRATION = `
CREATE TABLE IF NOT EXISTS tag_schemas (
    tag         TEXT NOT NULL,
    key         TEXT NOT NULL,
    created_at  INTEGER NOT NULL,
    PRIMARY KEY (tag, key)
);

CREATE INDEX IF NOT EXISTS idx_tag_schemas_tag ON tag_schemas(tag);
`

export const V4_MIGRATION = `
CREATE TABLE IF NOT EXISTS block_property_values (
  id           TEXT PRIMARY KEY,
  property_id  TEXT NOT NULL REFERENCES block_properties(id) ON DELETE CASCADE,
  value        TEXT NOT NULL DEFAULT '',
  ref_block_id TEXT REFERENCES blocks(id) ON DELETE SET NULL,
  position     INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_block_property_values_property_id ON block_property_values(property_id);
CREATE INDEX IF NOT EXISTS idx_block_property_values_ref_block_id ON block_property_values(ref_block_id);
`

export const V5_MIGRATION = `
CREATE TABLE IF NOT EXISTS property_definitions (
  id         TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE,
  type       TEXT NOT NULL DEFAULT 'text',
  multi      INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tag_properties (
  tag         TEXT NOT NULL,
  property_id TEXT NOT NULL REFERENCES property_definitions(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (tag, property_id)
);
CREATE INDEX IF NOT EXISTS idx_tag_properties_tag ON tag_properties(tag);
`

/**
 * V2: convert placements.position from REAL to TEXT for fractional-indexing
 * keys. All existing placement rows are dropped (early dev — no real user
 * data).
 */
export const V2_MIGRATION = `
ALTER TABLE placements RENAME TO _placements_old;

CREATE TABLE placements (
    id          TEXT PRIMARY KEY,
    block_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
    parent_id   TEXT REFERENCES blocks(id) ON DELETE CASCADE,
    position    TEXT NOT NULL,
    created_at  INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_placements_block_id ON placements(block_id);
CREATE INDEX IF NOT EXISTS idx_placements_parent_id ON placements(parent_id);

DROP TABLE _placements_old;
`

export const V7_MIGRATION = `
CREATE INDEX IF NOT EXISTS idx_block_tags_tag ON block_tags(tag);
CREATE INDEX IF NOT EXISTS idx_blocks_updated_at ON blocks(updated_at);
CREATE INDEX IF NOT EXISTS idx_block_properties_property_id ON block_properties(property_id);
`

export const V8_MIGRATION = `
CREATE VIRTUAL TABLE IF NOT EXISTS blocks_fts USING fts5(
    content,
    content='blocks',
    content_rowid='rowid'
);

CREATE TRIGGER IF NOT EXISTS blocks_fts_insert AFTER INSERT ON blocks BEGIN
    INSERT INTO blocks_fts(rowid, content) VALUES (new.rowid, new.content);
END;

CREATE TRIGGER IF NOT EXISTS blocks_fts_delete AFTER DELETE ON blocks BEGIN
    INSERT INTO blocks_fts(blocks_fts, rowid, content) VALUES('delete', old.rowid, old.content);
END;

CREATE TRIGGER IF NOT EXISTS blocks_fts_update AFTER UPDATE ON blocks BEGIN
    INSERT INTO blocks_fts(blocks_fts, rowid, content) VALUES('delete', old.rowid, old.content);
    INSERT INTO blocks_fts(rowid, content) VALUES (new.rowid, new.content);
END;
`

/**
 * UNIQUE indexes that prevent the round-trip duplication classes. Pre-existing
 * duplicates are removed by the V9 body before these are created, or the
 * CREATE would fail.
 */
export const V9_MIGRATION_INDEXES = `
CREATE UNIQUE INDEX IF NOT EXISTS uq_placements_block_parent
  ON placements(block_id, parent_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_block_properties_block_key
  ON block_properties(block_id, key);
CREATE UNIQUE INDEX IF NOT EXISTS uq_block_property_values_property_position
  ON block_property_values(property_id, position);
`

/**
 * V12: per-node positions for the graph view. `node_id` holds either a block
 * UUID or the literal `tag:<tagname>`; no FK, so a rename or delete leaves
 * orphans, which are trimmed lazily when the graph loads.
 */
export const V12_MIGRATION = `
CREATE TABLE IF NOT EXISTS graph_node_positions (
    node_id    TEXT PRIMARY KEY,
    x          REAL NOT NULL,
    y          REAL NOT NULL,
    updated_at INTEGER NOT NULL
);
`

/**
 * V13: the per-block `kind` discriminator (first value: 'search') and the
 * table holding the JSON query AST, kept out of the hot blocks table.
 */
export const V13_MIGRATION = `
CREATE TABLE IF NOT EXISTS block_search_queries (
    block_id    TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE,
    query_json  TEXT NOT NULL,
    updated_at  INTEGER NOT NULL
);
`

/**
 * The `block_properties` table rebuilt with 'trashed' in its CHECK constraint.
 * SQLite cannot ALTER a CHECK, so the table is recreated. Used by V10, V11 and
 * the unconditional post-migration repair.
 */
export const REBUILD_BLOCK_PROPERTIES = `
BEGIN;
CREATE TABLE block_properties_new (
    id          TEXT PRIMARY KEY,
    block_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
    key         TEXT NOT NULL,
    value       TEXT NOT NULL DEFAULT '',
    source      TEXT NOT NULL CHECK(source IN ('tag', 'adhoc', 'trashed')),
    property_id TEXT REFERENCES property_definitions(id),
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL
);
INSERT INTO block_properties_new (id, block_id, key, value, source, property_id, created_at, updated_at)
    SELECT id, block_id, key, value, source, property_id, created_at, updated_at FROM block_properties;
DROP TABLE block_properties;
ALTER TABLE block_properties_new RENAME TO block_properties;
CREATE INDEX IF NOT EXISTS idx_block_properties_block_id ON block_properties(block_id);
CREATE INDEX IF NOT EXISTS idx_block_properties_property_id ON block_properties(property_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_block_properties_block_key ON block_properties(block_id, key);
COMMIT;
`

// V14 placements.is_reference, V15 blocks.template_tag,
// V16 blocks.template_source_id, V17 property_definitions.options (unused;
// kept as a no-op to avoid re-migration churn), V18 tag_properties.required,
// V19/V20 property_definitions.values_mode / suggest_saved and V21 blocks.note
// are applied by column probes rather than SQL constants, because SQLite has
// no IF NOT EXISTS for ALTER TABLE. See migrations.ts.
