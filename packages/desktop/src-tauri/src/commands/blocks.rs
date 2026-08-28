use crate::db::DbState;
use crate::error::AppError;
use crate::OrgSyncTx;
use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;
use uuid::Uuid;

const DAYS_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000003";
const LIBRARY_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000002";
const TAGS_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000004";
const PROPERTIES_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000005";

/// Ensure `block_id` has a placement directly under Library. Idempotent —
/// no-op when one already exists. The new placement is appended at the end
/// of Library using a fractional-indexing key derived from the current
/// child count, matching the format used elsewhere
/// (`org::index_to_key`). Used to keep "any tagged block / any block
/// referenced as a property value lives in the Library" as a hard
/// invariant — see `convert_to_clone` for the same rule applied at clone
/// time.
pub(crate) fn ensure_library_placement(
    conn: &rusqlite::Connection,
    block_id: &str,
) -> Result<(), AppError> {
    let exists: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM placements WHERE block_id = ?1 AND parent_id = ?2",
            rusqlite::params![block_id, LIBRARY_BLOCK_ID],
            |row| row.get(0),
        )
        .unwrap_or(0);
    if exists > 0 {
        return Ok(());
    }
    // Anchor blocks (Root, Library itself, Days, Tags, Properties) must
    // never be placed under Library — they live at the workspace root.
    if block_id == LIBRARY_BLOCK_ID
        || block_id == DAYS_BLOCK_ID
        || block_id == PROPERTIES_BLOCK_ID
        || block_id == "00000000-0000-0000-0000-000000000001"
        || block_id == "00000000-0000-0000-0000-000000000004"
    {
        return Ok(());
    }
    // Calendar descendants (year/month/day blocks) live under Days and
    // shouldn't be cloned into Library — promoting a day block via a
    // property-value rebind would create a misleading second "home" for
    // it under the Library tree.
    let in_calendar: i64 = conn
        .query_row(
            "WITH RECURSIVE chain(id) AS ( \
               SELECT parent_id FROM placements WHERE block_id = ?1 \
               UNION \
               SELECT p.parent_id FROM placements p JOIN chain c ON p.block_id = c.id \
             ) \
             SELECT EXISTS(SELECT 1 FROM chain WHERE id = ?2)",
            rusqlite::params![block_id, DAYS_BLOCK_ID],
            |row| row.get(0),
        )
        .unwrap_or(0);
    if in_calendar > 0 {
        return Ok(());
    }
    let child_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM placements WHERE parent_id = ?1",
            [LIBRARY_BLOCK_ID],
            |row| row.get(0),
        )
        .unwrap_or(0);
    let position = crate::org::index_to_key(child_count as usize);
    let placement_id = Uuid::new_v4().to_string();
    let now = now_ms();
    conn.execute(
        "INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        rusqlite::params![placement_id, block_id, LIBRARY_BLOCK_ID, position, now],
    )?;
    Ok(())
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Block {
    pub id: String,
    pub content: String,
    #[serde(rename = "type")]
    pub block_type: Option<String>,
    pub kind: Option<String>,
    #[serde(rename = "createdAt")]
    pub created_at: i64,
    #[serde(rename = "updatedAt")]
    pub updated_at: i64,
    #[serde(default, rename = "templateTag", skip_serializing_if = "Option::is_none")]
    pub template_tag: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Placement {
    pub id: String,
    #[serde(rename = "blockId")]
    pub block_id: String,
    #[serde(rename = "parentId")]
    pub parent_id: Option<String>,
    pub position: String,
    #[serde(rename = "createdAt")]
    pub created_at: i64,
    /// True for placements created by @mention auto-promote (`convert_to_clone`)
    /// or drag-clone — i.e. this location *references* a canonical block that
    /// lives elsewhere. False for tag-induced Library placements and
    /// regular block creations, where the block at this location is a
    /// first-class home, not a reference. The reify-on-child-add rule fires
    /// only for reference placements; categorization/tag clones propagate
    /// children normally. Defaults to false on legacy placements that
    /// pre-date the v14 column.
    #[serde(default, rename = "isReference")]
    pub is_reference: bool,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct BlockWithPlacement {
    pub block: Block,
    pub placement: Placement,
    #[serde(rename = "placementCount")]
    pub placement_count: i64,
    /// Property-value references: rows in `block_property_values` whose
    /// `ref_block_id` points at this block. Each one is the block being
    /// rendered as a value in some property field. Combined with
    /// `placement_count`, drives the clone-bullet decision (clone if
    /// `placement_count + prop_value_ref_count > 1`).
    #[serde(rename = "propValueRefCount")]
    pub prop_value_ref_count: i64,
    /// Total references to this block: outline placements + appearances
    /// as a property value + inline mentions in other blocks. The badge
    /// in the UI shows `reference_count - 1` (excluding the current
    /// rendering).
    #[serde(rename = "referenceCount")]
    pub reference_count: i64,
    /// Tags attached to this block, prefetched alongside the placement so
    /// the row's first paint already has them. Without this, useTags
    /// resolves async after mount and the row reflows once tags arrive —
    /// motion's layout animations would auto-animate that width change
    /// (visible as a stretch on tagged rows during expand/hoist).
    #[serde(default)]
    pub tags: Vec<String>,
    /// Ancestor chain (root → parent) for breadcrumb display in
    /// mention / global-search rows. Populated only by `search_blocks`;
    /// other callers leave it empty.
    #[serde(default, skip_deserializing)]
    pub ancestors: Vec<crate::commands::placements::AncestorEntry>,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

#[derive(Debug, Serialize, Deserialize)]
pub struct BlockTag {
    #[serde(rename = "blockId")]
    pub block_id: String,
    pub tag: String,
    #[serde(rename = "createdAt")]
    pub created_at: i64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct TagSchemaProperty {
    pub tag: String,
    #[serde(rename = "propertyId")]
    pub property_id: String,
    pub position: i64,
    /// Per-tag required flag (Stage 6). When true, applying this tag
    /// to a block surfaces a prompt for the property if it doesn't yet
    /// have a value. The same property def can be required on one tag
    /// and optional on another — the flag lives on the join row.
    #[serde(default)]
    pub required: bool,
    #[serde(rename = "createdAt")]
    pub created_at: i64,
}

/// Result returned by `get_missing_required_props` — a property def
/// the block needs to fill in to satisfy at least one of its tags'
/// required-field constraints. Carries enough metadata for the
/// frontend prompt to render the right editor variant.
#[derive(Debug, Serialize)]
pub struct MissingRequiredProp {
    #[serde(rename = "propertyId")]
    pub property_id: String,
    pub name: String,
    #[serde(rename = "propertyType")]
    pub property_type: String,
    #[serde(rename = "propertyMulti")]
    pub property_multi: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct PropertyValue {
    pub id: String,
    #[serde(rename = "propertyId")]
    pub property_id: String,
    pub value: String,
    #[serde(rename = "refBlockId")]
    pub ref_block_id: Option<String>,
    pub position: i64,
    #[serde(rename = "createdAt")]
    pub created_at: i64,
    #[serde(rename = "updatedAt")]
    pub updated_at: i64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct BlockProperty {
    pub id: String,
    #[serde(rename = "blockId")]
    pub block_id: String,
    #[serde(rename = "propertyId")]
    pub property_id: Option<String>,
    pub key: String,
    #[serde(rename = "propertyType")]
    pub property_type: String,
    #[serde(rename = "propertyMulti")]
    pub property_multi: bool,
    /// True when this property is marked required on at least one of
    /// the block's tags (Stage 6). Empty value cells render with a
    /// "required" affordance; PropertyField uses this to style the
    /// empty placeholder when `values.length === 0`.
    #[serde(default, rename = "isRequired")]
    pub is_required: bool,
    pub source: String,
    pub values: Vec<PropertyValue>,
    #[serde(rename = "createdAt")]
    pub created_at: i64,
    #[serde(rename = "updatedAt")]
    pub updated_at: i64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PropertyDefinition {
    pub id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub prop_type: String,
    pub multi: bool,
    #[serde(rename = "createdAt")]
    pub created_at: i64,
    #[serde(rename = "updatedAt")]
    pub updated_at: i64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct CalendarYear {
    pub id: String,
    pub year: i64,
    pub months: Vec<CalendarMonth>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct CalendarMonth {
    pub id: String,
    pub month: i64,
    pub name: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarPath {
    pub day_id: String,
    pub month_id: String,
    pub year_id: String,
}

static MONTH_NAMES: &[&str] = &[
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
];

// ---------------------------------------------------------------------------
// Block CRUD
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn get_block_tags(block_id: String, state: State<DbState>) -> Result<Vec<BlockTag>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let mut stmt = conn.prepare(
        "SELECT block_id, tag, created_at FROM block_tags WHERE block_id = ?1 ORDER BY tag ASC",
    )?;
    let results = stmt.query_map([&block_id], |row| {
        Ok(BlockTag {
            block_id: row.get(0)?,
            tag: row.get(1)?,
            created_at: row.get(2)?,
        })
    })?;
    let mut items = Vec::new();
    for r in results { items.push(r?); }
    Ok(items)
}

/// Find the canonical block under the Tags anchor whose content matches
/// `tag`, creating one if it doesn't exist. Tags are first-class blocks
/// from this point on — their children form the tag's default-content
/// template (Stage 2). Each tag block is uniquely identified by name
/// (canonical lowercase-kebab form, set by the caller). The block lives
/// directly under `TAGS_BLOCK_ID`; its children are the template tree.
pub(crate) fn find_or_create_tag_block(
    conn: &rusqlite::Connection,
    tag: &str,
    now: i64,
) -> Result<String, AppError> {
    let existing: Option<String> = conn
        .query_row(
            "SELECT b.id FROM blocks b \
             JOIN placements p ON p.block_id = b.id \
             WHERE p.parent_id = ?1 AND b.content = ?2 \
               AND b.id NOT IN (SELECT block_id FROM trash)",
            rusqlite::params![TAGS_BLOCK_ID, tag],
            |r| r.get(0),
        )
        .ok();
    if let Some(id) = existing {
        return Ok(id);
    }
    let block_id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?1, ?2, NULL, ?3, ?3)",
        rusqlite::params![block_id, tag, now],
    )?;
    let max_pos: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(CAST(position AS INTEGER)), -1) FROM placements WHERE parent_id = ?1",
            rusqlite::params![TAGS_BLOCK_ID],
            |r| r.get(0),
        )
        .unwrap_or(-1);
    let placement_id = Uuid::new_v4().to_string();
    let pos = format!("a{}", max_pos + 1);
    conn.execute(
        "INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        rusqlite::params![placement_id, block_id, TAGS_BLOCK_ID, pos, now],
    )?;
    Ok(block_id)
}

/// Recursively copy every descendant of `source_block_id` under
/// `target_block_id`, generating fresh UUIDs for both blocks and
/// placements. Source positions are preserved (different parent →
/// no collision). Used by `add_tag` to seed the tag's template tree
/// onto a freshly-tagged block. When `template_tag` is `Some`, every
/// freshly-created block gets `blocks.template_tag` set to that tag —
/// this drives the colored-bullet UI affordance and the always-on-top
/// ordering. The marker propagates down the recursive copy so a
/// template tree two levels deep stays fully marked.
pub(crate) fn deep_copy_subtree(
    conn: &rusqlite::Connection,
    source_block_id: &str,
    target_block_id: &str,
    now: i64,
    template_tag: Option<&str>,
) -> Result<(), AppError> {
    let children: Vec<(String, String, String)> = {
        let mut stmt = conn.prepare(
            "SELECT b.id, b.content, p.position \
             FROM placements p JOIN blocks b ON b.id = p.block_id \
             WHERE p.parent_id = ?1 \
               AND b.id NOT IN (SELECT block_id FROM trash) \
               AND b.id NOT IN (SELECT id FROM property_definitions) \
             ORDER BY p.position ASC",
        )?;
        let rows: Result<Vec<_>, _> = stmt
            .query_map([source_block_id], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                ))
            })?
            .collect();
        rows?
    };
    for (src_child_id, content, position) in children {
        let new_block_id = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO blocks (id, content, type, template_tag, template_source_id, created_at, updated_at) \
             VALUES (?1, ?2, NULL, ?3, ?4, ?5, ?5)",
            rusqlite::params![new_block_id, content, template_tag, src_child_id, now],
        )?;
        let new_placement_id = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
            rusqlite::params![new_placement_id, new_block_id, target_block_id, position, now],
        )?;
        deep_copy_subtree(conn, &src_child_id, &new_block_id, now, template_tag)?;
    }
    Ok(())
}

/// If `block_id` lives inside the Tags anchor's subtree, return
/// `(tag_block_id, tag_name)`. Used by mutations that change template
/// content — they need to know which tag to broadcast the change to.
/// Returns `None` for blocks outside the Tags subtree (the common case).
pub(crate) fn resolve_tag_for_template_block(
    conn: &rusqlite::Connection,
    block_id: &str,
) -> Result<Option<(String, String)>, AppError> {
    // Walk up the placement chain until we hit either TAGS_BLOCK_ID
    // (template territory) or a non-tag root (regular content). The
    // tag block is the descendant of TAGS_BLOCK_ID along this path —
    // i.e. the block whose parent_id == TAGS_BLOCK_ID.
    let mut cur = block_id.to_string();
    loop {
        let parent: Option<String> = conn
            .query_row(
                "SELECT parent_id FROM placements WHERE block_id = ?1 LIMIT 1",
                [&cur],
                |r| r.get(0),
            )
            .ok()
            .flatten();
        match parent {
            Some(p) if p == TAGS_BLOCK_ID => {
                let name: String = conn
                    .query_row(
                        "SELECT content FROM blocks WHERE id = ?1",
                        [&cur],
                        |r| r.get(0),
                    )
                    .map_err(AppError::from)?;
                return Ok(Some((cur, name)));
            }
            Some(p) => cur = p,
            None => return Ok(None),
        }
    }
}

