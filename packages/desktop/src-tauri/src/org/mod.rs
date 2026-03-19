/// Org file layer — serializes the SQLite block tree to .org format and
/// rebuilds SQLite from a .org file.
///
/// Format contract (v2 — property definitions + tag property references):
///
///   * Root
///   :PROPERTIES:
///   :ID: 00000000-0000-0000-0000-000000000001
///   :END:
///   ** A block with properties   :mytag:
///   :PROPERTIES:
///   :ID: <uuid>
///   :CREATED: <timestamp>
///   :prop@<property-def-uuid>: [[id:ref-block][value-label]]
///   :END:
///   ** A plain block (no ID — gets a fresh UUID on each load)
///
///   * Properties
///   ** autor
///   :PROPERTIES:
///   :ID: <uuid>
///   :CREATED: <timestamp>
///   :TYPE: text
///   :MULTI: true
///   :END:
///
///   * Tags
///   ** livro
///   *** [[id:<property-uuid>][autor]]
///   *** [[id:<property-uuid>][ano]]
///
/// Rules:
///   - Heading nesting encodes parent/child; document order encodes siblings.
///   - :ID: is written for anchor blocks, linked blocks, tagged blocks, and
///     any block with at least one non-empty property value.
///   - Supertags are written as org heading tags: `  :tag1:tag2:` at line end.
///   - Block properties use `prop@uuid` format for keys.
///   - The `* Properties` section lists property definitions with :TYPE: and :MULTI:.
///   - The `* Tags` section links tags to property definitions via org block references.
///   - Backward compat: old SCHEMA_KEYS format is parsed and migrated on load.

use rusqlite::Connection;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

const ROOT_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000001";
const LIBRARY_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000002";
const DAYS_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000003";
const TAGS_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000004";
const PROPERTIES_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000005";

/// Block IDs that always get an :ID: drawer regardless of link status.
const ANCHOR_IDS: &[&str] = &[ROOT_BLOCK_ID, LIBRARY_BLOCK_ID, DAYS_BLOCK_ID, TAGS_BLOCK_ID, PROPERTIES_BLOCK_ID];

/// Property keys that are internal to Aleph and must not be treated as user properties.
const RESERVED_KEYS: &[&str] = &["ID", "CREATED", "SCHEMA_KEYS", "TYPE", "MULTI"];

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/// Write the current SQLite state to `path` atomically (tmp → rename).
pub fn sync(conn: &Connection, path: &Path) -> Result<(), String> {
    let content = serialize(conn).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("org.tmp");
    std::fs::write(&tmp, content).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, path).map_err(|e| e.to_string())?;
    Ok(())
}

