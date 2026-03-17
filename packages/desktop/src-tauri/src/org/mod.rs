/// Org file layer — serializes the SQLite block tree to .org format and
/// rebuilds SQLite from a .org file.
///
/// Format contract:
///
///   * Root
///   :PROPERTIES:
///   :ID: 00000000-0000-0000-0000-000000000001
///   :END:
///   ** Library
///   :PROPERTIES:
///   :ID: 00000000-0000-0000-0000-000000000002
///   :END:
///   ** Days
///   :PROPERTIES:
///   :ID: 00000000-0000-0000-0000-000000000003
///   :END:
///   ** A normal block
///   *** A child block
///
/// Rules:
///   - Heading nesting encodes parent/child; document order encodes siblings.
///   - :ID: is written ONLY for the three anchor blocks (Root, Library, Days).
///     All other blocks receive a fresh UUID on every load — IDs are assigned
///     lazily when a block is first linked or embedded (not yet implemented).
///   - Trashed blocks are not serialized.

use rusqlite::Connection;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

const ROOT_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000001";
const LIBRARY_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000002";
const DAYS_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000003";

/// Blocks whose IDs must survive across restarts because app code references
/// them by their hardcoded UUID.
const ANCHOR_IDS: &[&str] = &[ROOT_BLOCK_ID, LIBRARY_BLOCK_ID, DAYS_BLOCK_ID];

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

/// Parse `content` and rebuild the `blocks` + `placements` tables from scratch.
pub fn load_into_sqlite(conn: &Connection, content: &str) -> Result<(), rusqlite::Error> {
    let blocks = parse(content);

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_millis() as i64;

    conn.execute("DELETE FROM trash", [])?;
    conn.execute("DELETE FROM blocks", [])?;

    // Stack: (heading_level, block_id) for parent resolution.
    let mut parent_stack: Vec<(usize, String)> = Vec::new();
    // Sibling counter per parent — position is derived from document order.
    let mut sibling_index: std::collections::HashMap<String, usize> =
        std::collections::HashMap::new();

    for block in &blocks {
        while parent_stack.last().map_or(false, |(l, _)| *l >= block.level) {
            parent_stack.pop();
        }

        // Level-1 has no placement row (Root is the implicit container).
        let parent_id: Option<&str> = if block.level == 1 {
            None
        } else {
            parent_stack.last().map(|(_, id)| id.as_str())
        };

        // Use the preserved ID for anchor blocks; assign a fresh UUID otherwise.
        let block_id = block
            .id
            .clone()
            .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());

        conn.execute(
            "INSERT OR REPLACE INTO blocks \
             (id, content, type, created_at, updated_at) \
             VALUES (?1, ?2, NULL, ?3, ?3)",
            rusqlite::params![block_id, block.content, now],
        )?;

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

        parent_stack.push((block.level, block_id));
    }

    Ok(())
}

// ---------------------------------------------------------------------------
// Serializer
// ---------------------------------------------------------------------------

fn serialize(conn: &Connection) -> Result<String, rusqlite::Error> {
    let mut out = String::new();
    write_block(conn, ROOT_BLOCK_ID, 1, &mut out)?;
    Ok(out)
}

fn write_block(
    conn: &Connection,
    block_id: &str,
    level: usize,
    out: &mut String,
) -> Result<(), rusqlite::Error> {
    let content: String = conn
        .query_row(
            "SELECT content FROM blocks WHERE id = ?1",
            [block_id],
            |r| r.get(0),
        )
        .unwrap_or_default();

    let stars = "*".repeat(level);
    out.push_str(&format!("{} {}\n", stars, content));

    // Only anchor blocks get an :ID: drawer — everyone else is just a heading.
    if ANCHOR_IDS.contains(&block_id) {
        out.push_str(":PROPERTIES:\n");
        out.push_str(&format!(":ID: {}\n", block_id));
        out.push_str(":END:\n");
    }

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
// Helpers
// ---------------------------------------------------------------------------

/// Maps a 0-based sibling index to a lexicographically ordered position key.
fn index_to_key(n: usize) -> String {
    let letter = (b'a' + (n / 10) as u8) as char;
    let digit = n % 10;
    format!("{}{}", letter, digit)
}

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

struct OrgBlock {
    level: usize,
    content: String,
    /// Present only for anchor blocks (those with an :ID: drawer).
    /// All other blocks receive a fresh UUID at load time.
    id: Option<String>,
}

fn parse(content: &str) -> Vec<OrgBlock> {
    let mut blocks: Vec<OrgBlock> = Vec::new();

    let mut cur_level: usize = 0;
    let mut cur_content = String::new();
    let mut cur_id: Option<String> = None;
    let mut in_props = false;
    let mut has_block = false;

    let flush = |blocks: &mut Vec<OrgBlock>,
                 level: usize,
                 content: &str,
                 id: Option<String>| {
        blocks.push(OrgBlock {
            level,
            content: content.to_string(),
            id,
        });
    };

    for line in content.lines() {
        let t = line.trim_end();

        if t.starts_with('*') {
            let stars = t.bytes().take_while(|&b| b == b'*').count();
            if stars == t.len() || t.as_bytes().get(stars) == Some(&b' ') {
                if has_block {
                    flush(&mut blocks, cur_level, &cur_content, cur_id.take());
                }
                cur_level = stars;
                cur_content = t[stars..].trim_start().to_string();
                cur_id = None;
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
            }
        }
    }

    if has_block {
        flush(&mut blocks, cur_level, &cur_content, cur_id);
    }

    blocks
}
