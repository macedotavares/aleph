//! Search-node commands. Implements the kind discriminator for blocks,
//! storage of the per-block filter AST, and the AST→SQL translator that
//! turns a filter into a list of `BlockWithPlacement` rows for the
//! outliner to render as children of the search node.

use crate::commands::blocks::{Block, BlockWithPlacement, Placement};
use crate::db::DbState;
use crate::error::AppError;
use crate::OrgSyncTx;
use rusqlite::types::ToSql;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;

const LIBRARY_BLOCK_ID: &str = "00000000-0000-0000-0000-000000000002";
const DEFAULT_SEARCH_LIMIT: i64 = 200;

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

// ---------------------------------------------------------------------------
// Filter AST (mirrors packages/shared/src/types/search.ts)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum PropertyOp {
    HasAny,
    HasAll,
    Exists,
    NotExists,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TypedValue {
    #[serde(rename = "type")]
    pub value_type: String,
    pub raw: String,
    #[serde(default, rename = "refBlockId")]
    pub ref_block_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum FilterNode {
    All { children: Vec<FilterNode> },
    Any { children: Vec<FilterNode> },
    Not { child: Box<FilterNode> },
    Tag { tag: String },
    Property {
        #[serde(rename = "propertyId")]
        property_id: String,
        op: PropertyOp,
        #[serde(default)]
        values: Vec<TypedValue>,
    },
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct SearchQuery {
    pub filter: Option<FilterNode>,
    #[serde(default)]
    pub limit: Option<i64>,
}

// ---------------------------------------------------------------------------
// AST → SQL
// ---------------------------------------------------------------------------

/// Render a filter node into a SQL fragment that evaluates to true/false for
/// the outer `blocks b` row, plus the positional bindings to feed into it.
fn translate(node: &FilterNode, params: &mut Vec<Box<dyn ToSql>>) -> String {
    match node {
        FilterNode::All { children } => {
            if children.is_empty() {
                return "1=1".to_string();
            }
            let parts: Vec<String> =
                children.iter().map(|c| translate(c, params)).collect();
            format!("({})", parts.join(" AND "))
        }
        FilterNode::Any { children } => {
            if children.is_empty() {
                return "1=0".to_string();
            }
            let parts: Vec<String> =
                children.iter().map(|c| translate(c, params)).collect();
            format!("({})", parts.join(" OR "))
        }
        FilterNode::Not { child } => {
            let inner = translate(child, params);
            format!("NOT ({})", inner)
        }
        FilterNode::Tag { tag } => {
            params.push(Box::new(tag.clone()));
            "EXISTS (SELECT 1 FROM block_tags bt WHERE bt.block_id = b.id AND bt.tag = ?)".to_string()
        }
        FilterNode::Property { property_id, op, values } => {
            match op {
                PropertyOp::Exists => {
                    params.push(Box::new(property_id.clone()));
                    "EXISTS (SELECT 1 FROM block_properties bp WHERE bp.block_id = b.id AND bp.property_id = ?)".to_string()
                }
                PropertyOp::NotExists => {
                    params.push(Box::new(property_id.clone()));
                    "NOT EXISTS (SELECT 1 FROM block_properties bp WHERE bp.block_id = b.id AND bp.property_id = ?)".to_string()
                }
                PropertyOp::HasAny => has_values_sql(property_id, values, params, false),
                PropertyOp::HasAll => has_values_sql(property_id, values, params, true),
            }
        }
    }
}

/// Build `EXISTS (...)` clauses that test whether a block's value list for a
/// given property contains at least one (`require_all = false`) or every
/// (`require_all = true`) of `values`. Each TypedValue with a non-null
/// `ref_block_id` matches against `bpv.ref_block_id`; otherwise against the
/// rendered string in `bpv.value`. An empty value list collapses to `1=0`
/// (has-any) / `1=1` (has-all) — consistent with set semantics.
fn has_values_sql(
    property_id: &str,
    values: &[TypedValue],
    params: &mut Vec<Box<dyn ToSql>>,
    require_all: bool,
) -> String {
    if values.is_empty() {
        return if require_all { "1=1" } else { "1=0" }.to_string();
    }

    if !require_all {
        // EXISTS (... AND (v1 OR v2 OR ...))
        params.push(Box::new(property_id.to_string()));
        let conds: Vec<String> = values
            .iter()
            .map(|v| {
                if let Some(ref rid) = v.ref_block_id {
                    params.push(Box::new(rid.clone()));
                    "bpv.ref_block_id = ?".to_string()
                } else {
                    params.push(Box::new(v.raw.clone()));
                    "bpv.value = ?".to_string()
                }
            })
            .collect();
        format!(
            "EXISTS (SELECT 1 FROM block_properties bp \
             JOIN block_property_values bpv ON bpv.property_id = bp.id \
             WHERE bp.block_id = b.id AND bp.property_id = ? AND ({}))",
            conds.join(" OR ")
        )
    } else {
        // AND-chain of single-value EXISTS clauses.
        let parts: Vec<String> = values
            .iter()
            .map(|v| {
                params.push(Box::new(property_id.to_string()));
                if let Some(ref rid) = v.ref_block_id {
                    params.push(Box::new(rid.clone()));
                    "EXISTS (SELECT 1 FROM block_properties bp \
                     JOIN block_property_values bpv ON bpv.property_id = bp.id \
                     WHERE bp.block_id = b.id AND bp.property_id = ? AND bpv.ref_block_id = ?)"
                        .to_string()
                } else {
                    params.push(Box::new(v.raw.clone()));
                    "EXISTS (SELECT 1 FROM block_properties bp \
                     JOIN block_property_values bpv ON bpv.property_id = bp.id \
                     WHERE bp.block_id = b.id AND bp.property_id = ? AND bpv.value = ?)"
                        .to_string()
                }
            })
            .collect();
        format!("({})", parts.join(" AND "))
    }
}

// ---------------------------------------------------------------------------
// Tauri commands
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn set_block_kind(
    block_id: String,
    kind: Option<String>,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();

    // Normalize: empty string means "clear".
    let kind = kind.filter(|k| !k.is_empty());

    let rows = conn.execute(
        "UPDATE blocks SET kind = ?1, updated_at = ?2 WHERE id = ?3",
        rusqlite::params![kind, now, block_id],
    )?;
    if rows == 0 {
        return Err(AppError::NotFound(block_id));
    }

    if kind.is_none() {
        conn.execute(
            "DELETE FROM block_search_queries WHERE block_id = ?1",
            [&block_id],
        )?;
    }

    let _ = sync_tx.0.try_send(());
    Ok(())
}

#[tauri::command]
pub fn get_search_query(
    block_id: String,
    state: State<DbState>,
) -> Result<Option<SearchQuery>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let json: Option<String> = conn
        .query_row(
            "SELECT query_json FROM block_search_queries WHERE block_id = ?1",
            [&block_id],
            |row| row.get(0),
        )
        .ok();
    match json {
        None => Ok(None),
        Some(s) => match serde_json::from_str::<SearchQuery>(&s) {
            Ok(q) => Ok(Some(q)),
            // Treat unparseable JSON as no query rather than failing — a
            // future schema change shouldn't soft-brick existing search nodes.
            Err(_) => Ok(None),
        },
    }
}

#[tauri::command]
pub fn set_search_query(
    block_id: String,
    query: SearchQuery,
    state: State<DbState>,
    sync_tx: State<OrgSyncTx>,
) -> Result<(), AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_ms();
    let json = serde_json::to_string(&query)
        .map_err(|e| AppError::InvalidInput(format!("invalid search query: {e}")))?;
    conn.execute(
        "INSERT INTO block_search_queries (block_id, query_json, updated_at) \
         VALUES (?1, ?2, ?3) \
         ON CONFLICT(block_id) DO UPDATE SET query_json = excluded.query_json, updated_at = excluded.updated_at",
        rusqlite::params![block_id, json, now],
    )?;
    // Also bump the block's updated_at so the org flush picks it up.
    conn.execute(
        "UPDATE blocks SET updated_at = ?1 WHERE id = ?2",
        rusqlite::params![now, block_id],
    )?;
    let _ = sync_tx.0.try_send(());
    Ok(())
}

