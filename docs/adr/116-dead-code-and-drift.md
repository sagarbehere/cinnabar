# 116. R-33: dead code and doc drift; every component drawn in a story; ui's exports held by knip

- Status: **accepted (by owner, 2026-10-15, in conversation)**: decision 3 ("drawn by some story") and decision 4 ("trim and guard"), each chosen from three options as written there; decisions 1–2 are the review's own plan for R-33 ("Canonical": delete the dead code, fix the comments, correct the docs with ADR back-links), which the owner's rule of 2026-10-12 (every finding addressed) covers.; amended by ADR 117
- Date: 2026-10-15
- Amends: none

## Context

R-33 (`docs/reviews/2026-10-01-architecture-review.md`) listed dead code, stale comments and doc drift found on 2026-10-01. Re-checked against the code on 2026-10-15, nine of its items were already gone (`tasksViewJsonColumns`, `CoreOptions.weekStart`, Toast's `dismiss`, the empty `dates.test.ts` and `--passWithNoTests`, the stale comments in `adapter.ts`, `tasks-view.ts`, `tasks.ts`, `views.ts` and ui's index; `grip` is now drawn, `InheritableField` moved to filter and is used). What is left:
- dead code: `SYSTEM_COLUMNS` (`packages/storage/src/schema.ts`, no reader); the quick filter's test for the text "all tasks" (`packages/core/src/quick-filter.ts`), which no filter text parses to; `OutlineItem`'s one-variant `kind: 'task'` (`packages/core/src/display.ts`, read in two places that test it against its only value); `views.ts` compiling `MATCH_ALL` to get `'1'`;
- docs: ADR 020's ⌘8 for All tasks (⌘7 since ADR 031, which didn't link to it), ADR 014's `todos-agent`, data-model's `default` for `default_value`, ui.md's list of components that were never built, ADR 042's path of the coverage map;
- [UI-28] says every component has a story, but ten components have none of their own; each is drawn inside a parent's story (CommandButton, DateFieldRow, DatePicker, HelpPage, HelpText, InheritedFrom, LingerRing, Pane, SettingsList, ViewSettings). No test checks it;
- ui's two barrels (`packages/ui/src/index.ts`, `packages/ui/src/logic/index.ts`) export about 16 components and types and about 100 logic names that nothing outside ui imports. knip doesn't report them: a workspace's entry files count as its public surface unless `includeEntryExports` is on.

## Decision

