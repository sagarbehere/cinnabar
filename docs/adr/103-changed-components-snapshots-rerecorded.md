# 103. A changed component's snapshots are compared strictly before a commit

- Status: **accepted (by owner, 2026-10-13, in conversation)**. The owner accepted the guard ("a commit that changes a component is refused unless the snapshots of the stories that show it were re-recorded"), then, shown the measurement, this mechanism as written: re-record and compare strictly, no escape line. Built as the same check without re-recording ("Clarified when built"), reported to the owner in the session's summary, 2026-10-13 (review note of `a34e3ae`); amended by ADR 110 (`npm run visual -- --update` compares the same stories strictly, so it rewrites a change to them).; superseded by ADR 134 (the process is in `docs/process.md`) Amended 2026-10-31 (by owner, in conversation, ADR 110's amendment): the changed components are read against what is pushed.; amended by ADR 205 (verify:fast's snapshot step retired; `visual -- --update` keeps the strict comparison)
- Date: 2026-10-13
- Amends: ADR 048 (the snapshot step of `verify:fast`), guidance log pattern K (the habit becomes a check).

## Context

Pattern K: `toHaveScreenshot` passes a picture whose pixels differ by less than its per-pixel threshold, or in fewer than `maxDiffPixelRatio: 0.002` of them, so a pale tint or a small control can change without failing. The habit (delete a changed component's snapshots, re-record, look) failed twice: in 2026-10-01 (the row editor's tints) and in R-11 e (`d4df9ac`, ADR 100), whose `ViewEditor.vue` change left the editor's four snapshots showing the old chip checkboxes until R-25 unit 4 re-recorded them.

The guard as proposed ("re-recorded in the same commit") can't be read from the commit: re-recording a story that didn't change writes the same bytes, so git sees nothing. So the check must re-record and compare itself. Measured on the two cases at hand (R-25 unit 4), counting pixels whose colour differs in any channel by more than a level:

| | > 16 levels | > 32 | > 64 |
|---|---|---|---|
| `settingsscreen-7`, re-recorded with no change (anti-aliasing) | 56 | 26 | 0 |
| `vieweditor-0` (the stale chips) | 10,378 | 4,983 | 4,115 |

The stale editor differed in 4,115 pixels by more than 64 levels: under the 0.002 allowance (6,451 pixels for that picture), which is why the check passed it.

## Decision

*As built, decisions 1, 2 and 4 are made by a strict comparison in the existing snapshot run, not by re-recording; the decisions are kept as the owner accepted them, and "Clarified when built" below says what the code does.*

1. **When `verify:fast` runs the snapshots** (a change a story can see, ADR 048), it also re-records the snapshots of every story that renders a component changed in the tree (a `.vue` file under `packages/ui/src/components`, against what is pushed, committed or not: against HEAD until ADR 110's amendment of 2026-10-31; a story renders a component when its file imports it, directly or through other components), and compares each new picture with the committed one strictly: **more than 100 pixels differing by more than 16 levels** in any channel fails the step, naming the stories. (Anti-aliasing measured 56 pixels; the threshold is ~2× that, and a real change of a pale tint or a control's look covers far more.)
2. **A re-recording within that bound is thrown away** (the committed picture stays), so noise never churns the tree. One that fails is left in the working tree for the author to look at: keep it (commit it with the `visual-change:` line the commit hook already requires) or restore it.
3. **No escape line**: a picture that really changed is either a change to keep (and say so) or a bug. If the bound proves wrong in use, the threshold changes by ADR, not per commit.
4. The cost: one more snapshot run of the affected stories (the whole run takes 15–17 s today), only when a component changed.

## Clarified when built (2026-10-13)

The same check, made without re-recording: Playwright compares a fresh rendering with the committed picture itself, so the stories that render a changed component are compared strictly in the snapshot run `verify:fast` already makes (no second run, no files written; decision 4's cost is none). Strict is `threshold: 0.06` (about 16 levels, Playwright's per-pixel measure) and `maxDiffPixels: 100`, which binds with the config's ratio (Playwright applies both). Measured with Playwright on the same two cases: the stale editor's four pictures fail (2,749–3,719 pixels), the settings picture's anti-aliasing passes (29 pixels). A failure leaves Playwright's expected, actual and diff pictures in `test-results/`, as any snapshot failure does; to keep the change, `npm run visual -- --update` and commit it with its `visual-change:` line (decision 2's "keep or restore", without the files in the tree).

## Where this lives

`scripts/test-impact/strict-snapshots.ts` (`strictStories(repo)`: the components changed against what is pushed (against HEAD before ADR 110's amendment of 2026-10-31), new ones included, and the stories that import them through components, `storiesRendering`; `STRICT_COMPARISON`, `STRICT_STORIES_ENV`), tested in `scripts/test-impact/strict-snapshots.test.ts`; `scripts/verify-fast.ts` names the stories and passes them to the snapshot run, and `tests/visual/stories.spec.ts` compares them strictly. `docs/architecture.md` §1's "Which tests a change can affect" row names it. Tooling only; no product code.

## Sync impact

None.

## Consequences

- Pattern K becomes a check for the case it missed; the habit in the guidance log points to it.
- A component change costs about 15 s more in `verify:fast`.

## Revisit if

The bound fails good code (noise above 100 pixels at 16 levels), or misses a change that was seen.
