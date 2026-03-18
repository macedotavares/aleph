use crate::db::DbState;
use crate::error::AppError;
use crate::OrgState;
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
    org_state: State<OrgState>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();

    conn.execute(
        "INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?1, ?2)",
        rusqlite::params![block_id, now],
    )?;

    if let Err(e) = crate::org::sync(&conn, &org_state.0) {
        eprintln!("[org] sync failed after trash_block: {e}");
    }

    Ok(())
}

#[tauri::command]
pub fn restore_block(
    block_id: String,
    state: State<DbState>,
    org_state: State<OrgState>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());

    let rows = conn.execute(
        "DELETE FROM trash WHERE block_id = ?1",
        [&block_id],
    )?;

    if rows == 0 {
        return Err(AppError::NotFound(block_id));
    }

    if let Err(e) = crate::org::sync(&conn, &org_state.0) {
        eprintln!("[org] sync failed after restore_block: {e}");
    }

    Ok(())
}

#[tauri::command]
pub fn list_trash(state: State<DbState>) -> Result<Vec<Block>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());

    let mut stmt = conn.prepare(
        "SELECT b.id, b.content, b.type, b.created_at, b.updated_at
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
        })
    })?;

    let mut items = Vec::new();
    for r in results {
        items.push(r?);
    }
    Ok(items)
}
