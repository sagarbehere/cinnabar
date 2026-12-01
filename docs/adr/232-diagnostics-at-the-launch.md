# 232. Diagnostics at the launch

- Status: accepted (by owner, 2026-11-25, in conversation: "Okay with adr 232 as written"; proposed the same day from the owner's outline); amended by ADR 243 (more lines, on the Mac and the iPhone)
- Amended by ADR 235 (2026-11-26): decision 2's header names the build as Help → About does, "Version 0.1.0 · Build 2240 (4a56da2)", the build number once
- Date: 2026-11-25
- Amends: ADR 208 (its amendment of 2026-11-22: the log and its buttons were to come off Settings at the launch; they stay, moved, as this says); ADR 223 and ADR 224 decision 1 (their measures, kept behind a switch); ADR 226 (User Timing and the inspectable web view, removed)

## Context

The diagnostics were built to find two things on the owner's iPhone: whether background wakes work (ADR 208, 231) and why an unlock is slow (ADR 223, 224). Neither is settled, and the owner chose (2026-11-25) to launch without waiting for the stall's trigger, measured: the log stays in the shipped app, so the owner's phone, and a user's who writes to support, can still say what happened.

What it is now, and why it can't ship as it is:
- *Diagnostics* sits at the end of Settings → Notifications ([UI-113]), a place no user would look for it, and holds 200 lines, about a day and a half on the owner's phone once a trace is written (a slow unlock writes about 25).
- Every iOS build runs the measure of ADR 224: test workers made at the start (two plain, an echo pair, SQLite over files of its own, files held open, SQLite in memory, a worker reached through a passed port), two directories of filler bytes in the app's storage, a trace of every hop each time the page is shown, a 250 ms ticker and a recorder inserted into each of Evolu's workers, every job's steps as User Timing entries (ADR 226), and the web view open to Safari's inspector. That is work and storage spent on every phone for a question that only needs a few.
- The lines are written for the person who built them: a trace of a fast unlock is twenty lines saying "fast throughout"; a trace that runs on across a hide reads as a stall (B-204, the log of 2026-11-25 09:17); two wakes that came together read "The wake failed" though one ran and planned (B-203, 08:26).
- **Background refresh isn't measured as a whole.** Each wake writes its steps, and the owner's last log showed four wakes up to date within 0.6–1.1 s. But earlier logs had a wake whose page stopped after 0.9 s until iOS ended it at 25.6 s (2026-11-24 12:06), and others that timed out near 30 s. Whether a wake usually finishes in the time iOS gives can't be read from a few lines; it needs a count over every wake the log holds, and, for each that didn't finish, which of three things stopped it: the page not running, the connection not opening, or sync not finishing.
- One wake's handling is wrong, not only its words: when iOS hands over a second task while one runs, the shell tells iOS the first **failed** (`setTaskCompletedWithSuccess: NO`) and runs the second. Whether iOS wakes an app less often after tasks reported as failed isn't documented (a guess, plausible); reporting a wake whose work was done as failed is wrong either way.

## Decision

1. **Where:** a page of the Help screen, **Help → Diagnostics**, last after the others (the Help screen is opened from the sidebar's footer, [UI-60]; Settings has no Help section, so "Settings → Help" in the owner's outline is read as this). Shown where the log is written: the iPhone and the iPad. Settings → Notifications loses its *Diagnostics*. Buttons: **Copy** (as now) and **Clear** (as now: kept, so a person can clear before reproducing something; *Copy only* is read as "no *Send to support*"). No *Send*: the person pastes the copy into an e-mail to support@ themselves.

2. **The log:**
   - **1,000 lines**, newest first, kept on this device only and never synced, as now. The shell writes a batch of lines in one write (a trace's lines are one batch), so 1,000 lines cost one file write per batch, as 200 do now.
   - **"Cinnabar build 2240 started"** each time the page starts (a launch, a launch for a wake, a reload after iOS ended the web content): what ran before a line and what after is then readable by build, and a restart iOS forced shows.
   - **A header, in the copy only**, above the lines: "Cinnabar 2026-11-25 · 4a56da2 (build 2240) · iOS 27.2.1 · iPhone18,2 · Detailed timing off · copied 25 Nov 10:12", then the wake summary (decision 3). Version as Settings → General shows it ([UI-82]); the build number iOS knows the app by; the model's identifier, which names the hardware exactly.

3. **Background refresh, measured as a whole (always on):**
   - **One line at the end of each wake**, beside its step lines, saying how it went in the time iOS gave: "Wake (refresh; the app already loaded): up to date after 0.7 s (connected at 0.4 s), reminders planned, done at 1.1 s; the page ran throughout", or "Wake (processing; the app loaded first, 3.4 s): not up to date when iOS ended it at 25.6 s (connecting); the page stopped at 0.9 s and didn't run again". Its parts are all measured: the kind and whether the app loaded for it (the shell's and the page's lines, as now); "connected at" (sync's first connected status in the wake); "up to date after", or what sync was doing at the end; who ended it (the page, iOS's expiry, or the shell at 27 s); and **whether the page ran**: during a wake only, a one-second tick in the page notes the longest stretch it didn't run, so "the page stopped" is measured, not guessed as on 2026-11-24.
   - **A summary of every wake the log holds**, per build, newest build first, at the top of the page and of the copy: "Background wakes on build 2240 (since 25 Nov 10:12): 14. Up to date: 12 (median 0.7 s, slowest 4.2 s). Not up to date: 2 (iOS ended 1, the page stopped; Cinnabar ended 1, still syncing). The app loaded first: 3, up to date in 2." Computed in core from the log's lines when shown and copied, so it is never a second record that can disagree with them.
   - **Two wakes together are one wake** (B-203): a task iOS hands over while another runs joins it; both are told done, successfully, when the wake's work is done, and each keeps its own expiry. The line: "iOS woke Cinnabar again (processing) while a wake ran: it joined that wake". The summary counts it once, with both kinds.

4. **Always on, besides the wakes:** the slow jobs' lines (*Busy …*, a job that showed "Working…", [UI-92]); the probe each time the page is shown again, written when the database took **a second or more** ("Shown again: the database answered after 5.1 s …", one message to the database worker, no extra worker); the plans that changed what iOS holds ("Planned 12 reminders …"); the start and the header. Each costs nothing until it writes, as now.

5. **Behind *Detailed timing*, a switch on the Diagnostics page, off by default**, kept on this device only, turned on and off at once (the page tells Evolu's workers through the measure's own channel), its state in the header:
   - the trace of each unlock (the database probe, the page's timer and port; no test workers), the probe's line written from 0.3 s instead of a second;
   - the stages of every database request, Evolu's messages delivered late, threads not running, locks granted late (the measure inserted into Evolu's workers records and ticks only while the switch is on);
   - Evolu's events, kept in memory and named on a slow job's and a probe's line ("Evolu meanwhile: …").
   **The trace written compactly:** the hops fast throughout in one line ("Fast throughout, worst 13 ms: the page's timer, the page's port"), a line each only for the slow ones; and **ended at a hide** (B-204): "Hidden again at +0.1 s: the trace ended", its samples up to then written, none after.

6. **Removed at the launch:** the test workers (the trace's own, the ones made at the start, the echo pair, the four parts of ADR 224 decision 3) and their two directories, deleted once at start-up on a phone that has them (`cinnabar-trace-sqlite`, `cinnabar-trace-files`), a missing one fine; the web view's `inspectable` (the feature off `npm run testflight`, ADR 226 decision 4); User Timing (ADR 226 decision 1: the job measure keeps its two listeners, the log and the dev ceilings). A TestFlight build made for a measure can still turn `inspectable` on by a flag of the script, never by default.

7. **No user text in the log.** A line holds times, counts, fixed words, command ids, kinds and the short words of a sync status, never a task's title, notes, tags or values, a view's or property's or option's name, a device's name, the relay's address or the recovery phrase. Guarded twice: **a type**, a log detail that core's line-makers alone can make (as `Changed<T>` is made only by its two diffs), so an app module can't write free text into the log; and **a test**, an account whose every text field holds a marker (with the recovery phrase and the relay's address), driven through every path that writes a line (a wake of each outcome, a slow job of each command, a failure from each layer, the probe and the trace with *Detailed timing* on), asserting the marker in no line, the copy and its header included. A failure's reason is written as its type and code only ("SqliteWasmCompileError", "NotFoundError"), never its message, which may quote what failed on.

8. **The privacy line**, under the page's heading: "These lines stay on this device. They say when Cinnabar did what and how long it took, never what your tasks, views or settings say. Copy them only to send them to support." The website's privacy page and the App Store's answers say the same: nothing is collected; a person may choose to send the log.

9. **The 250 ms ticker is not a fix** (ADR 224's Mac test, 2026-11-25): it ticks only under *Detailed timing* (decision 5), as the measure's. Five unbroken sleeps of 171–328 s, sixteen workers each: in the two that stalled, every worker made seconds before the sleep stalled alike, those with no timer at all as those with the ticker, a 5 s timer or both (worst 3.9–5.3 s, late for 5.5–7.5 s); no worker 15 minutes old or more stalled in any.

## Sync impact

None: the log, the switch and the wake's measure are this device's alone, never synced; no synced row is read or written differently. Two wakes joined change only what the shell tells iOS.

## Consequences

Built unit by unit, each reviewed, after acceptance:
1. Removals (decision 6), and the directories' one-time deletion.
2. The log: 1,000 lines, the batch write, the start line, the header (decision 2).
3. Wakes: the end line, the page's tick, the summary, two wakes joined (decision 3); [UI-108] and [UI-113] rewritten.
4. *Detailed timing* and the trace compacted and ended at a hide (decisions 4, 5).
5. Help → Diagnostics, the privacy line, off Settings → Notifications (decisions 1, 8); a story and an end-to-end test.
6. No user text: the type and the test (decision 7).

[UI-113] is split as it is rewritten: the log's lines, the page, the switch; [UI-116] for the Help page. The owner's TestFlight builds measure as before with *Detailed timing* on. A user's copy is a measure of their phone, read like the owner's.

## Revisit if

- A user's log shows a stall the always-on lines can't place: *Detailed timing* asked of them, or a line moved out from behind it.
- The summary shows wakes rarely up to date: ADR 213 (push wakes) or a native wake comes first, before the next build of anything else.
- The stall's trigger is found (ADR 224 decision 4): what of *Detailed timing* stays is decided again.

## As built

- **Decision 3, "connected at" left out** (2026-11-25): the app's sync status has no connected state apart from syncing (`SyncStatus`: none, syncing, synced, lost, failed, skipped), so when the connection opened can't be told from when the exchange began. A wake's line says up to date after how long, or what sync was doing; its step lines keep each change of the status with its time. Measuring the connection itself needs Evolu's transport events, which only *Detailed timing* keeps.
- **Decision 3, the page's running measured as when it last ran** (2026-11-25): the page tells the shell each second while a wake runs; a wake iOS or the shell ends says when the page last did ("The page last ran at 0.9 s in the wake"), which is the case that matters (a page that stopped and never ran again); a pause the page recovered from within a wake that then finished isn't measured. The summary's words follow the built categories ("iOS ended", "the app ended", "planned without it", "failed", "ended unplanned"), close to the decision's example.
- **Decision 7, what the type closes and what the test does** (2026-11-25): the `LogDetail` type stops an app module writing a value it holds (a title, a name, an error's message) as a line's detail: the details are made only by core's line-makers, from times, counts, a sync status, a failure's kind (`failureKind`) and a build number. Three of their inputs stay strings the code itself names: a job's name (a command's id, or what the queue calls it), the labels of what it waited on, and Evolu's event names. The marker test this note first named was never written; instead (2026-11-25, the review's R-563) a job's name is the runner's `JobName` (a command id, or `CodeWords`: text whose every part is a literal, so neither a title nor a template over one compiles) and a waited-on step's label is `CodeWords`; Evolu's event names are its own.
