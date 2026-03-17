use rusqlite::Connection;
use std::sync::Mutex;

pub mod schema;
pub mod seed;

pub struct DbState(pub Mutex<Connection>);

pub fn init_db(app_data_dir: &std::path::Path) -> Result<Connection, rusqlite::Error> {
    std::fs::create_dir_all(app_data_dir).ok();
    let db_path = app_data_dir.join("aleph.db");
    let conn = Connection::open(db_path)?;

    // Enable WAL mode for better concurrency
    conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")?;

    // Create schema_version table
    conn.execute_batch(schema::CREATE_SCHEMA_VERSION)?;

    // Check current version
    let version: i32 = conn
        .query_row(
            "SELECT version FROM schema_version LIMIT 1",
            [],
            |row| row.get(0),
        )
        .unwrap_or(0);

    // Run migrations incrementally — each migration only runs if the DB is
    // behind that version. Fresh installs (version=0) run all migrations in
    // sequence; existing installs run only the ones they're missing.
    if version < 1 {
        conn.execute_batch(schema::V1_MIGRATION)?;
    }
    if version < 2 {
        conn.execute_batch(schema::V2_MIGRATION)?;
    }

    if version < schema::SCHEMA_VERSION {
        conn.execute("DELETE FROM schema_version", [])?;
        conn.execute(
            "INSERT INTO schema_version (version) VALUES (?1)",
            [schema::SCHEMA_VERSION],
        )?;
    }

    // Seed initial data
    seed::seed_if_needed(&conn)?;

    Ok(conn)
}
