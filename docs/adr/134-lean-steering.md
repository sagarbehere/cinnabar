# 134. Lean steering: a small reading set, checks over habits, and the class fixed in one unit

- Status: **accepted (by owner, 2026-10-17, in conversation)**: four points chosen in conversation (scope, one process doc, the guidance log archived, the reviewer), then the whole ADR as written. Decision 1's budget for `docs/architecture.md` raised to 28 KB (by owner, 2026-10-19, in conversation: what the file holds must earn its keep, with no cruft; an arbitrary size isn't the point), and to 29 KB (by owner, 2026-10-20, in conversation: "increase the budget a bit if all existing content is load bearing"); `docs/process.md`'s to 14 KB on the same principle (by owner, 2026-10-19, in conversation). Amended by ADR 161 (the full run records the coverage map once it is 10 commits old). Amended by ADR 170 (a scoped review every 6 units replaces the 7-day periodic review and its pause). Decision 9 (one total for the reading set; the owner map and the runbooks as reference outside it) accepted by owner, 2026-10-23, in conversation (B-43).; amended by ADR 205 (`docs/process.md` steps 6 and 8). Decision 10 (`docs/progress.md` holds no history) accepted by owner, 2026-11-14, in conversation
- Date: 2026-10-17
- Supersedes: ADR 042, ADR 045, ADR 046, ADR 047, ADR 048, ADR 054, ADR 058, ADR 062, ADR 065, ADR 066, ADR 067, ADR 070, ADR 078, ADR 079, ADR 085, ADR 092, ADR 097, ADR 103, ADR 110, ADR 114, ADR 115, ADR 118, ADR 121, ADR 122, ADR 133 (their mechanisms are described in `docs/process.md`, decision 6)

## Context

The owner asked why the two architecture reviews found so much, and whether the steering set up afterwards is enough. The analysis (2026-10-17, from git history, the 390 recorded per-push reviews and the guidance log):

