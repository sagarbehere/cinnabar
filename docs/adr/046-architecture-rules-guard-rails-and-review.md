# 046. Architecture rules, mechanical guard rails, and a review of every commit

- Status: accepted (by owner, 2026-10-01, in conversation); decision 4 amended by ADR 047 (the review gate moves to `pre-push`, per unit of work, product code only); decision 5 (the 7-day periodic review) amended by ADR 065 (paused while the last review has open findings). The owner chose three points: a review of every commit, a ratchet, and hard limits. They accepted the rest as written. Decision 8 was added the same day at their request: they asked for its two aims, and the agent wrote its mechanism, which the owner is shown at the end of the session; amended by ADR 122 (the type-aware rule, `no-floating-promises`, runs in the full run, not before each commit); amended by ADR 123 (one list of test code, `TEST_SUPPORT`; jscpd covers unit tests); amended by ADR 133; superseded by ADR 134 (the process is in `docs/process.md`) Decision 5 amended by ADR 170: a scoped review every 6 units of product code replaces the 7-day periodic review.
- Date: 2026-10-01

## Context

The architecture review of 2026-10-01 (`docs/reviews/2026-10-01-architecture-review.md`) found 50 structural problems in code that AI agents wrote over five weeks:
- the same concept implemented 5–10 times (field labels, value parsing, dates);
- domain logic in the store and in `ui/logic`;
- six ways to queue writes and five to handle errors;
- special cases keyed to literal values;
- writes that break as soon as a second device syncs.

The owner asked how this happened and what would stop it happening again.

The causes are in how the work was set up, not in any one session:
1. **The rules covered process and behaviour, not structure.** CLAUDE.md and `docs/README.md` define spec-first, test naming, ADRs and `verify`, and those rules were followed. None of them is broken by copying `formatDuration` into a fifth file, or by putting a domain query in `store.ts`. Architecture appeared as one principle ("Core logic outside the UI", `docs/product.md:33`), with no operational detail: no list of which module owns which concept, and no statement of what a layer may contain.
2. **Every check that could fail a change checked behaviour or text.** The only structural check was on imports (`.dependency-cruiser.cjs`). It can't see domain logic written where no forbidden import is needed, and it doesn't look at `apps/` at all (`package.json:22`). Agents work to the checks that can fail them.
3. **Agents start each session with no memory of the code.** Without a list of canonical modules, the easiest move is to write a new helper next to the change. Nothing asked "does this already exist?".
4. **Bugs were fixed where they showed up.** `docs/progress.md` lists ten bug patterns, but each was fixed locally, and nothing asked "where else?". That is how flags and special cases accumulated.
5. **Phase 4's constraints weren't stated where Phase 3 code was written.** Rules such as "never read-modify-write a synced JSON value" and "no start-up writes of synced data" were known but never written as rules for every write.
6. **Nobody reviewed the code.** The owner reviewed behaviour. The authoring agent checked its own work with tests. The first structural review came after about 150 commits.

Written guidance alone won't fix this: in a long session an agent follows a short rule better than a long document. What holds is a combination of:
- a written architecture that names one owner for every concept;
- short working rules that point to it;
- mechanical checks that fail the build;
- an independent reviewer with fresh context on every commit.

## Decision

### 1. `docs/architecture.md` is binding, like the spec

A new document, kept current in the same commit as any change it describes. It has five parts.

**a. The concept ownership map.** One row per concept: the module that owns it, and the functions to use. Anything not in the map has no owner yet. Code that needs it first adds a row (in the same commit) or asks. Rows marked *(to build)* name modules that the review's findings create; until they exist, new code must not add another copy of the concept, and the finding that builds the module comes first.

