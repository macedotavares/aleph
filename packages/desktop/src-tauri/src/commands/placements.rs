use crate::db::DbState;
use crate::error::AppError;
use crate::OrgState;
use crate::commands::blocks::{Block, BlockWithPlacement, Placement};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;
use uuid::Uuid;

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
                p.id, p.block_id, p.parent_id, p.position, p.created_at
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
    org_state: State<OrgState>,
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

    if let Err(e) = crate::org::sync(&conn, &org_state.0) {
        eprintln!("[org] sync failed after create_placement: {e}");
    }

    Ok(result)
}

#[tauri::command]
pub fn move_placement(
    placement_id: String,
    new_parent_id: Option<String>,
    new_position: String,
    state: State<DbState>,
    org_state: State<OrgState>,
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

    if let Err(e) = crate::org::sync(&conn, &org_state.0) {
        eprintln!("[org] sync failed after move_placement: {e}");
    }

    Ok(placement)
}

#[tauri::command]
pub fn get_backlinks(
    block_id: String,
    state: State<DbState>,
) -> Result<Vec<BlockWithPlacement>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());

    let mut stmt = conn.prepare(
        "SELECT b.id, b.content, b.type, b.created_at, b.updated_at,
                p.id, p.block_id, p.parent_id, p.position, p.created_at
         FROM blocks b
         JOIN placements p ON p.block_id = b.id
         WHERE b.content LIKE '%' || ?1 || '%'
         AND b.id != ?1
         AND b.id NOT IN (SELECT block_id FROM trash)
         ORDER BY p.position ASC",
    )?;

    let results = stmt.query_map([&block_id], |row| {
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
        })
    })?;

    let mut items = Vec::new();
    for r in results {
        items.push(r?);
    }
    Ok(items)
}