1. **The dead code goes**: `SYSTEM_COLUMNS`; the quick filter's "all tasks" test, once a probe shows no text reaches it; `OutlineItem.kind` and its two readers' test of it; the `MATCH_ALL` compile, its `'1'` written as such.
2. **The docs are corrected** with dated correction notes in the ADRs (as ADR 036's), and back-links where an ADR changed another (ADR 031 ↔ ADR 020).
3. **[UI-28] reads: every component is drawn in a story, its own or a parent's** (the owner's choice of "drawn by some story", over a story each or no test). A test fails on a component that no story draws, directly or through a parent. No new stories or snapshots.
4. **ui's barrels export only what the app, the tests and the stories use, and knip's `includeEntryExports` is on for `packages/ui`**, so a new unused export is counted by `arch:check` (the owner's choice of "trim and guard", over trimming once or leaving the barrels as a public surface).

## Built

(As each unit lands: what in the code makes each decision true, and the test file.)
- **The docs (decision 2)** (this unit's commit): the corrections in ADR 014, ADR 020 (with ADR 031's `Amends` line and ADR 020's back-link), ADR 042, `docs/spec/data-model.md` (`property_def`'s columns: `default_value`, and `creation_undone`, also missing) and `docs/spec/ui.md` ("Components": a pointer to `packages/ui/src/components/` in place of the old list).
- **The dead code (decision 1)** (this unit's commit): `SYSTEM_COLUMNS` removed (`packages/storage/src/schema.ts`; exported through storage's index, so knip counted it as public); the quick filter's `!/^all tasks$/i` test removed (`packages/core/src/quick-filter.ts`): probed first, "all tasks" in any case doesn't parse (it fails at "tasks", or at "A" as no field), while `#` and `# all tasks` parse to the empty filter, so the test was always true where it ran; `OutlineItem.kind` removed (`packages/core/src/display.ts`), with its two readers' test of it (`display.ts`'s flat mode, `apps/app/src/state/linger.ts`'s `matchedInView`) and three literals that built it (`packages/ui/src/logic/rows.test.ts`, `packages/ui/src/logic/drag.test.ts`, `packages/ui/src/stories/TaskList.story.vue`; `ListRow.kind`, which has several variants, stays); `applyViewToTasksTx` (`packages/core/src/views.ts`) selects by id alone, without compiling `MATCH_ALL` to a constant `1`. No behaviour changes; the existing tests of each path hold it ([UI-59] `packages/core/src/quick-filter.test.ts`, the outline's in `packages/core/src/display.test.ts`, drops in `packages/core/src/views.test.ts`).
- **Every component drawn in a story (decision 3)** (this unit's commit): [UI-28] reworded in `docs/spec/ui.md`; its `(manual: …)` marker became a sentence of the rule, since both halves are now checked. `componentsNoStoryDraws(files)` in `scripts/test-impact/strict-snapshots.ts` names each `.vue` file under `packages/ui/src/components/` that no `.story.vue` reaches through relative `.vue` imports, a story's helpers (`ThemePair.vue`) and folders included; it shares the walk (`drawnBy`) with ADR 103's `storiesRendering`, and `storyAndComponentFiles(repo)` with `strictStories`. Tests: [UI-28] in `tests/integration/stories.test.ts`, the repo's own tree at zero (in `tests/`, since `spec:check` reads spec IDs only from `packages/`, `apps/` and `tests/`, `TEST_GLOBS`, and Playwright's visual run would load a `.test.ts` under `tests/visual/`); the function's cases in `scripts/test-impact/strict-snapshots.test.ts`, a synthetic tree (a component reached only through a parent, a helper or a cycle passes; an orphan and what only it imports are named). Broken once with a component no story reaches (`NoStory.vue`: named, the test failed) and once with a walk that follows only a story's direct imports (four tests failed). "Drawn" means imported: a component a story imports but never shows (a branch behind a `v-if` no story's state reaches) passes. The visual-change half is checked by `spec:check` itself on each commit (`checkDiff`, tested in `scripts/spec-check/lib.test.ts`).
- **ui's exports held by knip (decision 4)** (this unit's commit): `packages/ui/src/index.ts` lists the 23 components the app draws (11 components and 8 types nothing outside ui imported are gone from it), and `packages/ui/src/logic/index.ts` names the 74 logic names the app imports, module by module, in place of 19 `export *` lines (`builder.ts` no longer reached from it). Code inside ui imports the module itself (nothing in ui imported either barrel). Of the 17 declarations nothing imported at all, 13 lost their `export` (each is read in its own file: `valueText`, `luminance`, `ruleValueText`, `KEY_LAYERS`, `rowKey`, `BuilderItem`, `ChipKind`, `KeyOutcome`, `SummaryPart`, `DetailTask`, `SidebarView`, `SidebarGroup`, `SidebarDrop`); `ICON_NAMES` is gone, since only the type read it (`IconName` is now the union itself); `DropPlacement` in `drag.ts` was a second copy of core's (`packages/core/src/tasks.ts`), and ui takes core's; Histoire's two (`histoire.config.ts`'s `default`, `setupVue3`) are exempt (below). `knip.jsonc`: `includeEntryExports: true` for `packages/ui`, and `ignoreIssues` (exports) for `histoire.config.ts` and `src/stories/setup.ts`, which Histoire loads by name; the redundant `src/index.ts` entry (package.json's exports make it one) is gone. Run on cases first: the trimmed tree reports nothing in ui; `Checkbox` put back in the root barrel and a new unused `PROBE_MS` in `timing.ts` were both reported. `arch:check` counts it (`unused/exports`); the baseline lost `contrast.ts`'s count (962 → 961). `docs/architecture.md` §6 names the setting.

## Where this lives

`packages/storage/src/schema.ts`, `packages/core/src/quick-filter.ts`, `packages/core/src/display.ts`, `packages/core/src/views.ts`, `apps/app/src/state/linger.ts` (decision 1); the ADRs and spec files named above (decision 2); `docs/spec/ui.md` [UI-28] `scripts/test-impact/strict-snapshots.ts` (the walk ADR 103 built for the stories) and `tests/integration/stories.test.ts` (decision 3); `packages/ui/src/index.ts`, `packages/ui/src/logic/index.ts`, `knip.jsonc` (decision 4). `docs/architecture.md` §6 names the knip setting.

## Sync impact

None.

## Consequences

R-33 closes. A component drawn by no story, and an export of ui that nothing uses, are caught by checks rather than by the next review.

## Revisit if

A component can't be drawn in any story (it needs the whole app), or another package's barrel grows the same way.
