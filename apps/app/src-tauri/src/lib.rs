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

  /// [SYNC-21] ADR 209: a removed install's phrase forgotten, so this install starts as a first launch; none is fine.
  #[tauri::command]
  pub fn forget_phrase(app: tauri::AppHandle, origin: String) -> Result<(), String> {
    match entry(&app, &origin)?.delete_credential() {
      Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
      Err(e) => Err(e.to_string()),
    }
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

/// [UI-106] iOS: the app's page in Settings, whose first row is its notifications (D164: the notifications page itself,
/// `UIApplicationOpenNotificationSettingsURLString`, exists only from iOS 16, and the app runs on 15). UIKit on its main thread.
#[cfg(target_os = "ios")]
#[tauri::command]
fn open_notification_settings(app: tauri::AppHandle) -> Result<(), String> {
  use objc2_foundation::{NSDictionary, NSURL};
  use objc2_ui_kit::{UIApplication, UIApplicationOpenSettingsURLString};
  app
    .run_on_main_thread(|| {
      let main = objc2::MainThreadMarker::new().expect("run_on_main_thread runs on the main thread");
      // SAFETY: a constant UIKit defines from iOS 8; the URL is UIKit's own, so it parses.
      let url = NSURL::URLWithString(unsafe { UIApplicationOpenSettingsURLString }).expect("UIKit's settings URL parses");
      // SAFETY: called on the main thread, with no options and no completion handler. Whether iOS opened it isn't
      // observed: UIKit's own settings URL always opens, and the person sees the result (review F2 of 8f5dc39).
      unsafe { UIApplication::sharedApplication(main).openURL_options_completionHandler(&url, &NSDictionary::new(), None) };
    })
    .map_err(|e| e.to_string())
}

/// R-443 ADR 207 decision 2: what this build of the shell offers, so the web code never believes in a command or a
/// plugin this build lacks: what `cfg(apple)` compiles in (the Keychain's commands, the notifications plugin).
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
  ShellOffers { os: std::env::consts::OS, phrase_store: cfg!(apple), notifier: cfg!(apple) }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let builder = tauri::Builder::default();
  #[cfg(apple)]
  let builder = builder.plugin(tauri_plugin_notifications::init());
  #[cfg(apple)]
  let builder = builder.invoke_handler(tauri::generate_handler![shell_offers, phrase::read_phrase, phrase::keep_phrase, phrase::forget_phrase, open_notification_settings]);
  #[cfg(not(apple))]
  let builder = builder.invoke_handler(tauri::generate_handler![shell_offers]);
  builder.run(tauri::generate_context!()).expect("error while running the app");
}
