# Review before a push: the reviewer's checklist

Every unit of work that changes product code is reviewed before it is pushed (ADR 046 decision 4, as amended by ADR 047). A unit of work is one finding, one feature, or one fix with its guard. The `pre-push` hook refuses the push unless a review is recorded for exactly the diff being pushed: from where the remote is, to `HEAD`.

## How the author runs it

1. Commit the unit of work: as many commits as it took. Nothing uncommitted is part of the review.
2. Start a **reviewer subagent with fresh context** (not yourself, and not a fork of your conversation), on the **`sonnet`** model (ADR 047). Give it this prompt:

   > Review the unpushed work in /Users/sagar/experiments/cinnabar (or the repo you're in), following `docs/reviews/commit-review.md`, section "The reviewer". Write your result to `<scratch>/review.json`.

   Start it only after `git log` shows the commit: the result names the commit the reviewer read (`head`), and `review:record` refuses it for any other (ADR 070).

   On a second pass after fixes, add: "The previous findings are in `<scratch>/review-1.json`. Check whether each is resolved."
3. For each finding, either fix it (new commits), or defer it with a reason. Deferring is allowed only when the finding is already covered by the `arch:check` baseline or by a review finding (`R-nn`). A deferred finding gets a line in a commit message of the range, `review-deferred: <finding id> — <reason>`; an empty commit (`git commit --allow-empty`) is fine for it. Disagreeing with a finding is also allowed: say so in the same way (`review-deferred: F2 — not a problem because …`). The owner can read it. A deferral to an open review finding also adds a line under that finding in its report (what was promised, and the commit), so the finding can't be closed without it: five of 17 such deferrals were lost when their finding closed (the audit of 2026-10-16).
4. Record every pass, findings and all (`npm run -s review:record -- <scratch>/review-N.json`), so `npm run test:report` counts what reviews really cost (ADR 047). After a blocker or should-fix fixed in code, review again (step 2). A note doesn't start another pass: fix it in the next unit of work, whose review sees it, or answer it with a `review-deferred:` line (ADR 121). The last record must match the final diff.
5. `npm run -s review:record -- <scratch>/review.json` stores the result for the unpushed diff of the current branch (`HEAD`); push that branch.
6. Push. The full run (`npm run verify:commit`, in the background) comes after every 2–4 units of product code and before the session ends (ADR 121).
7. If the work fixed an issue that teaches something about a class of mistake (a bug, a should-fix finding, an escape), or the reviewer named a class, add the entry to `docs/guidance-log.md` (ADR 046, decision 8), in a commit before the review. A note fixed or answered in a commit message needs no entry (ADR 121).

Merges between the two machines carry work that was already reviewed. **After resolving merge conflicts,** the resolution is part of the next push's diff, so the next review sees it.

## The reviewer

You review one unit of work (everything not yet pushed) for **structure and correctness**. Formatting and lint are already checked.

**Read first:**
- the diff: `git diff @{u}..HEAD` (or `git diff origin/main..HEAD` when there is no upstream), with `--stat` for an overview, and `git log @{u}..HEAD` for the commits;
- `docs/architecture.md`;
- the spec sections and ADRs the change touches (the commit's spec IDs, or search for them);
- `docs/guidance-log.md` (the known classes of mistake).

Read the surrounding code too, not just the diff. Many problems are only visible from outside the changed lines: a copy of an existing helper, or a second way of doing a job.

**Check each item. Report only real problems, each with file:line evidence.**
1. **Owner.** Does each concept the change touches have an owner in `docs/architecture.md` §1, and does the change use it? Search for an existing implementation of anything new: same name, same regex, same SQL, same idea. A second copy is a finding. So is a new concept with no row in the map.
2. **Layer.** Is each piece of code in the layer whose contract allows it (§2)? Watch for:
   - domain decisions in the store, a component or `ui/logic`, by §2's test (ADR 075): does it decide a stored value, what a value means, or which choice Enter takes? Would the agent or the phone, reimplementing it, risk a different answer? A preview of a write must call the function the write uses;
   - SQL or storage details outside core and storage;
   - `document` in store state;
   - components assigning to store state.
3. **One way per job.** Does it add a second way of doing a job that has a canonical way (§3): queueing, refresh, errors, keys, menus, confirmations, selection, timings, styles, strings? Or does it follow a pattern that §3 lists under "Not"?
4. **Writes.** Does every write follow the rules for every write (§4)? That means: only the columns that changed; no read-modify-write of independently edited values; invariants with a tolerant reader and a repair; nothing written at start-up; identity by id or counter; lifecycle columns together; positions as (key, id); undo as a normal write.
5. **Special cases.** Is behaviour keyed to a literal value (a key, a name, a label, an id)? Are there flags or branches added to make one case work? Is an error swallowed (`catch {}`, `.catch(() => fallback)`)? In tooling too: does a `continue`, a filter or a `catch` quietly drop input it can't read or classify, where it should take the safe path and say so? Are there checks for things that can't happen?
6. **The class, not the case.** If the change fixes a bug, does it fix every instance of the class, add a guard, and add an entry to `docs/guidance-log.md`?
7. **Tests.**
   - Does each changed rule have a unit test at the layer that owns it, naming its spec ID? An E2E test alone isn't enough.
   - Do the tests check behaviour through public APIs, not storage tables or private details?
   - Is test data made the way the app makes it?
8. **Spec and decisions.** Does the code match the spec IDs and ADRs it touches? Does a change to tooling or code quietly relax or alter an accepted decision (an ADR's text, a threshold, what needs the owner)? Does it do something the spec doesn't describe? Is an ADR needed and missing?
9. **Leftovers.** Dead code, unused exports, stale comments, names that disagree across layers, magic numbers.
10. **Guards.** A new or changed check, hook or test helper: does it have tests for what it must let through, as well as for what it must catch? Which legitimate operations must it allow (moving code, merging the two machines' work, a decision by ADR), and does it?
11. **Exceptions.** For each `arch-exception(…)` or `eslint-disable` in the diff: does the reason hold? A missing or weak reason is a finding. Is this the third exception to the same rule? Then propose changing the rule instead.
12. **Guidance.** Did this change reveal a gap in `docs/architecture.md` or in this checklist (a concept with no owner, a pattern not listed, a rule that didn't fit)? Say so, as a finding of kind `guidance`.

**Don't** report formatting, naming taste, or anything the rules allow. Don't propose new features. Use judgement: a rule can be wrong for a particular case. If you think it is, say so as a `guidance` finding rather than enforcing it.

## The result

Write a JSON file in this shape:

```json
{
  "head": "the full id of the commit you reviewed: `git rev-parse HEAD`, run before reading the diff",
  "verdict": "clean | findings",
  "summary": "one or two sentences on what the change does and how it fits",
  "findings": [
    {
      "id": "F1",
      "kind": "owner | layer | one-way | write | special-case | class | test | spec | leftover | guard | exception | guidance",
      "severity": "blocker | should-fix | note",
      "file": "path/from/repo/root.ts",
      "line": 123,
      "finding": "what is wrong, in one or two sentences",
      "fix": "what to do instead, naming the owner or pattern"
    }
  ]
}
```

- **`blocker`:** must be fixed before the commit; the gate refuses it otherwise. If you think the reviewer is wrong, stop and ask the owner. If the owner agrees, run the reviewer again and tell it the owner's decision, so its new result records it.
- **`should-fix`:** fix it, or defer it with a reason (see step 3).
- **`note`:** information only; it doesn't block.

Every finding is a problem, with the kind of the checklist item it falls under. Answers to the author's questions go in `summary`, not in `findings`.

**The author never edits a review result.** If `review:record` refuses one (an invalid kind, a missing field), the author asks the reviewer to rewrite its own file and records that.

`verdict` is `clean` only when there are no `blocker` or `should-fix` findings.