/// Make every block tagged with `tag` carry a copy of the current
/// template subtree under the tag block. Existing copies are preserved
/// (matched by `template_source_id`); only missing pieces are added.
/// This is the broadcast counterpart to `cascade_trash_template_copies`:
/// when the user authors new template content, every existing tagged
/// block picks it up automatically.
pub(crate) fn sync_tag_template(
    conn: &rusqlite::Connection,
    tag: &str,
    now: i64,
) -> Result<(), AppError> {
    let tag_block_id = find_or_create_tag_block(conn, tag, now)?;
    let tagged_blocks: Vec<String> = {
        let mut stmt = conn.prepare(
            "SELECT block_id FROM block_tags WHERE tag = ?1",
        )?;
        let rows: Vec<String> = stmt
            .query_map([tag], |r| r.get::<_, String>(0))?
            .filter_map(|r| r.ok())
            .collect();
        rows
    };
    for tagged in tagged_blocks {
        ensure_template_seeded(conn, &tag_block_id, &tagged, tag, now)?;
        promote_template_children_to_top(conn, &tagged)?;
    }
    Ok(())
}

/// Recursive worker for `sync_tag_template`. Walks the source subtree
/// rooted at `source_parent` and ensures the structure is mirrored under
/// `target_parent`. For every source child, either reuses an existing
/// copy (matched by `template_source_id`) or creates a new copy at the
/// matching position. Recurses so nested template additions also seed.
fn ensure_template_seeded(
    conn: &rusqlite::Connection,
    source_parent: &str,
    target_parent: &str,
    tag: &str,
    now: i64,
) -> Result<(), AppError> {
    let source_children: Vec<(String, String, String)> = {
        // Skip empty-content sources: they're typically abandoned
        // drafts (user clicked + in the template outliner, didn't
        // follow through with typing). Cloning them onto every tagged
        // block produces blank rows the user can't easily attribute
        // back to the tag config. A genuinely-empty intentional
        // template item is rare — when it appears, the user can use
        // a single space or a placeholder character to re-enable
        // seeding.
        let mut stmt = conn.prepare(
            "SELECT b.id, b.content, p.position \
             FROM placements p JOIN blocks b ON b.id = p.block_id \
             WHERE p.parent_id = ?1 \
               AND b.id NOT IN (SELECT block_id FROM trash) \
               AND b.id NOT IN (SELECT id FROM property_definitions) \
               AND b.content != '' \
             ORDER BY p.position ASC",
        )?;
        let rs: Vec<_> = stmt
            .query_map([source_parent], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                ))
            })?
            .filter_map(|r| r.ok())
            .collect();
        rs
    };
    for (src_child_id, content, position) in source_children {
        // Existing copy under target_parent? Match by template_source_id.
        let existing_copy: Option<String> = conn
            .query_row(
                "SELECT b.id FROM blocks b \
                 JOIN placements p ON p.block_id = b.id \
                 WHERE p.parent_id = ?1 AND b.template_source_id = ?2 \
                   AND b.id NOT IN (SELECT block_id FROM trash) \
                 LIMIT 1",
                rusqlite::params![target_parent, src_child_id],
                |r| r.get(0),
            )
            .ok();
        let target_child_id = match existing_copy {
            Some(id) => {
                // Repair: copies left empty by an earlier seeding pass
                // (when the source was created with empty content and
                // the user typed the name afterwards) get backfilled
                // here. Bounded to "copy is empty AND source is not"
                // so user-authored content is never overwritten.
                if !content.is_empty() {
                    conn.execute(
                        "UPDATE blocks SET content = ?1, updated_at = ?2 \
                         WHERE id = ?3 AND content = ''",
                        rusqlite::params![content, now, id],
                    )?;
                }
                id
            },
            None => {
                let new_id = Uuid::new_v4().to_string();
                conn.execute(
                    "INSERT INTO blocks (id, content, type, template_tag, template_source_id, created_at, updated_at) \
                     VALUES (?1, ?2, NULL, ?3, ?4, ?5, ?5)",
                    rusqlite::params![new_id, content, tag, src_child_id, now],
                )?;
                let new_placement_id = Uuid::new_v4().to_string();
                conn.execute(
                    "INSERT INTO placements (id, block_id, parent_id, position, created_at) \
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                    rusqlite::params![new_placement_id, new_id, target_parent, position, now],
                )?;
                new_id
            }
        };
        ensure_template_seeded(conn, &src_child_id, &target_child_id, tag, now)?;
    }
    Ok(())
}

/// Resequence every direct child of `target_block_id` so that all blocks
/// carrying a `template_tag` come first (in their existing relative
/// order), followed by everything else (also in existing relative order).
/// Positions are reassigned with `index_to_key(0), index_to_key(1), …`
/// so the resulting keys are valid for the JS-side fractional-indexing
/// library. Called from `add_tag` after seeding the template so the
/// freshly-copied children appear at the top regardless of the target's
/// pre-existing children.
fn promote_template_children_to_top(
    conn: &rusqlite::Connection,
    target_block_id: &str,
) -> Result<(), AppError> {
    let rows: Vec<(String, String, Option<String>)> = {
        let mut stmt = conn.prepare(
            "SELECT p.id, p.position, b.template_tag \
             FROM placements p JOIN blocks b ON b.id = p.block_id \
             WHERE p.parent_id = ?1 \
               AND b.id NOT IN (SELECT block_id FROM trash) \
             ORDER BY p.position ASC",
        )?;
        let rs: Result<Vec<_>, _> = stmt
            .query_map([target_block_id], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, Option<String>>(2)?,
                ))
            })?
            .collect();
        rs?
    };
    let (templated, normal): (Vec<_>, Vec<_>) =
        rows.into_iter().partition(|(_, _, t)| t.is_some());
    let ordered: Vec<String> = templated
        .into_iter()
        .chain(normal.into_iter())
        .map(|(pid, _, _)| pid)
        .collect();
    for (idx, placement_id) in ordered.iter().enumerate() {
        let new_pos = crate::org::index_to_key(idx);
        conn.execute(
            "UPDATE placements SET position = ?1 WHERE id = ?2",
            rusqlite::params![new_pos, placement_id],
        )?;
    }
    Ok(())
}

/// Tauri-exposed wrapper around `find_or_create_tag_block`. Used by
/// TagView to know which block to render the template-authoring
/// outliner against. Idempotent — callers can mount/unmount freely.
#[tauri::command]
pub fn get_or_create_tag_block(
    tag: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<String, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();
    let id = find_or_create_tag_block(&conn, &tag, now)?;
    let _ = sync_tx.0.try_send(());
    Ok(id)
}

#[tauri::command]
pub fn add_tag(
    block_id: String,
    tag: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();
    conn.execute(
        "INSERT OR REPLACE INTO block_tags (block_id, tag, created_at) VALUES (?1, ?2, ?3)",
        rusqlite::params![block_id, tag, now],
    )?;
    // Seed schema properties onto the newly tagged block using tag_properties
    let tag_props: Vec<(String, String)> = {
        let mut stmt = conn.prepare(
            "SELECT tp.property_id, b.content FROM tag_properties tp \
             JOIN blocks b ON b.id = tp.property_id \
             WHERE tp.tag = ?1"
        )?;
        let rows: Result<Vec<(String, String)>, _> = stmt
            .query_map([&tag], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect();
        rows?
    };
    for (property_id, key_name) in &tag_props {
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
                "INSERT INTO block_properties (id, block_id, key, value, source, property_id, created_at, updated_at) \
                 VALUES (?1, ?2, ?3, '', 'tag', ?4, ?5, ?5)",
                rusqlite::params![prop_id, block_id, key_name, property_id, now],
            )?;
        }
    }
    // Ensure the tag block exists under the Tags anchor (lazy registry —
    // first time this tag is used, the block springs into existence).
    let tag_block_id = find_or_create_tag_block(&conn, &tag, now)?;
    // Seed the template (tag block's children) onto the target. Unlike
    // earlier Stage 2, we no longer gate on "target has no children" —
    // template content gets prepended even when the user has their own
    // notes underneath. Template-sourced blocks are marked via
    // `blocks.template_tag` so the UI can render their bullets in a
    // distinct color and the renumber step can float them to the top.
    //
    // Idempotency: if any direct child of the target already carries
    // `template_tag = <this tag>`, the template was already seeded for
    // this (block, tag) pair and we skip — re-applying a tag must not
    // duplicate template children.
    let already_seeded: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM placements p \
             JOIN blocks b ON b.id = p.block_id \
             WHERE p.parent_id = ?1 AND b.template_tag = ?2 \
               AND b.id NOT IN (SELECT block_id FROM trash)",
            rusqlite::params![block_id, tag],
            |r| r.get(0),
        )
        .unwrap_or(0);
    if already_seeded == 0 {
        deep_copy_subtree(&conn, &tag_block_id, &block_id, now, Some(&tag))?;
        promote_template_children_to_top(&conn, &block_id)?;
    }
    // Tagged blocks are canonically Library citizens — ensure a Library
    // placement exists so breadcrumbs, references, and the bullet's
    // clone indicator all agree on where the block lives.
    ensure_library_placement(&conn, &block_id)?;
    let _ = sync_tx.0.try_send(());
    Ok(())
}

#[tauri::command]
pub fn remove_tag(
    block_id: String,
    tag: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    conn.execute(
        "DELETE FROM block_tags WHERE block_id = ?1 AND tag = ?2",
        rusqlite::params![block_id, tag],
    )?;
    // Remove tag-sourced properties that have no values
    conn.execute(
        "DELETE FROM block_properties
         WHERE block_id = ?1 AND source = 'tag'
         AND property_id IN (SELECT property_id FROM tag_properties WHERE tag = ?2)
         AND id NOT IN (SELECT property_id FROM block_property_values)",
        rusqlite::params![block_id, tag],
    )?;
    let _ = sync_tx.0.try_send(());
    Ok(())
}

/// Rename `old_name` to `new_name` everywhere a tag string appears: on
/// `block_tags`, on `tag_properties` (preserving the schema binding),
/// and inside any `block_search_queries.query_json` that references the
/// tag in a `kind: "tag"` filter node. Bumps `updated_at` on every block
/// touched so the org-sync watcher rewrites the file with the new tag
/// names. Rejects empty names, no-ops on identical names, and refuses to
/// rename onto an existing tag (caller can manually re-tag if a merge is
/// desired).
#[tauri::command]
pub fn rename_tag(
    old_name: String,
    new_name: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<(), AppError> {
    if new_name.trim().is_empty() {
        return Err(AppError::InvalidInput("tag name cannot be empty".into()));
    }
    if old_name == new_name {
        return Ok(());
    }

    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();

    // Collision guard: refuse if anything already uses new_name.
    let collision: i64 = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM block_tags WHERE tag = ?1) \
             + EXISTS(SELECT 1 FROM tag_properties WHERE tag = ?1)",
            rusqlite::params![new_name],
            |r| r.get(0),
        )
        .unwrap_or(0);
    if collision > 0 {
        return Err(AppError::InvalidInput(format!(
            "tag '{}' already exists",
            new_name
        )));
    }

    // Block-tag membership.
    conn.execute(
        "UPDATE block_tags SET tag = ?1 WHERE tag = ?2",
        rusqlite::params![new_name, old_name],
    )?;

    // Schema binding.
    conn.execute(
        "UPDATE tag_properties SET tag = ?1 WHERE tag = ?2",
        rusqlite::params![new_name, old_name],
    )?;

    // Search-node queries: rewrite tag-kind filter nodes naming the old tag.
    rewrite_saved_queries(&conn, "tag", "tag", &old_name, &new_name, now)?;

    // Bump every block now carrying the renamed tag so the org rewriter
    // emits the new heading-tag string.
    conn.execute(
        "UPDATE blocks SET updated_at = ?1 \
         WHERE id IN (SELECT block_id FROM block_tags WHERE tag = ?2)",
        rusqlite::params![now, new_name],
    )?;

    let _ = sync_tx.0.try_send(());
    Ok(())
}

/// Recursively walk a saved filter's JSON, rewriting any node of the given
/// `kind` whose `field` equals `old` so that it becomes `new`. Returns true
/// if at least one node was rewritten.
///
/// Used for both identities a query can name by string:
///   - `{"kind":"tag","tag":"<name>"}` — tag rename
///   - `{"kind":"property","key":"<name>"}` — property rename, since stored
///     queries name properties by key rather than UUID (decision [130])
///
/// Walks the JSON generically rather than round-tripping through the typed
/// filter enum, so a field this code doesn't know about can't be dropped on
/// the way through.
fn rewrite_filter_field(
    v: &mut serde_json::Value,
    kind: &str,
    field: &str,
    old: &str,
    new: &str,
) -> bool {
    match v {
        serde_json::Value::Object(map) => {
            let mut changed = false;
            let is_target_node = map
                .get("kind")
                .and_then(|k| k.as_str())
                .map(|k| k == kind)
                .unwrap_or(false);
            if is_target_node {
                if let Some(found) = map.get_mut(field) {
                    if found.as_str() == Some(old) {
                        *found = serde_json::Value::String(new.to_string());
                        changed = true;
                    }
                }
            }
            for (_, val) in map.iter_mut() {
                if rewrite_filter_field(val, kind, field, old, new) {
                    changed = true;
                }
            }
            changed
        }
        serde_json::Value::Array(arr) => {
            let mut changed = false;
            for val in arr.iter_mut() {
                if rewrite_filter_field(val, kind, field, old, new) {
                    changed = true;
                }
            }
            changed
        }
        _ => false,
    }
}

