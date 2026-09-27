// Spike shell: a window plus one command that echoes webview logs to the terminal.
#[tauri::command]
fn spike_log(msg: String) {
  println!("[webview] {msg}");
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![spike_log])
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