/// Parse `content` and rebuild the `blocks`, `placements`, `block_tags`,
/// `block_properties`, `property_definitions`, and `tag_properties` tables from scratch.
pub fn load_into_sqlite(conn: &Connection, content: &str) -> Result<(), rusqlite::Error> {
    let blocks = parse(content);

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_millis() as i64;

    // Disable FK checks for the entire load — blocks, properties, and values
    // may reference each other in any order during the org file parse.
    conn.execute_batch("PRAGMA foreign_keys=OFF;")?;

    conn.execute("DELETE FROM trash", [])?;
    conn.execute("DELETE FROM block_tags", [])?;
    conn.execute("DELETE FROM block_property_values", [])?;
    conn.execute("DELETE FROM block_properties", [])?;
    conn.execute("DELETE FROM tag_properties", [])?;
    conn.execute("DELETE FROM property_definitions", [])?;
    conn.execute("DELETE FROM placements", [])?;
    conn.execute("DELETE FROM blocks", [])?;

    // Pre-create anchor blocks so that FK references from property definitions
    // and tag_properties (which are loaded before the main block tree) succeed.
    for &anchor_id in ANCHOR_IDS {
        conn.execute(
            "INSERT OR IGNORE INTO blocks (id, content, type, created_at, updated_at) \
             VALUES (?1, '', NULL, ?2, ?2)",
            rusqlite::params![anchor_id, now],
        )?;
    }

    // Check if we have old-format tag_schemas table
    let has_tag_schemas: bool = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='tag_schemas'",
            [],
            |row| row.get::<_, i64>(0),
        )
        .unwrap_or(0) > 0;
    if has_tag_schemas {
        conn.execute("DELETE FROM tag_schemas", [])?;
    }

    // First pass: load property definitions from * Properties section
    load_property_definitions(&blocks, conn, now)?;

    // Second pass: load tag property links from * Tags section
    // (supports both new [[id:uuid][label]] format and old SCHEMA_KEYS format)
    load_tag_properties(&blocks, conn, now)?;

    // Third pass: load block tree (skipping Properties and Tags sections)
    let mut parent_stack: Vec<(usize, String)> = Vec::new();
    let mut sibling_index: std::collections::HashMap<String, usize> =
        std::collections::HashMap::new();

    let mut in_special_section = false;

    for block in &blocks {
        // Detect special top-level sections
        if block.level == 1 && (block.content == "Tags" || block.content == "Properties") {
            in_special_section = true;
            continue;
        }
        if block.level == 1 {
            in_special_section = false;
        }
        if in_special_section {
            continue;
        }

        while parent_stack.last().map_or(false, |(l, _)| *l >= block.level) {
            parent_stack.pop();
        }

        let parent_id: Option<&str> = if block.level == 1 {
            None
        } else {
            parent_stack.last().map(|(_, id)| id.as_str())
        };

        let block_id = block
            .id
            .clone()
            .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());

        let block_created_at = block.created_at.unwrap_or(now);
        conn.execute(
            "INSERT INTO blocks (id, content, type, created_at, updated_at) \
             VALUES (?1, ?2, NULL, ?3, ?4) \
             ON CONFLICT(id) DO UPDATE SET \
               content    = excluded.content, \
               type       = excluded.type, \
               updated_at = excluded.updated_at",
            rusqlite::params![block_id, block.content, block_created_at, now],
        )?;

        for tag in &block.tags {
            conn.execute(
                "INSERT OR REPLACE INTO block_tags (block_id, tag, created_at) \
                 VALUES (?1, ?2, ?3)",
                rusqlite::params![block_id, tag, now],
            )?;
        }

        if let Some(pid) = parent_id {
            let idx = sibling_index.entry(pid.to_string()).or_insert(0);
            let position = index_to_key(*idx);
            *idx += 1;

            let placement_id = uuid::Uuid::new_v4().to_string();
            conn.execute(
                "INSERT OR REPLACE INTO placements \
                 (id, block_id, parent_id, position, created_at) \
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                rusqlite::params![placement_id, block_id, pid, position, now],
            )?;
        }

        // Restore block properties from the :PROPERTIES: drawer.
        for (key, raw_value) in &block.properties {
            // Check if key is in prop@uuid format (new format)
            let (property_id, source) = if key.starts_with("prop@") {
                let def_id = &key[5..];
                // Verify property definition exists
                let exists: bool = conn
                    .query_row(
                        "SELECT COUNT(*) FROM property_definitions WHERE id = ?1",
                        rusqlite::params![def_id],
                        |row| row.get::<_, i64>(0),
                    )
                    .unwrap_or(0) > 0;
                if exists {
                    (Some(def_id.to_string()), "tag")
                } else {
                    (None, "adhoc")
                }
            } else {
                // Old format: plain key name. Try to find a property definition by name.
                let def_id: Option<String> = conn
                    .query_row(
                        "SELECT id FROM property_definitions WHERE id IN \
                         (SELECT id FROM blocks WHERE content = ?1)",
                        rusqlite::params![key],
                        |row| row.get(0),
                    )
                    .ok();
                let source = if def_id.is_some() {
                    // Check if any of the block's tags links this property
                    let is_tag_source = block.tags.iter().any(|tag| {
                        if let Some(ref did) = def_id {
                            conn.query_row(
                                "SELECT COUNT(*) FROM tag_properties WHERE tag = ?1 AND property_id = ?2",
                                rusqlite::params![tag, did],
                                |row| row.get::<_, i64>(0),
                            ).unwrap_or(0) > 0
                        } else {
                            false
                        }
                    });
                    if is_tag_source { "tag" } else { "adhoc" }
                } else {
                    "adhoc"
                };
                (def_id, source)
            };

            let prop_id = uuid::Uuid::new_v4().to_string();
            let parsed_values = parse_property_values(raw_value);
            let legacy_value = parsed_values.iter().map(|(v, _)| v.as_str()).collect::<Vec<_>>().join(", ");
            // Use the display key for backward compat (resolved from property definition name or raw key)
            let display_key = if let Some(ref pid) = property_id {
                conn.query_row(
                    "SELECT content FROM blocks WHERE id = ?1",
                    rusqlite::params![pid],
                    |row| row.get::<_, String>(0),
                ).unwrap_or_else(|_| key.clone())
            } else {
                key.clone()
            };
            conn.execute(
                "INSERT OR IGNORE INTO block_properties \
                 (id, block_id, key, value, source, property_id, created_at, updated_at) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
                rusqlite::params![prop_id, block_id, display_key, legacy_value, source, property_id, now],
            )?;
            let actual_prop_id: String = conn.query_row(
                "SELECT id FROM block_properties WHERE block_id = ?1 AND key = ?2",
                rusqlite::params![block_id, display_key],
                |row| row.get(0),
            ).unwrap_or(prop_id);
            for (pos, (val, ref_id)) in parsed_values.iter().enumerate() {
                // Ensure every property value has a backing block.
                // If the org parser didn't find an [[id:...]] link, create a
                // block under Library so the UI always renders outline items.
                let actual_ref_id = if let Some(rid) = ref_id {
                    rid.clone()
                } else {
                    let new_block_id = uuid::Uuid::new_v4().to_string();
                    conn.execute(
                        "INSERT INTO blocks (id, content, type, created_at, updated_at) \
                         VALUES (?1, ?2, NULL, ?3, ?3)",
                        rusqlite::params![new_block_id, val, now],
                    )?;
                    let placement_id = uuid::Uuid::new_v4().to_string();
                    let lib_pos = format!("z{}", &new_block_id[..4]);
                    conn.execute(
                        "INSERT INTO placements (id, block_id, parent_id, position, created_at) \
                         VALUES (?1, ?2, ?3, ?4, ?5)",
                        rusqlite::params![placement_id, new_block_id, LIBRARY_BLOCK_ID, lib_pos, now],
                    )?;
                    new_block_id
                };
                let vid = uuid::Uuid::new_v4().to_string();
                conn.execute(
                    "INSERT OR IGNORE INTO block_property_values \
                     (id, property_id, value, ref_block_id, position, created_at, updated_at) \
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
                    rusqlite::params![vid, actual_prop_id, val, actual_ref_id, pos as i64, now],
                )?;
            }
        }

        parent_stack.push((block.level, block_id));
    }

    // Seed empty property slots for all tagged blocks.
    let mut tag_prop_stmt = conn.prepare(
        "SELECT bt.block_id, tp.property_id, b.content FROM block_tags bt \
         JOIN tag_properties tp ON tp.tag = bt.tag \
         JOIN blocks b ON b.id = tp.property_id",
    )?;
    let tag_prop_pairs: Vec<(String, String, String)> = tag_prop_stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .filter_map(|r| r.ok())
        .collect();
    drop(tag_prop_stmt);
    for (block_id, property_id, key_name) in &tag_prop_pairs {
        let exists: bool = conn
            .query_row(
                "SELECT COUNT(*) FROM block_properties WHERE block_id = ?1 AND property_id = ?2",
                rusqlite::params![block_id, property_id],
                |row| row.get::<_, i64>(0),
            )
            .unwrap_or(0) > 0;
        if !exists {
            let prop_id = uuid::Uuid::new_v4().to_string();
            conn.execute(
                "INSERT INTO block_properties \
                 (id, block_id, key, value, source, property_id, created_at, updated_at) \
                 VALUES (?1, ?2, ?3, '', 'tag', ?4, ?5, ?5)",
                rusqlite::params![prop_id, block_id, key_name, property_id, now],
            )?;
        }
    }

    // Re-enable FK checks now that all data is loaded.
    conn.execute_batch("PRAGMA foreign_keys=ON;")?;

    Ok(())
}

