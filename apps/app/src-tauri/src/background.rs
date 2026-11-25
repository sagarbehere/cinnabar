//! [UI-108] ADR 208: iOS wakes the app in the background to plan reminders again (best effort). The shell registers the
//! refresh task, and ADR 231's processing task beside it, while the app launches (Tauri's `setup` runs inside `didFinishLaunching`, where iOS requires it, because
//! Info.plist declares no scene manifest: with `UIApplicationSceneManifest`, tao runs `setup` at the first scene's
//! connection, too late; tests/integration/tauri-config.test.ts keeps it out, review F7 of 17360f9), and asks
//! for a wake when the page says it is going to the background, keeps the task iOS hands it until the page says it is
//! done, and runs the page's wake as its own script in the page (ADR 231: `callAsyncJavaScript`, which keeps the web content
//! running while the call waits, where iOS lets it); a page loading for the wake asks for that call with `request_wake`.
//! [UI-113] Each step is written to the wake log, a JSON-lines file in the app's data folder, which only core reads.
//! BackgroundTasks has no objc2 crate, nor WebKit's and UIKit's classes used here on iOS, so their messages are sent by name.

use std::sync::Mutex;

use objc2::msg_send;
use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject, Bool};
use objc2_foundation::{NSDate, NSDictionary, NSError, NSString};
use tauri::{Emitter, Manager};

#[link(name = "BackgroundTasks", kind = "framework")]
unsafe extern "C" {}

/// Asked no earlier than this ahead (iOS decides the real time; ADR 208's second amendment: 15 minutes, not an hour).
const EARLIEST_SECONDS: f64 = 900.0;
/// [UI-108] ADR 208 decision 15: a wake the page hasn't finished this long after iOS woke the app, the shell ends itself
/// (iOS gives about 30 s, and may freeze the page within about a second). Core's `WAKE_END_MS`
/// (`tests/integration/wake-log-shell.test.ts`).
const END_SECONDS: u64 = 27;
/// [UI-113] ADR 231 decision 2: how long a wake waits for the main thread's word on the time iOS gives the app.
const TIME_READ_MS: u64 = 250;
/// [UI-113] What the log keeps: core's `WAKE_LOG_LIMIT` (`tests/integration/wake-log-shell.test.ts`, R-493).
const LOG_LIMIT: usize = 1000;

/// [UI-108] ADR 231: the kinds of wake the app asks iOS for: a refresh (about 30 s) and a processing task (minutes, when
/// iOS finds the phone idle, often overnight), each its own identifier, request and handler.
#[derive(Clone, Copy)]
enum Kind {
    Refresh,
    Processing,
}

impl Kind {
    const ALL: [Kind; 2] = [Kind::Refresh, Kind::Processing];
    /// [UI-113] The log's word for it, also its identifier's last part (Info.plist's `BGTaskSchedulerPermittedIdentifiers`).
    fn word(self) -> &'static str {
        match self {
            Kind::Refresh => "refresh",
            Kind::Processing => "processing",
        }
    }
    fn request_class(self) -> &'static std::ffi::CStr {
        match self {
            Kind::Refresh => c"BGAppRefreshTaskRequest",
            Kind::Processing => c"BGProcessingTaskRequest",
        }
    }
}

/// ADR 231: the page's function the shell's script awaits (`PAGE_WAKE` in `tauri-wakes.ts`, held to this by
/// `tests/integration/wake-log-shell.test.ts`).
const PAGE_WAKE: &str = "cinnabarWake";

/// The task iOS handed over, until the page or iOS's expiry ends it; whether the shell has called the page's wake for it
/// (`called`), and whether the page asked meanwhile (`asked_again`: a call that didn't run the wake, no function there yet or the call failed, is made again);
/// and when iOS woke the app for it, by the shell's clock, which runs when the page's timers are frozen (ADR 208's second
/// amendment).
struct Pending {
    task: Retained<AnyObject>,
    called: bool,
    asked_again: bool,
    woken: std::time::Instant,
    /// Which wake it is: the page's `done` names it, so a wake's page never ends a later wake's task (review F1 of eea2497).
    id: u64,
    /// [UI-113] ADR 232 decision 3: the tasks iOS handed over while this wake ran, joined to it: told as it is told.
    joined: Vec<Retained<AnyObject>>,
    /// [UI-113] ADR 232 decision 3: when the page last said it ran during this wake (`wake_alive`).
    alive: Option<std::time::Instant>,
}

