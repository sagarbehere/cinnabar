# Architecture review: Cinnabar

The prompt for an AI agent's architecture review. First used before Phase 4; reuse it before later phases (update the "Readiness" item to the next phase). Each run writes its report next to this file.

---

You are reviewing a local-first todo app (Tauri 2 + Vue 3, SQLite, Evolu sync) that was
built quickly with AI assistance over several weeks. Features were added one request at a
time, so the risk is not that individual functions are wrong. The risk is that the same
concept got implemented several times, in slightly different ways, in different places.
Your job is to find where the codebase has more than one way of doing something, and to
say what the single canonical way should be.

The owner wants what is architecturally correct and clean, not the lowest-effort fix. Do
not soften a recommendation because the change would be large.

## Before you start
Read docs/backlog.md first (known work not yet done: check each entry is still open, and report any that was closed without its commit), then CLAUDE.md, docs/README.md, docs/progress.md, docs/architecture.md, docs/lessons.md, docs/spec/*, and the ADRs in docs/adr/.
The intended architecture is:
- Layers: `filter` depends on nothing. `core` depends only on `filter` and the
  StorageAdapter interface. `ui` depends on `core` and `filter`. `apps/*` wire them
  together. These rules are enforced in .dependency-cruiser.cjs and .dependency-cruiser.arch.mjs.
- The UI changes data only through commands in packages/core/commands.
- Design tokens live only in packages/ui/tokens.css. The app's display name lives only in
  packages/core/src/app-info.ts.
- docs/spec is the source of truth for behaviour, and docs/adr for decisions.

## Review this, in priority order
1. **Duplicate sources of truth.** Is the same concept (dates and durations, ordering and
   order keys, selection, parsing typed input, property definitions, view and filter
   evaluation, labels and strings, defaults, timings) implemented, parsed, formatted or
   stored in more than one place? Did logic get moved or copied, leaving both copies in
   use? Does the same state live in the store and in a component? Is anything derived
   that could drift from what it's derived from?
2. **Layering and boundaries.** Is domain logic sitting in Vue components or
   `ui/src/logic` when it belongs in `core`? Does the UI reach around commands to change
   data? Does a storage or Evolu detail leak through the adapter? Are there circular or
   backwards dependencies that the cruiser rules don't catch, such as one package
   re-exporting another's internals?
3. **One canonical way per job.** Are there several patterns for the same task: async
   queuing, error handling and toasts, keyboard handling, refreshing after a write,
   undo, dialogs? Pick the best one and list the code that deviates from it.
4. **Accretion signs typical of AI-written code:**
   - special cases and flags patched on to fix one bug;
   - functions or components that grew too many responsibilities;
   - dead code, unused exports, and "legacy" or "old" paths with no remaining caller;
   - catch blocks that swallow errors, and defensive checks for things that cannot
     happen;
   - abstractions with only one user;
   - magic numbers and repeated literals;
   - names that disagree across layers;
   - comments that no longer describe the code.
5. **Spec, ADR and code agreement.** Does the code do anything the spec doesn't describe,
   or contradict an accepted ADR? Is a rule enforced in one path but bypassed in another?
6. **Tests as a mirror of the architecture.** Do tests pin implementation details instead
   of behaviour? Do several test helpers or fixtures build the same data differently?
   Does important core logic run only through end-to-end tests?
7. **Readiness for Phase 6's exit and for Phase 7 (a native iOS and iPadOS build: Tauri
   wrapping the existing code, with notifications on the phone; ADR 199).** The owner leans
   to Xcode on the Mac and the $99 developer program with TestFlight. List the assumptions
   that hold only in the Mac app or only in a browser:
   - code that takes "Tauri" to mean macOS (a platform check, a plugin, a capability, a
     build path, a signing step);
   - macOS-only words, menus, keys and commands, and the PWA's update banner and service
     worker, which an iOS app doesn't have;
   - storage and lifetime: where the database lives, the Keychain and its access groups,
     an app suspended or killed in the background, a cold launch from a notification;
   - notifications: what the planner and scheduler assume about the platform (permission,
     pending limits, a click's route);
   - anything still true only of one device under sync that Phase 6 added.

## Scope
The whole repo, including tests and `scripts/`, with the most attention on
`packages/core`, `packages/storage` and `apps/app/src/store.ts`.

## Rules
- This is a review only: do not change any code, specs or docs other than the report.
- Every finding must cite file:line evidence for each competing implementation. If
  something is a suspicion you couldn't confirm, label it as one.
- For each duplication, name which version should be the canonical one, and why.
- Don't report formatting or style that lint already enforces. Don't propose new
  features or behaviour; if you're unsure what the intended behaviour is, list it as an
  open question.

## Output
Write the report to `docs/reviews/YYYY-MM-DD-architecture-review.md` (today's date):
1. A summary: the 5–10 most important structural problems, in a few sentences each.
2. Findings, grouped by the categories above. For each finding:
   - an id (R-01, R-02, …) and a title;
   - severity: **structural** (will spread or block the next phase), **debt**, or
     **minor**;
   - evidence (file:line);
   - the canonical approach you recommend;
   - the steps to migrate to it;
   - whether it needs a spec change or an ADR;
   - the guard that would stop it coming back: a type, a test built from the real catalogue, or a signature, in that order; only a reviewer item when no check can see it;
   - for a finding that a lesson in docs/lessons.md already names: why that lesson's guard didn't hold.
3. Open questions for the owner.
4. A suggested order of work. Note which findings depend on others, and mark anything
   that should be done before the next phase starts.

---

## Scoped review (ADR 170)

The same review, run about every 6 units of product code, after the full run: `verify:commit` says when one is due. One reviewer, the strongest model, read-only.

- **First, the sweep** (ADR 186 decision 4): `npm run perf:sweep`, alone, on the range's last commit; its result (passed, or each command over the sweep's limit, ADR 186) goes in the report under `Reviewed up to:`, and a command over is a finding.
- **Range:** from the commit the newest report's `Reviewed up to:` line names (a `-scoped-review.md`, a same-day `-scoped-review-2.md`, or an `-architecture-review.md` in `docs/reviews/`) to `HEAD`. Read `git log <it>..HEAD` and the diff.
- **What to review:** name each concept the range touches, fixes or builds. For each, search the whole repo, in every form it is written, and apply priorities 1–6 above to it: a second copy outside the range is a finding, an instance left unfixed is one, and so is a caller still on an old contract. Leave out priority 7 and concepts the range didn't touch: the exit review covers the whole repo.
- **Read first:** `docs/backlog.md` (don't report what it already holds), `docs/architecture.md`, `docs/lessons.md`, the spec sections and ADRs the range touches, and the newest report's findings still open (a half-fixed one is a finding of its own, naming the earlier id).
- **Output:** `docs/reviews/YYYY-MM-DD-scoped-review.md` (a later one the same day `…-scoped-review-2.md`, `-3`, R-239): `Reviewed up to: \`<HEAD's short hash>\`` near the top, then the findings in the form above (`#### R-nn` with the next R-id after the newest report's, severity, evidence, the canonical approach, the guard, and a `- **Status:** open` line each), without the summary or the order of work; a range with nothing to report says so in one line.
- **What the author does with them** (ADR 170 decision 3): structural and ★ findings first, a unit each; debt grouped by the files or theme they share; minor ones in one batch, or to `docs/backlog.md` with a reason. Each fix's reviewer gets its finding's text (`docs/reviews/commit-review.md`).
