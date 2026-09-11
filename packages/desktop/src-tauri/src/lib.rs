mod commands;
mod config;
mod error;

// `db` and `org` are public so the differential-test oracle binary
// (src/bin/org-oracle.rs) can drive the round-trip the TypeScript port in
// `packages/org` is checked against. Test-only scaffolding; both this
// visibility change and the binary go away with src-tauri at stage A7.
pub mod db;
pub mod org;

use db::DbState;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::Manager;

/// Holds the path to the workspace org file. Read-only after init — no Mutex needed.
pub struct OrgState(pub PathBuf);

/// Channel sender to signal the background org flusher that a sync is needed.
pub struct OrgSyncTx(pub std::sync::mpsc::SyncSender<()>);

/// Workspace state — always managed, even when no workspace is configured yet,
/// so the frontend can query status during the first-launch onboarding flow.
#[derive(Clone, Debug, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum WorkspaceStatusKind {
    Ready,
    Missing,
    NotConfigured,
}

#[derive(Clone, Debug)]
pub struct WorkspaceStatus {
    pub path: Option<PathBuf>,
    pub status: WorkspaceStatusKind,
}

pub struct WorkspaceStatusState(pub Mutex<WorkspaceStatus>);

pub struct AppDataDirState(pub PathBuf);

#[tauri::command]
fn get_org_path(org_state: tauri::State<OrgState>) -> String {
    org_state.0.to_string_lossy().into_owned()
}