/// The last wake's id; each wake iOS starts takes the next.
static WAKES: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
// SAFETY: a BGTask is used only through its thread-safe `setTaskCompletedWithSuccess:`, under the mutex.
unsafe impl Send for Pending {}

static PENDING: Mutex<Option<Pending>> = Mutex::new(None);
/// One writer of the log at a time: the handlers run on iOS's queues, the commands on the main thread (review F3 of 17360f9).
static LOG: Mutex<()> = Mutex::new(());

/// A lock whose holder panicked still guards its value: the log and the task go on (one way for every lock here).
fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

fn identifier(app: &tauri::AppHandle, kind: Kind) -> String {
    format!("{}.{}", app.config().identifier, kind.word())
}

fn log_file(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    crate::shell_files::file(app, "wake-log.jsonl")
}

fn now_ms() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis())
}

/// Appends one entry in the shape core's `readWakeLog` reads, a step of core's `WAKE_STEPS`, keeping the last `LOG_LIMIT`
/// (each held to core's by `tests/integration/wake-log-shell.test.ts`, R-493).
fn append(app: &tauri::AppHandle, step: &str, detail: Option<&str>) -> Result<(), String> {
    append_all(app, &[(step, detail)])
}

/// [UI-113] ADR 232 decision 2: entries appended in one write, in order, none of another write between them, so a
/// batch (a trace's lines) costs one rewrite of the file, not one each.
fn append_all(app: &tauri::AppHandle, entries: &[(&str, Option<&str>)]) -> Result<(), String> {
    let _one_writer = lock(&LOG);
    let file = log_file(app)?;
    let at = now_ms() as u64;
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

/// A step the shell can't report to anyone but the log: written, or printed if even the log fails (no window to show it:
/// iOS may have woken the app with no page yet).
/// [UI-113] ADR 232 decision 7: an iOS error as the log names it, its domain and code ("BGTaskSchedulerErrorDomain 1"),
/// never its description, which may quote what failed.
fn ns_error_kind(e: &NSError) -> String {
    format!("{} {}", e.domain(), e.code())
}

/// [UI-113] ADR 232 decision 7: a Rust error as the log names it, its kind alone: the name its `Debug` starts with
/// (an enum's variant, "WebviewNotFound"), never what it carries.
fn rust_error_kind(e: &impl std::fmt::Debug) -> String {
    let words = format!("{e:?}");
    let kind: String = words.chars().take_while(|c| c.is_alphanumeric() || *c == '_').collect();
    if kind.is_empty() { "Error".to_owned() } else { kind }
}

fn note(app: &tauri::AppHandle, step: &str, detail: Option<&str>) {
    if let Err(e) = append(app, step, detail) {
        eprintln!("[UI-113] the wake log couldn't be written ({step}): {e}");
    }
}

/// Takes the kept task, if any, out of `PENDING`; the caller writes what it must, then ends it last (review F2 of 1ede575: once
/// every task is complete iOS may suspend the app, before a later line or event).
fn take(id: u64) -> Option<Pending> {
    let mut pending = lock(&PENDING);
    if pending.as_ref().is_some_and(|p| p.id == id) {
        pending.take()
    } else {
        None
    }
}

/// [UI-113] Seconds as the log keeps them: one decimal (core's `syncSeconds`).
fn seconds(since: std::time::Instant) -> String {
    format!("{:.1}", since.elapsed().as_secs_f64())
}

/// Tells iOS a task is over. SAFETY of the message: BGTask.h's `setTaskCompletedWithSuccess:` takes a BOOL, returns
/// nothing, and may be sent from any thread (review F1 of 17360f9: `setTaskCompleted:` doesn't exist).
fn end(task: &AnyObject, success: bool) {
    let _: () = unsafe { msg_send![task, setTaskCompletedWithSuccess: Bool::new(success)] };
}

/// A wake ended before the page finished it, by iOS's expiry or the shell's own end: when the page last ran in it
/// (ADR 232 decision 3), the page told, by the wake's id, so it writes nothing more in that wake's name, then iOS told
/// each of its tasks is over, not successful, last.
fn ended(app: &tauri::AppHandle, pending: Pending) {
    note(
        app,
        "paused",
        Some(
            &pending
                .alive
                .map_or(String::new(), |at| seconds_between(pending.woken, at)),
        ),
    );
    if let Err(e) = app.emit("background-wake-ended", pending.id) {
        note(app, "failed", Some(&rust_error_kind(&e)));
    }
    end_all(&pending, false);
}

/// Tells iOS the wake's task and every task joined to it are over.
fn end_all(pending: &Pending, success: bool) {
    end(&pending.task, success);
    for task in &pending.joined {
        end(task, success);
    }
}

/// [UI-113] Seconds from `from` to `to`, as the log keeps them: one decimal.
fn seconds_between(from: std::time::Instant, to: std::time::Instant) -> String {
    format!("{:.1}", to.duration_since(from).as_secs_f64())
}

/// Registers both kinds of task; called from `setup`, before launch ends.
pub fn register(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    for kind in Kind::ALL {
        register_kind(app, kind)?;
    }
    Ok(())
}

fn register_kind(app: &tauri::App, kind: Kind) -> Result<(), Box<dyn std::error::Error>> {
    let handle = app.handle().clone();
    let scheduler_class = AnyClass::get(c"BGTaskScheduler").ok_or("BackgroundTasks' BGTaskScheduler is linked")?;
    let id = NSString::from_str(&identifier(&handle, kind));
    let handler = block2::RcBlock::new(move |task: *mut AnyObject| {
        // SAFETY: iOS hands a live BGAppRefreshTask or BGProcessingTask; retained here, it outlives the handler.
        let Some(task) = (unsafe { Retained::retain(task) }) else {
            return;
        };
        // [UI-113] ADR 231 decision 2: the kind, and the time iOS gives the app, which decides whether the page's process
        // can be kept running (core words it)
        let given = format!("{};{}", kind.word(), time_remaining(&handle));
        // ADR 232 decision 3: kept as a new wake, or joined to the one running: decided under one lock, so a task
        // handed over meanwhile is never dropped untold. Kept before its expiry is set, so an expiry finds it (review F5).
        let id = WAKES.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1;
        let joined = {
            let mut pending = lock(&PENDING);
            match pending.as_mut() {
                Some(running) => {
                    running.joined.push(task.clone());
                    true
                }
                None => {
                    *pending = Some(Pending {
                        task: task.clone(),
                        called: true, // called below
                        asked_again: false,
                        woken: std::time::Instant::now(),
                        id,
                        joined: Vec::new(),
                        alive: None,
                    });
                    false
                }
            }
        };
        if joined {
            note(&handle, "joined", Some(&given));
        } else {
            note(&handle, "woken", Some(&given));
        }
        // The next wake of this kind asked for first and at once, as Apple's pattern does: however this one ends, expiry
        // included (review F2 of 17360f9). Not through `ask_if_none`: this wake's own request may still count as pending, and
        // its answer comes later (review F1 of 1ede575); iOS has just consumed the request that woke it, so asking pushes
        // nothing back. The other kind's request is left as it is.
        if let Err(e) = ask(&handle, kind) {
            note(&handle, "failed", Some(&e));
        }
        if joined {
            // ended once: by its own expiry here, taken out of the wake's list first, or with the wake (`end_all`)
            let mine = task.clone();
            let expiry = block2::RcBlock::new(move || {
                let kept = lock(&PENDING).as_mut().is_some_and(|p| {
                    let before = p.joined.len();
                    p.joined.retain(|t| Retained::as_ptr(t) != Retained::as_ptr(&mine));
                    p.joined.len() < before
                });
                if kept {
                    end(&mine, false);
                }
            });
            // SAFETY: `setExpirationHandler:` takes a block, which the task copies.
            let _: () = unsafe { msg_send![&*task, setExpirationHandler: &*expiry] };
            return;
        }
        let expired = handle.clone();
        // [UI-113] iOS ended it first: how long it gave, by this clock.
        let expiry = block2::RcBlock::new(move || {
            if let Some(pending) = take(id) {
                note(&expired, "expired", Some(&seconds(pending.woken)));
                ended(&expired, pending);
            }
        });
        // [UI-108] ADR 208 decision 15: or the shell ends it, if neither the page nor iOS has by then. A thread of its own,
        // which runs while the wake keeps the app running; past an ended wake, `take` finds nothing and it does nothing.
        let ending = handle.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_secs(END_SECONDS));
            if let Some(pending) = take(id) {
                note(&ending, "ended", None);
                ended(&ending, pending);
            }
        });
        // SAFETY: `setExpirationHandler:` takes a block, which the task copies.
        let _: () = unsafe { msg_send![&*task, setExpirationHandler: &*expiry] };
        call_page(&handle, id);
    });
    // SAFETY: `sharedScheduler` is a class method returning the singleton; registering takes the identifier, a nil queue
    // (a background one of iOS's) and the handler block, and answers whether the identifier is in Info.plist.
    let registered: Bool = unsafe {
        let scheduler: *mut AnyObject = msg_send![scheduler_class, sharedScheduler];
        msg_send![scheduler, registerForTaskWithIdentifier: &*id, usingQueue: std::ptr::null_mut::<AnyObject>(), launchHandler: &*handler]
    };
    if !registered.as_bool() {
        // Logged, not returned: an error from `setup` stops the app's launch, and wakes are best effort (review F7 of 17360f9).
        note(
            app.handle(),
            "failed",
            Some(&format!(
                "iOS refused the {} task: its identifier isn't in Info.plist's BGTaskSchedulerPermittedIdentifiers",
                kind.word()
            )),
        );
    }
    Ok(())
}

