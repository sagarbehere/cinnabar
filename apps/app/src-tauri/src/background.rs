//! [UI-108] ADR 208: iOS wakes the app in the background to plan reminders again (best effort). The shell registers the
//! refresh task while the app launches (Tauri's `setup` runs inside `didFinishLaunching`, where iOS requires it, because
//! Info.plist declares no scene manifest: with `UIApplicationSceneManifest`, tao runs `setup` at the first scene's
//! connection, too late; tests/integration/tauri-config.test.ts keeps it out, review F7 of 17360f9), and asks
//! for a wake when the page says it is going to the background, keeps the task iOS hands it until the page says it is
//! done, and tells the page with the `background-wake` event (a page starting after a wake asks with `take_wake`).
//! [UI-113] Each step is written to the wake log, a JSON-lines file in the app's data folder, which only core reads.
//! BackgroundTasks has no objc2 crate, so its messages are sent by name.

use std::io::Write as _;
use std::sync::Mutex;

use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject, Bool};
use objc2::msg_send;
use objc2_foundation::{NSDate, NSError, NSString};
use tauri::{Emitter, Manager};

#[link(name = "BackgroundTasks", kind = "framework")]
unsafe extern "C" {}

/// Asked no earlier than this ahead (iOS decides the real time).
const EARLIEST_SECONDS: f64 = 3600.0;
/// [UI-113] What the log keeps: core's `WAKE_LOG_LIMIT` (`tests/integration/wake-log-shell.test.ts`, R-493).
const LOG_LIMIT: usize = 50;

/// The task iOS handed over, until the page or iOS's expiry ends it; and whether the page has taken it.
struct Pending {
  task: Retained<AnyObject>,
  taken: bool,
}
// SAFETY: a BGTask is used only through its thread-safe `setTaskCompletedWithSuccess:`, under the mutex.
unsafe impl Send for Pending {}

static PENDING: Mutex<Option<Pending>> = Mutex::new(None);
/// One writer of the log at a time: the handlers run on iOS's queues, the commands on the main thread (review F3 of 17360f9).
static LOG: Mutex<()> = Mutex::new(());

/// A lock whose holder panicked still guards its value: the log and the task go on (one way for every lock here).
fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
  m.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

fn identifier(app: &tauri::AppHandle) -> String {
  format!("{}.refresh", app.config().identifier)
}

fn log_file(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
  Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("wake-log.jsonl"))
}

fn now_ms() -> u128 {
  std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis())
}

/// Appends one entry in the shape core's `readWakeLog` reads, a step of core's `WAKE_STEPS`, keeping the last `LOG_LIMIT`
/// (each held to core's by `tests/integration/wake-log-shell.test.ts`, R-493).
fn append(app: &tauri::AppHandle, step: &str, detail: Option<&str>) -> Result<(), String> {
  let _one_writer = lock(&LOG);
  let file = log_file(app)?;
  std::fs::create_dir_all(file.parent().ok_or("the log's file has a folder")?).map_err(|e| e.to_string())?;
  let entry = match detail {
    Some(d) => serde_json::json!({ "at": now_ms() as u64, "step": step, "detail": d }),
    None => serde_json::json!({ "at": now_ms() as u64, "step": step }),
  };
  let kept = match std::fs::read_to_string(&file) {
    Ok(text) => text,
    Err(e) if e.kind() == std::io::ErrorKind::NotFound => String::new(),
    Err(e) => return Err(e.to_string()),
  };
  let mut lines: Vec<String> = kept.lines().map(str::to_owned).collect();
  lines.push(entry.to_string());
  let start = lines.len().saturating_sub(LOG_LIMIT);
  let next = file.with_extension("next");
  let mut out = std::fs::File::create(&next).map_err(|e| e.to_string())?;
  for line in &lines[start..] {
    writeln!(out, "{line}").map_err(|e| e.to_string())?;
  }
  std::fs::rename(&next, &file).map_err(|e| e.to_string())
}

/// A step the shell can't report to anyone but the log: written, or printed if even the log fails (no window to show it:
/// iOS may have woken the app with no page yet).
fn note(app: &tauri::AppHandle, step: &str, detail: Option<&str>) {
  if let Err(e) = append(app, step, detail) {
    eprintln!("[UI-113] the wake log couldn't be written ({step}): {e}");
  }
}

/// Ends the kept task, if any, as done or not.
fn complete(success: bool) -> bool {
  let pending = lock(&PENDING).take();
  pending.is_some_and(|p| {
    end(&p.task, success);
    true
  })
}

/// Tells iOS a task is over. SAFETY of the message: BGTask.h's `setTaskCompletedWithSuccess:` takes a BOOL, returns
/// nothing, and may be sent from any thread (review F1 of 17360f9: `setTaskCompleted:` doesn't exist).
fn end(task: &AnyObject, success: bool) {
  let _: () = unsafe { msg_send![task, setTaskCompletedWithSuccess: Bool::new(success)] };
}

