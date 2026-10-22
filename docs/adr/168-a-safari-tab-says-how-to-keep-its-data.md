# 168. A Safari tab on iPhone or iPad says how its data is kept (Q97, OQ-19)

- Status: **accepted** (the line, where and when it shows, by owner, 2026-10-20, Q97 (a) of `docs/reviews/2026-10-20-decisions.md`; how a tab is told apart, by owner's delegation, 2026-10-20, D27 of `docs/reviews/2026-10-20-delegated-decisions.md`); amended 2026-10-22 (the words say "on this device", not "this computer", [UI-40]; the Safari tab's note adds that the Home Screen app starts without the tab's tasks, and how to take them there: Q97 (i), from the owner's check of 2026-10-22; accepted (by owner's delegation, 2026-10-20), D40)
- Date: 2026-10-21
- Amends: ADR 148 (Settings → Data's "Keep your data in this browser" gains Safari's line)

## Context

Safari deletes all of a site's script-writable storage after 7 days of Safari use without a visit to it (WebKit, March 2020); a web app added to the Home Screen has its own count and keeps its data. The app said nothing of it: a person using it in a Safari tab, without sync, can lose every task after a week away (OQ-19). The owner chose a line in Settings → Data, in a Safari tab on iOS only, with no prompt (Q97 (a), ADR 139's direction). Whether the Home Screen app opens the tab's account, and so whether the line must say to sync or export before installing (Q97 (i)), waits for the owner's iPhone check: R-211's install hint, Phase 5.

## Decision

1. **The line.** In a Safari tab on an iPhone or iPad, Settings → Data's "Keep your data in this browser" ends, in every state, with: "Safari deletes a site’s data after 7 days of using Safari without opening it. Added to your Home Screen, <app name> keeps its data." The words are core's (`keepWords`), beside the other states' words.
2. **A Safari tab** is an iPhone or iPad (`platformName`), in Safari itself (not Chrome's, Firefox's or Edge's app, whose user agents say `CriOS`, `FxiOS`, `EdgiOS`), not running as an installed app (`navigator.standalone`, or the `display-mode: standalone` media query). Read once at launch, by the browser's half (`apps/app/src/keep-data.ts`, `inSafariTab`); an installed app is never a tab until relaunched as one.
3. **No prompt, nothing on a first visit**, as ADR 148 and ADR 139 say.

## Where this lives

`packages/core/src/keeping.ts` (`keepWords`); `packages/core/src/device.ts` (`isIosSafari`, decision 2's rule, beside `platformName`: R-214, 2026-10-22); `apps/app/src/keep-data.ts` (`inSafariTab`, `DataKeeping.safariTab`); `apps/app/src/state/keeping.ts` (passes it). Spec: [UI-40]. OQ-19: this part settled.

## Sync impact

None.

## Consequences

The line says what to do but not that the Home Screen app may start as a new account: Phase 5 words that after the iPhone check (R-211).

## Revisit if

The iPhone check shows the Home Screen app opens a tab's data (the line can say so), or a granted `navigator.storage.persist()` turns out to exempt a tab from the 7-day rule (the line goes once protected).