/// [UI-113] ADR 231 decision 2: the time iOS gives the app now (`UIApplication.backgroundTimeRemaining`, read on the main
/// thread), to a tenth of a second, `unlimited` when it sets no limit, `unknown` when the main thread doesn't answer within
/// `TIME_READ_MS` (core words each): the wake's task is kept and its expiry set only after this, so the wait stays short (a
/// main thread busy loading the page on a cold launch reads as unknown).
fn time_remaining(app: &tauri::AppHandle) -> String {
    let (tx, rx) = std::sync::mpsc::channel();
    let asked = app.run_on_main_thread(move || {
        // SAFETY: UIApplication is registered in an iOS app; `backgroundTimeRemaining` is its documented getter of an
        // NSTimeInterval (a double), read on the main thread.
        let remaining: f64 = unsafe {
            let class = AnyClass::get(c"UIApplication").expect("UIApplication exists on iOS");
            let application: *mut AnyObject = msg_send![class, sharedApplication];
            msg_send![application, backgroundTimeRemaining]
        };
        let _ = tx.send(remaining); // the receiver waits below; a send can only fail if it has gone
    });
    if asked.is_err() {
        return "unknown".into();
    }
    match rx.recv_timeout(std::time::Duration::from_millis(TIME_READ_MS)) {
        // UIKit reports no limit as DBL_MAX; no real limit is anywhere near a day, so anything past one is read as none
        Ok(r) if r > 86_400.0 => "unlimited".into(),
        Ok(r) => format!("{r:.1}"),
        Err(_) => "unknown".into(),
    }
}

