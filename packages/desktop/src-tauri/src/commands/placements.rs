use crate::db::DbState;
use crate::error::AppError;
use crate::OrgSyncTx;
use crate::commands::blocks::{Block, BlockWithPlacement, Placement};
use std::collections::{HashMap, HashSet};
use std::time::{SystemTime, UNIX_EPOCH};
use rusqlite::{Connection, OptionalExtension};
use serde::Serialize;
use tauri::State;
use uuid::Uuid;

const ROOT_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000001";
const LIBRARY_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000002";
const DAYS_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000003";
const TAGS_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000004";
const PROPERTIES_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000005";
const FAVORITES_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000006";

fn is_anchor_id(id: &str) -> bool {
    id == ROOT_BLOCK_ID
        || id == LIBRARY_BLOCK_ID
        || id == DAYS_BLOCK_ID
        || id == TAGS_BLOCK_ID
        || id == PROPERTIES_BLOCK_ID
        || id == FAVORITES_BLOCK_ID
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

// Count placements of other (non-trashed) blocks whose content links to
// `block_id` via `[[id:…]]`. Each placement contributes one — a clone of
// a mentioning block counts as a separate occurrence, matching what the
// "Mentioned in" panel displays.
pub fn count_block_mentions(conn: &Connection, block_id: &str) -> i64 {
    let fts_query = format!("\"{}\"", block_id.replace('"', "\"\""));
    conn.query_row(
        "SELECT COUNT(*) FROM blocks b
         JOIN placements p ON p.block_id = b.id
         WHERE b.rowid IN (SELECT rowid FROM blocks_fts WHERE blocks_fts MATCH ?1)
         AND b.id != ?2
         AND b.id NOT IN (SELECT block_id FROM trash)",
        rusqlite::params![fts_query, block_id],
        |row| row.get::<_, i64>(0),
    )
    .unwrap_or(0)
}

// Batched version of `count_block_mentions`. Issues a single FTS query
// matching any of the target ids, then attributes mentions by parsing
// each matching block's content for `[[id:…]]` references. For a list
// of N target ids this replaces N FTS queries — a measurable win for
// the Library load path, where N is the number of direct children.
//
// Semantics match the per-id helper: each *placement* of a mentioning
// block contributes one to the target's count, regardless of how many
// times the target id appears in that block's content (so a mention
// repeated three times in the same content still counts as one — what
// the original COUNT(*) over an FTS-matched JOIN computed).
pub fn batch_count_block_mentions(
    conn: &Connection,
    block_ids: &[&str],
) -> HashMap<String, i64> {
    let mut counts: HashMap<String, i64> =
        block_ids.iter().map(|id| (id.to_string(), 0)).collect();
    if block_ids.is_empty() {
        return counts;
    }
    // Block ids are uuids — alphanumerics + dashes — so no FTS escaping
    // beyond the surrounding double quotes is needed.
    let id_terms: String = block_ids
        .iter()
        .map(|id| format!("\"{}\"", id))
        .collect::<Vec<_>>()
        .join(" OR ");
    let target_set: HashSet<&str> = block_ids.iter().copied().collect();

    let mut stmt = match conn.prepare(
        "SELECT b.id, b.content, COUNT(p.id) AS placement_count
         FROM blocks b
         JOIN placements p ON p.block_id = b.id
         WHERE b.rowid IN (SELECT rowid FROM blocks_fts WHERE blocks_fts MATCH ?1)
         AND b.id NOT IN (SELECT block_id FROM trash)
         GROUP BY b.id",
    ) {
        Ok(s) => s,
        Err(_) => return counts,
    };
    let rows = match stmt.query_map(rusqlite::params![id_terms], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, i64>(2)?,
        ))
    }) {
        Ok(r) => r,
        Err(_) => return counts,
    };

    for r in rows.flatten() {
        let (mentioning_id, content, placement_count) = r;
        let mut already_counted: HashSet<String> = HashSet::new();
        let mut pos = 0;
        while let Some(idx) = content[pos..].find("[[id:") {
            let start = pos + idx + 5;
            match content[start..].find(']') {
                Some(end_offset) => {
                    let end = start + end_offset;
                    let referenced = &content[start..end];
                    if referenced != mentioning_id
                        && target_set.contains(referenced)
                        && already_counted.insert(referenced.to_string())
                    {
                        if let Some(c) = counts.get_mut(referenced) {
                            *c += placement_count;
                        }
                    }
                    pos = end + 1;
                }
                None => break,
            }
        }
    }
    counts
}

#[tauri::command]
pub fn get_children(
    parent_id: Option<String>,
    state: State<DbState>,
) -> Result<Vec<BlockWithPlacement>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());

    // Property-value blocks (those used as values in property pills) live
    // under Library and are first-class browseable nodes — show them in
    // the listing alongside everything else.
    //
    // Tags are pulled in via GROUP_CONCAT so the row arrives with its
    // tags already populated. Without this, useTags fetches async after
    // mount and the row reflows once tags arrive — motion's layout
    // animations then visibly auto-animate the width change.
    let mut stmt = conn.prepare(
        "SELECT b.id, b.content, b.type, b.created_at, b.updated_at,
                p.id, p.block_id, p.parent_id, p.position, p.created_at,
                (SELECT COUNT(*) FROM placements WHERE block_id = b.id) AS placement_count,
                (SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = b.id) AS prop_value_refs,
                b.kind,
                (SELECT GROUP_CONCAT(tag, char(31)) FROM block_tags WHERE block_id = b.id) AS tags_csv,
                p.is_reference,
                b.template_tag
         FROM placements p
         JOIN blocks b ON b.id = p.block_id
         WHERE p.parent_id IS ?1
         AND b.id NOT IN (SELECT block_id FROM trash)
         ORDER BY p.position ASC",
    )?;

    let results = stmt.query_map(rusqlite::params![parent_id], |row| {
        let placement_count: i64 = row.get(10)?;
        let prop_value_refs: i64 = row.get(11)?;
        let tags_csv: Option<String> = row.get(13)?;
        let is_reference: i64 = row.get(14)?;
        let tags = tags_csv
            .map(|s| s.split('\u{1f}').map(|t| t.to_string()).collect::<Vec<String>>())
            .unwrap_or_default();
        Ok(BlockWithPlacement {
            block: Block {
                id: row.get(0)?,
                content: row.get(1)?,
                block_type: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
                kind: row.get(12)?,
                template_tag: row.get(15)?,
            },
            placement: Placement {
                id: row.get(5)?,
                block_id: row.get(6)?,
                parent_id: row.get(7)?,
                position: row.get(8)?,
                created_at: row.get(9)?,
                is_reference: is_reference != 0,
            },
            placement_count,
            prop_value_ref_count: prop_value_refs,
            reference_count: placement_count + prop_value_refs,
            tags,
            ancestors: Vec::new(),
        })
    })?;

    let mut items = Vec::new();
    for r in results {
        items.push(r?);
    }
    // One FTS query for the whole set instead of N — replaces what was
    // a per-row count_block_mentions call inside this loop. This is the
    // Library hot path; with hundreds of children, the savings are the
    // user-visible difference between "row data appears progressively"
    // and "row data lands in one frame".
    let ids: Vec<&str> = items.iter().map(|i| i.block.id.as_str()).collect();
    let mention_counts = batch_count_block_mentions(&conn, &ids);
    for item in items.iter_mut() {
        if let Some(c) = mention_counts.get(&item.block.id) {
            item.reference_count += c;
        }
    }
    Ok(items)
}