/// Rewrite every saved search query that names `old` via `kind`/`field`.
/// Shared by the tag and property rename paths — both have to keep saved
/// searches pointing at the thing the user renamed, or the search silently
/// stops matching.
fn rewrite_saved_queries(
    conn: &rusqlite::Connection,
    kind: &str,
    field: &str,
    old: &str,
    new: &str,
    now: i64,
) -> Result<(), AppError> {
    let rows: Vec<(String, String)> = {
        let mut stmt = conn.prepare("SELECT block_id, query_json FROM block_search_queries")?;
        let iter = stmt.query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?;
        let mut out = Vec::new();
        for r in iter {
            out.push(r?);
        }
        out
    };
    for (block_id, json_text) in rows {
        let mut value: serde_json::Value = match serde_json::from_str(&json_text) {
            Ok(v) => v,
            // Malformed JSON: leave it. set_block_kind clears such rows itself.
            Err(_) => continue,
        };
        if rewrite_filter_field(&mut value, kind, field, old, new) {
            let updated = serde_json::to_string(&value).map_err(|e| {
                AppError::InvalidInput(format!("re-serialize search query: {e}"))
            })?;
            conn.execute(
                "UPDATE block_search_queries SET query_json = ?1, updated_at = ?2 WHERE block_id = ?3",
                rusqlite::params![updated, now, block_id],
            )?;
            // Bump the search-node block so org-sync picks up the JSON.
            conn.execute(
                "UPDATE blocks SET updated_at = ?1 WHERE id = ?2",
                rusqlite::params![now, block_id],
            )?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod rewrite_filter_field_tests {
    use super::*;

    #[test]
    fn rewrites_property_key_node() {
        let mut v: serde_json::Value = serde_json::from_str(
            r#"{"kind":"property","key":"RATING","op":"gte","values":[]}"#,
        )
        .unwrap();
        assert!(rewrite_filter_field(&mut v, "property", "key", "RATING", "Score"));
        assert_eq!(v["key"], serde_json::Value::String("Score".into()));
    }

    #[test]
    fn leaves_legacy_uuid_property_nodes_untouched() {
        // Queries written before the key migration name the definition by
        // UUID. A rename must not disturb them — they resolve by id.
        let json = r#"{"kind":"property","propertyId":"a1000000-0000-4000-a000-000000000005","op":"gte","values":[]}"#;
        let mut v: serde_json::Value = serde_json::from_str(json).unwrap();
        assert!(!rewrite_filter_field(&mut v, "property", "key", "RATING", "Score"));
        assert_eq!(
            v["propertyId"],
            serde_json::Value::String("a1000000-0000-4000-a000-000000000005".into())
        );
    }

    #[test]
    fn property_rename_does_not_touch_same_named_tag() {
        // A tag and a property can share a name; renaming one must not
        // rewrite the other.
        let mut v: serde_json::Value = serde_json::from_str(
            r#"{"kind":"all","children":[{"kind":"tag","tag":"status"},{"kind":"property","key":"status","op":"exists","values":[]}]}"#,
        )
        .unwrap();
        assert!(rewrite_filter_field(&mut v, "property", "key", "status", "state"));
        assert_eq!(v["children"][0]["tag"], serde_json::Value::String("status".into()));
        assert_eq!(v["children"][1]["key"], serde_json::Value::String("state".into()));
    }

    #[test]
    fn rewrites_top_level_tag_node() {
        let mut v: serde_json::Value =
            serde_json::from_str(r#"{"kind":"tag","tag":"old"}"#).unwrap();
        assert!(rewrite_filter_field(&mut v, "tag", "tag", "old", "new"));
        assert_eq!(v["tag"], serde_json::Value::String("new".into()));
    }

    #[test]
    fn leaves_unrelated_tag_nodes_untouched() {
        let mut v: serde_json::Value =
            serde_json::from_str(r#"{"kind":"tag","tag":"other"}"#).unwrap();
        assert!(!rewrite_filter_field(&mut v, "tag", "tag", "old", "new"));
        assert_eq!(v["tag"], serde_json::Value::String("other".into()));
    }

    #[test]
    fn rewrites_nested_in_all_group() {
        let mut v: serde_json::Value = serde_json::from_str(
            r#"{"kind":"all","children":[{"kind":"tag","tag":"old"},{"kind":"tag","tag":"keep"}]}"#,
        )
        .unwrap();
        assert!(rewrite_filter_field(&mut v, "tag", "tag", "old", "new"));
        assert_eq!(v["children"][0]["tag"], serde_json::Value::String("new".into()));
        assert_eq!(v["children"][1]["tag"], serde_json::Value::String("keep".into()));
    }

    #[test]
    fn does_not_touch_property_tag_field_lookalikes() {
        // A `kind: "property"` node may legitimately have a `tag`-named
        // sub-key in some user-authored shape. We only rewrite when
        // kind == "tag" specifically.
        let mut v: serde_json::Value = serde_json::from_str(
            r#"{"kind":"property","propertyId":"x","tag":"old","values":[]}"#,
        )
        .unwrap();
        assert!(!rewrite_filter_field(&mut v, "tag", "tag", "old", "new"));
        assert_eq!(v["tag"], serde_json::Value::String("old".into()));
    }
}

#[tauri::command]
pub fn search_blocks(
    query: String,
    state: State<DbState>,
) -> Result<Vec<BlockWithPlacement>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());

    // Escape FTS5 special characters and add prefix matching
    let fts_query = format!(
        "\"{}\"*",
        query.replace('"', "\"\"")
    );
    let tag_pattern = format!("%{}%", query);

    // LEFT JOIN against the canonical placement (Library wins, else
    // oldest) so orphan blocks — most importantly property-value blocks
    // that intentionally have no placement — still surface in mention
    // search. NULL placement fields are coerced to safe defaults; the
    // mention-insertion path only reads `block.id`, so synthetic
    // placement metadata is harmless.
    let mut stmt = conn.prepare(
        "SELECT b.id, b.content, b.type, b.created_at, b.updated_at,
                COALESCE(p.id, '') AS p_id,
                b.id AS p_block_id,
                p.parent_id,
                COALESCE(p.position, '') AS p_position,
                COALESCE(p.created_at, b.created_at) AS p_created_at,
                (SELECT COUNT(*) FROM placements WHERE block_id = b.id) AS placement_count,
                (SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = b.id) AS prop_value_refs,
                b.kind
         FROM blocks b
         LEFT JOIN placements p ON p.id = (
             SELECT id FROM placements
             WHERE block_id = b.id
             ORDER BY (parent_id = ?3) DESC, created_at ASC
             LIMIT 1
         )
         WHERE (
             b.rowid IN (SELECT rowid FROM blocks_fts WHERE blocks_fts MATCH ?1)
             OR EXISTS (
                 SELECT 1 FROM block_tags bt WHERE bt.block_id = b.id AND bt.tag LIKE ?2
             )
         )
         AND b.id NOT IN (SELECT block_id FROM trash)
         ORDER BY b.updated_at DESC
         LIMIT 20",
    )?;
    let results = stmt.query_map(rusqlite::params![fts_query, tag_pattern, LIBRARY_BLOCK_ID], |row| {
        let placement_count: i64 = row.get(10)?;
        let prop_value_refs: i64 = row.get(11)?;
        Ok(BlockWithPlacement {
            block: Block {
                id: row.get(0)?,
                content: row.get(1)?,
                block_type: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
                kind: row.get(12)?,
                template_tag: None,
            },
            placement: Placement {
                id: row.get(5)?,
                block_id: row.get(6)?,
                parent_id: row.get(7)?,
                position: row.get(8)?,
                created_at: row.get(9)?,
                // Search results — reify rule isn't reachable here.
                is_reference: false,
            },
            placement_count,
            prop_value_ref_count: prop_value_refs,
            reference_count: placement_count + prop_value_refs,
            tags: Vec::new(),
            ancestors: Vec::new(),
        })
    })?;
    let mut items = Vec::new();
    for r in results {
        items.push(r?);
    }
    let ids: Vec<&str> = items.iter().map(|i| i.block.id.as_str()).collect();
    let mention_counts = crate::commands::placements::batch_count_block_mentions(&conn, &ids);

    // Batch-load tags so mention / global-search rows can render the
    // block's #tags inline without a per-row fetch. One IN-list query
    // for the whole result set.
    let mut tag_map: std::collections::HashMap<String, Vec<String>> =
        std::collections::HashMap::new();
    if !ids.is_empty() {
        let placeholders = vec!["?"; ids.len()].join(",");
        let sql = format!(
            "SELECT block_id, tag FROM block_tags
             WHERE block_id IN ({})
             ORDER BY tag ASC",
            placeholders
        );
        if let Ok(mut stmt) = conn.prepare(&sql) {
            let params: Vec<&dyn rusqlite::ToSql> =
                ids.iter().map(|s| s as &dyn rusqlite::ToSql).collect();
            if let Ok(rows) = stmt.query_map(rusqlite::params_from_iter(params), |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            }) {
                for row in rows.flatten() {
                    tag_map.entry(row.0).or_default().push(row.1);
                }
            }
        }
    }

    // Batch-walk ancestor chains for breadcrumb display. Reuses the same
    // helper that powers the references panel breadcrumbs.
    let parent_ids: Vec<Option<String>> = items
        .iter()
        .map(|i| i.placement.parent_id.clone())
        .collect();
    let ancestor_map =
        crate::commands::placements::build_ancestor_paths(&conn, &parent_ids);

    for item in items.iter_mut() {
        if let Some(c) = mention_counts.get(&item.block.id) {
            item.reference_count += c;
        }
        if let Some(tags) = tag_map.remove(&item.block.id) {
            item.tags = tags;
        }
        if let Some(pid) = item.placement.parent_id.as_ref() {
            if let Some(entries) = ancestor_map.get(pid) {
                item.ancestors = entries.clone();
            }
        }
    }
    Ok(items)
}

/// Count visible "renderings" of this block: outline placements +
/// property-value references. Drives the clone-bullet decision in both
/// outline rows and property-value rows: a block with `> 1` rendering is
/// rendered as a diamond (one of multiple); `<= 1` rendering stays round
/// (this is the only rendering, or an unplaced/private orphan). Mentions
/// are excluded — they're inline links that don't render the block's
/// structure, so they don't make the block a clone in the bullet sense.
#[tauri::command]
pub fn get_rendering_count(id: String, state: State<DbState>) -> Result<i64, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let placements: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM placements WHERE block_id = ?1",
            [&id],
            |row| row.get(0),
        )
        .unwrap_or(0);
    let prop_refs: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = ?1",
            [&id],
            |row| row.get(0),
        )
        .unwrap_or(0);
    Ok(placements + prop_refs)
}

/// Count placements that anchor this block somewhere in the tree. Used to
/// drive the property-value clone-bullet decision: a value pointing to a
/// block with `>= 1` placement is shared with the rest of the workspace
/// (a clone-display); orphan targets stay round.
#[tauri::command]
pub fn get_placement_count(id: String, state: State<DbState>) -> Result<i64, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM placements WHERE block_id = ?1",
            [&id],
            |row| row.get(0),
        )
        .unwrap_or(0);
    Ok(count)
}

/// Total references to a block: outline placements + appearances as a
/// property value + inline mentions in other blocks. Used by
/// property-value rows (which don't get the count from a listing query)
/// to render the reference badge.
#[tauri::command]
pub fn get_reference_count(id: String, state: State<DbState>) -> Result<i64, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let placements: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM placements WHERE block_id = ?1",
            [&id],
            |row| row.get(0),
        )
        .unwrap_or(0);
    let prop_refs: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = ?1",
            [&id],
            |row| row.get(0),
        )
        .unwrap_or(0);
    let mentions = crate::commands::placements::count_block_mentions(&conn, &id);
    Ok(placements + prop_refs + mentions)
}

/// For a block that has no placement (e.g. an orphan property-value block),
/// return the id of the block that owns the property field referencing it,
/// so the UI can navigate "to where this block is visible". Returns None if
/// no such reference exists.
#[tauri::command]
pub fn find_property_owner(
    block_id: String,
    state: State<DbState>,
) -> Result<Option<String>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let owner: Option<String> = conn
        .query_row(
            "SELECT bp.block_id
             FROM block_property_values bpv
             JOIN block_properties bp ON bp.id = bpv.property_id
             WHERE bpv.ref_block_id = ?1
             LIMIT 1",
            [&block_id],
            |row| row.get::<_, String>(0),
        )
        .ok();
    Ok(owner)
}

#[tauri::command]
pub fn get_block(id: String, state: State<DbState>) -> Result<Block, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let block = conn.query_row(
        "SELECT id, content, type, created_at, updated_at, kind FROM blocks WHERE id = ?1",
        [&id],
        |row| {
            Ok(Block {
                id: row.get(0)?,
                content: row.get(1)?,
                block_type: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
                kind: row.get(5)?,
                template_tag: None,
            })
        },
    ).map_err(|_| AppError::NotFound(id))?;
    Ok(block)
}

#[tauri::command]
pub fn create_block(
    content: String,
    block_type: Option<String>,
    parent_id: Option<String>,
    position: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<BlockWithPlacement, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());

    // Reject direct children under calendar-managed blocks.
    // Only calendar commands (get_or_create_today) may create year/month/day blocks.
    // Users may only create children under day blocks.
    if let Some(ref pid) = parent_id {
        if pid == DAYS_BLOCK_ID {
            return Err(AppError::InvalidInput(
                "Cannot create blocks directly under Calendar. Use the calendar to navigate to a day.".to_string(),
            ));
        }
        // Check if parent is a year or month block (child or grandchild of Calendar)
        let is_year: bool = conn
            .query_row(
                "SELECT COUNT(*) FROM placements WHERE block_id = ?1 AND parent_id = ?2",
                rusqlite::params![pid, DAYS_BLOCK_ID],
                |row| row.get::<_, i64>(0),
            )
            .unwrap_or(0) > 0;
        if is_year {
            return Err(AppError::InvalidInput(
                "Cannot create blocks directly under a calendar year. Navigate to a specific day.".to_string(),
            ));
        }
        // Check if parent is a month block (grandchild of Calendar)
        let is_month: bool = conn
            .query_row(
                "SELECT COUNT(*) FROM placements p1 \
                 JOIN placements p2 ON p2.block_id = p1.parent_id \
                 WHERE p1.block_id = ?1 AND p2.parent_id = ?2",
                rusqlite::params![pid, DAYS_BLOCK_ID],
                |row| row.get::<_, i64>(0),
            )
            .unwrap_or(0) > 0;
        if is_month {
            return Err(AppError::InvalidInput(
                "Cannot create blocks directly under a calendar month. Navigate to a specific day.".to_string(),
            ));
        }
    }

    let now = now_ms();
    let block_id = Uuid::new_v4().to_string();
    let placement_id = Uuid::new_v4().to_string();

    conn.execute(
        "INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)",
        rusqlite::params![block_id, content, block_type, now],
    )?;

    // `parent_id = None` means "orphan block, not placed in the tree" —
    // used for property-value blocks whose only existence is the prop@
    // reference in another block's drawer. Skip the placements insert in
    // that case; callers that want a tree node must pass a real parent.
    let placement_count = if parent_id.is_some() {
        conn.execute(
            "INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
            rusqlite::params![placement_id, block_id, parent_id, position, now],
        )?;
        1
    } else {
        0
    };

    // Template-content authoring: if this block was created inside a tag
    // block's subtree, broadcast the current template to every block
    // tagged with that tag. This is what makes "default content" feel
    // alive — adding a new line to a tag's template instantly seeds it
    // on every existing tagged node.
    if let Some(ref pid) = parent_id {
        if let Ok(Some((_, tag))) = resolve_tag_for_template_block(&conn, pid) {
            sync_tag_template(&conn, &tag, now)?;
        }
    }

    let result = BlockWithPlacement {
        block: Block {
            id: block_id.clone(),
            content,
            block_type,
            kind: None,
            created_at: now,
            updated_at: now,
            template_tag: None,
        },
        placement: Placement {
            id: placement_id,
            block_id,
            parent_id,
            position,
            created_at: now,
            // Fresh block = its own home, not a reference to anything.
            is_reference: false,
        },
        placement_count,
        // Newly-created blocks have no property-value references yet.
        prop_value_ref_count: 0,
        reference_count: placement_count,
        tags: Vec::new(),
        ancestors: Vec::new(),
    };

    let _ = sync_tx.0.try_send(());

    Ok(result)
}

