# 110. `npm run visual -- --update` compares a changed component's stories strictly

- Status: **accepted (by owner, 2026-10-14, in conversation)**. The owner accepted the proposal (guidance log, R-31's rest: `--update` re-records the stories ADR 103 compares strictly); shown the measurement below, the owner chose this mechanism (a strict comparison in update mode) over the one first described (`--update-snapshots=all` for those stories).; superseded by ADR 134 (the process is in `docs/process.md`)
- Date: 2026-10-14
- Amends: ADR 103 (its "Clarified when built" tells the author to keep a change with `npm run visual -- --update`, which could keep a changed picture stale)

## Context

`npm run visual -- --update` passed Playwright's `--update-snapshots`, which rewrites only the pictures that fail their comparison. Without ADR 103's strict stories named, that comparison is the loose one (`maxDiffPixelRatio: 0.002`), so a small real change was kept as the old picture and nothing was reported: R-31's "Set with P" switch (a 40×22 control and a word) was missed so (pattern K). ADR 103 makes `verify:fast` fail such a change, but its way to keep the change was this same `--update`.

Measured 2026-10-14 (Playwright 1.63.0, the 97 story pictures):

| | the current `--update` | `--update-snapshots=all` | `--update` with the changed components' stories compared strictly |
|---|---|---|---|
| an unchanged tree | 0 rewritten | **5 rewritten** (anti-aliasing: DragOverlay, HelpScreen, three ViewEditor) | 0 rewritten, with those five stories and the Switch's named strict |
| Switch's knob 16 → 12px (8 pictures show a switch) | **0 rewritten** (all 8 kept stale) | (rewrites all) | 8 rewritten |
| Switch's knob 1px lower | 0 | (rewrites all) | 0: under the strict bound, which `verify:fast` applies too |

## Decision

1. **With `--update`, the stories that render a component changed in the tree are compared strictly** (`strictStories`, ADR 103: `.vue` files under `packages/ui/src/components` changed since the last push, committed or not (against HEAD before the amendment below), new ones included, and the stories that import them through components; the bound is ADR 103's `STRICT_COMPARISON`). Playwright then rewrites each of their pictures that a change moved past that bound. Every other story keeps the default comparison.
2. **Not `--update-snapshots=all`**: it rewrites anti-aliasing noise (5 of 97 pictures on an unchanged tree), which would land in a commit's diff; and the strict bound is the one `verify:fast` enforces, so a picture `--update` keeps is one `verify:fast` passes.
3. The run says which stories it compared strictly.

## Where this lives

`visualRun(argv, changedStories)` in `scripts/test-impact/strict-snapshots.ts` (the arguments and environment `npm run visual` adds: with `--update`, `--update-snapshots` and `STRICT_STORIES_ENV` from `strictStories`), tested in `scripts/test-impact/strict-snapshots.test.ts`; `scripts/visual.ts` only wires it; `tests/visual/stories.spec.ts` already compares the stories named in `STRICT_STORIES_ENV` strictly. `docs/architecture.md` §1's "Which tests a change can affect" row names it. Tooling only; no product code, no spec ID.

## Sync impact

None.

## Consequences

- Pattern K's habit (delete a changed component's pictures, then record) is no longer needed for `--update` to rewrite a changed component's stories; a change outside components (a token in `tokens.css`, the reset) is still compared loosely by `--update`, so for those the habit stands (R-32's type scale re-records by deleting).
- A change under the strict bound is kept as the old picture, as `verify:fast` passes it.
- The changed components are read against HEAD, so `--update` sees them only before the component change is committed (as `verify:fast` does, which must pass before the commit). Run after that commit, it compares loosely again; then the habit (delete, then record) applies (review note F1 of `8825576`). **Amended (by owner, 2026-10-31, in conversation: "yes, fix the snapshot tool"):** read against what is pushed instead (`changesAgainstUpstream`, `scripts/lib/git.ts`: the commits not yet pushed and the working tree; HEAD without an upstream), so a component change already committed is still compared strictly; the icon change (d43dd97) had to be uncommitted to be re-recorded. `verify:fast` reads the same, so it compares those stories strictly too until the push.

## Revisit if

A change outside `packages/ui/src/components` is kept stale by `--update` again (then name the stories a `tokens.css` or `reset.css` change reaches too), or ADR 103's bound changes.
