//! [UI-113] The diagnostic log (ADR 208's amendment, ADR 232): a JSON-lines file in the app's data folder, which only
//! core reads (`readWakeLog`), the last `LOG_LIMIT` lines kept. The page writes its lines through `log_wake_lines`; on iOS
//! the wakes' shell writes its own (`background.rs`). Kept on iOS and, ADR 242's amendment decision 5, on the Mac.

use std::sync::Mutex;

/// [UI-113] What the log keeps: core's `WAKE_LOG_LIMIT` (held to it by `tests/integration/wake-log-shell.test.ts`).
const LOG_LIMIT: usize = 1000;

/// One writer of the log at a time: iOS's wake handlers run on its queues, the commands on the main thread.
static LOG: Mutex<()> = Mutex::new(());

/// A lock whose holder panicked still guards its value: the log, and the wakes' task, go on (one way for every lock in
/// the shell's log and wakes).
pub fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

/// The log's file in the app's data folder (its name from when it held the wakes alone).
pub fn log_file(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    crate::shell_files::file(app, "wake-log.jsonl")
}

/// Now, in milliseconds since the epoch, as core's entries keep their time.
pub fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
}

/// [UI-113] ADR 232 decision 2: entries appended in one write, in order, none of another write between them, so a
/// batch (a trace's lines) costs one rewrite of the file, not one each.
/// `at` is the entries' time: now, or when a step happened that was written later (a wake taken before `setup`).
pub fn append_all(app: &tauri::AppHandle, at: u64, entries: &[(&str, Option<&str>)]) -> Result<(), String> {
    let _one_writer = lock(&LOG);
    let file = log_file(app)?;
    let kept = crate::shell_files::read_or_none(&file)?.unwrap_or_default();
    let mut lines: Vec<String> = kept.lines().map(str::to_owned).collect();
    for (step, detail) in entries {
        let entry = match detail {
            Some(d) => serde_json::json!({ "at": at, "step": step, "detail": d }),
            None => serde_json::json!({ "at": at, "step": step }),
        };
        lines.push(entry.to_string());
    }
    let start = lines.len().saturating_sub(LOG_LIMIT);
    let text: String = lines[start..].iter().map(|line| format!("{line}\n")).collect();
    crate::shell_files::write_whole(&file, &text)
}

/// [UI-113] One entry of a batch the page writes together.
#[derive(serde::Deserialize)]
pub struct LogEntry {
    step: String,
    detail: Option<String>,
}

/// [UI-113] ADR 232 decision 2: the page's lines written together, in one write; off the main thread (async), whose
/// stalls the log measures.
#[tauri::command]
pub async fn log_wake_lines(app: tauri::AppHandle, lines: Vec<LogEntry>) -> Result<(), String> {
    let entries: Vec<(&str, Option<&str>)> = lines.iter().map(|l| (l.step.as_str(), l.detail.as_deref())).collect();
    append_all(&app, now_ms(), &entries)
}

/// [UI-113] *Clear*: the log emptied, on this device (ADR 208's second amendment: the owner clears it before a test).
#[tauri::command]
pub async fn clear_wake_log(app: tauri::AppHandle) -> Result<(), String> {
    let _one_writer = lock(&LOG);
    crate::shell_files::write_whole(&log_file(&app)?, "")
}

/// [UI-113] The log's text, empty when nothing was written yet.
#[tauri::command]
pub async fn read_wake_log(app: tauri::AppHandle) -> Result<String, String> {
    Ok(crate::shell_files::read_or_none(&log_file(&app)?)?.unwrap_or_default())
}