#[tauri::command]
pub fn create_placement(
    block_id: String,
    parent_id: Option<String>,
    position: String,
    #[allow(non_snake_case)] isReference: Option<bool>,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<Placement, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();
    let placement_id = Uuid::new_v4().to_string();
    let is_reference = isReference.unwrap_or(false);

    conn.execute(
        "INSERT INTO placements (id, block_id, parent_id, position, created_at, is_reference) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        rusqlite::params![placement_id, block_id, parent_id, position, now, if is_reference { 1 } else { 0 }],
    )?;

    let result = Placement {
        id: placement_id,
        block_id,
        parent_id,
        position,
        created_at: now,
        is_reference,
    };

    let _ = sync_tx.0.try_send(());

    Ok(result)
}

// Detach a single placement of a block. Used to delete *this rendering* of
// a clone without trashing the underlying block (which would wipe every
// other rendering too). Frontends should call this on multi-placement
// rows; trash_block remains the right call when only one placement exists.
#[tauri::command]
pub fn remove_placement(
    placement_id: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());

    let rows = conn.execute(
        "DELETE FROM placements WHERE id = ?1",
        [&placement_id],
    )?;
    if rows == 0 {
        return Err(AppError::NotFound(placement_id));
    }

    let _ = sync_tx.0.try_send(());

    Ok(())
}

#[tauri::command]
pub fn move_placement(
    placement_id: String,
    new_parent_id: Option<String>,
    new_position: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<Placement, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());

    let rows = conn.execute(
        "UPDATE placements SET parent_id = ?1, position = ?2 WHERE id = ?3",
        rusqlite::params![new_parent_id, new_position, placement_id],
    )?;

    if rows == 0 {
        return Err(AppError::NotFound(placement_id));
    }

    let placement = conn.query_row(
        "SELECT id, block_id, parent_id, position, created_at, is_reference FROM placements WHERE id = ?1",
        [&placement_id],
        |row| {
            let is_reference: i64 = row.get(5)?;
            Ok(Placement {
                id: row.get(0)?,
                block_id: row.get(1)?,
                parent_id: row.get(2)?,
                position: row.get(3)?,
                created_at: row.get(4)?,
                is_reference: is_reference != 0,
            })
        },
    )?;

    // Template broadcast: if the move puts the block inside a tag
    // block's subtree, push the resulting template state out to every
    // existing tagged block. Same hook as create_block — keeps tagged
    // nodes in sync with the canonical template.
    if let Some(ref pid) = new_parent_id {
        if let Ok(Some((_, tag))) =
            crate::commands::blocks::resolve_tag_for_template_block(&conn, pid)
        {
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as i64;
            crate::commands::blocks::sync_tag_template(&conn, &tag, now)?;
        }
    }

    let _ = sync_tx.0.try_send(());

    Ok(placement)
}