// ---------------------------------------------------------------------------
// Serializer
// ---------------------------------------------------------------------------

fn serialize(conn: &Connection) -> Result<String, rusqlite::Error> {
    let mut out = String::new();
    write_block(conn, ROOT_BLOCK_ID, 1, &mut out)?;

    // Serialize * Properties section
    let properties_section = serialize_properties(conn)?;
    if !properties_section.is_empty() {
        out.push_str(&properties_section);
    }

    // Serialize * Tags section
    let tags_section = serialize_tags(conn)?;
    if !tags_section.is_empty() {
        out.push_str(&tags_section);
    }
    Ok(out)
}

/// Generate the `* Properties` section from property_definitions.
fn serialize_properties(conn: &Connection) -> Result<String, rusqlite::Error> {
    let mut stmt = conn.prepare(
        "SELECT pd.id, b.content, pd.type, pd.multi, b.created_at \
         FROM property_definitions pd \
         JOIN blocks b ON b.id = pd.id \
         ORDER BY b.created_at ASC",
    )?;
    let defs: Vec<(String, String, String, i64, i64)> = stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))?
        .filter_map(|r| r.ok())
        .collect();

    if defs.is_empty() {
        return Ok(String::new());
    }

    let mut out = String::from("* Properties\n");
    for (id, name, ptype, multi, created_at) in &defs {
        out.push_str(&format!("** {}\n", name));
        out.push_str(":PROPERTIES:\n");
        out.push_str(&format!(":ID: {}\n", id));
        out.push_str(&format!(":CREATED: {}\n", created_at));
        out.push_str(&format!(":TYPE: {}\n", ptype));
        out.push_str(&format!(":MULTI: {}\n", if *multi != 0 { "true" } else { "false" }));
        out.push_str(":END:\n");
    }
    Ok(out)
}

