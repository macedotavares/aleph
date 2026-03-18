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
                .expect("Failed to resolve app data directory");

            let conn = db::init_db(&app_data_dir).expect("Failed to initialise database");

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
