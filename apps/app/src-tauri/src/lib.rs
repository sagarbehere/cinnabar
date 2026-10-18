// The desktop shell: one window hosting the web UI. All app logic lives in the TypeScript packages; the shell
// adds only what a webview can't do: on macOS, keeping the account's recovery phrase in the Keychain ([SYNC-21], ADR 140).
#[cfg(target_os = "macos")]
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let builder = tauri::Builder::default();
  #[cfg(target_os = "macos")]
  let builder = builder.invoke_handler(tauri::generate_handler![phrase::read_phrase, phrase::keep_phrase]);
  builder.run(tauri::generate_context!()).expect("error while running the app");
}
