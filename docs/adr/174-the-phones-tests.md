# 174. The phone's tests: a phone project for the tagged tests, phone-width snapshots, and checks by hand at the exit

- Status: accepted (by owner, 2026-10-22, in conversation: Q92 option 2 of `docs/reviews/2026-10-22-phase-5-decisions.md`, with the checks by hand at the exit); the details below the choice (the tag, the device, the chooser's rule, the list of checks) accepted (by owner's delegation, 2026-10-20), D38; decision 4 amended 2026-10-22 (review F1 of 899297f: the map can't see phone tests), D42; amended by ADR 205 (decision 4: no phone tests in verify:fast)
- Date: 2026-10-22

## Context

The end-to-end tests run in Chromium and WebKit at a desktop size with a mouse. Nothing tests the app at a phone's width or by touch, and the touch tests written for R-206 and the iPhone's two bugs dispatch pointer events by hand (`tests/e2e/support/touch.ts`). Running every end-to-end test a third time costs about half again a full run (R-204) and mostly re-proves behaviour tested at its owning layer. Emulation can't show iOS's own behaviour: the soft keyboard, Safari's storage, the camera.

## Decision

1. **A third Playwright project, `phone`**: WebKit with an iPhone's size and touch (`devices['iPhone 15']`), running only the tests tagged `@phone`: the phone's own behaviour (each ID of [UI-24]–[UI-27], [UI-32], [UI-83]–[UI-91] where it is the phone's) and a smoke test of each screen. The desktop projects skip `@phone` tests, and the phone project runs nothing else. A test is tagged in its title, so `spec:check` sees it as any other.
2. **The touch helpers stay one module** (`tests/e2e/support/touch.ts`), used by the phone project through Playwright's own touch (`tap`) where it suffices and by the dispatched events where a gesture needs a press held or moved.
3. **Snapshots at the phone's width**: the visual config renders every story that the phone shows at 390px too, beside the desktop's, macOS only as today.
4. **`verify:fast` runs every phone test whenever it runs end-to-end tests**, and the full run runs the whole project. The coverage map is recorded in Chromium only (its JS coverage), so it can't say what a `@phone` test covers; until it can (B-45: record them in a Chromium project at the phone's size), all of them run, a few dozen at most, and a fast run notes that it did (`ranPhone`), so a phone failure in the full run is never an escape. The full run's WebKit handling (faults, kept traces) covers the phone project (`WEBKIT_PROJECTS`, `scripts/test-impact/phone.ts`).
5. **Checks by hand at Phase 5's exit**, on the owner's iPhone in the installed app, listed in `docs/phases.md`: the soft keyboard opens on every field a control focuses (R-208); a long-press menu acts on the row pressed (R-206); the camera scans *Add a device*'s code (ADR 171); the data survives a force-quit and a week away; a Safari tab and the installed app keep separate data (Q97); the speed (Q100).

## Where this lives

- `playwright.config.ts` (the project), `tests/e2e/support/touch.ts`, `tests/visual/` (the width), `scripts/verify-fast.ts` and `scripts/test-impact/phone.ts` (the project in the fast tier, `ranPhone`, the WebKit projects), `docs/phases.md` (the checks).
- Spec: none of its own; the IDs it tests are [UI-24]–[UI-27], [UI-32], [UI-83]–[UI-91].

## As built

- Decision 3 (R-323, 2026-11-02): the visual config's `phone` project draws every story at 390×844 with the page marked as the phone's arrangement under a finger (`tests/visual/phone.ts`), but those the phone never shows, each named with its reason (`DESKTOP_ONLY`); a name that matches no story fails the run. A new story is covered by default. The five stories' own 390px variants stay: each draws a state the phone alone has (Settings one screen at a time, the selection bar, the phone's bar, the list at the largest text), so the phone project draws them again only as a story like any other (review F3 of 234fcdd).

## Sync impact

None.

## Consequences

- A full run grows by the phone project's tests only (a few dozen), not by half.
- A rule that differs on the phone must be tagged to be tested there; a desktop test never proves the phone.

## Revisit if

A phone bug reaches the owner that a desktop test would have caught at the phone's width (then more tests run there), or the project's time passes a fifth of a full run.
