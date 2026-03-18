use crate::db::DbState;
use crate::error::AppError;
use crate::OrgState;
use serde::{Deserialize, Serialize};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;
use uuid::Uuid;

#[derive(Debug, Serialize, Deserialize)]
pub struct Block {
    pub id: String,
    pub content: String,
    #[serde(rename = "type")]
    pub block_type: Option<String>,
    #[serde(rename = "createdAt")]
    pub created_at: i64,
    #[serde(rename = "updatedAt")]
    pub updated_at: i64,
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
}

#[derive(Debug, Serialize, Deserialize)]
pub struct BlockWithPlacement {
    pub block: Block,
    pub placement: Placement,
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

#[tauri::command]
pub fn add_tag(
    block_id: String,
    tag: String,
    state: State<DbState>,
    org_state: State<OrgState>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();
    conn.execute(
        "INSERT OR REPLACE INTO block_tags (block_id, tag, created_at) VALUES (?1, ?2, ?3)",
        rusqlite::params![block_id, tag, now],
    )?;
    if let Err(e) = crate::org::sync(&conn, &org_state.0) {
        eprintln!("[org] sync failed after add_tag: {e}");
    }
    Ok(())
}

#[tauri::command]
pub fn remove_tag(
    block_id: String,
    tag: String,
    state: State<DbState>,
    org_state: State<OrgState>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    conn.execute(
        "DELETE FROM block_tags WHERE block_id = ?1 AND tag = ?2",
        rusqlite::params![block_id, tag],
    )?;
    if let Err(e) = crate::org::sync(&conn, &org_state.0) {
        eprintln!("[org] sync failed after remove_tag: {e}");
    }
    Ok(())
}

#[tauri::command]
pub fn search_blocks(
    query: String,
    state: State<DbState>,
) -> Result<Vec<BlockWithPlacement>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let pattern = format!("%{}%", query);
    let mut stmt = conn.prepare(
        "SELECT b.id, b.content, b.type, b.created_at, b.updated_at,
                p.id, p.block_id, p.parent_id, p.position, p.created_at
         FROM blocks b
         JOIN placements p ON p.block_id = b.id
         WHERE (
             b.content LIKE ?1
             OR EXISTS (
                 SELECT 1 FROM block_tags bt WHERE bt.block_id = b.id AND bt.tag LIKE ?1
             )
         )
         AND b.id NOT IN (SELECT block_id FROM trash)
         ORDER BY b.updated_at DESC
         LIMIT 20",
    )?;
    let results = stmt.query_map([&pattern], |row| {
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
    for r in results { items.push(r?); }
    Ok(items)
}

#[tauri::command]
pub fn get_block(id: String, state: State<DbState>) -> Result<Block, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let block = conn.query_row(
        "SELECT id, content, type, created_at, updated_at FROM blocks WHERE id = ?1",
        [&id],
        |row| {
            Ok(Block {
                id: row.get(0)?,
                content: row.get(1)?,
                block_type: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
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
    org_state: State<OrgState>,
) -> Result<BlockWithPlacement, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();
    let block_id = Uuid::new_v4().to_string();
    let placement_id = Uuid::new_v4().to_string();

    conn.execute(
        "INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)",
        rusqlite::params![block_id, content, block_type, now],
    )?;

    conn.execute(
        "INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        rusqlite::params![placement_id, block_id, parent_id, position, now],
    )?;

    let result = BlockWithPlacement {
        block: Block {
            id: block_id.clone(),
            content,
            block_type,
            created_at: now,
            updated_at: now,
        },
        placement: Placement {
            id: placement_id,
            block_id,
            parent_id,
            position,
            created_at: now,
        },
    };

    if let Err(e) = crate::org::sync(&conn, &org_state.0) {
        eprintln!("[org] sync failed after create_block: {e}");
    }

    Ok(result)
}

#[tauri::command]
pub fn update_block(
    id: String,
    content: String,
    block_type: Option<String>,
    state: State<DbState>,
    org_state: State<OrgState>,
) -> Result<Block, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();

    let rows = conn.execute(
        "UPDATE blocks SET content = ?1, type = ?2, updated_at = ?3 WHERE id = ?4",
        rusqlite::params![content, block_type, now, id],
    )?;

    if rows == 0 {
        return Err(AppError::NotFound(id));
    }

    let block = conn.query_row(
        "SELECT id, content, type, created_at, updated_at FROM blocks WHERE id = ?1",
        [&id],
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

    if let Err(e) = crate::org::sync(&conn, &org_state.0) {
        eprintln!("[org] sync failed after update_block: {e}");
    }

    Ok(block)
}
