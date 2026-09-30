# CLAUDE.md

## What this is
Local-first E2EE todo app (Tauri 2 + Vue 3, SQLite, Evolu sync). Source of truth: `docs/`. Start at docs/README.md.
Current phase: `docs/status.json`. Phase gates and exit criteria: docs/phases.md.
**Where we are and what to do next: docs/progress.md.** Read it first; update it before ending a session that changed the state.

## Non-negotiables
- Spec first: behavior changes edit docs/spec/* (with [AREA-NN] IDs) BEFORE code, in the same commit.
- Tests name the spec IDs they cover: it('[DROP-04] ...').
- `npm run verify` must pass before you say you're done. On the VPS, where it takes ~11 min, the owner chose (2026-09-29): before each commit `npm run verify:quick` (~1 min) plus the E2E files for the areas you changed, in both browsers; after pushing, `npm run verify:commit` in the background (full verify of that commit in a separate checkout); report a failure at once and fix it next; a session ends only when a full verify has passed on its last commit.
- Never hand-edit docs/generated/*. Run `npm run docs:gen`.
- No colors/fonts/radii outside packages/ui/tokens.css.
- UI never calls mutations directly — only commands from packages/core/commands.
- `core` and `filter` never import Vue, Tauri, DOM, or Evolu (only the StorageAdapter interface, `@cinnabar/storage/adapter`).
- Every user action has a command and a keyboard path.
- Decisions (owner's rule, 2026-09-30): an ADR comes before the code. If the conversation settled every point, write it as `accepted (by owner, <date>, in conversation)` and build. If it has details the owner hasn't seen, write it as `proposed`, show it, and build only after the owner accepts. If a point isn't settled, ask; don't decide it in the ADR. Never mark an ADR accepted on your own judgement.
- Unsure? Add to docs/open-questions.md and ask. Do not invent behavior.
- The display name appears only in packages/core/src/app-info.ts.

## Tooling notes
- npm workspaces (ADR 015), Node pinned in .nvmrc. Run a package script with `npm run <x> -w @cinnabar/<pkg>`.
- TypeScript 7 (`@typescript/native`, the `tsc` binary) does all type checking. The `typescript` package is aliased to `@typescript/typescript6` (binary `tsc6`) only because tools like typescript-eslint, dependency-cruiser and later vue-tsc need the classic TS API, which TS 7 doesn't ship. Same setup as the Evolu repo.
- Two development machines, the Mac and a Linux VPS (see docs/progress.md → Resuming a session): pull before starting. `E2E_WORKERS` overrides the Playwright worker count, and `E2E_SLOW_MACHINE=1` tests a pre-built app with longer waits (both set on the VPS). Visual snapshots run only on macOS.
- npm 11 blocks dependency install scripts until approved: `npm install-scripts ls`, then `approve` or `deny`. Approvals live in package.json `allowScripts` and are pinned to exact versions.

## Commands
npm run verify (everything below) | npm run verify:quick (all but E2E and visual) | npm run verify:commit (full verify of a commit in ~/cinnabar-verify) | npm test | npm run e2e | npm run visual (-- --update) | npm run story | npm run dev
npm run spec:check | npm run phase:exit | npm run docs:gen | npm run docs:check | npm run gen | npm run bench | npm run schema:snapshot
macOS app: `cd apps/app && npx tauri build --debug --bundles app` (or `npx tauri dev`).
Dev-only URL hooks: `?seed=fixture&today=2026-09-27` (fixture data, fixed date), `?seed=large`, `?linger=1500` (shorter leave-the-view countdowns).

## Done checklist (put in every summary)
Spec IDs touched · tests added/changed · CHANGELOG entry · ADRs · deviations from docs/design · open questions.
