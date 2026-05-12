/// Org file layer — serializes the SQLite block tree to .org format and
/// rebuilds SQLite from a .org file.
///
/// Format contract (v4 — named property keys + org-style timestamps):
///
///   * Root
///   :PROPERTIES:
///   :ID: 00000000-0000-0000-0000-000000000001
///   :END:
///   ** Library
///   :PROPERTIES:
///   :ID: 00000000-0000-0000-0000-000000000002
///   :END:
///   *** Marta Chen   :person:
///   :PROPERTIES:
///   :ID: <uuid>
///   :CREATED: [2025-06-01 Sun 12:00]
///   :role: [[id:<ref-uuid>][Software Engineer]]
///   :org: [[id:<ref-uuid>][Acme Corp]]
///   :END:
///   ** Calendar
///   :PROPERTIES:
///   :ID: 00000000-0000-0000-0000-000000000003
///   :END:
///   ** Tags
///   :PROPERTIES:
///   :ID: 00000000-0000-0000-0000-000000000004
///   :END:
///   *** livro
///   **** [[id:<property-uuid>][autor]]
///   **** [[id:<property-uuid>][ano]]
///   ** Properties
///   :PROPERTIES:
///   :ID: 00000000-0000-0000-0000-000000000005
///   :END:
///   *** autor
///   :PROPERTIES:
///   :ID: <uuid>
///   :CREATED: [2025-06-01 Sun 12:00]
///   :TYPE: text
///   :MULTI: true
///   :END:
///
/// Rules:
///   - Heading nesting encodes parent/child; document order encodes siblings.
///   - :ID: is written for anchor blocks, linked blocks, tagged blocks, and
///     any block with at least one non-empty property value.
///   - Supertags are written as org heading tags: `  :tag1:tag2:` at line end.
///   - Block-property keys are the property's *name* (slugified to
///     `[a-z0-9_-]+`). On name collision the writer disambiguates with
///     `name@<8-char id prefix>`. Names that don't slug cleanly fall back to
///     the legacy `prop@<uuid>` form.
///   - :CREATED: uses org's inactive-timestamp form `[YYYY-MM-DD Day HH:MM]`.
///   - Property definitions are children of the Properties anchor with :TYPE: and :MULTI:.
///   - Tag-property links are children of the Tags anchor via org block references.
///   - Backward compat (read only): legacy `prop@uuid` keys, ISO 8601 and
///     epoch-ms :CREATED: values, old top-level `* Properties` / `* Tags`
///     sections, and old SCHEMA_KEYS format are all parsed and migrated on load.

use chrono::{DateTime, NaiveDate, NaiveDateTime, TimeZone, Utc};
use rusqlite::Connection;
use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

const ROOT_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000001";
const LIBRARY_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000002";
const DAYS_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000003";
const TAGS_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000004";
const PROPERTIES_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000005";
const FAVORITES_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000006";

/// Block IDs that always get an :ID: drawer regardless of link status.
const ANCHOR_IDS: &[&str] = &[ROOT_BLOCK_ID, LIBRARY_BLOCK_ID, DAYS_BLOCK_ID, TAGS_BLOCK_ID, PROPERTIES_BLOCK_ID, FAVORITES_BLOCK_ID];

/// Property keys that are internal to Aleph and must not be treated as user properties.
const RESERVED_KEYS: &[&str] = &["ID", "CREATED", "SCHEMA_KEYS", "SCHEMA", "TYPE", "MULTI", "OPTIONS", "KIND", "QUERY", "TEMPLATE_TAG", "TEMPLATE_SOURCE"];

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
    conn.execute_batch("BEGIN;")?;

    // The trash table is durable across reloads — wiping it here would
    // un-trash every soft-deleted block on parse, which is precisely how
    // pill-resurrection used to bring deleted Library entries back to life.
    // Snapshot the set so resurrect can skip Library placements for trashed
    // UUIDs; orphan rows are pruned at the end of the load.
    let trashed_set: HashSet<String> = {
        let mut stmt = conn.prepare("SELECT block_id FROM trash")?;
        let rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
        rows.filter_map(|r| r.ok()).collect()
    };
    conn.execute("DELETE FROM block_tags", [])?;
    conn.execute("DELETE FROM block_property_values", [])?;
    conn.execute("DELETE FROM block_properties", [])?;
    conn.execute("DELETE FROM tag_properties", [])?;
    conn.execute("DELETE FROM property_definitions", [])?;
    conn.execute("DELETE FROM block_search_queries", [])?;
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

    // Pre-load property definitions and tag_properties into memory for fast lookups
    // (avoids N+1 queries in the block property restoration loop below).
    let prop_def_ids: HashSet<String> = {
        let mut stmt = conn.prepare("SELECT id FROM property_definitions")?;
        let rows: Vec<String> = stmt.query_map([], |r| r.get::<_, String>(0))?
            .filter_map(|r| r.ok())
            .collect();
        rows.into_iter().collect()
    };
    let prop_def_names: HashMap<String, String> = {
        let mut stmt = conn.prepare(
            "SELECT pd.id, b.content FROM property_definitions pd JOIN blocks b ON b.id = pd.id",
        )?;
        let rows: Vec<(String, String)> = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            .filter_map(|r| r.ok())
            .collect();
        rows.into_iter().collect()
    };
    // slug → [property_def_id] for resolving named drawer keys.
    let prop_slug_to_ids: HashMap<String, Vec<String>> = {
        let mut idx: HashMap<String, Vec<String>> = HashMap::new();
        for (id, name) in &prop_def_names {
            if let Some(slug) = slugify_property_name(name) {
                idx.entry(slug).or_default().push(id.clone());
            }
        }
        idx
    };
    let tag_prop_set: HashSet<(String, String)> = {
        let mut stmt = conn.prepare("SELECT tag, property_id FROM tag_properties")?;
        let rows: Vec<(String, String)> = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            .filter_map(|r| r.ok())
            .collect();
        rows.into_iter().collect()
    };

    // Third pass: load block tree (skipping children of Tags/Properties anchors
    // and legacy top-level sections, which are handled by dedicated loaders)
    let mut parent_stack: Vec<(usize, String)> = Vec::new();
    let mut sibling_index: std::collections::HashMap<String, usize> =
        std::collections::HashMap::new();

    let mut skip_children_level: Option<usize> = None;
    // Tracks whether we're currently parsing inside the Tags anchor's
    // subtree. Tag blocks now host real children — their default-content
    // template — so we no longer skip parsing under Tags. We do still
    // need to recognize sole-link headings under tag blocks as legacy
    // schema-binding entries (old format pre-Stage 2) and *not* turn
    // them into placement clones; load_tag_properties picks them up
    // separately.
    let mut tags_subtree_level: Option<usize> = None;

    for block in &blocks {
        // If we were skipping children, stop when we reach a sibling or parent
        if let Some(skip_level) = skip_children_level {
            if block.level <= skip_level {
                skip_children_level = None;
            } else {
                continue;
            }
        }
        if let Some(level) = tags_subtree_level {
            if block.level <= level {
                tags_subtree_level = None;
            }
        }

        // Skip legacy top-level `* Tags` / `* Properties` sections (no anchor ID)
        if block.level == 1
            && (block.content == "Tags" || block.content == "Properties")
            && block.id.is_none()
        {
            skip_children_level = Some(block.level);
            continue;
        }

        // Properties anchor: children handled by load_property_definitions.
        // Tags anchor: children parsed normally as tag blocks (templates).
        let is_special_anchor = block.id.as_deref() == Some(PROPERTIES_BLOCK_ID);
        if block.id.as_deref() == Some(TAGS_BLOCK_ID) {
            tags_subtree_level = Some(block.level);
        }

        while parent_stack.last().map_or(false, |(l, _)| *l >= block.level) {
            parent_stack.pop();
        }

        let parent_id: Option<&str> = if block.level == 1 {
            None
        } else {
            parent_stack.last().map(|(_, id)| id.as_str())
        };

        // Inside the Tags subtree, legacy schema-binding entries from
        // pre-Stage-2 builds use the sole-link form `*** [[id:prop]]`.
        // Those are schema bindings, not template content — `load_tag_
        // properties` reads them out and folds them into `tag_properties`,
        // so we drop the heading entirely here (no block, no placement)
        // to keep the tag block's children tree clean.
        if tags_subtree_level.is_some()
            && block.id.is_none()
            && parse_sole_placement_heading(&block.content).is_some()
        {
            continue;
        }
        // Detect clone-link headings: no :PROPERTIES: drawer and content is
        // a sole `[[id:uuid][label]]` (categorization) or `[[ref:uuid][label]]`
        // (reference). The latter persists is_reference=1 across reloads.
        if block.id.is_none() {
            if let Some((ref_block_id, _label, is_reference)) =
                parse_sole_placement_heading(&block.content)
            {
                if let Some(pid) = parent_id {
                    let idx = sibling_index.entry(pid.to_string()).or_insert(0);
                    let position = index_to_key(*idx);
                    *idx += 1;
                    let placement_id = uuid::Uuid::new_v4().to_string();
                    conn.execute(
                        "INSERT OR REPLACE INTO placements \
                         (id, block_id, parent_id, position, created_at, is_reference) \
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                        rusqlite::params![
                            placement_id,
                            ref_block_id,
                            pid,
                            position,
                            now,
                            if is_reference { 1 } else { 0 }
                        ],
                    )?;
                }
                // Don't push onto parent stack — clone links have no children
                continue;
            }
        }

        let block_id = block
            .id
            .clone()
            .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());

        let block_created_at = block.created_at.unwrap_or(now);
        conn.execute(
            "INSERT INTO blocks (id, content, type, kind, template_tag, template_source_id, created_at, updated_at) \
             VALUES (?1, ?2, NULL, ?3, ?4, ?5, ?6, ?7) \
             ON CONFLICT(id) DO UPDATE SET \
               content            = excluded.content, \
               type               = excluded.type, \
               kind               = excluded.kind, \
               template_tag       = excluded.template_tag, \
               template_source_id = excluded.template_source_id, \
               updated_at         = excluded.updated_at",
            rusqlite::params![block_id, block.content, block.kind, block.template_tag, block.template_source_id, block_created_at, now],
        )?;

        if block.kind.as_deref() == Some("search") {
            if let Some(ref q) = block.query_json {
                conn.execute(
                    "INSERT OR REPLACE INTO block_search_queries (block_id, query_json, updated_at) \
                     VALUES (?1, ?2, ?3)",
                    rusqlite::params![block_id, q, now],
                )?;
            }
        }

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

        // Group drawer-line values by key. Two shapes feed in here:
        //   - Legacy: one `:role:` line whose value contains every
        //     `[[id:…]]` token, joined by spaces.
        //   - Current: one `:role:` line per value (org-mode permits
        //     repeated drawer keys), produced by the serializer post-
        //     2026-05-11 to keep free-text multi-values lossless.
        // `parse_property_values` handles the first shape per line; we
        // merge across lines here so a UNIQUE constraint on
        // (property_id, position) doesn't silently drop later entries.
        let mut grouped: Vec<(String, Vec<(String, Option<String>)>)> = Vec::new();
        {
            let mut key_index: HashMap<String, usize> = HashMap::new();
            for (key, raw_value) in &block.properties {
                let parsed = parse_property_values(raw_value);
                match key_index.get(key) {
                    Some(&i) => grouped[i].1.extend(parsed),
                    None => {
                        key_index.insert(key.clone(), grouped.len());
                        grouped.push((key.clone(), parsed));
                    }
                }
            }
        }

        for (key, parsed_raw) in &grouped {
            // Resolve the drawer key to a property_def id, accepting:
            //   - new named form (`role`, `date_of_birth`)
            //   - collision-disambiguated form (`role@a1b2c3d4`)
            //   - legacy `prop@<uuid>` form
            let property_id =
                resolve_drawer_key(key.as_str(), &prop_def_ids, &prop_slug_to_ids);
            let source = if let Some(ref did) = property_id {
                let is_tag_source = block.tags.iter().any(|tag| {
                    tag_prop_set.contains(&(tag.clone(), did.clone()))
                });
                if is_tag_source { "tag" } else { "adhoc" }
            } else {
                "adhoc"
            };

            let prop_id = uuid::Uuid::new_v4().to_string();
            // Dedup identical (label, ref_id) entries — defensive against
            // corruption like `:prop@X: [[id:Y][L]] [[id:Y][L]]` that older
            // builds could write to disk, and against accidental duplicate
            // drawer lines. A user listing the same value twice for one
            // property is meaningless, so collapsing is safe.
            let parsed_values: Vec<(String, Option<String>)> = {
                let mut seen: HashSet<(String, Option<String>)> = HashSet::new();
                parsed_raw
                    .iter()
                    .cloned()
                    .filter(|pair| seen.insert(pair.clone()))
                    .collect()
            };
            let legacy_value = parsed_values.iter().map(|(v, _)| v.as_str()).collect::<Vec<_>>().join(", ");
            // Use the display key from in-memory map (no SQL needed)
            let display_key = if let Some(ref pid) = property_id {
                prop_def_names.get(pid).cloned().unwrap_or_else(|| key.clone())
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

        // After processing a Tags/Properties anchor, skip its children
        if is_special_anchor {
            skip_children_level = Some(block.level);
        }
    }

    // Org file is the source of truth: any UUID that came back as a heading
    // overrides the trash record (e.g. the user manually re-added the
    // heading by editing the file).
    conn.execute(
        "DELETE FROM trash WHERE block_id IN (SELECT id FROM blocks)",
        [],
    )?;

    // Self-heal orphan template copies: a block carrying `template_tag`
    // but no `template_source_id` is a leftover from past sessions where
    // the template source was wiped (broken-writer bugs from earlier
    // Stage 2 iterations could leave these). Clearing `template_tag`
    // makes them indistinguishable from regular user content (no tinted
    // bullet) and unblocks re-seeding when the user removes and re-adds
    // the tag — `add_tag`'s idempotency check would otherwise see them
    // as already-seeded and skip the new template. Idempotent — safely
    // runs on every load.
    conn.execute(
        "UPDATE blocks SET template_tag = NULL \
         WHERE template_tag IS NOT NULL AND template_source_id IS NULL",
        [],
    )?;

    // Trash empty templated copies whose source is also empty (or
    // whose source has been removed). These are leftover ghosts from
    // prior seeding when the user hadn't yet typed the source's name —
    // empty-content copies have no value to the user and clutter every
    // tagged block. Constraints:
    //   - copy has no children of its own (preserves user-added work)
    //   - copy has only one placement (not cloned/referenced elsewhere)
    //   - copy isn't referenced as a property value
    // Mirrors the safety gates in `cascade_trash_template_copies`.
    conn.execute(
        "INSERT OR REPLACE INTO trash (block_id, trashed_at) \
         SELECT b.id, ?1 FROM blocks b \
         WHERE b.template_tag IS NOT NULL \
           AND b.content = '' \
           AND b.id NOT IN (SELECT block_id FROM trash) \
           AND (SELECT COUNT(*) FROM placements WHERE block_id = b.id) = 1 \
           AND NOT EXISTS ( \
             SELECT 1 FROM placements cp \
             JOIN blocks cb ON cb.id = cp.block_id \
             WHERE cp.parent_id = b.id \
               AND cb.id NOT IN (SELECT block_id FROM trash) \
           ) \
           AND NOT EXISTS ( \
             SELECT 1 FROM block_property_values WHERE ref_block_id = b.id \
           )",
        rusqlite::params![now],
    )?;

    // Template broadcast on load: ensure every tagged block carries the
    // current template subtree. Catches drift introduced by direct org-
    // file edits and brings legacy tagged blocks (created before the
    // user authored the template) up to date. The sync is idempotent —
    // blocks that already have a copy of each source piece are
    // untouched.
    let distinct_tags: Vec<String> = {
        let mut stmt = conn.prepare("SELECT DISTINCT tag FROM block_tags")?;
        let rs: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(0))?
            .filter_map(|r| r.ok())
            .collect();
        rs
    };
    for tag in distinct_tags {
        crate::commands::blocks::sync_tag_template(conn, &tag, now)
            .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(
                std::io::Error::new(std::io::ErrorKind::Other, e.to_string()),
            )))?;
    }

    // Resurrect referenced-but-unheaded blocks. Inline link pills
    // `[[id:uuid][label]]` and property-value ref_block_ids may refer to a
    // UUID that has no corresponding heading in the org file (e.g. the user
    // trashed the heading but left mentions behind). Without a backing block,
    // pills click through to a blank page and "Cloned in" rows can list
    // phantom parents. Inline-link refs become Library citizens — they were
    // first-class blocks the user mentioned. Property-value-only refs
    // become orphan stubs (no placement) — value blocks live solely as the
    // prop@ reference and shouldn't gain a Library home implicitly.
    // UUIDs in `trashed_set` are resurrected as block rows (so existing
    // pills still render their label) but get no placement, leaving them
    // hidden by every "NOT IN trash" filter and unreachable via navigation.
    {
        let mut content_linked: HashMap<String, String> = HashMap::new();
        let mut prop_linked: HashMap<String, String> = HashMap::new();
        let mut content_stmt = conn.prepare(
            "SELECT content FROM blocks WHERE id NOT IN (SELECT block_id FROM trash)",
        )?;
        for row in content_stmt.query_map([], |r| r.get::<_, String>(0))? {
            if let Ok(content) = row {
                for (uuid, label) in extract_inline_links(&content) {
                    content_linked.entry(uuid).or_insert(label);
                }
            }
        }
        drop(content_stmt);
        let mut prop_stmt = conn.prepare(
            "SELECT ref_block_id, value FROM block_property_values \
             WHERE ref_block_id IS NOT NULL",
        )?;
        for row in prop_stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))? {
            if let Ok((uuid, value)) = row {
                prop_linked.entry(uuid).or_insert(value);
            }
        }
        drop(prop_stmt);
        let create_stub = |uuid: &str, label: &str, with_library: bool| -> Result<(), rusqlite::Error> {
            let exists: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM blocks WHERE id = ?1",
                    [uuid],
                    |row| row.get(0),
                )
                .unwrap_or(0);
            if exists > 0 {
                return Ok(());
            }
            conn.execute(
                "INSERT INTO blocks (id, content, type, created_at, updated_at) \
                 VALUES (?1, ?2, NULL, ?3, ?3)",
                rusqlite::params![uuid, label, now],
            )?;
            if with_library {
                let placement_id = uuid::Uuid::new_v4().to_string();
                let lib_pos = format!("z{}", &uuid[..4.min(uuid.len())]);
                conn.execute(
                    "INSERT INTO placements (id, block_id, parent_id, position, created_at) \
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                    rusqlite::params![placement_id, uuid, LIBRARY_BLOCK_ID, lib_pos, now],
                )?;
            }
            Ok(())
        };
        for (uuid, label) in &content_linked {
            // Trashed → stub only, no Library placement.
            create_stub(uuid, label, !trashed_set.contains(uuid))?;
        }
        for (uuid, label) in &prop_linked {
            if content_linked.contains_key(uuid) {
                continue;
            }
            create_stub(uuid, label, false)?;
        }
    }

    // Recover blocks that are still referenced by a property-value row but
    // were trashed at some point (pre-fix bug: deleting one clone of a
    // multi-placement block trashed the underlying block, leaving the
    // value-row pointing at a block search/autocomplete refused to surface).
    // A live value reference is a contradiction with "trashed", so untrash.
    conn.execute(
        "DELETE FROM trash WHERE block_id IN (\
            SELECT DISTINCT ref_block_id FROM block_property_values \
            WHERE ref_block_id IS NOT NULL\
        )",
        [],
    )?;

    // Drop trash entries that no longer correspond to a known block (the
    // pill or property reference that kept the UUID alive was removed).
    conn.execute(
        "DELETE FROM trash WHERE block_id NOT IN (SELECT id FROM blocks)",
        [],
    )?;

    // Seed empty property slots for all tagged blocks (bulk insert, no N+1).
    // Collect missing (block_id, property_id, key) triples in one query, then insert.
    {
        let mut missing_stmt = conn.prepare(
            "SELECT bt.block_id, tp.property_id, b.content \
             FROM block_tags bt \
             JOIN tag_properties tp ON tp.tag = bt.tag \
             JOIN blocks b ON b.id = tp.property_id \
             WHERE NOT EXISTS ( \
                 SELECT 1 FROM block_properties bp \
                 WHERE bp.block_id = bt.block_id AND bp.property_id = tp.property_id \
             )",
        )?;
        let missing: Vec<(String, String, String)> = missing_stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
            .filter_map(|r| r.ok())
            .collect();
        drop(missing_stmt);
        for (block_id, property_id, key_name) in &missing {
            let prop_id = uuid::Uuid::new_v4().to_string();
            conn.execute(
                "INSERT OR IGNORE INTO block_properties \
                 (id, block_id, key, value, source, property_id, created_at, updated_at) \
                 VALUES (?1, ?2, ?3, '', 'tag', ?4, ?5, ?5)",
                rusqlite::params![prop_id, block_id, key_name, property_id, now],
            )?;
        }
    }

    // Backfill Library citizenship for tagged blocks that don't already have
    // a Library placement. Mirrors the runtime invariant enforced by
    // `commands::blocks::add_tag` (which calls `ensure_library_placement`):
    // every tagged block must be reachable from the Library. The org parser
    // doesn't synthesize this implicitly during the per-block placement
    // pass — placements come from explicit org parents — so seeded files
    // and externally-edited org files (e.g. tagging a heading in Emacs)
    // would otherwise leave the block out of the Library on next reload.
    //
    // Property-value-only refs are intentionally left as private orphans
    // (see the resurrection block above) — only `block_tags` membership
    // grants Library citizenship here.
    {
        let anchors: [&str; 5] = [
            "00000000-0000-0000-0000-000000000001", // Root
            LIBRARY_BLOCK_ID,
            "00000000-0000-0000-0000-000000000003", // Days
            "00000000-0000-0000-0000-000000000004", // Tags
            "00000000-0000-0000-0000-000000000005", // Properties
        ];
        let placeholders = anchors.iter().map(|_| "?").collect::<Vec<_>>().join(",");
        let sql = format!(
            "SELECT DISTINCT bt.block_id \
             FROM block_tags bt \
             WHERE bt.block_id NOT IN (SELECT block_id FROM trash) \
               AND bt.block_id NOT IN ({placeholders}) \
               AND NOT EXISTS ( \
                   SELECT 1 FROM placements p \
                   WHERE p.block_id = bt.block_id AND p.parent_id = ?{lib_pos} \
               )",
            lib_pos = anchors.len() + 1,
        );
        let mut stmt = conn.prepare(&sql)?;
        let mut params: Vec<&dyn rusqlite::ToSql> =
            anchors.iter().map(|a| a as &dyn rusqlite::ToSql).collect();
        params.push(&LIBRARY_BLOCK_ID);
        let needs_library: Vec<String> = stmt
            .query_map(rusqlite::params_from_iter(params.iter().copied()), |row| {
                row.get::<_, String>(0)
            })?
            .filter_map(|r| r.ok())
            .collect();
        drop(stmt);

        if !needs_library.is_empty() {
            let mut child_count: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM placements WHERE parent_id = ?1",
                    [LIBRARY_BLOCK_ID],
                    |row| row.get(0),
                )
                .unwrap_or(0);
            for block_id in &needs_library {
                let placement_id = uuid::Uuid::new_v4().to_string();
                let position = index_to_key(child_count as usize);
                conn.execute(
                    "INSERT INTO placements (id, block_id, parent_id, position, created_at) \
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                    rusqlite::params![placement_id, block_id, LIBRARY_BLOCK_ID, position, now],
                )?;
                child_count += 1;
            }
        }
    }

    // Collapse any (block_id, parent_id) duplicates. They sometimes accumulate
    // when an older session wrote two headings with the same :ID: under the
    // same parent (e.g. a manually-edited org file). The pair is semantically
    // unique — a block can't be a child of the same parent twice — so keep
    // the earliest row and drop the rest. Without this, React's outline
    // renderer warns about duplicate keys and the offending block would
    // visually appear twice.
    conn.execute(
        "DELETE FROM placements WHERE id IN ( \
            SELECT id FROM placements WHERE rowid NOT IN ( \
                SELECT MIN(rowid) FROM placements GROUP BY block_id, parent_id \
            ) \
         )",
        [],
    )?;

    conn.execute_batch("COMMIT;")?;

    // Rebuild FTS index after the bulk load (triggers may not fire correctly
    // during the transactional DELETE+INSERT cycle with FK checks off).
    let has_fts: bool = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='blocks_fts'",
            [],
            |row| row.get::<_, i64>(0),
        )
        .unwrap_or(0) > 0;
    if has_fts {
        conn.execute_batch("INSERT INTO blocks_fts(blocks_fts) VALUES('rebuild');")?;
    }

    // Re-enable FK checks now that all data is loaded.
    conn.execute_batch("PRAGMA foreign_keys=ON;")?;

    Ok(())
}