/// Generate the `* Tags` section from tag_properties.
fn serialize_tags(conn: &Connection) -> Result<String, rusqlite::Error> {
    let mut tag_stmt = conn.prepare(
        "SELECT DISTINCT tag FROM tag_properties ORDER BY tag ASC",
    )?;
    let tags: Vec<String> = tag_stmt
        .query_map([], |r| r.get(0))?
        .filter_map(|r| r.ok())
        .collect();

    if tags.is_empty() {
        return Ok(String::new());
    }

    let mut out = String::from("* Tags\n");
    for tag in &tags {
        out.push_str(&format!("** {}\n", tag));
        let mut prop_stmt = conn.prepare(
            "SELECT tp.property_id, b.content \
             FROM tag_properties tp \
             JOIN blocks b ON b.id = tp.property_id \
             WHERE tp.tag = ?1 \
             ORDER BY tp.position ASC",
        )?;
        let props: Vec<(String, String)> = prop_stmt
            .query_map([tag], |r| Ok((r.get(0)?, r.get(1)?)))?
            .filter_map(|r| r.ok())
            .collect();
        for (prop_id, prop_name) in &props {
            out.push_str(&format!("*** [[id:{}][{}]]\n", prop_id, prop_name));
        }
    }
    Ok(out)
}

fn write_block(
    conn: &Connection,
    block_id: &str,
    level: usize,
    out: &mut String,
) -> Result<(), rusqlite::Error> {
    let (content, created_at): (String, i64) = conn
        .query_row(
            "SELECT content, created_at FROM blocks WHERE id = ?1",
            [block_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap_or_default();

    let mut tag_stmt = conn.prepare(
        "SELECT tag FROM block_tags WHERE block_id = ?1 ORDER BY tag ASC",
    )?;
    let tags: Vec<String> = tag_stmt
        .query_map([block_id], |r| r.get(0))?
        .filter_map(|r| r.ok())
        .collect();

    let tag_suffix = if tags.is_empty() {
        String::new()
    } else {
        format!("  :{}", tags.join(":") + ":")
    };

    let stars = "*".repeat(level);
    out.push_str(&format!("{} {}{}\n", stars, content, tag_suffix));

    // Collect non-empty user-defined properties for this block.
    // Use prop@uuid format for properties that have a property_id.
    let mut prop_stmt = conn.prepare(
        "SELECT bp.key, bp.id, bp.property_id FROM block_properties bp \
         WHERE bp.block_id = ?1 ORDER BY bp.created_at ASC",
    )?;
    let prop_rows: Vec<(String, String, Option<String>)> = prop_stmt
        .query_map([block_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .filter_map(|r| r.ok())
        .collect();
    let mut props: Vec<(String, String)> = Vec::new();
    for (key, prop_id, property_def_id) in &prop_rows {
        let mut val_stmt = conn.prepare(
            "SELECT value, ref_block_id FROM block_property_values \
             WHERE property_id = ?1 ORDER BY position ASC",
        )?;
        let parts: Vec<String> = val_stmt
            .query_map([prop_id], |r| {
                let v: String = r.get(0)?;
                let ref_id: Option<String> = r.get(1)?;
                Ok((v, ref_id))
            })?
            .filter_map(|r| r.ok())
            .map(|(v, ref_id)| {
                if let Some(rid) = ref_id {
                    format!("[[id:{}][{}]]", rid, v)
                } else {
                    v
                }
            })
            .collect();
        if !parts.is_empty() {
            // Use prop@uuid format if property_def_id exists, otherwise plain key
            let serialized_key = if let Some(def_id) = property_def_id {
                format!("prop@{}", def_id)
            } else {
                key.clone()
            };
            props.push((serialized_key, parts.join(" ")));
        }
    }

    // Always write :ID: for every block to ensure stable round-trips.
    out.push_str(":PROPERTIES:\n");
    out.push_str(&format!(":ID: {}\n", block_id));
    out.push_str(&format!(":CREATED: {}\n", created_at));
    for (key, value) in &props {
        out.push_str(&format!(":{}: {}\n", key, value));
    }
    out.push_str(":END:\n");

    let mut stmt = conn.prepare(
        "SELECT b.id \
         FROM placements p \
         JOIN blocks b ON b.id = p.block_id \
         WHERE p.parent_id = ?1 \
         AND b.id NOT IN (SELECT block_id FROM trash) \
         ORDER BY p.position ASC",
    )?;
    let children: Vec<String> = stmt
        .query_map([block_id], |r| r.get(0))?
        .filter_map(|r| r.ok())
        .collect();

    for child_id in children {
        write_block(conn, &child_id, level + 1, out)?;
    }

    Ok(())
}

// ---------------------------------------------------------------------------
// Property definitions loader
// ---------------------------------------------------------------------------

fn load_property_definitions(
    blocks: &[OrgBlock],
    conn: &Connection,
    now: i64,
) -> Result<(), rusqlite::Error> {
    let mut in_properties_section = false;
    let mut position_counter: usize = 0;

    for block in blocks {
        if block.level == 1 && block.content == "Properties" {
            in_properties_section = true;
            continue;
        }
        if block.level == 1 {
            in_properties_section = false;
            continue;
        }
        if !in_properties_section || block.level != 2 {
            continue;
        }

        // This is a property definition
        let def_id = block.id.clone().unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
        let created_at = block.created_at.unwrap_or(now);
        let ptype = block.prop_type.as_deref().unwrap_or("text");
        let multi = block.prop_multi.unwrap_or(true);

        // Create block
        conn.execute(
            "INSERT INTO blocks (id, content, type, created_at, updated_at) \
             VALUES (?1, ?2, NULL, ?3, ?4) \
             ON CONFLICT(id) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at",
            rusqlite::params![def_id, block.content, created_at, now],
        )?;

        // Create placement under PROPERTIES_BLOCK_ID
        let placement_id = uuid::Uuid::new_v4().to_string();
        conn.execute(
            "INSERT OR IGNORE INTO placements (id, block_id, parent_id, position, created_at) \
             VALUES (?1, ?2, ?3, ?4, ?5)",
            rusqlite::params![placement_id, def_id, PROPERTIES_BLOCK_ID, index_to_key(position_counter), now],
        )?;

        // Insert property definition
        conn.execute(
            "INSERT OR REPLACE INTO property_definitions (id, type, multi, created_at, updated_at) \
             VALUES (?1, ?2, ?3, ?4, ?5)",
            rusqlite::params![def_id, ptype, if multi { 1 } else { 0 }, created_at, now],
        )?;

        position_counter += 1;
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Tag properties loader (supports both old SCHEMA_KEYS and new link format)
// ---------------------------------------------------------------------------

fn load_tag_properties(
    blocks: &[OrgBlock],
    conn: &Connection,
    now: i64,
) -> Result<(), rusqlite::Error> {
    let mut in_tags_section = false;
    let mut current_tag: Option<String> = None;
    let mut position: i64 = 0;

    for block in blocks {
        if block.level == 1 && block.content == "Tags" {
            in_tags_section = true;
            current_tag = None;
            continue;
        }
        if block.level == 1 {
            in_tags_section = false;
            current_tag = None;
            continue;
        }
        if !in_tags_section {
            continue;
        }

        if block.level == 2 {
            current_tag = Some(block.content.clone());
            position = 0;

            // Handle old SCHEMA_KEYS format (backward compat)
            if !block.schema_keys.is_empty() {
                let has_tag_schemas: bool = conn
                    .query_row(
                        "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='tag_schemas'",
                        [],
                        |row| row.get::<_, i64>(0),
                    )
                    .unwrap_or(0) > 0;

                for key in &block.schema_keys {
                    // For old format, find or create property definition by name
                    let def_id: String = conn
                        .query_row(
                            "SELECT pd.id FROM property_definitions pd \
                             JOIN blocks b ON b.id = pd.id \
                             WHERE b.content = ?1",
                            rusqlite::params![key],
                            |row| row.get(0),
                        )
                        .unwrap_or_else(|_| {
                            // Create a new property definition
                            let new_id = uuid::Uuid::new_v4().to_string();
                            let _ = conn.execute(
                                "INSERT OR IGNORE INTO blocks (id, content, type, created_at, updated_at) \
                                 VALUES (?1, ?2, NULL, ?3, ?3)",
                                rusqlite::params![new_id, key, now],
                            );
                            let placement_id = uuid::Uuid::new_v4().to_string();
                            let _ = conn.execute(
                                "INSERT OR IGNORE INTO placements (id, block_id, parent_id, position, created_at) \
                                 VALUES (?1, ?2, ?3, ?4, ?5)",
                                rusqlite::params![placement_id, new_id, PROPERTIES_BLOCK_ID, format!("a{}", position), now],
                            );
                            let _ = conn.execute(
                                "INSERT OR IGNORE INTO property_definitions (id, type, multi, created_at, updated_at) \
                                 VALUES (?1, 'text', 1, ?2, ?2)",
                                rusqlite::params![new_id, now],
                            );
                            new_id
                        });
                    conn.execute(
                        "INSERT OR IGNORE INTO tag_properties (tag, property_id, position, created_at) \
                         VALUES (?1, ?2, ?3, ?4)",
                        rusqlite::params![block.content, def_id, position, now],
                    )?;
                    // Also insert into old tag_schemas for backward compat during migration
                    if has_tag_schemas {
                        let _ = conn.execute(
                            "INSERT OR IGNORE INTO tag_schemas (tag, key, created_at) \
                             VALUES (?1, ?2, ?3)",
                            rusqlite::params![block.content, key, now],
                        );
                    }
                    position += 1;
                }
            }
            continue;
        }

        if block.level == 3 {
            if let Some(ref tag) = current_tag {
                // New format: content is [[id:uuid][label]]
                if let Some(ref_info) = parse_org_link(&block.content) {
                    conn.execute(
                        "INSERT OR IGNORE INTO tag_properties (tag, property_id, position, created_at) \
                         VALUES (?1, ?2, ?3, ?4)",
                        rusqlite::params![tag, ref_info.0, position, now],
                    )?;
                    position += 1;
                }
            }
        }
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/// Parse an org link [[id:uuid][label]] → (uuid, label)
fn parse_org_link(s: &str) -> Option<(String, String)> {
    let s = s.trim();
    if !s.starts_with("[[id:") {
        return None;
    }
    let rest = s.strip_prefix("[[id:")?;
    let bracket = rest.find(']')?;
    let uuid = &rest[..bracket];
    let after = &rest[bracket + 1..];
    let label_part = after.strip_prefix('[')?;
    let end = label_part.find(']')?;
    let label = &label_part[..end];
    Some((uuid.to_string(), label.to_string()))
}

/// Parse a property value string into (display_text, ref_block_id) pairs.
fn parse_property_values(raw: &str) -> Vec<(String, Option<String>)> {
    let mut results = Vec::new();
    let mut s = raw.trim();
    while !s.is_empty() {
        if s.starts_with("[[id:") {
            if let Some(rest) = s.strip_prefix("[[id:") {
                if let Some(bracket) = rest.find(']') {
                    let uuid = &rest[..bracket];
                    let after_uuid = &rest[bracket + 1..];
                    if let Some(label_part) = after_uuid.strip_prefix('[') {
                        if let Some(end) = label_part.find(']') {
                            let label = &label_part[..end];
                            let consumed_len = 5 + bracket + 1 + 1 + end + 1 + 1;
                            results.push((label.to_string(), Some(uuid.to_string())));
                            s = s[consumed_len..].trim_start();
                            continue;
                        }
                    }
                }
            }
            results.push((s.to_string(), None));
            break;
        } else {
            results.push((s.to_string(), None));
            break;
        }
    }
    results
}

fn index_to_key(n: usize) -> String {
    let letter = (b'a' + (n / 10) as u8) as char;
    let digit = n % 10;
    format!("{}{}", letter, digit)
}

fn parse_heading_tags(text: &str) -> (String, Vec<String>) {
    let text = text.trim_end();
    if let Some(idx) = text.rfind("  :") {
        let candidate = &text[idx + 2..];
        if candidate.starts_with(':') && candidate.ends_with(':') && candidate.len() > 2 {
            let inner = &candidate[1..candidate.len() - 1];
            let tags: Vec<String> = inner
                .split(':')
                .filter(|t| {
                    !t.is_empty()
                        && t.chars()
                            .all(|c| c.is_alphanumeric() || c == '_' || c == '-')
                })
                .map(|t| t.to_string())
                .collect();
            if !tags.is_empty() {
                return (text[..idx].trim_end().to_string(), tags);
            }
        }
    }
    (text.to_string(), vec![])
}

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

struct OrgBlock {
    level: usize,
    content: String,
    id: Option<String>,
    tags: Vec<String>,
    created_at: Option<i64>,
    /// User-defined property key-value pairs from the :PROPERTIES: drawer,
    /// excluding reserved keys (ID, CREATED, SCHEMA_KEYS, TYPE, MULTI).
    properties: Vec<(String, String)>,
    /// Schema keys from :SCHEMA_KEYS: — only populated inside * Tags section.
    schema_keys: Vec<String>,
    /// Property type from :TYPE: — only for property definitions.
    prop_type: Option<String>,
    /// Property multi from :MULTI: — only for property definitions.
    prop_multi: Option<bool>,
}

fn parse(content: &str) -> Vec<OrgBlock> {
    let mut blocks: Vec<OrgBlock> = Vec::new();

    let mut cur_level: usize = 0;
    let mut cur_content = String::new();
    let mut cur_id: Option<String> = None;
    let mut cur_tags: Vec<String> = Vec::new();
    let mut cur_created_at: Option<i64> = None;
    let mut cur_properties: Vec<(String, String)> = Vec::new();
    let mut cur_schema_keys: Vec<String> = Vec::new();
    let mut cur_prop_type: Option<String> = None;
    let mut cur_prop_multi: Option<bool> = None;
    let mut in_props = false;
    let mut has_block = false;

    for line in content.lines() {
        let t = line.trim_end();

        if t.starts_with('*') {
            let stars = t.bytes().take_while(|&b| b == b'*').count();
            if stars == t.len() || t.as_bytes().get(stars) == Some(&b' ') {
                if has_block {
                    blocks.push(OrgBlock {
                        level: cur_level,
                        content: cur_content.clone(),
                        id: cur_id.take(),
                        tags: std::mem::take(&mut cur_tags),
                        created_at: cur_created_at.take(),
                        properties: std::mem::take(&mut cur_properties),
                        schema_keys: std::mem::take(&mut cur_schema_keys),
                        prop_type: cur_prop_type.take(),
                        prop_multi: cur_prop_multi.take(),
                    });
                }
                let raw = t[stars..].trim_start();
                let (content_str, tags) = parse_heading_tags(raw);
                cur_level = stars;
                cur_content = content_str;
                cur_tags = tags;
                cur_id = None;
                cur_created_at = None;
                cur_properties = Vec::new();
                cur_schema_keys = Vec::new();
                cur_prop_type = None;
                cur_prop_multi = None;
                in_props = false;
                has_block = true;
                continue;
            }
        }

        if t == ":PROPERTIES:" {
            in_props = true;
        } else if t == ":END:" {
            in_props = false;
        } else if in_props {
            if let Some(v) = t.strip_prefix(":ID:") {
                cur_id = Some(v.trim().to_string());
            } else if let Some(v) = t.strip_prefix(":CREATED:") {
                cur_created_at = v.trim().parse::<i64>().ok();
            } else if let Some(v) = t.strip_prefix(":SCHEMA_KEYS:") {
                cur_schema_keys = v
                    .trim()
                    .split(',')
                    .map(|k| k.trim().to_string())
                    .filter(|k| !k.is_empty())
                    .collect();
            } else if let Some(v) = t.strip_prefix(":TYPE:") {
                cur_prop_type = Some(v.trim().to_string());
            } else if let Some(v) = t.strip_prefix(":MULTI:") {
                cur_prop_multi = Some(v.trim() == "true");
            } else if t.starts_with(':') {
                if let Some(rest) = t.strip_prefix(':') {
                    if let Some(colon) = rest.find(':') {
                        let key = &rest[..colon];
                        let value = rest[colon + 1..].trim();
                        if !key.is_empty() && !RESERVED_KEYS.contains(&key) {
                            cur_properties.push((key.to_string(), value.to_string()));
                        }
                    }
                }
            }
        }
    }

    if has_block {
        blocks.push(OrgBlock {
            level: cur_level,
            content: cur_content,
            id: cur_id,
            tags: cur_tags,
            created_at: cur_created_at,
            properties: cur_properties,
            schema_keys: cur_schema_keys,
            prop_type: cur_prop_type,
            prop_multi: cur_prop_multi,
        });
    }

    blocks
}