#[tauri::command]
pub fn get_backlinks(
    block_id: String,
    state: State<DbState>,
) -> Result<Vec<BlockWithPlacement>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());

    // Use FTS5 to find blocks whose content contains this block's UUID.
    // The UUID is quoted to be treated as a literal phrase by FTS5.
    let fts_query = format!("\"{}\"", block_id.replace('"', "\"\""));
    let mut stmt = conn.prepare(
        "SELECT b.id, b.content, b.type, b.created_at, b.updated_at,
                p.id, p.block_id, p.parent_id, p.position, p.created_at,
                (SELECT COUNT(*) FROM placements WHERE block_id = b.id) AS placement_count,
                (SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = b.id) AS prop_value_refs,
                b.kind
         FROM blocks b
         JOIN placements p ON p.block_id = b.id
         WHERE b.rowid IN (SELECT rowid FROM blocks_fts WHERE blocks_fts MATCH ?1)
         AND b.id != ?2
         AND b.id NOT IN (SELECT block_id FROM trash)
         ORDER BY p.position ASC",
    )?;

    let results = stmt.query_map(rusqlite::params![fts_query, block_id], |row| {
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
                // Backlinks listing — is_reference isn't used by the
                // reify rule (no child-add path here); default false is safe.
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
    let mention_counts = batch_count_block_mentions(&conn, &ids);
    for item in items.iter_mut() {
        if let Some(c) = mention_counts.get(&item.block.id) {
            item.reference_count += c;
        }
    }
    Ok(items)
}

#[tauri::command]
pub fn convert_to_clone(
    container_placement_id: String,
    referenced_block_id: String,
    library_position: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<BlockWithPlacement, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();

    // 1. Read the container placement to get parent_id, position, and container block_id.
    let (parent_id, position, container_block_id): (Option<String>, String, String) = conn
        .query_row(
            "SELECT parent_id, position, block_id FROM placements WHERE id = ?1",
            [&container_placement_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .map_err(|_| AppError::NotFound(container_placement_id.clone()))?;

    // 2. Check referenced block exists and is not trashed.
    let ref_exists: bool = conn
        .query_row(
            "SELECT COUNT(*) FROM blocks WHERE id = ?1 AND id NOT IN (SELECT block_id FROM trash)",
            [&referenced_block_id],
            |row| row.get::<_, i64>(0),
        )
        .unwrap_or(0) > 0;
    if !ref_exists {
        return Err(AppError::NotFound(referenced_block_id));
    }

    // 3. Pre-compute facts about the referenced block's existing placements
    // so we can satisfy `UNIQUE(block_id, parent_id)` without two competing
    // inserts. Two collisions historically caused the conversion to fail
    // silently and leave the linking block looking like a regular link:
    //   (a) container's parent IS Library and the ref had no Library
    //       placement — `ensure Library` and `INSERT new placement` would
    //       both target (ref, Library);
    //   (b) container's parent IS the same parent that already holds an
    //       existing placement of the ref (e.g. linking to a search node
    //       that already lives in Today from another block in Today).
    let has_library_placement: bool = conn
        .query_row(
            "SELECT COUNT(*) FROM placements WHERE block_id = ?1 AND parent_id = ?2",
            rusqlite::params![referenced_block_id, LIBRARY_BLOCK_ID],
            |row| row.get::<_, i64>(0),
        )
        .unwrap_or(0) > 0;

    // SQLite's `IS` matches NULL = NULL, mirroring the unique index's
    // semantics over a nullable parent_id. None for orphan/root parents.
    let existing_at_parent: Option<(String, String, i64)> = conn
        .query_row(
            "SELECT id, position, created_at FROM placements WHERE block_id = ?1 AND parent_id IS ?2",
            rusqlite::params![referenced_block_id, parent_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()?;

    let parent_is_library = parent_id.as_deref() == Some(LIBRARY_BLOCK_ID);

    // Skip the explicit Library ensure when the container itself lives in
    // Library — the new-placement insert below covers the invariant in one
    // step and avoids the double-insert collision. The Library placement is
    // a "filed under" entry, not a reference — keeps is_reference=0.
    if !has_library_placement && !parent_is_library {
        let lib_placement_id = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO placements (id, block_id, parent_id, position, created_at, is_reference) VALUES (?1, ?2, ?3, ?4, ?5, 0)",
            rusqlite::params![lib_placement_id, referenced_block_id, LIBRARY_BLOCK_ID, library_position, now],
        )?;
    }

    // 4. Either re-use the existing placement at this parent (dedupe) or
    // insert a new one at the container's slot. New placements created here
    // are *references* (is_reference=1) — the user @-mentioned the canonical
    // somewhere it didn't already live, and adding children at this
    // location should reify it locally rather than propagating to the
    // canonical's children list. Reused placements keep their existing flag.
    let (new_placement_id, resolved_position, resolved_created_at, resolved_is_reference) =
        if let Some((id, pos, created)) = existing_at_parent {
            let is_ref: i64 = conn
                .query_row(
                    "SELECT is_reference FROM placements WHERE id = ?1",
                    [&id],
                    |row| row.get(0),
                )
                .unwrap_or(0);
            (id, pos, created, is_ref != 0)
        } else {
            let new_id = Uuid::new_v4().to_string();
            conn.execute(
                "INSERT INTO placements (id, block_id, parent_id, position, created_at, is_reference) VALUES (?1, ?2, ?3, ?4, ?5, 1)",
                rusqlite::params![new_id, referenced_block_id, parent_id, position.clone(), now],
            )?;
            (new_id, position.clone(), now, true)
        };

    // 5. Trash the container block.
    conn.execute(
        "INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?1, ?2)",
        rusqlite::params![container_block_id, now],
    )?;

    // 6. Org sync.
    let _ = sync_tx.0.try_send(());

    // 7. Return new BlockWithPlacement.
    let placement_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM placements WHERE block_id = ?1",
            [&referenced_block_id],
            |row| row.get(0),
        )
        .unwrap_or(1);
    let prop_value_refs: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = ?1",
            [&referenced_block_id],
            |row| row.get(0),
        )
        .unwrap_or(0);

    let block = conn.query_row(
        "SELECT id, content, type, created_at, updated_at, kind FROM blocks WHERE id = ?1",
        [&referenced_block_id],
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

    let mentions_count = count_block_mentions(&conn, &referenced_block_id);
    Ok(BlockWithPlacement {
        block,
        placement: Placement {
            id: new_placement_id,
            block_id: referenced_block_id,
            parent_id,
            position: resolved_position,
            created_at: resolved_created_at,
            is_reference: resolved_is_reference,
        },
        placement_count,
        prop_value_ref_count: prop_value_refs,
        reference_count: placement_count + prop_value_refs + mentions_count,
        tags: Vec::new(),
        ancestors: Vec::new(),
    })
}

/// Reify a placement of canonical X into a local wrapper block W with content
/// `[[id:X][label]]`. The placement row is updated in place (block_id swaps
/// from X to W), so React `placement.id`-keyed children stay mounted and the
/// move target for any concurrent operation remains valid.
///
/// Use case: the user is about to add a child under what is currently a
/// placement of X. Without reification, the new child would attach to canonical
/// X and propagate to every placement. With reification, the local row becomes
/// an independent block W whose only content is a link to X; the child becomes
/// W's local child.
///
/// Inverse: `convert_to_clone(W.placement, X, libPos)` — collapses the empty
/// wrapper back into a placement of X. The history layer uses this for undo.
#[tauri::command]
pub fn reify_placement_to_wrapper(
    placement_id: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<BlockWithPlacement, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();

    // 1. Read placement coords and the canonical block it currently points at.
    // Preserve is_reference across the swap — the row is still semantically a
    // reference placement, just pointing at a wrapper now instead of canonical.
    let (parent_id, position, canonical_id, is_reference): (Option<String>, String, String, bool) =
        conn.query_row(
            "SELECT parent_id, position, block_id, is_reference FROM placements WHERE id = ?1",
            [&placement_id],
            |row| {
                let is_ref: i64 = row.get(3)?;
                Ok((row.get(0)?, row.get(1)?, row.get(2)?, is_ref != 0))
            },
        )
        .map_err(|_| AppError::NotFound(placement_id.clone()))?;

    // 2. Read canonical content so we can derive the wrapper's label
    // server-side. Deriving here (not from the client) avoids label drift
    // when the canonical was renamed in a different render pass.
    let canonical_content: String = conn
        .query_row(
            "SELECT content FROM blocks WHERE id = ?1 AND id NOT IN (SELECT block_id FROM trash)",
            [&canonical_id],
            |row| row.get::<_, String>(0),
        )
        .map_err(|_| AppError::NotFound(canonical_id.clone()))?;

    let label = crate::org::flatten_org_label(&canonical_content);
    let wrapper_content = format!("[[id:{}][{}]]", canonical_id, label);

    // 3. Insert the wrapper block W.
    let wrapper_id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO blocks (id, content, type, kind, created_at, updated_at) \
         VALUES (?1, ?2, NULL, NULL, ?3, ?3)",
        rusqlite::params![wrapper_id, wrapper_content, now],
    )?;

    // 4. Swap the placement to point at W. UPDATE (not delete+insert) preserves
    // the placement id so any in-flight UI keyed on `placement.id` is stable.
    // No UNIQUE(block_id, parent_id) collision risk: W is brand new with no
    // other placements.
    conn.execute(
        "UPDATE placements SET block_id = ?1 WHERE id = ?2",
        rusqlite::params![wrapper_id, placement_id],
    )?;

    // 5. Org sync.
    let _ = sync_tx.0.try_send(());

    // 6. Return the wrapper as a BlockWithPlacement so the caller can drop it
    // straight into its children-override cache without a re-query.
    let block = conn.query_row(
        "SELECT id, content, type, created_at, updated_at, kind FROM blocks WHERE id = ?1",
        [&wrapper_id],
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

    Ok(BlockWithPlacement {
        block,
        placement: Placement {
            id: placement_id,
            block_id: wrapper_id,
            parent_id,
            position,
            created_at: now,
            is_reference,
        },
        placement_count: 1,
        prop_value_ref_count: 0,
        // The wrapper itself isn't referenced from anywhere yet; it just
        // contains a link to X. Reference count therefore matches a fresh
        // single-placement block — the link inside it does not count as a
        // backlink to W.
        reference_count: 1,
        tags: Vec::new(),
        ancestors: Vec::new(),
    })
}

// ---------------------------------------------------------------------------
// References / Backlinks — structs
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize)]
pub struct AncestorEntry {
    #[serde(rename = "blockId")]
    pub block_id: String,
    pub content: String,
}

#[derive(Debug, Serialize)]
pub struct ReferenceEntry {
    pub block: Block,
    pub placement: Placement,
    #[serde(rename = "placementCount")]
    pub placement_count: i64,
    #[serde(rename = "referenceCount")]
    pub reference_count: i64,
    pub ancestors: Vec<AncestorEntry>,
}

#[derive(Debug, Serialize)]
pub struct PropertyReferenceGroup {
    #[serde(rename = "propertyName")]
    pub property_name: String,
    #[serde(rename = "propertyId")]
    pub property_id: String,
    pub entries: Vec<ReferenceEntry>,
    pub total: i64,
}

/// One "Cloned in" entry. We surface the *parent* block (where the clone
/// lives) — not the clone itself — so the user sees the surrounding
/// context. Breadcrumbs stop at the grandparent, since the parent is
/// rendered as an OutlineItem below.
#[derive(Debug, Serialize)]
pub struct ClonedInEntry {
    #[serde(rename = "parentBlock")]
    pub parent_block: Block,
    #[serde(rename = "parentPlacement")]
    pub parent_placement: Placement,
    #[serde(rename = "parentPlacementCount")]
    pub parent_placement_count: i64,
    #[serde(rename = "parentReferenceCount")]
    pub parent_reference_count: i64,
    #[serde(rename = "clonedBlockId")]
    pub cloned_block_id: String,
    pub ancestors: Vec<AncestorEntry>,
}

#[derive(Debug, Serialize)]
pub struct BlockReferences {
    #[serde(rename = "mentionedIn")]
    pub mentioned_in: Vec<ReferenceEntry>,
    #[serde(rename = "mentionedInTotal")]
    pub mentioned_in_total: i64,
    #[serde(rename = "clonedIn")]
    pub cloned_in: Vec<ClonedInEntry>,
    #[serde(rename = "clonedInTotal")]
    pub cloned_in_total: i64,
    #[serde(rename = "appearsAsProperty")]
    pub appears_as_property: Vec<PropertyReferenceGroup>,
    /// When the hoisted block is a property definition, the names of
    /// the tags whose schema includes it. Empty otherwise.
    #[serde(rename = "usedByTags")]
    pub used_by_tags: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct UnlinkedMentions {
    pub entries: Vec<ReferenceEntry>,
    pub total: i64,
}

// ---------------------------------------------------------------------------
// References — helpers
// ---------------------------------------------------------------------------

/// Strip org links `[[id:uuid][label]]` → `label`. Non-link text is kept as-is.
pub fn strip_org_links(content: &str) -> String {
    let mut result = String::with_capacity(content.len());
    let mut remaining = content;
    while !remaining.is_empty() {
        if let Some(start) = remaining.find("[[id:") {
            // Copy text before the link
            result.push_str(&remaining[..start]);
            let after_prefix = &remaining[start..];
            // Find the ][
            if let Some(mid) = after_prefix.find("][") {
                let label_part = &after_prefix[mid + 2..];
                // Find closing ]]
                if let Some(end) = label_part.find("]]") {
                    result.push_str(&label_part[..end]);
                    remaining = &label_part[end + 2..];
                    continue;
                }
            }
            // Malformed link — copy the [[ and advance past it
            result.push_str(&remaining[..start + 1]);
            remaining = &remaining[start + 1..];
        } else {
            result.push_str(remaining);
            break;
        }
    }
    result
}

/// Pick the canonical placement for a block. Library is canonical: any
/// placement whose `parent_id == LIBRARY_BLOCK_ID` wins. Otherwise the
/// oldest placement (`created_at ASC`) is treated as canonical so the
/// result is deterministic. Returns None if the block has no placements.
pub fn pick_canonical_placement(conn: &Connection, block_id: &str) -> Option<Placement> {
    conn.query_row(
        "SELECT id, block_id, parent_id, position, created_at, is_reference
         FROM placements
         WHERE block_id = ?1
         ORDER BY (parent_id = ?2) DESC, created_at ASC
         LIMIT 1",
        rusqlite::params![block_id, LIBRARY_BLOCK_ID],
        |row| {
            let is_ref: i64 = row.get(5)?;
            Ok(Placement {
                id: row.get(0)?,
                block_id: row.get(1)?,
                parent_id: row.get(2)?,
                position: row.get(3)?,
                created_at: row.get(4)?,
                is_reference: is_ref != 0,
            })
        },
    )
    .ok()
}

/// Case-insensitive whole-word match. Returns true if `needle` appears in `haystack`
/// bounded by non-alphanumeric characters (or string edges).
pub fn is_whole_word_match(haystack: &str, needle: &str) -> bool {
    let h = haystack.to_lowercase();
    let n = needle.to_lowercase();
    if n.is_empty() {
        return false;
    }
    let mut start = 0;
    while let Some(pos) = h[start..].find(&n) {
        let abs = start + pos;
        let end = abs + n.len();
        let before_ok = abs == 0 || !h.as_bytes()[abs - 1].is_ascii_alphanumeric();
        let after_ok = end >= h.len() || !h.as_bytes()[end].is_ascii_alphanumeric();
        if before_ok && after_ok {
            return true;
        }
        start = abs + 1;
    }
    false
}

/// Build ancestor breadcrumb paths for a set of (placement_parent_id) values.
/// Returns a map from parent_id → Vec<AncestorEntry> (root → parent order).
pub fn build_ancestor_paths(
    conn: &Connection,
    parent_ids: &[Option<String>],
) -> HashMap<String, Vec<AncestorEntry>> {
    // Build block_id → parent_id map from all placements. For blocks with
    // multiple placements, prefer the Library placement (canonical) so the
    // breadcrumb walks the same trail regardless of which clone the entry
    // points to. This is the same rule as `pick_canonical_placement`,
    // applied in bulk so we avoid one query per ancestor.
    let mut parent_map: HashMap<String, String> = HashMap::new();
    if let Ok(mut stmt) = conn.prepare(
        "SELECT block_id, parent_id FROM placements
         WHERE parent_id IS NOT NULL
         ORDER BY (parent_id = ?1) DESC, created_at ASC",
    ) {
        if let Ok(rows) = stmt.query_map(rusqlite::params![LIBRARY_BLOCK_ID], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        }) {
            for row in rows.flatten() {
                parent_map.entry(row.0).or_insert(row.1);
            }
        }
    }

    // Collect all unique starting parent_ids
    let starting: HashSet<String> = parent_ids
        .iter()
        .filter_map(|p| p.as_ref().cloned())
        .collect();

    // Walk chains and collect all ancestor block IDs we need content for
    let mut all_ancestors: HashSet<String> = HashSet::new();
    let mut paths_raw: HashMap<String, Vec<String>> = HashMap::new();

    for pid in &starting {
        let mut path = Vec::new();
        let mut current = pid.clone();
        for _ in 0..15 {
            path.push(current.clone());
            all_ancestors.insert(current.clone());
            if let Some(next) = parent_map.get(&current) {
                current = next.clone();
            } else {
                break;
            }
        }
        path.reverse(); // root → parent order
        paths_raw.insert(pid.clone(), path);
    }

    // Bulk-load content for all ancestor blocks
    let mut content_map: HashMap<String, String> = HashMap::new();
    for id in &all_ancestors {
        if let Ok(content) = conn.query_row(
            "SELECT content FROM blocks WHERE id = ?1",
            [id],
            |row| row.get::<_, String>(0),
        ) {
            content_map.insert(id.clone(), content);
        }
    }

    // Convert to AncestorEntry vecs. Drop ROOT — it's an internal anchor
    // that should never be exposed in breadcrumbs (matches the behavior
    // of get_block_ancestors).
    let mut result: HashMap<String, Vec<AncestorEntry>> = HashMap::new();
    for (pid, ids) in paths_raw {
        let entries: Vec<AncestorEntry> = ids
            .into_iter()
            .filter(|id| id != ROOT_BLOCK_ID)
            .map(|id| {
                let content = content_map.get(&id).cloned().unwrap_or_default();
                AncestorEntry {
                    block_id: id,
                    content,
                }
            })
            .collect();
        result.insert(pid, entries);
    }
    result
}

// ---------------------------------------------------------------------------
// References — commands
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn get_block_references(
    block_id: String,
    mentions_limit: i64,
    mentions_offset: i64,
    clones_limit: i64,
    clones_offset: i64,
    property_limit: i64,
    property_offset: i64,
    current_parent_id: Option<String>,
    state: State<DbState>,
) -> Result<BlockReferences, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());

    struct FtsRow {
        block: Block,
        placement: Placement,
        placement_count: i64,
        reference_count: i64,
    }

    // --- 1. Mentions: FTS5 search for any block whose content references
    // this UUID. Different blocks only — clones (which share block_id and
    // resolve through the placements table) are handled below. ---
    let fts_query = format!("\"{}\"", block_id.replace('"', "\"\""));
    // Exclude placements under Favorites: pinning a block adds a clone-link
    // placement there, but the pin is a sidebar affordance, not a semantic
    // reference — it shouldn't pad the references panel.
    let mut mentions_stmt = conn.prepare(
        "SELECT b.id, b.content, b.type, b.created_at, b.updated_at,
                p.id, p.block_id, p.parent_id, p.position, p.created_at,
                (SELECT COUNT(*) FROM placements WHERE block_id = b.id) AS placement_count,
                (SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = b.id) AS prop_value_refs,
                b.kind
         FROM blocks b
         JOIN placements p ON p.block_id = b.id
         WHERE b.rowid IN (SELECT rowid FROM blocks_fts WHERE blocks_fts MATCH ?1)
         AND b.id != ?2
         AND b.id NOT IN (SELECT block_id FROM trash)
         AND (p.parent_id IS NULL OR p.parent_id != ?3)
         ORDER BY b.updated_at DESC",
    )?;

    let mentions_rows = mentions_stmt.query_map(rusqlite::params![fts_query, &block_id, FAVORITES_BLOCK_ID], |row| {
        let placement_count: i64 = row.get(10)?;
        let prop_value_refs: i64 = row.get(11)?;
        Ok(FtsRow {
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
                // Mentions/references panel — reify rule doesn't fire here.
                is_reference: false,
            },
            placement_count,
            reference_count: placement_count + prop_value_refs,
        })
    })?;

    let mut mentions: Vec<FtsRow> = mentions_rows.filter_map(|r| r.ok()).collect();
    {
        let ids: Vec<&str> = mentions.iter().map(|r| r.block.id.as_str()).collect();
        let mention_counts = batch_count_block_mentions(&conn, &ids);
        for row in mentions.iter_mut() {
            if let Some(c) = mention_counts.get(&row.block.id) {
                row.reference_count += c;
            }
        }
    }

    // --- 2. Clones: every other placement of this same block, surfaced
    // as the *parent* it lives under (not the clone itself, which the
    // hoisted view already shows). Two clones sharing a parent collapse
    // to one entry; the breadcrumb stops at the grandparent so the parent
    // can render as an OutlineItem. Skip when the cloned block itself is
    // trashed — its placements are orphan rows the org file no longer
    // carries, and surfacing them produces phantom "Cloned in" entries.
    let block_trashed: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM trash WHERE block_id = ?1",
            [&block_id],
            |row| row.get(0),
        )
        .unwrap_or(0);
    let mut clones_stmt = conn.prepare(
        "SELECT parent_id FROM placements
         WHERE block_id = ?1
         ORDER BY created_at ASC",
    )?;

    let clone_parent_ids: Vec<Option<String>> = if block_trashed > 0 {
        Vec::new()
    } else {
        clones_stmt
            .query_map(rusqlite::params![&block_id], |row| {
                row.get::<_, Option<String>>(0)
            })?
            .filter_map(|r| r.ok())
            // Exclude the placement the user is currently viewing through —
            // otherwise the hoisted location would appear in its own list.
            .filter(|pid| pid != &current_parent_id)
            // Pinning the block adds a placement under Favorites, but pins
            // are a sidebar affordance — never surface them as a clone.
            .filter(|pid| pid.as_deref() != Some(FAVORITES_BLOCK_ID))
            .collect()
    };

    // Dedup parent ids while preserving order.
    let mut seen_parents: HashSet<String> = HashSet::new();
    let unique_parent_ids: Vec<String> = clone_parent_ids
        .into_iter()
        .flatten()
        .filter(|pid| seen_parents.insert(pid.clone()))
        // Skip placements directly under root — they have no parent block
        // to render as an outline item.
        .filter(|pid| pid != ROOT_BLOCK_ID)
        .collect();

    // For each unique parent id: load parent block, pick its canonical
    // placement (Library if present, else oldest), and remember its
    // grandparent id for breadcrumb computation.
    struct ParentRow {
        parent_block: Block,
        parent_placement: Placement,
        parent_placement_count: i64,
        parent_reference_count: i64,
        grandparent_id: Option<String>,
    }

    // Batch the mention-count FTS for every unique parent id once,
    // instead of issuing one FTS query per loop iteration.
    let parent_id_strs: Vec<&str> = unique_parent_ids.iter().map(String::as_str).collect();
    let parent_mention_counts = batch_count_block_mentions(&conn, &parent_id_strs);

    let mut parents: Vec<ParentRow> = Vec::new();
    for pid in &unique_parent_ids {
        // Skip if the parent block is trashed.
        let trashed: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM trash WHERE block_id = ?1",
                [pid],
                |row| row.get(0),
            )
            .unwrap_or(0);
        if trashed > 0 {
            continue;
        }
        let parent_block = match conn.query_row(
            "SELECT id, content, type, created_at, updated_at, kind FROM blocks WHERE id = ?1",
            [pid],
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
        ) {
            Ok(b) => b,
            Err(_) => continue,
        };
        let canonical = match pick_canonical_placement(&conn, pid) {
            Some(p) => p,
            None => continue,
        };
        let placement_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM placements WHERE block_id = ?1",
                [pid],
                |row| row.get(0),
            )
            .unwrap_or(1);
        let prop_value_refs: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = ?1",
                [pid],
                |row| row.get(0),
            )
            .unwrap_or(0);
        let grandparent_id = canonical.parent_id.clone();
        let mentions_count = parent_mention_counts.get(pid).copied().unwrap_or(0);
        parents.push(ParentRow {
            parent_block,
            parent_placement: canonical,
            parent_placement_count: placement_count,
            parent_reference_count: placement_count + prop_value_refs + mentions_count,
            grandparent_id,
        });
    }

    let mentioned_in_total = mentions.len() as i64;
    let cloned_in_total = parents.len() as i64;

    // --- 3. Apply pagination ---
    let mentions_page: Vec<FtsRow> = mentions
        .into_iter()
        .skip(mentions_offset as usize)
        .take(mentions_limit as usize)
        .collect();
    let parents_page: Vec<ParentRow> = parents
        .into_iter()
        .skip(clones_offset as usize)
        .take(clones_limit as usize)
        .collect();

    // --- 4. Property references. Anchor each property-holding block to
    // its canonical placement (Library if present, else oldest) so a
    // block with multiple clones produces one entry, not one per clone.
    let mut prop_stmt = conn.prepare(
        "SELECT bp.key, bp.property_id,
                b.id, b.content, b.type, b.created_at, b.updated_at,
                p.id, p.block_id, p.parent_id, p.position, p.created_at,
                (SELECT COUNT(*) FROM placements WHERE block_id = b.id) AS placement_count,
                (SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = b.id) AS prop_value_refs,
                b.kind
         FROM block_property_values bpv
         JOIN block_properties bp ON bp.id = bpv.property_id
         JOIN blocks b ON b.id = bp.block_id
         JOIN placements p ON p.id = (
             SELECT id FROM placements
             WHERE block_id = b.id
             ORDER BY (parent_id = ?2) DESC, created_at ASC
             LIMIT 1
         )
         WHERE bpv.ref_block_id = ?1
         AND b.id NOT IN (SELECT block_id FROM trash)
         ORDER BY bp.key, b.updated_at DESC",
    )?;

    struct PropRow {
        property_name: String,
        property_id: String,
        block: Block,
        placement: Placement,
        placement_count: i64,
        reference_count: i64,
    }

    let prop_rows = prop_stmt.query_map(rusqlite::params![block_id, LIBRARY_BLOCK_ID], |row| {
        let placement_count: i64 = row.get(12)?;
        let prop_value_refs: i64 = row.get(13)?;
        Ok(PropRow {
            property_name: row.get(0)?,
            property_id: row.get(1)?,
            block: Block {
                id: row.get(2)?,
                content: row.get(3)?,
                block_type: row.get(4)?,
                created_at: row.get(5)?,
                updated_at: row.get(6)?,
                kind: row.get(14)?,
                template_tag: None,
            },
            placement: Placement {
                id: row.get(7)?,
                block_id: row.get(8)?,
                parent_id: row.get(9)?,
                position: row.get(10)?,
                created_at: row.get(11)?,
                // Property-value references panel — reify rule doesn't fire here.
                is_reference: false,
            },
            placement_count,
            reference_count: placement_count + prop_value_refs,
        })
    })?;

    let mut all_props: Vec<PropRow> = prop_rows.filter_map(|r| r.ok()).collect();
    {
        let ids: Vec<&str> = all_props.iter().map(|r| r.block.id.as_str()).collect();
        let mention_counts = batch_count_block_mentions(&conn, &ids);
        for row in all_props.iter_mut() {
            if let Some(c) = mention_counts.get(&row.block.id) {
                row.reference_count += c;
            }
        }
    }

    // Group by property name
    let mut prop_groups: Vec<(String, String, Vec<PropRow>)> = Vec::new();
    for row in all_props {
        if let Some(group) = prop_groups.iter_mut().find(|g| g.0 == row.property_name) {
            group.2.push(row);
        } else {
            let name = row.property_name.clone();
            let pid = row.property_id.clone();
            prop_groups.push((name, pid, vec![row]));
        }
    }

    // --- 5. Build ancestor paths for all paginated results.
    // Mentions and property entries breadcrumb to their placement.parent_id.
    // Cloned-in entries breadcrumb to the *grandparent* — the parent's own
    // canonical placement parent — since the parent itself is rendered as
    // an OutlineItem below the breadcrumb.
    let all_parent_ids: Vec<Option<String>> = mentions_page
        .iter()
        .map(|r| r.placement.parent_id.clone())
        .chain(parents_page.iter().map(|p| p.grandparent_id.clone()))
        .chain(
            prop_groups
                .iter()
                .flat_map(|(_, _, rows)| {
                    rows.iter()
                        .skip(property_offset as usize)
                        .take(property_limit as usize)
                        .map(|r| r.placement.parent_id.clone())
                }),
        )
        .collect();

    let ancestor_map = build_ancestor_paths(&conn, &all_parent_ids);

    // --- 6. Assemble result ---
    let to_ref_entry = |fts: FtsRow, ancestors: &HashMap<String, Vec<AncestorEntry>>| -> ReferenceEntry {
        let anc = fts
            .placement
            .parent_id
            .as_ref()
            .and_then(|pid| ancestors.get(pid))
            .cloned()
            .unwrap_or_default();
        ReferenceEntry {
            block: fts.block,
            placement: fts.placement,
            placement_count: fts.placement_count,
            reference_count: fts.reference_count,
            ancestors: anc,
        }
    };

    let mentioned_in: Vec<ReferenceEntry> = mentions_page
        .into_iter()
        .map(|r| to_ref_entry(r, &ancestor_map))
        .collect();

    let cloned_in: Vec<ClonedInEntry> = parents_page
        .into_iter()
        .map(|p| {
            let anc = p
                .grandparent_id
                .as_ref()
                .and_then(|gid| ancestor_map.get(gid))
                .cloned()
                .unwrap_or_default();
            ClonedInEntry {
                parent_block: p.parent_block,
                parent_placement: p.parent_placement,
                parent_placement_count: p.parent_placement_count,
                parent_reference_count: p.parent_reference_count,
                cloned_block_id: block_id.clone(),
                ancestors: anc,
            }
        })
        .collect();

    let appears_as_property: Vec<PropertyReferenceGroup> = prop_groups
        .into_iter()
        .map(|(name, pid, rows)| {
            let total = rows.len() as i64;
            let entries: Vec<ReferenceEntry> = rows
                .into_iter()
                .skip(property_offset as usize)
                .take(property_limit as usize)
                .map(|pr| {
                    let anc = pr
                        .placement
                        .parent_id
                        .as_ref()
                        .and_then(|pid| ancestor_map.get(pid))
                        .cloned()
                        .unwrap_or_default();
                    ReferenceEntry {
                        block: pr.block,
                        placement: pr.placement,
                        placement_count: pr.placement_count,
                        reference_count: pr.reference_count,
                        ancestors: anc,
                    }
                })
                .collect();
            PropertyReferenceGroup {
                property_name: name,
                property_id: pid,
                entries,
                total,
            }
        })
        .collect();

    // --- 7. Tags whose schema includes this block as a property ---
    let mut used_by_tags_stmt = conn.prepare(
        "SELECT DISTINCT tag FROM tag_properties WHERE property_id = ?1 ORDER BY tag",
    )?;
    let used_by_tags: Vec<String> = used_by_tags_stmt
        .query_map([&block_id], |row| row.get::<_, String>(0))?
        .filter_map(|r| r.ok())
        .collect();

    Ok(BlockReferences {
        mentioned_in,
        mentioned_in_total,
        cloned_in,
        cloned_in_total,
        appears_as_property,
        used_by_tags,
    })
}

