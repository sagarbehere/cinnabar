# 224. A wake's slow database: find which hop waits, then fix it there

- Status: accepted (by owner, 2026-11-23, in conversation: "Go ahead and build that diagnostic version and push it. We need to get to the bottom of this. Think what else might be useful to log"; decision 1 as widened then, so one build records everything a slow unlock could hang on); rewritten 2026-11-23 after build 2125's `shown` lines (the OS's calls, its first hypothesis, were not it)
- Date: 2026-11-23
- Amends: ADR 223 (a third measure beside its second amendment's probe)

## Context

On the owner's iPhone, unlocking after a few minutes with Cinnabar on screen often shows "Working…" for many seconds ([UI-92]); taps wait behind it. What the measures have shown:

- Build 2090 (ADR 223's first amendment): the first job after an unlock, planning reminders, took 12.1 s: two reads of this device's values, about 5 s each, and 2.0 s for three other reads. No call to iOS was slow, so this ADR's first form (taking the OS's calls out of the queue) treated the wrong thing.
- Build 2125 (the second amendment's probe), 21:52: "Shown again: the database answered after 4.0 s (run after 4.0 s; the page paused 0.0 s at most); Evolu meanwhile: transportReplaced", then "Busy 15.1 s: Plan reminders … (this device's values 15.0 s ×2)".

- The same build, 22:16, longer: "Shown again: the database answered after 7.0 s (run after 7.0 s; the page paused 0.0 s at most); Evolu meanwhile: transportReplaced, transportOpen, requestCreateSyncMessages", then "Busy 28.1 s: Plan reminders … (this device's values 23.0 s ×2, the database 5.0 s ×3)".

Read by the second amendment's rule 3: the database worker ran the probe 4 s after the page sent it, the page itself not paused. The one Evolu event between, `transportReplaced` by its "Sleep" rule (Evolu's `Shared.js`, a liveness check at least 5 s late), says the worker's own timers were suspended: iOS resumed the page and the workers separately. The two reads of this device's values are plain primary-key reads of the local `_ui` table, through the same queue; 15 s for two, after the worker was awake, is not SQLite.

A read of Evolu 8.27.2's code (2026-11-23) on what holds a query:
- A query makes four MessagePort hops: the page to Evolu's coordinating worker (on iOS a plain Worker standing in for a SharedWorker, `@evolu/web`'s `Worker.js`), that worker to the database worker and back (`@evolu/common`'s `Shared.js`, one queue, one request at a time), the database worker running each synchronously (`Db.js`).
- Sync's work is cheap and announced: making a sync message is one SQL call; applying one is bounded by the frame and yields between frames; every step logs an event (`transportOpen`, `requestCreateSyncMessages`, `requestApplySyncMessage`). None was logged in the probe's 4 s, so the queue wasn't held by sync then.
- Nothing on a query's path waits a fixed time; the OPFS pool's retries run only when a database worker opens it (which logs `leaderAcquired`, not seen).
- WebKit delivers a MessagePort's messages through its Network Process, an asynchronous round trip even between threads of one process (`WebMessagePortChannelProvider.cpp`'s `takeAllMessagesForPort`); a plain `Worker.postMessage` and the page's timers don't. The Network Process is suspended with the app while the phone is locked and resumed on its own; it also carries the WebSocket and OPFS.

**Every wait is a whole number of seconds**: 4.0, 7.0, 15.0, 23.0, 5.0, 1.0, 1.0 and build 2090's 5 s and 2.0 s. Lines printed to a tenth would land on .0 by chance about one time in ten; nine of nine is not chance. Something releases these requests at one-second steps. Evolu has no timer on a query's path on the web (its `setTimeout(0)` hops, `common/Worker.js`'s `scheduleWorkerTask`, are its in-memory ports', for React Native and tests; its liveness check runs every 5 s), so the step is WebKit's: a context it treats as in the background has its timers aligned to whole seconds, and a resumed worker woken only by such a timer, not by the message posted to it, would wait to the next second, again for each hop.

The most likely cause (moderate confidence): **after an unlock, each MessagePort hop waits on WebKit's Network Process**, so every query costs seconds until it has caught up, whatever the query. It fits the page not paused, trivial reads slow one after another (the cost is per hop, not per statement) and the randomness (how long iOS kept the process suspended). It fits less well the probe's quick way back (run at 4.0 s, answered at 4.0 s) while later reads stayed slow: the stall would have to come and go, or grow once the WebSocket reconnected.

## Decision (proposed)

