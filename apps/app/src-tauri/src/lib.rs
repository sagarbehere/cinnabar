// The native shell, on the Mac and on iOS (ADR 207): one window hosting the web UI. All app logic lives in the TypeScript
// packages; the shell adds only what a webview can't do: keeping the account's recovery phrase in the Keychain
// ([SYNC-21], ADR 140) and its mark outside the webview's storage ([UI-111], ADR 211), reminders scheduled with
// the notification centre ([UI-108], ADR 200 decision 49), and a task's address opening the app ([UI-124]).
// `cfg(apple)` (build.rs) is where the commands and the notifications plugin are compiled in: macOS and iOS; the
// Keychain's crates are one set per OS (`keyring` on macOS, the Security framework's own on iOS: `keychain_ios.rs`).

/// [SYNC-21] ADR 140: the Mac's Keychain item through `keyring`, macOS's default accessibility.
#[cfg(target_os = "macos")]
mod keychain_macos {
    fn entry(service: &str, account: &str) -> Result<keyring::Entry, String> {
        keyring::Entry::new(service, account).map_err(|e| e.to_string())
    }

    pub fn read(service: &str, account: &str) -> Result<Option<String>, String> {
        match entry(service, account)?.get_password() {
            Ok(phrase) => Ok(Some(phrase)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    pub fn keep(service: &str, account: &str, phrase: &str) -> Result<(), String> {
        entry(service, account)?.set_password(phrase).map_err(|e| e.to_string())
    }

    pub fn forget(service: &str, account: &str) -> Result<(), String> {
        match entry(service, account)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }
}

#[cfg(target_os = "ios")]
mod background;
#[cfg(apple)]
mod device_facts;
#[cfg(apple)]
mod diagnostic_log;
#[cfg(target_os = "ios")]
mod keychain_ios;

#[cfg(apple)]
mod shell_files;
#[cfg(apple)]
mod phrase {
    #[cfg(target_os = "ios")]
    use crate::keychain_ios as keychain;
    #[cfg(target_os = "macos")]
    use crate::keychain_macos as keychain;

    /// The Keychain item: the app's bundle identifier as its service, and one name per origin of the webview,
    /// since each origin has its own database (the built app's `tauri://localhost`, `tauri dev`'s server).
    fn item(app: &tauri::AppHandle, origin: &str) -> (String, String) {
        (app.config().identifier.clone(), format!("recovery-phrase {origin}"))
    }

    /// The kept phrase, or none when the Keychain holds none; any other failure (access denied) is an error, never none.
    #[tauri::command]
    pub fn read_phrase(app: tauri::AppHandle, origin: String) -> Result<Option<String>, String> {
        let (service, account) = item(&app, &origin);
        keychain::read(&service, &account)
    }

    #[tauri::command]
    pub fn keep_phrase(app: tauri::AppHandle, origin: String, phrase: String) -> Result<(), String> {
        let (service, account) = item(&app, &origin);
        keychain::keep(&service, &account, &phrase)
    }

    /// [SYNC-21] ADR 209: a removed install's phrase forgotten, so this install starts as a first launch; none is fine.
    #[tauri::command]
    pub fn forget_phrase(app: tauri::AppHandle, origin: String) -> Result<(), String> {
        let (service, account) = item(&app, &origin);
        keychain::forget(&service, &account)
    }

    /// [UI-111] ADR 211: the shell's mark, one file per origin in the app's data folder, outside the web view's storage:
    /// iOS removes it with the app, never when it clears web data. Its text is core's (`shellMarkText`); the shell only keeps it.
    fn mark_file(app: &tauri::AppHandle, origin: &str) -> Result<std::path::PathBuf, String> {
        let name: String = origin
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
            .collect();
        crate::shell_files::file(app, &format!("account-marks/{name}"))
    }

    /// The mark's text, or none when there is no mark; any other failure is an error, never none.
    #[tauri::command]
    pub fn read_mark(app: tauri::AppHandle, origin: String) -> Result<Option<String>, String> {
        crate::shell_files::read_or_none(&mark_file(&app, &origin)?)
    }

    /// Written whole or not at all.
    #[tauri::command]
    pub fn keep_mark(app: tauri::AppHandle, origin: String, text: String) -> Result<(), String> {
        crate::shell_files::write_whole(&mark_file(&app, &origin)?, &text)
    }

    /// Removed with the phrase it marks; none is fine.
    #[tauri::command]
    pub fn forget_mark(app: tauri::AppHandle, origin: String) -> Result<(), String> {
        crate::shell_files::remove_or_none(&mark_file(&app, &origin)?)
    }
}

/// [UI-91] The export, in the Mac app: macOS's Save dialog, the file's name filled in and Downloads at first; the file
/// written where the person chose. Whether it was (false: the dialog closed unsaved); a write that fails is an error,
/// its reason the page's to show. Async, so the dialog's wait is off the main thread, as the plugin requires.
#[cfg(target_os = "macos")]
#[tauri::command]
async fn save_export(app: tauri::AppHandle, name: String, text: String) -> Result<bool, String> {
    use tauri::Manager;
    use tauri_plugin_dialog::DialogExt;
    let mut dialog = app.dialog().file().set_file_name(&name).add_filter("JSON", &["json"]);
    if let Ok(downloads) = app.path().download_dir() {
        dialog = dialog.set_directory(downloads); // where a browser would have put it; none known, macOS's own choice
    }
    let Some(chosen) = dialog.blocking_save_file() else {
        return Ok(false);
    };
    let path = chosen.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&path, text).map_err(|e| e.to_string())?;
    Ok(true)
}

/// [UI-106] System Settings' Notifications pane, where a refusal is changed: its fixed address, opened by macOS's `open`.
#[cfg(target_os = "macos")]
#[tauri::command]
fn open_notification_settings() -> Result<(), String> {
    let status = std::process::Command::new("open")
        .arg("x-apple.systempreferences:com.apple.Notifications-Settings.extension")
        .status()
        .map_err(|e| e.to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("open exited with {status}"))
    }
}

/// [UI-106] iOS: this app's notifications page in iOS's Settings, where its switch is (from iOS 15.4, below the app's
/// oldest iOS). UIKit on its main thread.
#[cfg(target_os = "ios")]
#[tauri::command]
fn open_notification_settings(app: tauri::AppHandle) -> Result<(), String> {
    use objc2_foundation::{NSDictionary, NSURL};
    use objc2_ui_kit::{UIApplication, UIApplicationOpenNotificationSettingsURLString};
    app.run_on_main_thread(|| {
        let main = objc2::MainThreadMarker::new().expect("run_on_main_thread runs on the main thread");
        // SAFETY: a constant UIKit defines from iOS 15.4; the URL is UIKit's own, so it parses.
        let url = NSURL::URLWithString(unsafe { UIApplicationOpenNotificationSettingsURLString })
            .expect("UIKit's notification settings URL parses");
        // SAFETY: called on the main thread, with no options and no completion handler. Whether iOS opened it isn't
        // observed: UIKit's own settings URL always opens, and the person sees the result.
        unsafe {
            UIApplication::sharedApplication(main).openURL_options_completionHandler(&url, &NSDictionary::new(), None)
        };
    })
    .map_err(|e| e.to_string())
}

/// [UI-117] ADR 235 decision 7: the only addresses `open_link` opens: a web page over HTTPS, or a mail to someone, so the
/// page can never have the system open an app, a file or a script.
#[cfg(apple)]
fn link_allowed(url: &str) -> Result<(), String> {
    if url.starts_with("https://") || url.starts_with("mailto:") {
        Ok(())
    } else {
        Err("only https: and mailto: links open".into())
    }
}

/// [UI-81] ADR 219 amendment 2: the version a release's `latest.json` names (`{"version": "0.9.1"}`), or why there is none;
/// the page compares it with its own (core's `isNewerVersion`), so only the file's shape is read here.
#[cfg(all(target_os = "macos", feature = "update-check"))]
fn version_in(json: &str) -> Result<String, String> {
    let value: serde_json::Value = serde_json::from_str(json).map_err(|e| format!("not JSON: {e}"))?;
    value
        .get("version")
        .and_then(|v| v.as_str())
        .map(str::to_owned)
        .ok_or_else(|| "no version in it".into())
}

/// [UI-81] ADR 219 amendment 2: the latest release's version, from its address on the project's website (HTTPS only, its
/// redirects too), asked with macOS's own `curl`, so the shell needs no HTTP library, within 15 seconds. Compiled in only
/// with the `update-check` feature, which the release build alone turns on: a development build, or anyone's own, never asks.
#[cfg(all(target_os = "macos", feature = "update-check"))]
#[tauri::command]
async fn latest_version(address: String) -> Result<String, String> {
    latest_address_allowed(&address)?;
    let out = tauri::async_runtime::spawn_blocking(move || {
        std::process::Command::new("/usr/bin/curl")
            .args(["--fail", "--silent", "--show-error", "--location", "--max-time", "15"])
            .args(["--proto", "=https", "--proto-redir", "=https"])
            .arg(&address)
            .output()
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err(format!(
            "curl exited with {}: {}",
            out.status,
            String::from_utf8_lossy(&out.stderr).trim()
        ));
    }
    version_in(&String::from_utf8_lossy(&out.stdout))
}

/// [UI-81] The only address `latest_version` asks: a release's `latest.json` over HTTPS (the website's `/mac/latest.json`,
/// core's `macLatestAddress`), so the page can't have the shell fetch anything else.
#[cfg(all(target_os = "macos", feature = "update-check"))]
fn latest_address_allowed(address: &str) -> Result<(), String> {
    if address.starts_with("https://")
        && address.ends_with("/mac/latest.json")
        && !address.contains(char::is_whitespace)
    {
        Ok(())
    } else {
        Err("only a release's https: …/mac/latest.json is asked".into())
    }
}

#[cfg(all(test, target_os = "macos", feature = "update-check"))]
mod latest_tests {
    use super::{latest_address_allowed, version_in};

    #[test]
    fn ui_81_only_a_releases_latest_json_over_https_is_asked() {
        assert!(latest_address_allowed("https://example.org/mac/latest.json").is_ok());
        for refused in [
            "http://example.org/mac/latest.json",
            "https://example.org/",
            "https://example.org/mac/latest.json?x=1",
            "file:///mac/latest.json",
            "https://example.org/a b/mac/latest.json",
        ] {
            assert!(latest_address_allowed(refused).is_err(), "{refused}");
        }
    }

    #[test]
    fn ui_81_a_release_file_names_its_version_and_nothing_else_is_one() {
        assert_eq!(version_in(r#"{"version": "0.9.1"}"#), Ok("0.9.1".to_string()));
        assert_eq!(
            version_in(r#"{"version": "0.9.1", "notes": "x"}"#),
            Ok("0.9.1".to_string())
        );
        for refused in [
            "",
            "<html>Not found</html>",
            r#"{"tag": "v0.9.1"}"#,
            r#"{"version": 9}"#,
            "[]",
        ] {
            assert!(version_in(refused).is_err(), "{refused}");
        }
    }
}

#[cfg(all(test, apple))]
mod link_tests {
    use super::link_allowed;

    #[test]
    fn ui_117_only_https_and_mailto_links_open() {
        for ok in [
            "https://example.org",
            "https://github.com/example/todo",
            "mailto:help@example.org",
        ] {
            assert!(link_allowed(ok).is_ok(), "{ok}");
        }
        for refused in [
            "http://example.org",
            "file:///etc/passwd",
            "javascript:alert(1)",
            "x-apple.systempreferences:com.apple.Notifications-Settings.extension",
            "",
            " https://example.org",
            "HTTPS://example.org",
            "https:/example.org",
        ] {
            assert!(link_allowed(refused).is_err(), "{refused}");
        }
    }
}

/// [UI-117] One of the project's links (Help → About) in the Mac's browser or mail: macOS's `open`, given the address as
/// an argument (no shell reads it).
#[cfg(target_os = "macos")]
#[tauri::command]
fn open_link(url: String) -> Result<(), String> {
    link_allowed(&url)?;
    let status = std::process::Command::new("open")
        .arg(&url)
        .status()
        .map_err(|e| e.to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("open exited with {status}"))
    }
}

/// [UI-117] iOS: the link in Safari or Mail (the person's default), through UIKit on its main thread.
#[cfg(target_os = "ios")]
#[tauri::command]
fn open_link(app: tauri::AppHandle, url: String) -> Result<(), String> {
    use objc2_foundation::{NSDictionary, NSString, NSURL};
    use objc2_ui_kit::UIApplication;
    link_allowed(&url)?;
    let address = NSURL::URLWithString(&NSString::from_str(&url)).ok_or("not an address iOS reads")?;
    app.run_on_main_thread(move || {
        let main = objc2::MainThreadMarker::new().expect("run_on_main_thread runs on the main thread");
        // SAFETY: called on the main thread, with no options and no completion handler; the person sees whether it opened.
        unsafe {
            UIApplication::sharedApplication(main).openURL_options_completionHandler(
                &address,
                &NSDictionary::new(),
                None,
            )
        };
    })
    .map_err(|e| e.to_string())
}

/// [UI-83] D172: iOS's back swipe from the left edge, which WKWebView leaves off: on, it runs the page's history as the
/// installed web app's does, going back from a view to the views screen.
#[cfg(target_os = "ios")]
fn back_swipe(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    use tauri::Manager;
    let window = app
        .get_webview_window("main")
        .ok_or("the app's one window, `main`, exists at setup")?;
    window.with_webview(|webview| {
        // SAFETY: on iOS, `inner` is the window's WKWebView (objc2-web-kit binds it only on macOS, so the message is sent by
        // name), alive while the closure runs, which Tauri calls on the main thread; the setter takes a BOOL and returns nothing.
        let view = unsafe { &*webview.inner().cast::<objc2::runtime::AnyObject>() };
        let _: () = unsafe { objc2::msg_send![view, setAllowsBackForwardNavigationGestures: true] };
    })?;
    Ok(())
}

/// ADR 226 decision 3: in a TestFlight build made to measure (the `inspectable` feature, `npm run testflight -- --inspectable`,
/// ADR 232 decision 6), the web view readable from
/// Safari's Develop menu on a Mac the device trusts, by WebKit's public `isInspectable`. Not Tauri's `devtools`, which in a release build also sets a private preference App Store review refuses.
#[cfg(all(target_os = "ios", feature = "inspectable"))]
fn inspectable(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    use tauri::Manager;
    let window = app
        .get_webview_window("main")
        .ok_or("the app's one window, `main`, exists at setup")?;
    window.with_webview(|webview| {
        // SAFETY: as `back_swipe`'s: `inner` is the window's live WKWebView, on the main thread; the setter, which every iOS
        // the app runs on has (from 16.4), takes a BOOL and returns nothing.
        let view = unsafe { &*webview.inner().cast::<objc2::runtime::AnyObject>() };
        let _: () = unsafe { objc2::msg_send![view, setInspectable: true] };
    })?;
    Ok(())
}

/// R-443 ADR 207 decision 2: what this build of the shell offers, so the web code never believes in a command or a
/// plugin this build lacks: what `cfg(apple)` compiles in (the Keychain's commands, the notifications and deep-link plugins).
/// The web code's one reader is `apps/app/src/host.ts`.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ShellOffers {
    os: &'static str,
    phrase_store: bool,
    notifier: bool,
    /// [UI-108] ADR 208: iOS's background wakes (`background.rs`).
    wakes: bool,
    /// [UI-113] The diagnostic log (`diagnostic_log.rs`): iOS's and, ADR 242's amendment decision 5, the Mac's.
    log: bool,
    /// [UI-81] ADR 219 amendment 2: the Mac's ask for the latest release (`latest_version`), a release build's alone.
    update_check: bool,
    /// [UI-124] ADR 250 decision 18: a task's address opens the app (the deep-link plugin, `cinnabar://`).
    links: bool,
}

#[tauri::command]
fn shell_offers() -> ShellOffers {
    ShellOffers {
        os: std::env::consts::OS,
        phrase_store: cfg!(apple),
        notifier: cfg!(apple),
        wakes: cfg!(target_os = "ios"),
        log: cfg!(apple),
        update_check: cfg!(all(target_os = "macos", feature = "update-check")),
        links: cfg!(apple),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let context = tauri::generate_context!();
    // [UI-108] ADR 236 decision 2: the background tasks registered before Tauri starts, so before launch ends, as iOS
    // requires: with the scene manifest, `setup` runs at the first scene's connection, after launch
    #[cfg(target_os = "ios")]
    background::register(&context.config().identifier);
    let builder = tauri::Builder::default();
    #[cfg(target_os = "ios")]
    let builder = builder.setup(|app| {
        back_swipe(app)?;
        #[cfg(feature = "inspectable")]
        inspectable(app)?; // ADR 226: a TestFlight build made to measure only
        background::attach(app.handle()); // a wake handed over before now takes up the handle
        Ok(())
    });
    #[cfg(apple)]
    let builder = builder.plugin(tauri_plugin_notifications::init());
    // [UI-124] a task's address, `cinnabar://task/<id>`: the page reads the launch's (`getCurrent`) and hears the rest
    #[cfg(apple)]
    let builder = builder.plugin(tauri_plugin_deep_link::init());
    // [UI-113] ADR 243 decision 11: the page's process ended by the system: written, and reloaded once a minute at most
    #[cfg(apple)]
    let builder = builder.on_web_content_process_terminate(diagnostic_log::process_ended);
    #[cfg(target_os = "macos")]
    let builder = builder.plugin(tauri_plugin_dialog::init());
    // R-494: one list, the commands both OSes take named once, each OS's own marked inside it.
    #[cfg(apple)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        shell_offers,
        phrase::read_phrase,
        phrase::keep_phrase,
        phrase::forget_phrase,
        phrase::read_mark,
        phrase::keep_mark,
        phrase::forget_mark,
        open_notification_settings,
        open_link,
        #[cfg(target_os = "macos")]
        save_export,
        #[cfg(all(target_os = "macos", feature = "update-check"))]
        latest_version,
        #[cfg(target_os = "ios")]
        background::ask_wake,
        #[cfg(target_os = "ios")]
        background::request_wake,
        #[cfg(target_os = "ios")]
        background::wake_done,
        #[cfg(target_os = "ios")]
        background::wake_alive,
        #[cfg(apple)]
        diagnostic_log::log_wake_lines,
        #[cfg(apple)]
        device_facts::device_facts,
        #[cfg(apple)]
        diagnostic_log::read_wake_log,
        #[cfg(apple)]
        diagnostic_log::clear_wake_log,
        #[cfg(target_os = "ios")]
        background::device_state,
    ]);
    #[cfg(not(apple))]
    let builder = builder.invoke_handler(tauri::generate_handler![shell_offers]);
    builder.run(context).expect("error while running the app");
}