#[tauri::command]
pub fn get_unlinked_mentions(
    block_id: String,
    limit: i64,
    offset: i64,
    state: State<DbState>,
) -> Result<UnlinkedMentions, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());

    // 1. Get block content and strip org links
    let content: String = conn.query_row(
        "SELECT content FROM blocks WHERE id = ?1",
        [&block_id],
        |row| row.get(0),
    )?;

    let plain = strip_org_links(&content).trim().to_string();

    // Must be >= 4 chars
    if plain.len() < 4 {
        return Ok(UnlinkedMentions {
            entries: Vec::new(),
            total: 0,
        });
    }

    // 2. FTS5 search for the plain text
    let fts_query = format!("\"{}\"", plain.replace('"', "\"\""));
    let linked_marker = format!("[[id:{}]", block_id);

    let mut stmt = conn.prepare(
        "SELECT b.id, b.content, b.type, b.created_at, b.updated_at,
                p.id, p.block_id, p.parent_id, p.position, p.created_at,
                (SELECT COUNT(*) FROM placements WHERE block_id = b.id) AS placement_count,
                (SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = b.id) AS prop_value_refs,
                b.kind
         FROM blocks b
         JOIN placements p ON p.block_id = b.id
         WHERE b.rowid IN (SELECT rowid FROM blocks_fts WHERE blocks_fts MATCH ?1)
         AND b.id != ?2
         AND b.id NOT IN (SELECT block_id FROM trash)
         ORDER BY b.updated_at DESC",
    )?;

    let rows = stmt.query_map(rusqlite::params![fts_query, block_id], |row| {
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
                // Unlinked-mentions search — reify rule doesn't fire here.
                is_reference: false,
            },
            placement_count,
            placement_count + prop_value_refs,
        ))
    })?;

    // 3. Post-filter: exclude already-linked blocks, verify whole-word match
    let mut filtered: Vec<(Block, Placement, i64, i64)> = Vec::new();
    for row in rows.flatten() {
        // Skip blocks that already have a formal link to this block
        if row.0.content.contains(&linked_marker) {
            continue;
        }
        // Verify whole-word match against the block's plain text content
        let row_plain = strip_org_links(&row.0.content);
        if !is_whole_word_match(&row_plain, &plain) {
            continue;
        }
        filtered.push(row);
    }

    let total = filtered.len() as i64;

    // 4. Paginate
    let page: Vec<(Block, Placement, i64, i64)> = filtered
        .into_iter()
        .skip(offset as usize)
        .take(limit as usize)
        .collect();

    // 5. Build ancestor paths
    let parent_ids: Vec<Option<String>> = page.iter().map(|r| r.1.parent_id.clone()).collect();
    let ancestor_map = build_ancestor_paths(&conn, &parent_ids);

    // One FTS query for the whole page instead of one per entry.
    let page_ids: Vec<&str> = page.iter().map(|r| r.0.id.as_str()).collect();
    let page_mention_counts = batch_count_block_mentions(&conn, &page_ids);

    let entries: Vec<ReferenceEntry> = page
        .into_iter()
        .map(|(block, placement, placement_count, reference_count)| {
            let reference_count = reference_count
                + page_mention_counts.get(&block.id).copied().unwrap_or(0);
            let anc = placement
                .parent_id
                .as_ref()
                .and_then(|pid| ancestor_map.get(pid))
                .cloned()
                .unwrap_or_default();
            ReferenceEntry {
                block,
                placement,
                placement_count,
                reference_count,
                ancestors: anc,
            }
        })
        .collect();

    Ok(UnlinkedMentions { entries, total })
}