/// ADR 231 decision 1: the page's wake `id` run as the shell's script in the page, through WKWebView's
/// `callAsyncJavaScript`, which holds an activity on the page's process until the script's promise settles: so, where iOS
/// lets the app's process run on (a processing task, perhaps), the web content isn't frozen a second into the wake. The
/// script finds the page's wake function (`PAGE_WAKE`) or answers that it hasn't one yet (the page still loading), and the
/// page's own `request_wake` then has the call made again; the page ends the task itself (`wake_done`).
fn call_page(app: &tauri::AppHandle, id: u64) {
    let Some(age_ms) = lock(&PENDING)
        .as_ref()
        .filter(|p| p.id == id)
        .map(|p| u64::try_from(p.woken.elapsed().as_millis()).unwrap_or(u64::MAX))
    else {
        return; // ended meanwhile
    };
    let Some(window) = app.get_webview_window("main") else {
        return not_ready(app, id); // no page yet: its start asks
    };
    let answered = app.clone();
    let made = window.with_webview(move |webview| {
        let script = NSString::from_str(&format!(
            "const wake = window.{PAGE_WAKE}; if (typeof wake !== 'function') return false; await wake({id}, {age_ms}); return true;"
        ));
        let arguments = NSDictionary::<NSString, AnyObject>::new();
        let page = answered.clone();
        let completion = block2::RcBlock::new(move |result: *mut AnyObject, error: *mut NSError| {
            // SAFETY: WebKit hands an autoreleased NSError on failure, else the script's value: an NSNumber for a boolean.
            if let Some(e) = unsafe { error.as_ref() } {
                // the script never reached a running wake (the page reloaded, its process gone): as when it found none,
                // the page's own request has it called again
                note(&page, "unreached", Some(&ns_error_kind(e)));
                return not_ready(&page, id);
            }
            let ran = !result.is_null() && {
                let value: Bool = unsafe { msg_send![result, boolValue] };
                value.as_bool()
            };
            if !ran {
                not_ready(&page, id);
            }
        });
        // SAFETY: on iOS, `inner` is the window's live WKWebView, on the main thread (as `back_swipe`'s in lib.rs);
        // `pageWorld` is WKContentWorld's class getter; `callAsyncJavaScript:arguments:inFrame:inContentWorld:completionHandler:`
        // (iOS 14+) takes the script, a dictionary of arguments, a nil frame (the main one), the world, and a block of the
        // result and an error, which it copies, and returns nothing.
        unsafe {
            let view = &*webview.inner().cast::<AnyObject>();
            let world_class = AnyClass::get(c"WKContentWorld").expect("WebKit's WKContentWorld exists on iOS 14+");
            let world: *mut AnyObject = msg_send![world_class, pageWorld];
            let _: () = msg_send![view, callAsyncJavaScript: &*script, arguments: &*arguments, inFrame: std::ptr::null_mut::<AnyObject>(), inContentWorld: world, completionHandler: &*completion];
        }
    });
    if let Err(e) = made {
        // as a call that failed in the page: the page's own request has it made again
        note(app, "unreached", Some(&rust_error_kind(&e)));
        not_ready(app, id);
    }
}