#[tauri::command]
pub fn update_block(
    id: String,
    content: String,
    block_type: Option<String>,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<Block, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();

    // Property-definition rename collision check. Property defs are
    // matched by name via `find_or_create_property_definition`; two
    // defs sharing a name produces undefined lookup behavior. When this
    // block is a property def and the new name (trimmed) is already
    // owned by a different def, reject the rename. Caller surfaces the
    // error inline.
    let is_property_def: i64 = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM property_definitions WHERE id = ?1)",
            [&id],
            |r| r.get(0),
        )
        .unwrap_or(0);
    if is_property_def > 0 {
        let trimmed = content.trim();
        if !trimmed.is_empty() {
            let collision: i64 = conn
                .query_row(
                    "SELECT EXISTS( \
                       SELECT 1 FROM property_definitions pd \
                       JOIN blocks b ON b.id = pd.id \
                       WHERE b.content = ?1 AND pd.id != ?2 \
                         AND b.id NOT IN (SELECT block_id FROM trash))",
                    rusqlite::params![trimmed, id],
                    |r| r.get(0),
                )
                .unwrap_or(0);
            if collision > 0 {
                return Err(AppError::InvalidInput(format!(
                    "Property \"{}\" already exists.",
                    trimmed
                )));
            }
        }
    }

    // Capture the pre-update content so we can decide which template
    // copies are still "unedited" (i.e., match the source) and should
    // therefore receive the new content. Copies that have diverged from
    // the source's old content are user-edited and stay put.
    let prior_content: Option<String> = conn
        .query_row(
            "SELECT content FROM blocks WHERE id = ?1",
            [&id],
            |row| row.get(0),
        )
        .ok();

    let rows = conn.execute(
        "UPDATE blocks SET content = ?1, type = ?2, updated_at = ?3 WHERE id = ?4",
        rusqlite::params![content, block_type, now, id],
    )?;

    if rows == 0 {
        return Err(AppError::NotFound(id));
    }

    // If this block is a template source (has copies elsewhere via
    // `template_source_id`), propagate the content change to copies
    // that haven't been edited by the user. The "unedited" gate is
    // `copy.content == prior_content` — copies that already diverged
    // from the source represent user authorship and must not be
    // overwritten. Without this, users would have to type their template
    // names twice (once at the source, once on every existing copy),
    // and the bullet-but-no-content rendering bug returns.
    if let Some(prior) = &prior_content {
        if prior != &content {
            conn.execute(
                "UPDATE blocks SET content = ?1, updated_at = ?2 \
                 WHERE template_source_id = ?3 AND content = ?4 \
                   AND id NOT IN (SELECT block_id FROM trash)",
                rusqlite::params![content, now, id, prior],
            )?;
        }
    }

    // When the edit is on a tag-template node (descendant of a tag
    // block under the Tags anchor), re-run the tag-wide sync. The
    // create_block hook above only seeds non-empty sources, so a
    // brand-new template item is born blank → unseeded; the user's
    // first keystroke into it lands here, which is when the sync
    // should propagate. Idempotent for non-template blocks (resolves
    // to None and does nothing).
    if let Ok(Some((_, tag))) = resolve_tag_for_template_block(&conn, &id) {
        // Skip when the source is still empty — same rule as
        // ensure_template_seeded — and when prior_content was already
        // non-empty (in which case the in-place propagation above
        // covered it; running sync would be redundant).
        if !content.is_empty() && prior_content.as_deref().unwrap_or("").is_empty() {
            sync_tag_template(&conn, &tag, now)?;
        }
    }

    let block = conn.query_row(
        "SELECT id, content, type, created_at, updated_at, kind FROM blocks WHERE id = ?1",
        [&id],
        |row| {
            Ok(Block {
                id: row.get(0)?,
                content: row.get(1)?,
                block_type: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
                kind: row.get(5)?,
                template_tag: None,
            })
        },
    )?;

    // Keep block_property_values.value in sync when this block is referenced.
    // Strip inline-link pills out of the content first: the value field is
    // the rendered LABEL of `[[id:VALUE_BLOCK][label]]` in the holder's
    // drawer, not a verbatim copy of the block. Storing pill source here
    // would make the serializer wrap it again — `[[id:VALUE_BLOCK][text
    // [[id:Y][m]]]]` — and the parser would chop at the inner `]`,
    // splitting a single value into multiple corrupted entries.
    //
    // Restrict the update to values whose current label still matches the
    // OLD canonical's label — those are default-labeled mentions that
    // should follow the canonical. Custom labels (where value.value
    // doesn't match the prior label) are preserved by the WHERE clause,
    // so a user-customized property-value label survives canonical
    // renames.
    let value_new_label = crate::commands::placements::strip_org_links(&content);
    let value_old_label = crate::commands::placements::strip_org_links(
        prior_content.as_deref().unwrap_or(""),
    );
    if !value_old_label.is_empty() && value_old_label != value_new_label {
        conn.execute(
            "UPDATE block_property_values SET value = ?1, updated_at = ?2
             WHERE ref_block_id = ?3 AND value = ?4",
            rusqlite::params![value_new_label, now, id, value_old_label],
        )?;
    }

    // Label propagation across mentioning blocks. When the canonical's
    // content changes, every block that contains `[[id:<id>][oldLabel]]`
    // — i.e. a *default-labeled* mention — needs its saved content
    // rewritten so the link's label catches up to the new canonical.
    // Custom-labeled mentions (`[[id:<id>][somethingElse]]`) are
    // left alone by the substring match: the old pattern simply doesn't
    // appear in their content.
    //
    // Why this lives in the data layer rather than the runtime:
    //   - `useAutoRenamePills` only updates pills in *mounted* rows. If
    //     the user renames a canonical while a mentioning block is
    //     unmounted (closed reference panel, hoisted elsewhere,
    //     pinned-tree-only), the saved content drifts. When the row
    //     eventually mounts, the runtime classification sees a
    //     mismatch and treats the (now-stale) default label as custom
    //     — auto-rename never catches up.
    //   - Doing this server-side keeps the saved content the
    //     source-of-truth invariant: default mentions ALWAYS match the
    //     canonical's current label in storage. The classification
    //     heuristic at mount time then works reliably.
    //   - Custom labels (selection-mention with kept selected text;
    //     future explicit aliases) are preserved by definition — the
    //     substring match misses them.
    if let Some(prior) = prior_content.as_deref() {
        if !prior.is_empty() && prior != content {
            let old_label = crate::org::flatten_org_label(prior);
            let new_label = crate::org::flatten_org_label(&content);
            if !old_label.is_empty() && old_label != new_label {
                let old_pattern = format!("[[id:{}][{}]]", id, old_label);
                let new_pattern = format!("[[id:{}][{}]]", id, new_label);
                // FTS-prefilter to candidate blocks containing the id literal.
                // Saves a full table scan; final `contains` check below
                // narrows to actual matches.
                let fts_query = format!("\"{}\"", id);
                let mut stmt = conn.prepare(
                    "SELECT b.id, b.content FROM blocks b
                     WHERE b.rowid IN (SELECT rowid FROM blocks_fts WHERE blocks_fts MATCH ?1)
                       AND b.id NOT IN (SELECT block_id FROM trash)
                       AND b.id != ?2",
                )?;
                let candidates: Vec<(String, String)> = stmt
                    .query_map(rusqlite::params![fts_query, id], |row| {
                        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
                    })?
                    .filter_map(|r| r.ok())
                    .collect();
                drop(stmt);
                for (other_id, other_content) in candidates {
                    if !other_content.contains(&old_pattern) {
                        continue;
                    }
                    let updated = other_content.replace(&old_pattern, &new_pattern);
                    conn.execute(
                        "UPDATE blocks SET content = ?1, updated_at = ?2 WHERE id = ?3",
                        rusqlite::params![updated, now, other_id],
                    )?;
                }
            }
        }
    }

    // If this block is a property definition, update block_properties.key
    // for all properties referencing this definition.
    conn.execute(
        "UPDATE block_properties SET key = ?1, updated_at = ?2 WHERE property_id = ?3",
        rusqlite::params![content, now, id],
    )?;

    let _ = sync_tx.0.try_send(());

    Ok(block)
}

/// Convert the first whole-word case-insensitive occurrence of
/// `target_label` in `source_block_id`'s content into an org link
/// `[[id:<target_block_id>][<matched text>]]`. Spans already inside an
/// existing `[[id:...]]` link are skipped, so the operation is idempotent
/// against repeat clicks. Returns the updated block.
#[tauri::command]
pub fn link_unlinked_mention(
    source_block_id: String,
    target_block_id: String,
    target_label: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<Block, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();

    let content: String = conn
        .query_row(
            "SELECT content FROM blocks WHERE id = ?1",
            [&source_block_id],
            |row| row.get(0),
        )
        .map_err(|_| AppError::NotFound(source_block_id.clone()))?;

    let new_content = match splice_first_whole_word(&content, &target_label, &target_block_id) {
        Some(s) => s,
        None => return Err(AppError::InvalidInput(
            "no unlinked mention found in source block".to_string(),
        )),
    };

    conn.execute(
        "UPDATE blocks SET content = ?1, updated_at = ?2 WHERE id = ?3",
        rusqlite::params![new_content, now, source_block_id],
    )?;

    let block = conn.query_row(
        "SELECT id, content, type, created_at, updated_at, kind FROM blocks WHERE id = ?1",
        [&source_block_id],
        |row| {
            Ok(Block {
                id: row.get(0)?,
                content: row.get(1)?,
                block_type: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
                kind: row.get(5)?,
                template_tag: None,
            })
        },
    )?;

    let _ = sync_tx.0.try_send(());
    Ok(block)
}

/// Find the first whole-word, case-insensitive occurrence of `label` in
/// `content` that is not already inside an `[[id:...]]` link, and replace
/// it with `[[id:<target_id>][<matched>]]`. The matched casing from the
/// source is preserved as the link label so the visible text doesn't
/// shift. Returns None if no unlinked occurrence exists.
///
/// UTF-8 safe: walks character boundaries and uses `char::is_alphanumeric`
/// for word-edge detection, so non-ASCII text (e.g. "não", "café") doesn't
/// panic on byte slicing.
fn splice_first_whole_word(content: &str, label: &str, target_id: &str) -> Option<String> {
    if label.is_empty() {
        return None;
    }
    let label_lower = label.to_lowercase();
    let lower = content.to_lowercase();
    let n = label_lower.len();
    let total = lower.len();

    // Helper: is the char at byte index `idx` (or the char before/after
    // the slice) alphanumeric? Returns false for "outside the string"
    // and for non-alphanumerics (which act as word edges).
    let char_at = |s: &str, idx: usize| -> Option<char> {
        if idx >= s.len() { return None; }
        s[idx..].chars().next()
    };
    let char_before = |s: &str, idx: usize| -> Option<char> {
        if idx == 0 { return None; }
        s[..idx].chars().next_back()
    };

    let mut skip_until: Option<usize> = None;

    // Iterate at char boundaries only.
    for (i, _) in content.char_indices() {
        if i + n > total {
            break;
        }
        // If we're inside an existing org link span, skip past it.
        if let Some(end) = skip_until {
            if i < end {
                continue;
            }
            skip_until = None;
        }
        if content[i..].starts_with("[[id:") {
            if let Some(close) = content[i..].find("]]") {
                skip_until = Some(i + close + 2);
                continue;
            }
        }
        // Whole-word boundary check + case-insensitive match.
        let end = i + n;
        // `end` must land on a char boundary in `lower` before we can
        // slice or compare. `lower` and `content` share byte offsets only
        // for ASCII text, so use `lower` for the slice and `content` for
        // word-boundary char inspection (its boundaries match `i`).
        if !lower.is_char_boundary(end) {
            continue;
        }
        if &lower[i..end] != label_lower.as_str() {
            continue;
        }
        let before_ok = char_before(content, i)
            .map_or(true, |c| !c.is_alphanumeric());
        let after_ok = char_at(content, end)
            .map_or(true, |c| !c.is_alphanumeric());
        if !before_ok || !after_ok {
            continue;
        }
        let matched = &content[i..end];
        let mut out = String::with_capacity(content.len() + target_id.len() + 8);
        out.push_str(&content[..i]);
        out.push_str("[[id:");
        out.push_str(target_id);
        out.push_str("][");
        out.push_str(matched);
        out.push_str("]]");
        out.push_str(&content[end..]);
        return Some(out);
    }
    None
}

#[cfg(test)]
mod splice_first_whole_word_tests {
    use super::splice_first_whole_word;

    #[test]
    fn replaces_first_whole_word_match() {
        let out = splice_first_whole_word("I love Calvino's work", "Calvino", "abc-123").unwrap();
        assert_eq!(out, "I love [[id:abc-123][Calvino]]'s work");
    }

    #[test]
    fn case_insensitive_match_preserves_original_casing() {
        let out = splice_first_whole_word("Reading CALVINO today", "calvino", "abc-123").unwrap();
        assert_eq!(out, "Reading [[id:abc-123][CALVINO]] today");
    }