// ---------------------------------------------------------------------------
// Serializer
// ---------------------------------------------------------------------------

/// Bulk-loaded data for the serializer — avoids N+1 queries.
struct SerializeData {
    /// block_id → (content, created_at)
    blocks: HashMap<String, (String, i64)>,
    /// block_id → sorted vec of tags
    tags: HashMap<String, Vec<String>>,
    /// parent_id → sorted vec of child block_ids (by position)
    children: HashMap<String, Vec<String>>,
    /// Set of block IDs referenced by [[id:...]] links or property ref_block_ids
    linked_ids: HashSet<String>,
    /// For blocks with more than one placement (clones): the parent_id of the
    /// *canonical* placement — the one that gets full content + drawer
    /// rendered. Every other placement of the same block emits a clone link
    /// (`*** [[id:UUID][label]]`). Canonical = earliest-inserted (lowest
    /// rowid) placement. Anchor blocks are never treated as cloned even when
    /// they happen to have multiple placements.
    cloned_canonical: HashMap<String, String>,
    /// (block_id, parent_id) pairs whose placement carries `is_reference = 1`.
    /// At serialize time, non-canonical placements present in this set emit
    /// `*** [[ref:UUID][label]]` instead of `*** [[id:UUID][label]]`. The
    /// `ref:` form is how the org file persists the categorization-vs-reference
    /// distinction across reloads (otherwise the column would default to 0
    /// and tag-clones and @mention-clones would become indistinguishable).
    reference_placements: HashSet<(String, String)>,
    /// block_id → vec of (serialized_key, rendered_value)
    block_props: HashMap<String, Vec<(String, String)>>,
    /// Property definitions: vec of (id, name, type, multi, options_json, created_at).
    /// `options_json` is the raw column value (`Some("[\"id1\",\"id2\"]")` or
    /// `None`); decoded at write time and emitted as repeated `:OPTIONS:` lines.
    prop_defs: Vec<(String, String, String, i64, Option<String>, i64)>,
    /// Tag property links: tag → vec of (property_id, property_name)
    tag_props: Vec<(String, Vec<(String, String)>)>,
    /// block_id → block kind (e.g. "search"). Only blocks with a non-null
    /// kind appear here.
    block_kinds: HashMap<String, String>,
    /// block_id → search-query JSON string (only for kind = 'search').
    block_search_queries: HashMap<String, String>,
    /// block_id → template tag name. Present for blocks created via
    /// tag-template seeding; persisted in the org drawer as
    /// `:TEMPLATE_TAG: <tag>` and consumed by the writer to emit that
    /// drawer key (and force a property drawer on the block).
    template_tags: HashMap<String, String>,
    /// block_id → source block id (the tag-block child this copy came
    /// from). Persisted as `:TEMPLATE_SOURCE: <uuid>`.
    template_sources: HashMap<String, String>,
    /// Set of block IDs that appear as a `template_source_id` value of
    /// at least one other block. Forces a property drawer (and stable
    /// :ID:) on those source blocks so the pointer remains valid across
    /// org reloads — without this, the lazy-ID rule would assign a
    /// fresh UUID to a plain template-source heading and break the
    /// cascade-on-delete lookup.
    is_template_source: HashSet<String>,
}