/// The call didn't run the wake (no wake function there yet, or the call itself failed): it is made again if the page asked
/// meanwhile, else left for its `request_wake`.
fn not_ready(app: &tauri::AppHandle, id: u64) {
    let again = {
        let mut pending = lock(&PENDING);
        match pending.as_mut().filter(|p| p.id == id) {
            Some(p) if p.asked_again => {
                p.asked_again = false;
                true
            }
            Some(p) => {
                p.called = false;
                false
            }
            None => false,
        }
    };
    if again {
        call_page(app, id);
    }
}

/// [UI-108] ADR 208's second amendment: as the app goes to the background, a wake of each kind asked for only when none of
/// that kind is pending (ADR 231), so asking again never pushes a waiting one back. iOS answers on its own queue; a failure
/// is the log's.
fn ask_if_none(app: &tauri::AppHandle) {
    let Some(scheduler_class) = AnyClass::get(c"BGTaskScheduler") else {
        return note(app, "failed", Some("BackgroundTasks' BGTaskScheduler is linked"));
    };
    let handle = app.clone();
    let answer = block2::RcBlock::new(move |requests: *mut AnyObject| {
        // SAFETY: iOS hands an NSArray of BGTaskRequest (nonnull in BGTaskScheduler.h); `count` returns its length,
        // `objectAtIndex:` each request, whose `identifier` is an NSString.
        let pending: Vec<String> = unsafe {
            let count: usize = msg_send![requests, count];
            (0..count)
                .map(|i| {
                    let request: *mut AnyObject = msg_send![requests, objectAtIndex: i];
                    let id: *mut NSString = msg_send![request, identifier];
                    id.as_ref().map_or_else(String::new, NSString::to_string)
                })
                .collect()
        };
        for kind in Kind::ALL {
            if pending.contains(&identifier(&handle, kind)) {
                continue;
            }
            if let Err(e) = ask(&handle, kind) {
                note(&handle, "failed", Some(&e));
            }
        }
    });
    // SAFETY: `getPendingTaskRequestsWithCompletionHandler:` takes a block of one NSArray argument, which the scheduler copies.
    unsafe {
        let scheduler: *mut AnyObject = msg_send![scheduler_class, sharedScheduler];
        let _: () = msg_send![scheduler, getPendingTaskRequestsWithCompletionHandler: &*answer];
    }
}

/// Asks iOS for a wake of `kind` no earlier than `EARLIEST_SECONDS` ahead; the answer is the log's ([UI-113]). ADR 231
/// decision 3: a processing task asks for the network and not for external power.
fn ask(app: &tauri::AppHandle, kind: Kind) -> Result<(), String> {
    let class = AnyClass::get(kind.request_class())
        .ok_or_else(|| format!("BackgroundTasks' {} is linked", kind.request_class().to_string_lossy()))?;
    let scheduler_class = AnyClass::get(c"BGTaskScheduler").ok_or("BackgroundTasks' BGTaskScheduler is linked")?;
    let id = NSString::from_str(&identifier(app, kind));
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
        if let Kind::Processing = kind {
            let _: () = msg_send![request, setRequiresNetworkConnectivity: Bool::YES];
            let _: () = msg_send![request, setRequiresExternalPower: Bool::NO];
        }
        let scheduler: *mut AnyObject = msg_send![scheduler_class, sharedScheduler];
        let ok: Bool = msg_send![scheduler, submitTaskRequest: request, error: &mut error];
        let _: () = msg_send![request, release];
        ok
    };
    if submitted.as_bool() {
        note(app, "asked", Some(kind.word()));
    } else {
        // SAFETY: on refusal, `error` points at an autoreleased NSError.
        let reason = unsafe { error.as_ref() }.map_or_else(|| "no reason given".to_owned(), ns_error_kind);
        note(app, "refused", Some(&format!("{};{reason}", kind.word())));
    }
    Ok(())
}

