# 233. A stuck database worker: the app reloads when it is shown again, only when nothing unsaved waits

- Status: accepted (by owner, 2026-11-25, in conversation: "Yes, let's do reload-when-safe and post an Evolu issue, explaining why and how we hit the issue and diagnosed it, how to reproduce it, and what our thoughts on fixes are"; the thresholds in decision 2 by owner's delegation, 2026-10-20, D186; amended twice, 2026-11-25: the mark at the hide, and the Mac app)
- Date: 2026-11-25
- Relates to: ADR 224 (the slow unlock: the mechanism, the Mac's repro, its decision 4, which this is), ADR 232 (the always-on lines that record each one)

## Context

ADR 224 found the slow unlock is WebKit's: after a sleep, a worker with a certain timer pending sits in a run-loop work-around and handles about one message a second (four on the iPhone) until that timer fires, 20–35 s on the phone. On the Mac (ADR 224's last notes): a worker made 15–45 s before a sleep stalls every time, an old idle one sometimes; what arms it in an old worker isn't known, so it can't be avoided; **a stuck worker terminated frees its files and its Web Lock at once, and a new one answers within 0.1 s.** The phone's stuck worker is always Evolu's database worker.

The owner's constraint (2026-11-25): no patched Evolu, and nothing that leans on how Evolu works inside, so an Evolu update can't break it ("are we reading the code and building some hack that would break when Evolu updates? That wouldn't be nice").

A reading of Evolu 8.27.2 (2026-11-25) gave four routes to a fresh database worker:

| Route | Leans on | A write not yet stored |
|---|---|---|
| The app as its own Evolu platform, re-announcing itself as the tab leader so Evolu makes a new database worker and replays its queue | public exports, but a mechanism built for another tab taking over, and a replay read in the code, not promised | kept, by that replay |
| Dispose Evolu's deps, create new ones | the same, and a lock race (B-74's alert) | lost |
| Dispose the instance, `createEvolu` again | (gives no fresh worker: the stuck one keeps the lock) | |
| **Reload the page** | **nothing of Evolu's: the browser ends every worker; the app starts as it always does** | lost, as Evolu keeps an unanswered write only in its coordinator's memory (its own warning, `Shared.js` 45–47) |

So the reload, made safe by doing it **only when no write is waiting**: the storage adapter already holds every write Evolu hasn't confirmed (`pendingWrites`' set, `packages/storage/src/evolu/adapter.ts`), so whether one waits is exact, not a guess. A reload is something the app already does (after *Join* and *Erase*); a start restores the open view (`LAST_VIEW`) and what was being typed (`takeKeptTyping`), both kept on this device.

## Decision

