pub const SCHEMA_VERSION: i32 = 16;

pub const CREATE_SCHEMA_VERSION: &str = "
CREATE TABLE IF NOT EXISTS schema_version (
    version INTEGER NOT NULL
);
";

pub const V1_MIGRATION: &str = "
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
";

/// Convert placements.position from REAL to TEXT for fractional-indexing keys.
/// All existing placement rows are dropped (early dev — no real user data).
pub const V3_MIGRATION: &str = "
CREATE TABLE IF NOT EXISTS tag_schemas (
    tag         TEXT NOT NULL,
    key         TEXT NOT NULL,
    created_at  INTEGER NOT NULL,
    PRIMARY KEY (tag, key)
);

CREATE INDEX IF NOT EXISTS idx_tag_schemas_tag ON tag_schemas(tag);
";

pub const V4_MIGRATION: &str = "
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
";

pub const V5_MIGRATION: &str = "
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
";

pub const V2_MIGRATION: &str = "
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
";

pub const V7_MIGRATION: &str = "
CREATE INDEX IF NOT EXISTS idx_block_tags_tag ON block_tags(tag);
CREATE INDEX IF NOT EXISTS idx_blocks_updated_at ON blocks(updated_at);
CREATE INDEX IF NOT EXISTS idx_block_properties_property_id ON block_properties(property_id);
";

pub const V8_MIGRATION: &str = "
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
";

/// Add UNIQUE indexes that prevent the round-trip duplication classes:
///   - placements(block_id, parent_id) — a block can only be a child of the same parent once
///   - block_properties(block_id, key) — one property row per (block, key)
///   - block_property_values(property_id, position) — one value per slot per property
///
/// Pre-existing duplicates are deduped in db::mod.rs's V9 migration body
/// before these indexes are created (otherwise CREATE UNIQUE INDEX would fail).
pub const V9_MIGRATION_INDEXES: &str = "
CREATE UNIQUE INDEX IF NOT EXISTS uq_placements_block_parent
  ON placements(block_id, parent_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_block_properties_block_key
  ON block_properties(block_id, key);
CREATE UNIQUE INDEX IF NOT EXISTS uq_block_property_values_property_position
  ON block_property_values(property_id, position);
";

/// V12: per-node positions for the Visual Graph view. node_id holds either a
/// block UUID or the literal string `tag:<tagname>` for tag pseudo-nodes; no
/// FK so a tag rename or block delete leaves orphans, which are trimmed lazily
/// when the graph is loaded (we ignore positions for unknown nodes).
pub const V12_MIGRATION: &str = "
CREATE TABLE IF NOT EXISTS graph_node_positions (
    node_id    TEXT PRIMARY KEY,
    x          REAL NOT NULL,
    y          REAL NOT NULL,
    updated_at INTEGER NOT NULL
);
";

/// V13: introduce the per-block `kind` column (first value: 'search') and a
/// table holding the JSON query AST for search-kind blocks. The `kind` column
/// on `blocks` is the system-level discriminator; `block_search_queries`
/// holds the structured filter so we don't bloat the hot blocks table.
pub const V13_MIGRATION: &str = "
CREATE TABLE IF NOT EXISTS block_search_queries (
    block_id    TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE,
    query_json  TEXT NOT NULL,
    updated_at  INTEGER NOT NULL
);
";

// V14: per-placement `is_reference` flag. Distinguishes tag/categorization
// clones (is_reference = 0, default — children propagate) from reference
// clones produced by @mention auto-promote or drag-clone (is_reference = 1
// — adding children at this placement reifies it into a local wrapper).
// Implemented entirely via the PRAGMA table_info probe in db::init_db
// because SQLite has no IF NOT EXISTS for ALTER TABLE; no SQL constant here.

// V15: blocks.template_tag column. Marks blocks created via tag-template
// seeding (deep-copied from a tag block's children when the tag is first
// applied). Drives the colored-bullet UI affordance and the always-on-top
// ordering. Implemented via the PRAGMA table_info probe in db::init_db.

// V16: blocks.template_source_id column. Points back to the tag-block
// child this block was deep-copied from. Drives the cascade-on-template-
// delete rule: when the source is trashed, copies that haven't been
// "evolved" by the user (no extra children, no inbound references) are
// cascade-trashed too. Implemented via PRAGMA table_info probe.
