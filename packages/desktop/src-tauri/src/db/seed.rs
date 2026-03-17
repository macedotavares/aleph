use rusqlite::{Connection, Result};
use std::time::{SystemTime, UNIX_EPOCH};

const ROOT_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000001";
const LIBRARY_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000002";
const DAYS_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000003";

pub fn seed_if_needed(conn: &Connection) -> Result<()> {
    // Always restore seed blocks from trash — they must never stay deleted.
    conn.execute(
        "DELETE FROM trash WHERE block_id IN (?1, ?2, ?3)",
        [ROOT_BLOCK_ID, LIBRARY_BLOCK_ID, DAYS_BLOCK_ID],
    )?;

    // Create seed blocks if they don't exist yet.
    let count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM blocks WHERE id = ?1",
        [ROOT_BLOCK_ID],
        |row| row.get(0),
    )?;

    if count > 0 {
        // Blocks exist — ensure their placements are also present.
        ensure_seed_placements(conn)?;
        return Ok(());
    }

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_millis() as i64;

    conn.execute(
        "INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?1, ?2, NULL, ?3, ?3)",
        [ROOT_BLOCK_ID, "Root", &now.to_string()],
    )?;

    conn.execute(
        "INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?1, ?2, NULL, ?3, ?3)",
        [LIBRARY_BLOCK_ID, "Library", &now.to_string()],
    )?;

    conn.execute(
        "INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?1, ?2, NULL, ?3, ?3)",
        [DAYS_BLOCK_ID, "Days", &now.to_string()],
    )?;

    ensure_seed_placements(conn)?;

    Ok(())
}

/// Ensure Library and Days exist as blocks and have placements under Root.
/// Uses INSERT OR IGNORE so it's safe to call even after a partial org load
/// that may have rebuilt those blocks with wrong IDs.
fn ensure_seed_placements(conn: &Connection) -> Result<()> {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_millis() as i64;

    // Guarantee Root exists too — needed as the parent_id FK target.
    conn.execute(
        "INSERT OR IGNORE INTO blocks (id, content, type, created_at, updated_at) \
         VALUES (?1, 'Root', NULL, ?2, ?2)",
        rusqlite::params![ROOT_BLOCK_ID, now],
    )?;

    for (block_id, label, position) in [
        (LIBRARY_BLOCK_ID, "Library", "a0"),
        (DAYS_BLOCK_ID, "Days", "a1"),
    ] {
        // Guarantee the block itself exists with the canonical ID.
        conn.execute(
            "INSERT OR IGNORE INTO blocks (id, content, type, created_at, updated_at) \
             VALUES (?1, ?2, NULL, ?3, ?3)",
            rusqlite::params![block_id, label, now],
        )?;

        let exists: i64 = conn.query_row(
            "SELECT COUNT(*) FROM placements WHERE block_id = ?1 AND parent_id = ?2",
            [block_id, ROOT_BLOCK_ID],
            |row| row.get(0),
        )?;
        if exists == 0 {
            let placement_id = uuid::Uuid::new_v4().to_string();
            conn.execute(
                "INSERT INTO placements (id, block_id, parent_id, position, created_at) \
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                rusqlite::params![placement_id, block_id, ROOT_BLOCK_ID, position, now],
            )?;
        }
    }

    Ok(())
}
