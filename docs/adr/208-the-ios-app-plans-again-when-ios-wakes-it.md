# 208. The iOS app plans again when iOS wakes it in the background (best effort), after a spike

- Status: **proposed** (2026-11-15; the owner asked for it in conversation, its points not yet settled)
- Date: 2026-11-15
- Amends: ADR 207 decision 4 (a phone opened rarely reminds less) and decision 9 (a unit added after unit 3)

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

## Questions for the owner

- **Q133:** the line in Settings → Notifications on iOS, something like "Reminders added on other devices reach this iPhone when iOS lets Cinnabar refresh in the background, or when you open it."
- **Q135:** whether the phrase may be readable by the app while the iPhone is locked after its first unlock since a restart (`AfterFirstUnlock`, as most apps' data is), so that a wake while locked can open the account; else a wake while locked does nothing until the next unlock. With it, whether the item should stay on this device only (`…ThisDeviceOnly`: an encrypted backup then doesn't carry it to a device restored from it, which would then start a new account unless it joins), or travel in backups as today's default does (review F3 of 4b284b1).
- **Q134:** whether this unit is part of Phase 7's exit (reminders added elsewhere arriving on the iPhone during the week), or best effort outside it.

## Consequences

- An iPhone left closed usually learns of reminders added elsewhere within hours, not minutes, and not at all after a swipe-away or with Background App Refresh off; the spec and Settings say so.
- A few lines of native code (registering the task before launch ends, which Tauri's setup may need a small plugin for) and a message from the shell to the page; a little battery, which iOS budgets.

## Where this lives

`apps/app/src-tauri/` (the task's registration, `Info.ios.plist`'s background mode and identifier), the page's side beside `apps/app/src/state/reminders.ts` (woken: sync, then `plan`), `docs/spec/ui.md` [UI-106], [UI-108]; ADR 207's *As built*.

## Sync impact

None: a wake reads what sync brings and writes nothing synced.

## Revisit if

The spike fails; iOS changes how it budgets refresh; or the App Store listing brings the paid programme and push into reach.
