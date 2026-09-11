//! Differential-test oracle for the Tauri -> Electron port (plan A1.4).
//!
//! Exposes the Rust org layer's round-trip so the TypeScript reimplementation
//! in `packages/org` can be compared against it:
//!
//!   org text --load_into_sqlite--> SQLite --sync--> org text
//!
//! Usage:
//!   org-oracle <input.org> <out-dir>
//!
//! Writes into <out-dir>:
//!   serialized.org  — the write path's output, for BYTE comparison
//!   tables.json     — the read path's SQLite rows, for structural comparison
//!
//! This binary is test-only scaffolding. It is deleted together with the rest
//! of src-tauri at stage A7.

use rusqlite::Connection;
use std::collections::BTreeMap;
use std::path::PathBuf;

use aleph_desktop_lib::db;
use aleph_desktop_lib::org;

/// Dump a table as an array of column-keyed maps, ordered deterministically.
fn dump(conn: &Connection, table: &str, columns: &[&str], order_by: &str) -> serde_json::Value {
    let sql = format!("SELECT {} FROM {} ORDER BY {}", columns.join(", "), table, order_by);
    let mut stmt = match conn.prepare(&sql) {
        Ok(s) => s,
        Err(e) => return serde_json::json!({ "error": e.to_string() }),
    };
    let rows = stmt
        .query_map([], |row| {
            let mut m = BTreeMap::new();
            for (i, c) in columns.iter().enumerate() {
                let v: rusqlite::types::Value = row.get(i)?;
                let jv = match v {
                    rusqlite::types::Value::Null => serde_json::Value::Null,
                    rusqlite::types::Value::Integer(n) => serde_json::json!(n),
                    rusqlite::types::Value::Real(f) => serde_json::json!(f),
                    rusqlite::types::Value::Text(s) => serde_json::json!(s),
                    rusqlite::types::Value::Blob(b) => serde_json::json!(format!("<blob {}>", b.len())),
                };
                m.insert((*c).to_string(), jv);
            }
            Ok(serde_json::to_value(m).unwrap_or(serde_json::Value::Null))
        })
        .and_then(|it| it.collect::<Result<Vec<_>, _>>());
    match rows {
        Ok(v) => serde_json::Value::Array(v),
        Err(e) => serde_json::json!({ "error": e.to_string() }),
    }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() < 3 {
        eprintln!("usage: org-oracle <input.org> <out-dir>");
        std::process::exit(2);
    }
    let input = PathBuf::from(&args[1]);
    let out_dir = PathBuf::from(&args[2]);
    std::fs::create_dir_all(&out_dir).expect("create out dir");

    // Fresh database per run — the index is derived, so this mirrors a cold start.
    let db_dir = out_dir.join("_db");
    let _ = std::fs::remove_dir_all(&db_dir);
    std::fs::create_dir_all(&db_dir).expect("create db dir");

    let conn = db::init_db(&db_dir).expect("init db");

    let content = std::fs::read_to_string(&input).expect("read input org");
    org::load_into_sqlite(&conn, &content).expect("load_into_sqlite");
    db::seed::seed_if_needed(&conn).expect("seed");

    // Write path: serialize back out.
    let serialized_path = out_dir.join("serialized.org");
    org::sync(&conn, &serialized_path).expect("org::sync");

    // Schema: sqlite_master, for the A2 schema-equivalence test.
    let schema_json = {
        let mut stmt = conn
            .prepare("SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY type, name")
            .expect("prepare sqlite_master");
        let rows: Vec<serde_json::Value> = stmt
            .query_map([], |row| {
                Ok(serde_json::json!({
                    "type": row.get::<_, String>(0)?,
                    "name": row.get::<_, String>(1)?,
                    "tbl_name": row.get::<_, String>(2)?,
                    "sql": row.get::<_, Option<String>>(3)?,
                }))
            })
            .and_then(|it| it.collect::<Result<Vec<_>, _>>())
            .unwrap_or_default();
        serde_json::to_string_pretty(&serde_json::json!(rows)).unwrap_or_default()
    };
    std::fs::write(out_dir.join("schema.json"), schema_json).expect("write schema.json");

    // Read path: dump the org-derived tables.
    let tables = serde_json::json!({
        "blocks": dump(&conn, "blocks",
            &["id", "content", "type", "kind", "template_tag", "template_source_id"],
            "content, id"),
        "placements": dump(&conn, "placements",
            &["id", "block_id", "parent_id", "position", "is_reference"],
            "parent_id, position, block_id"),
        "block_tags": dump(&conn, "block_tags", &["block_id", "tag"], "tag, block_id"),
        "block_properties": dump(&conn, "block_properties",
            &["id", "block_id", "key", "value", "source"], "block_id, key"),
        "block_property_values": dump(&conn, "block_property_values",
            &["id", "property_id", "value", "ref_block_id", "position"],
            "property_id, position"),
        "property_definitions": dump(&conn, "property_definitions",
            &["id", "type", "multi"], "id"),
        "tag_properties": dump(&conn, "tag_properties",
            &["tag", "property_id", "position"], "tag, position"),
    });
    std::fs::write(
        out_dir.join("serialize-data.json"),
        org::dump_serialize_data_json(&conn).expect("dump serialize data"),
    )
    .expect("write serialize-data.json");

    std::fs::write(
        out_dir.join("tables.json"),
        serde_json::to_string_pretty(&tables).expect("serialize tables"),
    )
    .expect("write tables.json");

    // Optional second pass into the SAME connection, mirroring how the app
    // behaves across launches: the database file persists (notably `trash`,
    // which the loader deliberately does not wipe) while every other
    // org-derived table is rebuilt. Used to check idempotence like-for-like.
    if let Some(second) = args.get(3) {
        let content2 = std::fs::read_to_string(second).expect("read second input");
        org::load_into_sqlite(&conn, &content2).expect("load_into_sqlite pass 2");
        db::seed::seed_if_needed(&conn).expect("seed pass 2");
        let path2 = out_dir.join("serialized2.org");
        org::sync(&conn, &path2).expect("org::sync pass 2");
    }

    let _ = std::fs::remove_dir_all(&db_dir);
    eprintln!("oracle: wrote {}, tables.json and serialize-data.json", serialized_path.display());
}
