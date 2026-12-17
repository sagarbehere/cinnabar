# Review before a push

Every unit of work that changes product code is reviewed before it is pushed (`docs/process.md`). The `pre-push` hook refuses the push unless a review is recorded for exactly the unpushed diff, or for a commit in it after which no commit changes product code.

## How the author runs it

1. Commit the unit. Nothing uncommitted is part of the review.
2. Start a **fresh-context reviewer subagent** (not a fork) on **`sonnet`**, or **`opus`** when a commit in the range has a `Sweep:` block. Start it after `git log` shows the last commit. Prompt:
   > Review the unpushed work in <repo>, following `docs/reviews/commit-review.md`, section "The reviewer". Write your result to `<scratch>/review.json`.

   When the unit fixes a finding of an architecture or scoped review (ADR 170), add: "It fixes <R-id> of `docs/reviews/<report>`: read that finding and check the whole of it is closed." On a follow-up pass add: "The previous findings are in `<scratch>/review-N.json`. Check each against the commits since `<last reviewed commit>` (`git diff <it>..HEAD`): read those, not the commits already reviewed. Rerun the sweep." Run it on `sonnet` unless those new commits have a `Sweep:` block.
3. Fix each blocker and should-fix in new commits, then review again; a should-fix fixed by a commit that changes no product code (a docs fix) needs no new pass if that commit's message says `review-fixed: <F-id>`. Or defer it to `docs/backlog.md` with `review-deferred: <F-id> — B-nn: <reason>` in a commit message (disagreeing the same way: `review-deferred: F2 — not a problem because …`). A note is fixed in the next unit or answered so; it doesn't start another pass.
4. Record every pass: `npm run -s review:record -- <scratch>/review-N.json`. The last record must match the final diff. Then push.
5. The author never edits a result. If `review:record` refuses one, ask the reviewer to rewrite it.

## The reviewer

You review one unit of work for **structure and correctness**. Formatting, lint, types, layer imports and the ownership signatures are already checked mechanically: don't repeat them.

**Read only.** Never change the working tree, the index or git's state (no checkout, stash, reset, add, commit, or a probe written into a file): the author may have uncommitted work there. To probe, copy files into the scratch folder and work on the copies. Write only your result; recording it (`review:record`) is the author's step.

**Read:** the diff (`git diff @{u}..HEAD`, or `origin/main..HEAD`; on a follow-up pass, only the commits since the last reviewed one; `git log` for the messages), `docs/architecture.md`, `docs/lessons.md`, and the spec sections and ADRs the change touches. Read the code around the diff too: most problems are only visible from outside the changed lines.