1. **The page shown again after a hide of 60 s or more probes the database** (the probe of ADR 223's second amendment, always on by ADR 232 decision 4), only when the database had answered before the hide (never at the first start, nor at a launch for a wake).
2. **Unanswered after 1.5 s, with no write waiting, the app reloads** (`location.reload()`, as *Join* does), at most once a showing. With a write waiting, it doesn't: the app waits out the stall, as now, and nothing is lost. The thresholds (60 s, 1.5 s) are D186's; the first logs revisit them.
3. **Logged every time, always on** (ADR 232): "Shown again after 351 s: the database didn't answer in 1.5 s; reloading" (the next start's line, ADR 232 decision 2, follows), or "…; 1 write waiting, so not reloaded: it answered after 23.1 s", or "…: it answered after 0.6 s". So each slow unlock after the launch says whether this met it, and how often a waiting write kept it from acting: the measure of whether it is enough.
4. **The adapter says how many writes wait** (`unconfirmedWrites()`, from the set it already keeps), the one reader of it; core decides from the probe's answer, the hide's length and that count (a function with its tests), the app only wires the reload.
5. **Upstream, without depending on it:** the WebKit report (the owner files it, with the one-page test case), and an issue to Evolu (the owner posts it): how we met the stall, how it was diagnosed, how to reproduce it, and our thoughts on what Evolu could offer (a supported way to replace a stuck database worker, or a dispose that ends its workers at once). If either lands, this decision is revisited; nothing here waits for them.

## Sync impact

None in what is written: a reload happens only with no write unconfirmed, so nothing written is lost or written twice; the next start opens the database and syncs as any start does. The relay sees one reconnection.

## Consequences

- When it acts, the person sees the app start again (about a second; the iPhone's time is measured by the start line after it) and is back on the view they had, with what they were typing. A screen's place within the view (a scrolled list, an open task's pane) may be lost.
- When a write waits, the stall stays, as today; decision 3's lines count how often.
- Measured on the Mac only: that ending a stuck worker frees its files and lock at once. The first reloads on the iPhone, logged with how soon the next start's database answered, confirm or refute it; if the new page's database waits on the old worker's lock, this ADR comes back.
- A false alarm (a database slow but not stuck, 1.5 s after a long hide, with nothing waiting) costs one start.

## Revisit if

- The lines show a write usually waiting at a stalled unlock: the reload rarely acts, and a way to keep what waits (Evolu's, if it offers one) comes back to the owner.
- Reloads after short hides, or often without a stall: decision 2's thresholds.
- WebKit fixes the stall, or Evolu offers a supported replacement: this is replaced or removed.

## As built

- **"Nothing waits", made exact** (2026-11-25, the build's review): Evolu's unconfirmed writes alone missed what hasn't reached Evolu yet: a command queued behind the stuck database (its first read waits, so its writes are never issued), and text typed after the showing, which has no kept copy (what was typed is kept at the hide). So the app reloads only when, besides no unconfirmed write, no job queued before the showing still waits, nothing was pressed, tapped or typed since the showing, nothing is open over the list (the view editor's draft, a rename's field, Join's typed phrase: text held only in memory), and the page is still shown; each counts as a write waiting in the line. The count is read again after the line is written: anything that came meanwhile calls the reload off ("…; reloading called off: 1 write waiting by then").
- **Decision 3's "every time"**: a showing hidden again within the 1.5 s writes nothing (the page slept; nothing was measured), and a reload ends that showing's trace (ADR 224) unwritten.
- **What the owner's logs' "1 write waiting" was** (2026-11-25, build 2258; three slow unlocks at 21:03, 21:15 and 21:29, each "1 write waiting, so not reloaded", the last with no task added). The line doesn't say which of the counts it was. Most likely, by reading the code and the logs' order: the reminders' recheck. iOS gives the window `focus` before the page is shown (the detailed logs' "The page: +0.0 focus, +0.0 focus, +0.0 shown"); the focus posts "Plan reminders as notifications are allowed now" (`recheckNotify`) before the check takes its mark at the showing, so it counts as a job queued before the showing; its first read then waited on the stuck worker (the logs' "Busy 9.0–17.1 s: Plan reminders …"). A reload would lose nothing of it: the next start plans again. The rule that decides it is the amendment proposed below. Separately, `keepTyping` wrote this device's kept text at every hide and every showing even when nothing was typed (none over none, since ADR 175): needless writes at the moments that matter here, which a stuck worker could also hold; since 2026-11-25 it writes nothing when nothing is typed and nothing of the window's is kept (ef8d0f0).

- **One probe a showing** (2026-11-26, the review's R-559): decision 1's probe is the one ADR 223's second amendment sends: each showing pings the database once (`showing-probe.ts`), the trace's first database sample and this check reading the same answer; the page's life tells a hide once and each showing how long it was hidden (`page-life.ts`), so the check keeps no time of its own. The page's one wake shell (`deviceWakes`, the same to every caller) carries the lines.

## Amendment (accepted (by owner, 2026-11-25, in conversation: "I agree with adr 233's amendment")): what counts as waiting is what a reload would lose

The check counts a job queued before the showing as waiting. But the app posts jobs of its own between the hide and the showing: the window's focus (the reminders' recheck, before the page is shown on iOS), a wake's plan, the minute. A reload loses nothing of them: the next start does each again. Counting them kept the reload from acting at every stuck unlock with reminders on.

1. **The mark is taken as the page is hidden, not as it is shown.** A job queued before the hide is the person's (a command, a key, a drop) and counts as waiting; a job queued after it was posted by the app while the page was hidden or coming back, and counts for nothing. Text typed, a press since the showing, something open, and Evolu's unconfirmed writes count as now.
2. **A test of the order iOS gives:** the window's focus, then the page shown, the database stuck, nothing of the person's waiting: the app reloads.

*Sync impact:* none; a reload as now. *Not chosen:* naming each job that a reload would lose (a flag on `post`): more exact, but a second list to keep with every new job, where the hide is one line.

*As built* (2026-11-25): the mark is taken once every listener of the hide has run, so the hide's own job (what was typed, kept) counts as the person's, whatever order `App.vue` registers them in; with nothing typed, the hide's keeping reads this device's copy in memory and writes nothing, so it settles before the page sleeps. Tested: a focus's job and a wake's plan posted while hidden, then the showing's own, with the database stuck: it reloads; a command queued before the hide, or the hide's keeping still waiting: it doesn't.

## Amendment 2 (accepted (by owner, 2026-11-25, in conversation: the review's Q149, as recommended)): the Mac app reloads too

ADR 224 reproduced the stuck worker on the Mac, where the reload freed it at once, but decision 1 ran only where the wake log is (iOS), so the Mac app waited the stall out under *Working…*.

1. **The check runs in a native app's one window** (the host's `oneWindow`: the iOS and Mac apps), whose reload ends every worker; not in a browser, where another tab may hold the same database worker.
2. **Its line goes to the diagnostic log where there is one (iOS), else to the console** (the Mac app), until the Mac has a log of its own (B-106).

*Sync impact:* none, as decision 2's.

*Not yet shown:* that the Mac app's page is reported hidden when the Mac sleeps or locks with its window in front (WebKit's visibility on macOS follows occlusion, which a lock or the display's sleep should give); with the line only on the console, a stall the check never saw leaves no record. A hand check: the Mac app open in front, its inspector's console open, the Mac locked for two minutes and unlocked: a "Shown again after … s" line on the console.

