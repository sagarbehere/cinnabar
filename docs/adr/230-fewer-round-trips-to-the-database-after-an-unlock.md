# 230. Fewer round trips to the database after an unlock

- Status: accepted (by owner, 2026-11-24, in conversation: "you write the ADR to cut requests, which I'm already approving"; the points chosen under that approval are listed in *Consequences*, for the owner to change any)
- Date: 2026-11-24
- Relates to: ADR 224 (the slow unlock; its decision 3 is brought forward here)

## Context

After an unlock on the owner's iPhone, each message to Evolu's database worker arrives seconds late (ADR 224's amendments: build 2163, 1–8 s a message, in whole seconds), for up to half a minute. The cause is still being found (ADR 224: a sysdiagnose during a stall is next). Whatever it is, the job that runs first after an unlock, *Plan reminders as notifications are allowed now*, pays it once for every round trip it makes, and it makes them one after another:

1. this device's *Notifications* switch, then 2. its *Morning summary* switch (`plan()` in `apps/app/src/state/reminders.ts`, through `readLocal`);
3. the tasks that may remind (`reminderTasks`: the ids near now, then 4. those tasks decoded);
5. the Today view (`todayMornings`: `findView`, then 6. its tasks by day).

Six round trips at 4–8 s each is the 35–49 s "Working…" the owner sees; the reads themselves take milliseconds. Two facts make most of them avoidable:

- **This device's values** (the `_ui` table, [UI-90]'s kind: never synced) are read from the database every time on purpose: with several windows, another window's write is heard only after its lock is let go, so a copy held in memory could be stale under the lock (R-304). With one window there is no other writer: the iOS app has one window, by construction.
- **Evolu sends every query started in the same moment as one request** (`queryBatch`, a microtask batch in `Evolu.js`): reads that don't depend on each other, started together, cost one round trip.

## Decision

1. **This device's values from memory, where the app has one window.** On a host with one window (the iOS app; a host says so, as it says it has wakes), `LocalState.get` answers from a copy read once when the database opens and kept by this window's own writes (`set` updates the copy as it writes) and by Evolu's answers to the kept values' subscription (`onChange`'s rows, as now). Every other host reads the database as now (R-304): the web app, which may be open in several tabs, and for now the Mac app. `oneAtATime`'s lock is kept everywhere: it costs no database request.
2. **Reads that don't depend on each other are started together.** In the plan: the two switches together (on any host; on iOS they come from memory anyway); `reminderTasks`' and `todayMornings`' first reads together, then their second reads together. The plan's database round trips go from four to two; with decision 1, the job's from six to two.
3. **A guard:** a test counts the plan's round trips (queries started in separate moments) on the real core, and fails above two, so a later read added one after another shows.

## Sync impact

None: this device's values are never synced, and no write changes. Decision 1 changes who answers a read, not what it answers: the copy holds exactly what this window wrote and what Evolu's subscription last reported.

## Consequences

- The unlock's first job costs two round trips instead of six, so about a third of today's wait while the cause stands, and nothing measurable once it is fixed.
- B-195 (a view opened, a task added, slow by a second): its job's reads of this device's values come from memory on iOS; its write still goes to the database, and still pays a late delivery until the cause is fixed.
- Chosen under the owner's approval, for the owner to change: (a) only the iOS app answers from memory: the Mac app has one window too (`tauri.conf.json`, nothing opens another) and could, but nothing there is slow, so it stays as it is; (b) the copy is loaded once at the database's opening, not read lazily, so the first read after an unlock never goes to the database; (c) only the plan's reads are regrouped now, as it is the job measured; the refresh after showing is measured by build 2163's lines and regrouped if they show it waiting.
- The ADR 224 investigation goes on: this shortens the wait, it doesn't explain it.

## Revisit if

The cause is fixed and the database answers in milliseconds after an unlock (decision 1 then matters only to battery), or the iOS app gains a second window.
