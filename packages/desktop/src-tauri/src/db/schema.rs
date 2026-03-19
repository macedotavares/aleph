pub const SCHEMA_VERSION: i32 = 6;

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
    source      TEXT NOT NULL CHECK(source IN ('tag', 'adhoc')),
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