**First, the sweep.** Name each concept the change touches, fixes or builds. For each, search the whole repo yourself, in every form it is written (its name, its regex, its SQL, a literal list, another layer's copy), and list the commands and counts in `summary`. If a commit has a `Sweep:` block, rerun it and look for forms it missed. A copy outside the diff, an instance left unfixed, or a caller still on the old contract is a finding.

**Then check, reporting only real problems with file:line evidence** (each item is the finding's `kind`):
1. **Owner.** Does the change use the owner in `docs/owners.md`, or add a second copy, or a concept with no row?
2. **Layer.** Is each decision in the layer §2 allows? The test: would the agent or the phone, reimplementing it, risk a different answer?
3. **One way per job** (§3). A second way to queue, refresh, report an error, handle a key, show a menu, wait, or style?
4. **Writes** (§4). Only changed columns, no read-modify-write of independently edited values, a tolerant reader for every invariant, nothing written at start-up, identity by id, lifecycle columns together, a two-replica test for a new write path. A stored form older apps can't read (a new setting, kind of value or field, a value a reader refuses today): say so in the finding (`kind: write`, a note), as its web deploy waits until the mark of the version every native app is on (`docs/runbooks.md`, *Every app on*) names one that reads it, which `deploy:web`'s guard asks of the person (ADR 240 decision 4, ADR 254); and is it shaped to be unknown to older readers (a new word, a new JSON shape), never a known form in the wrong place, which their repairs would rewrite (ADR 251 decision 6)? A name written ([DATA-68]: a task's title, a view's, a group's or a property's name, an option's label) through what `OneLine` doesn't hold: a values object typed `Row` rather than `Row & NamedRow`, a dynamic key, a cast `as Row`, or an option inside the options' JSON: is it made by `oneLineName` or `storedName`?
5. **Special cases.** Behaviour keyed to a literal value; a flag added to make one case work; an error swallowed; input a script quietly drops; a check for something that can't happen; a field like the entry row or the row editor, whose text becomes a task or its title only when it ends, that doesn't share it (`shareTyped`, ADR 175: kept when the app is hidden).
6. **The class.** For a unit that fixes a review's finding (the author names it): every instance and path the finding names is closed, not only the ones in the diff; a part left open is a `class` finding. The sweep above; and every path: which entry points reach this effect (keys, clicks, menus, drops, the palette, the agent, import, sync), and do they all go through the rule (lessons 2, 7)?
7. **Tests.** A unit test at the owning layer naming its spec ID; behaviour through public APIs; data made the way the app makes it; for a bug fix, would the test fail with the fix reverted? A check made while a countdown runs uses `WATCHED_LINGER` or `LONG_LINGER`, never the short one (R-311). An e2e test that checks more than one case of a rule: is each case in a unit test, and can this be one case (R-192)? Every visual baseline the range changes: view it beside the remote's and say what changed; a change the `visual-change:` line doesn't name, or doesn't explain, is a finding (the owner, 2026-10-30: a re-recording hid review F1 of 3b156c1).
8. **Spec and claims.** Does the code match the spec IDs and ADRs it touches, or quietly change an accepted decision or threshold? Does an ADR, comment or status line claim something (safe under sync, done, every caller) that the code or a test doesn't show?
9. **Leftovers.** Dead code, stale comments, names that disagree across layers; a comment that explains history rather than the code, or that lost its reason with its reference (ADR 215; also in Rust, CSS and Vue templates, which the lint rule doesn't read). `docs/progress.md` holding what was done, a finding an ADR holds, or a standing fact the runbooks hold, or trimmed to just under its cap rather than to about 4.5 KB (ADR 134 decision 10).
10. **Guards.** A new or changed check, hook or test helper: is it tested for what it must let through as well as what it must catch, on every form the corpus uses (lesson 8)?
11. **Exceptions.** Each `arch-exception` or `eslint-disable`: does the reason hold? A size exception names its count; a change that grows the file or function past it re-judges it, and says the new count (R-495: two went stale unnoticed).
12. **Guidance.** A gap in `docs/architecture.md` or `docs/lessons.md` this change revealed.
13. **Work per row** (ADR 186). A scan of a list (`find`, `some`, `filter`, `includes`, `indexOf` over the rows, the selection or the tasks) inside a loop over a list, or in a function called once per row (a row's computed, a `map` over the rows), unless it reads a `Set` or `Map`: say what it costs at 10,000 (the iPhone check's P1: 5–8 s).

Don't report taste or propose features. A rule can be wrong for a case: say so as a `guidance` finding.

## The result

```json
{
  "head": "the commit you reviewed: `git rev-parse HEAD`, run before reading the diff",
  "verdict": "clean | findings",
  "summary": "what the change does; the sweep: each search and its count",
  "findings": [
    {
      "id": "F1",
      "kind": "owner | layer | one-way | write | special-case | class | test | spec | leftover | guard | exception | guidance | per-row",
      "severity": "blocker | should-fix | note",
      "file": "path/from/repo/root.ts",
      "line": 123,
      "finding": "what is wrong, in one or two sentences",
      "fix": "what to do instead, naming the owner or pattern"
    }
  ]
}
```

- **blocker:** must be fixed before the push; if you think the reviewer is wrong, ask the owner.
- **should-fix:** fix it, or defer it to the backlog with a reason.
- **note:** information; it doesn't block.

`verdict` is `clean` only with no blocker or should-fix.
