# How work is done

This file is the process as it is today (ADR 134 decision 6). It supersedes the process ADRs listed at the end. A change to the process edits this file, with the owner's yes and a measured failure it fixes; ADRs are for product and architecture decisions.

## A session

- **Start:** `git pull`; read `CLAUDE.md`, `docs/progress.md`, `docs/architecture.md`, `docs/lessons.md`; then the spec files and ADRs for the task. `npm run test:report` shows the tests' health.
- **End:** a full run has passed on the session's last commit that changed more than `docs/`; everything is pushed; `docs/progress.md` says where things stand (under its budget: rewrite it, don't append).
- **Two machines**, the Mac (`~/experiments/cinnabar`; the macOS app, signed with `APPLE_SIGNING_IDENTITY='Cinnabar Local Signing'` so the Keychain stops asking after each build, ADR 154; the visual snapshots) and the VPS (`~/cinnabar`; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1`), both on `main`. Pull first, push at the end of each unit.

## A unit of work

One finding, one feature, or one fix with its guard. Commit as often as the work suggests; push at the end of the unit, after its review.

1. **Spec first** for a behaviour change (`docs/spec/*`, with its `[AREA-NN]` ID), in the same commit as the code. A code change with no spec change says `no-spec-change: <reason>` in its message (the `commit-msg` hook checks it).
2. **An ADR first** for a decision: `proposed` and shown to the owner; `accepted (by owner, <date>, in conversation)` only when the conversation settled every point.
3. **Owner first:** find the concept in `docs/architecture.md` §1 and in the code; extend its owner or build it before using it.
4. **The sweep**, for a unit that fixes a bug class, builds or changes an owner, or changes a contract (lessons 1–3). Its commit message carries:
   ```
   Sweep: <the class, in a few words>
   - searched: <each command run, every form of the idea>   before: <n>   after: <n>
   - guard: <the check that now fails on a new instance, or "judgement: <the reviewer item>">
   ```
   A contract change moves every layer and caller in the same unit, or changes the type so old callers don't compile.
5. **Tests** name the spec IDs they cover (`it('[DROP-04] …')`), at the layer that owns the rule; a bug fix's test fails with the fix reverted (lesson 9).
6. **Before each commit:** `npm run verify:fast`. The `pre-commit` hook refuses a tree it hasn't passed on. It runs the checks (types, lint, `arch:check`, spec and docs checks), every unit test, and the end-to-end tests the change affects in Chromium, chosen from the recorded coverage map (`scripts/test-impact/choose.ts`); when that would be the whole suite it leaves the end-to-end tests to the full run. It runs the visual snapshots when a story can see the change, comparing the stories of each changed component strictly (`strictStories`; `npm run visual -- --update` does the same). Only the docs and spec checks run when only docs changed (`arch:spec` too when a spec file changed). It skips files whose content its last pass against the same map already tested, and says what it chose and why. How the chooser maps a change: lines through the coverage map; a file a spec loads in Node runs that spec; removed shown text runs the specs that mention it as a whole word; an unknown path runs everything. An updated snapshot needs a `visual-change: <what and why>` line in the commit message.
7. **Review**, then push (below).
8. **After about every 6 units that changed product code** (at once after a risky one: start-up, sync, the queue, behaviour only end-to-end tests cover), and before the session ends: `npm run verify:commit` in the background (the full `npm run verify` in `~/cinnabar-verify`; it records the coverage map when 10 commits old, ADR 161). Its end-to-end tests run against the built app (`E2E_BUILT`, `tests/e2e/support/server.ts`): about 30% faster than the dev server, and under the web build's exact policy (the owner, 2026-10-19, after timing four ways: 8 workers starved WebKit). A deploy waits for a full run only when the change touches the service worker or the policy. A failure, an ESCAPE (a failing test the chooser didn't pick: fix `choose.ts`, with a test) or a FLAKY line is reported at once and fixed next. Docs-only commits skip it. Each tier first checks that Playwright's browsers launch (a failure is a `browsers` step, not escapes); a test that failed in 0 ms never started and is neither an escape nor flaky; the full run names Vitest or Playwright processes already running when it started. There is no total time budget: tests that got slower are reported (SLOWER), with WebKit's own faults beside them and the traces of SLOWER WebKit tests kept. The snapshot run is parallel.

## Review before a push

Every unit that changes product code (`isCode`, `scripts/lib/paths.ts`) is reviewed before it is pushed; the `pre-push` hook refuses the push unless a review is recorded for exactly the unpushed diff (remote to `HEAD`), or for a commit in it after which no commit changes product code. How to run it, and the reviewer's checklist: `docs/reviews/commit-review.md`.

- **Model:** a fresh-context subagent on `sonnet`; on `opus` when the commits it reads have a `Sweep:` block.
- **A first pass reads the whole unpushed range. A follow-up pass** (only after a blocker or should-fix was fixed in code) reads the previous findings and the commits since the last pass, not the ones already reviewed; it is on `opus` only when those new commits have a `Sweep:` block. **Every pass reruns the sweep across the repo.**
- **A finding is fixed in the unit, or deferred.** A should-fix fixed after the review by a commit that changes no product code says so in that commit's message: `review-fixed: <F-id>`; a blocker always gets a new pass. A finding is otherwise deferred to `docs/backlog.md` with a `review-deferred: <F-id> — B-nn: <reason>` line in a commit message of the range. Disagreeing is allowed the same way (`review-deferred: F2 — not a problem because …`).
- **Record every pass:** `npm run -s review:record -- <result.json>`; it refuses a result whose `head` isn't `HEAD`, so start the reviewer after the commit. The author never edits a result.
- **Merges between the machines** carry reviewed work; a conflict resolution is part of the next push's diff, so the next review sees it.

## The checks

| Check | What it holds | Where |
|---|---|---|
| Types | every package, app, script and test (`tsc`, TS 7) | `npm run typecheck` |
| ESLint | size limits (400 lines per `.ts`, 500 per `.vue`, 60 per function, 4 parameters, complexity 15, depth 4), `no-floating-promises` (full run), `method-signature-style: property` (a method's parameters are checked both ways, ADR 138), no empty `catch`, no `console` in product code, no `document`/`window` in app state | `eslint.arch.config.js` |
| stylelint | colours, fonts, radii, sizes, shadows and layers only from `packages/ui/tokens.css` | `stylelint.arch.config.js` |
| dependency-cruiser | the layer imports | `.dependency-cruiser.arch.mjs` |
| Ownership signatures | a concept's pattern only in its owner | `scripts/arch/*signatures.ts` |
| jscpd, knip | duplicated lines; unused files and exports | `scripts/arch/collect.ts`, `knip.jsonc` |
| spec:check | every spec ID of an earlier phase has a test; spec and code change together | `scripts/spec-check.ts` |
| docs:check | generated docs current; ADR back-links; paths the docs name exist; the reading set within budget | `scripts/docs-links.ts` |

`arch:check` compares counts per rule and file with `scripts/arch/baseline.json`. A count may only fall: after a fix, `npm run arch:ratchet` and commit the lower baseline. A new file meets every rule. Raising a count needs an ADR the owner accepted that names the rule (`npm run arch:check -- --raise <rule> --adr <NNN>`). A size limit is met by splitting code, never by compressing it. verify:fast's `arch:check` leaves out the type-aware `no-floating-promises` (the full run checks it), keeping the baseline's counts for it. When a count falls, the ratchet names each spec ID that is no longer tested only end to end: read those tests against their rules. A merge conflict in the baseline: take either side, then `npm run arch:ratchet` (if the other side recorded a raise in `scripts/arch/raises.json`, take its side). A rule that gives a worse result in one case gets a reasoned local exception (`docs/architecture.md` §7); three exceptions to one rule mean the rule should change.

## Hooks and guards

- `pre-commit`: types, lint and stylelint on staged files, `spec:check`, `docs:check`, and the `verify:fast` pass (`scripts/commit-gate.ts`). `commit-msg`: spec and code together. `pre-push`: the review (`scripts/review/check.ts`). Never `--no-verify`.
- The agent's `PreToolUse` hook (`scripts/review/guard.mjs`): no skipped or removed git hooks here, no hand edit of the baseline, no test tool started beside a full run, no `\b` in a `grep -E`. Its `Stop` hook runs `spec:check` and `docs:check`.
- Every test file is type-checked (a `.ts` file under `tests/` that no project includes fails `scripts/lib/paths.test.ts`), and a test name's straight apostrophe is named before the type checker runs.
- The full run holds a lock; `verify:fast`, another full run and every npm script that starts a test tool wait for it (`scripts/test-impact/tier-lock.ts`). Don't load the machine during one.

## The periodic review

The whole-repo architecture review (`docs/reviews/prompt.md`, the strongest model, five read-only reviewers) runs at every phase exit, and every 7 days of active work once the last review's findings are all done. It reads `docs/backlog.md` first. Its findings are fixed in its order of work, each a unit with its sweep; until they are done, no new periodic review.

## The relay on the VPS (this deployment)

How to run, update and debug the sync relay that serves the owner's devices (ADR 135). The generic how-to and checks are `infra/relay/README.md`.
- **Access:** `ssh sagar@100.80.38.113` (the tailnet; key login). `sudo` asks for the owner's password, so a session can't run it: it prepares the step and the owner runs `ssh -t sagar@100.80.38.113 'sudo …'`. `sagar` reads the services' logs without `sudo` (it is in `systemd-journal`).
- **What runs:** `cinnabar-relay.service` (user `cinnabar-relay`, `127.0.0.1:4000`, data `/var/lib/cinnabar-relay`, settings `/etc/cinnabar-relay/env`) and `cinnabar-tunnel.service` (user `cinnabar-tunnel`, the locally managed tunnel `cinnabar`, id in `/etc/cinnabar-tunnel/id`, config `/etc/cinnabar-tunnel/config.yml`, credentials root-only). Public address `wss://sync.cinnabar.app`; the domain `cinnabar.app` is on Cloudflare's free plan, in the account that also holds `hermes`'s own tunnel `hermes-webui`. The staged copy is `~sagar/cinnabar-relay`.
- **First looks:** `systemctl status cinnabar-relay cinnabar-tunnel`; `journalctl -u cinnabar-relay -u cinnabar-tunnel -n 50`; from the Mac, a WebSocket to `wss://sync.cinnabar.app?ownerId=x` should get 400 and an unlisted owner 401 (`infra/relay/README.md`, Checks).
- **Known faults:** a client refused with 401: its owner id isn't in `CINNABAR_RELAY_OWNERS` (then `sudo systemctl restart cinnabar-relay`). The relay stopped after five failed starts: a setting doesn't read, the log names it. 1033 or 530 from Cloudflare: the tunnel isn't connected (`cinnabar-tunnel`'s log; `cloudflared tunnel list` needs a fresh `cloudflared tunnel login` as `sagar`, whose certificate is removed afterwards). `install.sh` refusing the staging: something there is group-writable or not `sagar`'s (rerun `stage.sh`). A client that connects but never syncs: the app's and the relay's `@evolu/common` differ (the test in `tests/integration/relay-settings.test.ts`).
- **Update:** the README's three commands (rsync, `stage.sh`, then `install.sh` by the owner); the tunnel's script is `tunnel.sh`.

## The web app on Cloudflare Pages (this deployment)

How the owner's web app is served (ADR 147); the generic how-to is `infra/web/README.md`.
- **Where:** the Pages project `cinnabar`, in the Cloudflare account that holds the `cinnabar.app` zone (and the relay's tunnel); custom domain `app.cinnabar.app`. Its origin never changes ([SYNC-14]).
- **Deploys:** only by the owner, from the Mac, after the unit's push: `npm run deploy:web -- --project cinnabar --relay wss://sync.cinnabar.app` (it warns if the build speaks another Evolu protocol than the relay, ADR 153; Wrangler signed in with `npx wrangler@4.147.0 login`). A session prepares the step and gives it to the owner.
- **First looks:** the checks in `infra/web/README.md`; Pages' dashboard lists each deployment with its commit.
- **Keep the zone's RUM off** (*Speed* → *Real User Measurements*): it injected Cloudflare's analytics beacon into the page, which the policy refuses (2026-10-19). With a browser's headers, `curl -s -H 'Accept: text/html' -A Mozilla https://app.cinnabar.app/ | grep cloudflareinsights` finds nothing.

## The chaos tests (ADR 156)

`npm run test:chaos`, by hand, on the Mac: the core chaos test long (twelve fixed seeds and one new one) and the browser chaos test (the built web app in WebKit and Chromium, cut off and reconnected at random while keys edit both; 3 minutes, `CHAOS_MINUTES` to change it). Run it at a phase exit, before and after an Evolu upgrade, and after a change to the sync code (`packages/storage/src/evolu/`, `apps/app/src/storage.ts`, `apps/app/src/state/sync.ts`, `tests/sync/relay*.ts`). A failing seed is a bug. The full run has the core test short (`npm run test:evolu`).

## Test health

`npm run test:report`: verify:fast's median time per kind of choice (flagged when the last week is over 1.25× it), the full run's time and trend, tests that got slower, escapes, flaky tests, the slowest tests, review cost. The performance budget runs alone in the full run (ADR 051). WebKit traces are kept for tests that got slower.

## What this replaces

This file supersedes the process ADRs 042, 045, 046, 047, 048, 054, 058, 062, 065, 066, 067, 070, 078, 079, 085, 092, 097, 103, 110, 114, 115, 118, 121, 122 and 133 (ADR 134). Their mechanisms stand as described here and in the code they name; their history is in `docs/adr/`.