/// Registers the refresh task; called from `setup`, before launch ends.
pub fn register(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
  let handle = app.handle().clone();
  let scheduler_class = AnyClass::get(c"BGTaskScheduler").ok_or("BackgroundTasks' BGTaskScheduler is linked")?;
  let id = NSString::from_str(&identifier(&handle));
  let handler = block2::RcBlock::new(move |task: *mut AnyObject| {
    // SAFETY: iOS hands a live BGAppRefreshTask; retained here, it outlives the handler.
    let Some(task) = (unsafe { Retained::retain(task) }) else { return };
    note(&handle, "woken", None);
    // The next wake asked for first, as Apple's pattern does: however this one ends, expiry included (review F2 of 17360f9).
    if let Err(e) = ask(&handle) {
      note(&handle, "failed", Some(&e));
    }
    let expired = handle.clone();
    // Kept before its expiry is set, so an expiry finds it (review F5); a task still kept from before is ended first.
    let replaced = lock(&PENDING).replace(Pending { task: task.clone(), taken: false });
    if let Some(old) = replaced {
      end(&old.task, false);
      note(&handle, "failed", Some("a new wake came before the last one ended")); // review F4 of 0d8e080
    }
    let expiry = block2::RcBlock::new(move || {
      if complete(false) {
        note(&expired, "expired", None);
      }
    });
    // SAFETY: `setExpirationHandler:` takes a block, which the task copies.
    let _: () = unsafe { msg_send![&*task, setExpirationHandler: &*expiry] };
    if let Err(e) = handle.emit("background-wake", ()) {
      note(&handle, "failed", Some(&e.to_string()));
    }
  });
  // SAFETY: `sharedScheduler` is a class method returning the singleton; registering takes the identifier, a nil queue
  // (a background one of iOS's) and the handler block, and answers whether the identifier is in Info.plist.
  let registered: Bool = unsafe {
    let scheduler: *mut AnyObject = msg_send![scheduler_class, sharedScheduler];
    msg_send![scheduler, registerForTaskWithIdentifier: &*id, usingQueue: std::ptr::null_mut::<AnyObject>(), launchHandler: &*handler]
  };
  if !registered.as_bool() {
    // Logged, not returned: an error from `setup` stops the app's launch, and wakes are best effort (review F7 of 17360f9).
    note(app.handle(), "failed", Some("iOS refused the refresh task: its identifier isn't in Info.plist's BGTaskSchedulerPermittedIdentifiers"));
  }
  Ok(())
}

/// Asks iOS for a wake no earlier than an hour ahead; the answer is the log's ([UI-113]).
fn ask(app: &tauri::AppHandle) -> Result<(), String> {
  let class = AnyClass::get(c"BGAppRefreshTaskRequest").ok_or("BackgroundTasks' BGAppRefreshTaskRequest is linked")?;
  let scheduler_class = AnyClass::get(c"BGTaskScheduler").ok_or("BackgroundTasks' BGTaskScheduler is linked")?;
  let id = NSString::from_str(&identifier(app));
  let date = NSDate::dateWithTimeIntervalSinceNow(EARLIEST_SECONDS);
  let mut error: *mut NSError = std::ptr::null_mut();
  // SAFETY: a request made with the registered identifier, its earliest date set, submitted to the shared scheduler,
  // which writes an NSError on refusal.
  // `submitTaskRequest:error:` is deprecated from iOS 27 for `submitTaskRequest:completionHandler:`, which exists only
  // from iOS 27; the app runs from iOS 15 (review F6 of 17360f9).
  let submitted: Bool = unsafe {
    let request: *mut AnyObject = msg_send![class, alloc];
    let request: *mut AnyObject = msg_send![request, initWithIdentifier: &*id];
    let _: () = msg_send![request, setEarliestBeginDate: &*date];
    let scheduler: *mut AnyObject = msg_send![scheduler_class, sharedScheduler];
    let ok: Bool = msg_send![scheduler, submitTaskRequest: request, error: &mut error];
    let _: () = msg_send![request, release];
    ok
  };
  if submitted.as_bool() {
    note(app, "asked", None);
  } else {
    // SAFETY: on refusal, `error` points at an autoreleased NSError.
    let reason = unsafe { error.as_ref() }.map_or_else(|| "no reason given".to_owned(), |e| e.localizedDescription().to_string());
    note(app, "refused", Some(&reason));
  }
  Ok(())
}

/// [UI-108] The page goes to the background: a wake asked for.
#[tauri::command]
pub fn ask_wake(app: tauri::AppHandle) -> Result<(), String> {
  ask(&app)
}

/// Whether a wake waits for the page, which takes it now (once): the event's listener, or a page started by the wake.
#[tauri::command]
pub fn take_wake() -> bool {
  let mut pending = lock(&PENDING);
  match pending.as_mut() {
    Some(p) if !p.taken => {
      p.taken = true;
      true
    }
    _ => false,
  }
}

/// The page is done: iOS told, the log written, and the next wake asked for.
#[tauri::command]
pub fn wake_done(app: tauri::AppHandle, success: bool) -> Result<(), String> {
  let asked = ask(&app); // before the task ends, after which iOS may suspend the app (review F2 of 17360f9)
  if complete(success) {
    note(&app, "done", None);
  }
  asked
}

/// [UI-113] A step of the page's, written to the log.
#[tauri::command]
pub fn log_wake(app: tauri::AppHandle, step: String, detail: Option<String>) -> Result<(), String> {
  append(&app, &step, detail.as_deref())
}

/// [UI-113] The log's text, empty when nothing was written yet.
#[tauri::command]
pub fn read_wake_log(app: tauri::AppHandle) -> Result<String, String> {
  match std::fs::read_to_string(log_file(&app)?) {
    Ok(text) => Ok(text),
    Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(String::new()),
    Err(e) => Err(e.to_string()),
  }
}
