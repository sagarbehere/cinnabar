# CLAUDE.md

## What this is
Local-first E2EE todo app (Tauri 2 + Vue 3, SQLite, Evolu sync). `docs/` is the source of truth; start at `docs/README.md`. Current phase: `docs/status.json`; phase gates: `docs/phases.md`.

**Read at the start of every session** (the reading set, kept small by `docs:check`, ADR 134): this file, `docs/progress.md` (where we are, what's next), `docs/architecture.md` (the layer rules, the write rules, the recipes), `docs/lessons.md` (the mistakes that keep happening). How work is done: `docs/process.md`. Reference, opened when needed (outside the reading set's budget, ADR 134): `docs/owners.md` (who owns each concept, before writing code), `docs/runbooks.md` (the sync relay and tunnel on the VPS, the web app's deploy, the chaos tests). Known work not yet done: `docs/backlog.md`. Nothing in `docs/archive/` is required reading.

## Rules (each names what enforces it)
1. **Owner first.** Find the concept in `docs/owners.md` and in the code; extend its owner, never copy it; a concept with no owner gets a row. *(ownership signatures, jscpd, the reviewer)*
2. **The right layer.** Anything that decides a value lives in core (or filter), with unit tests. `core` and `filter` never import Vue, Tauri, DOM or Evolu. UI changes data only through commands in `packages/core/src/commands`. *(dependency-cruiser, signatures)*
3. **Fix the class in one unit.** Search every form of the idea across the repo, fix every instance, add a guard, and write the `Sweep:` block in the commit message (`docs/process.md`). A contract change moves every layer and caller in the same unit, or changes the type so old callers don't compile. *(the reviewer reruns the sweep)*
4. **Guards over habits.** A lesson closes by a type, a test, a lint rule or signature, or a reviewer item, in that order of preference; never by a note to be careful. Lists a guard checks are derived from the catalogue, not written by hand.
5. **The sync rules protect data** (`docs/architecture.md` §4). Raise doubts about them, or about the layer contracts, with the owner before writing code. A claim that something is safe under sync has a test of the real flow.
6. **No swallowed errors**, and no defensive checks for things that can't happen. *(ESLint, signature `catch-to-fallback`)*
7. **Never weaken a guard to make a change pass:** no raised baseline, no rule disabled globally, no `--no-verify`. One case where a rule gives a worse result gets a reasoned local exception (`docs/architecture.md` §7). *(hooks, the agent's guard)*
8. **Spec first:** a behaviour change edits `docs/spec/*` (with `[AREA-NN]` IDs) before the code, in the same commit; tests name the IDs they cover: `it('[DROP-04] …')`. *(spec:check, commit-msg hook)*
9. **Decisions:** an ADR before the code. `accepted (by owner, <date>, in conversation)` only if the conversation settled every point; otherwise `proposed`, shown, and built after the owner accepts. Never accept one on your own judgement. Unsure? `docs/open-questions.md`, and ask; never invent behaviour.
10. **Reviewed before pushed:** every unit that changes product code gets a fresh-context reviewer (`docs/reviews/commit-review.md`). Deferred findings go to `docs/backlog.md`, nowhere else. *(pre-push hook)*
11. **Process on a budget.** No new process rule, gate or tool without a measured failure it fixes and the owner's yes. Size limits are met by splitting code, never compressing it.
12. **Use judgement.** The rules are defaults with reasons. When one doesn't fit, say so and why (an exception, or a proposal to change it); never contort the code or work around a check silently.

## Fixed points
- Never hand-edit `docs/generated/*`; run `npm run docs:gen`.
- No colours, fonts, radii, sizes or shadows outside `packages/ui/tokens.css` (the video's own drawings excepted: their sizes are the video frame's, `docs/video.md`).
- Every user action has a command and a keyboard path, and on the phone a touch path (ADR 173).
- The display name appears only in `packages/core/src/app-info.ts`.
- Cinnabar will be open source, for anyone to run (the owner, 2026-10-17): code, `infra/` and their docs work for any setup and name none of the owner's machines, addresses or accounts; the project's own public links (`project-links.json`: its source, website and support address) are not those (the owner, 2026-11-26). Those belong in `docs/progress.md`, `docs/process.md`, `docs/runbooks.md`, the ADRs' context and history (`docs/archive/`, `docs/reviews/`; the owner, 2026-11-25) only.

## Testing (`docs/process.md`)
Before each commit: `npm run verify:fast` (the `pre-commit` hook refuses a tree it hasn't passed on). After about every 6 units that changed product code (at once after a risky one: start-up, sync, the queue, behaviour only end-to-end tests cover), before a deploy and before a session ends: `npm run verify:commit` in the background, the only run of the end-to-end, phone and snapshot tests (ADR 205). Report a failure or a FLAKY line at once and fix it next. A session ends only when a full run has passed on its last commit that changed more than `docs/`, unless all that came after the last full run is a pin-point fix its own tests prove (a lone FLAKY's test fixed and rerun alone): a full run is for what it can still catch, never to re-confirm such a fix (the owner, 2026-10-31).

## Tooling notes
- npm workspaces, Node pinned in `.nvmrc`. A package script: `npm run <x> -w @cinnabar/<pkg>`.
- TypeScript 7 (`@typescript/native`, the `tsc` binary) does all type checking. `typescript` is aliased to `@typescript/typescript6` (`tsc6`) only for tools that need the classic API (typescript-eslint, dependency-cruiser).
- Two machines, the Mac and a Linux VPS: pull before starting. `E2E_WORKERS` sets the Playwright workers; `E2E_SLOW_MACHINE=1` tests a pre-built app with longer waits (both set on the VPS); `E2E_BUILT=1` (the full run) tests the pre-built app at normal waits. Visual snapshots run only on macOS.
- npm 11 blocks dependency install scripts until approved: `npm install-scripts ls`, then `approve` or `deny` (pinned in `package.json` `allowScripts`).

## Commands
`npm run verify` (everything) | `verify:fast` (before a commit) | `verify:quick` (all but Evolu, E2E, visual) | `verify:commit` (full run of a commit in `~/cinnabar-verify`) | `test` | `test:evolu` | `test:perf` | `test:report` | `e2e` | `visual` (`-- --update`) | `story` | `dev`
`arch:check` | `arch:ratchet` | `review:record -- <result.json>` | `spec:check` | `phase:exit` | `docs:gen` | `docs:check` | `gen` | `large-export -- <file>` (10,000 tasks to import into a throwaway account) | `schema:snapshot`
macOS app: `cd apps/app && npx tauri build --debug --bundles app` (or `npx tauri dev`); with `APPLE_SIGNING_IDENTITY` set, a stable signature (ADR 154).
Dev URL hooks: `?seed=fixture&today=2026-09-27`, `?seed=large`, `?linger=1500`, `?dblclick=100`, `?lostGrace=500`, `?eraseWait=500`.

## Done checklist (in every summary)
`arch:check`'s baseline total and its change · the sweep (if any) · review findings deferred (backlog ids) · spec IDs touched · tests added or changed · CHANGELOG entry · ADRs · lessons changed · open questions · `npm run test:report`: time and trend, flaky tests.