| Concept | Owner | Use | From |
|---|---|---|---|
| Built-in fields: names, aliases, labels, kinds, inheritance | `packages/filter/src/fields.ts` | `BUILTIN_FIELDS`, `fieldsFor(schema)` (core) | R-01 *(extend)* |
| `tasks_v` columns and reserved names | `packages/filter/src/fields.ts` | the column catalogue, `isValidPropertyKey` | R-06, Q4 *(extend)* |
| A value as text, and text as a value | core values codec | `parseValue`, `formatValue` | R-02, Q1 *(to build)* |
| Durations | `packages/filter` | `parseDuration`, `formatDuration` | R-02, Q2 *(to build)* |
| Literal and tag syntax, value validation | `packages/filter` | `literalProblem`, `tagProblem`, `normalizeTag` | R-03 *(to build)* |
| Now, today, timezone, start of day | core `Clock` | `ctx.clock`, `fixedClock` in tests | R-04 *(extend)* |
| Date arithmetic and relative ranges | `packages/filter/src/dates.ts` | `addDays`, `weekday`, `startOfNextWeek`, `isIsoDate` | R-04, Q3 |
| Date display | `packages/ui/src/logic/format.ts` (dates section) | `formatDayDate` and siblings; never `toLocaleDateString` | R-04 |
| Order keys and sibling order | core `ordering.ts` | `keyBetween`, `appendKey`, `compareOrder`, `siblingsOf` | R-49, Q26 *(to build)* |
| Walking a filter tree; scanning and quoting SQL | `packages/filter` | `foldFilter`, `mapConditions`, `hasRawSql`, `scanSql`, `quoteIdent` | R-05, R-08 *(to build)* |
| Walking the task tree | `tasks_v` (`ancestor_ids`) plus one core helper | `MAX_DEPTH` from one place | R-09 |
| Decoding a `tasks_v` row | core `query.ts` | `decodeTaskRow` (JSON, booleans, `__own`) | R-10 *(extend)* |
| View membership, counts, drop preview, the new-task plan | core `views.ts` | `matchingIds`, `viewCounts`, `dropPreview`, `newTaskPlan` | R-15 *(to build)* |
| Sidebar order and ⌘ numbers | core | `sidebarOrder(views, groups)` | R-12, Q8 *(to build)* |
| Domain operations (create, complete, move, delete) by id | core operations | one function per operation; commands and the agent call them | R-20, Q34 *(to build)* |
| Commands (from selection to operation), keys, menus | core `commands/` registry | command metadata (`scope`, `effect`) | R-28, ADR 013 |
| Undo | core `UndoStack` and `Tx` inverses | conditional inverses (Q30) | R-52 |
| Wording a spec ID defines; plurals | core, next to the command | `plural()` | R-13 *(to build)* |
| Repairs after sync or import | core `maintenance()` | keys, then cycles, then orphans, signed `repair` | Q25, Q29, Q32, N2 *(to build)* |
| Deterministic ids | core `ids.ts` | one function per formula | R-55 *(to build)* |
| Seed and test data | `@cinnabar/core/seed`, `packages/filter/src/testing.ts` | `createTestCore`, `fixedClock`, `FIXTURE_PROPERTIES` | R-39, Q22 *(to build)* |
| Running work in order | app `commandRunner` | `enqueue(job)` | R-21 *(to build)* |
| Refreshing after a change | app `refresh`, triggered by `StorageAdapter.onChange` | `refreshed()` | R-23, R-46 *(to build)* |
| Reporting errors | app | `report(error, { where })` | R-24, Q14 *(to build)* |
| Keyboard | core registry plus ui `useKeymap(scope, map)` | `formatKeys` for every key shown | R-25 *(to build)* |
| Menus, confirmations, comboboxes | ui `ContextMenu`, `ConfirmButton`, `ConfirmDialog`, one combobox | | R-26 *(to build)* |
| List selection | `packages/ui/src/logic` `ListCursor` | `move`, `select`, `reconcile` | R-27, Q16 *(to build)* |
| Timings and pointer thresholds | `packages/ui/src/logic/timing.ts` | named constants | R-14 *(extend)* |
| Colours, fonts, radii, sizes, shadows | `packages/ui/tokens.css` | CSS variables | R-32 *(extend)* |
| The display name | `packages/core/src/app-info.ts` | `APP_DISPLAY_NAME` | (exists) |
| E2E helpers | `tests/e2e/support/` | `key()`, `pane()`, `appHandle()` | R-41 *(to build)* |
| Script helpers: paths, spec IDs, git | `scripts/lib/` | `isCode`, `isDocsOnly`, `git()` | R-41 *(to build)* |

**b. Layer contracts.** These say what each layer may contain, not only what it may import.
- **`filter`:** pure functions over the filter language, values and dates. No I/O.
- **`core`:** every rule that decides a value, a membership, an order or what is written. It runs SQL only through the `StorageAdapter`, and it never names an Evolu system column.
- **`storage`:** adapters and the projection. No domain rules.
- **`ui/logic`:** presentation only: positions, tints, formatting for display, list cursors, key maps. Nothing that decides what gets stored.
- **Components:** bind props, emit events and run commands. Logic past a few lines moves to a `.ts` module with unit tests.
- **The app (`apps/*/src`):** UI state, wiring, and calls to core. No SQL, no domain decisions, no direct writes to synced data outside commands and `maintenance()`. App state is read-only outside the store; components change it through store actions and commands.