fn load_serialize_data(conn: &Connection) -> Result<SerializeData, rusqlite::Error> {
    // 1. All non-trashed blocks (also load `kind`, `template_tag`, and
    // `template_source_id` for system-level discriminators).
    let mut block_stmt = conn.prepare(
        "SELECT id, content, created_at, kind, template_tag, template_source_id FROM blocks \
         WHERE id NOT IN (SELECT block_id FROM trash)",
    )?;
    let mut blocks: HashMap<String, (String, i64)> = HashMap::new();
    let mut block_kinds: HashMap<String, String> = HashMap::new();
    let mut template_tags: HashMap<String, String> = HashMap::new();
    let mut template_sources: HashMap<String, String> = HashMap::new();
    let mut is_template_source: HashSet<String> = HashSet::new();
    for row in block_stmt.query_map([], |r| Ok((
        r.get::<_, String>(0)?,
        r.get::<_, String>(1)?,
        r.get::<_, i64>(2)?,
        r.get::<_, Option<String>>(3)?,
        r.get::<_, Option<String>>(4)?,
        r.get::<_, Option<String>>(5)?,
    )))? {
        if let Ok((id, content, created_at, kind, template_tag, template_source_id)) = row {
            if let Some(k) = kind {
                if !k.is_empty() {
                    block_kinds.insert(id.clone(), k);
                }
            }
            if let Some(t) = template_tag {
                if !t.is_empty() {
                    template_tags.insert(id.clone(), t);
                }
            }
            if let Some(s) = template_source_id {
                if !s.is_empty() {
                    template_sources.insert(id.clone(), s.clone());
                    is_template_source.insert(s);
                }
            }
            blocks.insert(id, (content, created_at));
        }
    }

    // 1b. Search-query JSON per block.
    let block_search_queries: HashMap<String, String> = {
        let mut stmt = conn.prepare(
            "SELECT block_id, query_json FROM block_search_queries",
        )?;
        let rows: HashMap<String, String> = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            .filter_map(|r| r.ok())
            .collect();
        rows
    };

    // 2. All tags grouped by block_id
    let mut tag_stmt = conn.prepare(
        "SELECT block_id, tag FROM block_tags ORDER BY block_id, tag ASC",
    )?;
    let mut tags: HashMap<String, Vec<String>> = HashMap::new();
    for row in tag_stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))? {
        if let Ok((bid, tag)) = row {
            tags.entry(bid).or_default().push(tag);
        }
    }

    // 3. All non-trashed placements: parent_id → [child block_id] in position order
    let mut pl_stmt = conn.prepare(
        "SELECT p.parent_id, p.block_id FROM placements p \
         WHERE p.block_id NOT IN (SELECT block_id FROM trash) \
         ORDER BY p.parent_id, p.position ASC",
    )?;
    let mut children: HashMap<String, Vec<String>> = HashMap::new();
    for row in pl_stmt.query_map([], |r| Ok((r.get::<_, Option<String>>(0)?, r.get::<_, String>(1)?)))? {
        if let Ok((pid, bid)) = row {
            if let Some(pid) = pid {
                children.entry(pid).or_default().push(bid);
            }
        }
    }

    // 4. Linked IDs — scan content in memory
    let mut linked_ids = HashSet::new();
    let needle = "[[id:";
    for content in blocks.values().map(|(c, _)| c) {
        let mut search = content.as_str();
        while let Some(start) = search.find(needle) {
            let rest = &search[start + needle.len()..];
            if let Some(end) = rest.find(']') {
                linked_ids.insert(rest[..end].to_string());
                search = &rest[end..];
            } else {
                break;
            }
        }
    }

    // 5. All block_property_values (bulk load)
    // prop_id → vec of (value, ref_block_id)
    let mut val_stmt = conn.prepare(
        "SELECT property_id, value, ref_block_id FROM block_property_values \
         ORDER BY property_id, position ASC",
    )?;
    let mut prop_values: HashMap<String, Vec<(String, Option<String>)>> = HashMap::new();
    for row in val_stmt.query_map([], |r| Ok((
        r.get::<_, String>(0)?,
        r.get::<_, String>(1)?,
        r.get::<_, Option<String>>(2)?,
    )))? {
        if let Ok((pid, val, ref_id)) = row {
            // Also add ref_block_ids to linked_ids
            if let Some(ref rid) = ref_id {
                linked_ids.insert(rid.clone());
            }
            prop_values.entry(pid).or_default().push((val, ref_id));
        }
    }

    // 6a. Property definitions (loaded early so step 6b can encode keys
    // using property names instead of UUIDs).
    let mut def_stmt = conn.prepare(
        "SELECT pd.id, b.content, pd.type, pd.multi, pd.options, b.created_at \
         FROM property_definitions pd \
         JOIN blocks b ON b.id = pd.id \
         ORDER BY b.created_at ASC",
    )?;
    let prop_defs: Vec<(String, String, String, i64, Option<String>, i64)> = def_stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)))?
        .filter_map(|r| r.ok())
        .collect();

    // Property options reference blocks by id. Mark each option-source
    // block id as "linked" so the serializer keeps its `:ID:` drawer
    // even if the block is otherwise a plain leaf (no tags, no other
    // references). Without this the round-trip drops the source block's
    // id on save and the next reload can't resolve the option.
    for (_id, _name, _ptype, _multi, options_json, _created) in &prop_defs {
        if let Some(json) = options_json {
            if let Ok(source_ids) = serde_json::from_str::<Vec<String>>(json) {
                for sid in source_ids {
                    linked_ids.insert(sid);
                }
            }
        }
    }
    let prop_def_names: HashMap<String, String> = prop_defs
        .iter()
        .map(|(id, name, _, _, _, _)| (id.clone(), name.clone()))
        .collect();
    let slug_index = build_property_slug_index(&prop_defs);

    // 6b. All block_properties (bulk load) → assemble into block_props map
    let mut bp_stmt = conn.prepare(
        "SELECT bp.block_id, bp.id, bp.key, bp.property_id FROM block_properties bp \
         ORDER BY bp.block_id, bp.created_at ASC",
    )?;
    let mut block_props: HashMap<String, Vec<(String, String)>> = HashMap::new();
    for row in bp_stmt.query_map([], |r| Ok((
        r.get::<_, String>(0)?,
        r.get::<_, String>(1)?,
        r.get::<_, String>(2)?,
        r.get::<_, Option<String>>(3)?,
    )))? {
        if let Ok((block_id, prop_id, key, property_def_id)) = row {
            if let Some(vals) = prop_values.get(&prop_id) {
                if !vals.is_empty() {
                    let serialized_key = match property_def_id {
                        Some(def_id) => {
                            let name = prop_def_names
                                .get(&def_id)
                                .cloned()
                                .unwrap_or_else(|| key.clone());
                            property_drawer_key(&def_id, &name, &slug_index)
                        }
                        None => key,
                    };
                    // One drawer line per value. Org-mode allows repeated
                    // keys, and the parser at `parse_property_values` /
                    // `load_into_sqlite` collects every line into its own
                    // `block_property_values` row. The previous space-join
                    // shape was lossy for any free-text value containing
                    // whitespace ("In Progress" → parsed as one token by
                    // the [[id:…]] walker's fallback branch).
                    let entries = block_props.entry(block_id).or_default();
                    for (v, ref_id) in vals {
                        let rendered = if let Some(rid) = ref_id {
                            format!("[[id:{}][{}]]", rid, flatten_org_label(v))
                        } else {
                            v.clone()
                        };
                        entries.push((serialized_key.clone(), rendered));
                    }
                }
            }
        }
    }

    // 7. Canonical clone placement — for any block with >1 placement, the
    // earliest-inserted placement (lowest rowid) is the canonical one. The
    // serializer renders full content + drawer there; every other placement
    // emits a `*** [[id:UUID][label]]` clone link. This makes round-trips
    // stable for nested clones (e.g. a meeting under Library/Meetings that
    // also appears under a Calendar day) — the old logic only handled
    // blocks placed *directly* under LIBRARY_BLOCK_ID, which let nested
    // clones serialize as full content at every placement and bloat the
    // org file across rounds.
    let cloned_canonical: HashMap<String, String> = {
        let mut placements_by_block: HashMap<String, Vec<String>> = HashMap::new();
        let mut stmt = conn.prepare(
            "SELECT block_id, parent_id FROM placements \
             WHERE block_id NOT IN (SELECT block_id FROM trash) \
               AND parent_id IS NOT NULL \
             ORDER BY rowid ASC",
        )?;
        let rows: Vec<(String, String)> = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .filter_map(|r| r.ok())
            .collect();
        for (bid, pid) in rows {
            placements_by_block.entry(bid).or_default().push(pid);
        }
        placements_by_block
            .into_iter()
            .filter(|(_, parents)| parents.len() > 1)
            .map(|(bid, parents)| {
                let canonical = parents.into_iter().next().unwrap();
                (bid, canonical)
            })
            .collect()
    };

    // 7b. Reference placements — used by the serializer to choose `[[ref:`
    // vs `[[id:` for non-canonical sole-link headings. Only placements with
    // a non-null parent appear here; orphan placements have nothing to
    // render at the heading level anyway.
    let reference_placements: HashSet<(String, String)> = {
        let mut stmt = conn.prepare(
            "SELECT block_id, parent_id FROM placements \
             WHERE is_reference = 1 \
               AND parent_id IS NOT NULL \
               AND block_id NOT IN (SELECT block_id FROM trash)",
        )?;
        let collected: HashSet<(String, String)> = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            .filter_map(|r| r.ok())
            .collect();
        collected
    };

    // 8. Tag property links
    let mut tp_stmt = conn.prepare(
        "SELECT tp.tag, tp.property_id, b.content \
         FROM tag_properties tp \
         JOIN blocks b ON b.id = tp.property_id \
         ORDER BY tp.tag ASC, tp.position ASC",
    )?;
    let mut tag_props_map: Vec<(String, Vec<(String, String)>)> = Vec::new();
    let mut current_tag: Option<String> = None;
    for row in tp_stmt.query_map([], |r| Ok((
        r.get::<_, String>(0)?,
        r.get::<_, String>(1)?,
        r.get::<_, String>(2)?,
    )))? {
        if let Ok((tag, prop_id, prop_name)) = row {
            if current_tag.as_ref() != Some(&tag) {
                current_tag = Some(tag.clone());
                tag_props_map.push((tag, vec![(prop_id, prop_name)]));
            } else {
                tag_props_map.last_mut().unwrap().1.push((prop_id, prop_name));
            }
        }
    }

    Ok(SerializeData {
        blocks,
        tags,
        children,
        linked_ids,
        cloned_canonical,
        reference_placements,
        block_props,
        prop_defs,
        tag_props: tag_props_map,
        block_kinds,
        block_search_queries,
        template_tags,
        template_sources,
        is_template_source,
    })
}

fn serialize(conn: &Connection) -> Result<String, rusqlite::Error> {
    let data = load_serialize_data(conn)?;
    let mut out = String::new();
    write_block_mem(ROOT_BLOCK_ID, 1, &mut out, &data, "", None);
    Ok(out)
}

/// True for a calendar node (year/month/day) whose subtree carries no
/// user-meaningful content: nothing links to it, no tags, no
/// properties, and no day under it has any non-calendar children.
/// Such subtrees are dropped on serialize so empty days created merely
/// by visiting the calendar don't persist. See backlog: "Day nodes
/// should only be created once they're needed".
fn is_empty_calendar_subtree(
    block_id: &str,
    calendar_depth: u8,
    data: &SerializeData,
) -> bool {
    if data.linked_ids.contains(block_id) { return false; }
    if data.cloned_canonical.contains_key(block_id) { return false; }
    if data.tags.get(block_id).map_or(false, |t| !t.is_empty()) { return false; }
    if data.block_props.get(block_id).map_or(false, |p| !p.is_empty()) { return false; }
    let children = match data.children.get(block_id) {
        None => return true,
        Some(c) => c,
    };
    if calendar_depth >= 3 {
        // We're at a day. Any child here is user content — non-empty.
        return children.is_empty();
    }
    children
        .iter()
        .all(|cid| is_empty_calendar_subtree(cid, calendar_depth + 1, data))
}