- **Review 1** came from pace: Phases 1–3 were about 150 commits in five days, fixed where bugs showed up, with no structural rules and no reachable owners (ADR 046's causes, which hold).
- **Review 2 came from the fixes, not from new features.** 49 of its 70 findings are leftovers of a review-1 fix or new code written by one. The biggest group (26) is a fix applied to the instances named and not swept, although "fix the class" was already a rule. Contracts changed one layer at a time (operations by id, commands by key: R-113; `Tx` diffs, editors send snapshots: R-110). Deferrals to an R-nn were lost (R-120, R-122, R-123). 8 findings were in the steering tools themselves.
- **The remedy has been prose.** 71% of guidance-log entries end in a habit sentence, and 88 of 219 entries name a class already logged. A habit doesn't stop a recurrence; the strongest guard in the code is a type (`StoredSort` is `unknown`).
- **The guidance can't be read.** CLAUDE.md asks for about 160k tokens at session start (progress 149 KB, architecture 99 KB, guidance log 378 KB); the reviewer is given about 120k before the diff. ADR 046 itself says a short rule is followed better than a long document.
- **The reviewer sees the diff only,** and a second pass checks "is F1 fixed": it passed the instance fix of R-110 and R-113 after naming the class.
- **The process is eating the project.** 134 ADRs, about 28 on process, the most amended; about 36% of review findings are on tooling and process docs; 57 of 508 commits since 2026-10-01 are features; Phase 4 hasn't started. The owner: fixing the review's issues took far longer than building the features, and much of the cost went into the steering itself.

## Decision

1. **A small reading set, with size budgets.** (Its budgets per file, and the owner map's place in `docs/architecture.md`, are replaced by decision 9, 2026-10-23.) What an agent reads at session start: `CLAUDE.md` (rules, each naming what enforces it), `docs/architecture.md` (one line per concept: the owner and its entry points; the layer contracts; the write rules with their guards; no history), `docs/lessons.md` (at most 15 active classes of mistake), and `docs/progress.md` (the handoff: where we are, what's next, what waits on the owner). *Detail:* `docs:check` fails when one is over its budget: CLAUDE.md 8 KB, architecture 29 KB (24 KB until 2026-10-19, 28 KB until 2026-10-20), lessons 8 KB, progress 6 KB, `docs/process.md` 14 KB (12 KB until 2026-10-19). The history moves to `docs/archive/` (the guidance log, earlier progress); the done review reports stay in `docs/reviews/`, where the periodic review's prompt and the decisions files point. None of it is required reading.
2. **Checks over habits.** The order of preference for a guard: a type, a test (built from the real catalogue, never a hand-kept list), a lint rule or signature, the reviewer's checklist, prose. A lesson is closed only by a check, or by a line in the reviewer's checklist marked as judgement. No "the habit" remedies.
3. **The class in one unit.** A unit that fixes a bug class, builds an owner or changes a contract has a `Sweep:` block in a commit message: the searches run (across the repo, every form the concept is written in), the counts before and after, and the guard added. A contract change moves every layer and caller in the same unit, or is made in the types so old callers don't compile. New code that needs a concept builds or extends its owner first.
4. **The reviewer.** Sonnet, with a short checklist of what only judgement can see (the mechanical items are left to the checks). Every pass, a second pass included, reruns the unit's sweep across the repo and lists it as evidence. *Detail:* a unit with a `Sweep:` block (a class fix, an owner, a contract change) is reviewed by Opus.
5. **Deferrals are tracked.** *Detail:* a finding not fixed in its unit goes to `docs/backlog.md` with its finding and commit, nowhere else; a `review-deferred:` line names its backlog entry. An entry leaves the backlog only by the commit that does it. The periodic review reads the backlog first.
6. **One process document.** `docs/process.md` says how work is done today (tiers, the review gate, the hooks, the periodic review) and supersedes the process ADRs. A change to the process edits it, with the owner's yes; ADRs are for product and architecture decisions.
7. **Process on a budget.** *Detail:* no new process rule, gate or tool without a measured failure it fixes and the owner's yes. A size limit is met by splitting code, never by compressing it. An ADR's claim that something is safe under sync has a test of the real flow (the editor's open–edit–save, not a read just before the write).
8. **This unit builds the cheapest strong checks:** the signature blind spots (`builtin-field-list` built from `BUILTIN_FIELDS`, `hand-made-queue`, `catch-to-fallback`, `command-id-list`, the clock's `Intl.DateTimeFormat`/`Date.parse`/`getTimezoneOffset`), `localeCompare` and `console.*` in product code, every core operation driven by a two-replica test or exempt with a reason (§4 rule 10), and start-up and refresh making no writes (§4 rule 4). The type-level guards (distinct `PropertyId` and key types, a `Changed<T>` that only `changedFields`/`rowEditOf` make, the JSON-column allowlist, tolerant readers per stored value) go to `docs/backlog.md`, in that order.
9. **The budget is the reading set's total, and what is looked up is reference** (2026-10-23, B-43). A per-file budget is spent by growth: `docs/architecture.md`'s owner table gains a row with every concept, and each raise only delays the next. What a budget protects is what every session reads before it starts, so: the reading set holds what applies to every change (the rules, the layer and write contracts, the recipes, how a unit goes), under one total, 44 KB (it was 62 KB with the parts now moved); what is looked up when needed is a reference document outside it, named by the reading set with when to open it: `docs/owners.md` (the owner map, formerly `docs/architecture.md` §1; `docs:check` still holds each row's paths and entry points, Q84) and `docs/runbooks.md` (the relay, the web deploy, the chaos tests, from `docs/process.md`). `docs/progress.md` keeps its own 6 KB cap inside the total, being the file a session appends to. `docs:check` reports a reference document the reading set doesn't name. When the total is reached, the signal is that a rule crept in that a check could hold, or reference crept into the reading set; not that the number should rise.

10. **`docs/progress.md` holds what is true now and what comes next, never what was done** (the owner, 2026-11-14). Almost every write had pushed it over its 6 KB cap, and a higher cap would only delay that: half the file was history that only grows (a deploy log, each session's "done" list) and reference that barely changes (how to resume on each machine, the standing decisions). History is `git log`'s; the deploy log and the machines move to `docs/runbooks.md` (reference, decision 9), and the file keeps one line for the last deploy and one pointing to the machines. A session rewrites *Next*, dropping what it finished. The cap stays: it now fires only when history creeps back in, which is what it should catch.

## Where this lives

- The reading set: `CLAUDE.md`, `docs/progress.md`, `docs/architecture.md`, `docs/lessons.md`; the process `docs/process.md`; deferred work `docs/backlog.md`; the reviewer `docs/reviews/commit-review.md`.
- The budgets: `scripts/docs-check/`, run by `docs:check`.
- The history: `docs/archive/guidance-log-2026-10.md`, `docs/archive/progress-2026-10.md`.

## Sync impact

None directly; decisions 7 and 8 strengthen §4.

## Consequences

- A session starts with about 15k tokens of guidance instead of 160k, and the budget keeps it there.
- Fewer, larger units: a fix and its sweep land together, reviewed once with the sweep in view.
- The guidance log's history is kept but no longer read. Its lessons that still matter are in `docs/lessons.md` or are checks.
- Process changes need the owner and a measured reason, so the steering stops growing by itself.

## Revisit if

The next periodic review finds a class that was in `docs/lessons.md`, or a budget forces out a rule that was preventing mistakes.