    #[test]
    fn skips_existing_link_with_same_target() {
        let s = "before [[id:abc-123][Calvino]] middle Calvino after";
        let out = splice_first_whole_word(s, "Calvino", "abc-123").unwrap();
        assert_eq!(out, "before [[id:abc-123][Calvino]] middle [[id:abc-123][Calvino]] after");
    }

    #[test]
    fn ignores_substring_match() {
        // "calv" appears inside "Calvino" but is not a whole word — no match.
        let result = splice_first_whole_word("I love Calvino", "calv", "abc-123");
        assert!(result.is_none());
    }

    #[test]
    fn returns_none_when_no_match() {
        assert!(splice_first_whole_word("nothing here", "Calvino", "abc-123").is_none());
    }

    #[test]
    fn handles_multibyte_text_safely() {
        // The Portuguese "não" contains a 2-byte char. The matcher must
        // walk char boundaries — byte-level indexing would panic here.
        let s = "e se eu falar sobre o marcus rivera mas não linkar?";
        let out = splice_first_whole_word(s, "marcus rivera", "abc-123").unwrap();
        assert!(out.contains("[[id:abc-123][marcus rivera]]"));
        assert!(out.contains("não")); // surrounding text preserved
    }

    #[test]
    fn matches_multi_word_label() {
        let out = splice_first_whole_word("hello marcus rivera!", "marcus rivera", "id-1").unwrap();
        assert_eq!(out, "hello [[id:id-1][marcus rivera]]!");
    }
}

#[tauri::command]
pub fn get_blocks_by_tag(
    tag: String,
    state: State<DbState>,
) -> Result<Vec<crate::commands::placements::ReferenceEntry>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    // One row per tagged block, at its canonical placement (Library wins;
    // otherwise oldest). Same rule as `pick_canonical_placement` in
    // commands/placements.rs — applied here in bulk so the Tagged blocks
    // listing isn't multiplied by clones.
    let mut stmt = conn.prepare(
        "SELECT b.id, b.content, b.type, b.created_at, b.updated_at,
                p.id, p.block_id, p.parent_id, p.position, p.created_at,
                (SELECT COUNT(*) FROM placements WHERE block_id = b.id) AS placement_count,
                (SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = b.id) AS prop_value_refs,
                b.kind
         FROM blocks b
         JOIN placements p ON p.id = (
             SELECT id FROM placements
             WHERE block_id = b.id
             ORDER BY (parent_id = ?2) DESC, created_at ASC
             LIMIT 1
         )
         JOIN block_tags bt ON bt.block_id = b.id
         WHERE bt.tag = ?1
         AND b.id NOT IN (SELECT block_id FROM trash)
         ORDER BY b.updated_at DESC
         LIMIT 200",
    )?;
    let results = stmt.query_map(rusqlite::params![&tag, LIBRARY_BLOCK_ID], |row| {
        let placement_count: i64 = row.get(10)?;
        let prop_value_refs: i64 = row.get(11)?;
        Ok((
            Block {
                id: row.get(0)?,
                content: row.get(1)?,
                block_type: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
                kind: row.get(12)?,
                template_tag: None,
            },
            Placement {
                id: row.get(5)?,
                block_id: row.get(6)?,
                parent_id: row.get(7)?,
                position: row.get(8)?,
                created_at: row.get(9)?,
                // get_blocks_by_tag listing — reify rule isn't reachable here.
                is_reference: false,
            },
            placement_count,
            placement_count + prop_value_refs,
        ))
    })?;
    let mut rows: Vec<(Block, Placement, i64, i64)> = Vec::new();
    for r in results { rows.push(r?); }

    let parent_ids: Vec<Option<String>> = rows.iter().map(|r| r.1.parent_id.clone()).collect();
    let ancestor_map = crate::commands::placements::build_ancestor_paths(&conn, &parent_ids);

    Ok(rows.into_iter().map(|(block, placement, placement_count, reference_count)| {
        let reference_count = reference_count
            + crate::commands::placements::count_block_mentions(&conn, &block.id);
        let ancestors = placement
            .parent_id
            .as_ref()
            .and_then(|pid| ancestor_map.get(pid))
            .cloned()
            .unwrap_or_default();
        crate::commands::placements::ReferenceEntry {
            block,
            placement,
            placement_count,
            reference_count,
            ancestors,
        }
    }).collect())
}

// ---------------------------------------------------------------------------
// Tag-property linking (replaces tag_schemas)
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn get_tag_schema(
    tag: String,
    state: State<DbState>,
) -> Result<Vec<TagSchemaProperty>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    get_tag_schema_inner(&conn, &tag)
}

#[tauri::command]
pub fn add_tag_property(
    tag: String,
    property_id: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<Vec<TagSchemaProperty>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();
    // Get next position
    let max_pos: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(position), -1) FROM tag_properties WHERE tag = ?1",
            rusqlite::params![tag],
            |row| row.get(0),
        )
        .unwrap_or(-1);
    conn.execute(
        "INSERT OR IGNORE INTO tag_properties (tag, property_id, position, created_at) VALUES (?1, ?2, ?3, ?4)",
        rusqlite::params![tag, property_id, max_pos + 1, now],
    )?;
    // Re-home the property def under the Properties anchor if its placement
    // there has gone missing (def was created earlier, then removed from
    // the Properties listing). Without this, binding the def to a tag
    // schema leaves it invisible — `useChildren(PROPERTIES_BLOCK_ID)` won't
    // surface it and the schema row renders as a blank placeholder.
    let has_placement: bool = conn
        .query_row(
            "SELECT 1 FROM placements WHERE block_id = ?1 AND parent_id = ?2 LIMIT 1",
            rusqlite::params![property_id, PROPERTIES_BLOCK_ID],
            |_| Ok(()),
        )
        .is_ok();
    if !has_placement {
        let max_props_pos: i64 = conn
            .query_row(
                "SELECT COALESCE(MAX(CAST(position AS INTEGER)), -1) FROM placements WHERE parent_id = ?1",
                rusqlite::params![PROPERTIES_BLOCK_ID],
                |row| row.get(0),
            )
            .unwrap_or(-1);
        let placement_id = Uuid::new_v4().to_string();
        let pos = format!("a{}", max_props_pos + 1);
        conn.execute(
            "INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
            rusqlite::params![placement_id, property_id, PROPERTIES_BLOCK_ID, pos, now],
        )?;
    }
    // Get property name for the key column
    let key_name: String = conn
        .query_row("SELECT content FROM blocks WHERE id = ?1", [&property_id], |r| r.get(0))
        .unwrap_or_default();
    // Seed empty property on all existing blocks with this tag (in a single transaction)
    conn.execute_batch("BEGIN;")?;
    let block_ids: Vec<String> = {
        let mut stmt = conn.prepare("SELECT block_id FROM block_tags WHERE tag = ?1")?;
        let ids: Result<Vec<String>, _> = stmt
            .query_map([&tag], |row| row.get(0))?
            .collect();
        ids?
    };
    for block_id in &block_ids {
        // Existing 'trashed' rows (preserved from a previous removal) get
        // revived back to 'tag' so the user's old values reappear under the
        // restored schema entry. Fresh blocks get a new empty 'tag' row.
        let existing_source: Option<String> = conn
            .query_row(
                "SELECT source FROM block_properties WHERE block_id = ?1 AND property_id = ?2",
                rusqlite::params![block_id, property_id],
                |row| row.get(0),
            )
            .ok();
        match existing_source.as_deref() {
            None => {
                let prop_id = uuid::Uuid::new_v4().to_string();
                conn.execute(
                    "INSERT INTO block_properties (id, block_id, key, value, source, property_id, created_at, updated_at) \
                     VALUES (?1, ?2, ?3, '', 'tag', ?4, ?5, ?5)",
                    rusqlite::params![prop_id, block_id, key_name, property_id, now],
                )?;
            }
            Some("trashed") => {
                conn.execute(
                    "UPDATE block_properties SET source = 'tag', updated_at = ?1 \
                     WHERE block_id = ?2 AND property_id = ?3",
                    rusqlite::params![now, block_id, property_id],
                )?;
            }
            _ => {}
        }
    }
    conn.execute_batch("COMMIT;")?;
    let _ = sync_tx.0.try_send(());
    // Return updated schema
    get_tag_schema_inner(&conn, &tag)
}

#[tauri::command]
pub fn remove_tag_property(
    tag: String,
    property_id: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<Vec<TagSchemaProperty>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();
    conn.execute(
        "DELETE FROM tag_properties WHERE tag = ?1 AND property_id = ?2",
        rusqlite::params![tag, property_id],
    )?;
    // Properties with no values are removed entirely; properties that hold a
    // user-set value are kept but flipped to 'trashed' so the UI can flag
    // them as orphaned-from-schema.
    conn.execute(
        "DELETE FROM block_properties
         WHERE property_id = ?1 AND source = 'tag'
         AND block_id IN (SELECT block_id FROM block_tags WHERE tag = ?2)
         AND id NOT IN (SELECT property_id FROM block_property_values)",
        rusqlite::params![property_id, tag],
    )?;
    conn.execute(
        "UPDATE block_properties SET source = 'trashed', updated_at = ?1
         WHERE property_id = ?2 AND source = 'tag'
         AND block_id IN (SELECT block_id FROM block_tags WHERE tag = ?3)",
        rusqlite::params![now, property_id, tag],
    )?;
    let _ = sync_tx.0.try_send(());
    get_tag_schema_inner(&conn, &tag)
}

// Keep old commands as wrappers for backward compat. `prop_type` is honored
// only when a fresh property definition is created — for an existing
// definition (matched by name), the type stays put. Edit the type
// explicitly via update_property_definition.
#[tauri::command]
pub fn add_schema_property(
    tag: String,
    key: String,
    prop_type: Option<String>,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<Vec<TagSchemaProperty>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();
    let def_id = find_or_create_property_definition(&conn, &key, now, prop_type.as_deref())?;
    drop(conn);
    add_tag_property(tag, def_id, state, sync_tx)
}

#[tauri::command]
pub fn remove_schema_property(
    tag: String,
    key: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<Vec<TagSchemaProperty>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    // Find property definition by name
    let def_id: Option<String> = conn
        .query_row(
            "SELECT pd.id FROM property_definitions pd \
             JOIN blocks b ON b.id = pd.id \
             WHERE b.content = ?1",
            rusqlite::params![key],
            |row| row.get(0),
        )
        .ok();
    drop(conn);
    if let Some(did) = def_id {
        remove_tag_property(tag, did, state, sync_tx)
    } else {
        let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
        get_tag_schema_inner(&conn, &tag)
    }
}

fn get_tag_schema_inner(conn: &rusqlite::Connection, tag: &str) -> Result<Vec<TagSchemaProperty>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT tp.tag, tp.property_id, tp.position, tp.required, tp.created_at \
         FROM tag_properties tp \
         WHERE tp.tag = ?1 \
         ORDER BY tp.position ASC",
    )?;
    let results = stmt.query_map([tag], |row| {
        let required_val: i64 = row.get(3)?;
        Ok(TagSchemaProperty {
            tag: row.get(0)?,
            property_id: row.get(1)?,
            position: row.get(2)?,
            required: required_val != 0,
            created_at: row.get(4)?,
        })
    })?;
    let mut items = Vec::new();
    for r in results { items.push(r?); }
    Ok(items)
}

#[tauri::command]
pub fn update_tag_property_required(
    tag: String,
    property_id: String,
    required: bool,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    conn.execute(
        "UPDATE tag_properties SET required = ?1 WHERE tag = ?2 AND property_id = ?3",
        rusqlite::params![if required { 1 } else { 0 }, tag, property_id],
    )?;
    let _ = sync_tx.0.try_send(());
    Ok(())
}

/// Reorder a tag's schema rows. `ordered_property_ids` is the full
/// new ordering — every property id currently bound to the tag must
/// appear exactly once. Positions are assigned 0..N matching the
/// supplied order. The user invokes this from TagSchemaList via
/// Cmd+↑/↓ on a focused schema row. See architecture-audit R10 for
/// the larger refactor (schema bindings as `is_reference=1`
/// placements under the tag block) that would let the canvas-level
/// reorder hooks just work, retiring this command.
#[tauri::command]
pub fn reorder_tag_properties(
    tag: String,
    ordered_property_ids: Vec<String>,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<(), AppError> {
    let mut conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let tx = conn.transaction()?;
    for (idx, pid) in ordered_property_ids.iter().enumerate() {
        tx.execute(
            "UPDATE tag_properties SET position = ?1 WHERE tag = ?2 AND property_id = ?3",
            rusqlite::params![idx as i64, tag, pid],
        )?;
    }
    tx.commit()?;
    let _ = sync_tx.0.try_send(());
    Ok(())
}

/// Return the set of required property definitions on `tag` that
/// `block_id` has not yet filled. A property counts as filled when at
/// least one `block_property_values` row carries a non-empty `value`
/// (post-trim) OR a non-null `ref_block_id`. The frontend uses this to
/// drive the inline apply-tag prompt. Boolean properties are excluded
/// — they're always "filled" by definition (true / false).
#[tauri::command]
pub fn get_missing_required_props(
    block_id: String,
    tag: String,
    state: State<DbState>,
) -> Result<Vec<MissingRequiredProp>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let mut stmt = conn.prepare(
        "SELECT tp.property_id, b.content, pd.type, pd.multi \
         FROM tag_properties tp \
         JOIN blocks b ON b.id = tp.property_id \
         JOIN property_definitions pd ON pd.id = tp.property_id \
         WHERE tp.tag = ?1 \
           AND tp.required = 1 \
           AND pd.type != 'boolean' \
           AND NOT EXISTS ( \
             SELECT 1 FROM block_property_values bpv \
             JOIN block_properties bp ON bp.id = bpv.property_id \
             WHERE bp.block_id = ?2 \
               AND bp.property_id = tp.property_id \
               AND (TRIM(bpv.value) != '' OR bpv.ref_block_id IS NOT NULL) \
           ) \
         ORDER BY tp.position ASC",
    )?;
    let results = stmt.query_map(rusqlite::params![tag, block_id], |row| {
        let multi_val: i64 = row.get(3)?;
        Ok(MissingRequiredProp {
            property_id: row.get(0)?,
            name: row.get(1)?,
            property_type: row.get(2)?,
            property_multi: multi_val != 0,
        })
    })?;
    let mut items = Vec::new();
    for r in results { items.push(r?); }
    Ok(items)
}