**c. Canonical patterns.** One way each to: queue work, refresh, report an error, handle a key, show a menu or a confirmation, track a selection, undo, and add a setting. Each pattern names the file to copy from. A pattern still marked *(to build)* names the finding that builds it.

**d. Sync rules for every write.** These apply from now, not only in Phase 4.
1. Write only the columns that changed (Q27).
2. Never read, change and write back a JSON value that two devices could edit independently. Use rows (Q27, Q28).
3. Every invariant has a tolerant reader and a deterministic repair in `maintenance()`. A writer's check alone isn't enough (R-51).
4. Nothing writes synced data at start-up or on refresh (R-45, R-23).
5. Identity and "has this changed?" use ids or counters, never values or device clocks (R-46, R-55).
6. Lifecycle columns are written together (R-48). Position is (`order_key`, id) (Q26).
7. Every new write path gets a two-replica test once the harness exists (R-40).

**e. Recipes.** Step-by-step instructions for adding a command, a setting, a property type, a view option and a screen. Each names the canonical modules, the tests and the spec section.

### 2. Working rules in CLAUDE.md

A short section, "How to write code here", replaces nothing that's already there and adds these rules:
1. **Find the owner first.** Before writing, look the concept up in `docs/architecture.md` and search the code for an existing implementation. Extend it; never copy it. If it doesn't fit, change the owner in the same commit. A concept with no owner gets a row in the map.
2. **Choose the layer before the code.** Anything that decides a value lives in core, with unit tests.
3. **Fix the class, not the case.** For every bug, name its class, find every other instance, fix them all, and add a guard (a test or a lint rule). Never special-case a literal value.
4. **No swallowed errors** and no defensive checks for things that can't happen. Errors go through `report()` once it exists.
5. **Never weaken a guard rail to make a change pass.** No raising the baseline, no rule disabled globally and no `--no-verify` without an ADR the owner accepted. A single case where a rule gives a worse result gets a reasoned local exception (decision 8).
7. **Learn from every issue.** For each one, ask how the guidance could have prevented it, and act on the answer (decision 8).
8. **Use judgement.** The rules are defaults with reasons. When one doesn't fit, say so and why (decision 8), rather than contorting the code or suppressing it silently.
6. **Every commit is reviewed** (decision 4) before it is made. *(Amended by ADR 047: each unit of work that changes product code is reviewed before it is pushed.)*

### 3. Mechanical guard rails, with a ratchet

New checks, all run by `npm run verify:quick` (and therefore by both tiers):
- **Dependency rules** (`.dependency-cruiser.cjs`; `lint:deps` covers `apps/` too):
  - `apps/*` never imports `tests/`;
  - `apps/*` doesn't call `storage.query` or `storage.mutate` except in a dev-only seed module;
  - `ui` never imports storage types;
  - nothing outside `packages/storage` imports Evolu.
- **ESLint rules:**
  - `@typescript-eslint/no-floating-promises` (without `void` as an escape);
  - `no-empty` for catch blocks;
  - `max-params: 4` (use an options object);
  - `complexity: 15`; `max-depth: 4`.
- **Banned in product code** (`no-restricted-syntax`, `no-restricted-properties`, each with a message that names the owner):
  - `Date.now()` and `new Date()` outside `core/src/context.ts` and `ui/logic/timing.ts`;
  - `toLocaleDateString`;
  - `JSON.stringify(…).includes`;
  - literal key glyphs in components;
  - hand-written plurals (`=== 1 ? '' : 's'`);
  - `process.platform` and `__todos` in E2E specs.
