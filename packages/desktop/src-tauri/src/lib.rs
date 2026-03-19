mod commands;
mod db;
mod error;
mod org;

use db::DbState;
use std::sync::Mutex;
use tauri::Manager;

/// Holds the path to the workspace org file. Read-only after init — no Mutex needed.
pub struct OrgState(pub std::path::PathBuf);

#[tauri::command]
fn get_org_path(org_state: tauri::State<OrgState>) -> String {
    org_state.0.to_string_lossy().into_owned()
}

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("Failed to resolve app data directory: {e}"))?;

            // Write panic info to stderr and to crash.log in the app data dir.
            // Installed here (not at process start) so we have the correct path.
            let crash_log_path = app_data_dir.join("crash.log");
            std::panic::set_hook(Box::new(move |info| {
                let msg = format!("[PANIC] {info}\n");
                eprintln!("{msg}");
                let _ = std::fs::write(&crash_log_path, &msg);
            }));

            let conn = db::init_db(&app_data_dir)
                .map_err(|e| format!("Failed to initialise database: {e}"))?;

            let org_path = app_data_dir.join("workspace.org");

            // If the org file exists, rebuild SQLite from it — this makes the
            // org file the canonical source of truth at startup, so edits made
            // in Emacs or any external editor survive a restart.
            if org_path.exists() {
                match std::fs::read_to_string(&org_path) {
                    Ok(content) => {
                        if let Err(e) = org::load_into_sqlite(&conn, &content) {
                            eprintln!("[org] failed to rebuild SQLite from workspace.org: {e}");
                        }
                    }
                    Err(e) => eprintln!("[org] failed to read workspace.org: {e}"),
                }
                // Re-run seed to ensure the protected anchor blocks exist
                // (handles the case where the org file was manually edited
                // and a seed block was accidentally removed).
                if let Err(e) = db::seed::seed_if_needed(&conn) {
                    eprintln!("[seed] failed to re-seed after org load: {e}");
                }
            }

            // Sync current SQLite state to org (creates the file on first launch).
            if let Err(e) = org::sync(&conn, &org_path) {
                eprintln!("[org] initial sync failed: {e}");
            }

            app.manage(DbState(Mutex::new(conn)));
            app.manage(OrgState(org_path));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_org_path,
            commands::blocks::get_block,
            commands::blocks::create_block,
            commands::blocks::update_block,
            commands::blocks::get_block_tags,
            commands::blocks::add_tag,
            commands::blocks::remove_tag,
            commands::blocks::search_blocks,
            commands::blocks::get_blocks_by_tag,
            commands::blocks::search_tags,
            commands::blocks::get_tag_schema,
            commands::blocks::add_schema_property,
            commands::blocks::remove_schema_property,
            commands::blocks::add_tag_property,
            commands::blocks::remove_tag_property,
            commands::blocks::get_block_properties,
            commands::blocks::set_block_property,
            commands::blocks::add_property_value,
            commands::blocks::remove_property_value,
            commands::blocks::reorder_property_values,
            commands::blocks::create_property_definition,
            commands::blocks::update_property_definition,
            commands::blocks::delete_property_definition,
            commands::blocks::get_property_definitions,
            commands::blocks::get_property_definition,
            commands::blocks::get_or_create_today,
            commands::blocks::get_calendar_tree,
            commands::placements::get_children,
            commands::placements::create_placement,
            commands::placements::move_placement,
            commands::placements::get_backlinks,
            commands::trash::trash_block,
            commands::trash::restore_block,
            commands::trash::list_trash,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