#[tauri::command]
pub fn search_tags(query: String, state: State<DbState>) -> Result<Vec<String>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let pattern = if query.is_empty() {
        String::from("%")
    } else {
        format!("%{}%", query.to_lowercase())
    };
    // Tags are first-class blocks under the Tags anchor (their schema
    // and template content live there). The canonical roster is that
    // set of children, not `block_tags` — which only records *usage*
    // and would erase a tag the moment the user removes it from every
    // block. Union with `block_tags` covers any legacy tags that never
    // got a tag block (pre-Stage 2 data) and won't be re-created until
    // someone re-applies them.
    let mut stmt = conn.prepare(
        "SELECT DISTINCT tag FROM ( \
           SELECT b.content AS tag FROM placements p \
             JOIN blocks b ON b.id = p.block_id \
             WHERE p.parent_id = ?1 AND b.id NOT IN (SELECT block_id FROM trash) \
           UNION \
           SELECT tag FROM block_tags \
         ) WHERE LOWER(tag) LIKE ?2 \
         ORDER BY tag LIMIT 30",
    )?;
    let tags = stmt
        .query_map(rusqlite::params![TAGS_BLOCK_ID, pattern], |row| row.get(0))?
        .collect::<Result<Vec<String>, _>>()?;
    Ok(tags)
}

/// Tags whose schema contains *every* property in `property_ids`. Used by the
/// search setup panel to constrain tag suggestions to those compatible with
/// already-selected property filters under match-all mode.
#[tauri::command]
pub fn get_tags_with_properties(
    property_ids: Vec<String>,
    state: State<DbState>,
) -> Result<Vec<String>, AppError> {
    if property_ids.is_empty() {
        return Ok(Vec::new());
    }
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let placeholders = std::iter::repeat("?")
        .take(property_ids.len())
        .collect::<Vec<_>>()
        .join(",");
    let sql = format!(
        "SELECT tag FROM tag_properties \
         WHERE property_id IN ({}) \
         GROUP BY tag \
         HAVING COUNT(DISTINCT property_id) = ?{} \
         ORDER BY tag",
        placeholders,
        property_ids.len() + 1,
    );
    let mut stmt = conn.prepare(&sql)?;
    let mut params: Vec<Box<dyn rusqlite::ToSql>> = property_ids
        .iter()
        .map(|p| Box::new(p.clone()) as Box<dyn rusqlite::ToSql>)
        .collect();
    params.push(Box::new(property_ids.len() as i64));
    let param_refs: Vec<&dyn rusqlite::ToSql> = params.iter().map(|p| p.as_ref()).collect();
    let tags = stmt
        .query_map(param_refs.as_slice(), |row| row.get::<_, String>(0))?
        .collect::<Result<Vec<String>, _>>()?;
    Ok(tags)
}

// ---------------------------------------------------------------------------
// Property values
// ---------------------------------------------------------------------------

fn load_property_values(conn: &rusqlite::Connection, property_id: &str) -> Result<Vec<PropertyValue>, rusqlite::Error> {
    let mut stmt = conn.prepare(
        "SELECT id, property_id, value, ref_block_id, position, created_at, updated_at
         FROM block_property_values WHERE property_id = ?1 ORDER BY position ASC",
    )?;
    let results = stmt.query_map([property_id], |row| {
        Ok(PropertyValue {
            id: row.get(0)?,
            property_id: row.get(1)?,
            value: row.get(2)?,
            ref_block_id: row.get(3)?,
            position: row.get(4)?,
            created_at: row.get(5)?,
            updated_at: row.get(6)?,
        })
    })?;
    let mut items = Vec::new();
    for r in results { items.push(r?); }
    Ok(items)
}

#[tauri::command]
pub fn get_block_properties(
    block_id: String,
    state: State<DbState>,
) -> Result<Vec<BlockProperty>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());

    // Single query: properties + definition type/multi + per-tag
    // required-flag (Stage 6) via LEFT JOIN. `is_required` is true when
    // this block carries at least one tag that marks this property as
    // required on its tag_properties row. Trashed property defs are
    // excluded so the property row disappears from the block's table
    // as soon as the user trashes the def under the Properties anchor
    // (same effect as clicking the row's × button — the binding goes
    // away, the values stay on disk if the def is restored later).
    let mut stmt = conn.prepare(
        "SELECT bp.id, bp.block_id, bp.key, bp.source, bp.property_id,
                bp.created_at, bp.updated_at,
                COALESCE(pd.type, 'text'), COALESCE(pd.multi, 1),
                EXISTS(
                  SELECT 1 FROM tag_properties tp
                  WHERE tp.property_id = bp.property_id
                    AND tp.required = 1
                    AND tp.tag IN (SELECT tag FROM block_tags WHERE block_id = bp.block_id)
                ) AS is_required
         FROM block_properties bp
         LEFT JOIN property_definitions pd ON pd.id = bp.property_id
         WHERE bp.block_id = ?1
           AND (bp.property_id IS NULL
                OR bp.property_id NOT IN (SELECT block_id FROM trash))
         ORDER BY bp.created_at ASC",
    )?;
    let rows: Vec<(String, String, String, String, Option<String>, i64, i64, String, i64, i64)> =
        stmt.query_map([&block_id], |row| {
            Ok((
                row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?,
                row.get(4)?, row.get(5)?, row.get(6)?, row.get(7)?, row.get(8)?,
                row.get(9)?,
            ))
        })?.filter_map(|r| r.ok()).collect();

    if rows.is_empty() {
        return Ok(Vec::new());
    }

    // Bulk-load all values for this block's properties in one query
    let mut val_stmt = conn.prepare(
        "SELECT bpv.property_id, bpv.id, bpv.value, bpv.ref_block_id,
                bpv.position, bpv.created_at, bpv.updated_at
         FROM block_property_values bpv
         WHERE bpv.property_id IN (SELECT id FROM block_properties WHERE block_id = ?1)
         ORDER BY bpv.property_id, bpv.position ASC",
    )?;
    let mut values_map: std::collections::HashMap<String, Vec<PropertyValue>> =
        std::collections::HashMap::new();
    for row in val_stmt.query_map([&block_id], |row| {
        Ok((
            row.get::<_, String>(0)?,
            PropertyValue {
                id: row.get(1)?,
                property_id: row.get(0)?,
                value: row.get(2)?,
                ref_block_id: row.get(3)?,
                position: row.get(4)?,
                created_at: row.get(5)?,
                updated_at: row.get(6)?,
            },
        ))
    })? {
        if let Ok((prop_id, pv)) = row {
            values_map.entry(prop_id).or_default().push(pv);
        }
    }

    let mut items = Vec::new();
    for (id, bid, key, source, prop_def_id, created_at, updated_at, prop_type, multi, is_required) in rows {
        items.push(BlockProperty {
            id: id.clone(),
            block_id: bid,
            property_id: prop_def_id,
            key,
            property_type: prop_type,
            property_multi: multi != 0,
            is_required: is_required != 0,
            source,
            values: values_map.remove(&id).unwrap_or_default(),
            created_at,
            updated_at,
        });
    }
    Ok(items)
}

#[tauri::command]
pub fn set_block_property(
    block_id: String,
    key: String,
    value: String,
    source: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<BlockProperty, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();
    // Find property definition by name
    let prop_def_id: Option<String> = conn
        .query_row(
            "SELECT pd.id FROM property_definitions pd JOIN blocks b ON b.id = pd.id WHERE b.content = ?1",
            rusqlite::params![key],
            |row| row.get(0),
        )
        .ok();
    // Upsert the block_properties row.
    let existing: Option<(String, i64)> = conn
        .query_row(
            "SELECT id, created_at FROM block_properties WHERE block_id = ?1 AND key = ?2",
            rusqlite::params![block_id, key],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .ok();
    let (prop_id, prop_created_at) = if let Some((id, ca)) = existing {
        conn.execute(
            "UPDATE block_properties SET value = ?1, updated_at = ?2, property_id = ?3 WHERE id = ?4",
            rusqlite::params![value, now, prop_def_id, id],
        )?;
        (id, ca)
    } else {
        let pid = uuid::Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO block_properties (id, block_id, key, value, source, property_id, created_at, updated_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
            rusqlite::params![pid, block_id, key, value, source, prop_def_id, now],
        )?;
        (pid, now)
    };
    // Upsert a single value row (position 0).
    let existing_val_id: Option<String> = conn
        .query_row(
            "SELECT id FROM block_property_values WHERE property_id = ?1 AND position = 0",
            rusqlite::params![prop_id],
            |row| row.get(0),
        )
        .ok();
    if let Some(vid) = existing_val_id {
        conn.execute(
            "UPDATE block_property_values SET value = ?1, ref_block_id = NULL, updated_at = ?2 WHERE id = ?3",
            rusqlite::params![value, now, vid],
        )?;
    } else {
        let vid = uuid::Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO block_property_values (id, property_id, value, ref_block_id, position, created_at, updated_at) \
             VALUES (?1, ?2, ?3, NULL, 0, ?4, ?4)",
            rusqlite::params![vid, prop_id, value, now],
        )?;
    }
    let values = load_property_values(&conn, &prop_id)?;
    let (property_type, property_multi) = if let Some(ref def_id) = prop_def_id {
        conn.query_row(
            "SELECT type, multi FROM property_definitions WHERE id = ?1",
            rusqlite::params![def_id],
            |row| {
                let t: String = row.get(0)?;
                let m: i64 = row.get(1)?;
                Ok((t, m != 0))
            },
        ).unwrap_or(("text".to_string(), true))
    } else {
        ("text".to_string(), true)
    };
    let prop = BlockProperty {
        id: prop_id,
        block_id,
        property_id: prop_def_id,
        key,
        property_type,
        property_multi,
        // set_block_property is rarely on a hot path that needs this
        // flag (the user just edited a value, so it's not empty). Read
        // it lazily via the get_block_properties path on next render
        // rather than re-joining here.
        is_required: false,
        source,
        values,
        created_at: prop_created_at,
        updated_at: now,
    };
    let _ = sync_tx.0.try_send(());
    Ok(prop)
}

#[tauri::command]
pub fn add_property_value(
    property_id: String,
    value: String,
    ref_block_id: Option<String>,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<PropertyValue, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();
    let max_pos: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(position), -1) FROM block_property_values WHERE property_id = ?1",
            rusqlite::params![property_id],
            |row| row.get(0),
        )
        .unwrap_or(-1);
    let position = max_pos + 1;
    let val_id = uuid::Uuid::new_v4().to_string();
    // Defensive: callers pass plain text in `value`, but if pill source
    // ever leaks in we'd round-trip into the same nested-link corruption
    // that update_block guards against. Strip pills here too.
    let value = crate::commands::placements::strip_org_links(&value);
    conn.execute(
        "INSERT INTO block_property_values (id, property_id, value, ref_block_id, position, created_at, updated_at) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
        rusqlite::params![val_id, property_id, value, ref_block_id, position, now],
    )?;
    conn.execute(
        "UPDATE block_properties SET value = ?1, updated_at = ?2 WHERE id = ?3",
        rusqlite::params![value, now, property_id],
    )?;
    // Property-value blocks are *not* automatically promoted to Library
    // citizens. They live only as `[[id:…][label]]` references in the
    // holder block's drawer, so they render as regular outline rows in
    // the field rather than clones of a Library entry. Users opt in to a
    // Library placement (and thus clone semantics) explicitly via
    // convert_to_clone or by mentioning an existing Library block.
    let _ = sync_tx.0.try_send(());
    Ok(PropertyValue {
        id: val_id,
        property_id,
        value,
        ref_block_id,
        position,
        created_at: now,
        updated_at: now,
    })
}

/// Repoint a property value to an existing block — the value-field analog of
/// "convert to clone" for outline rows. Used when a value's content reduces
/// to a single `[[id:UUID][label]]` link: instead of leaving the value as an
/// orphan block whose content happens to be a pill, we swap the value's
/// `ref_block_id` to the linked block (promoting it to a Library citizen so
/// it has a stable home), trash the abandoned orphan, and let the row re-
/// render against the canonical target.
#[tauri::command]
pub fn rebind_property_value_ref(
    value_id: String,
    new_ref_block_id: String,
    label: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();

    let old_ref: Option<String> = conn
        .query_row(
            "SELECT ref_block_id FROM block_property_values WHERE id = ?1",
            [&value_id],
            |row| row.get(0),
        )
        .ok()
        .flatten();

    let target_exists: bool = conn
        .query_row(
            "SELECT COUNT(*) FROM blocks WHERE id = ?1 AND id NOT IN (SELECT block_id FROM trash)",
            [&new_ref_block_id],
            |row| row.get::<_, i64>(0),
        )
        .unwrap_or(0)
        > 0;
    if !target_exists {
        return Err(AppError::NotFound(new_ref_block_id));
    }

    ensure_library_placement(&conn, &new_ref_block_id)?;

    conn.execute(
        "UPDATE block_property_values SET ref_block_id = ?1, value = ?2, updated_at = ?3 WHERE id = ?4",
        rusqlite::params![new_ref_block_id, label, now, value_id],
    )?;

    if let Some(old) = old_ref {
        if old != new_ref_block_id {
            // Trash the abandoned ref only if it was a private orphan with no
            // placements, no children, no remaining property-value users —
            // otherwise it's still legitimately reachable somewhere.
            let placements: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM placements WHERE block_id = ?1",
                    [&old],
                    |row| row.get(0),
                )
                .unwrap_or(0);
            let children: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM placements WHERE parent_id = ?1",
                    [&old],
                    |row| row.get(0),
                )
                .unwrap_or(0);
            let other_refs: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = ?1",
                    [&old],
                    |row| row.get(0),
                )
                .unwrap_or(0);
            if placements == 0 && children == 0 && other_refs == 0 {
                conn.execute(
                    "INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?1, ?2)",
                    rusqlite::params![old, now],
                )?;
            }
        }
    }

    let _ = sync_tx.0.try_send(());
    Ok(())
}

