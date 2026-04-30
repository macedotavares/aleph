use serde::{Deserialize, Serialize};
use std::io;
use std::path::{Path, PathBuf};

const CONFIG_FILE_NAME: &str = "config.json";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkspaceConfig {
    pub workspace_path: PathBuf,
}

fn config_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join(CONFIG_FILE_NAME)
}

pub fn load(app_data_dir: &Path) -> io::Result<Option<WorkspaceConfig>> {
    let path = config_path(app_data_dir);
    if !path.exists() {
        return Ok(None);
    }
    let content = std::fs::read_to_string(&path)?;
    let cfg: WorkspaceConfig = serde_json::from_str(&content)
        .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
    Ok(Some(cfg))
}

pub fn save(app_data_dir: &Path, cfg: &WorkspaceConfig) -> io::Result<()> {
    std::fs::create_dir_all(app_data_dir).ok();
    let path = config_path(app_data_dir);
    let content = serde_json::to_string_pretty(cfg)
        .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
    std::fs::write(path, content)
}