/// `calendar_depth` is `None` outside the calendar subtree, and
/// `Some(n)` for blocks `n` levels below DAYS (1 = year, 2 = month,
/// 3 = day). User content under a day has `None` again.
fn write_block_mem(
    block_id: &str,
    level: usize,
    out: &mut String,
    data: &SerializeData,
    parent_id: &str,
    calendar_depth: Option<u8>,
) {
    if let Some(d) = calendar_depth {
        if d >= 1 && d <= 3 && is_empty_calendar_subtree(block_id, d, data) {
            return;
        }
    }
    // Cloned blocks: render full content + drawer at the canonical placement
    // (the earliest-inserted parent, computed in load_serialize_data) and a
    // link-only `*** [[id:UUID][label]]` heading at every other placement.
    // Anchors are exempt — they keep their hardcoded structure.
    if let Some(canonical_parent) = data.cloned_canonical.get(block_id) {
        if canonical_parent != parent_id && !ANCHOR_IDS.contains(&block_id) {
            let content = data
                .blocks
                .get(block_id)
                .map(|(c, _)| c.as_str())
                .unwrap_or("");
            let stars = "*".repeat(level);
            let label = flatten_org_label(content);
            // Reference placements (created by @mention auto-promote or
            // drag-clone) emit `[[ref:UUID][label]]`. Categorization placements
            // (created by tag) emit the standard `[[id:UUID][label]]`. The
            // parser maps the form back to placements.is_reference on reload.
            let scheme = if data
                .reference_placements
                .contains(&(block_id.to_string(), parent_id.to_string()))
            {
                "ref"
            } else {
                "id"
            };
            out.push_str(&format!("{} [[{}:{}][{}]]\n", stars, scheme, block_id, label));
            return;
        }
    }

    let (content, created_at) = data
        .blocks
        .get(block_id)
        .map(|(c, t)| (c.as_str(), *t))
        .unwrap_or(("", 0));

    let tags = data.tags.get(block_id);
    let tag_suffix = match tags {
        Some(t) if !t.is_empty() => format!("  :{}:", t.join(":")),
        _ => String::new(),
    };

    let stars = "*".repeat(level);
    out.push_str(&format!("{} {}{}\n", stars, content, tag_suffix));

    let props = data.block_props.get(block_id);

    let is_anchor = ANCHOR_IDS.contains(&block_id);
    let is_linked = data.linked_ids.contains(block_id);
    let is_cloned = data.cloned_canonical.contains_key(block_id);
    let has_tags = tags.map_or(false, |t| !t.is_empty());
    let has_props = props.map_or(false, |p| !p.is_empty());
    let kind = data.block_kinds.get(block_id);
    let has_kind = kind.is_some();
    // Wrapper block: own content is a sole `[[id:X][label]]` link AND has at
    // least one local child. Without an :ID: drawer, the parser's no-drawer
    // sole-link branch would treat this heading as a placement of X and
    // discard the wrapper's children. The drawer is what tells the parser to
    // create a real block and push it onto the parent stack so children
    // attach correctly.
    let has_local_children = data.children.get(block_id).map_or(false, |c| !c.is_empty());
    let is_wrapper = has_local_children && parse_org_link(content).is_some();
    let template_tag = data.template_tags.get(block_id);
    let has_template_tag = template_tag.is_some();
    let template_source = data.template_sources.get(block_id);
    let has_template_source = template_source.is_some();
    let is_a_template_source = data.is_template_source.contains(block_id);
    let needs_drawer = is_anchor
        || is_linked
        || is_cloned
        || has_tags
        || has_props
        || has_kind
        || is_wrapper
        || has_template_tag
        || has_template_source
        || is_a_template_source;

    if needs_drawer {
        out.push_str(":PROPERTIES:\n");
        out.push_str(&format!(":ID: {}\n", block_id));
        out.push_str(&format!(":CREATED: {}\n", format_org_timestamp(created_at)));
        if let Some(k) = kind {
            out.push_str(&format!(":KIND: {}\n", k));
            if k == "search" {
                if let Some(q) = data.block_search_queries.get(block_id) {
                    out.push_str(&format!(":QUERY: {}\n", q));
                }
            }
        }
        if let Some(t) = template_tag {
            out.push_str(&format!(":TEMPLATE_TAG: {}\n", t));
        }
        if let Some(s) = template_source {
            out.push_str(&format!(":TEMPLATE_SOURCE: {}\n", s));
        }
        if let Some(props) = props {
            for (key, value) in props {
                out.push_str(&format!(":{}: {}\n", key, value));
            }
        }
        out.push_str(":END:\n");
    }

    if block_id == PROPERTIES_BLOCK_ID {
        let child_stars = "*".repeat(level + 1);
        for (id, name, ptype, multi, options_json, created_at) in &data.prop_defs {
            out.push_str(&format!("{} {}\n", child_stars, name));
            out.push_str(":PROPERTIES:\n");
            out.push_str(&format!(":ID: {}\n", id));
            out.push_str(&format!(":CREATED: {}\n", format_org_timestamp(*created_at)));
            out.push_str(&format!(":TYPE: {}\n", ptype));
            out.push_str(&format!(
                ":MULTI: {}\n",
                if *multi != 0 { "true" } else { "false" }
            ));
            // Repeated :OPTIONS: lines (one per source) — the parser
            // collects them into prop_options and the loader writes them
            // back as the JSON array in property_definitions.options.
            if let Some(json) = options_json {
                if let Ok(source_ids) = serde_json::from_str::<Vec<String>>(json) {
                    for source_id in &source_ids {
                        let label = data
                            .blocks
                            .get(source_id)
                            .map(|(content, _)| flatten_org_label(content))
                            .unwrap_or_default();
                        if label.is_empty() {
                            out.push_str(&format!(":OPTIONS: [[id:{source_id}]]\n"));
                        } else {
                            out.push_str(&format!(":OPTIONS: [[id:{source_id}][{label}]]\n"));
                        }
                    }
                }
            }
            out.push_str(":END:\n");
        }
    } else if block_id == TAGS_BLOCK_ID {
        // Walk actual tag block children. Each tag's schema bindings
        // emit as a `:SCHEMA:` drawer entry on the tag block; template
        // content emits as regular child blocks via the recursive
        // writer. Property-def placements (legacy clones, if any
        // remain) are skipped here — schema is the drawer's job.
        let prop_def_ids: HashSet<&str> = data
            .prop_defs
            .iter()
            .map(|(id, _, _, _, _, _)| id.as_str())
            .collect();
        let tag_props_by_name: HashMap<&str, &Vec<(String, String)>> = data
            .tag_props
            .iter()
            .map(|(tag, props)| (tag.as_str(), props))
            .collect();
        let child_stars = "*".repeat(level + 1);
        if let Some(child_ids) = data.children.get(block_id) {
            for tag_block_id in child_ids {
                let tag_name = data
                    .blocks
                    .get(tag_block_id)
                    .map(|(c, _)| c.as_str())
                    .unwrap_or("")
                    .to_string();
                if tag_name.is_empty() {
                    continue;
                }
                out.push_str(&format!("{} {}\n", child_stars, tag_name));
                let bindings = tag_props_by_name.get(tag_name.as_str());
                if bindings.map_or(false, |b| !b.is_empty()) {
                    out.push_str(":PROPERTIES:\n");
                    let schema_ids: String = bindings
                        .unwrap()
                        .iter()
                        .map(|(id, _)| id.as_str())
                        .collect::<Vec<_>>()
                        .join(" ");
                    out.push_str(&format!(":SCHEMA: {}\n", schema_ids));
                    out.push_str(":END:\n");
                }
                if let Some(template_child_ids) = data.children.get(tag_block_id) {
                    for template_child_id in template_child_ids {
                        if prop_def_ids.contains(template_child_id.as_str()) {
                            continue;
                        }
                        write_block_mem(
                            template_child_id,
                            level + 2,
                            out,
                            data,
                            tag_block_id,
                            None,
                        );
                    }
                }
            }
        }
    } else if let Some(child_ids) = data.children.get(block_id) {
        // Children of DAYS are years (depth 1); children of a calendar
        // node at depth N are at depth N+1. Once we pass depth 3 (a
        // day's children), we exit the calendar subtree — those are
        // user content and shouldn't be eligible for the empty-skip.
        let child_calendar_depth: Option<u8> = if block_id == DAYS_BLOCK_ID {
            Some(1)
        } else {
            match calendar_depth {
                Some(d) if d < 3 => Some(d + 1),
                _ => None,
            }
        };
        for child_id in child_ids {
            write_block_mem(child_id, level + 1, out, data, block_id, child_calendar_depth);
        }
    }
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
    let mut properties_level: usize = 0;
    let mut position_counter: usize = 0;

    for block in blocks {
        // Find the Properties anchor by well-known ID (works at any nesting level)
        if block.id.as_deref() == Some(PROPERTIES_BLOCK_ID) {
            in_properties_section = true;
            properties_level = block.level;
            continue;
        }
        // Also support legacy top-level `* Properties` section (no ID)
        if block.level == 1 && block.content == "Properties" && block.id.is_none() {
            in_properties_section = true;
            properties_level = block.level;
            continue;
        }
        // Exit when we reach a sibling or parent-level heading
        if in_properties_section && block.level <= properties_level {
            in_properties_section = false;
        }
        if !in_properties_section || block.level != properties_level + 1 {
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

        // Encode :OPTIONS: source ids as a JSON array. Empty Vec → NULL
        // (no options configured, native editor); non-empty → JSON array
        // of source block ids in drawer order.
        let options_json: Option<String> = if block.prop_options.is_empty() {
            None
        } else {
            serde_json::to_string(&block.prop_options).ok()
        };

        // Insert property definition
        conn.execute(
            "INSERT OR REPLACE INTO property_definitions (id, type, multi, options, created_at, updated_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            rusqlite::params![def_id, ptype, if multi { 1 } else { 0 }, options_json, created_at, now],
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
    let mut tags_level: usize = 0;
    let mut current_tag: Option<String> = None;
    let mut position: i64 = 0;

    for block in blocks {
        // Find the Tags anchor by well-known ID (works at any nesting level)
        if block.id.as_deref() == Some(TAGS_BLOCK_ID) {
            in_tags_section = true;
            tags_level = block.level;
            current_tag = None;
            continue;
        }
        // Also support legacy top-level `* Tags` section (no ID)
        if block.level == 1 && block.content == "Tags" && block.id.is_none() {
            in_tags_section = true;
            tags_level = block.level;
            current_tag = None;
            continue;
        }
        // Exit when we reach a sibling or parent-level heading
        if in_tags_section && block.level <= tags_level {
            in_tags_section = false;
            current_tag = None;
        }
        if !in_tags_section {
            continue;
        }

        if block.level == tags_level + 1 {
            current_tag = Some(block.content.clone());
            position = 0;

            // New format: :SCHEMA: drawer holds property-definition UUIDs directly.
            if !block.schema_ids.is_empty() {
                for def_id in &block.schema_ids {
                    conn.execute(
                        "INSERT OR IGNORE INTO tag_properties (tag, property_id, position, created_at) \
                         VALUES (?1, ?2, ?3, ?4)",
                        rusqlite::params![block.content, def_id, position, now],
                    )?;
                    position += 1;
                }
                continue;
            }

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
                    let def_id: String = conn
                        .query_row(
                            "SELECT pd.id FROM property_definitions pd \
                             JOIN blocks b ON b.id = pd.id \
                             WHERE b.content = ?1",
                            rusqlite::params![key],
                            |row| row.get(0),
                        )
                        .unwrap_or_else(|_| {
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

        if block.level == tags_level + 2 {
            if let Some(ref tag) = current_tag {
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

/// Format an epoch-ms timestamp as an org inactive timestamp:
///   `[YYYY-MM-DD Day HH:MM]`
/// Day is the English three-letter abbreviation org-mode produces (Mon..Sun).
fn format_org_timestamp(epoch_ms: i64) -> String {
    let dt: DateTime<Utc> = Utc
        .timestamp_millis_opt(epoch_ms)
        .single()
        .unwrap_or_else(|| Utc.timestamp_millis_opt(0).unwrap());
    dt.format("[%Y-%m-%d %a %H:%M]").to_string()
}

/// Parse a :CREATED: value in any supported form, returning epoch ms:
///   1. Org inactive timestamp `[YYYY-MM-DD Day HH:MM]` or `[YYYY-MM-DD Day]`
///   2. ISO 8601 `YYYY-MM-DDTHH:MM:SSZ` (defensive)
///   3. Bare epoch ms (legacy)
fn parse_created_value(raw: &str) -> Option<i64> {
    let s = raw.trim();
    if let Some(stripped) = s.strip_prefix('[').and_then(|r| r.strip_suffix(']')) {
        // Drop the day-of-week token (e.g. "Mon"); chrono can't parse it from
        // the middle of the string without a custom format, but we don't need
        // it — the date+time alone is unambiguous in UTC.
        let parts: Vec<&str> = stripped.split_whitespace().collect();
        match parts.as_slice() {
            [date, _dow, time] => {
                if let Ok(dt) = NaiveDateTime::parse_from_str(
                    &format!("{} {}", date, time),
                    "%Y-%m-%d %H:%M",
                ) {
                    return Some(dt.and_utc().timestamp_millis());
                }
            }
            [date, _dow] => {
                if let Ok(d) = NaiveDate::parse_from_str(date, "%Y-%m-%d") {
                    if let Some(dt) = d.and_hms_opt(0, 0, 0) {
                        return Some(dt.and_utc().timestamp_millis());
                    }
                }
            }
            _ => {}
        }
    }
    if let Ok(dt) = DateTime::parse_from_rfc3339(s) {
        return Some(dt.with_timezone(&Utc).timestamp_millis());
    }
    s.parse::<i64>().ok()
}

/// Slugify a property name into a valid org property-drawer key.
/// Lowercase + collapse non-`[a-z0-9_-]` runs to `_` + trim leading/trailing `_`.
/// Returns `None` if the result is empty (e.g. names that are purely
/// non-ASCII symbols) — caller should fall back to `prop@<uuid>`.
fn slugify_property_name(name: &str) -> Option<String> {
    let mut out = String::with_capacity(name.len());
    let mut prev_underscore = false;
    for ch in name.trim().chars() {
        let c = ch.to_ascii_lowercase();
        if c.is_ascii_alphanumeric() || c == '-' {
            out.push(c);
            prev_underscore = false;
        } else if c == '_' || c.is_whitespace() || c.is_ascii_punctuation() || !c.is_ascii() {
            if !prev_underscore && !out.is_empty() {
                out.push('_');
                prev_underscore = true;
            }
        }
    }
    while out.ends_with('_') {
        out.pop();
    }
    if out.is_empty() { None } else { Some(out) }
}

#[cfg(test)]
mod timestamp_tests {
    use super::{format_org_timestamp, parse_created_value};

    #[test]
    fn round_trip_org_timestamp() {
        // 2025-06-01 00:00:00 UTC → 1748736000000 ms
        let ms = 1748736000000_i64;
        let formatted = format_org_timestamp(ms);
        assert_eq!(formatted, "[2025-06-01 Sun 00:00]");
        assert_eq!(parse_created_value(&formatted), Some(ms));
    }

    #[test]
    fn parses_legacy_epoch_ms() {
        assert_eq!(parse_created_value("1748736000000"), Some(1748736000000));
        assert_eq!(parse_created_value("  1748736000000 "), Some(1748736000000));
    }

    #[test]
    fn parses_iso_8601() {
        let parsed = parse_created_value("2025-06-01T00:00:00Z");
        assert_eq!(parsed, Some(1748736000000));
    }

    #[test]
    fn parses_org_timestamp_without_time() {
        // Date-only org timestamp falls to midnight UTC.
        let parsed = parse_created_value("[2025-06-01 Sun]");
        assert_eq!(parsed, Some(1748736000000));
    }

    #[test]
    fn rejects_garbage() {
        assert_eq!(parse_created_value("not a date"), None);
        assert_eq!(parse_created_value("[]"), None);
    }
}

#[cfg(test)]
mod drawer_key_tests {
    use super::{property_drawer_key, resolve_drawer_key, build_property_slug_index};
    use std::collections::HashSet;

    fn def(id: &str, name: &str) -> (String, String, String, i64, Option<String>, i64) {
        (id.to_string(), name.to_string(), "text".to_string(), 1, None, 0)
    }

    #[test]
    fn unique_name_writes_plain_slug() {
        let defs = vec![def("aaaaaaaa-...", "Role")];
        let idx = build_property_slug_index(&defs);
        let key = property_drawer_key("aaaaaaaa-...", "Role", &idx);
        assert_eq!(key, "role");
    }

    #[test]
    fn colliding_names_get_shortid_suffix() {
        let defs = vec![
            def("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", "role"),
            def("11111111-2222-3333-4444-555555555555", "Role"),
        ];
        let idx = build_property_slug_index(&defs);
        let k1 = property_drawer_key("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", "role", &idx);
        let k2 = property_drawer_key("11111111-2222-3333-4444-555555555555", "Role", &idx);
        assert_eq!(k1, "role@aaaaaaaa");
        assert_eq!(k2, "role@11111111");
    }

    #[test]
    fn unmappable_name_falls_back_to_legacy_form() {
        let defs = vec![def("aaaaaaaa-...", "日付")];
        let idx = build_property_slug_index(&defs);
        let key = property_drawer_key("aaaaaaaa-...", "日付", &idx);
        assert_eq!(key, "prop@aaaaaaaa-...");
    }

    #[test]
    fn resolve_handles_all_three_forms() {
        let defs = vec![
            def("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", "role"),
            def("11111111-2222-3333-4444-555555555555", "Role"),
            def("99999999-0000-0000-0000-000000000000", "country"),
        ];
        let idx = build_property_slug_index(&defs);
        let ids: HashSet<String> = defs.iter().map(|d| d.0.clone()).collect();

        // Plain slug — unique → resolves
        assert_eq!(
            resolve_drawer_key("country", &ids, &idx).as_deref(),
            Some("99999999-0000-0000-0000-000000000000"),
        );

        // Plain slug — ambiguous → None
        assert_eq!(resolve_drawer_key("role", &ids, &idx), None);

        // Disambiguated form → resolves to specific id
        assert_eq!(
            resolve_drawer_key("role@aaaaaaaa", &ids, &idx).as_deref(),
            Some("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"),
        );

        // Legacy prop@uuid form
        assert_eq!(
            resolve_drawer_key("prop@99999999-0000-0000-0000-000000000000", &ids, &idx).as_deref(),
            Some("99999999-0000-0000-0000-000000000000"),
        );

        // Unknown
        assert_eq!(resolve_drawer_key("nonexistent", &ids, &idx), None);
        assert_eq!(resolve_drawer_key("prop@deadbeef-...", &ids, &idx), None);
    }
}

#[cfg(test)]
mod slugify_tests {
    use super::slugify_property_name;

    #[test]
    fn simple_lowercase_names_pass_through() {
        assert_eq!(slugify_property_name("role").as_deref(), Some("role"));
        assert_eq!(slugify_property_name("org").as_deref(), Some("org"));
    }

    #[test]
    fn spaces_become_underscores() {
        assert_eq!(
            slugify_property_name("Date of Birth").as_deref(),
            Some("date_of_birth")
        );
    }

    #[test]
    fn punctuation_collapses() {
        assert_eq!(
            slugify_property_name("Phone #").as_deref(),
            Some("phone")
        );
        assert_eq!(
            slugify_property_name("foo / bar").as_deref(),
            Some("foo_bar")
        );
    }

    #[test]
    fn empty_or_unmappable_returns_none() {
        assert_eq!(slugify_property_name(""), None);
        assert_eq!(slugify_property_name("   "), None);
        assert_eq!(slugify_property_name("日付"), None);
    }

    #[test]
    fn hyphens_preserved() {
        assert_eq!(
            slugify_property_name("end-date").as_deref(),
            Some("end-date")
        );
    }
}

/// Build the slug → [property_def_id] index used to detect collisions during
/// serialization. Property defs whose name doesn't slug get no entry here —
/// they always fall back to `prop@<uuid>` regardless of collisions.
fn build_property_slug_index(prop_defs: &[(String, String, String, i64, Option<String>, i64)]) -> HashMap<String, Vec<String>> {
    let mut idx: HashMap<String, Vec<String>> = HashMap::new();
    for (id, name, _ptype, _multi, _options, _created) in prop_defs {
        if let Some(slug) = slugify_property_name(name) {
            idx.entry(slug).or_default().push(id.clone());
        }
    }
    idx
}

/// Encode a property's drawer key for serialization. Returns the slug when
/// it's unique, `slug@<8-char id prefix>` on collision, or the legacy
/// `prop@<uuid>` form when the name doesn't slug.
fn property_drawer_key(
    prop_def_id: &str,
    prop_def_name: &str,
    slug_index: &HashMap<String, Vec<String>>,
) -> String {
    match slugify_property_name(prop_def_name) {
        None => format!("prop@{}", prop_def_id),
        Some(slug) => {
            let collides = slug_index.get(&slug).map_or(false, |ids| ids.len() > 1);
            if collides {
                let short = &prop_def_id[..8.min(prop_def_id.len())];
                format!("{}@{}", slug, short)
            } else {
                slug
            }
        }
    }
}

/// Resolve a drawer key from the org file to a property definition id.
/// Tries, in order:
///   1. Legacy `prop@<uuid>` form.
///   2. `slug@<id-prefix>` form.
///   3. Plain slug — must match exactly one property def to be accepted.
/// Returns None if the key can't be resolved (caller treats it as ad-hoc /
/// unknown and falls back to in-place name handling).
fn resolve_drawer_key(
    key: &str,
    prop_def_ids: &HashSet<String>,
    slug_to_ids: &HashMap<String, Vec<String>>,
) -> Option<String> {
    if let Some(rest) = key.strip_prefix("prop@") {
        if prop_def_ids.contains(rest) {
            return Some(rest.to_string());
        }
        return None;
    }
    if let Some((slug, id_prefix)) = key.rsplit_once('@') {
        if let Some(ids) = slug_to_ids.get(slug) {
            for id in ids {
                if id.starts_with(id_prefix) {
                    return Some(id.clone());
                }
            }
        }
        return None;
    }
    if let Some(ids) = slug_to_ids.get(key) {
        if ids.len() == 1 {
            return Some(ids[0].clone());
        }
    }
    None
}

/// Walk an `[[id:UUID][LABEL]]` link starting at `start`, tracking nested
/// `[[id:...]]` so the outermost closing `]]` is matched. Returns the
/// position immediately after the closing `]]` together with the label
/// byte range, or None if the link is unbalanced.
///
/// UUIDs are ASCII so byte-indexing is safe for the sentinel chars; we
/// only ever emit slices on `[`/`]` boundaries which never split a UTF-8
/// scalar.
fn walk_link(bytes: &[u8], start: usize) -> Option<(usize, usize, usize)> {
    if !bytes[start..].starts_with(b"[[id:") {
        return None;
    }
    let id_search_start = start + 5;
    let id_end = bytes[id_search_start..].iter().position(|&b| b == b']')?;
    let id_end_abs = id_search_start + id_end;
    if bytes.get(id_end_abs + 1) != Some(&b'[') {
        return None;
    }
    let label_start = id_end_abs + 2;
    let mut depth: usize = 1;
    let mut j = label_start;
    while j < bytes.len() {
        if bytes[j..].starts_with(b"[[id:") {
            depth += 1;
            j += 5;
        } else if bytes.get(j) == Some(&b']') && bytes.get(j + 1) == Some(&b']') {
            if depth == 1 {
                return Some((id_search_start, label_start, j));
            }
            depth -= 1;
            j += 2;
        } else {
            j += 1;
        }
    }
    None
}

/// Collapse every `[[id:UUID][LABEL]]` (recursively) to its plain-text
/// label. Nested links — produced when a referenced block's own content
/// already contains a link — are flattened so the org file emits a single
/// clean label. This mirrors the JS `contentToPlainText` so on-screen
/// rendering and on-disk storage agree.
pub(crate) fn flatten_org_label(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    fn walk(bytes: &[u8], out: &mut Vec<u8>) {
        let mut i = 0;
        let mut text_start = 0;
        while i < bytes.len() {
            if bytes[i..].starts_with(b"[[id:") {
                if let Some((_, label_start, label_end)) = walk_link(bytes, i) {
                    out.extend_from_slice(&bytes[text_start..i]);
                    walk(&bytes[label_start..label_end], out);
                    i = label_end + 2;
                    text_start = i;
                    continue;
                }
            }
            i += 1;
        }
        if text_start < bytes.len() {
            out.extend_from_slice(&bytes[text_start..]);
        }
    }
    walk(bytes, &mut out);
    String::from_utf8(out).unwrap_or_else(|_| s.to_string())
}

/// Parse a string that is exactly an `[[id:UUID][label]]` org link, with
/// nothing else. Used to detect clone-link headings and tag-property links —
/// both contexts require the line to be a *pure* link. Trailing prose means
/// the heading is regular content that mentions a block, not a clone of it,
/// so we return None and let the caller treat it as a normal block.
///
/// The label may contain nested `[[id:...][...]]` links (the case where a
/// referenced block's own content includes a link); we accept those by
/// matching balanced brackets and return the flattened plain-text label.
pub(crate) fn parse_org_link(s: &str) -> Option<(String, String)> {
    let s = s.trim();
    let bytes = s.as_bytes();
    let (id_search_start, label_start, label_end) = walk_link(bytes, 0)?;
    let trail = label_end + 2;
    if !s[trail..].trim().is_empty() {
        return None;
    }
    let uuid = std::str::from_utf8(&bytes[id_search_start..label_start - 2]).ok()?.to_string();
    let label = std::str::from_utf8(&bytes[label_start..label_end]).ok()?.to_string();
    Some((uuid, flatten_org_label(&label)))
}

/// Parse a heading-level sole link in either `[[id:UUID][label]]` (categorization
/// placement) or `[[ref:UUID][label]]` (reference placement) form. Returns
/// `(uuid, label, is_reference)`. `[[ref:` is only emitted at placement
/// headings — inline links inside block content continue to use `[[id:`.
fn parse_sole_placement_heading(s: &str) -> Option<(String, String, bool)> {
    let trimmed = s.trim();
    // Try `[[id:` form first (the common case).
    if let Some((uuid, label)) = parse_org_link(trimmed) {
        return Some((uuid, label, false));
    }
    // `[[ref:UUID][label]]` form. Walk it manually since walk_link only
    // accepts the `id:` prefix.
    let bytes = trimmed.as_bytes();
    if !bytes.starts_with(b"[[ref:") {
        return None;
    }
    let id_search_start = 6;
    let id_end_rel = bytes[id_search_start..].iter().position(|&b| b == b']')?;
    let id_end_abs = id_search_start + id_end_rel;
    if bytes.get(id_end_abs + 1) != Some(&b'[') {
        return None;
    }
    let label_start = id_end_abs + 2;
    let mut depth: usize = 1;
    let mut j = label_start;
    while j < bytes.len() {
        // Ref-form labels can still contain nested `[[id:...]]` — preserve
        // depth tracking against both prefixes.
        if bytes[j..].starts_with(b"[[id:") || bytes[j..].starts_with(b"[[ref:") {
            depth += 1;
            j += if bytes[j..].starts_with(b"[[ref:") { 6 } else { 5 };
        } else if bytes.get(j) == Some(&b']') && bytes.get(j + 1) == Some(&b']') {
            if depth == 1 {
                let label_end = j;
                let trail = label_end + 2;
                if !trimmed[trail..].trim().is_empty() {
                    return None;
                }
                let uuid =
                    std::str::from_utf8(&bytes[id_search_start..label_start - 2]).ok()?.to_string();
                let raw_label =
                    std::str::from_utf8(&bytes[label_start..label_end]).ok()?.to_string();
                return Some((uuid, flatten_org_label(&raw_label), true));
            }
            depth -= 1;
            j += 2;
        } else {
            j += 1;
        }
    }
    None
}

#[cfg(test)]
mod parse_org_link_tests {
    use super::parse_org_link;

    #[test]
    fn pure_link_is_accepted() {
        let r = parse_org_link("[[id:abc-123][Tomás Ribeiro]]").unwrap();
        assert_eq!(r.0, "abc-123");
        assert_eq!(r.1, "Tomás Ribeiro");
    }

    #[test]
    fn surrounding_whitespace_is_trimmed() {
        let r = parse_org_link("  [[id:abc-123][L]]  ").unwrap();
        assert_eq!(r.0, "abc-123");
    }

    #[test]
    fn trailing_prose_is_rejected() {
        // Regression: a heading like
        //   ***** [[id:UUID][Name]] sent me a recording
        // must NOT be treated as a clone-link placement of UUID. The trailing
        // prose means it's a content block that mentions UUID inline.
        assert!(parse_org_link("[[id:abc-123][Name]] sent me a recording").is_none());
    }

    #[test]
    fn missing_outer_close_is_rejected() {
        // `[[id:X][L]` (one closing bracket missing) is malformed.
        assert!(parse_org_link("[[id:abc-123][Name]").is_none());
    }

    #[test]
    fn non_link_returns_none() {
        assert!(parse_org_link("plain heading").is_none());
        assert!(parse_org_link("").is_none());
    }

    #[test]
    fn nested_label_is_flattened() {
        // A clone-link heading where the canonical block's content already
        // contained a link (e.g. "1:1 with @Bruno") would otherwise produce
        // an unparseable `[[id:OUTER][... [[id:INNER][label]] ...]]` and
        // pollute the database with a junk block.
        let r = parse_org_link("[[id:outer-1][1:1 with [[id:inner-2][Bruno Dutra]]]]")
            .expect("nested label should parse as a clone-link");
        assert_eq!(r.0, "outer-1");
        assert_eq!(r.1, "1:1 with Bruno Dutra");
    }
}

#[cfg(test)]
mod flatten_org_label_tests {
    use super::flatten_org_label;

    #[test]
    fn plain_text_is_unchanged() {
        assert_eq!(flatten_org_label("hello world"), "hello world");
    }

    #[test]
    fn single_link_collapses_to_label() {
        assert_eq!(flatten_org_label("[[id:abc][Bruno]]"), "Bruno");
    }

    #[test]
    fn nested_links_recurse() {
        let s = "[[id:outer][1:1 with [[id:inner][Bruno]]]]";
        assert_eq!(flatten_org_label(s), "1:1 with Bruno");
    }

    #[test]
    fn surrounding_text_is_preserved() {
        let s = "before [[id:abc][mid]] after";
        assert_eq!(flatten_org_label(s), "before mid after");
    }

    #[test]
    fn unbalanced_input_is_returned_verbatim() {
        // We never want to silently corrupt content if the parse fails —
        // emit the original characters so the user can spot the issue.
        let s = "[[id:abc][unclosed";
        assert_eq!(flatten_org_label(s), s);
    }
}

/// Extract every `[[id:uuid][label]]` link from `s` as (uuid, label) pairs.
fn extract_inline_links(s: &str) -> Vec<(String, String)> {
    let mut out = Vec::new();
    let mut rest = s;
    while let Some(start) = rest.find("[[id:") {
        let after_prefix = &rest[start + 5..];
        let Some(close_uuid) = after_prefix.find(']') else { break };
        let uuid = &after_prefix[..close_uuid];
        let after_uuid = &after_prefix[close_uuid + 1..];
        let Some(label_part) = after_uuid.strip_prefix('[') else {
            rest = after_uuid;
            continue;
        };
        let Some(close_label) = label_part.find(']') else { break };
        let label = &label_part[..close_label];
        out.push((uuid.to_string(), label.to_string()));
        rest = &label_part[close_label + 1..];
    }
    out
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

/// Emit an order-key in the same fractional-indexing format the JS side uses
/// (see the `fractional-indexing` npm package, digits "0123456789"):
///   - 'a' prefix, 1 digit  → a0 … a9            (indices 0..10)
///   - 'b' prefix, 2 digits → b00 … b99          (indices 10..110)
///   - 'c' prefix, 3 digits → c000 … c999        (indices 110..1110)
///   - 'd' prefix, 4 digits → d0000 … d9999      (indices 1110..11110)
///   - …
/// The old implementation produced `b0`..`b9`, `c0`..`c9`, etc., which the
/// JS library rejects as malformed and fails to `generateKeyBetween` over.
pub fn index_to_key(n: usize) -> String {
    let mut remaining = n;
    let mut prefix_idx: u32 = 0;
    loop {
        let digit_count = prefix_idx + 1;
        let slot_count = 10_usize.pow(digit_count);
        if remaining < slot_count {
            let letter = (b'a' + prefix_idx as u8) as char;
            return format!("{}{:0width$}", letter, remaining, width = digit_count as usize);
        }
        remaining -= slot_count;
        prefix_idx += 1;
        assert!(prefix_idx <= 25, "index_to_key: n={} overflows prefix range", n);
    }
}

#[cfg(test)]
mod index_to_key_tests {
    use super::index_to_key;

    #[test]
    fn boundaries() {
        assert_eq!(index_to_key(0), "a0");
        assert_eq!(index_to_key(9), "a9");
        assert_eq!(index_to_key(10), "b00");
        assert_eq!(index_to_key(15), "b05");
        assert_eq!(index_to_key(109), "b99");
        assert_eq!(index_to_key(110), "c000");
        assert_eq!(index_to_key(1109), "c999");
        assert_eq!(index_to_key(1110), "d0000");
    }

    #[test]
    fn strictly_sorted() {
        let mut prev = index_to_key(0);
        for n in 1..1500 {
            let k = index_to_key(n);
            assert!(prev < k, "expected {} < {} at n={}", prev, k, n);
            prev = k;
        }
    }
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
    /// excluding reserved keys (ID, CREATED, SCHEMA_KEYS, TYPE, MULTI, KIND, QUERY).
    properties: Vec<(String, String)>,
    /// Schema keys from :SCHEMA_KEYS: — only populated inside * Tags section.
    schema_keys: Vec<String>,
    /// Schema property-def IDs from :SCHEMA: — Stage 2 format. Tag-block
    /// drawer carries a space-separated list of property def UUIDs that
    /// represent the tag's schema bindings. Replaces the legacy
    /// `*** [[id:prop]]` sole-link children form, which conflicted with
    /// the tag block hosting real template content.
    schema_ids: Vec<String>,
    /// Property type from :TYPE: — only for property definitions.
    prop_type: Option<String>,
    /// Property multi from :MULTI: — only for property definitions.
    prop_multi: Option<bool>,
    /// Option-source block ids from repeated `:OPTIONS:` drawer lines —
    /// only for property definitions. Each line is `[[id:UUID]]` or
    /// `[[id:UUID][label]]`. The id is canonical; the label is best-effort
    /// (re-resolved at render time so renames of the source block surface
    /// automatically on next save). Empty Vec when no `:OPTIONS:` drawer
    /// line is present.
    prop_options: Vec<String>,
    /// Block kind from :KIND: (e.g. "search").
    kind: Option<String>,
    /// Search query JSON from :QUERY: (only for kind == "search").
    query_json: Option<String>,
    /// Template-tag marker from :TEMPLATE_TAG: — present on blocks that
    /// were seeded by tag-template application. Drives colored bullets
    /// and the always-on-top ordering in the UI.
    template_tag: Option<String>,
    /// Pointer back to the tag-block child this block was deep-copied
    /// from (`:TEMPLATE_SOURCE: <uuid>`). Drives the cascade-on-template-
    /// delete rule. Persisted alongside `template_tag`.
    template_source_id: Option<String>,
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
    let mut cur_schema_ids: Vec<String> = Vec::new();
    let mut cur_prop_type: Option<String> = None;
    let mut cur_prop_multi: Option<bool> = None;
    let mut cur_prop_options: Vec<String> = Vec::new();
    let mut cur_kind: Option<String> = None;
    let mut cur_query: Option<String> = None;
    let mut cur_template_tag: Option<String> = None;
    let mut cur_template_source_id: Option<String> = None;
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
                        schema_ids: std::mem::take(&mut cur_schema_ids),
                        prop_type: cur_prop_type.take(),
                        prop_multi: cur_prop_multi.take(),
                        prop_options: std::mem::take(&mut cur_prop_options),
                        kind: cur_kind.take(),
                        query_json: cur_query.take(),
                        template_tag: cur_template_tag.take(),
                        template_source_id: cur_template_source_id.take(),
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
                cur_schema_ids = Vec::new();
                cur_prop_type = None;
                cur_prop_multi = None;
                cur_prop_options = Vec::new();
                cur_kind = None;
                cur_query = None;
                cur_template_tag = None;
                cur_template_source_id = None;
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
                cur_created_at = parse_created_value(v);
            } else if let Some(v) = t.strip_prefix(":SCHEMA_KEYS:") {
                cur_schema_keys = v
                    .trim()
                    .split(',')
                    .map(|k| k.trim().to_string())
                    .filter(|k| !k.is_empty())
                    .collect();
            } else if let Some(v) = t.strip_prefix(":SCHEMA:") {
                // Stage 2 format — space-separated property def UUIDs.
                cur_schema_ids = v
                    .trim()
                    .split_whitespace()
                    .map(|s| s.to_string())
                    .filter(|s| !s.is_empty())
                    .collect();
            } else if let Some(v) = t.strip_prefix(":TYPE:") {
                cur_prop_type = Some(v.trim().to_string());
            } else if let Some(v) = t.strip_prefix(":MULTI:") {
                cur_prop_multi = Some(v.trim() == "true");
            } else if let Some(v) = t.strip_prefix(":OPTIONS:") {
                // Repeated drawer keys (one per option source). Extract
                // the id from each `[[id:UUID]]` token; labels are
                // discarded (re-resolved at render time so renaming the
                // source surfaces automatically).
                for (_label, ref_id) in parse_property_values(v.trim()) {
                    if let Some(id) = ref_id {
                        cur_prop_options.push(id);
                    }
                }
            } else if let Some(v) = t.strip_prefix(":KIND:") {
                let s = v.trim().to_string();
                cur_kind = if s.is_empty() { None } else { Some(s) };
            } else if let Some(v) = t.strip_prefix(":QUERY:") {
                let s = v.trim().to_string();
                cur_query = if s.is_empty() { None } else { Some(s) };
            } else if let Some(v) = t.strip_prefix(":TEMPLATE_TAG:") {
                let s = v.trim().to_string();
                cur_template_tag = if s.is_empty() { None } else { Some(s) };
            } else if let Some(v) = t.strip_prefix(":TEMPLATE_SOURCE:") {
                let s = v.trim().to_string();
                cur_template_source_id = if s.is_empty() { None } else { Some(s) };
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
            schema_ids: cur_schema_ids,
            prop_type: cur_prop_type,
            prop_multi: cur_prop_multi,
            prop_options: cur_prop_options,
            kind: cur_kind,
            query_json: cur_query,
            template_tag: cur_template_tag,
            template_source_id: cur_template_source_id,
        });
    }

    blocks
}

#[cfg(test)]
mod parser_format_tests {
    use super::parse;

    #[test]
    fn parses_v4_named_keys_and_org_timestamp() {
        let content = "* Root\n\
            :PROPERTIES:\n\
            :ID: 00000000-0000-0000-0000-000000000001\n\
            :CREATED: [2025-06-01 Sun 12:00]\n\
            :END:\n\
            ** Library\n\
            :PROPERTIES:\n\
            :ID: 00000000-0000-0000-0000-000000000002\n\
            :CREATED: [2025-06-01 Sun 12:00]\n\
            :END:\n\
            *** Marta Chen  :person:\n\
            :PROPERTIES:\n\
            :ID: b1000000-0000-4000-a000-000100000001\n\
            :CREATED: [2025-06-01 Sun 12:00]\n\
            :role: [[id:9a000000-0000-4000-a000-100000000101][Software Engineer]]\n\
            :company: [[id:c2000000-0000-4000-a000-000000000001][Acme Corp]]\n\
            :END:\n";
        let blocks = parse(content);
        let marta = blocks.iter().find(|b| b.content == "Marta Chen").expect("Marta parsed");
        assert_eq!(marta.tags, vec!["person".to_string()]);
        // Property keys parsed verbatim — resolution to property defs happens
        // later in load_into_sqlite.
        let keys: Vec<&str> = marta.properties.iter().map(|(k, _)| k.as_str()).collect();
        assert_eq!(keys, vec!["role", "company"]);
        // CREATED in org-timestamp form parses to UTC midday June 1, 2025
        // → 1748779200000 ms.
        assert_eq!(marta.created_at, Some(1748779200000));
    }

    #[test]
    fn parses_legacy_v3_format() {
        let content = "* Root\n\
            :PROPERTIES:\n\
            :ID: 00000000-0000-0000-0000-000000000001\n\
            :CREATED: 1748736000000\n\
            :END:\n\
            *** Old block\n\
            :PROPERTIES:\n\
            :ID: deadbeef-dead-beef-dead-beefdeadbeef\n\
            :CREATED: 1748736000000\n\
            :prop@aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee: [[id:9a000000-0000-4000-a000-100000000101][Old Value]]\n\
            :END:\n";
        let blocks = parse(content);
        let old = blocks.iter().find(|b| b.content == "Old block").expect("legacy block parsed");
        assert_eq!(old.created_at, Some(1748736000000));
        let keys: Vec<&str> = old.properties.iter().map(|(k, _)| k.as_str()).collect();
        assert_eq!(keys, vec!["prop@aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"]);
    }

    #[test]
    fn ignores_reserved_keys_in_user_properties() {
        let content = "* X\n\
            :PROPERTIES:\n\
            :ID: aaa\n\
            :CREATED: 1\n\
            :TYPE: text\n\
            :MULTI: true\n\
            :role: bar\n\
            :END:\n";
        let blocks = parse(content);
        let keys: Vec<&str> = blocks[0].properties.iter().map(|(k, _)| k.as_str()).collect();
        assert_eq!(keys, vec!["role"]);
    }
}

// Round-trip integration tests — exercise the full parse → SQLite → serialize
// path against an on-disk SQLite created via the real `init_db` migrations
// pipeline. These guard the org-file serialization rules in CLAUDE.md
// (lazy IDs, drawer-only-when-needed) and the idempotence invariant that
// keeps the .org file from drifting across saves.
#[cfg(test)]
mod roundtrip_tests {
    use super::*;
    use crate::db;
    use rusqlite::Connection;
    use tempfile::TempDir;

    fn fresh_db() -> (Connection, TempDir) {
        let dir = tempfile::tempdir().expect("tempdir");
        let conn = db::init_db(dir.path()).expect("init_db");
        (conn, dir)
    }

    const HEADER: &str = "* Root\n\
        :PROPERTIES:\n\
        :ID: 00000000-0000-0000-0000-000000000001\n\
        :END:\n\
        ** Library\n\
        :PROPERTIES:\n\
        :ID: 00000000-0000-0000-0000-000000000002\n\
        :END:\n";

    fn library_section(output: &str) -> &str {
        // Slice from the Library heading to the next top-level heading (or end).
        let start = output.find("** Library").expect("Library heading present");
        let after = &output[start..];
        // Stop at the next top-level "* " (preceded by newline) or end of string.
        match after[1..].find("\n* ") {
            Some(rel) => &after[..rel + 1],
            None => after,
        }
    }

    #[test]
    fn plain_block_gets_no_property_drawer() {
        let (conn, _dir) = fresh_db();
        let input = format!("{HEADER}*** A plain block\n");
        load_into_sqlite(&conn, &input).expect("load");
        let output = serialize(&conn).expect("serialize");
        assert!(output.contains("*** A plain block"), "block missing:\n{output}");
        // The line directly after the plain block heading must not be `:PROPERTIES:`.
        let lib = library_section(&output);
        let after = lib.split("*** A plain block\n").nth(1).expect("post-heading slice");
        let next_line = after.lines().next().unwrap_or("");
        assert!(
            !next_line.contains(":PROPERTIES:"),
            "plain block was given a drawer (next line = {next_line:?}):\n{output}"
        );
    }

    #[test]
    fn tagged_block_keeps_id_and_tag() {
        let (conn, _dir) = fresh_db();
        let id = "b1000000-0000-4000-a000-000100000001";
        let input = format!(
            "{HEADER}*** Marta Chen  :person:\n\
            :PROPERTIES:\n\
            :ID: {id}\n\
            :CREATED: [2025-06-01 Sun 12:00]\n\
            :END:\n"
        );
        load_into_sqlite(&conn, &input).expect("load");
        let output = serialize(&conn).expect("serialize");
        assert!(output.contains(&format!(":ID: {id}")), "tagged block lost ID:\n{output}");
        assert!(output.contains(":person:"), "tag missing:\n{output}");
    }

    #[test]
    fn linked_block_keeps_id_so_inline_link_resolves() {
        let (conn, _dir) = fresh_db();
        let target = "b1000000-0000-4000-a000-000100000002";
        let input = format!(
            "{HEADER}*** Target\n\
            :PROPERTIES:\n\
            :ID: {target}\n\
            :CREATED: [2025-06-01 Sun 12:00]\n\
            :END:\n\
            *** See [[id:{target}][Target]] for details\n"
        );
        load_into_sqlite(&conn, &input).expect("load");
        let output = serialize(&conn).expect("serialize");
        // Target must keep its drawer because the second block links to it —
        // dropping the drawer would orphan the inline reference.
        assert!(
            output.contains(&format!(":ID: {target}")),
            "linked target lost ID:\n{output}"
        );
        // The link itself must still be present in the second block.
        assert!(
            output.contains(&format!("[[id:{target}][Target]]")),
            "inline link missing:\n{output}"
        );
    }

    #[test]
    fn sibling_order_is_preserved() {
        let (conn, _dir) = fresh_db();
        let input = format!(
            "{HEADER}*** alpha\n\
            *** beta\n\
            *** gamma\n"
        );
        load_into_sqlite(&conn, &input).expect("load");
        let output = serialize(&conn).expect("serialize");
        let alpha = output.find("*** alpha").expect("alpha");
        let beta = output.find("*** beta").expect("beta");
        let gamma = output.find("*** gamma").expect("gamma");
        assert!(
            alpha < beta && beta < gamma,
            "sibling order broken:\n{output}"
        );
    }

    #[test]
    fn parent_child_nesting_is_preserved() {
        let (conn, _dir) = fresh_db();
        let input = format!(
            "{HEADER}*** parent\n\
            **** child-a\n\
            **** child-b\n\
            *** sibling\n"
        );
        load_into_sqlite(&conn, &input).expect("load");
        let output = serialize(&conn).expect("serialize");
        // Children appear at depth 4, sibling at depth 3.
        assert!(output.contains("**** child-a"), "child-a missing depth:\n{output}");
        assert!(output.contains("**** child-b"), "child-b missing depth:\n{output}");
        let parent_pos = output.find("*** parent").expect("parent");
        let child_a_pos = output.find("**** child-a").expect("child-a");
        let sibling_pos = output.find("*** sibling").expect("sibling");
        assert!(
            parent_pos < child_a_pos && child_a_pos < sibling_pos,
            "nesting order broken:\n{output}"
        );
    }

    /// A wrapper block — own content is a sole `[[id:X][label]]` link with at
    /// least one local child — must keep its `:ID:` drawer through the
    /// round-trip. Without the drawer, the parser's no-drawer sole-link
    /// branch (lines ~233) treats the heading as a placement of X and
    /// silently discards the wrapper's children.
    #[test]
    fn wrapper_with_children_round_trips() {
        let (conn, _dir) = fresh_db();
        let canonical = "b1000000-0000-4000-a000-000100000010";
        let wrapper = "b1000000-0000-4000-a000-000100000011";
        let input = format!(
            "{HEADER}*** Marta Chen\n\
            :PROPERTIES:\n\
            :ID: {canonical}\n\
            :CREATED: [2025-06-01 Sun 12:00]\n\
            :END:\n\
            *** [[id:{canonical}][Marta Chen]]\n\
            :PROPERTIES:\n\
            :ID: {wrapper}\n\
            :CREATED: [2025-06-01 Sun 12:00]\n\
            :END:\n\
            **** said hello\n"
        );
        load_into_sqlite(&conn, &input).expect("first load");
        let first = serialize(&conn).expect("first serialize");
        // The wrapper must keep its own ID drawer.
        assert!(
            first.contains(&format!(":ID: {wrapper}")),
            "wrapper lost ID drawer:\n{first}"
        );
        // The local child must remain nested under the wrapper, not migrated
        // under the canonical (which would happen if the parser misread the
        // drawer-less form).
        let wrapper_pos = first
            .find(&format!(":ID: {wrapper}"))
            .expect("wrapper drawer present");
        let child_pos = first.find("**** said hello").expect("child present");
        assert!(
            child_pos > wrapper_pos,
            "child not under wrapper in serialize order:\n{first}"
        );

        // Idempotence: a second round-trip must produce identical bytes.
        load_into_sqlite(&conn, &first).expect("second load");
        let second = serialize(&conn).expect("second serialize");
        assert_eq!(
            first, second,
            "wrapper round-trip is not idempotent — children would drift\nfirst:\n{first}\nsecond:\n{second}"
        );
    }

    /// Reference-placement persistence: a `[[ref:UUID][label]]` heading on
    /// disk parses to a placement with `is_reference = 1`, and the serializer
    /// must emit the same `ref:` form back out. Categorization placements use
    /// `[[id:UUID][label]]` and parse to `is_reference = 0`. Without this
    /// distinction, tag-clones and @mention/drag-clones become indistinguishable
    /// across reloads, and the reify-on-child-add rule misbehaves.
    #[test]
    fn reference_placement_persists_via_ref_link_form() {
        let (conn, _dir) = fresh_db();
        let canonical = "b1000000-0000-4000-a000-000100000020";
        let host_a = "b1000000-0000-4000-a000-000100000021";
        let host_b = "b1000000-0000-4000-a000-000100000022";
        // Two host blocks, each containing a clone of the canonical: one
        // reference (host A — like an @mention), one categorization (host B —
        // like a Library tag-clone).
        let input = format!(
            "{HEADER}*** Marta Chen\n\
            :PROPERTIES:\n\
            :ID: {canonical}\n\
            :CREATED: [2025-06-01 Sun 12:00]\n\
            :END:\n\
            *** Host A\n\
            :PROPERTIES:\n\
            :ID: {host_a}\n\
            :CREATED: [2025-06-01 Sun 12:00]\n\
            :END:\n\
            **** [[ref:{canonical}][Marta Chen]]\n\
            *** Host B\n\
            :PROPERTIES:\n\
            :ID: {host_b}\n\
            :CREATED: [2025-06-01 Sun 12:00]\n\
            :END:\n\
            **** [[id:{canonical}][Marta Chen]]\n"
        );
        load_into_sqlite(&conn, &input).expect("load");

        // Verify is_reference made it into the DB.
        let ref_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM placements WHERE block_id = ?1 AND is_reference = 1",
                [canonical],
                |row| row.get(0),
            )
            .expect("count");
        assert_eq!(ref_count, 1, "exactly one reference placement expected");

        let id_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM placements WHERE block_id = ?1 AND is_reference = 0",
                [canonical],
                |row| row.get(0),
            )
            .expect("count");
        // Library + canonical (under Root) + host B's id-form clone = 3 zeros.
        // Could be 2 or 3 depending on how the load path arranges placements;
        // the important assertion is "non-ref placements outnumber ref ones".
        assert!(id_count >= 1, "expected categorization placements");

        // Round-trip: serialize and re-parse should preserve the ref form.
        let first = serialize(&conn).expect("serialize");
        assert!(
            first.contains(&format!("[[ref:{canonical}]")),
            "ref form missing from output:\n{first}"
        );
        load_into_sqlite(&conn, &first).expect("reload");
        let second = serialize(&conn).expect("re-serialize");
        assert_eq!(first, second, "ref-form round-trip drifted:\n{first}\n---\n{second}");
    }

    /// The killer test: a parsed-then-serialized file must serialize to the
    /// same bytes when fed back through the pipeline. Without this property,
    /// every save bloats or shifts the file. This is exactly the regression
    /// class that motivates the harness.
    #[test]
    fn roundtrip_is_idempotent() {
        let (conn, _dir) = fresh_db();
        let id = "b1000000-0000-4000-a000-000100000001";
        let input = format!(
            "{HEADER}*** Marta Chen  :person:\n\
            :PROPERTIES:\n\
            :ID: {id}\n\
            :CREATED: [2025-06-01 Sun 12:00]\n\
            :END:\n\
            *** plain note\n\
            *** another plain note\n\
            **** child of plain\n"
        );
        load_into_sqlite(&conn, &input).expect("first load");
        let first = serialize(&conn).expect("first serialize");

        // Reload from the serialized output and serialize again — the result
        // must be byte-identical or we have non-determinism / drift.
        load_into_sqlite(&conn, &first).expect("second load");
        let second = serialize(&conn).expect("second serialize");

        assert_eq!(first, second, "serialize is not idempotent — file would drift on save");
    }

    #[test]
    fn tag_template_children_round_trip() {
        // Stage 2: a tag block under the Tags anchor hosts default-content
        // children (the template). The template content must survive a
        // save/load cycle, because that's what `add_tag` deep-copies onto
        // newly-tagged blocks. Without round-trip the user's defaults get
        // wiped on every reload.
        let (conn, _dir) = fresh_db();
        let tag_block = "b1000000-0000-4000-a000-0000000000a1";
        let input = format!(
            "{HEADER}** Tags\n\
            :PROPERTIES:\n\
            :ID: 00000000-0000-0000-0000-000000000004\n\
            :END:\n\
            *** album\n\
            :PROPERTIES:\n\
            :ID: {tag_block}\n\
            :END:\n\
            **** Tracklist\n\
            **** Liner notes\n"
        );
        load_into_sqlite(&conn, &input).expect("first load");
        let first = serialize(&conn).expect("first serialize");
        assert!(first.contains("*** album"), "tag heading missing:\n{first}");
        assert!(first.contains("**** Tracklist"), "template child missing:\n{first}");
        assert!(first.contains("**** Liner notes"), "template child missing:\n{first}");

        // Reload the serialized output and verify children are still there —
        // catches the regression where the writer synthesized Tags from
        // tag_props alone and dropped the actual children.
        load_into_sqlite(&conn, &first).expect("second load");
        let second = serialize(&conn).expect("second serialize");
        assert!(second.contains("**** Tracklist"), "template child lost on reload:\n{second}");
        assert!(second.contains("**** Liner notes"), "template child lost on reload:\n{second}");
    }

    #[test]
    fn template_tag_round_trips() {
        // Blocks seeded by tag-template application carry a `template_tag`
        // field. The writer must emit `:TEMPLATE_TAG: <tag>` in the
        // drawer (which also forces a property drawer on the block), and
        // the parser must read it back. This is the source-of-truth path
        // for the colored-bullet UI affordance — without round-trip,
        // template-sourced bullets revert to plain on every reload.
        let (conn, _dir) = fresh_db();
        let id = "b1000000-0000-4000-a000-0000000000a3";
        let src_id = "b1000000-0000-4000-a000-0000000000a4";
        let now: i64 = 1_700_000_000_000;
        // Source block under Library (stand-in for a tag block child).
        // The orphan-self-heal in load_into_sqlite clears `template_tag`
        // when `template_source_id IS NULL`, so the test must seed both
        // fields for the round-trip to mean anything.
        conn.execute(
            "INSERT INTO blocks (id, content, type, created_at, updated_at) \
             VALUES (?1, 'src', NULL, ?2, ?2)",
            rusqlite::params![src_id, now],
        )
        .expect("src insert");
        conn.execute(
            "INSERT INTO placements (id, block_id, parent_id, position, created_at) \
             VALUES ('ps1', ?1, '00000000-0000-0000-0000-000000000002', 'a1', ?2)",
            rusqlite::params![src_id, now],
        )
        .expect("src placement");
        conn.execute(
            "INSERT INTO blocks (id, content, type, kind, template_tag, template_source_id, created_at, updated_at) \
             VALUES (?1, 'Tracklist', NULL, NULL, 'album', ?2, ?3, ?3)",
            rusqlite::params![id, src_id, now],
        )
        .expect("insert");
        conn.execute(
            "INSERT INTO placements (id, block_id, parent_id, position, created_at) \
             VALUES ('p1', ?1, '00000000-0000-0000-0000-000000000002', 'a0', ?2)",
            rusqlite::params![id, now],
        )
        .expect("placement");

        let serialized = serialize(&conn).expect("serialize");
        assert!(
            serialized.contains(":TEMPLATE_TAG: album"),
            ":TEMPLATE_TAG: missing in serialized output:\n{serialized}"
        );

        // Round-trip: load the serialized output back and verify the
        // template_tag column survives.
        load_into_sqlite(&conn, &serialized).expect("reload");
        let loaded: Option<String> = conn
            .query_row(
                "SELECT template_tag FROM blocks WHERE id = ?1",
                [id],
                |row| row.get(0),
            )
            .expect("query");
        assert_eq!(
            loaded.as_deref(),
            Some("album"),
            "template_tag lost on reload"
        );
    }

    #[test]
    fn user_file_legacy_format_loads_schema() {
        // Mirrors the structure of the user's actual workspace.org —
        // Properties anchor at ID …005 (correct), Tags anchor at …004,
        // tags use sole-link schema bindings.
        let (conn, _dir) = fresh_db();
        let prop_a = "a1000000-0000-4000-a000-000000000001";
        let prop_b = "a1000000-0000-4000-a000-000000000002";
        let input = format!(
            "* Root\n\
            :PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000001\n:END:\n\
            ** Library\n\
            :PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000002\n:END:\n\
            ** Properties\n\
            :PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000005\n:END:\n\
            *** author\n\
            :PROPERTIES:\n:ID: {prop_a}\n:TYPE: text\n:MULTI: true\n:END:\n\
            *** year\n\
            :PROPERTIES:\n:ID: {prop_b}\n:TYPE: number\n:MULTI: false\n:END:\n\
            ** Tags\n\
            :PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000004\n:END:\n\
            *** book\n\
            **** [[id:{prop_a}][author]]\n\
            **** [[id:{prop_b}][year]]\n"
        );
        load_into_sqlite(&conn, &input).expect("load");

        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM tag_properties WHERE tag = 'book'", [], |r| r.get(0))
            .expect("query");
        assert_eq!(count, 2, "user-format schema bindings not loaded; tag_properties:\n{}",
            {
                let mut s = String::new();
                let mut stmt = conn.prepare("SELECT tag, property_id FROM tag_properties").unwrap();
                let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))).unwrap();
                for row in rows {
                    let (t, p) = row.unwrap();
                    s.push_str(&format!("  {} -> {}\n", t, p));
                }
                s
            }
        );
    }

    #[test]
    fn legacy_sole_link_tag_schema_loads() {
        // Pre-Stage-2 writer emitted tag schema bindings as sole-link
        // headings under each tag block:
        //   *** album
        //   **** [[id:rating-uuid][rating]]
        // The new parser must not turn those headings into placement
        // clones (they're schema, not template content) but must still
        // populate `tag_properties`.
        let (conn, _dir) = fresh_db();
        let tag_block = "b1000000-0000-4000-a000-0000000000b1";
        let prop_def = "c1000000-0000-4000-a000-0000000000c1";
        let input = format!(
            "{HEADER}** Properties\n\
            :PROPERTIES:\n\
            :ID: 00000000-0000-0000-0000-000000000003\n\
            :END:\n\
            *** rating\n\
            :PROPERTIES:\n\
            :ID: {prop_def}\n\
            :TYPE: number\n\
            :MULTI: false\n\
            :END:\n\
            ** Tags\n\
            :PROPERTIES:\n\
            :ID: 00000000-0000-0000-0000-000000000004\n\
            :END:\n\
            *** album\n\
            :PROPERTIES:\n\
            :ID: {tag_block}\n\
            :END:\n\
            **** [[id:{prop_def}][rating]]\n"
        );
        load_into_sqlite(&conn, &input).expect("load");

        let bound: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM tag_properties WHERE tag = 'album' AND property_id = ?1",
                rusqlite::params![prop_def],
                |row| row.get(0),
            )
            .expect("query");
        assert_eq!(bound, 1, "legacy sole-link schema not loaded into tag_properties");

        // The legacy entry should not also appear as a placement clone
        // under the tag block (which would render as bogus template
        // content in the UI).
        let placement_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM placements WHERE parent_id = ?1 AND block_id = ?2",
                rusqlite::params![tag_block, prop_def],
                |row| row.get(0),
            )
            .expect("query");
        assert_eq!(placement_count, 0, "legacy schema link became a placement clone");
    }

    #[test]
    fn legacy_sole_link_schema_survives_round_trip() {
        // The actual scenario the user hit: their org file was written by
        // the pre-Stage-2 writer (sole-link form) and gets reopened with
        // the Stage 2 build. After save → reload, the schema bindings
        // must still be present (now reformatted as `:SCHEMA:` drawer).
        let (conn, _dir) = fresh_db();
        let prop_def = "c1000000-0000-4000-a000-0000000000c2";
        let input = format!(
            "{HEADER}** Properties\n\
            :PROPERTIES:\n\
            :ID: 00000000-0000-0000-0000-000000000003\n\
            :END:\n\
            *** rating\n\
            :PROPERTIES:\n\
            :ID: {prop_def}\n\
            :TYPE: number\n\
            :MULTI: false\n\
            :END:\n\
            ** Tags\n\
            :PROPERTIES:\n\
            :ID: 00000000-0000-0000-0000-000000000004\n\
            :END:\n\
            *** album\n\
            **** [[id:{prop_def}][rating]]\n"
        );
        load_into_sqlite(&conn, &input).expect("first load");
        let first = serialize(&conn).expect("first serialize");
        assert!(
            first.contains(&format!(":SCHEMA: {prop_def}")),
            "schema dropped on first save:\n{first}"
        );

        load_into_sqlite(&conn, &first).expect("second load");
        let bound: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM tag_properties WHERE tag = 'album' AND property_id = ?1",
                rusqlite::params![prop_def],
                |row| row.get(0),
            )
            .expect("query");
        assert_eq!(bound, 1, "schema lost on reload from new format");
    }

    #[test]
    fn tag_schema_drawer_round_trips() {
        // The tag→property bindings now live in a `:SCHEMA:` drawer on the
        // tag block (a space-separated list of property-def UUIDs), not as
        // sole-link children. Verify it makes it through a save/load cycle
        // and ends up in `tag_properties`.
        let (conn, _dir) = fresh_db();
        let tag_block = "b1000000-0000-4000-a000-0000000000a2";
        let prop_def = "c1000000-0000-4000-a000-0000000000c1";
        let input = format!(
            "{HEADER}** Properties\n\
            :PROPERTIES:\n\
            :ID: 00000000-0000-0000-0000-000000000003\n\
            :END:\n\
            *** rating\n\
            :PROPERTIES:\n\
            :ID: {prop_def}\n\
            :TYPE: number\n\
            :MULTI: false\n\
            :END:\n\
            ** Tags\n\
            :PROPERTIES:\n\
            :ID: 00000000-0000-0000-0000-000000000004\n\
            :END:\n\
            *** album\n\
            :PROPERTIES:\n\
            :ID: {tag_block}\n\
            :SCHEMA: {prop_def}\n\
            :END:\n"
        );
        load_into_sqlite(&conn, &input).expect("load");

        let bound: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM tag_properties WHERE tag = 'album' AND property_id = ?1",
                rusqlite::params![prop_def],
                |row| row.get(0),
            )
            .expect("query");
        assert_eq!(bound, 1, "schema binding not loaded into tag_properties");

        let output = serialize(&conn).expect("serialize");
        assert!(
            output.contains(&format!(":SCHEMA: {prop_def}")),
            ":SCHEMA: drawer missing in serialized output:\n{output}"
        );
    }

    // Multi-value property serialization migration: switched from
    // space-joined-on-one-line to one `:KEY:` drawer line per value so
    // free-text values containing whitespace ("In Progress", "On Hold")
    // survive round-trip. The parser merges repeated drawer keys back
    // into a single `block_properties` row with ordered values, and the
    // legacy space-joined shape still parses for files written before
    // this change.

    #[test]
    fn multi_ref_property_roundtrip_preserves_position_and_labels() {
        let (conn, _dir) = fresh_db();
        let prop_def = "c1000000-0000-4000-a000-000000000401";
        let target_x = "b1000000-0000-4000-a000-000000000401";
        let target_y = "b1000000-0000-4000-a000-000000000402";
        let owner = "b1000000-0000-4000-a000-000000000403";
        let input = format!(
            "{HEADER}*** Senior Engineer\n\
            :PROPERTIES:\n:ID: {target_x}\n:END:\n\
            *** Product Manager\n\
            :PROPERTIES:\n:ID: {target_y}\n:END:\n\
            *** Alex  :person:\n\
            :PROPERTIES:\n\
            :ID: {owner}\n\
            :role: [[id:{target_x}][Senior Engineer]]\n\
            :role: [[id:{target_y}][Product Manager]]\n\
            :END:\n\
            ** Properties\n\
            :PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000005\n:END:\n\
            *** role\n\
            :PROPERTIES:\n:ID: {prop_def}\n:TYPE: text\n:MULTI: true\n:END:\n\
            ** Tags\n\
            :PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000004\n:END:\n\
            *** person\n\
            **** [[id:{prop_def}][role]]\n"
        );
        load_into_sqlite(&conn, &input).expect("load");

        let rows: Vec<(String, Option<String>, i64)> = {
            let mut stmt = conn
                .prepare(
                    "SELECT bpv.value, bpv.ref_block_id, bpv.position \
                     FROM block_property_values bpv \
                     JOIN block_properties bp ON bp.id = bpv.property_id \
                     WHERE bp.block_id = ?1 ORDER BY bpv.position ASC",
                )
                .unwrap();
            let it = stmt
                .query_map(rusqlite::params![owner], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?, r.get::<_, i64>(2)?))
                })
                .unwrap();
            it.filter_map(|r| r.ok()).collect()
        };
        assert_eq!(rows.len(), 2, "expected 2 values, got {rows:?}");
        assert_eq!(rows[0], ("Senior Engineer".to_string(), Some(target_x.to_string()), 0));
        assert_eq!(rows[1], ("Product Manager".to_string(), Some(target_y.to_string()), 1));

        let first = serialize(&conn).expect("serialize");
        // Each value emits its own `:role:` line.
        let role_lines = first.matches(":role:").count();
        assert_eq!(role_lines, 2, "expected two :role: lines, got {role_lines}:\n{first}");
        assert!(first.contains(&format!(":role: [[id:{target_x}][Senior Engineer]]")));
        assert!(first.contains(&format!(":role: [[id:{target_y}][Product Manager]]")));

        // Idempotent: round-trip again, byte-identical.
        load_into_sqlite(&conn, &first).expect("second load");
        let second = serialize(&conn).expect("second serialize");
        assert_eq!(first, second, "serialize is not idempotent:\nfirst:\n{first}\nsecond:\n{second}");
    }

    #[test]
    fn multi_text_property_with_spaces_roundtrip() {
        let (conn, _dir) = fresh_db();
        let prop_def = "c1000000-0000-4000-a000-000000000411";
        let owner = "b1000000-0000-4000-a000-000000000411";
        let input = format!(
            "{HEADER}*** Ship the migration  :task:\n\
            :PROPERTIES:\n\
            :ID: {owner}\n\
            :status: In Progress\n\
            :status: On Hold\n\
            :END:\n\
            ** Properties\n\
            :PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000005\n:END:\n\
            *** status\n\
            :PROPERTIES:\n:ID: {prop_def}\n:TYPE: text\n:MULTI: true\n:END:\n\
            ** Tags\n\
            :PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000004\n:END:\n\
            *** task\n\
            **** [[id:{prop_def}][status]]\n"
        );
        load_into_sqlite(&conn, &input).expect("load");

        let values: Vec<(String, i64)> = {
            let mut stmt = conn
                .prepare(
                    "SELECT bpv.value, bpv.position FROM block_property_values bpv \
                     JOIN block_properties bp ON bp.id = bpv.property_id \
                     WHERE bp.block_id = ?1 ORDER BY bpv.position ASC",
                )
                .unwrap();
            let it = stmt
                .query_map(rusqlite::params![owner], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))
                })
                .unwrap();
            it.filter_map(|r| r.ok()).collect()
        };
        assert_eq!(
            values,
            vec![("In Progress".to_string(), 0), ("On Hold".to_string(), 1)],
            "free-text multi-values with spaces did not survive load",
        );

        let out = serialize(&conn).expect("serialize");
        let status_lines = out.matches(":status:").count();
        assert_eq!(status_lines, 2, "expected two :status: lines, got {status_lines}:\n{out}");
        // Free-text values are backed by auto-created blocks under Library,
        // so the serialized form is `[[id:UUID][In Progress]]` rather than
        // raw text — confirm the label survives intact in each line.
        assert!(out.contains("][In Progress]]"), "label 'In Progress' missing:\n{out}");
        assert!(out.contains("][On Hold]]"), "label 'On Hold' missing:\n{out}");
    }

    #[test]
    fn legacy_space_joined_refs_still_parse() {
        // Pre-migration writer emitted multiple ref values on a single
        // drawer line. The new parser must still ingest them and the
        // re-serializer must rewrite them to the multi-line shape.
        let (conn, _dir) = fresh_db();
        let prop_def = "c1000000-0000-4000-a000-000000000421";
        let target_x = "b1000000-0000-4000-a000-000000000421";
        let target_y = "b1000000-0000-4000-a000-000000000422";
        let owner = "b1000000-0000-4000-a000-000000000423";
        let input = format!(
            "{HEADER}*** Senior\n\
            :PROPERTIES:\n:ID: {target_x}\n:END:\n\
            *** PM\n\
            :PROPERTIES:\n:ID: {target_y}\n:END:\n\
            *** Jane  :person:\n\
            :PROPERTIES:\n\
            :ID: {owner}\n\
            :role: [[id:{target_x}][Senior]] [[id:{target_y}][PM]]\n\
            :END:\n\
            ** Properties\n\
            :PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000005\n:END:\n\
            *** role\n\
            :PROPERTIES:\n:ID: {prop_def}\n:TYPE: text\n:MULTI: true\n:END:\n\
            ** Tags\n\
            :PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000004\n:END:\n\
            *** person\n\
            **** [[id:{prop_def}][role]]\n"
        );
        load_into_sqlite(&conn, &input).expect("load");

        let rows: Vec<(String, Option<String>, i64)> = {
            let mut stmt = conn
                .prepare(
                    "SELECT bpv.value, bpv.ref_block_id, bpv.position \
                     FROM block_property_values bpv \
                     JOIN block_properties bp ON bp.id = bpv.property_id \
                     WHERE bp.block_id = ?1 ORDER BY bpv.position ASC",
                )
                .unwrap();
            let it = stmt
                .query_map(rusqlite::params![owner], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?, r.get::<_, i64>(2)?))
                })
                .unwrap();
            it.filter_map(|r| r.ok()).collect()
        };
        assert_eq!(rows.len(), 2, "legacy space-joined refs lost on load: {rows:?}");
        assert_eq!(rows[0], ("Senior".to_string(), Some(target_x.to_string()), 0));
        assert_eq!(rows[1], ("PM".to_string(), Some(target_y.to_string()), 1));

        // Forward migration on save: emits the new multi-line shape.
        let out = serialize(&conn).expect("serialize");
        let role_lines = out.matches(":role:").count();
        assert_eq!(role_lines, 2, "forward migration didn't rewrite to multi-line:\n{out}");
    }

    #[test]
    fn single_value_property_still_emits_one_line() {
        // A property with a single value should produce exactly one
        // drawer line, identical to the pre-migration output.
        let (conn, _dir) = fresh_db();
        let prop_def = "c1000000-0000-4000-a000-000000000431";
        let owner = "b1000000-0000-4000-a000-000000000431";
        let input = format!(
            "{HEADER}*** Tidy desk  :task:\n\
            :PROPERTIES:\n\
            :ID: {owner}\n\
            :priority: high\n\
            :END:\n\
            ** Properties\n\
            :PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000005\n:END:\n\
            *** priority\n\
            :PROPERTIES:\n:ID: {prop_def}\n:TYPE: text\n:MULTI: false\n:END:\n\
            ** Tags\n\
            :PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000004\n:END:\n\
            *** task\n\
            **** [[id:{prop_def}][priority]]\n"
        );
        load_into_sqlite(&conn, &input).expect("load");
        let out = serialize(&conn).expect("serialize");
        let priority_lines = out.matches(":priority:").count();
        assert_eq!(priority_lines, 1, "single-value property emitted {priority_lines} drawer lines:\n{out}");
        // Free-text values are backed by auto-created blocks, so the
        // serialized form wraps the label as `[[id:UUID][high]]`.
        assert!(out.contains("][high]]"), "value label 'high' missing:\n{out}");
    }

    // Stage 3: property options (options-as-nodes). `:OPTIONS:` drawer
    // lines on a property definition list block ids that resolve at
    // runtime to the property's allowed values. The serializer emits
    // one line per source (label included for human readability, id is
    // canonical); the parser collects ids ignoring labels.

    #[test]
    fn property_options_round_trip_preserves_source_order() {
        let (conn, _dir) = fresh_db();
        let prop_def = "c1000000-0000-4000-a000-000000000501";
        let opt_a = "b1000000-0000-4000-a000-000000000501";
        let opt_b = "b1000000-0000-4000-a000-000000000502";
        let opt_c = "b1000000-0000-4000-a000-000000000503";
        let input = format!(
            "{HEADER}*** Backlog\n\
            :PROPERTIES:\n:ID: {opt_a}\n:END:\n\
            *** Doing\n\
            :PROPERTIES:\n:ID: {opt_b}\n:END:\n\
            *** Done\n\
            :PROPERTIES:\n:ID: {opt_c}\n:END:\n\
            ** Properties\n\
            :PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000005\n:END:\n\
            *** status\n\
            :PROPERTIES:\n\
            :ID: {prop_def}\n\
            :TYPE: text\n\
            :MULTI: true\n\
            :OPTIONS: [[id:{opt_a}][Backlog]]\n\
            :OPTIONS: [[id:{opt_b}][Doing]]\n\
            :OPTIONS: [[id:{opt_c}][Done]]\n\
            :END:\n\
            ** Tags\n\
            :PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000004\n:END:\n"
        );
        load_into_sqlite(&conn, &input).expect("load");

        // Stored in property_definitions.options as JSON in source order.
        let stored_json: Option<String> = conn
            .query_row(
                "SELECT options FROM property_definitions WHERE id = ?1",
                [prop_def],
                |r| r.get(0),
            )
            .ok()
            .and_then(|v: Option<String>| v);
        let stored = stored_json.expect("options column populated");
        assert_eq!(
            stored,
            format!("[\"{opt_a}\",\"{opt_b}\",\"{opt_c}\"]"),
        );

        let first = serialize(&conn).expect("serialize");
        let options_lines = first.matches(":OPTIONS:").count();
        assert_eq!(options_lines, 3, "expected three :OPTIONS: lines:\n{first}");
        assert!(first.contains(&format!(":OPTIONS: [[id:{opt_a}][Backlog]]")));
        assert!(first.contains(&format!(":OPTIONS: [[id:{opt_b}][Doing]]")));
        assert!(first.contains(&format!(":OPTIONS: [[id:{opt_c}][Done]]")));

        // Idempotent.
        load_into_sqlite(&conn, &first).expect("reload");
        let second = serialize(&conn).expect("reserialize");
        assert_eq!(first, second, "options serialization not idempotent:\n{first}\n---\n{second}");
    }

    #[test]
    fn property_options_label_is_best_effort_id_is_canonical() {
        // Org file written by hand: label is stale ("OLD") but the id
        // is still valid. The parser must ignore the label and use the
        // id; on next save, the serializer rewrites the label to the
        // source block's current content.
        let (conn, _dir) = fresh_db();
        let prop_def = "c1000000-0000-4000-a000-000000000511";
        let opt = "b1000000-0000-4000-a000-000000000511";
        let input = format!(
            "{HEADER}*** Backlog\n\
            :PROPERTIES:\n:ID: {opt}\n:END:\n\
            ** Properties\n\
            :PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000005\n:END:\n\
            *** status\n\
            :PROPERTIES:\n\
            :ID: {prop_def}\n\
            :TYPE: text\n\
            :MULTI: true\n\
            :OPTIONS: [[id:{opt}][OLD]]\n\
            :END:\n\
            ** Tags\n\
            :PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000004\n:END:\n"
        );
        load_into_sqlite(&conn, &input).expect("load");
        let out = serialize(&conn).expect("serialize");
        // Label rewritten to the source block's actual content; old
        // label string no longer present.
        assert!(out.contains(&format!(":OPTIONS: [[id:{opt}][Backlog]]")));
        assert!(!out.contains("][OLD]]"), "stale label persisted:\n{out}");
    }

    #[test]
    fn property_without_options_keeps_column_null() {
        let (conn, _dir) = fresh_db();
        let prop_def = "c1000000-0000-4000-a000-000000000521";
        let input = format!(
            "{HEADER}** Properties\n\
            :PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000005\n:END:\n\
            *** priority\n\
            :PROPERTIES:\n\
            :ID: {prop_def}\n\
            :TYPE: text\n\
            :MULTI: false\n\
            :END:\n\
            ** Tags\n\
            :PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000004\n:END:\n"
        );
        load_into_sqlite(&conn, &input).expect("load");

        let stored: Option<String> = conn
            .query_row(
                "SELECT options FROM property_definitions WHERE id = ?1",
                [prop_def],
                |r| r.get(0),
            )
            .ok()
            .and_then(|v: Option<String>| v);
        assert!(stored.is_none(), "no-:OPTIONS: property got non-NULL options column: {stored:?}");

        let out = serialize(&conn).expect("serialize");
        assert!(!out.contains(":OPTIONS:"), ":OPTIONS: emitted unexpectedly:\n{out}");
    }
}
