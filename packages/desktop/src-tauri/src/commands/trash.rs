use crate::db::DbState;
use crate::error::AppError;
use crate::OrgSyncTx;
use crate::commands::blocks::Block;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

#[tauri::command]
pub fn trash_block(
    block_id: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();

    conn.execute(
        "INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?1, ?2)",
        rusqlite::params![block_id, now],
    )?;

    cascade_trash_template_copies(&conn, &block_id, now)?;

    let _ = sync_tx.0.try_send(());

    Ok(())
}

/// When a block is removed from a tag's template (the canonical source
/// under the Tags anchor), the copies that were deep-copied onto tagged
/// nodes should disappear too — *unless* the user has evolved a copy
/// after templating. A copy is considered "evolved" if any of:
///   - It has a child whose `template_source_id` is NULL (user-added).
///   - It has more than one placement (cloned/referenced from elsewhere).
///   - It is referenced by a property value (`block_property_values.ref_block_id`).
/// The recursion ensures that when the user removes a deep template
/// subtree, copies of every node in that subtree get evaluated, not
/// just the directly-deleted root.
fn cascade_trash_template_copies(
    conn: &rusqlite::Connection,
    source_id: &str,
    now: i64,
) -> Result<(), AppError> {
    // Walk the source subtree (the deleted block plus all its descendants
    // in the template). For each source node, look up copies in the data
    // and cascade-trash the safe ones.
    let mut frontier: Vec<String> = vec![source_id.to_string()];
    while let Some(src) = frontier.pop() {
        // Collect source children so we can recurse into them next.
        let src_children: Vec<String> = {
            let mut stmt = conn.prepare(
                "SELECT block_id FROM placements WHERE parent_id = ?1",
            )?;
            let rows: Vec<String> = stmt
                .query_map([&src], |r| r.get::<_, String>(0))?
                .filter_map(|r| r.ok())
                .collect();
            rows
        };
        frontier.extend(src_children);

        // Copies of `src` that aren't already trashed.
        let copies: Vec<String> = {
            let mut stmt = conn.prepare(
                "SELECT id FROM blocks \
                 WHERE template_source_id = ?1 \
                   AND id NOT IN (SELECT block_id FROM trash)",
            )?;
            let rows: Vec<String> = stmt
                .query_map([&src], |r| r.get::<_, String>(0))?
                .filter_map(|r| r.ok())
                .collect();
            rows
        };

        for copy in copies {
            // Multi-placement: the copy is referenced from another spot
            // (clone or @-mention reify target). Don't cascade.
            let placement_count: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM placements WHERE block_id = ?1",
                    [&copy],
                    |r| r.get(0),
                )
                .unwrap_or(0);
            if placement_count > 1 {
                continue;
            }
            // Property-value ref: the copy is the value of some property.
            let prop_refs: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = ?1",
                    [&copy],
                    |r| r.get(0),
                )
                .unwrap_or(0);
            if prop_refs > 0 {
                continue;
            }
            // User-added child: a non-trashed direct child without a
            // `template_source_id` is something the user added after
            // templating — preserve the copy so their work isn't lost.
            let user_children: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM placements p \
                     JOIN blocks b ON b.id = p.block_id \
                     WHERE p.parent_id = ?1 \
                       AND b.template_source_id IS NULL \
                       AND b.id NOT IN (SELECT block_id FROM trash)",
                    [&copy],
                    |r| r.get(0),
                )
                .unwrap_or(0);
            if user_children > 0 {
                continue;
            }
            conn.execute(
                "INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?1, ?2)",
                rusqlite::params![copy, now],
            )?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn restore_block(
    block_id: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());

    let rows = conn.execute(
        "DELETE FROM trash WHERE block_id = ?1",
        [&block_id],
    )?;

    if rows == 0 {
        return Err(AppError::NotFound(block_id));
    }

    let _ = sync_tx.0.try_send(());

    Ok(())
}

#[tauri::command]
pub fn is_block_trashed(block_id: String, state: State<DbState>) -> Result<bool, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let trashed: i64 = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM trash WHERE block_id = ?1)",
            [&block_id],
            |row| row.get(0),
        )
        .unwrap_or(0);
    Ok(trashed != 0)
}

#[cfg(test)]
mod cascade_trash_tests {
    use super::*;
    use crate::db;
    use rusqlite::Connection;
    use tempfile::TempDir;

    fn fresh_db() -> (Connection, TempDir) {
        let dir = tempfile::tempdir().unwrap();
        let conn = db::init_db(dir.path()).unwrap();
        // Anchor block referenced as parent_id by test placements.
        conn.execute(
            "INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES ('user-block', 'User', NULL, 0, 0)",
            [],
        ).unwrap();
        (conn, dir)
    }

    fn insert_block(conn: &Connection, id: &str, content: &str, tag: Option<&str>, src: Option<&str>) {
        conn.execute(
            "INSERT INTO blocks (id, content, type, template_tag, template_source_id, created_at, updated_at) \
             VALUES (?1, ?2, NULL, ?3, ?4, 0, 0)",
            rusqlite::params![id, content, tag, src],
        ).unwrap();
    }

