# 243. More lines in the diagnostic log, on the Mac and the iPhone

- Status: **accepted (by owner, 2026-12-01, in conversation)**: "Let us do all six" (decisions 2–7), and "now is also a good time to think of and include any other useful stuff in the iPhone diagnostics log too" (decisions 8–11); the wording, the thresholds and how often a repeated line is written by owner's delegation (2026-10-20, D192); Q151 (decision 11's reload) by owner, 2026-12-01, in conversation: "Yes to Q151"
- Date: 2026-12-01
- Amends: ADR 232 (the log's lines), ADR 208's amendment
- Relates to: [UI-113], [UI-116], ADR 242's amendment decision 5 (the Mac's log), ADR 223, ADR 224, ADR 233

## Context

The diagnostic log ([UI-113]) is what the owner, and support, read after something went wrong; the console is seen by no one in a native app. The Mac now keeps the log too (ADR 242's amendment, decision 5). Much of what would explain a problem still goes only to the console, or nowhere: an error's kind, sync's connection, how long a start took, the update check, what a notification's click opened, why the app reloaded itself, the notification permission, the account's size.

## Decision

1. **Where:** a line is written wherever a log is kept (iOS, the Mac) and its event happens; the update check is the Mac's alone. Every line keeps ADR 232 decision 7: made by core's line-makers, from times, counts, fixed words, kinds and a failure's type and code; never a title, a name, a value, the relay's address or the phrase.
2. **Errors.** Every error the app reports to the console (a command that couldn't finish, a job that failed, a storage fault, an error from sync or another window, a failed step outside a job: a wake's, the reminders' plan, an erase, opening the database) also writes "Error: <where> (<the failure's kind ← its causes>)", `where` in the code's own words. One way to report one: `reportError(where, error)`, which writes both; the console alone stays for what can't go to the log (a failure writing the log itself). The same where and kind again within a minute isn't written; the next line of it says how many came meanwhile ("…; 12 more since 10:41"), so an error repeating every second can't fill the log.
3. **Sync's connection.** A line when sync stops being up to date by losing its connection or failing ("Sync: the connection was lost", "Sync failed: <the status's short words>"), and when it is up to date again, with how long it wasn't ("Sync: up to date again after 4 min"); and when this device's sync is turned on, off or paused. Not each exchange (up to date, syncing, up to date: every message).
4. **Shown again, on the Mac.** As iOS writes it ([UI-113]): each time the page is shown again, its one probe of the database, written when the answer took a second or more ("Shown again: the database answered after 5.1 s"), with Evolu's events when *Detailed timing* is on. The Mac's stuck check (ADR 233) already probes; its answer is written with this line. The trace (ADR 224) stays iOS's.
5. **The start.** One line once the list is first drawn: "Start: the list drawn after 1.2 s (the storage 0.4 s, the first load 0.6 s)"; and one when sync is first up to date after the start: "Sync: up to date 2.3 s after the start", or, at 30 s without it, "Sync: not up to date 30 s after the start: <what sync was doing then>" (`syncAtBudget`'s words).
6. **The update check (the Mac).** Its first answer after a start, then each change: "Looked for a new version: 0.10.0 is out", "Looked for a new version: this is the latest", "Looking for a new version failed: <kind>" (offline, most often).
7. **A notification acted on.** "A reminder was clicked: its task opened", "The morning summary was clicked: Today opened", "A notice of Today's was clicked: Today opened", by its kind, and when what it names is gone: "…: its task is gone". Where the click lands in the app is the app's own decision ([UI-108]); the line says what it did.
8. **The app's own reloads, with their reason:** "Reloading: a new version" (or "the account changed", "the database didn't answer", "erasing this device's data"), written before the reload. A start with no such line before it was a launch, or iOS's own restart of a page it reclaimed.
9. **The notification permission**, as the OS reports it when the app reads it, written when it changed since the last line of it: "Notifications: allowed", "…: not allowed", "…: delivered quietly" (iOS's provisional). Reminders that never came are then explained.
10. **The account's size at each start**, written with decision 5's line: "Account: 1,234 tasks (56 done in the Logbook), 12 views, the database 18.4 MB" (counts; the size where the storage can say it).
11. **The page's process ended by the system.** The shell hears WebKit end the page's process (`webViewWebContentProcessDidTerminate`, through Tauri's `Builder::on_web_content_process_terminate`, iOS and the Mac), writes "The system ended the page's process; reloading" to the log (its own line, as the shell writes the wakes'), then reloads the page, so the app comes back by itself, as a launch would, rather than staying blank (Q151, the owner: "Yes to Q151"; Safari reloads the same way). What the page held only in memory was lost with its process; what was typed is kept as it always is ([UI-90]). With decision 8, the start after it is explained.

## Sync impact

None: the log is this device's alone, never synced; nothing stored changes.

## Consequences

- The log holds more lines, still at most 1,000 (ADR 232 decision 2): the busiest new ones (errors, sync) are rate-limited or written on a change.
- A console write in product code goes through `reportError` or names why it can't (`logRaw`, the log's own failures).

## Not chosen

- A line for every hide and show of the page: dozens a day on a phone, crowding the 1,000 lines; the slow ones are written (decision 4, ADR 223).
