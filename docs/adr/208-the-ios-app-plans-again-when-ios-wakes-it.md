# 208. The iOS app plans again when iOS wakes it in the background (best effort), after a spike

- Status: **accepted (by owner, 2026-11-16, in conversation: "I accept ADR 208 and the recommendations for Q133 to Q135")**; decision 2 amended (by owner, 2026-11-19, in conversation: "write the amendment, which I'm accepting already based on your description"): the spike on the owner's iPhone through TestFlight, with a wake log, instead of the iPad from Xcode; decision 5 to be amended by ADR 213 (proposed, 2026-11-21: a content-free push from the relay); **a second amendment proposed 2026-11-22** (wakes not pushed back; the wake log timed by the shell's clock, below)
- Date: 2026-11-15
- Amends: ADR 207 decision 3 (the phrase's Keychain item readable after the first unlock, Q135), decision 4 (a phone opened rarely reminds less) and decision 9 (a unit added after unit 3)

## Context

ADR 207 decision 4 accepted that the iOS app plans its reminders only while it runs. A task with a reminder added on the Mac or the web while the app is closed on the iPhone reminds there only after the app is opened and has synced; after 7 days unopened it reminds nothing more ([UI-108]'s 7 days). The owner, 2026-11-15: that is poor for the device carried all day, and asked whether the app can sync in the background.

What iOS offers an app without a server of its own:
- **Background app refresh** (the BackgroundTasks framework, `BGAppRefreshTask`): the app asks to be woken no earlier than a given time; iOS chooses when, from how the person uses the app (several times a day for an app opened daily, rarely or never for one not), and gives it about 30 seconds. Never after the person swipes the app away in the app switcher (until they open it again), never with Background App Refresh off (Settings → General, or Low Power Mode). It needs the `fetch` background mode and the task's identifier in Info.plist; a free Apple ID's team may use it (to confirm in the spike).
- **Push notifications** (APNs): the relay would wake the phone when the account changes. They need the paid programme and a server holding an Apple key; iOS rations silent pushes as it rations refresh; and the relay can't read the account (end-to-end encrypted), so it knows neither which task changed nor its time: a visible reminder from the server would need a notification service extension decrypting a payload, and the reminder's time leaking to the relay. Large, and against the relay knowing nothing.

What is unknown: whether the app can do the work when woken. Sync and the planner run in the web view (Evolu in WKWebView, the planner in core); woken in the background, the process runs, but whether WebKit's separate web content process runs the page's JavaScript, reopens the relay's connection, receives the changes and plans again within the 30 seconds is not documented for Tauri and has to be measured, as ADR 014's gates measured the web's storage. A process iOS launches fresh in the background starts the whole app (storage, sync) before it can plan, and that start reads the account's phrase from the Keychain ([SYNC-21], ADR 207 unit 4), which `keyring` stores readable only while the device is unlocked: woken while the iPhone is locked, a fresh start can't open the account. The item would have to be readable after the first unlock (`kSecAttrAccessibleAfterFirstUnlock`, which `keyring` doesn't set; a few lines over the Security framework instead), a weaker protection the owner would accept or not (Q135).

## Decision

1. **The iOS app asks iOS to wake it, and plans again when woken** (best effort), if the spike (2) shows it works: it asks for a `BGAppRefreshTask` each time it goes to the background and at the end of each wake, no earlier than 1 hour ahead (iOS decides the real time); woken, it lets sync bring the account up to date, plans as after a refresh ([UI-108]'s scheduler), and tells iOS it is done, within a budget under iOS's 30 seconds (about 25 s), or when iOS says the time is up. Nothing new is written to the account: planning writes nothing synced ([UI-108]).
2. **A spike first, on the iPad** (the owner's hands, as ADR 207 unit 2): a debug build with the refresh task, woken on demand from Xcode's debugger (`_simulateLaunchForTaskWithIdentifier`) and then left to iOS for a day of normal use, logging each wake, how long sync took, and whether a reminder added on the Mac while the app was in the background arrived. It answers: the web view runs while woken; sync and the plan fit the budget; a fresh background launch fits it too; how often iOS wakes an app used daily. **If it doesn't work**, decision 4 stands as accepted, and this ADR records why.
3. **The spec says what it is**: [UI-108] gains "on iOS, also when iOS wakes the app in the background (when it chooses; not after the app is swiped away)"; Settings → Notifications on iOS says it in one line, its words for the owner (Q133).
4. **The order**: a unit after ADR 207 unit 3 (reminders on iOS), since it wakes a planner that must first run on iOS; before unit 5. It takes over ADR 207 unit 2's deferred measure of background refresh (B-155 keeps storage pressure).
5. **No push notifications** for this phase: revisit with the App Store listing (ADR 207 decision 10), if refresh proves too rare.
6. **The Mac is unchanged**: its app plans while it runs, and is usually running; a Mac app quit stays as [UI-108] says.

## Amendment (2026-11-19): the spike through TestFlight, with a wake log

The owner, on the road with the iPhone and TestFlight build 1867, asked why the spike needs the iPad and Xcode. It doesn't: a TestFlight build is a release build, signed as the App Store's, so iOS budgets its wakes as it would a real user's, a truer test than a debug build. What only Xcode gives is a wake on demand, which tells "iOS hasn't woken it" from "the wake path is broken"; a log written at each layer tells them apart too. Decision 2 becomes:

2. **The spike is the real thing, with a log, on the owner's iPhone through TestFlight.** Decision 1 built as it would ship, plus a **wake log** this device keeps (never synced), written at each layer, each line with its time:
   - the shell, when it asks iOS for a wake as the app goes to the background (accepted, or iOS's refusal: shown at once, so the owner can check within a minute that the request is made), and when iOS hands it the task (before any page code runs, so a wake whose page never ran still shows);
   - the page, when it hears the wake, when sync has brought the account up to date (or the budget ran out first), when the plan is made, and when it tells iOS it is done; and iOS's expiry, if it comes first.
   Settings → Notifications on iOS shows the last entries under *Background wakes*, newest first, with *Copy* to paste them elsewhere. A wake log with the shell's line and none of the page's says the web view didn't run while woken; no wake at all after a day of use says iOS didn't grant one (it learns from use, so a new install may wait). After the week, a later decision keeps, hides or drops the log.

## Amendment (proposed, 2026-11-22): wakes not pushed back, and a wake timed by the shell's clock

**Why.** The log the owner pasted on 2026-11-22 (build 2021) shows two wakes in about 36 hours, both cut short by iOS within the minute they began, and reveals two faults of our own:
- *The "20 s" was never 20 seconds.* The page's budget is a timer in the web view. When iOS ends a wake it suspends the app, and the timer with it: "Not up to date after 20 s: still syncing" was written at 14:42 for a wake iOS ended at 13:32, when the app next ran, with sync's status as it froze. So the log says nothing true about how long iOS gave or how far sync got.
- *We push our own wakes back.* The app asks for a wake "no earlier than an hour ahead" each time it goes to the background (15 to 20 times a day in the pasted log), and iOS keeps only the latest request, so each use moves the earliest wake another hour away.

Neither says yet why sync was slow in those wakes (a dead connection after hours suspended, little CPU, a day's changes to fetch): this amendment makes the next wakes tell us, and stops postponing them. Starting sync's reconnect at once on a wake, and push wakes (ADR 213), wait for what the log then shows.

**Decisions** (each changes decision 1 or the first amendment's log):
7. **A wake is asked for only when none is pending.** As the app goes to the background, the shell asks iOS for its pending requests (`getPendingTaskRequestsWithCompletionHandler:`) and submits one only when there is none; as a wake starts it still asks for the next at once (Apple's pattern). "Asked iOS for a background wake" is logged only when a request is submitted, so the log keeps the wakes instead of the askings.
8. **The earliest time is 15 minutes ahead**, not an hour: iOS still chooses when, from use; asking earlier lets it choose sooner.
9. **The wake is timed by the shell, which runs when the page doesn't.** iOS's expiry is logged with the seconds since iOS woke the app: "iOS ended the wake after 12 s, before it was done". The page's lines in a wake carry the seconds since the wake began, by the clock, never by a timer that may have been frozen.
10. **Sync's progress is logged as it happens, during a wake:** each change of the sync status while the page waits in the words the "Not up to date" line uses now ("Sync: still syncing, at 2.1 s", "Sync: the connection was lost, at 6.0 s"; the states the sync status has: not connected, syncing, a change skipped, up to date, lost, failed), so whatever happened before iOS ended the wake is already written.
11. **No line after the wake is over.** When iOS has ended the wake, the page, running on later, writes no "Not up to date" line and plans nothing in the wake's name (the next start or refresh plans, as [UI-108] says). Within a wake still running, the budget stays (20 s by the clock), then the plan, as now: "Not up to date after 20 s: <what sync was doing>".
12. **Kept lines read as they did** (lines written before this, without seconds).

**Spec:** [UI-108] (asked only when none is pending, 15 minutes ahead), [UI-113] (the expiry's seconds, sync's lines, no line after the wake).

**Where this lives:** the shell's `background.rs` (`ask` checks the pending requests; the expiry's seconds from the `woken` time it keeps with the task; selectors checked against the SDK's headers as now); the page's `apps/app/src/state/wakes.ts` (the status lines, the wake's end told by the shell's expiry event); core's `wake-log.ts` (the new steps and words). **Sync impact:** none. **Measured by:** the next TestFlight build on the owner's iPhone, over the following days.

## The owner's answers (2026-11-16)

- **Q133:** Settings → Notifications on iOS says: "Reminders added on other devices reach this iPhone when iOS lets Cinnabar refresh in the background, or when you open it."
- **Q134:** best effort, outside Phase 7's exit; the week measures it and reports it.
- **Q135:** the phrase's Keychain item is readable after the device's first unlock since a restart (`kSecAttrAccessibleAfterFirstUnlock`), so a wake while locked can open the account; it is not limited to this device, so an encrypted backup carries it to a restored phone with the database it belongs to.

## Consequences

- An iPhone left closed usually learns of reminders added elsewhere within hours, not minutes, and not at all after a swipe-away or with Background App Refresh off; the spec and Settings say so.
- A few lines of native code (registering the task before launch ends, which Tauri's setup may need a small plugin for) and a message from the shell to the page; a little battery, which iOS budgets.

## Where this lives

`apps/app/src-tauri/` (the task's registration, `Info.ios.plist`'s background mode and identifier), the page's side beside `apps/app/src/state/reminders.ts` (woken: sync, then `plan`), `docs/spec/ui.md` [UI-106], [UI-108]; Q135's Keychain item in `apps/app/src-tauri/src/keychain_ios.rs`, [SYNC-21]; ADR 207's *As built*.

## Sync impact

None: a wake reads what sync brings and writes nothing synced.

## Revisit if

The spike fails; iOS changes how it budgets refresh; or the App Store listing brings the paid programme and push into reach.

## As built (2026-11-19)

- **The shell** (`apps/app/src-tauri/src/background.rs`, iOS only): registers `<bundle id>.refresh` in Tauri's `setup`, which runs inside `didFinishLaunching` (tao's `did_finish_launching` emits Tauri's `Ready` there; no plugin needed, as this ADR feared); `Info.ios.plist` declares `UIBackgroundModes` `fetch` and the identifier as `$(PRODUCT_BUNDLE_IDENTIFIER).refresh`. BackgroundTasks has no objc2 crate, so its messages are sent by name. The task iOS hands over is kept until the page says it is done or iOS's expiry ends it; the page hears `background-wake`, or claims a wake that launched the app with `take_wake` once it starts. The next wake is asked for as soon as iOS hands over a task (Apple's pattern, so an expiry still leaves one asked) and again before `wake_done` completes it (`setTaskCompletedWithSuccess:`); `ask_wake` asks as the page goes to the background (`page-life`'s hidden). A refused registration is logged, not raised, as an error from `setup` would stop the launch. The registration's place depends on Info.plist having no scene manifest (a test keeps it out). The log's writes are serialised (the handlers run on iOS's queues). Every selector sent by name is checked against the iOS SDK's headers on the Mac (`tests/integration/objc-selectors.test.ts`), after review F1 of 17360f9 caught `setTaskCompleted:`, which BGTask doesn't have. `shell_offers` offers `wakes` on iOS.
- **The page** (`apps/app/src/state/wakes.ts`, through `tauri-wakes.ts`): woken, it waits for a sync round completed after the wake began (`upToDateSince`), at most 20 s (core's `WAKE_SYNC_BUDGET_MS`), none when the device doesn't sync or is paused, then plans in a job (the reminders' `plan`) and tells iOS; a failure is logged with its reason and iOS told, never thrown.
- **The wake log** ([UI-113]): JSON lines in the app's data folder, the last 50 (`wake-log.jsonl`); core reads it tolerantly (`readWakeLog`) and words it (`wakeLine`, D173); Settings → Notifications on iOS shows it newest first under Q133's line, with *Copy* started at the click (iOS's clipboard).
- Checked: `cargo check` and a release library build for iOS (BackgroundTasks links), clippy clean; the page's steps unit-tested. The wakes themselves: on the owner's iPhone through TestFlight, the amendment's measure.
- **On the owner's iPhone** (2026-11-19, TestFlight build 1879 of d410e9b): going to the background logged "Asked iOS for a background wake" at 14:20: iOS accepted the request (the identifier registered, the plist's mode and identifier right, Background App Refresh on). The wakes themselves, the page running in one and a reminder arriving from another device: over the following days.
- **The first wake** (2026-11-21, the log the owner pasted, build 1879): asked for each time the app went to the background, about 45 times from Thu 19 Nov 14:20 (up to three in a minute; iOS keeps the latest request, so no harm), and nothing refused. iOS first woke the app on Sat 21 Nov at 08:24, about 42 hours after the first request (iOS learns from use), and the whole chain ran in the same minute: iOS woke the shell, the page took the wake, up to date with the relay after 0.6 s, reminders planned, the next wake asked for, the wake told done. So the web view runs while woken, and Xcode's on-demand wake on the iPad isn't needed. One wake in two days: wakes are too rare yet to count on. Still to see: a reminder added on another device arriving with the app in the background, and how often iOS wakes once it has learned the use.
- **The second wake** (2026-11-21 22:00, the log the owner pasted the next day, build 1879): iOS woke the shell and the page took the wake, but iOS ended it at 22:01, before sync was up to date; the page, frozen mid-wait, ran on when the app was next opened (22:03), logged "Not up to date after 20 s" and planned from what it held, the designed fallback: nothing lost, nothing new brought in. Against the morning's 0.6 s, the log can't say why: a launch from cold (storage, the Keychain and sync started before the relay is reached) or the network (a phone asleep or on a poor connection). Two wakes in about three days, one cut short: thin, and the evidence for ADR 213. Next: the log says whether a wake launched the app from cold, and what sync was doing when the budget ran out (offline, connecting, connected and catching up), with the next TestFlight build (the owner, 2026-11-22).
