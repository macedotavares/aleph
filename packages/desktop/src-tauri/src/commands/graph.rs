use crate::db::DbState;
use crate::error::AppError;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;

const ROOT_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000001";
const LIBRARY_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000002";
const DAYS_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000003";
const TAGS_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000004";
const PROPERTIES_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000005";

const NODE_LABEL_MAX_CHARS: usize = 80;

fn is_anchor(id: &str) -> bool {
    id == ROOT_BLOCK_ID
        || id == LIBRARY_BLOCK_ID
        || id == DAYS_BLOCK_ID
        || id == TAGS_BLOCK_ID
        || id == PROPERTIES_BLOCK_ID
}

fn truncate_chars(s: &str, max: usize) -> String {
    let mut out = String::new();
    for (i, ch) in s.chars().enumerate() {
        if i >= max {
            out.push('…');
            break;
        }
        out.push(ch);
    }
    out
}

/// Extract every `[[id:UUID][...]]` target referenced inside a block's content.
/// Aleph's inline links are stored as raw text in `blocks.content` rather than
/// in a normalized links table, so the graph has to scan content directly to
/// find them. Same convention as `org/mod.rs`'s parser uses.
fn extract_inline_link_targets(content: &str) -> Vec<String> {
    const NEEDLE: &str = "[[id:";
    const UUID_LEN: usize = 36;
    let mut out = Vec::new();
    let mut from = 0;
    while let Some(rel) = content[from..].find(NEEDLE) {
        let abs = from + rel + NEEDLE.len();
        if let Some(slice) = content.get(abs..abs + UUID_LEN) {
            let b = slice.as_bytes();
            // Quick UUID-shape check: dashes at fixed positions. We don't
            // validate hex digits — bad UUIDs just won't match any block.
            if b[8] == b'-' && b[13] == b'-' && b[18] == b'-' && b[23] == b'-' {
                out.push(slice.to_string());
            }
        }
        from = abs;
    }
    out
}

/// True when `content` is exactly one inline `[[id:…]]` reference and
/// nothing else (whitespace around it is allowed). These "mention pill"
/// blocks have no identity of their own — they're a labelled pointer at
/// the link target — so the graph view treats them as the target rather
/// than rendering a duplicate node.
///
/// Example: a block whose only content is `[[id:UUID][Marta]]` would
/// otherwise show up as a second "Marta" node connected to the canonical
/// Marta, which reads as "Marta connected to itself."
fn is_pure_mention_block(content: &str) -> bool {
    const NEEDLE: &str = "[[id:";
    const UUID_LEN: usize = 36;
    let trimmed = content.trim();
    if !trimmed.starts_with(NEEDLE) || trimmed.len() < NEEDLE.len() + UUID_LEN + 2 {
        return false;
    }
    let after_uuid_idx = NEEDLE.len() + UUID_LEN;
    let after_uuid = &trimmed[after_uuid_idx..];
    let link_end_idx = if after_uuid.starts_with("]]") {
        after_uuid_idx + 2
    } else if let Some(label_part) = after_uuid.strip_prefix("][") {
        match label_part.find("]]") {
            Some(close) => after_uuid_idx + 2 + close + 2,
            None => return false,
        }
    } else {
        return false;
    };
    trimmed[link_end_idx..].chars().all(char::is_whitespace)
}