#[tauri::command]
pub fn execute_search_query(
    block_id: String,
    query: SearchQuery,
    state: State<DbState>,
) -> Result<Vec<BlockWithPlacement>, AppError> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());

    // Collect the search node and its ancestors so they're excluded from the
    // result set — otherwise a search node living under Library could list
    // itself, creating visual recursion.
    let mut excluded: HashSet<String> = HashSet::new();
    excluded.insert(block_id.clone());
    {
        let mut frontier: Vec<String> = vec![block_id.clone()];
        let mut stmt = conn.prepare(
            "SELECT parent_id FROM placements WHERE block_id = ?1 AND parent_id IS NOT NULL",
        )?;
        while let Some(current) = frontier.pop() {
            let parents: Vec<String> = stmt
                .query_map([&current], |row| row.get::<_, String>(0))?
                .filter_map(|r| r.ok())
                .collect();
            for pid in parents {
                if excluded.insert(pid.clone()) {
                    frontier.push(pid);
                }
            }
        }
    }

    // No filter or an empty filter group → no results. Without this, an
    // empty AST translates to `1=1` and the search node would surface every
    // block in the workspace, which made newly-created search nodes look
    // like they were sucking in their siblings.
    let has_clauses = match &query.filter {
        None => false,
        Some(FilterNode::All { children }) | Some(FilterNode::Any { children }) => {
            !children.is_empty()
        }
        Some(_) => true,
    };
    if !has_clauses {
        return Ok(Vec::new());
    }

    let mut params: Vec<Box<dyn ToSql>> = Vec::new();
    let where_sql = match &query.filter {
        None => unreachable!("guarded by has_clauses above"),
        Some(f) => translate(f, &mut params),
    };

    let limit = query.limit.unwrap_or(DEFAULT_SEARCH_LIMIT).max(1).min(1000);

    // Trailing positional params: LIBRARY_BLOCK_ID for canonical-placement
    // ordering, then the limit. Excluded IDs use `IN (?, ?, ...)`.
    let exclusion_placeholders = if excluded.is_empty() {
        "''".to_string()
    } else {
        std::iter::repeat("?")
            .take(excluded.len())
            .collect::<Vec<_>>()
            .join(", ")
    };

    let sql = format!(
        "SELECT b.id, b.content, b.type, b.created_at, b.updated_at, b.kind,
                p.id, p.block_id, p.parent_id, p.position, p.created_at,
                (SELECT COUNT(*) FROM placements WHERE block_id = b.id) AS placement_count,
                (SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = b.id) AS prop_value_refs,
                (SELECT GROUP_CONCAT(tag, char(31)) FROM block_tags WHERE block_id = b.id) AS tags_csv
         FROM blocks b
         JOIN placements p ON p.id = (
             SELECT id FROM placements
             WHERE block_id = b.id
             ORDER BY (parent_id = ?) DESC, created_at ASC
             LIMIT 1
         )
         WHERE b.id NOT IN ({})
           AND b.id NOT IN (SELECT block_id FROM trash)
           AND ({})
         ORDER BY b.updated_at DESC
         LIMIT ?",
        exclusion_placeholders, where_sql
    );

    // Final binding order: filter params first (positional in `where_sql`),
    // then LIBRARY id (anchors canonical-placement ordering), then excluded
    // ids, then limit. The wrapper places `?` at the start (LIBRARY) and at
    // the end (limit), with the IN list and filter expression in between —
    // we have to mirror that ordering exactly.
    let mut bound: Vec<Box<dyn ToSql>> = Vec::new();
    bound.push(Box::new(LIBRARY_BLOCK_ID.to_string())); // first ? in JOIN ordering clause
    for id in &excluded {
        bound.push(Box::new(id.clone()));
    }
    bound.append(&mut params);
    bound.push(Box::new(limit));

    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt
        .query_map(rusqlite::params_from_iter(bound.iter().map(|p| p.as_ref())), |row| {
            let placement_count: i64 = row.get(11)?;
            let prop_value_refs: i64 = row.get(12)?;
            let tags_csv: Option<String> = row.get(13)?;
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
                    kind: row.get(5)?,
                },
                placement: Placement {
                    id: row.get(6)?,
                    block_id: row.get(7)?,
                    parent_id: row.get(8)?,
                    position: row.get(9)?,
                    created_at: row.get(10)?,
                    // Search results — not editable in-place; reify rule
                    // doesn't fire here.
                    is_reference: false,
                },
                placement_count,
                prop_value_ref_count: prop_value_refs,
                reference_count: placement_count + prop_value_refs,
                tags,
            })
        })?
        .filter_map(|r| r.ok())
        .collect();
    Ok(rows)
}
