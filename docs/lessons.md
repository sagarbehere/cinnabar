# Lessons: the mistakes that keep happening

The classes of mistake that cost the most here, distilled from two architecture reviews and 219 guidance-log entries (archived in `docs/archive/guidance-log-2026-10.md`; ADR 134). At most 15. Each says how to spot it, what to do, and what guards it. A new lesson closes only by a check or a reviewer item, never by a habit sentence; when one is added, merge or drop one.

1. **The class fixed only where it was named.** The biggest single cause of review 2 (26 of its findings): a fix applied to the instances a review listed, an owner applied where the work happened to be.
   *Do:* before the fix, search for the idea in every form it is written (name, regex, SQL, literal, tuple, another layer's copy), across the repo; fix all; add the guard; write the `Sweep:` block (`docs/process.md`). *Guard:* the reviewer reruns the sweep.

2. **A contract changed in one layer.** Operations moved to ids while commands kept keys (R-113); `Tx` diffed against the stored row while editors kept sending snapshots (R-110). *Do:* change every layer and caller in the same unit, or change the type so old callers don't compile. *Guard:* types; the reviewer asks "who calls this, and what did they send before?"

3. **A fix that writes new copies, or an owner callers can't reach.** The R-01 fix wrote new field lists (R-119); owners were private or in a layer the caller can't import, so callers copied them. *Do:* export the owner, or move it down to the lowest layer that needs it (filter, then core). *Guard:* signatures built from the catalogue they protect; jscpd.

4. **An editor saves what it opened with.** *Do:* send only the fields the person changed since opening (`changedFields`, `rowEditOf`); `Tx` writes only what differs from the stored row. *Guard:* `Tx.changed`; the two editors' saves take only a `Changed<T>`, which only those two diffs and the agent's view edit make (ADR 138, ADR 250), and signature `changed-brand`.

5. **Identity by a value that can change or repeat**: a key, a label, a name, a time. *Do:* ids or counters (§4 rule 5); resolve a key only where a person types it. *Guard:* the `PropId`/`PropKey` types, which stop a key going where an id is meant, and signature `prop-brand`; signature `property-command-by-key`.

6. **A rule only the writer checks.** Sync and import store anything. Views got tolerant readers but settings, sorts and order keys didn't (R-111, R-72, R-116). *Do:* every stored value is read through a reader that tolerates what its write check refuses (reads it as unset or "needs repair", never throws), plus a deterministic repair when it matters. Per value, not per table. *Guard:* `stored-readers.test.ts` (a reader test for every write check, B-04); the import checks ask the readers' decoders.

7. **A second path around the rule.** A drop completed a parent without [TREE-11]'s question; screen switches ran outside the queue (R-95, R-78). *Do:* put the rule in the operation every path calls; before finishing, list every entry point that reaches the effect (keys, clicks, menus, drops, the palette, the agent). *Guard:* operations by id; `tx-call-in-command`; the queue's entry points.

8. **A search, guard or parser built for one form.** Regex signatures matched one idiom (R-71, R-84, R-93); `docs:check` read ADR headers in the form expected. *Do:* before writing a check, list the distinct forms in the corpus (`git grep -o … | sort | uniq -c`) and test each; derive lists from the catalogue, never by hand. *Guard:* each signature's tests name what it must catch and let through.

9. **A test that doesn't prove the fix.** It passed with the fix reverted, or its data never reached the branch. *Do:* revert the fix and watch the test fail before committing; build data the way the app makes it. *Guard:* the reviewer asks for it on a bug fix.

10. **Async work not awaited or read late.** A missing `await`, state read inside a queued job, a wait shorter than the code it checks. *Do:* queue through the store's entry points, pin the target when queuing (ADR 053, 055); poll a condition in tests. *Guard:* `no-floating-promises` at zero; `answersLater` in store tests; signatures `timer-literal`, `e2e-wait-literal`.

11. **A safety claim without a test of the real flow.** ADR 084 said a stale editor couldn't overwrite; its test read just before writing (R-110). *Do:* a claim that something is safe under sync or concurrency has a test of the real sequence (open, edit elsewhere, save), on two replicas when it is about sync. *Guard:* §4 rule 10's coverage test.

12. **A scripted bulk edit.** Rewrites that changed words inside strings and comments, or replaced a reasoned exception. *Do:* rename identifiers with the type checker; read every match that carries a comment; grep the diff's added lines for the new names inside quotes; run the rewritten tests. *Guard:* the reviewer reads the diff.

13. **A finding parked on another finding.** Deferrals to "R-nn" were lost when R-nn closed (R-120, R-122, R-123). *Do:* a deferred item goes to `docs/backlog.md` and nowhere else. *Guard:* the `pre-push` gate refuses a deferral that names no backlog entry (`deferralProblem`, `scripts/review/lib.ts`); every review of the code as a whole reads the backlog first (`docs/reviews/prompt.md`).

14. **A spec example or promise taken as an implementation.** The spec's example `mac-studio` became every device's label; "any property marked with a hotkey" became `'priority'` in code. *Do:* never use an example value as a default; when the spec promises what the model can't hold, ask. *Guard:* signatures `literal-device-label`, `literal-property-key`.

15. **Tooling built with less care than the product.** 8 of review 2's new findings were in the gates (lossy git paths, a premise never checked, five definitions of test code). *Do:* scripts follow the same owners (`scripts/lib/`) and get tests for what they must let through; no new gate without a measured failure and the owner's yes (ADR 134). *Guard:* signature `name-only-outside-lib`; `docs/process.md`.