// ---------------------------------------------------------------------------
// Ancestor path for a single block
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn get_block_ancestors(
    block_id: String,
    db: tauri::State<DbState>,
) -> Result<Vec<String>, AppError> {
    let conn = db.0.lock().map_err(|_| AppError::InvalidInput("lock poisoned".into()))?;

    // Refuse to walk into a trashed block — the block may still satisfy
    // FK constraints in the placements table, so navigation would yield a
    // visible page for content the user has already deleted.
    let is_trashed: bool = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM trash WHERE block_id = ?1)",
            [&block_id],
            |row| row.get::<_, i64>(0),
        )
        .map(|n| n != 0)
        .unwrap_or(false);
    if is_trashed {
        return Err(AppError::NotFound(block_id));
    }

    let mut path: Vec<String> = Vec::new();
    let mut current_id: String = block_id;

    for _ in 0..15 {
        // Prefer the Library placement when the block has more than one,
        // so hoisting from a non-canonical context (e.g. a property field)
        // still yields the same breadcrumb trail as hoisting from Library.
        let parent_id: Option<String> = conn
            .query_row(
                "SELECT parent_id FROM placements
                 WHERE block_id = ?1
                 ORDER BY (parent_id = ?2) DESC, created_at ASC
                 LIMIT 1",
                rusqlite::params![&current_id, LIBRARY_BLOCK_ID],
                |row: &rusqlite::Row| row.get::<_, Option<String>>(0),
            )
            .unwrap_or(None);

        match parent_id {
            Some(pid) => {
                path.push(pid.clone());
                current_id = pid;
            }
            None => break,
        }
    }

    path.reverse();
    // ROOT is not exposed in navigation — trim it from breadcrumb paths.
    path.retain(|id| id != ROOT_BLOCK_ID);
    Ok(path)
}