/// Resolve which workspace path (if any) to load on startup.
/// Performs a one-time migration of legacy `app_data_dir/workspace.org` into config.
fn resolve_workspace(app_data_dir: &Path) -> WorkspaceStatus {
    match config::load(app_data_dir) {
        Ok(Some(cfg)) => {
            if cfg.workspace_path.exists() {
                WorkspaceStatus {
                    path: Some(cfg.workspace_path),
                    status: WorkspaceStatusKind::Ready,
                }
            } else {
                WorkspaceStatus {
                    path: Some(cfg.workspace_path),
                    status: WorkspaceStatusKind::Missing,
                }
            }
        }
        Ok(None) => {
            // Legacy migration: if a workspace.org exists in app_data_dir,
            // adopt it as the configured workspace transparently.
            let legacy = app_data_dir.join("workspace.org");
            if legacy.exists() {
                let cfg = config::WorkspaceConfig {
                    workspace_path: legacy.clone(),
                };
                if let Err(e) = config::save(app_data_dir, &cfg) {
                    eprintln!("[config] failed to write migrated config: {e}");
                }
                WorkspaceStatus {
                    path: Some(legacy),
                    status: WorkspaceStatusKind::Ready,
                }
            } else {
                WorkspaceStatus {
                    path: None,
                    status: WorkspaceStatusKind::NotConfigured,
                }
            }
        }
        Err(e) => {
            eprintln!("[config] failed to load: {e}");
            WorkspaceStatus {
                path: None,
                status: WorkspaceStatusKind::NotConfigured,
            }
        }
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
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

            let workspace = resolve_workspace(&app_data_dir);

            // Always managed so workspace commands work regardless of state.
            app.manage(AppDataDirState(app_data_dir.clone()));
            app.manage(WorkspaceStatusState(Mutex::new(workspace.clone())));

            // Only initialize DB and org pipeline when we have a usable workspace.
            // Otherwise the frontend will render the setup screen and call
            // workspace commands to configure one (which restarts the app).
            if let (WorkspaceStatusKind::Ready, Some(org_path)) =
                (&workspace.status, workspace.path.as_ref())
            {
                let conn = db::init_db(&app_data_dir)
                    .map_err(|e| format!("Failed to initialise database: {e}"))?;

                match std::fs::read_to_string(org_path) {
                    Ok(content) => {
                        if let Err(e) = org::load_into_sqlite(&conn, &content) {
                            eprintln!("[org] failed to rebuild SQLite from workspace: {e}");
                        }
                    }
                    Err(e) => eprintln!("[org] failed to read workspace: {e}"),
                }
                if let Err(e) = db::seed::seed_if_needed(&conn) {
                    eprintln!("[seed] failed to re-seed after org load: {e}");
                }

                if let Err(e) = org::sync(&conn, org_path) {
                    eprintln!("[org] initial sync failed: {e}");
                }

                let db_arc = Arc::new(Mutex::new(conn));

                // Background org flusher — debounces write signals and syncs after 1s of silence.
                let (sync_tx, sync_rx) = std::sync::mpsc::sync_channel::<()>(1);
                let org_path_bg = org_path.clone();
                let sync_conn = db::open_readonly_connection(&app_data_dir)
                    .map_err(|e| format!("Failed to open read-only connection: {e}"))?;
                std::thread::spawn(move || {
                    loop {
                        if sync_rx.recv().is_err() {
                            break;
                        }
                        loop {
                            match sync_rx.recv_timeout(std::time::Duration::from_millis(1000)) {
                                Ok(_) => continue,
                                Err(std::sync::mpsc::RecvTimeoutError::Timeout) => break,
                                Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => return,
                            }
                        }
                        if let Err(e) = org::sync(&sync_conn, &org_path_bg) {
                            eprintln!("[org] background sync failed: {e}");
                        }
                    }
                });

                app.manage(DbState(db_arc));
                app.manage(OrgState(org_path.clone()));
                app.manage(OrgSyncTx(sync_tx));
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                // Final synchronous flush before exit. Only runs if a workspace is loaded.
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
            commands::workspace::get_workspace_status,
            commands::workspace::set_workspace_path,
            commands::workspace::create_workspace,
            commands::workspace::open_url,
            commands::blocks::get_block,
            commands::blocks::get_placement_count,
            commands::blocks::get_rendering_count,
            commands::blocks::get_reference_count,
            commands::blocks::link_unlinked_mention,
            commands::blocks::create_block,
            commands::blocks::update_block,
            commands::blocks::get_block_tags,
            commands::blocks::add_tag,
            commands::blocks::remove_tag,
            commands::blocks::rename_tag,
            commands::blocks::get_or_create_tag_block,
            commands::blocks::search_blocks,
            commands::blocks::find_property_owner,
            commands::blocks::get_blocks_by_tag,
            commands::blocks::search_tags,
            commands::blocks::get_tags_with_properties,
            commands::blocks::get_tag_schema,
            commands::blocks::add_schema_property,
            commands::blocks::remove_schema_property,
            commands::blocks::add_tag_property,
            commands::blocks::remove_tag_property,
            commands::blocks::update_tag_property_required,
            commands::blocks::reorder_tag_properties,
            commands::blocks::get_missing_required_props,
            commands::blocks::get_block_properties,
            commands::blocks::set_block_property,
            commands::blocks::add_property_value,
            commands::blocks::rebind_property_value_ref,
            commands::blocks::remove_property_value,
            commands::blocks::remove_block_property,
            commands::blocks::add_block_property,
            commands::blocks::reorder_property_values,
            commands::blocks::get_property_value_suggestions,
            commands::blocks::create_property_definition,
            commands::blocks::update_property_definition,
            commands::blocks::delete_property_definition,
            commands::blocks::get_property_definitions,
            commands::blocks::get_property_definition,
            commands::blocks::get_or_create_today,
            commands::blocks::peek_today,
            commands::blocks::get_or_create_date,
            commands::blocks::get_calendar_tree,
            commands::blocks::get_day_child_counts,
            commands::placements::get_children,
            commands::placements::create_placement,
            commands::placements::move_placement,
            commands::placements::remove_placement,
            commands::placements::get_backlinks,
            commands::placements::get_block_references,
            commands::placements::get_unlinked_mentions,
            commands::placements::convert_to_clone,
            commands::placements::reify_placement_to_wrapper,
            commands::placements::get_block_ancestors,
            commands::placements::get_block_breadcrumbs,
            commands::placements::pin_block,
            commands::placements::unpin_block,
            commands::placements::get_pinned_blocks,
            commands::trash::trash_block,
            commands::trash::restore_block,
            commands::trash::list_trash,
            commands::trash::is_block_trashed,
            commands::graph::get_graph_data,
            commands::graph::get_graph_positions,
            commands::graph::save_graph_positions,
            commands::graph::clear_graph_positions,
            commands::search::set_block_kind,
            commands::search::get_search_query,
            commands::search::set_search_query,
            commands::search::execute_search_query,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
