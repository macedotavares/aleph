//! Search-node commands. Implements the kind discriminator for blocks,
//! storage of the per-block filter AST, and the AST→SQL translator that
//! turns a filter into a list of `BlockWithPlacement` rows for the
//! outliner to render as children of the search node.

use crate::commands::blocks::{Block, BlockWithPlacement, Placement};
use crate::db::DbState;
use crate::error::AppError;
use crate::OrgSyncTx;
use chrono::{Local, Utc};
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
    Eq,
    Neq,
    Lt,
    Lte,
    Gt,
    Gte,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum DateConstant {
    Now,
    Today,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TypedValue {
    #[serde(rename = "type")]
    pub value_type: String,
    pub raw: String,
    #[serde(default, rename = "refBlockId")]
    pub ref_block_id: Option<String>,
    #[serde(default, rename = "dateConstant")]
    pub date_constant: Option<DateConstant>,
}

impl TypedValue {
    /// The string the SQL compiler should bind for this value. If
    /// `date_constant` is set, the constant resolves at compile time —
    /// `today` to `YYYY-MM-DD` in the user's local timezone (matching how
    /// dates are entered via `<input type="date">`); `now` to UTC RFC3339.
    fn resolved(&self) -> String {
        match &self.date_constant {
            Some(DateConstant::Today) => Local::now().format("%Y-%m-%d").to_string(),
            Some(DateConstant::Now) => Utc::now().to_rfc3339(),
            None => self.raw.clone(),
        }
    }
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum FilterNode {
    All { children: Vec<FilterNode> },
    Any { children: Vec<FilterNode> },
    Not { child: Box<FilterNode> },
    Tag { tag: String },
    Property {
        /// The property's key — the definition block's content. What new
        /// queries store, so a `:QUERY:` line stays readable (decision
        /// [130]). Resolved to a definition id by `resolve_property_keys`
        /// before translation, so the SQL below only ever sees an id.
        #[serde(default)]
        key: Option<String>,
        /// Legacy identity: queries written before the key migration named
        /// the definition by UUID. Still parsed so existing org files keep
        /// working (CLAUDE §6); never written for new queries.
        #[serde(default, rename = "propertyId")]
        property_id: Option<String>,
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
// Key resolution
// ---------------------------------------------------------------------------

/// Resolve every `key` in the tree to a property-definition id, in place.
///
/// Stored queries name properties by key; the SQL compiler works in ids. A
/// pre-pass keeps that translation in one place instead of threading a
/// connection through `translate` and repeating a subquery per clause.
///
/// An unresolvable key leaves `property_id` as None, which translates to a
/// clause that matches nothing — a query naming a deleted property returns
/// no rows rather than silently dropping the constraint and returning
/// everything.
fn resolve_property_keys(
    conn: &rusqlite::Connection,
    node: &mut FilterNode,
) -> Result<(), AppError> {
    match node {
        FilterNode::All { children } | FilterNode::Any { children } => {
            for c in children.iter_mut() {
                resolve_property_keys(conn, c)?;
            }
        }
        FilterNode::Not { child } => resolve_property_keys(conn, child)?,
        FilterNode::Tag { .. } => {}
        FilterNode::Property { key, property_id, .. } => {
            if property_id.is_none() {
                if let Some(k) = key.as_deref() {
                    *property_id = conn
                        .query_row(
                            "SELECT pd.id FROM property_definitions pd \
                             JOIN blocks b ON b.id = pd.id \
                             WHERE b.content = ?1",
                            rusqlite::params![k],
                            |row| row.get::<_, String>(0),
                        )
                        .ok();
                }
            }
        }
    }
    Ok(())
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
        FilterNode::Property { property_id, op, values, .. } => {
            // Unresolvable property (deleted definition, or a key with no
            // match) — match nothing rather than dropping the constraint.
            let Some(property_id) = property_id.as_ref() else {
                return "1=0".to_string();
            };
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
                PropertyOp::Eq
                | PropertyOp::Neq
                | PropertyOp::Lt
                | PropertyOp::Lte
                | PropertyOp::Gt
                | PropertyOp::Gte => compare_values_sql(property_id, op, values, params),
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

/// Build `EXISTS (...)` for binary comparison ops (`eq`, `neq`, `lt`,
/// `lte`, `gt`, `gte`). Multi-value semantics: ANY value satisfies — the
/// inner clauses are OR-joined. Type coercion is per-value:
///   - `number` → `CAST(bpv.value AS REAL) <op> CAST(? AS REAL)`
///   - reference (any non-null `ref_block_id`) → compare `bpv.ref_block_id`
///     directly; only meaningful for `eq`/`neq`. Lt/gt against a ref id
///     compares the UUID string, which is harmless but not useful.
///   - everything else → string comparison on `bpv.value`. Dates stored
///     in ISO `YYYY-MM-DD` form sort correctly under string compare.
/// An empty values list collapses to `1=0` — no value to compare against
/// means the predicate cannot be satisfied.
fn compare_values_sql(
    property_id: &str,
    op: &PropertyOp,
    values: &[TypedValue],
    params: &mut Vec<Box<dyn ToSql>>,
) -> String {
    let sql_op = match op {
        PropertyOp::Eq => "=",
        PropertyOp::Neq => "!=",
        PropertyOp::Lt => "<",
        PropertyOp::Lte => "<=",
        PropertyOp::Gt => ">",
        PropertyOp::Gte => ">=",
        _ => unreachable!("compare_values_sql called with non-comparison op"),
    };
    if values.is_empty() {
        return "1=0".to_string();
    }
    params.push(Box::new(property_id.to_string()));
    let conds: Vec<String> = values
        .iter()
        .map(|v| {
            if let Some(ref rid) = v.ref_block_id {
                params.push(Box::new(rid.clone()));
                format!("bpv.ref_block_id {} ?", sql_op)
            } else if v.value_type == "number" {
                params.push(Box::new(v.resolved()));
                format!("CAST(bpv.value AS REAL) {} CAST(? AS REAL)", sql_op)
            } else {
                params.push(Box::new(v.resolved()));
                format!("bpv.value {} ?", sql_op)
            }
        })
        .collect();
    format!(
        "EXISTS (SELECT 1 FROM block_properties bp \
         JOIN block_property_values bpv ON bpv.property_id = bp.id \
         WHERE bp.block_id = b.id AND bp.property_id = ? AND ({}))",
        conds.join(" OR ")
    )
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

    // Stored queries name properties by key; the compiler works in ids.
    // Resolve once here so `translate` stays a pure AST → SQL function.
    let mut query = query;
    if let Some(f) = query.filter.as_mut() {
        resolve_property_keys(&conn, f)?;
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
                    template_tag: None,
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
                ancestors: Vec::new(),
            })
        })?
        .filter_map(|r| r.ok())
        .collect();
    Ok(rows)
}

#[cfg(test)]
mod compare_values_sql_tests {
    use super::*;

    fn collect_params(params: &[Box<dyn ToSql>]) -> Vec<String> {
        // ToSql doesn't expose a String view directly; for these tests every
        // param we push is a plain String, so reach for ToSqlOutput's Borrowed
        // / Owned form via the trait object's `to_sql` impl.
        params
            .iter()
            .map(|p| match p.to_sql().expect("test param ToSql") {
                rusqlite::types::ToSqlOutput::Borrowed(v) => match v {
                    rusqlite::types::ValueRef::Text(b) => {
                        std::str::from_utf8(b).unwrap().to_string()
                    }
                    other => format!("{:?}", other),
                },
                rusqlite::types::ToSqlOutput::Owned(v) => match v {
                    rusqlite::types::Value::Text(s) => s,
                    other => format!("{:?}", other),
                },
                other => format!("{:?}", other),
            })
            .collect()
    }

    #[test]
    fn empty_values_collapses_to_false() {
        let mut params: Vec<Box<dyn ToSql>> = Vec::new();
        let sql = compare_values_sql("p1", &PropertyOp::Lt, &[], &mut params);
        assert_eq!(sql, "1=0");
        assert!(params.is_empty());
    }

    #[test]
    fn number_compare_casts_to_real() {
        let mut params: Vec<Box<dyn ToSql>> = Vec::new();
        let values = vec![TypedValue {
            value_type: "number".into(),
            raw: "2".into(),
            ref_block_id: None,
            date_constant: None,
        }];
        let sql = compare_values_sql("p1", &PropertyOp::Gte, &values, &mut params);
        assert!(sql.contains("CAST(bpv.value AS REAL) >= CAST(? AS REAL)"));
        assert_eq!(collect_params(&params), vec!["p1".to_string(), "2".to_string()]);
    }

    #[test]
    fn date_compare_uses_string_op() {
        let mut params: Vec<Box<dyn ToSql>> = Vec::new();
        let values = vec![TypedValue {
            value_type: "date".into(),
            raw: "2026-05-07".to_string(),
            ref_block_id: None,
            date_constant: None,
        }];
        let sql = compare_values_sql("p1", &PropertyOp::Lt, &values, &mut params);
        assert!(sql.contains("bpv.value < ?"));
        assert_eq!(collect_params(&params), vec!["p1".to_string(), "2026-05-07".to_string()]);
    }

    #[test]
    fn date_constant_today_resolves_at_compile_time() {
        let mut params: Vec<Box<dyn ToSql>> = Vec::new();
        let values = vec![TypedValue {
            value_type: "date".into(),
            raw: "".into(),
            ref_block_id: None,
            date_constant: Some(DateConstant::Today),
        }];
        let _ = compare_values_sql("p1", &PropertyOp::Lt, &values, &mut params);
        let bound = collect_params(&params);
        assert_eq!(bound[0], "p1");
        // YYYY-MM-DD shape is what we bind for today.
        let today = &bound[1];
        assert_eq!(today.len(), 10);
        assert_eq!(&today[4..5], "-");
        assert_eq!(&today[7..8], "-");
    }

    #[test]
    fn ref_value_compares_ref_block_id() {
        let mut params: Vec<Box<dyn ToSql>> = Vec::new();
        let values = vec![TypedValue {
            value_type: "text".into(),
            raw: "label".into(),
            ref_block_id: Some("abc-123".to_string()),
            date_constant: None,
        }];
        let sql = compare_values_sql("p1", &PropertyOp::Eq, &values, &mut params);
        assert!(sql.contains("bpv.ref_block_id = ?"));
        assert_eq!(collect_params(&params), vec!["p1".to_string(), "abc-123".to_string()]);
    }

    #[test]
    fn multiple_values_or_join() {
        let mut params: Vec<Box<dyn ToSql>> = Vec::new();
        let values = vec![
            TypedValue {
                value_type: "number".into(),
                raw: "1".into(),
                ref_block_id: None,
                date_constant: None,
            },
            TypedValue {
                value_type: "number".into(),
                raw: "2".into(),
                ref_block_id: None,
                date_constant: None,
            },
        ];
        let sql = compare_values_sql("p1", &PropertyOp::Eq, &values, &mut params);
        // Two clauses joined by OR (multi-value comparison = ANY satisfies).
        assert_eq!(sql.matches(" OR ").count(), 1);
    }
}
