use crate::config::{self, WorkspaceConfig};
use crate::error::AppError;
use crate::{AppDataDirState, WorkspaceStatusKind, WorkspaceStatusState};
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::AppHandle;

#[derive(Serialize)]
pub struct WorkspaceStatusDto {
    pub path: Option<String>,
    pub status: WorkspaceStatusKind,
}

#[tauri::command]
pub fn get_workspace_status(state: tauri::State<WorkspaceStatusState>) -> WorkspaceStatusDto {
    let s = state.0.lock().unwrap_or_else(|e| e.into_inner());
    WorkspaceStatusDto {
        path: s.path.as_ref().map(|p| p.to_string_lossy().into_owned()),
        status: s.status.clone(),
    }
}

/// Wipe the derived SQLite index so the next launch rebuilds from the new org file.
fn wipe_db(app_data_dir: &Path) {
    for name in ["aleph.db", "aleph.db-wal", "aleph.db-shm"] {
        let p = app_data_dir.join(name);
        if p.exists() {
            if let Err(e) = std::fs::remove_file(&p) {
                eprintln!("[workspace] failed to remove {}: {e}", p.display());
            }
        }
    }
}

/// Point the app at an existing .org file. Validates and restarts the app.
#[tauri::command]
pub fn set_workspace_path(
    app: AppHandle,
    app_data: tauri::State<AppDataDirState>,
    path: String,
) -> Result<(), AppError> {
    let pb = PathBuf::from(&path);
    if !pb.exists() {
        return Err(AppError::InvalidInput(format!(
            "Path does not exist: {path}"
        )));
    }
    if !pb.is_file() {
        return Err(AppError::InvalidInput(format!(
            "Not a file: {path}"
        )));
    }
    if pb.extension().map(|e| e != "org").unwrap_or(true) {
        return Err(AppError::InvalidInput(
            "Workspace must be a .org file".to_string(),
        ));
    }

    let cfg = WorkspaceConfig {
        workspace_path: pb,
    };
    config::save(&app_data.0, &cfg)?;
    wipe_db(&app_data.0);

    // Restart so the setup() flow re-runs against the new path.
    app.restart();
}

/// Create a fresh workspace.org at the given directory and adopt it.
/// Errors if the file already exists at that location.
#[tauri::command]
pub fn create_workspace(
    app: AppHandle,
    app_data: tauri::State<AppDataDirState>,
    dir: String,
    filename: Option<String>,
) -> Result<(), AppError> {
    let dir_pb = PathBuf::from(&dir);
    if !dir_pb.exists() || !dir_pb.is_dir() {
        return Err(AppError::InvalidInput(format!(
            "Not a directory: {dir}"
        )));
    }
    let name = filename.unwrap_or_else(|| "workspace.org".to_string());
    if !name.ends_with(".org") {
        return Err(AppError::InvalidInput(
            "Workspace filename must end with .org".to_string(),
        ));
    }
    let target = dir_pb.join(&name);
    if target.exists() {
        return Err(AppError::InvalidInput(format!(
            "File already exists: {}",
            target.display()
        )));
    }

    // Create empty file — startup will seed anchors and write a fresh org.
    std::fs::write(&target, "")?;

    let cfg = WorkspaceConfig {
        workspace_path: target,
    };
    config::save(&app_data.0, &cfg)?;
    wipe_db(&app_data.0);

    app.restart();
}

/// Open `url` in the OS default browser. Dispatches via the platform
/// opener (`open` on macOS, `xdg-open` on Linux, `cmd /C start` on
/// Windows). Frontend callers must validate the URL shape before
/// calling — we don't sanity-check here beyond the http(s) prefix to
/// avoid `file://` or `javascript:` routes.
#[tauri::command]
pub fn open_url(url: String) -> Result<(), AppError> {
    let lower = url.trim().to_lowercase();
    if !lower.starts_with("http://") && !lower.starts_with("https://") {
        return Err(AppError::InvalidInput(format!(
            "open_url only opens http(s) URLs; got: {url}"
        )));
    }
    #[cfg(target_os = "macos")]
    let cmd = std::process::Command::new("open").arg(&url).spawn();
    #[cfg(target_os = "linux")]
    let cmd = std::process::Command::new("xdg-open").arg(&url).spawn();
    #[cfg(target_os = "windows")]
    let cmd = std::process::Command::new("cmd").args(["/C", "start", "", &url]).spawn();
    cmd.map_err(|e| AppError::InvalidInput(format!("Failed to open URL: {e}")))?;
    Ok(())
}