// ---------------------------------------------------------------------------
// Hoist breadcrumbs (ancestors + optional property-field suffix)
// ---------------------------------------------------------------------------

/// Path used to render the breadcrumb bar above a hoisted block.
///
/// `ancestors` is the same list `get_block_ancestors` returns (root → parent,
/// ROOT trimmed). `property_context` is set when the block has no placement
/// of its own and is reached via a property value: in that case the
/// breadcrumbs walk to the *owner* of the property field, and the property
/// key is shown as a non-clickable suffix so the user can see where the
/// value lives.
#[derive(Debug, Serialize)]
pub struct BlockBreadcrumbs {
    pub ancestors: Vec<String>,
    /// Same chain as `ancestors`, but each entry carries the block's content.
    /// Surfaces that need to detect roles by ancestor content (e.g. format
    /// a day block as "Friday, 8 May" from its Calendar > year > month
    /// chain via `formatBlockLabel`) read this instead of doing N+1
    /// follow-up fetches.
    #[serde(rename = "ancestorEntries")]
    pub ancestor_entries: Vec<AncestorEntry>,
    #[serde(rename = "propertyContext")]
    pub property_context: Option<String>,
}

#[tauri::command]
pub fn get_block_breadcrumbs(
    block_id: String,
    db: tauri::State<DbState>,
) -> Result<BlockBreadcrumbs, AppError> {
    let conn = db.0.lock().map_err(|_| AppError::InvalidInput("lock poisoned".into()))?;

    let is_trashed: bool = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM trash WHERE block_id = ?1)",
            [&block_id],
            |row| row.get::<_, i64>(0),
        )
        .map(|n| n != 0)
        .unwrap_or(false);
    if is_trashed {
        return Err(AppError::NotFound(block_id));
    }

    fn walk_ancestors(conn: &Connection, start_id: &str) -> Vec<String> {
        let mut path: Vec<String> = Vec::new();
        let mut current = start_id.to_string();
        for _ in 0..15 {
            let parent: Option<String> = conn
                .query_row(
                    "SELECT parent_id FROM placements
                     WHERE block_id = ?1
                     ORDER BY (parent_id = ?2) DESC, created_at ASC
                     LIMIT 1",
                    rusqlite::params![&current, LIBRARY_BLOCK_ID],
                    |row| row.get::<_, Option<String>>(0),
                )
                .unwrap_or(None);
            match parent {
                Some(pid) => {
                    path.push(pid.clone());
                    current = pid;
                }
                None => break,
            }
        }
        path.reverse();
        path.retain(|id| id != ROOT_BLOCK_ID);
        path
    }

    fn fetch_ancestor_entries(conn: &Connection, ids: &[String]) -> Vec<AncestorEntry> {
        ids.iter()
            .map(|id| {
                let content: String = conn
                    .query_row(
                        "SELECT content FROM blocks WHERE id = ?1",
                        [id],
                        |row| row.get(0),
                    )
                    .unwrap_or_default();
                AncestorEntry { block_id: id.clone(), content }
            })
            .collect()
    }

    let ancestors = walk_ancestors(&conn, &block_id);
    if !ancestors.is_empty() {
        let ancestor_entries = fetch_ancestor_entries(&conn, &ancestors);
        return Ok(BlockBreadcrumbs {
            ancestors,
            ancestor_entries,
            property_context: None,
        });
    }

    // Orphan block — fall back to the owner of the property field
    // referencing it. This is the case the user sees when hoisting a value
    // that was created inline in a property field (no Library placement).
    let owner_row: Option<(String, String)> = conn
        .query_row(
            "SELECT bp.block_id, bp.key
             FROM block_property_values bpv
             JOIN block_properties bp ON bp.id = bpv.property_id
             WHERE bpv.ref_block_id = ?1
             LIMIT 1",
            [&block_id],
            |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
        )
        .ok();

    if let Some((owner_id, property_key)) = owner_row {
        let owner_trashed: bool = conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM trash WHERE block_id = ?1)",
                [&owner_id],
                |row| row.get::<_, i64>(0),
            )
            .map(|n| n != 0)
            .unwrap_or(false);
        if !owner_trashed {
            let mut breadcrumbs = walk_ancestors(&conn, &owner_id);
            breadcrumbs.push(owner_id);
            let ancestor_entries = fetch_ancestor_entries(&conn, &breadcrumbs);
            return Ok(BlockBreadcrumbs {
                ancestors: breadcrumbs,
                ancestor_entries,
                property_context: Some(property_key),
            });
        }
    }

    Ok(BlockBreadcrumbs {
        ancestors: Vec::new(),
        ancestor_entries: Vec::new(),
        property_context: None,
    })
}

