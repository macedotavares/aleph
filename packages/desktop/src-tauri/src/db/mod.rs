use rusqlite::Connection;
use std::sync::{Arc, Mutex};

pub mod schema;
pub mod seed;

pub struct DbState(pub Arc<Mutex<Connection>>);

pub fn init_db(app_data_dir: &std::path::Path) -> Result<Connection, rusqlite::Error> {
    std::fs::create_dir_all(app_data_dir).ok();
    let db_path = app_data_dir.join("aleph.db");
    let conn = Connection::open(db_path)?;

    // Enable WAL mode for better concurrency
    conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")?;

    // Create schema_version table
    conn.execute_batch(schema::CREATE_SCHEMA_VERSION)?;

    // Check current version
    let version: i32 = conn
        .query_row(
            "SELECT version FROM schema_version LIMIT 1",
            [],
            |row| row.get(0),
        )
        .unwrap_or(0);

    // Run migrations incrementally — each migration only runs if the DB is
    // behind that version. Fresh installs (version=0) run all migrations in
    // sequence; existing installs run only the ones they're missing.
    if version < 1 {
        conn.execute_batch(schema::V1_MIGRATION)?;
    }
    if version < 2 {
        conn.execute_batch(schema::V2_MIGRATION)?;
    }
    if version < 3 {
        conn.execute_batch(schema::V3_MIGRATION)?;
    }
    if version < 4 {
        conn.execute_batch(schema::V4_MIGRATION)?;
        // Migrate legacy plain-text values from block_properties.value into
        // block_property_values, so existing data survives the upgrade.
        let legacy: Vec<(String, String, i64)> = {
            let mut stmt = conn.prepare(
                "SELECT id, value, created_at FROM block_properties WHERE value != ''"
            )?;
            let rows = stmt.query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
                .filter_map(|r| r.ok())
                .collect();
            rows
        };
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as i64;
        for (prop_id, value, created_at) in legacy {
            let val_id = uuid::Uuid::new_v4().to_string();
            conn.execute(
                "INSERT OR IGNORE INTO block_property_values \
                 (id, property_id, value, ref_block_id, position, created_at, updated_at) \
                 VALUES (?1, ?2, ?3, NULL, 0, ?4, ?5)",
                rusqlite::params![val_id, prop_id, value, created_at, now],
            )?;
        }
    }

    if version < 5 {
        conn.execute_batch(schema::V5_MIGRATION)?;

        // Add property_id column if it doesn't exist yet (ALTER TABLE has no IF NOT EXISTS).
        let has_property_id: bool = {
            let mut stmt = conn.prepare("PRAGMA table_info(block_properties)")?;
            let cols: Vec<String> = stmt
                .query_map([], |row| row.get::<_, String>(1))?
                .filter_map(|r| r.ok())
                .collect();
            cols.contains(&"property_id".to_string())
        };
        if !has_property_id {
            conn.execute_batch("ALTER TABLE block_properties ADD COLUMN property_id TEXT REFERENCES property_definitions(id);")?;
        }

        // Migrate existing tag_schemas → property_definitions + tag_properties.
        // 1. Collect all unique keys across tag_schemas.
        let unique_keys: Vec<String> = {
            let mut stmt = conn.prepare("SELECT DISTINCT key FROM tag_schemas")?;
            let keys: Vec<String> = stmt
                .query_map([], |row| row.get(0))?
                .filter_map(|r| r.ok())
                .collect();
            keys
        };

        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as i64;

        let properties_block_id = "00000000-0000-0000-0000-000000000005";

        // 2. For each unique key, create a property definition block.
        let mut key_to_def_id: std::collections::HashMap<String, String> =
            std::collections::HashMap::new();
        for (i, key) in unique_keys.iter().enumerate() {
            let def_id = uuid::Uuid::new_v4().to_string();
            // Create block under Properties
            conn.execute(
                "INSERT OR IGNORE INTO blocks (id, content, type, created_at, updated_at) \
                 VALUES (?1, ?2, NULL, ?3, ?3)",
                rusqlite::params![def_id, key, now],
            )?;
            // Create placement under PROPERTIES_BLOCK_ID
            let placement_id = uuid::Uuid::new_v4().to_string();
            let pos = format!("a{}", i);
            conn.execute(
                "INSERT INTO placements (id, block_id, parent_id, position, created_at) \
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                rusqlite::params![placement_id, def_id, properties_block_id, pos, now],
            )?;
            // Insert property_definitions row
            conn.execute(
                "INSERT INTO property_definitions (id, type, multi, created_at, updated_at) \
                 VALUES (?1, 'text', 1, ?2, ?2)",
                rusqlite::params![def_id, now],
            )?;
            key_to_def_id.insert(key.clone(), def_id);
        }

        // 3. Migrate tag_schemas → tag_properties
        {
            let mut stmt = conn.prepare("SELECT tag, key, created_at FROM tag_schemas ORDER BY created_at ASC")?;
            let rows: Vec<(String, String, i64)> = stmt
                .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
                .filter_map(|r| r.ok())
                .collect();
            let mut tag_position: std::collections::HashMap<String, i64> = std::collections::HashMap::new();
            for (tag, key, created_at) in rows {
                if let Some(def_id) = key_to_def_id.get(&key) {
                    let pos = tag_position.entry(tag.clone()).or_insert(0);
                    conn.execute(
                        "INSERT OR IGNORE INTO tag_properties (tag, property_id, position, created_at) \
                         VALUES (?1, ?2, ?3, ?4)",
                        rusqlite::params![tag, def_id, *pos, created_at],
                    )?;
                    *pos += 1;
                }
            }
        }

        // 4. Update block_properties: set property_id from key
        for (key, def_id) in &key_to_def_id {
            conn.execute(
                "UPDATE block_properties SET property_id = ?1 WHERE key = ?2",
                rusqlite::params![def_id, key],
            )?;
        }
    }

    if version < 6 {
        // Migrate property values without ref_block_id: create a Library block for each
        // and set ref_block_id so the UI always renders outline items, never pills.
        let library_block_id = "00000000-0000-0000-0000-000000000002";
        let orphan_values: Vec<(String, String)> = {
            let mut stmt = conn.prepare(
                "SELECT id, value FROM block_property_values WHERE ref_block_id IS NULL"
            )?;
            let rows = stmt
                .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
                .filter_map(|r| r.ok())
                .collect();
            rows
        };
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as i64;
        for (val_id, value) in orphan_values {
            let block_id = uuid::Uuid::new_v4().to_string();
            let placement_id = uuid::Uuid::new_v4().to_string();
            let pos = format!("z{}", &block_id[..4]);
            conn.execute(
                "INSERT INTO blocks (id, content, type, created_at, updated_at) \
                 VALUES (?1, ?2, NULL, ?3, ?3)",
                rusqlite::params![block_id, value, now],
            )?;
            conn.execute(
                "INSERT INTO placements (id, block_id, parent_id, position, created_at) \
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                rusqlite::params![placement_id, block_id, library_block_id, pos, now],
            )?;
            conn.execute(
                "UPDATE block_property_values SET ref_block_id = ?1, updated_at = ?2 WHERE id = ?3",
                rusqlite::params![block_id, now, val_id],
            )?;
        }
    }

    if version < 7 {
        conn.execute_batch(schema::V7_MIGRATION)?;
    }

    if version < 8 {
        conn.execute_batch(schema::V8_MIGRATION)?;
        // Populate FTS index from existing blocks
        conn.execute_batch("INSERT INTO blocks_fts(blocks_fts) VALUES('rebuild');")?;
    }

    if version < 9 {
        // V9: dedup any existing duplicate rows that older builds may have
        // inserted (the round-trip-duplication bug class), then add UNIQUE
        // indexes so the same dups can't come back. Order matters: we
        // re-point dependent rows BEFORE deleting their parents so the
        // ON DELETE CASCADE doesn't drop legitimate data.
        //
        // Step 1: dedup placements on (block_id, parent_id). Nothing references
        // placements via FK, so a straight DELETE is safe.
        conn.execute_batch(
            "DELETE FROM placements WHERE rowid NOT IN (
               SELECT MIN(rowid) FROM placements GROUP BY block_id, parent_id
             );",
        )?;

        // Step 2: drop block_properties rows whose property_id is NULL when a
        // non-NULL counterpart exists for the same (block_id, key). These
        // NULL rows are orphans from the old adhoc-key code path that
        // failed to resolve a property_id.
        conn.execute_batch(
            "DELETE FROM block_properties WHERE id IN (
               SELECT bp1.id FROM block_properties bp1
               WHERE bp1.property_id IS NULL
               AND EXISTS (
                 SELECT 1 FROM block_properties bp2
                 WHERE bp2.block_id = bp1.block_id
                 AND bp2.key = bp1.key
                 AND bp2.property_id IS NOT NULL
               )
             );",
        )?;

        // Step 3: for each remaining (block_id, key) group, pick a survivor
        // (lowest rowid) and re-point any block_property_values that
        // currently reference a non-survivor to the survivor.
        let survivors: Vec<(String, String, String)> = {
            let mut stmt = conn.prepare(
                "SELECT block_id, key, id FROM block_properties WHERE rowid IN (
                   SELECT MIN(rowid) FROM block_properties GROUP BY block_id, key
                 )",
            )?;
            let rows: Vec<(String, String, String)> = stmt
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
                .filter_map(|r| r.ok())
                .collect();
            rows
        };
        for (block_id, key, survivor_id) in &survivors {
            conn.execute(
                "UPDATE block_property_values SET property_id = ?1
                 WHERE property_id IN (
                   SELECT id FROM block_properties
                   WHERE block_id = ?2 AND key = ?3 AND id != ?1
                 )",
                rusqlite::params![survivor_id, block_id, key],
            )?;
        }

        // Step 4: now safe to delete the non-survivor block_properties rows.
        // FK cascade may fire for any values not re-pointed in step 3, but
        // those would only be duplicates of values we already kept.
        conn.execute_batch(
            "DELETE FROM block_properties WHERE rowid NOT IN (
               SELECT MIN(rowid) FROM block_properties GROUP BY block_id, key
             );",
        )?;

        // Step 5: dedup block_property_values on (property_id, position).
        conn.execute_batch(
            "DELETE FROM block_property_values WHERE rowid NOT IN (
               SELECT MIN(rowid) FROM block_property_values
               GROUP BY property_id, position
             );",
        )?;

        // Step 6: now that the data is clean, install the unique indexes
        // that prevent the duplication classes from returning.
        conn.execute_batch(schema::V9_MIGRATION_INDEXES)?;
    }

    if version < 10 {
        // V10: extend block_properties.source CHECK to allow 'trashed', a soft-
        // deleted state for properties that were removed from a tag's schema
        // but still hold a user-set value. SQLite can't ALTER a CHECK
        // constraint, so we rebuild the table. FKs are toggled off to keep
        // block_property_values from cascading when the old table is dropped.
        conn.execute_batch("PRAGMA foreign_keys=OFF;")?;
        conn.execute_batch(
            "BEGIN;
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
             COMMIT;",
        )?;
        conn.execute_batch("PRAGMA foreign_keys=ON;")?;
    }

    if version < 11 {
        // V11: same intent as V10 — extend block_properties.source CHECK to
        // allow 'trashed'. V10 didn't actually run on some DBs that had their
        // schema_version bumped before the V10 body landed (incremental build
        // ordering during development). This migration is idempotent: it
        // skips if the constraint already includes 'trashed'.
        let needs_rebuild: bool = {
            let sql: String = conn
                .query_row(
                    "SELECT sql FROM sqlite_master WHERE type='table' AND name='block_properties'",
                    [],
                    |row| row.get(0),
                )
                .unwrap_or_default();
            !sql.contains("'trashed'")
        };
        if needs_rebuild {
            conn.execute_batch("PRAGMA foreign_keys=OFF;")?;
            conn.execute_batch(
                "BEGIN;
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
                 COMMIT;",
            )?;
            conn.execute_batch("PRAGMA foreign_keys=ON;")?;
        }
    }

    if version < 12 {
        conn.execute_batch(schema::V12_MIGRATION)?;
    }

    // Post-migration repair (V12): always ensure the graph_node_positions
    // table exists. Some dev DBs had their schema_version bumped past 12
    // before the V12 migration body landed in a built binary, leaving them
    // at version 12 but missing the table. Idempotent — no-op once present.
    conn.execute_batch(schema::V12_MIGRATION)?;

    if version < 13 {
        conn.execute_batch(schema::V13_MIGRATION)?;

        let has_kind: bool = {
            let mut stmt = conn.prepare("PRAGMA table_info(blocks)")?;
            let cols: Vec<String> = stmt
                .query_map([], |row| row.get::<_, String>(1))?
                .filter_map(|r| r.ok())
                .collect();
            cols.contains(&"kind".to_string())
        };
        if !has_kind {
            conn.execute_batch("ALTER TABLE blocks ADD COLUMN kind TEXT;")?;
        }
    }

    // Post-migration repair (V13): ensure the search-kind plumbing exists
    // even on dev DBs that hopped past V13 before the body landed.
    conn.execute_batch(schema::V13_MIGRATION)?;
    {
        let has_kind: bool = {
            let mut stmt = conn.prepare("PRAGMA table_info(blocks)")?;
            let cols: Vec<String> = stmt
                .query_map([], |row| row.get::<_, String>(1))?
                .filter_map(|r| r.ok())
                .collect();
            cols.contains(&"kind".to_string())
        };
        if !has_kind {
            conn.execute_batch("ALTER TABLE blocks ADD COLUMN kind TEXT;")?;
        }
    }

    // V14: placements.is_reference column. Added separately because SQLite
    // ALTER TABLE has no IF NOT EXISTS; PRAGMA table_info probes idempotently
    // so this is safe to run on every startup.
    {
        let has_is_reference: bool = {
            let mut stmt = conn.prepare("PRAGMA table_info(placements)")?;
            let cols: Vec<String> = stmt
                .query_map([], |row| row.get::<_, String>(1))?
                .filter_map(|r| r.ok())
                .collect();
            cols.contains(&"is_reference".to_string())
        };
        if !has_is_reference {
            conn.execute_batch(
                "ALTER TABLE placements ADD COLUMN is_reference INTEGER NOT NULL DEFAULT 0;",
            )?;
        }
    }

    // V15: blocks.template_tag column.
    {
        let has_template_tag: bool = {
            let mut stmt = conn.prepare("PRAGMA table_info(blocks)")?;
            let cols: Vec<String> = stmt
                .query_map([], |row| row.get::<_, String>(1))?
                .filter_map(|r| r.ok())
                .collect();
            cols.contains(&"template_tag".to_string())
        };
        if !has_template_tag {
            conn.execute_batch("ALTER TABLE blocks ADD COLUMN template_tag TEXT;")?;
        }
    }

    // V16: blocks.template_source_id column.
    {
        let has_template_source_id: bool = {
            let mut stmt = conn.prepare("PRAGMA table_info(blocks)")?;
            let cols: Vec<String> = stmt
                .query_map([], |row| row.get::<_, String>(1))?
                .filter_map(|r| r.ok())
                .collect();
            cols.contains(&"template_source_id".to_string())
        };
        if !has_template_source_id {
            conn.execute_batch("ALTER TABLE blocks ADD COLUMN template_source_id TEXT;")?;
        }
    }

    // V17: property_definitions.options column. Stores a JSON array of
    // option-source block ids (ordered). NULL = no options configured
    // (the property uses its native editor). Used by Stage 3 of the
    // tag/property roadmap to constrain property values to a fixed set
    // resolved at runtime from blocks (leaf → itself, parent → children,
    // search → results).
    //
    // NOTE: The Stage 3 redesign (commits 8b6cd21 / ad21bf0 / cb83117)
    // moved options to be the property def's child placements, so this
    // column is unused. Kept as a no-op to avoid re-migration churn.
    {
        let has_options: bool = {
            let mut stmt = conn.prepare("PRAGMA table_info(property_definitions)")?;
            let cols: Vec<String> = stmt
                .query_map([], |row| row.get::<_, String>(1))?
                .filter_map(|r| r.ok())
                .collect();
            cols.contains(&"options".to_string())
        };
        if !has_options {
            conn.execute_batch(
                "ALTER TABLE property_definitions ADD COLUMN options TEXT DEFAULT NULL;",
            )?;
        }
    }

    // V18: tag_properties.required — per-tag required flag. The same
    // property def can be required for one tag and optional for another
    // (e.g. due-date is required for #task but optional for #project),
    // so this lives on tag_properties rather than property_definitions.
    // Stage 6 of the tag/property roadmap.
    {
        let has_required: bool = {
            let mut stmt = conn.prepare("PRAGMA table_info(tag_properties)")?;
            let cols: Vec<String> = stmt
                .query_map([], |row| row.get::<_, String>(1))?
                .filter_map(|r| r.ok())
                .collect();
            cols.contains(&"required".to_string())
        };
        if !has_required {
            conn.execute_batch(
                "ALTER TABLE tag_properties ADD COLUMN required INTEGER NOT NULL DEFAULT 0;",
            )?;
        }
    }

    if version < schema::SCHEMA_VERSION {
        conn.execute("DELETE FROM schema_version", [])?;
        conn.execute(
            "INSERT INTO schema_version (version) VALUES (?1)",
            [schema::SCHEMA_VERSION],
        )?;
    }

    // Post-migration repair: ensure block_properties.source CHECK includes
    // 'trashed'. V10/V11 had ordering issues during development that bumped
    // schema_version past their gates without their bodies running, leaving
    // some DBs unrepairable through normal version-gated migrations. This
    // pass runs every startup and is a no-op once the constraint is correct.
    {
        let bp_sql: String = conn
            .query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='block_properties'",
                [],
                |row| row.get(0),
            )
            .unwrap_or_default();
        if !bp_sql.is_empty() && !bp_sql.contains("'trashed'") {
            conn.execute_batch("PRAGMA foreign_keys=OFF;")?;
            conn.execute_batch(
                "BEGIN;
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
                 COMMIT;",
            )?;
            conn.execute_batch("PRAGMA foreign_keys=ON;")?;
        }
    }

    // Seed initial data
    seed::seed_if_needed(&conn)?;

    Ok(conn)
}

/// Open a second, read-only connection to the same database.
/// WAL mode allows this to read concurrently while the main connection writes.
/// Used by the background org sync thread so it never blocks UI commands.
pub fn open_readonly_connection(app_data_dir: &std::path::Path) -> Result<Connection, rusqlite::Error> {
    let db_path = app_data_dir.join("aleph.db");
    let conn = Connection::open_with_flags(
        db_path,
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )?;
    conn.execute_batch("PRAGMA journal_mode=WAL;")?;
    Ok(conn)
}
