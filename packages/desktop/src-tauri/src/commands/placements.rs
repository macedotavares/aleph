use crate::db::DbState;
use crate::error::AppError;
use crate::OrgSyncTx;
use crate::commands::blocks::{Block, BlockWithPlacement, Placement};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;
use uuid::Uuid;

const LIBRARY_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000002";

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

#[tauri::command]
pub fn get_children(
    parent_id: Option<String>,
    state: State<DbState>,
) -> Result<Vec<BlockWithPlacement>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());

    let mut stmt = conn.prepare(
        "SELECT b.id, b.content, b.type, b.created_at, b.updated_at,
                p.id, p.block_id, p.parent_id, p.position, p.created_at,
                (SELECT COUNT(*) FROM placements WHERE block_id = b.id) AS placement_count
         FROM placements p
         JOIN blocks b ON b.id = p.block_id
         WHERE p.parent_id IS ?1
         AND b.id NOT IN (SELECT block_id FROM trash)
         ORDER BY p.position ASC",
    )?;

    let results = stmt.query_map([parent_id], |row| {
        Ok(BlockWithPlacement {
            block: Block {
                id: row.get(0)?,
                content: row.get(1)?,
                block_type: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
            },
            placement: Placement {
                id: row.get(5)?,
                block_id: row.get(6)?,
                parent_id: row.get(7)?,
                position: row.get(8)?,
                created_at: row.get(9)?,
            },
            placement_count: row.get(10)?,
        })
    })?;

    let mut items = Vec::new();
    for r in results {
        items.push(r?);
    }
    Ok(items)
}

#[tauri::command]
pub fn create_placement(
    block_id: String,
    parent_id: Option<String>,
    position: String,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<Placement, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();
    let placement_id = Uuid::new_v4().to_string();

    conn.execute(
        "INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        rusqlite::params![placement_id, block_id, parent_id, position, now],
    )?;

    let result = Placement {
        id: placement_id,
        block_id,
        parent_id,
        position,
        created_at: now,
    };

    let _ = sync_tx.0.try_send(());

    Ok(result)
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
        "SELECT id, block_id, parent_id, position, created_at FROM placements WHERE id = ?1",
        [&placement_id],
        |row| {
            Ok(Placement {
                id: row.get(0)?,
                block_id: row.get(1)?,
                parent_id: row.get(2)?,
                position: row.get(3)?,
                created_at: row.get(4)?,
            })
        },
    )?;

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
                (SELECT COUNT(*) FROM placements WHERE block_id = b.id) AS placement_count
         FROM blocks b
         JOIN placements p ON p.block_id = b.id
         WHERE b.rowid IN (SELECT rowid FROM blocks_fts WHERE blocks_fts MATCH ?1)
         AND b.id != ?2
         AND b.id NOT IN (SELECT block_id FROM trash)
         ORDER BY p.position ASC",
    )?;

    let results = stmt.query_map(rusqlite::params![fts_query, block_id], |row| {
        Ok(BlockWithPlacement {
            block: Block {
                id: row.get(0)?,
                content: row.get(1)?,
                block_type: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
            },
            placement: Placement {
                id: row.get(5)?,
                block_id: row.get(6)?,
                parent_id: row.get(7)?,
                position: row.get(8)?,
                created_at: row.get(9)?,
            },
            placement_count: row.get(10)?,
        })
    })?;

    let mut items = Vec::new();
    for r in results {
        items.push(r?);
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

    // 3. Ensure referenced block has a placement under Library.
    let has_library_placement: bool = conn
        .query_row(
            "SELECT COUNT(*) FROM placements WHERE block_id = ?1 AND parent_id = ?2",
            rusqlite::params![referenced_block_id, LIBRARY_BLOCK_ID],
            |row| row.get::<_, i64>(0),
        )
        .unwrap_or(0) > 0;
    if !has_library_placement {
        let lib_placement_id = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
            rusqlite::params![lib_placement_id, referenced_block_id, LIBRARY_BLOCK_ID, library_position, now],
        )?;
    }

    // 4. Create new placement for referenced block at the container's position.
    let new_placement_id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        rusqlite::params![new_placement_id, referenced_block_id, parent_id, position, now],
    )?;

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

    let block = conn.query_row(
        "SELECT id, content, type, created_at, updated_at FROM blocks WHERE id = ?1",
        [&referenced_block_id],
        |row| {
            Ok(Block {
                id: row.get(0)?,
                content: row.get(1)?,
                block_type: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
            })
        },
    )?;

    Ok(BlockWithPlacement {
        block,
        placement: Placement {
            id: new_placement_id,
            block_id: referenced_block_id,
            parent_id,
            position,
            created_at: now,
        },
        placement_count,
    })
}