/// Re-attach a schema property to a block — the inverse of
/// `remove_block_property` for tag-bound properties. Inserts an empty
/// `block_properties` row with source='tag', mirroring what `add_tag`
/// does at the schema-binding level. Used by the properties section's
/// "tray" of removed-but-schema-defined properties: when the user
/// clicks `+ <Property>`, this command reseeds the row.
///
/// Idempotent: if the row already exists for this (block, property) the
/// call is a no-op. The caller is responsible for ensuring the property
/// is genuinely schema-defined on this block (i.e. one of the block's
/// tags binds it). The command itself doesn't enforce that — it'll
/// happily attach any property to any block, which is acceptable
/// because adhoc properties are also allowed.
#[tauri::command]
pub fn add_block_property(
    block_id: String,
    property_id: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();
    let exists: i64 = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM block_properties WHERE block_id = ?1 AND property_id = ?2)",
            rusqlite::params![block_id, property_id],
            |row| row.get(0),
        )
        .unwrap_or(0);
    if exists > 0 {
        return Ok(());
    }
    let key_name: String = conn
        .query_row(
            "SELECT content FROM blocks WHERE id = ?1",
            [&property_id],
            |row| row.get(0),
        )
        .map_err(|_| AppError::NotFound(property_id.clone()))?;
    let bp_id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO block_properties (id, block_id, key, value, source, property_id, created_at, updated_at) \
         VALUES (?1, ?2, ?3, '', 'tag', ?4, ?5, ?5)",
        rusqlite::params![bp_id, block_id, key_name, property_id, now],
    )?;
    let _ = sync_tx.0.try_send(());
    Ok(())
}

/// Delete a property entirely from a block, regardless of source. Removes
/// every `block_property_values` row for the property on this block, then
/// the `block_properties` row itself. Used by the block's properties
/// section "×" affordance, so a user can clean up orphaned properties left
/// behind by tag changes (or just clear an adhoc property in one click
/// rather than removing values one at a time).
///
/// Idempotent: if the property doesn't exist on the block the call is a
/// no-op.
#[tauri::command]
pub fn remove_block_property(
    block_id: String,
    property_id: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    // Collect bp.id for this (block, property_def) pair so we can
    // cascade delete the value rows by FK.
    let bp_id: Option<String> = conn
        .query_row(
            "SELECT id FROM block_properties WHERE block_id = ?1 AND property_id = ?2",
            rusqlite::params![block_id, property_id],
            |row| row.get(0),
        )
        .ok();
    if let Some(bpid) = bp_id {
        conn.execute(
            "DELETE FROM block_property_values WHERE property_id = ?1",
            rusqlite::params![bpid],
        )?;
        conn.execute(
            "DELETE FROM block_properties WHERE id = ?1",
            rusqlite::params![bpid],
        )?;
    }
    let _ = sync_tx.0.try_send(());
    Ok(())
}

#[tauri::command]
pub fn remove_property_value(
    value_id: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();
    let property_id: Option<String> = conn
        .query_row(
            "SELECT property_id FROM block_property_values WHERE id = ?1",
            rusqlite::params![value_id],
            |row| row.get(0),
        )
        .ok();
    conn.execute(
        "DELETE FROM block_property_values WHERE id = ?1",
        rusqlite::params![value_id],
    )?;
    if let Some(ref pid) = property_id {
        let first_value: String = conn
            .query_row(
                "SELECT value FROM block_property_values WHERE property_id = ?1 ORDER BY position ASC LIMIT 1",
                rusqlite::params![pid],
                |row| row.get(0),
            )
            .unwrap_or_default();
        conn.execute(
            "UPDATE block_properties SET value = ?1, updated_at = ?2 WHERE id = ?3",
            rusqlite::params![first_value, now, pid],
        )?;
    }
    let _ = sync_tx.0.try_send(());
    Ok(())
}

#[tauri::command]
pub fn reorder_property_values(
    property_id: String,
    value_ids: Vec<String>,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();
    for (i, vid) in value_ids.iter().enumerate() {
        conn.execute(
            "UPDATE block_property_values SET position = ?1, updated_at = ?2 WHERE id = ?3 AND property_id = ?4",
            rusqlite::params![i as i64, now, vid, property_id],
        )?;
    }
    let _ = sync_tx.0.try_send(());
    Ok(())
}

const PROPERTY_VALUE_SUGGESTIONS_SQL: &str =
    "SELECT DISTINCT b.id, b.content, b.type, b.created_at, b.updated_at, b.kind
     FROM blocks b
     JOIN block_property_values bpv ON bpv.ref_block_id = b.id
     JOIN block_properties bp ON bp.id = bpv.property_id
     WHERE bp.property_id = ?1
       AND (?2 IS NULL OR b.id != ?2)
       AND b.id NOT IN (SELECT block_id FROM trash)
       AND TRIM(b.content) != ''
       AND (?3 = '' OR b.content LIKE '%' || ?3 || '%' COLLATE NOCASE)
     ORDER BY b.updated_at DESC
     LIMIT 8";

pub(crate) fn property_value_suggestions(
    conn: &rusqlite::Connection,
    property_def_id: &str,
    query: &str,
    exclude_block_id: Option<&str>,
) -> Result<Vec<Block>, AppError> {
    let mut stmt = conn.prepare(PROPERTY_VALUE_SUGGESTIONS_SQL)?;
    let rows = stmt.query_map(
        rusqlite::params![property_def_id, exclude_block_id, query],
        |row| {
            Ok(Block {
                id: row.get(0)?,
                content: row.get(1)?,
                block_type: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
                kind: row.get(5)?,
                template_tag: None,
            })
        },
    )?;
    let mut out = Vec::new();
    for r in rows { out.push(r?); }
    Ok(out)
}

/// Suggestions for a property value field — returns blocks already used as
/// values for the same property definition anywhere in the workspace,
/// optionally filtered by a substring of the block's content. Drives the
/// "pick from prior values" picker; selecting a result rebinds this value's
/// ref_block_id to the chosen block via `rebind_property_value_ref` (which
/// promotes the chosen block to Library and trashes the abandoned orphan).
#[tauri::command]
pub fn get_property_value_suggestions(
    property_def_id: String,
    query: String,
    exclude_block_id: Option<String>,
    state: State<DbState>,
) -> Result<Vec<Block>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    property_value_suggestions(&conn, &property_def_id, &query, exclude_block_id.as_deref())
}

// ---------------------------------------------------------------------------
// Property definitions CRUD
// ---------------------------------------------------------------------------

fn find_or_create_property_definition(
    conn: &rusqlite::Connection,
    name: &str,
    now: i64,
    prop_type: Option<&str>,
) -> Result<String, AppError> {
    // Try to find existing
    let existing: Option<String> = conn
        .query_row(
            "SELECT pd.id FROM property_definitions pd \
             JOIN blocks b ON b.id = pd.id \
             WHERE b.content = ?1",
            rusqlite::params![name],
            |row| row.get(0),
        )
        .ok();
    if let Some(id) = existing {
        return Ok(id);
    }
    // Create new
    let def_id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?1, ?2, NULL, ?3, ?3)",
        rusqlite::params![def_id, name, now],
    )?;
    // Get next position under Properties
    let max_pos: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(CAST(position AS INTEGER)), -1) FROM placements WHERE parent_id = ?1",
            rusqlite::params![PROPERTIES_BLOCK_ID],
            |row| row.get(0),
        )
        .unwrap_or(-1);
    let placement_id = Uuid::new_v4().to_string();
    let pos = format!("a{}", max_pos + 1);
    conn.execute(
        "INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        rusqlite::params![placement_id, def_id, PROPERTIES_BLOCK_ID, pos, now],
    )?;
    let resolved_type = prop_type.unwrap_or("text");
    conn.execute(
        "INSERT INTO property_definitions (id, type, multi, created_at, updated_at) VALUES (?1, ?2, 1, ?3, ?3)",
        rusqlite::params![def_id, resolved_type, now],
    )?;
    Ok(def_id)
}

#[tauri::command]
pub fn create_property_definition(
    name: String,
    prop_type: String,
    multi: bool,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<PropertyDefinition, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();
    let def_id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?1, ?2, NULL, ?3, ?3)",
        rusqlite::params![def_id, name, now],
    )?;
    let max_pos: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(CAST(position AS INTEGER)), -1) FROM placements WHERE parent_id = ?1",
            rusqlite::params![PROPERTIES_BLOCK_ID],
            |row| row.get(0),
        )
        .unwrap_or(-1);
    let placement_id = Uuid::new_v4().to_string();
    let pos = format!("a{}", max_pos + 1);
    conn.execute(
        "INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        rusqlite::params![placement_id, def_id, PROPERTIES_BLOCK_ID, pos, now],
    )?;
    conn.execute(
        "INSERT INTO property_definitions (id, type, multi, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)",
        rusqlite::params![def_id, prop_type, if multi { 1 } else { 0 }, now],
    )?;
    let _ = sync_tx.0.try_send(());
    Ok(PropertyDefinition {
        id: def_id,
        name,
        prop_type,
        multi,
        created_at: now,
        updated_at: now,
    })
}

#[tauri::command]
pub fn update_property_definition(
    id: String,
    name: String,
    prop_type: String,
    multi: bool,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<PropertyDefinition, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();
    // Capture the old key before overwriting it — saved searches name
    // properties by key, so a rename has to carry them along.
    let old_name: Option<String> = conn
        .query_row("SELECT content FROM blocks WHERE id = ?1", [&id], |r| r.get(0))
        .ok();
    conn.execute(
        "UPDATE blocks SET content = ?1, updated_at = ?2 WHERE id = ?3",
        rusqlite::params![name, now, id],
    )?;
    conn.execute(
        "UPDATE property_definitions SET type = ?1, multi = ?2, updated_at = ?3 WHERE id = ?4",
        rusqlite::params![prop_type, if multi { 1 } else { 0 }, now, id],
    )?;
    // Update block_properties.key for all properties referencing this definition
    conn.execute(
        "UPDATE block_properties SET key = ?1, updated_at = ?2 WHERE property_id = ?3",
        rusqlite::params![name, now, id],
    )?;
    // Saved searches store the property *key* rather than its UUID
    // (decision [130]), which buys a readable `:QUERY:` line at the cost of
    // an identity that moves when the user renames. Carry them along, the
    // same way the tag rename path does — otherwise every saved search
    // naming this property silently stops matching.
    if let Some(old_name) = old_name.as_deref() {
        if old_name != name {
            rewrite_saved_queries(&conn, "property", "key", old_name, &name, now)?;
        }
    }
    let created_at: i64 = conn
        .query_row("SELECT created_at FROM blocks WHERE id = ?1", [&id], |r| r.get(0))
        .unwrap_or(now);
    let _ = sync_tx.0.try_send(());
    Ok(PropertyDefinition { id, name, prop_type, multi, created_at, updated_at: now })
}

#[tauri::command]
pub fn delete_property_definition(
    id: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();
    // Trash the block (cascades to property_definitions and tag_properties via FK)
    conn.execute(
        "INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?1, ?2)",
        rusqlite::params![id, now],
    )?;
    let _ = sync_tx.0.try_send(());
    Ok(())
}

#[tauri::command]
pub fn get_property_definitions(
    state: State<DbState>,
) -> Result<Vec<PropertyDefinition>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let mut stmt = conn.prepare(
        "SELECT pd.id, b.content, pd.type, pd.multi, pd.created_at, pd.updated_at \
         FROM property_definitions pd \
         JOIN blocks b ON b.id = pd.id \
         WHERE b.id NOT IN (SELECT block_id FROM trash) \
         ORDER BY pd.created_at ASC",
    )?;
    let results = stmt.query_map([], |row| {
        let multi_val: i64 = row.get(3)?;
        Ok(PropertyDefinition {
            id: row.get(0)?,
            name: row.get(1)?,
            prop_type: row.get(2)?,
            multi: multi_val != 0,
            created_at: row.get(4)?,
            updated_at: row.get(5)?,
        })
    })?;
    let mut items = Vec::new();
    for r in results { items.push(r?); }
    Ok(items)
}

#[tauri::command]
pub fn get_property_definition(
    id: String,
    state: State<DbState>,
) -> Result<PropertyDefinition, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let def = conn.query_row(
        "SELECT pd.id, b.content, pd.type, pd.multi, pd.created_at, pd.updated_at \
         FROM property_definitions pd \
         JOIN blocks b ON b.id = pd.id \
         WHERE pd.id = ?1",
        [&id],
        |row| {
            let multi_val: i64 = row.get(3)?;
            Ok(PropertyDefinition {
                id: row.get(0)?,
                name: row.get(1)?,
                prop_type: row.get(2)?,
                multi: multi_val != 0,
                created_at: row.get(4)?,
                updated_at: row.get(5)?,
            })
        },
    ).map_err(|_| AppError::NotFound(id))?;
    Ok(def)
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn get_or_create_today(
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<CalendarPath, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();

    // Get current date
    let today = chrono_today();
    let year_str = today.0.to_string();
    let month_str = MONTH_NAMES[(today.1 - 1) as usize].to_string();
    let day_str = today.2.to_string();

    // Find or create year block
    let year_id = find_or_create_calendar_child(&conn, DAYS_BLOCK_ID, &year_str, now)?;
    // Find or create month block
    let month_id = find_or_create_calendar_child(&conn, &year_id, &month_str, now)?;
    // Find or create day block
    let day_id = find_or_create_calendar_child(&conn, &month_id, &day_str, now)?;

    let _ = sync_tx.0.try_send(());

    Ok(CalendarPath { day_id, month_id, year_id })
}

/// Resolve today's day block id WITHOUT creating any calendar blocks.
/// Returns `Ok(None)` whenever any of the year/month/day blocks doesn't
/// already exist — callers that just want to check "are we on today?"
/// (e.g. the sidebar's Today button) shouldn't trigger lazy creation
/// as a side effect.
#[tauri::command]
pub fn peek_today(state: State<DbState>) -> Result<Option<CalendarPath>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let today = chrono_today();
    let year_str = today.0.to_string();
    let month_str = MONTH_NAMES[(today.1 - 1) as usize].to_string();
    let day_str = today.2.to_string();

    let Some(year_id) = find_calendar_child(&conn, DAYS_BLOCK_ID, &year_str)? else {
        return Ok(None);
    };
    let Some(month_id) = find_calendar_child(&conn, &year_id, &month_str)? else {
        return Ok(None);
    };
    let Some(day_id) = find_calendar_child(&conn, &month_id, &day_str)? else {
        return Ok(None);
    };
    Ok(Some(CalendarPath { day_id, month_id, year_id }))
}