    fn insert_placement(conn: &Connection, id: &str, block_id: &str, parent_id: &str) {
        conn.execute(
            "INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?1, ?2, ?3, 'a0', 0)",
            rusqlite::params![id, block_id, parent_id],
        ).unwrap();
    }

    fn is_trashed(conn: &Connection, block_id: &str) -> bool {
        let n: i64 = conn.query_row(
            "SELECT COUNT(*) FROM trash WHERE block_id = ?1",
            [block_id], |r| r.get(0),
        ).unwrap();
        n > 0
    }

    #[test]
    fn cascade_trashes_unevolved_template_copies() {
        let (conn, _d) = fresh_db();
        // Source under tag block; copy under user block.
        insert_block(&conn, "src1", "Tracklist", None, None);
        insert_block(&conn, "copy1", "Tracklist", Some("album"), Some("src1"));
        insert_placement(&conn, "p1", "copy1", "user-block");
        super::cascade_trash_template_copies(&conn, "src1", 0).unwrap();
        assert!(is_trashed(&conn, "copy1"));
    }

    #[test]
    fn cascade_skips_copy_with_user_added_child() {
        let (conn, _d) = fresh_db();
        insert_block(&conn, "src1", "Tracklist", None, None);
        insert_block(&conn, "copy1", "Tracklist", Some("album"), Some("src1"));
        insert_placement(&conn, "p1", "copy1", "user-block");
        // User added a non-templated child under the copy.
        insert_block(&conn, "user_kid", "Track 1", None, None);
        insert_placement(&conn, "p2", "user_kid", "copy1");
        super::cascade_trash_template_copies(&conn, "src1", 0).unwrap();
        assert!(!is_trashed(&conn, "copy1"), "copy with user-added child should survive");
    }

    #[test]
    fn cascade_skips_copy_referenced_by_property_value() {
        let (conn, _d) = fresh_db();
        insert_block(&conn, "src1", "Tracklist", None, None);
        insert_block(&conn, "copy1", "Tracklist", Some("album"), Some("src1"));
        insert_placement(&conn, "p1", "copy1", "user-block");
        // Need a property + property def so the FK references resolve.
        insert_block(&conn, "pd1", "rating", None, None);
        conn.execute(
            "INSERT INTO property_definitions (id, type, multi, created_at, updated_at) VALUES ('pd1', 'text', 0, 0, 0)",
            [],
        ).unwrap();
        conn.execute(
            "INSERT INTO block_properties (id, block_id, key, value, source, property_id, created_at, updated_at) \
             VALUES ('bp1', 'user-block', 'rating', '', 'adhoc', 'pd1', 0, 0)",
            [],
        ).unwrap();
        conn.execute(
            "INSERT INTO block_property_values (id, property_id, value, ref_block_id, position, created_at, updated_at) \
             VALUES ('bpv1', 'bp1', '', 'copy1', 0, 0, 0)",
            [],
        ).unwrap();
        super::cascade_trash_template_copies(&conn, "src1", 0).unwrap();
        assert!(!is_trashed(&conn, "copy1"), "copy referenced as property value should survive");
    }

    #[test]
    fn cascade_recurses_into_template_subtree() {
        let (conn, _d) = fresh_db();
        // Template: outer → inner. User block has copies of both.
        insert_block(&conn, "src_outer", "Attendees", None, None);
        insert_block(&conn, "src_inner", "John", None, None);
        insert_placement(&conn, "ps1", "src_inner", "src_outer");

        insert_block(&conn, "copy_outer", "Attendees", Some("meeting"), Some("src_outer"));
        insert_block(&conn, "copy_inner", "John", Some("meeting"), Some("src_inner"));
        insert_placement(&conn, "p1", "copy_outer", "user-block");
        insert_placement(&conn, "p2", "copy_inner", "copy_outer");

        // copy_inner is the only thing under copy_outer — no user content, so
        // copy_outer should also cascade after copy_inner is trashed.
        super::cascade_trash_template_copies(&conn, "src_outer", 0).unwrap();
        assert!(is_trashed(&conn, "copy_inner"));
        assert!(is_trashed(&conn, "copy_outer"));
    }
}

#[tauri::command]
pub fn list_trash(state: State<DbState>) -> Result<Vec<Block>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());

    let mut stmt = conn.prepare(
        "SELECT b.id, b.content, b.type, b.created_at, b.updated_at, b.kind
         FROM blocks b
         JOIN trash t ON t.block_id = b.id
         ORDER BY t.trashed_at DESC",
    )?;

    let results = stmt.query_map([], |row| {
        Ok(Block {
            id: row.get(0)?,
            content: row.get(1)?,
            block_type: row.get(2)?,
            created_at: row.get(3)?,
            updated_at: row.get(4)?,
            kind: row.get(5)?,
            template_tag: None,
        })
    })?;

    let mut items = Vec::new();
    for r in results {
        items.push(r?);
    }
    Ok(items)
}
