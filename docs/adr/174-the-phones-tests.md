# 174. The phone's tests: a phone project for the tagged tests, phone-width snapshots, and checks by hand at the exit

- Status: accepted (by owner, 2026-10-22, in conversation: Q92 option 2 of `docs/reviews/2026-10-22-phase-5-decisions.md`, with the checks by hand at the exit); the details below the choice (the tag, the device, the chooser's rule, the list of checks) accepted (by owner's delegation, 2026-10-20), D38
- Date: 2026-10-22

## Context

The end-to-end tests run in Chromium and WebKit at a desktop size with a mouse. Nothing tests the app at a phone's width or by touch, and the touch tests written for R-206 and the iPhone's two bugs dispatch pointer events by hand (`tests/e2e/support/touch.ts`). Running every end-to-end test a third time costs about half again a full run (R-204) and mostly re-proves behaviour tested at its owning layer. Emulation can't show iOS's own behaviour: the soft keyboard, Safari's storage, the camera.

## Decision

1. **A third Playwright project, `phone`**: WebKit with an iPhone's size and touch (`devices['iPhone 15']`), running only the tests tagged `@phone`: the phone's own behaviour (each ID of [UI-24]–[UI-27], [UI-32], [UI-83]–[UI-91] where it is the phone's) and a smoke test of each screen. The desktop projects skip `@phone` tests, and the phone project runs nothing else. A test is tagged in its title, so `spec:check` and the coverage map see it as any other.
2. **The touch helpers stay one module** (`tests/e2e/support/touch.ts`), used by the phone project through Playwright's own touch (`tap`) where it suffices and by the dispatched events where a gesture needs a press held or moved.
3. **Snapshots at the phone's width**: the visual config renders every story that the phone shows at 390px too, beside the desktop's, macOS only as today.
4. **The chooser knows the third project** (`scripts/test-impact/choose.ts`): a change to a file a `@phone` test covers runs it in `verify:fast`; the full run runs the whole project.
5. **Checks by hand at Phase 5's exit**, on the owner's iPhone in the installed app, listed in `docs/phases.md`: the soft keyboard opens on every field a control focuses (R-208); a long-press menu acts on the row pressed (R-206); the camera scans *Add a device*'s code (ADR 171); the data survives a force-quit and a week away; a Safari tab and the installed app keep separate data (Q97); the speed (Q100).

## Where this lives

- `playwright.config.ts` (the project), `tests/e2e/support/touch.ts`, `tests/visual/` (the width), `scripts/test-impact/choose.ts` (the project's tests and its tier), `docs/phases.md` (the checks).
- Spec: none of its own; the IDs it tests are [UI-24]–[UI-27], [UI-32], [UI-83]–[UI-91].

## Sync impact

None.

## Consequences

- A full run grows by the phone project's tests only (a few dozen), not by half.
- A rule that differs on the phone must be tagged to be tested there; a desktop test never proves the phone.

## Revisit if

A phone bug reaches the owner that a desktop test would have caught at the phone's width (then more tests run there), or the project's time passes a fifth of a full run.