/// Replace every `[[id:UUID][LABEL]]` with just `LABEL` for human-readable
/// node labels and tooltips. Link-less variants (`[[id:UUID]]`) collapse to
/// empty string. Anything that doesn't parse cleanly is passed through
/// verbatim — labels are best-effort, never load-bearing.
fn render_inline_links(content: &str) -> String {
    const NEEDLE: &str = "[[id:";
    const UUID_LEN: usize = 36;
    let mut out = String::with_capacity(content.len());
    let mut rest = content;
    loop {
        match rest.find(NEEDLE) {
            None => {
                out.push_str(rest);
                return out;
            }
            Some(start) => {
                out.push_str(&rest[..start]);
                let after = &rest[start + NEEDLE.len()..];
                if after.len() < UUID_LEN {
                    out.push_str(NEEDLE);
                    rest = after;
                    continue;
                }
                let after_uuid = &after[UUID_LEN..];
                if let Some(label_part) = after_uuid.strip_prefix("][") {
                    if let Some(end) = label_part.find("]]") {
                        out.push_str(&label_part[..end]);
                        rest = &label_part[end + 2..];
                        continue;
                    }
                } else if let Some(remainder) = after_uuid.strip_prefix("]]") {
                    rest = remainder;
                    continue;
                }
                // Malformed link — emit literally and step past the needle.
                out.push_str(NEEDLE);
                rest = after;
            }
        }
    }
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

#[derive(Debug, Serialize, Deserialize)]
pub struct GraphNode {
    pub id: String,
    pub kind: String, // "block" | "tag"
    pub label: String,
    pub tag: Option<String>,
    pub degree: i64,
    pub x: Option<f64>,
    pub y: Option<f64>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct GraphEdge {
    pub source: String,
    pub target: String,
    pub kind: String, // "link" | "supertag"
}

#[derive(Debug, Serialize, Deserialize)]
pub struct GraphData {
    pub nodes: Vec<GraphNode>,
    pub edges: Vec<GraphEdge>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct GraphPosition {
    #[serde(rename = "nodeId")]
    pub node_id: String,
    pub x: f64,
    pub y: f64,
}

fn tag_node_id(tag: &str) -> String {
    format!("tag:{}", tag)
}

#[tauri::command]
pub fn get_graph_data(state: State<DbState>) -> Result<GraphData, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());

    // Trash IDs once — referenced repeatedly below as a HashSet membership
    // check, which is cheaper than NOT IN subqueries in SQLite.
    let trashed: HashSet<String> = {
        let mut stmt = conn.prepare("SELECT block_id FROM trash")?;
        let collected: HashSet<String> = stmt
            .query_map([], |row| row.get::<_, String>(0))?
            .filter_map(|r| r.ok())
            .collect();
        collected
    };

    // Collect tagged block_ids and the tags they wear.
    let mut block_first_tag: HashMap<String, String> = HashMap::new();
    let mut tag_set: HashSet<String> = HashSet::new();
    let mut supertag_edges: Vec<(String, String)> = Vec::new();
    {
        let mut stmt = conn.prepare(
            "SELECT block_id, tag FROM block_tags ORDER BY block_id ASC, created_at ASC",
        )?;
        let rows = stmt
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })?
            .filter_map(|r| r.ok());
        for (block_id, tag) in rows {
            if is_anchor(&block_id) || trashed.contains(&block_id) {
                continue;
            }
            block_first_tag.entry(block_id.clone()).or_insert_with(|| tag.clone());
            tag_set.insert(tag.clone());
            supertag_edges.push((block_id, tag_node_id(&tag)));
        }
    }

    // Single-shot block-content fetch. Used for labels later.
    let mut block_content: HashMap<String, String> = HashMap::new();
    {
        let mut stmt = conn.prepare("SELECT id, content FROM blocks")?;
        let rows = stmt
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })?
            .filter_map(|r| r.ok());
        for (id, content) in rows {
            block_content.insert(id, content);
        }
    }

    // Mention-pill blocks: content is just `[[id:…]]` (with optional label).
    // These are not standalone concepts — they label a reference to another
    // block and otherwise have no content of their own. We hide them from
    // the graph (unless tagged) so they don't render as a duplicate of the
    // link target. See `is_pure_mention_block` for the precise rule.
    let pure_mention_blocks: HashSet<String> = block_content
        .iter()
        .filter(|(_, content)| is_pure_mention_block(content))
        .map(|(id, _)| id.clone())
        .collect();
    let is_hidden_pill = |id: &str| -> bool {
        pure_mention_blocks.contains(id) && !block_first_tag.contains_key(id)
    };

    // First pass: collect all candidate link edges from three sources:
    //   1. Property-value references (block_property_values.ref_block_id)
    //   2. Inline `[[id:UUID]]` links in block content
    //   3. Reference clones (placements.is_reference = 1) — parent → block
    // All are flattened into one (source, target) list, deduplicated. Mentions
    // and clones are merged: the graph view doesn't distinguish them.
    let mut raw_edge_set: HashSet<(String, String)> = HashSet::new();
    {
        let mut stmt = conn.prepare(
            "SELECT bp.block_id, bpv.ref_block_id
             FROM block_property_values bpv
             JOIN block_properties bp ON bp.id = bpv.property_id
             WHERE bpv.ref_block_id IS NOT NULL",
        )?;
        let rows = stmt
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })?
            .filter_map(|r| r.ok());
        for (owner, target) in rows {
            raw_edge_set.insert((owner, target));
        }
    }
    // Inline links live only in block content text. Scan once, build edges
    // wherever a `[[id:UUID]]` reference points at a block we know about.
    for (owner, content) in &block_content {
        if content.is_empty() { continue; }
        for target in extract_inline_link_targets(content) {
            if block_content.contains_key(&target) {
                raw_edge_set.insert((owner.clone(), target));
            }
        }
    }
    // Reference clones: a placement with is_reference=1 means the parent block
    // points at the child as a reference (drag-clone or @mention auto-promote).
    {
        let mut stmt = conn.prepare(
            "SELECT parent_id, block_id FROM placements WHERE is_reference = 1 AND parent_id IS NOT NULL",
        )?;
        let rows = stmt
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })?
            .filter_map(|r| r.ok());
        for (parent, child) in rows {
            raw_edge_set.insert((parent, child));
        }
    }
    let link_edges: Vec<(String, String)> = raw_edge_set
        .into_iter()
        .filter(|(owner, target)| {
            !is_anchor(owner)
                && !is_anchor(target)
                && owner != target
                && !trashed.contains(owner)
                && !trashed.contains(target)
                // Both endpoints must reference real blocks we have content for.
                // (Targets of inline `[[id:…]]` to non-existent blocks are
                // already filtered above; this also drops clone edges to
                // already-deleted blocks not yet in trash.)
                && block_content.contains_key(owner)
                && block_content.contains_key(target)
                // Mention-pill blocks aren't real graph entities — drop any
                // edge that touches one. Also keeps them out of block_node_ids
                // since the only way an untagged block enters that set is by
                // being an edge endpoint.
                && !is_hidden_pill(owner)
                && !is_hidden_pill(target)
        })
        .collect();

    // Final block node set: tagged blocks + every endpoint of a kept link edge.
    let mut block_node_ids: HashSet<String> = block_first_tag.keys().cloned().collect();
    for (a, b) in &link_edges {
        block_node_ids.insert(a.clone());
        block_node_ids.insert(b.clone());
    }

    let mut block_labels: HashMap<String, String> = HashMap::new();
    for id in &block_node_ids {
        let raw = block_content.get(id).map(|s| s.as_str()).unwrap_or("");
        let rendered = render_inline_links(raw);
        let trimmed = rendered.trim();
        let label = if trimmed.is_empty() {
            String::from("(empty)")
        } else {
            truncate_chars(trimmed, NODE_LABEL_MAX_CHARS)
        };
        block_labels.insert(id.clone(), label);
    }

    // Hydrate saved positions (ignore orphans for unknown nodes).
    let mut positions: HashMap<String, (f64, f64)> = HashMap::new();
    {
        let mut stmt = conn.prepare("SELECT node_id, x, y FROM graph_node_positions")?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, f64>(1)?,
                    row.get::<_, f64>(2)?,
                ))
            })?
            .filter_map(|r| r.ok());
        for (id, x, y) in rows {
            positions.insert(id, (x, y));
        }
    }

    // Compute degree across all edges before building the node list.
    let mut degree: HashMap<String, i64> = HashMap::new();
    let bump = |d: &mut HashMap<String, i64>, k: &str| {
        *d.entry(k.to_string()).or_insert(0) += 1;
    };
    for (a, b) in &link_edges {
        bump(&mut degree, a);
        bump(&mut degree, b);
    }
    for (a, b) in &supertag_edges {
        bump(&mut degree, a);
        bump(&mut degree, b);
    }

    // Build nodes.
    let mut nodes: Vec<GraphNode> = Vec::new();
    for id in &block_node_ids {
        let label = block_labels
            .get(id)
            .cloned()
            .unwrap_or_else(|| String::from("(missing)"));
        let pos = positions.get(id).copied();
        nodes.push(GraphNode {
            id: id.clone(),
            kind: "block".to_string(),
            label,
            tag: block_first_tag.get(id).cloned(),
            degree: *degree.get(id).unwrap_or(&0),
            x: pos.map(|p| p.0),
            y: pos.map(|p| p.1),
        });
    }
    for tag in &tag_set {
        let id = tag_node_id(tag);
        let pos = positions.get(&id).copied();
        nodes.push(GraphNode {
            id: id.clone(),
            kind: "tag".to_string(),
            label: format!("#{}", tag),
            tag: Some(tag.clone()),
            degree: *degree.get(&id).unwrap_or(&0),
            x: pos.map(|p| p.0),
            y: pos.map(|p| p.1),
        });
    }

    // Stable ordering helps the simulation produce reproducible layouts on
    // first render — d3-force will iterate in insertion order.
    nodes.sort_by(|a, b| a.id.cmp(&b.id));

    let mut edges: Vec<GraphEdge> = Vec::with_capacity(link_edges.len() + supertag_edges.len());
    for (s, t) in link_edges {
        edges.push(GraphEdge {
            source: s,
            target: t,
            kind: "link".to_string(),
        });
    }
    for (s, t) in supertag_edges {
        edges.push(GraphEdge {
            source: s,
            target: t,
            kind: "supertag".to_string(),
        });
    }

    Ok(GraphData { nodes, edges })
}

