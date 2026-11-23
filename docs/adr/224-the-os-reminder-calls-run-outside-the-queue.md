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

## Amendment (2026-11-23): the hop that waits is Evolu's queue; decision 2's second branch

Proposed (2026-11-23), for the owner. Build 2146's lines, from the owner's iPhone at 23:11 after the page was hidden 211 s:

- **Every hop but the database was fast from the first sample:** a worker's `postMessage`, its `MessageChannel` port, its `setTimeout(0)`, and the page's own timer and port, 97 samples each over 30 s, the worst 37 ms. WebKit's port delivery and its timers are not it: decision 2's first branch is ruled out, and so is the Context's most likely cause.
- **The database probe ran late and then answered at once:** sent at +0.0, run 7,013 ms later, answered 2 ms after that; sent at +7.2, run after 15,886 ms; sent at +23.1, no answer by +30. The probe is a one-row `SELECT` with no table, so SQLite, the database worker and its file were quick whenever the probe reached them (data protection held no file: "protected data available"). The time is spent before the database worker takes the request: in Evolu's queue, which runs its requests one at a time and in order (`Shared.js`'s `runQueue`, `queue.shift()` after each answer).
- **What held the queue was sync's work, not reads:** `transportReplaced` (+0.0), `transportOpen` and `requestCreateSyncMessages` (+0.8), then nothing until `sendProtocolMessage` (+15.0): making the sync message for the reopened connection was in the queue for about 14 s. `requestApplySyncMessage` (+15.3) was queued after the second probe and before the third, which still had no answer 7 s later. The Context's "sync's work is cheap" was read from the code, never measured; on this account, on this phone, it isn't. A likely reason, still to be measured: making a sync message computes fingerprints over every stored timestamp (`createProtocolMessageForSync`), and the web's encrypting VFS decrypts each page SQLite reads, so the work grows with the account's history.
- **Not explained yet:** the first 7.0 s, before `requestCreateSyncMessages` was logged, with no Evolu event (perhaps a sync request in flight when the phone was locked, finished on resume); the second probe's wait from +15.0, when the sync message was sent, to +23.1, though it was queued before the apply (a second sync request Evolu doesn't log, `Shared.js` makes one after queued writes, or the job's reads being slow after all); and why the first wait and the job's (27.0 s, 5.0 s) land on whole seconds. The next measure has to settle all three, so it times each queued request, not only sync's.
- **The job:** "Busy 32.1 s: Plan reminders" spent 27.0 s on its two reads of this device's values and 5.0 s on three database reads: plain reads, waiting their turn behind sync's work.

**Decision 2's second branch, then: Evolu's queue.**

1. **Measure sync's two steps off the phone first:** on the Mac, an account the size of the owner's (`npm run large-export`'s 10,000 tasks, and their history), in WebKit and in Chromium, the time Evolu's database worker spends making a sync message and applying one after the relay has 3 minutes of another device's changes, and `EXPLAIN QUERY PLAN` for their statements; and on the phone, if the Mac doesn't show it, *Diagnostics*' trace widened to each queued request's kind, when it was queued, run and answered. Numbers to the millisecond, so the cost is known per step and per stored change.
2. **The fix is Evolu's, asked upstream with those numbers and build 2146's lines:** a read never waits behind a whole sync step. Either sync's work runs in slices with the queue's other requests let through between them (as applying a message already yields between frames, but inside one queued request), or reads go ahead of sync's work in the queue (they don't depend on it: a read answers from what is stored, and the query refresh after a sync step answers again). Which one is Evolu's call; ours is the measurement and the request. Cinnabar carries a patch to Evolu only with the owner's yes (as decision 2 says).
3. **Until then, nothing routed around in Cinnabar.** Decision 3 stands: holding this device's values in memory would take 27 of this job's 32 s away, but every other read, and every tap's write, after an unlock still waits behind sync; the owner asked for the cause.

Open for the owner: whether to carry Evolu's fix as a patch here once it is written, before upstream releases it; and, if upstream can't change it soon, whether decision 3's in-memory values come forward as the stopgap they are.