fn find_calendar_child(
    conn: &rusqlite::Connection,
    parent_id: &str,
    content: &str,
) -> Result<Option<String>, AppError> {
    let existing: Option<String> = conn
        .query_row(
            "SELECT b.id FROM blocks b \
             JOIN placements p ON p.block_id = b.id \
             WHERE p.parent_id = ?1 AND b.content = ?2 \
             AND b.id NOT IN (SELECT block_id FROM trash)",
            [parent_id, content],
            |row| row.get(0),
        )
        .optional()?;
    Ok(existing)
}

#[tauri::command]
pub fn get_or_create_date(
    year: i32,
    month: u32,
    day: u32,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<CalendarPath, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();

    let year_str = year.to_string();
    let month_str = MONTH_NAMES[(month - 1) as usize].to_string();
    let day_str = day.to_string();

    let year_id = find_or_create_calendar_child(&conn, DAYS_BLOCK_ID, &year_str, now)?;
    let month_id = find_or_create_calendar_child(&conn, &year_id, &month_str, now)?;
    let day_id = find_or_create_calendar_child(&conn, &month_id, &day_str, now)?;

    let _ = sync_tx.0.try_send(());

    Ok(CalendarPath { day_id, month_id, year_id })
}

fn chrono_today() -> (i32, u32, u32) {
    // Use system time to get today's date
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    // Simple date calculation from Unix timestamp
    let days_since_epoch = (now / 86400) as i64;
    // Algorithm from Howard Hinnant's civil_from_days
    let z = days_since_epoch + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = (z - era * 146097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = (yoe as i64 + era * 400) as i32;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    let y = if m <= 2 { y + 1 } else { y };
    (y, m, d)
}

fn find_or_create_calendar_child(
    conn: &rusqlite::Connection,
    parent_id: &str,
    content: &str,
    now: i64,
) -> Result<String, AppError> {
    // Try to find existing child with this content
    let existing: Option<String> = conn
        .query_row(
            "SELECT b.id FROM blocks b \
             JOIN placements p ON p.block_id = b.id \
             WHERE p.parent_id = ?1 AND b.content = ?2 \
             AND b.id NOT IN (SELECT block_id FROM trash)",
            rusqlite::params![parent_id, content],
            |row| row.get(0),
        )
        .ok();
    if let Some(id) = existing {
        return Ok(id);
    }
    // Create new
    let block_id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?1, ?2, NULL, ?3, ?3)",
        rusqlite::params![block_id, content, now],
    )?;
    // Get next position
    let max_pos: String = conn
        .query_row(
            "SELECT COALESCE(MAX(position), 'a0') FROM placements WHERE parent_id = ?1",
            rusqlite::params![parent_id],
            |row| row.get(0),
        )
        .unwrap_or_else(|_| "a0".to_string());
    // Simple next position
    let next_pos = increment_position(&max_pos);
    let placement_id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        rusqlite::params![placement_id, block_id, parent_id, next_pos, now],
    )?;
    Ok(block_id)
}

fn increment_position(pos: &str) -> String {
    // Simple position increment: a0 → a1 → a2 → ... → a9 → b0 ...
    if pos.len() < 2 {
        return "a1".to_string();
    }
    let bytes = pos.as_bytes();
    let letter = bytes[0];
    let digit = bytes[bytes.len() - 1];
    if digit < b'9' {
        let mut s = pos[..pos.len() - 1].to_string();
        s.push((digit + 1) as char);
        s
    } else {
        let mut s = String::new();
        s.push((letter + 1) as char);
        s.push('0');
        s
    }
}

#[tauri::command]
pub fn get_calendar_tree(
    state: State<DbState>,
) -> Result<Vec<CalendarYear>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    // Get years (children of DAYS_BLOCK_ID)
    let mut year_stmt = conn.prepare(
        "SELECT b.id, b.content FROM blocks b \
         JOIN placements p ON p.block_id = b.id \
         WHERE p.parent_id = ?1 \
         AND b.id NOT IN (SELECT block_id FROM trash) \
         ORDER BY b.content ASC",
    )?;
    let years: Vec<(String, String)> = year_stmt
        .query_map([DAYS_BLOCK_ID], |r| Ok((r.get(0)?, r.get(1)?)))?
        .filter_map(|r| r.ok())
        .collect();

    let mut result = Vec::new();
    for (year_id, year_content) in &years {
        let year_num: i64 = year_content.parse().unwrap_or(0);
        // Get months
        let mut month_stmt = conn.prepare(
            "SELECT b.id, b.content FROM blocks b \
             JOIN placements p ON p.block_id = b.id \
             WHERE p.parent_id = ?1 \
             AND b.id NOT IN (SELECT block_id FROM trash) \
             ORDER BY p.position ASC",
        )?;
        let months: Vec<CalendarMonth> = month_stmt
            .query_map([year_id.as_str()], |r| {
                let id: String = r.get(0)?;
                let name: String = r.get(1)?;
                let month_num = MONTH_NAMES.iter().position(|m| *m == name).map(|i| (i + 1) as i64).unwrap_or(0);
                Ok(CalendarMonth { id, month: month_num, name })
            })?
            .filter_map(|r| r.ok())
            .collect();

        result.push(CalendarYear {
            id: year_id.clone(),
            year: year_num,
            months,
        });
    }
    Ok(result)
}

/// Direct-child counts for the day nodes of a given (year, month). Days
/// that don't yet exist as blocks (lazy-creation) are simply absent from
/// the returned map. The picker uses these counts to render a density
/// indicator under each day cell.
#[tauri::command]
pub fn get_day_child_counts(
    year: i32,
    month: u32,
    state: State<DbState>,
) -> Result<Vec<(u32, i64)>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());

    if month < 1 || month > 12 {
        return Ok(Vec::new());
    }
    let year_str = year.to_string();
    let month_str = MONTH_NAMES[(month - 1) as usize].to_string();

    // Resolve year and month blocks; missing → no counts.
    let year_id: Option<String> = conn
        .query_row(
            "SELECT b.id FROM blocks b \
             JOIN placements p ON p.block_id = b.id \
             WHERE p.parent_id = ?1 AND b.content = ?2 \
             AND b.id NOT IN (SELECT block_id FROM trash)",
            rusqlite::params![DAYS_BLOCK_ID, year_str],
            |row| row.get(0),
        )
        .ok();
    let Some(year_id) = year_id else { return Ok(Vec::new()) };

    let month_id: Option<String> = conn
        .query_row(
            "SELECT b.id FROM blocks b \
             JOIN placements p ON p.block_id = b.id \
             WHERE p.parent_id = ?1 AND b.content = ?2 \
             AND b.id NOT IN (SELECT block_id FROM trash)",
            rusqlite::params![year_id, month_str],
            |row| row.get(0),
        )
        .ok();
    let Some(month_id) = month_id else { return Ok(Vec::new()) };

    // For each day block under this month, count its direct children
    // (placements whose parent_id is the day block, excluding trashed
    // children). Days without children still surface with count=0; the
    // frontend skips zeros when rendering the density dot.
    let mut stmt = conn.prepare(
        "SELECT b.content,
                (SELECT COUNT(*) FROM placements cp
                 JOIN blocks cb ON cb.id = cp.block_id
                 WHERE cp.parent_id = b.id
                 AND cb.id NOT IN (SELECT block_id FROM trash)) AS child_count
         FROM blocks b
         JOIN placements p ON p.block_id = b.id
         WHERE p.parent_id = ?1
         AND b.id NOT IN (SELECT block_id FROM trash)",
    )?;
    let rows = stmt.query_map([month_id.as_str()], |row| {
        let content: String = row.get(0)?;
        let count: i64 = row.get(1)?;
        Ok((content, count))
    })?;

    let mut out: Vec<(u32, i64)> = Vec::new();
    for r in rows.flatten() {
        if let Ok(day) = r.0.parse::<u32>() {
            if day >= 1 && day <= 31 && r.1 > 0 {
                out.push((day, r.1));
            }
        }
    }
    Ok(out)
}

#[cfg(test)]
mod property_value_suggestions_tests {
    use super::property_value_suggestions;
    use rusqlite::Connection;

    fn seed_db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE blocks (
                id TEXT PRIMARY KEY,
                content TEXT NOT NULL DEFAULT '',
                type TEXT,
                kind TEXT,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
             );
             CREATE TABLE block_properties (
                id TEXT PRIMARY KEY,
                block_id TEXT NOT NULL,
                key TEXT NOT NULL,
                property_id TEXT,
                value TEXT NOT NULL DEFAULT '',
                source TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
             );
             CREATE TABLE block_property_values (
                id TEXT PRIMARY KEY,
                property_id TEXT NOT NULL,
                value TEXT NOT NULL DEFAULT '',
                ref_block_id TEXT,
                position INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
             );
             CREATE TABLE trash (
                block_id TEXT PRIMARY KEY,
                trashed_at INTEGER NOT NULL
             );",
        ).unwrap();
        conn
    }

    fn add_block(conn: &Connection, id: &str, content: &str, updated_at: i64) {
        conn.execute(
            "INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?1, ?2, NULL, ?3, ?3)",
            rusqlite::params![id, content, updated_at],
        ).unwrap();
    }

    fn add_block_property(conn: &Connection, id: &str, block_id: &str, property_def_id: &str) {
        conn.execute(
            "INSERT INTO block_properties (id, block_id, key, property_id, value, source, created_at, updated_at)
             VALUES (?1, ?2, 'author', ?3, '', 'tag', 0, 0)",
            rusqlite::params![id, block_id, property_def_id],
        ).unwrap();
    }

    fn add_property_value(conn: &Connection, id: &str, property_id: &str, ref_block_id: &str) {
        conn.execute(
            "INSERT INTO block_property_values (id, property_id, value, ref_block_id, position, created_at, updated_at)
             VALUES (?1, ?2, '', ?3, 0, 0, 0)",
            rusqlite::params![id, property_id, ref_block_id],
        ).unwrap();
    }

    #[test]
    fn returns_other_holders_values_for_same_property_def() {
        let conn = seed_db();
        // Two property holders share property def "author".
        add_block(&conn, "holder-a", "Book A", 0);
        add_block(&conn, "holder-b", "Book B", 0);
        // Value blocks (refs).
        add_block(&conn, "calvino", "Italo Calvino", 100);
        add_block(&conn, "borges", "Jorge Luis Borges", 200);

        add_block_property(&conn, "bp-a", "holder-a", "prop-author");
        add_block_property(&conn, "bp-b", "holder-b", "prop-author");

        add_property_value(&conn, "v-a", "bp-a", "calvino");
        add_property_value(&conn, "v-b", "bp-b", "borges");

        // Editing holder-a's slot (currently bound to "calvino"): suggestion
        // should surface "borges" (used by holder-b for the same prop def).
        let results = property_value_suggestions(&conn, "prop-author", "", Some("calvino")).unwrap();
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].id, "borges");
    }

    #[test]
    fn excludes_self_via_exclude_block_id() {
        let conn = seed_db();
        add_block(&conn, "holder-a", "Book A", 0);
        add_block(&conn, "calvino", "Italo Calvino", 100);
        add_block_property(&conn, "bp-a", "holder-a", "prop-author");
        add_property_value(&conn, "v-a", "bp-a", "calvino");

        let results = property_value_suggestions(&conn, "prop-author", "", Some("calvino")).unwrap();
        assert!(results.is_empty(), "the bound block must not appear in its own field's suggestions");
    }

    #[test]
    fn excludes_trashed_blocks() {
        let conn = seed_db();
        add_block(&conn, "holder-a", "Book A", 0);
        add_block(&conn, "calvino", "Italo Calvino", 100);
        add_block_property(&conn, "bp-a", "holder-a", "prop-author");
        add_property_value(&conn, "v-a", "bp-a", "calvino");
        conn.execute(
            "INSERT INTO trash (block_id, trashed_at) VALUES ('calvino', 0)",
            [],
        ).unwrap();

        let results = property_value_suggestions(&conn, "prop-author", "", None).unwrap();
        assert!(results.is_empty());
    }

    #[test]
    fn case_insensitive_substring_filter() {
        let conn = seed_db();
        add_block(&conn, "holder-a", "Book A", 0);
        add_block(&conn, "calvino", "Italo Calvino", 100);
        add_block(&conn, "borges", "Jorge Luis Borges", 200);
        add_block_property(&conn, "bp-a", "holder-a", "prop-author");
        add_property_value(&conn, "v-a", "bp-a", "calvino");
        add_property_value(&conn, "v-b", "bp-a", "borges");

        let results = property_value_suggestions(&conn, "prop-author", "ITA", None).unwrap();
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].id, "calvino");
    }

    #[test]
    fn excludes_empty_orphans() {
        let conn = seed_db();
        // Freshly-created value slot's orphan has empty content — must not be suggested.
        add_block(&conn, "holder-a", "Book A", 0);
        add_block(&conn, "empty", "", 100);
        add_block(&conn, "calvino", "Italo Calvino", 200);
        add_block_property(&conn, "bp-a", "holder-a", "prop-author");
        add_property_value(&conn, "v-empty", "bp-a", "empty");
        add_property_value(&conn, "v-cal", "bp-a", "calvino");

        let results = property_value_suggestions(&conn, "prop-author", "", None).unwrap();
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].id, "calvino");
    }

    #[test]
    fn does_not_cross_property_definitions() {
        let conn = seed_db();
        add_block(&conn, "holder-a", "Book A", 0);
        add_block(&conn, "holder-b", "Person B", 0);
        add_block(&conn, "calvino", "Italo Calvino", 100);
        add_block(&conn, "acme", "Acme", 200);
        add_block_property(&conn, "bp-a", "holder-a", "prop-author");
        add_block_property(&conn, "bp-b", "holder-b", "prop-employer");
        add_property_value(&conn, "v-a", "bp-a", "calvino");
        add_property_value(&conn, "v-b", "bp-b", "acme");

        let results = property_value_suggestions(&conn, "prop-author", "", None).unwrap();
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].id, "calvino");
    }
}
