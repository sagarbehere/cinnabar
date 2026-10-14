# 018. Phase 2 UI stack and dependencies

- Status: accepted (by owner, 2026-09-27); amended by ADR 109 (Tailwind, `@vue/test-utils` and `happy-dom` removed; its reset kept as `reset.css`)
- Date: 2026-09-27

## Context

Phase 2 builds the macOS app (docs/phases.md): Vue components in `packages/ui`, the app in `apps/app` (Tauri 2 plus a web build used for end-to-end tests and, later, the iPhone PWA), and the Evolu storage adapter. The brief names Reka UI, TanStack Virtual, chrono-node, Tailwind v4 and Histoire. Any new runtime dependency needs an ADR (§17.3).

## Decision

Runtime dependencies:

| Package | Where | Why | License |
|---|---|---|---|
| `vue` | ui, app | ADR 002 | MIT |
| `reka-ui` | ui | Accessible, keyboard-operable primitives for comboboxes and the palette ([CMD-13]); named in the brief | MIT |
| `@tanstack/vue-virtual` | ui | Virtualized task list ([UI-29]); named in the brief | MIT |
| `chrono-node` | ui | Natural-language dates in the do-date picker ([CMD-14]); named in the brief | MIT |
| `@lucide/vue` | ui | Icons (inbox, star, calendar, flag, chevrons…), tree-shaken per icon | ISC |
| `@fontsource/newsreader`, `@fontsource/instrument-sans`, `@fontsource/jetbrains-mono` | ui | The "Paper" fonts, self-hosted so the offline-first app never fetches fonts from the network | OFL-1.1 |
| `@evolu/common`, `@evolu/web` | storage | The Evolu adapter (ADR 004, ADR 014) | MIT |
| `@tauri-apps/api` | app | Tauri 2 (ADR 001) | MIT/Apache-2.0 |

Build and test tools (devDependencies, no ADR needed, listed for context): Tailwind v4 (`tailwindcss`, `@tailwindcss/vite`), `vite`, `@vitejs/plugin-vue`, `vue-tsc`, `histoire` + `@histoire/plugin-vue`, `@playwright/test`, `@vue/test-utils`, `happy-dom`, `postcss-html`, `@tauri-apps/cli`.

**Vite 7, not 8:** Histoire 1.0.0-beta.1 (current) requires Vite ^7.3. Nothing in the app needs Vite 8, so the UI packages use Vite 7.3.

## Consequences

- Histoire is a beta; if it blocks, Storybook for Vue is the fallback, which would need a new ADR.
- Icons and fonts ship with the app; the web build stays fully usable offline once cached.
- Tailwind v4 reads the design tokens from `packages/ui/tokens.css` through `@theme inline`, so tokens stay the single source ([UI-01]).

## Revisit if

Histoire ships a Vite 8-compatible release (move to Vite 8), or it can't produce stable visual snapshots.
