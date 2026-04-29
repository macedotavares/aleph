mod commands;
mod db;
mod error;
mod org;

use db::DbState;
use std::sync::{Arc, Mutex};
use tauri::Manager;

/// Holds the path to the workspace org file. Read-only after init — no Mutex needed.
pub struct OrgState(pub std::path::PathBuf);

/// Channel sender to signal the background org flusher that a sync is needed.
pub struct OrgSyncTx(pub std::sync::mpsc::SyncSender<()>);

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

            let db_arc = Arc::new(Mutex::new(conn));

            // Background org flusher — debounces write signals and syncs after 1s of silence.
            // Uses a separate read-only connection so it never blocks UI commands.
            let (sync_tx, sync_rx) = std::sync::mpsc::sync_channel::<()>(1);
            let org_path_bg = org_path.clone();
            let sync_conn = db::open_readonly_connection(&app_data_dir)
                .map_err(|e| format!("Failed to open read-only connection: {e}"))?;
            std::thread::spawn(move || {
                loop {
                    // Block until the first signal arrives
                    if sync_rx.recv().is_err() {
                        break; // Channel closed — app is shutting down
                    }
                    // Debounce: keep draining signals until 1s of silence
                    loop {
                        match sync_rx.recv_timeout(std::time::Duration::from_millis(1000)) {
                            Ok(_) => continue,
                            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => break,
                            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => return,
                        }
                    }
                    // Perform the sync using the dedicated read-only connection
                    if let Err(e) = org::sync(&sync_conn, &org_path_bg) {
                        eprintln!("[org] background sync failed: {e}");
                    }
                }
            });

            app.manage(DbState(db_arc));
            app.manage(OrgState(org_path));
            app.manage(OrgSyncTx(sync_tx));
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                // Final synchronous flush before exit
                let app = window.app_handle();
                if let (Some(db), Some(org_state)) =
                    (app.try_state::<DbState>(), app.try_state::<OrgState>())
                {
                    let conn = db.0.lock().unwrap_or_else(|e| e.into_inner());
                    if let Err(e) = org::sync(&conn, &org_state.0) {
                        eprintln!("[org] final sync on exit failed: {e}");
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_org_path,
            commands::blocks::get_block,
            commands::blocks::get_placement_count,
            commands::blocks::link_unlinked_mention,
            commands::blocks::create_block,
            commands::blocks::update_block,
            commands::blocks::get_block_tags,
            commands::blocks::add_tag,
            commands::blocks::remove_tag,
            commands::blocks::search_blocks,
            commands::blocks::find_property_owner,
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
            commands::blocks::rebind_property_value_ref,
            commands::blocks::remove_property_value,
            commands::blocks::reorder_property_values,
            commands::blocks::create_property_definition,
            commands::blocks::update_property_definition,
            commands::blocks::delete_property_definition,
            commands::blocks::get_property_definitions,
            commands::blocks::get_property_definition,
            commands::blocks::get_or_create_today,
            commands::blocks::get_or_create_date,
            commands::blocks::get_calendar_tree,
            commands::placements::get_children,
            commands::placements::create_placement,
            commands::placements::move_placement,
            commands::placements::get_backlinks,
            commands::placements::get_block_references,
            commands::placements::get_unlinked_mentions,
            commands::placements::convert_to_clone,
            commands::placements::get_block_ancestors,
            commands::trash::trash_block,
            commands::trash::restore_block,
            commands::trash::list_trash,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