1. **Record the first 30 seconds after the page is shown again, every hop on its own, in one build** (iOS only, in *Diagnostics*, off before the launch as ADR 208 decision 13 says), so this is the last measure before the fix (the owner: "let's not overlook anything else that obviously needs to be logged"). From the moment the page is shown until 30 s later, or until every probe has answered within 100 ms for 2 s:
   - **each hop, sampled every 0.3 s:** the database probe (the second amendment's `ping`: until the worker ran it, and back); a test worker's own `postMessage` there and back, with the instant the worker received it; an echo through a `MessageChannel` port to that worker; a `setTimeout(0)` inside that worker; and in the page itself, a `setTimeout(0)` and an echo through a port to itself;
   - **Evolu's events with their times**, each named with when it came, from the moment shown;
   - **the page's life:** how long it was hidden, and when it was shown and hidden (the page's own owner of those), its focus and the network's online state changed; the wall clock against the monotonic one (`Date.now()` against `performance.now()`), whose drift says a clock stepped;
   - **the device, read natively when shown:** Low Power Mode, the thermal state, and whether iOS's data protection still holds files (`isProtectedDataAvailable`), as storage waiting on a file locked until the device unlocks would wait in steps;
   - **the slow jobs:** a Busy line names Evolu's events during its job too.
   Written to the log ([UI-113]) when any hop took a second or more: a summary line, then a line per hop with its slowest samples, each with when it was sent and how long it took, to the millisecond, so whole-second steps show as such.
2. **Then the fix where the time is:**
   - WebKit's port delivery: Evolu's one-tab path without MessageChannels (the page to the worker by `postMessage`, the database worker nested in it, or the two as one), asked of Evolu upstream with the measured lines; Cinnabar carries a patch only with the owner's yes.
   - Evolu's queue after all: the work the events name, made smaller or reads given their turn, also Evolu's.
   - Neither: what the per-read times show.
3. **Not now:** holding this device's values in memory so the reminders' job reads none after an unlock (they change only through `localState.onChange`). It would shorten this one job, not the cause, which every other read after an unlock also meets; the owner asked for the cause. Revisit if the cause is WebKit's and upstream can't change it soon.

## Sync impact

None: diagnostics only; nothing written, synced or read from other devices changes.

## Consequences

- One diagnostics build, then the decision 2 branch its lines pick, written as an amendment here.
- Taps still wait behind a slow job until then ([CMD-47]).

## Revisit if

The echoes are quick and the stamped reads run late with Evolu's sync events between them: the cause is Evolu's queue, and decision 2's second branch applies.

## Amendment (2026-11-23): the hop that waits is the database's queue; what holds it, not yet known

Accepted (by owner, 2026-11-23, in conversation: "Do it before [ADR 228]. If we can reproduce and debug on mac, that is ideal"). Build 2146's lines, from the owner's iPhone at 23:11 after the page was hidden 211 s, read for what they show and what they don't. No branch of decision 2 is chosen yet, and nothing goes upstream, until the slow unlock is reproduced and measured (the owner: "I don't want to tell them it's a bug until we can consistently reproduce and measure it").

What the lines show:
- **Every hop but the database was fast from the first sample:** a worker's `postMessage`, its `MessageChannel` port, its `setTimeout(0)`, and the page's own timer and port, 97 samples each over 30 s, the worst 37 ms. WebKit's port delivery and timers, the Context's most likely cause, are ruled out, and with them decision 2's first branch.
- **The database probe waited before it ran, then answered at once:** sent at +0.0, run 7,013 ms later, answered 2 ms after; sent at +7.2, run 15,886 ms later; sent at +23.1, no answer by +30. Evolu runs the database's requests one at a time, in order (`Shared.js`'s `runQueue`), so the probe waited behind other requests or behind a database worker that wasn't running them.
- **The job:** "Busy 32.1 s: Plan reminders" spent 27.0 s on two reads of this device's values and 5.0 s on three database reads.

What they don't show:
- **How long each request took inside the database worker.** Evolu's events are stamped when the coordinating worker logs them, not when the database worker starts or ends a request; `requestCreateSyncMessages` (+0.8) and `sendProtocolMessage` (+15.0) bound the sync message's wait and work together, not its work.
- **Whether the database's file is slow after an unlock.** The probe is a one-row `SELECT` with no table: it reads no page of the file, so its 2 ms says nothing about reading pages. A request that reads pages (sync's fingerprints over every stored change, the job's reads) could be slow because each page read is slow after the resume (OPFS in WebKit; the encrypting VFS, which decrypts each page), not because of what it computes.
- **The first 7.0 s,** before Evolu logged anything; **the second probe's wait from +15.0 to +23.1,** though it was queued before the apply; and **why several waits land on whole seconds** (7.0, 27.0, 5.0).

