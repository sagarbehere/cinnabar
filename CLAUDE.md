# CLAUDE.md

## What this is
Local-first E2EE todo app (Tauri 2 + Vue 3, SQLite, Evolu sync). Source of truth: `docs/`. Start at docs/README.md.
Current phase: `docs/status.json`. Phase gates and exit criteria: docs/phases.md.
**Where we are and what to do next: docs/progress.md.** Read it first; update it before ending a session that changed the state.

## Non-negotiables
- Spec first: behavior changes edit docs/spec/* (with [AREA-NN] IDs) BEFORE code, in the same commit.
- Tests name the spec IDs they cover: it('[DROP-04] ...').
- `npm run verify` must pass before you say you're done.
- Never hand-edit docs/generated/*. Run `npm run docs:gen`.
- No colors/fonts/radii outside packages/ui/tokens.css.
- UI never calls mutations directly — only commands from packages/core/commands.
- `core` and `filter` never import Vue, Tauri, DOM, or Evolu (only the StorageAdapter interface, `@cinnabar/storage/adapter`).
- Every user action has a command and a keyboard path.
- Decisions: write an ADR with status `proposed`; never mark ADRs accepted.
- Unsure? Add to docs/open-questions.md and ask. Do not invent behavior.
- The display name appears only in packages/core/src/app-info.ts.

## Tooling notes
- npm workspaces (ADR 015), Node pinned in .nvmrc. Run a package script with `npm run <x> -w @cinnabar/<pkg>`.
- TypeScript 7 (`@typescript/native`, the `tsc` binary) does all type checking. The `typescript` package is aliased to `@typescript/typescript6` (binary `tsc6`) only because tools like typescript-eslint, dependency-cruiser and later vue-tsc need the classic TS API, which TS 7 doesn't ship. Same setup as the Evolu repo.
- Two development machines, the Mac and a Linux VPS (see docs/progress.md → Resuming a session): pull before starting. `E2E_WORKERS` overrides the Playwright worker count, and `E2E_SLOW_MACHINE=1` tests a pre-built app with longer waits (both set on the VPS). On the VPS, run only the affected E2E files while iterating; the full `npm run verify` takes ~12 min there. Visual snapshots run only on macOS.
- npm 11 blocks dependency install scripts until approved: `npm install-scripts ls`, then `approve` or `deny`. Approvals live in package.json `allowScripts` and are pinned to exact versions.

## Commands
npm run verify (everything below) | npm test | npm run e2e | npm run visual (-- --update) | npm run story | npm run dev
npm run spec:check | npm run phase:exit | npm run docs:gen | npm run docs:check | npm run gen | npm run bench | npm run schema:snapshot
macOS app: `cd apps/app && npx tauri build --debug --bundles app` (or `npx tauri dev`).
Dev-only URL hooks: `?seed=fixture&today=2026-09-27` (fixture data, fixed date), `?seed=large`, `?linger=1500` (shorter leave-the-view countdowns).

## Done checklist (put in every summary)
Spec IDs touched · tests added/changed · CHANGELOG entry · ADRs · deviations from docs/design · open questions.