// ---------------------------------------------------------------------------
// Pinned (Favorites) — sidebar quick-access
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn pin_block(
    block_id: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<Placement, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();

    if is_anchor_id(&block_id) {
        return Err(AppError::InvalidInput("anchor blocks cannot be pinned".into()));
    }

    let exists: bool = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM blocks WHERE id = ?1 AND id NOT IN (SELECT block_id FROM trash))",
            [&block_id],
            |row| row.get::<_, i64>(0),
        )
        .map(|n| n != 0)
        .unwrap_or(false);
    if !exists {
        return Err(AppError::NotFound(block_id));
    }

    if let Some(existing) = conn
        .query_row(
            "SELECT id, block_id, parent_id, position, created_at, is_reference \
             FROM placements WHERE block_id = ?1 AND parent_id = ?2",
            rusqlite::params![block_id, FAVORITES_BLOCK_ID],
            |row| {
                let is_ref: i64 = row.get(5)?;
                Ok(Placement {
                    id: row.get(0)?,
                    block_id: row.get(1)?,
                    parent_id: row.get(2)?,
                    position: row.get(3)?,
                    created_at: row.get(4)?,
                    is_reference: is_ref != 0,
                })
            },
        )
        .optional()?
    {
        return Ok(existing);
    }

    let child_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM placements WHERE parent_id = ?1",
            [FAVORITES_BLOCK_ID],
            |row| row.get(0),
        )
        .unwrap_or(0);
    let position = crate::org::index_to_key(child_count as usize);
    let placement_id = Uuid::new_v4().to_string();

    conn.execute(
        "INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        rusqlite::params![placement_id, block_id, FAVORITES_BLOCK_ID, position, now],
    )?;

    let _ = sync_tx.0.try_send(());

    Ok(Placement {
        id: placement_id,
        block_id,
        parent_id: Some(FAVORITES_BLOCK_ID.to_string()),
        position,
        created_at: now,
        // Pin is a categorization/sidebar entry, not a reference.
        is_reference: false,
    })
}