So three explanations remain, each Evolu's, WebKit's or ours: sync's work costly as written (Evolu's); every page read slow for a while after an unlock (WebKit's storage, or the VFS); or requests of Cinnabar's own filling the queue. The Context's "sync's work is cheap" was read from the code, never measured, and doesn't hold as a premise either way.

**Decision: reproduce and measure, then decide.**

1. **Reproduce on the Mac:** an account the size of the owner's (`npm run large-export`'s 10,000 tasks), in WebKit and in Chromium, the relay holding a few minutes of another device's changes, the page hidden and shown again; time, inside the database worker, each request's kind, when it was queued, started and ended, and `EXPLAIN QUERY PLAN` for sync's statements. Several runs, so "consistently" is a count.
2. **If the Mac doesn't reproduce it, widen the phone's trace** (*Diagnostics*, iOS only, off at the launch as decision 1 says): the same per-request times from the database worker, and a second probe that reads one page of a real table, so a slow file shows apart from a long queue.
3. **Then the fix where those numbers put the time,** written as a further amendment: Evolu's (upstream, with the reproduction; a patch carried here only with the owner's yes), WebKit's (reported with the reproduction; ours then is to work around it), or ours. Decision 3 (this device's values in memory) stays deferred until then.

**Step 1's first run (2026-11-23, the Mac, not reproduced).** The built web app in Playwright's WebKit, 10,000 tasks imported and synced through the test relay, Chromium joined as the other device; WebKit's connection cut for 15 s and restored, once with nothing changed elsewhere and once after 20 tasks made on the other device; Evolu's queue instrumented for the run only (each request's kind, its wait, its run, what was behind it; not committed). Making the sync message ran 2–17 ms, applying one at most 132 ms (the first upload's frames), every wait in the queue under 0.4 s, a read through core at most 0.67 s. So on the Mac, at this size and this history (an import: one change per field), sync's work is cheap and nothing holds the queue. What the run could not recreate, and so remains: iOS suspending the page, its workers and WebKit's processes for minutes and resuming them; the database's pages dropped from memory meanwhile; the account's real history (months of edits, not one import); the phone's processor; the app's web view and Evolu's plain-worker fallback instead of Playwright's WebKit and the SharedWorker.