#[tauri::command]
pub fn get_graph_positions(state: State<DbState>) -> Result<Vec<GraphPosition>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let mut stmt = conn.prepare("SELECT node_id, x, y FROM graph_node_positions")?;
    let rows = stmt.query_map([], |row| {
        Ok(GraphPosition {
            node_id: row.get(0)?,
            x: row.get(1)?,
            y: row.get(2)?,
        })
    })?;
    let mut items = Vec::new();
    for r in rows {
        items.push(r?);
    }
    Ok(items)
}

#[tauri::command]
pub fn save_graph_positions(
    positions: Vec<GraphPosition>,
    state: State<DbState>,
) -> Result<(), AppError> {
    if positions.is_empty() {
        return Ok(());
    }
    let mut conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();
    let tx = conn.transaction()?;
    {
        let mut stmt = tx.prepare(
            "INSERT INTO graph_node_positions (node_id, x, y, updated_at)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(node_id) DO UPDATE SET
               x = excluded.x,
               y = excluded.y,
               updated_at = excluded.updated_at",
        )?;
        for p in &positions {
            stmt.execute(rusqlite::params![p.node_id, p.x, p.y, now])?;
        }
    }
    tx.commit()?;
    Ok(())
}

#[tauri::command]
pub fn clear_graph_positions(state: State<DbState>) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    conn.execute("DELETE FROM graph_node_positions", [])?;
    Ok(())
}