#[tauri::command]
pub fn unpin_block(
    block_id: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());

    conn.execute(
        "DELETE FROM placements WHERE block_id = ?1 AND parent_id = ?2",
        rusqlite::params![block_id, FAVORITES_BLOCK_ID],
    )?;

    let _ = sync_tx.0.try_send(());
    Ok(())
}

#[tauri::command]
pub fn get_pinned_blocks(
    state: State<DbState>,
) -> Result<Vec<BlockWithPlacement>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());

    let mut stmt = conn.prepare(
        "SELECT b.id, b.content, b.type, b.created_at, b.updated_at,
                p.id, p.block_id, p.parent_id, p.position, p.created_at,
                (SELECT COUNT(*) FROM placements WHERE block_id = b.id) AS placement_count,
                (SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = b.id) AS prop_value_refs,
                b.kind,
                (SELECT GROUP_CONCAT(tag, char(31)) FROM block_tags WHERE block_id = b.id) AS tags_csv
         FROM placements p
         JOIN blocks b ON b.id = p.block_id
         WHERE p.parent_id = ?1
         AND b.id NOT IN (SELECT block_id FROM trash)
         ORDER BY p.position ASC",
    )?;

    let results = stmt.query_map([FAVORITES_BLOCK_ID], |row| {
        let placement_count: i64 = row.get(10)?;
        let prop_value_refs: i64 = row.get(11)?;
        let tags_csv: Option<String> = row.get(13)?;
        let tags = tags_csv
            .map(|s| s.split('\u{1f}').map(|t| t.to_string()).collect::<Vec<String>>())
            .unwrap_or_default();
        // Pinned-blocks listing — reify rule isn't reachable from sidebar.
        let _placement_is_reference = false;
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
                is_reference: _placement_is_reference,
            },
            placement_count,
            prop_value_ref_count: prop_value_refs,
            reference_count: placement_count + prop_value_refs,
            tags,
            ancestors: Vec::new(),
        })
    })?;

    let mut items = Vec::new();
    for r in results {
        items.push(r?);
    }
    let ids: Vec<&str> = items.iter().map(|i| i.block.id.as_str()).collect();
    let mention_counts = batch_count_block_mentions(&conn, &ids);
    for item in items.iter_mut() {
        if let Some(c) = mention_counts.get(&item.block.id) {
            item.reference_count += c;
        }
    }
    Ok(items)
}
