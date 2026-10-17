# 109. Tailwind out, its reset kept as our own (R-32, Q19, Q20)

- Status: **accepted (by owner: Q19 and Q20 in `docs/reviews/2026-10-01-decisions.md`, 2026-10-01; the reset's two lint exemptions in conversation, 2026-10-14)**. Built (2026-10-14).; amended by ADR 111
- Date: 2026-10-14
- Amends: ADR 018 (its build tools: Tailwind v4, `@vue/test-utils` and `happy-dom` leave)

## Context

Q19: remove Tailwind, but keep its reset as our own `reset.css`, copied verbatim; the snapshots must stay identical. Q20: remove `@vue/test-utils` and `happy-dom` (no component tests; logic in `.ts` with unit tests). The app wrote its own CSS with tokens everywhere; Tailwind gave it only its reset and some accidental utility classes. Measured 2026-10-14 by building the app and the stories with Tailwind (4.3.3) and reading what it emitted:

- **the preflight** (`@layer base`), and **a theme layer** with the variables the preflight reads (`--default-font-family`, `--default-mono-font-family`, `--font-sans`) and the ones `@theme inline` restated from the tokens;
- **utilities** for words its source scan found (`flex`, `hidden`, `static`, …), and the `--tw-*` plumbing and `@property` rules they use. Asked in the browser which of them matched an element in any story: `sr-only` (Chip's open-subtasks label), `static` (the view editor's rule pills), `grow` (SettingsBox) and `filter` (Settings → Views). `static` and `filter` had no effect (`position: static` is the default; the filter's empty variables give `none`); SettingsBox's own scoped `.grow` already set `flex: 1`; Tailwind's `sr-only` added `margin: -1px`, `padding: 0` and `border-width: 0` to Chip's own scoped rule.

## Decision

1. **`packages/ui/src/styles/reset.css`** is Tailwind 4.3.3's `preflight.css` as shipped, with its comments and MIT notice; the one edit is its `--theme(…)` helper written as the `var(…)` Tailwind compiled it to. Before it, a theme layer with the variables exactly as Tailwind emitted them (most restate a token and are overridden by `tokens.css`, which is unlayered). `@layer theme, base;` keeps the cascade as it was: the reset and `app.css`'s base rules lose to every component's rule.
2. **`app.css`** imports `reset.css` first, then the tokens and the fonts; `@import 'tailwindcss'`, `@source` and `@theme inline` go. The Vite plugin leaves `apps/app/vite.config.ts` and `packages/ui/histoire.config.ts`; `tailwindcss`, `@tailwindcss/vite`, `@vue/test-utils` and `happy-dom` leave `package.json`.
3. **Chip's `sr-only`** keeps the three properties Tailwind's added, so nothing on screen changes.
4. **The reset's lint exemptions (the owner's choices, 2026-10-14):** `stylelint.arch.config.js` exempts `reset.css` from the token rule (`declaration-property-value-allowed-list`: its fallbacks name system fonts and sizes), as it exempts `tokens.css`; `stylelint.config.js` exempts it from four style rules whose fixes would change what WebKit does or the file's text (`value-keyword-case`, `property-no-vendor-prefix`, `declaration-empty-line-before`, `declaration-property-value-keyword-no-deprecated`). Every other rule checks it.
5. **knip** read `app.css`'s font imports through Tailwind's plugin; it now names the three `@fontsource` packages as used (`knip.jsonc`, with the reason).
6. **The spec's token block** (`docs/spec/ui.md`, "Tokens") becomes a link to `tokens.css`, the one source.

## Built (2026-10-14), and what makes each part true

- **Nothing visible changed:** every snapshot compared strictly (`VISUAL_STRICT_STORIES` set to every story, ADR 103's comparison): 97 of 97 identical, after one fix to the harness below. Every element's computed style and box in the stories that differed at first were compared, old build against new, in the browser: identical.
- **The harness photographs the settled page** (`tests/visual/stories.spec.ts`): measured, Chromium leaves a native select's text 1px higher until the next restyle when the styles are in place at its first layout, and the old build's stylesheets happened to arrive later. Any restyle of the root settles it (an unused custom property, set and removed); the old build is unchanged by it. With the harness settling every page, the old code fails one committed picture (the view editor's question, whose selects were photographed unsettled) and the new code the same one, pixel-equal but for 132 values at most 2 levels apart; that picture is re-recorded.
- **Q20:** no file imported either test package (searched); `arch:check`'s unused dev dependencies went 2 → 1.

## Consequences

The app's CSS is its own: tokens, the reset and the components' scoped styles. A utility class name in a template no longer gets Tailwind's rule by accident. The type scale, radii and shadows (the rest of R-32) are chosen next, with renders.

## Revisit if

A browser engine needs a reset rule Tailwind later adds: update `reset.css` by hand, from Tailwind's preflight, and say so here.