/// [UI-108] The page goes to the background: a wake asked for, unless one is pending.
#[tauri::command]
pub fn ask_wake(app: tauri::AppHandle) {
    ask_if_none(&app);
}

/// ADR 231: the page's wake function is in place (a page started by the wake, or any page as it starts): the wake waiting
/// for it, if any, is called now (once), or again once a call already made answers that the function wasn't there yet.
#[tauri::command]
pub fn request_wake(app: tauri::AppHandle) {
    let call = {
        let mut pending = lock(&PENDING);
        match pending.as_mut() {
            Some(p) if !p.called => {
                p.called = true;
                Some(p.id)
            }
            Some(p) => {
                p.asked_again = true;
                None
            }
            None => None,
        }
    };
    if let Some(id) = call {
        call_page(&app, id);
    }
}

/// The page is done: iOS told and the log written. The next wake was asked for as this one began (ADR 208's second
/// amendment: asking again here, after iOS has one pending, would only push it back).
#[tauri::command]
pub fn wake_done(app: tauri::AppHandle, id: u64, success: bool) {
    if let Some(pending) = take(id) {
        note(&app, "done", None);
        end_all(&pending, success); // last (review F2 of 1ede575)
    }
}

/// [UI-113] ADR 232 decision 3: the page says it is running during wake `id`, about once a second, so a wake iOS ends
/// says when the page last ran.
#[tauri::command]
pub async fn wake_alive(id: u64) {
    if let Some(pending) = lock(&PENDING).as_mut().filter(|p| p.id == id) {
        pending.alive = Some(std::time::Instant::now());
    }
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
    append_all(&app, &entries)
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

/// [UI-113] ADR 224 decision 1: the device as the page is shown again, in words for the diagnostic log: Low Power Mode,
/// the thermal state, and whether iOS's data protection still holds the app's files (storage waiting on a file locked
/// until the device unlocks would wait for it). UIKit's answer is read on the main thread, as it must be.
#[tauri::command]
pub async fn device_state(app: tauri::AppHandle) -> Result<String, String> {
    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let _ = tx.send(read_device_state()); // the receiver waits below; a send can only fail if it has gone
    })
    .map_err(|e| e.to_string())?;
    // a main thread that doesn't get to it in time (a stall is what is being measured) answers as unknown
    tauri::async_runtime::spawn_blocking(move || {
        rx.recv_timeout(std::time::Duration::from_secs(2))
            .unwrap_or_else(|_| "the device's state unknown: the main thread didn't answer within 2 s".into())
    })
    .await
    .map_err(|e| e.to_string())
}

fn read_device_state() -> String {
    use objc2::runtime::{AnyClass, AnyObject, Bool};
    // SAFETY: NSProcessInfo and UIApplication are always registered in an iOS app; the messages are their documented
    // getters (`processInfo`, `isLowPowerModeEnabled`, `thermalState`, `sharedApplication`, `isProtectedDataAvailable`),
    // each returning the type it is read as; UIApplication's is read on the main thread (`run_on_main_thread` above).
    unsafe {
        let info_class = AnyClass::get(c"NSProcessInfo").expect("NSProcessInfo exists on iOS");
        let info: *mut AnyObject = objc2::msg_send![info_class, processInfo];
        let low_power: Bool = objc2::msg_send![info, isLowPowerModeEnabled];
        let thermal: isize = objc2::msg_send![info, thermalState];
        let app_class = AnyClass::get(c"UIApplication").expect("UIApplication exists on iOS");
        let application: *mut AnyObject = objc2::msg_send![app_class, sharedApplication];
        let protected: Bool = objc2::msg_send![application, isProtectedDataAvailable];
        let thermal = match thermal {
            0 => "nominal",
            1 => "fair",
            2 => "serious",
            3 => "critical",
            _ => "unknown",
        };
        format!(
            "Low Power Mode {}, thermal state {thermal}, protected data {}",
            if low_power.as_bool() { "on" } else { "off" },
            if protected.as_bool() { "available" } else { "locked" }
        )
    }
}
