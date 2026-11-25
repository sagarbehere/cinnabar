# 233. A stuck database worker replaced when the app is shown again, with no patch of Evolu

- Status: proposed (2026-11-25; ADR 224 decision 4, after the Mac's repro; the owner, 2026-11-25, in conversation: "prefer a fix that avoids the need for our own patched version of Evolu … our fix should work even if the Evolu maintainer decides not to modify Evolu for this")
- Date: 2026-11-25
- Relates to: ADR 224 (the slow unlock: the mechanism, the Mac's repro, decision 4), ADR 232 (the always-on probe that records each one)

## Context

ADR 224 found the slow unlock is WebKit's: after a sleep, a worker with a certain timer pending sits in a run-loop work-around and handles about one message a second (four on the iPhone) until that timer fires, 20–35 s on the phone. On the Mac (ADR 224's last notes): a worker made 15–45 s before a sleep stalls every time; an old idle one sometimes; the trigger in an old worker isn't known, so it can't be avoided; **a stuck worker terminated frees its file handles and its Web Lock at once, and a new worker answers within 0.1 s.** The phone's stuck worker is always Evolu's database worker. So the fix is to replace that worker when it is stuck.

The owner's constraint: no patched Evolu, and a fix that holds whether or not Evolu's maintainer ever changes anything. A reading of Evolu 8.27.2 (2026-11-25; file:line in the research notes kept outside the repo, its load-bearing lines checked) gives four routes:

| Route | A fresh worker | Writes in flight | Verdict |
|---|---|---|---|
| A. Reload the page | yes, all workers | **lost**: Evolu keeps an unanswered write only in the coordinator's memory (its own warning, `Shared.js` 45–47); the app's hiding save and kept typing wait in the same queue | only with a journal of our own, which would resend with new timestamps and could overwrite another device's newer change |
| B. Dispose Evolu's deps, create new ones | yes | lost, as A; and the new coordinator's one-tab lock, asked `ifAvailable`, can meet the old one not yet released (B-74's alert) | worse than A |
| B'. Dispose the instance, `createEvolu` again | no: the tenant lingers 3 s, then only posts `Dispose` to the stuck worker, which holds the database lock until its next slow turn | | no use |
| **C. The app as its own Evolu platform** | yes, the database worker alone | **kept**: Evolu replays its queue's head, same timestamps, to the new worker | **the one route that loses nothing** |

**How C works, from Evolu's own code:** the page makes the database worker when the coordinator asks (`DbWorkerInit` to the tab leader's port); the coordinator makes a new one whenever the tab leader's port changes (`tabLeaderPortStore.subscribe(initDbWorker)`, `Shared.js` 2363) and, when it reports in, replays the request at its queue's head with the same timestamps (`Shared.js` 1486–1534, 1755–1770); queries refresh and sync reconciles. On the web build the one-tab coordinator accepts one connection only, so a page can never change its port. But the pieces are exported, `createEvoluDeps`, `initSharedWorker`, `startDbWorker` and the worker protocol's types, and this repo already builds a platform from them for Node (`packages/storage/src/evolu/node.ts`, a second port to one coordinator included). A Tauri platform of the app's own does the same: its coordinator entry accepts a port per connection; it keeps each database worker it makes; to replace one it terminates the old and announces itself again on a new port. Nothing in `node_modules` changes; nothing above storage is rebuilt; no reload.

Two database workers are never open on the same files under any route: a new one takes the `evolu-leaderlock-<db>` Web Lock before opening anything (`Db.js` 169), then waits for the files' exclusive handles, up to 10 s, else refuses with `DatabaseHeldError` (`Sqlite.js` 204–232). A stuck worker not terminated only makes its successor wait.

## Decision (proposed)

1. **Route C: the app's own Evolu platform for its Tauri builds** (the iPhone's, the iPad's and the Mac's: the Mac app ran one job about 30 s after a sleep, B-106, which fits the same stall), built from Evolu's exports beside the Node platform, in storage (`packages/storage/src/evolu/`). The web build keeps `@evolu/web`'s as it is. It takes over the glue `@evolu/web` gives Tauri today, the reload on `UnsupportedDbVersionError` and the storage check, each with its test.
2. **When to replace:** on the page shown again after a hide of 60 s or more, if the database worker had answered before the hide (never at the first start or at a launch for a wake), the probe (ADR 223's second amendment, ADR 232 decision 4) asks it; **unanswered after 1.5 s while the page's own timer ran on time, it is replaced**: terminated, a new one announced. At most once a showing. A false alarm costs a worker's start (under 0.1 s on the Mac) and a replay, never data.
3. **Logged every time, always on** (ADR 232): "Shown again: the database worker didn't answer in 1.5 s (hidden 351 s); replaced: the new one answered after 0.08 s, 2 requests replayed", or "…: it answered after 0.6 s; not replaced". So each slow unlock after the launch, the owner's or a user's, says whether this fix met it and how well.
4. **The WebKit report** (the owner files it, with the one-page test case kept outside the repo): a fix in WebKit makes decision 2 never fire; the code stays until then, as its line will show.
5. **Nothing asked of Evolu.** If its maintainer adds a way to replace a database worker, or fixes the one-tab coordinator's single connection, this platform can move to it; it doesn't depend on it.

## Built as

1. **A spike first, in the repo's tests (WebKit through Playwright, the built app):** the platform behind a switch; a write sent, the database worker terminated before it answers, a new one announced: the write arrives once, nothing lost, queries refresh; then the same with sync on two replicas (`tests/sync`). If Evolu's replay doesn't behave as its code reads, this ADR returns to the owner before anything else is built.
2. The platform in the Tauri builds; the glue's tests.
3. The probe's decision and its line (decision 2, 3), unit-tested with a stuck worker the test controls.
4. On the iPhone: a TestFlight build; the owner's slow unlocks read from *Diagnostics*.

## Sync impact

None in what is written: the replayed request keeps its timestamps, so it writes what it would have written. The socket stays open; sync runs one extra reconcile round after a replacement. A two-replica test of the real sequence (built-as step 1) before the claim is relied on.

## Consequences

- The app speaks two of Evolu's internal worker messages (`AnnounceTabLeader`, `DbWorkerInit`): exported types, not a documented contract. Each Evolu upgrade runs built-as step 1's test, which fails if the protocol moved.
- It doesn't help if the coordinator itself stalls (about 10 s in build 2156, once).
- Rarely, a replayed write that was in fact stored before the old worker was terminated could show a failed-write error; to be seen in the spike.
- Measured on the Mac only: that `terminate()` frees a stuck worker's files and lock at once. The iPhone's first replacements, logged, confirm or refute it.

## Revisit if

- The spike shows Evolu's replay loses or doubles a write: route A with a journal comes back to the owner, with its overwrite risk stated.
- Replacements fire after short hides or often without a slow unlock: decision 2's thresholds.
- WebKit fixes the work-around's stall: the replacement is removed once its line hasn't fired for a month of builds.
