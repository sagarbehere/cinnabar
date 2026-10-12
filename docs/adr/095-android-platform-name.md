# 095. "Android" is a platform's name

- Status: **accepted (by owner, 2026-10-12, in conversation)**: ADR 091's open question, answered "Android"
- Date: 2026-10-12
- Amends: ADR 091 decision 2 (the platform names: a sixth, "Android"); [DATA-09] (the list of names)

## Context

ADR 091 names an unnamed device after its platform: "Mac", "iPhone", "iPad", "Windows" or "Linux", else "Browser". An Android phone's user agent says "Linux" too (`Mozilla/5.0 (Linux; Android 15; Pixel 9) …`), and ADR 091 left it as "Browser", asking the owner whether it should get a name of its own. The owner chose "Android" (2026-10-12).

## Decision

1. `platformName` returns "Android" for a user agent that says Android, checked before "Linux", so an Android device is never called "Linux".
2. [DATA-09] lists the six names; "Browser" stays for a user agent that says none of them.

## Where this lives

`packages/core/src/device.ts` (`PlatformName`, `platformName`), the owner in `docs/architecture.md` §1's "This device's label" row, unchanged. Searched for what implemented the old answer: the `Android` branch of `platformName` and its case in `packages/core/src/device.test.ts` (changed to expect "Android"); `tests/e2e/device-name.spec.ts` accepts any of the names and gains "Android" in its list.

## What makes each rule true

- *Android is named, before Linux:* the `Android` test comes before the `Linux|X11` one in `platformName`. Test: `packages/core/src/device.test.ts` (an Android user agent is "Android", a desktop Linux one "Linux").

## Sync impact

None: the label lives on the device (ADR 091); it only changes what an Android device's later writes are signed with until it is named.

## Consequences

An Android phone using the PWA signs its changes "Android" until named, instead of "Browser".

## Revisit if

—
