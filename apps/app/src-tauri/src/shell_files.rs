//! R-497: the shell's own files in the app's data folder (the account marks, ADR 211; the wake log, ADR 208), outside the
//! web view's storage. One owner for their paths, for "a missing file is none" and for "written whole or not at all".

use tauri::Manager;

/// The file `name` (a relative path) in the app's data folder.
pub fn file(app: &tauri::AppHandle, name: &str) -> Result<std::path::PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join(name))
}

/// The file's text, or none when there is no file; any other failure is an error, never none.
pub fn read_or_none(path: &std::path::Path) -> Result<Option<String>, String> {
    match std::fs::read_to_string(path) {
        Ok(text) => Ok(Some(text)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

/// Written whole or not at all: its folder made, a file beside it written (its name with `.next` added, so two files
/// whose names differ only in their extension never share one), then renamed over it.
pub fn write_whole(path: &std::path::Path, text: &str) -> Result<(), String> {
    std::fs::create_dir_all(path.parent().ok_or("a shell file has a folder")?).map_err(|e| e.to_string())?;
    let mut next = path.as_os_str().to_owned();
    next.push(".next");
    let next = std::path::PathBuf::from(next);
    std::fs::write(&next, text).map_err(|e| e.to_string())?;
    std::fs::rename(&next, path).map_err(|e| e.to_string())
}

/// Removed; none there is fine.
pub fn remove_or_none(path: &std::path::Path) -> Result<(), String> {
    match std::fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}
