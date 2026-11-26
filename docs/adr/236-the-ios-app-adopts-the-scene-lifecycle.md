# 236. The iOS app adopts the scene lifecycle

- Status: **accepted (by owner, 2026-11-26, in conversation)**: after a second opinion overturned the first reading ("adopting scenes breaks the wakes"), the owner chose to adopt scenes properly, the background tasks registered before Tauri's start-up; a minimum iOS of 26 offered if needed (not needed, decision 4)
- Date: 2026-11-26
- Relates to: ADR 208 (background wakes; its claim that `setup` runs inside `didFinishLaunching` is amended), ADR 231 (the wake's hand-over), ADR 207 (the iOS app), [UI-91], the export's share sheet; tests/integration/tauri-config.test.ts

## Context

On the iPhone (iOS 27), the export's share sheet opened as a narrow card in the bottom-right corner, mostly off screen; Safari and the installed web app on the same iPhone showed it whole. Measured on the Simulator (2026-11-26): the window, its view controller and the web view are all the screen's size (402 × 874), the traits are an iPhone's (compact width), anchoring the sheet anywhere or forcing its presentation style changes nothing, and iOS lays the sheet out 856 points wide. Declaring a scene manifest (`UIApplicationSceneManifest`, one scene, delegate `TaoSceneDelegate`) makes it whole, for the web view's `navigator.share` and a native `UIActivityViewController` alike.

**Why** (a second opinion, read in tao 0.37.1's source and public reports, 2026-11-26): since iOS 26 every app runs on the scene lifecycle, and the iOS 27 SDK refuses to launch an app that doesn't adopt it. tao answers iOS's scene request on its app delegate even without a manifest (`view.rs` `configurationForConnectingSceneSession`), which is why the app launches. But without the manifest tao takes its old path: it creates the window in `didFinishLaunching`, before any scene exists, and attaches it to the scene when one connects. Such a window never receives an interface orientation; iOS 26+ sizes the share sheet from the presenting window's orientation and reads "unknown" as landscape, hence the oversized card. Another Tauri app on the same versions diagnosed the same symptom the same way (frak-id/wallet, 2026-10-07); tao PR #1362 fixes another bug of that window. With the manifest, tao creates the window inside the scene's connection, with the scene's orientation from the start. The same window defect can touch other system screens (alerts, pickers, the camera's prompt).

**The catch** that made the first reading reject it: with the manifest, tao defers its start, and so Tauri's `setup`, to the first scene's connection, which comes after `didFinishLaunching` has returned. `background.rs` registers the BGTaskScheduler handlers in `setup`, and Apple requires every handler registered before `didFinishLaunching` ends: registered later, the task that woke the app is dropped. A background launch does get a scene in practice (reports from iOS 17.5 and iOS 27.2: about 0.2 s after `didFinishLaunching`, in the background), so the page still loads for a wake; only the registration is too late. Flutter, Capacitor and React Native, which moved to scenes the same way, register background tasks from the app delegate's launch, before scenes.

## Decision

1. **Info.ios.plist declares the scene manifest**: `UIApplicationSupportsMultipleScenes` false, one `UIWindowSceneSessionRoleApplication` configuration with `UISceneDelegateClassName` `TaoSceneDelegate` (tao's; the same as Tauri issue #15719 proposes). `tauri-config.test.ts` requires it, where it forbade it.
2. **The background tasks are registered before Tauri starts**: in `run()`, before `builder.run()` hands control to `UIApplicationMain`, from the bundle identifier the app's config names, so registration is done before launch ends whatever tao defers. The handler doesn't need Tauri's handle to accept a task: a task iOS hands over before `setup` has run is kept (the one-wake slot ADR 232 already has), and taken up when `setup` gives the handle; its log lines wait for the handle too. If registering before `UIApplicationMain` proves not to fire on the Simulator, the fallback is a hook on tao's app delegate's `didFinishLaunching` (an objc2 method added to its class), never `setup`.
3. **A wake that arrives before the page is up** is already handled (`call_page` → `not_ready`, the page's `request_wake` asks again); the 27-second end (`END_SECONDS`, ADR 208 decision 15) is checked against a cold background launch that now waits for its scene (about 0.2 s) and the page's load.
4. **The minimum iOS stays 17**: registering early works on every iOS the app runs on; 26 isn't needed.
5. **ADR 208's claim, and its copies in `background.rs`'s header, `register`'s doc and `lib.rs`'s setup comment** ("`setup` runs inside `didFinishLaunching` because no manifest is declared"), are replaced by decision 2's reason.

## Checks

- Simulator: the export's share sheet whole; start-up, the back swipe, a reminder's notification and its tap; a handler registered before `UIApplicationMain` fires (`_simulateLaunchForTaskWithIdentifier:` through the debugger, background tasks being otherwise unavailable on the Simulator), and the console's panic text read if anything aborts.
- The owner's iPhone, with the next build: the export (sheet whole, the toast after *Save to Files*), a day of background wakes in *Diagnostics* (woken, up to date), a reminder, an unlock after a while away.

## As built

Decisions 1–2 and 5 (2026-11-26): the manifest in `Info.ios.plist` (`tauri-config.test.ts` requires it, its plist reader now reading a dict); `background::register` called in `run()` with the context's identifier before `builder.run()`, inside an autorelease pool; a handed-over task kept, its expiry and the shell's end set at once, without the handle; the log's line (at the hand-over's time), the next request and the call into the page wait for `setup`'s `attach` (`with_handle`), which runs what waited in order and only then publishes the handle. An expiry before `setup` ends the task at once and writes its lines later. Decision 3: the 27-second end counts from iOS's hand-over, the time iOS itself counts, so a later `setup` changes nothing in it.

Simulator (iPhone 18 Pro, iOS 27.2): start-up works with the manifest; both handlers are in the scheduler's registrations after a launch. Since the Simulator refuses submissions, `_simulateLaunchForTaskWithIdentifier:` finds no request to fire; instead a task made by BGAppRefreshTask's private `_initWithIdentifier:activity:` was handed to the registered handler through lldb (its completion stubbed: a hand-made task has no activity, and completing it aborts with or without the shell). With the app running: woken, asked, the page's wake, done. Stopped at `attach` inside `setup`, before the handle: the task was kept, its line written at the hand-over's time once the handle came, the page loaded, was called, and finished the wake; expired there instead: ended at once, `expired` and `paused` written after. By hand, the owner on the Simulator (2026-11-26): the export's share sheet whole, *Save to Files* and its toast, the back swipe; a reminder's notification and its tap still to check.

What guards the hand-over: no Rust test (a host `cargo test` of this code would need the iOS calls behind an interface, which the budget doesn't yet justify; the shell's few unit tests run in the full run, `test:rust`), so its ordering (`with_handle` checks the handle under the queue's lock; `attach` publishes it, under that lock, only once nothing waits) is held by the probes above and the reviewer; a change to it reruns the two lldb probes (`docs/runbooks.md`, *Probing the iOS app on the Simulator*).

## Consequences

- The window is born in its scene: system screens lay out as on any iOS app; the iOS 27 SDK's requirement is met as Apple means it, not by tao's fallback.
- Registration no longer depends on Tauri's start-up timing.
- Undoing it is the manifest's removal; the early registration is right either way.

## Revisit if

A wake is dropped on the device after this change (registration timing); tao or Tauri change how scenes start (tauri PR #15254, tao #1362).
