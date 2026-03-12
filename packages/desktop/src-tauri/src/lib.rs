mod commands;
mod db;
mod error;

use db::DbState;
use std::sync::Mutex;
use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("Failed to resolve app data directory");

            let conn = db::init_db(&app_data_dir).expect("Failed to initialise database");
            app.manage(DbState(Mutex::new(conn)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::blocks::get_block,
            commands::blocks::create_block,
            commands::blocks::update_block,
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
