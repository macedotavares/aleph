/// Org file layer — serializes the SQLite block tree to .org format and
/// rebuilds SQLite from a .org file.
///
/// Format contract:
///
///   * Root
///   :PROPERTIES:
///   :ID: 00000000-0000-0000-0000-000000000001
///   :END:
///   ** A tagged block   :mytag:anothertag:
///   :PROPERTIES:
///   :ID: <uuid>
///   :END:
///
/// Rules:
///   - Heading nesting encodes parent/child; document order encodes siblings.
///   - ALL blocks have an :ID: drawer (stable across restarts).
///   - Supertags are written as org heading tags: `  :tag1:tag2:` at line end.
///   - Trashed blocks are not serialized.

use rusqlite::Connection;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

const ROOT_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000001";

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

/// Parse `content` and rebuild the `blocks`, `placements`, and `block_tags`
/// tables from scratch.
pub fn load_into_sqlite(conn: &Connection, content: &str) -> Result<(), rusqlite::Error> {
    let blocks = parse(content);

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_millis() as i64;

    conn.execute("DELETE FROM trash", [])?;
    conn.execute("DELETE FROM block_tags", [])?;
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

        let parent_id: Option<&str> = if block.level == 1 {
            None
        } else {
            parent_stack.last().map(|(_, id)| id.as_str())
        };

        // Preserve the ID from the org file; only generate a fresh UUID when
        // a heading has no :ID: drawer (e.g. manually added by the user).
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

        // Rebuild tags from the heading tag syntax.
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

    // Collect org tags for this block.
    let mut tag_stmt = conn.prepare(
        "SELECT tag FROM block_tags WHERE block_id = ?1 ORDER BY tag ASC",
    )?;
    let tags: Vec<String> = tag_stmt
        .query_map([block_id], |r| r.get(0))?
        .filter_map(|r| r.ok())
        .collect();

    let tag_suffix = if tags.is_empty() {
        String::new()
    } else {
        format!("  :{}", tags.join(":") + ":")
    };

    let stars = "*".repeat(level);
    out.push_str(&format!("{} {}{}\n", stars, content, tag_suffix));

    // Every block gets an :ID: drawer — stable addresses are required for linking.
    out.push_str(":PROPERTIES:\n");
    out.push_str(&format!(":ID: {}\n", block_id));
    out.push_str(":END:\n");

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

/// Splits an org heading's text (stars + leading space already stripped) into
/// (content, tags). Org tag syntax appends `  :tag1:tag2:` at line end.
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
}

fn parse(content: &str) -> Vec<OrgBlock> {
    let mut blocks: Vec<OrgBlock> = Vec::new();

    let mut cur_level: usize = 0;
    let mut cur_content = String::new();
    let mut cur_id: Option<String> = None;
    let mut cur_tags: Vec<String> = Vec::new();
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
                    });
                }
                let raw = t[stars..].trim_start();
                let (content_str, tags) = parse_heading_tags(raw);
                cur_level = stars;
                cur_content = content_str;
                cur_tags = tags;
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
        blocks.push(OrgBlock {
            level: cur_level,
            content: cur_content,
            id: cur_id,
            tags: cur_tags,
        });
    }

    blocks
}