**The account's size rules out sync's cost** (the owner, 2026-11-23: about 50 tasks, a week in use). What took seconds on the phone is milliseconds of work at that size, so the time went into something the resume slowed, not into the work: the requests ahead of the probe touch the database's file and the probe doesn't, which points (a hypothesis) at the file's reads, writes and flushes after a resume. Next, as the owner chose ("Yes and yes"): the real app on the iOS Simulator, sent to the background for minutes, with Evolu instrumented for the run (each request's wait and run, its file operations, the file pool's retries); if the Simulator doesn't reproduce it, a phone build with the same timing, Evolu patched for diagnostics only (the owner's yes), off at the launch as decision 1 says.

**The Simulator's run (2026-11-23, not reproduced).** The iOS app on the Simulator (iPhone 18 Pro, iOS 27.2), no sync, sent to the background for 215 s and brought back, Evolu instrumented for the run (not committed). Shown again, every read ran in 0–3 ms and none waited. One thing seen: the write the app makes as it is hidden ("Keep what is typed") was frozen by iOS inside a file write of the database worker for the whole 213 s, and finished the instant the app came back. On the phone that write would be the queue's first request at an unlock; whether finishing it takes the 7 s with no Evolu event there is a hypothesis the Simulator can't test (its file storage is the Mac's, which iOS doesn't suspend), nor could the run show sync's part (no sync). So the phone build: each request in the database's queue timed (queued, run, its file operations) from the page hidden to 30 s after it is shown, with the request in flight as it was hidden.

**The phone build's measure, as built** (D184 for how Evolu is changed):
- **Each request in the database's queue,** from Evolu's coordinating worker: its kind (a read, a write, making or applying a sync message), when it was queued, sent to the database worker and answered; and from the database worker: when it started and ended, how many file operations it made (each sync access handle's `read`, `write`, `flush`, `truncate`, `getSize`), their total time and the slowest; and each retry of the file pool's opening, with its delay. Each reported through Evolu's own debug log (which reaches the page on iOS), with the worker's own times, so a page frozen meanwhile can't shift them.
- **Written with the trace** (the same rule: when any hop took a second or more), one line more: the requests answered after the page was hidden, the slowest twelve by wait and run, each with when it was queued (negative: before it was shown again, so the one in flight as it was hidden shows as such), how long it waited and ran, and its file time: "The database's requests: 41 from hidden to the end; slow: −211.4 a write waited 0 ms, ran 7,013 ms (files 7,010 ms in 23, slowest a write 7,008 ms), +0.8 making a sync message waited 6,213 ms, ran 8,012 ms (files 12 ms in 40) …", and the file pool's retries, when there were any.
- **Only in the iOS build:** the change is made when Tauri builds for iOS and in no other build; it goes with *Diagnostics* at the launch (decision 1).

**Build 2156's lines (2026-11-24, the owner's iPhone, hidden 533.5 s, then again 2.9 s).** No request read or wrote the database's file ("files 0 ms in 0" throughout), and every request the database worker received it answered within milliseconds (the probe's SQL 3 ms, sync's steps 3–8 ms): the file hypothesis is refuted. The time is in delivering messages to Evolu's workers: the probe sent at +0.0 reached the coordinating worker's queue at +10.0, was sent on at once, and the database worker ran it at +17.016 (answered +17.019): 10 s from the page to the coordinator, 7 s from the coordinator to the database worker. After the second showing, one read took 7,955 ms from sent to answered with no file work, and the requests behind it waited 4–17 s, then ran in milliseconds. Whole seconds again (10.0, 7.0, 17.0, 4.0). The test worker's hops stayed fast throughout (worst 18 ms), so delivery is slow to Evolu's workers, not to every worker. Two differences to tell apart: Evolu's workers are as old as the page and were frozen with it, the test worker is made at the first trace; and the database worker is reached through a port passed between workers, the test worker through the page's own. The 1.0 s write of B-195 is likely the same delay. Proposed next measure, for the owner: the database worker's receipt of each request written in the line; a second test worker made at the start; and two test workers joined by a port passed between them, as Evolu's are; and the requests line beside every Busy line.

**The next build, every stage measured (accepted, the owner, 2026-11-24: "Yes build it", and that it be comprehensive so no further build is needed for want of a measure).** A request after an unlock passes these stages; each has its measure, so whichever is slow shows by name:

| Stage | What could hold it | Its measure |
|---|---|---|
| 1. The page's own thread runs the call | the page frozen or busy | the page's pause (as now) |
| 2. The page's message to the coordinating worker | delivery to that worker | every Evolu message through a port or the one-tab worker's own stamped as posted (`wrap` in `@evolu/web`'s `Worker.js`) and timed as its handler runs, by its type and the context receiving it |
| 3. The coordinator's thread takes it | that worker frozen, or its timers held | its event loop: a 250 ms tick, each gap of 0.4 s or more (first 0.75 s; lowered below) |
| 4. The coordinator's queue | requests ahead | waited (as now) |
| 5. The message to the database worker | delivery between workers through a passed port | as 2 (its type: `Request`), and the database worker's receipt beside the queue's send |
| 6. The database worker runs it | its thread, SQLite, the file | its event loop as 3; its run; its file operations and the pool's retries (as now) |
| 7. The answer back to the coordinator, then to the page | delivery, as 2 and 5 | as 2 (`OnQueuedResponse`, `OnPatchesByQuery`), and the answer's receipt stamped as it arrives, before it is handled |
| 8. Workers in general after a freeze | a worker's age, or its route | test workers: one made at each trace (fresh), one made at the start (aged with Evolu's), and two made at the start joined by a port passed between them (Evolu's route), each with its message, port and timer |

Written in the trace (when any hop took a second or more, as now), and beside every Busy line for that job's span (B-195): the requests (each with every stage's time), Evolu's slow deliveries (each with its type, receiver and time), and each Evolu worker's longest event-loop gaps. Every inserted name is checked as now; the stamp is a property added to Evolu's own message objects, which its receivers read by `type` only.

As built, one change from the table, after the owner asked whether the diagnostics could be slowing the unlocks (2026-11-24): the slowness predates them (build 2080, with only the jobs timed, logged 15.1 s), but since build 2125 Evolu's workers post every debug event to the page, and build 2156 posted three more entries per request, all through the delivery path the time is lost in. So each context now records into its own ring, in memory, and posts nothing while it works; the page asks every worker for its ring on a broadcast channel only when it writes a slow line, waits up to 15 s, and names a worker that didn't answer. Evolu's own debug events stay (they name sync's steps); they are the one steady traffic left.

And lower thresholds (the owner, 2026-11-24: "Should I be worried that this build will not have diagnostics for something that is slow, but faster than what we've experienced so far?"): the trace is written when any hop took 0.3 s or more (was 1 s), a job of 0.4 s or more is written with its stages' lines whether or not it showed "Working…" (which waits 1 s), and a thread's gap is recorded from 0.4 s (was 0.75 s). A noticeable delay short of a second is the same cause, milder; the cost is log space only (a slow job writes five lines of the 200 kept).
