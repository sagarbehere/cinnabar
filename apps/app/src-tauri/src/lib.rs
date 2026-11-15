// The native shell, on the Mac and on iOS (ADR 207): one window hosting the web UI. All app logic lives in the TypeScript
// packages; the shell adds only what a webview can't do: keeping the account's recovery phrase in the Keychain
// ([SYNC-21], ADR 140), and reminders scheduled with the notification centre ([UI-108], ADR 200 decision 49).
// `cfg(apple)` (build.rs) is where their crates are compiled in: macOS and iOS.
#[cfg(apple)]
mod phrase {
  /// The Keychain item: the app's bundle identifier as its service, and one name per origin of the webview,
  /// since each origin has its own database (the built app's `tauri://localhost`, `tauri dev`'s server).
  fn entry(app: &tauri::AppHandle, origin: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(&app.config().identifier, &format!("recovery-phrase {origin}")).map_err(|e| e.to_string())
  }

  /// The kept phrase, or none when the Keychain holds none; any other failure (access denied) is an error, never none.
  #[tauri::command]
  pub fn read_phrase(app: tauri::AppHandle, origin: String) -> Result<Option<String>, String> {
    match entry(&app, &origin)?.get_password() {
      Ok(phrase) => Ok(Some(phrase)),
      Err(keyring::Error::NoEntry) => Ok(None),
      Err(e) => Err(e.to_string()),
    }
  }

  #[tauri::command]
  pub fn keep_phrase(app: tauri::AppHandle, origin: String, phrase: String) -> Result<(), String> {
    entry(&app, &origin)?.set_password(&phrase).map_err(|e| e.to_string())
  }
}

/// [UI-106] System Settings' Notifications pane, where a refusal is changed: its fixed address, opened by macOS's `open`.
#[cfg(target_os = "macos")]
#[tauri::command]
fn open_notification_settings() -> Result<(), String> {
  let status = std::process::Command::new("open")
    .arg("x-apple.systempreferences:com.apple.Notifications-Settings.extension")
    .status()
    .map_err(|e| e.to_string())?;
  if status.success() { Ok(()) } else { Err(format!("open exited with {status}")) }
}

/// R-443 ADR 207 decision 2: what this build of the shell offers, so the web code never believes in a command or a
/// plugin this build lacks: never more than `cfg(apple)` compiles in. On iOS they are compiled in but not yet offered:
/// the Keychain's in ADR 207 unit 4, reminders in unit 3 (the permission's states, the settings link, the words).
/// The web code's one reader is `apps/app/src/host.ts`.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ShellOffers {
  os: &'static str,
  phrase_store: bool,
  notifier: bool,
}

#[tauri::command]
fn shell_offers() -> ShellOffers {
  ShellOffers { os: std::env::consts::OS, phrase_store: cfg!(target_os = "macos"), notifier: cfg!(target_os = "macos") }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let builder = tauri::Builder::default();
  #[cfg(apple)]
  let builder = builder.plugin(tauri_plugin_notifications::init());
  #[cfg(target_os = "macos")]
  let builder = builder.invoke_handler(tauri::generate_handler![shell_offers, phrase::read_phrase, phrase::keep_phrase, open_notification_settings]);
  #[cfg(target_os = "ios")]
  let builder = builder.invoke_handler(tauri::generate_handler![shell_offers, phrase::read_phrase, phrase::keep_phrase]);
  #[cfg(not(apple))]
  let builder = builder.invoke_handler(tauri::generate_handler![shell_offers]);
  builder.run(tauri::generate_context!()).expect("error while running the app");
}