- **Hard size limits** (the owner's choice):
  - `max-lines`: 400 per `.ts` file and 500 per `.vue` file (template, script and style together), not counting blank lines and comments;
  - `max-lines-per-function`: 60.
- **Duplication:** jscpd on `packages/*/src`, `apps/*/src`, `scripts` and `tests`. A block of 8 or more lines (or 60 or more tokens) repeated anywhere fails.
- **Unused code:** knip, covering exports, files and dependencies.
- **Styles:** stylelint covers `.vue` files (`postcss-html`, already installed). Radii, font sizes and shadows must use tokens.
- **Ownership checks** (`scripts/arch/owners.ts`): for each row of the map that has a machine-checkable signature (for example `generateKeyBetween`, `toLocaleDateString`, `storage.query(`, a `DAYS` or `MONTHS` table, an ISO-date regex), the signature may appear only in its owner file. A test checks that every owner file named in the map exists.
- **The spec rule is strict at commit time and covers `apps/`** (Q21).

**The ratchet** (the owner's choice). `npm run arch:check` runs these checks and compares the count of violations per rule and per file with `scripts/arch/baseline.json`:
- **It fails** when any count rises, or when a new file or a new rule has violations. New code meets every rule from its first commit.
- **`npm run arch:ratchet`** lowers the baseline to the current counts after a fix. It can only lower them.
- **Raising a count, or adding a file to the baseline,** needs an ADR the owner accepted.
- **The first baseline** is recorded once, when the checks are introduced. It lists today's violations: `store.ts`, the large components, and the findings' duplicates.
- `npm run test:report` shows the baseline's total and its trend, so progress on the review's findings can be seen.

### 4. A review of every commit

Every commit that changes anything outside `docs/` is reviewed before it is made (the owner's choice). A docs-only commit has no code to review; its spec and ADR rules are already checked by `spec:check` and the `commit-msg` hook.
- **Who reviews:** a reviewer subagent with fresh context (not the agent that wrote the change). Its prompt is the fixed checklist in `docs/reviews/commit-review.md`.
- **What it reads:** the staged diff, `docs/architecture.md` and the relevant spec.
- **What it checks:**
  - does the concept already have an owner, and does the change use it?
  - is each piece of code in the right layer?
  - does it add a second way of doing a job that has a canonical way?
  - does every write follow the sync rules?
  - special cases on literal values; swallowed errors; dead code; stale comments;
  - do the tests check behaviour at the layer that owns it?
  - does the fix cover the whole class of the bug?
- **What it returns:** findings with file:line evidence, or "clean".
- **What happens to the findings:** each one is fixed before the commit, or deferred with a reason in the commit message (`review-deferred: <finding> — <reason>`). A deferred finding must already be covered by the baseline or by a review finding (R-nn). Deferral is never a way round a new violation.
- **After a fix:** the reviewer looks again at the new diff. That second review is cheap, because it checks the findings.
- **How it's enforced:**
  - `npm run review:record` stores the reviewer's result in `.git/cinnabar/reviews/<hash>.json`, keyed by a hash of the staged diff;
  - the `commit-msg` hook refuses a commit that changes code unless a record exists for exactly the staged diff and every finding in it is either gone or listed as deferred;
  - so a change made after the review needs a new review.
- **Before code:** the ADR template gains two sections. "Where this lives" names the owners used or changed and any new map rows. "Sync impact" covers what is written, by whom, and how it merges. So the structural decision is written down, and seen by the owner, before anything is built.

### 5. Periodic architecture reviews

- `docs/reviews/prompt.md` runs at every phase exit; `npm run phase:exit` checks that a report dated after the phase began exists.
- It also runs every 7 days of active work. `progress.md` records the date of the last one, and `verify:commit` prints a reminder when it is overdue. *(Amended by ADR 065: not while the last review still has open findings.)*
- Its findings feed the ownership map, new guard rails and the baseline.

### 6. Tests as design pressure

- Every spec rule has a unit test at the layer that owns it. An E2E test shows the wiring, but never alone. `spec:check` gains a warning for an ID cited only by E2E tests, ratcheted like the rest.
- Tests assert through core's API and through `testing.ts` helpers, never by querying storage tables (R-40).
- Unit tests for `apps/*/src` run (`vitest.config.ts`), so the store's modules can be tested as R-30 splits them.

### 7. Order of rollout

Each step is its own commit:
1. `docs/architecture.md` (the map above, the contracts, the sync rules, and the patterns and recipes that exist today);
2. the CLAUDE.md rules;
3. the ADR template;
4. `docs/reviews/commit-review.md`;
5. `docs/guidance-log.md` (seeded with this review's lessons and the old bug patterns); `review:record` and the `commit-msg` hook. From the next commit on, every commit is reviewed, including the commits that follow;
6. the guard rails, with the first baseline;
7. the `phase:exit` check and the weekly reminder.

Only then does the review's order of work begin. Each finding fixed lowers the baseline.

### 8. The guidance improves itself, and is applied with judgement

The owner's requirements (2026-10-01): every discovered issue must prompt the question "how can the guidance be improved to prevent this?". And the agent must not follow rules blindly: it should judge each situation, because sometimes a rule doesn't apply, and sometimes a rule needs changing.

**Every issue asks how the guidance could have prevented it.** An issue here means any of these:
- a review finding (per commit or periodic);
- a bug the owner reports;
- a failing or flaky test that exposed a real defect;
- an escape (ADR 042);
- a guard rail that fired on correct code.

For each one, the agent asks: *which rule, owner, pattern, recipe, check or checklist item would have prevented this, or caught it sooner?* Then it does one of three things:
1. **Improves the guidance in the same change.** This applies to `docs/architecture.md` (map rows, patterns, recipes, sync rules) and to the review checklist (`docs/reviews/commit-review.md`). These may be tightened or clarified by the agent, and the reviewer checks the edit.
2. **Proposes a change** to a working rule in CLAUDE.md, a threshold, a banned pattern, or a rule's scope. These are ADR-level changes to this decision: the agent writes them as `proposed` and the owner decides.
3. **Records why nothing would have helped,** when the issue was a one-off that no rule could reasonably catch.

All three go in `docs/guidance-log.md` as one entry: the date, the issue, the class it belongs to, the guidance change (or proposal, or "none, because …") and the commit. The commit-review checklist asks whether a change that fixes an issue has its log entry. `progress.md`'s "Bug patterns" section moves into the log and the architecture guide, so there is one place for lessons.

**Rules are applied with judgement, not blindly.** The guidance states defaults with reasons. When the agent finds that a rule gives a worse result in a particular case (splitting a file in an unnatural place, for example, or a "duplicate" that is really two different concepts), it does not contort the code to satisfy the check, and it does not silently suppress it. Instead:
1. **A local exception** is written where it applies: `// arch-exception(<rule>): <why this case differs>`, or the tool's own suppression comment with the same reason.
   - The reviewer must agree with the reason; a reason it doesn't accept is a finding.
   - `arch:check` counts exceptions per rule and shows them in `npm run test:report`.
   - An exception without a reason fails the check.
2. **A recurring exception means the rule is wrong.** When the same rule needs exceptions in three or more places, or the agent concludes it is wrong in general, the agent proposes changing the rule (as in point 2 above) instead of adding more exceptions.
3. **Exceptions never touch the sync rules (1.d) or the layer contracts (1.b) silently.** A case where those seem wrong is raised with the owner before the code is written, because those rules protect data.

This replaces decision 2's rule 5 ("never weaken a guard rail without an ADR") for single cases. Raising the baseline, disabling a rule globally, or `--no-verify` still need an ADR the owner accepted.

### Implementation notes (2026-10-01)

- The ownership checks live in `scripts/arch/signatures.ts`, not a file named `owners.ts`.
- Size rules count how far over the limit they are, and jscpd counts duplicated lines. `arch:check` reports these separately from the violation count.
- Exceptions use each tool's own comment (`docs/architecture.md` §7) and are counted per rule.
- **The baseline is checked against the committed one:** no count, per rule and file, may rise, however the file was changed. During a merge the reference is the larger of the two parents' counts.
- **Raising, as this ADR requires, needs an accepted ADR that names the rule:** `npm run arch:check -- --raise <rule> --adr <NNN>`, recorded in `scripts/arch/raises.json`. That also covers a new rule taking on today's violations.
- **Per file, nothing can be added without such a raise.** Code moved into a new file must meet every rule. Splitting `store.ts` is when its problems get fixed.
- Counts below the baseline must be ratcheted in the same commit (`arch:check` fails otherwise), so no slack is left behind.
- The Claude Code hook covers Bash and the file-editing tools, and fails closed on any error.
- The first commit reviews found these refinements (`docs/guidance-log.md`).

## Consequences

- Each commit takes longer: one review, and sometimes a second one, before it. This is the owner's choice. Its cost should show in `npm run test:report` alongside the other timings.
- Structural problems become build failures or review findings at the commit that would add them, not a surprise 150 commits later.
- The map makes the codebase legible to a session that starts cold. It also creates work: a change that moves or adds a concept must update the map, and the ownership test fails if an owner file disappears.
- The ratchet lets work continue on code that doesn't meet the rules yet, without allowing it to get worse. The baseline turns the review's 50 findings into a measurable number.
- Hard size limits will force the store and large components to split as they are touched. Until then they sit in the baseline and can only shrink.
- Some checks will need tuning in their first week (jscpd thresholds, complexity, the list of banned patterns). Changing a threshold is a change to this ADR, and is proposed to the owner.
- Agents must never bypass hooks (`--no-verify`) or suppress rules. CLAUDE.md says so, and the reviewer looks for `eslint-disable` lines in diffs.

## Revisit if

- The per-commit review stops finding anything for several weeks while the periodic reviews keep finding structural issues. Then the checklist is missing something; improve it rather than drop it.
- The review's cost makes small fixes impractical. Then consider exempting changes confined to tests, without exempting product code.
- A size or complexity limit forces worse code, such as splitting a file in an unnatural place. Then change the limit by an ADR, not by `eslint-disable`.
