# 197. AGPL-3.0 with an App Store exception

- Status: accepted (by owner, 2026-11-04, in conversation: "let's go with AGPL and the App Store exception. Let's make this license change to this project right away"; the exception's wording drafted by the agent and shown to the owner)
- Date: 2026-11-04
- Amends: OQ-05 (the license: the app's AGPL-3.0 gains an additional permission)

## Context

The app is AGPL-3.0-only, `packages/filter` MIT (OQ-05). The owner asked whether an iOS or Android app would have trouble with that. Apple's App Store terms restrict the copy a user receives (the devices it may run on, no passing it on), and the GPL family forbids further restrictions on recipients (section 10); section 6 also asks for Installation Information on a user product, which a store-installed iOS app can't give. Google Play and F-Droid carry GPL apps without trouble.

The copyright holder isn't bound by their own license, so the owner could ship to the App Store as things stand. The conflict falls on anyone else: a contributor's code in the owner's store build, or a fork shipped by someone else. Cinnabar will be open source for anyone to run (the owner, 2026-10-17), so it would arise.

Considered: a contributor agreement (fixes only the owner's builds, and deters contributors); MPL-2.0 (no network clause, so a modified relay or hosted web app could keep its source closed); MIT or Apache-2.0 (anyone may make a closed fork); AGPL for the relay with MPL for the clients (clients could be closed by forks).

## Decision

1. **The app stays AGPL-3.0-only, with an additional permission under section 7** (`LICENSE-APP-STORE-EXCEPTION.md`): anyone may convey it in object code through an app store or similar channel whose terms add restrictions, without Installation Information for that copy, as long as every other term holds, the Corresponding Source above all, free of the store's restrictions.
2. **Any store, not Apple's alone**: the Mac App Store and the Microsoft Store have like terms, and the Mac app is a Tauri app that could go there.
3. **`LICENSE` stays the license's verbatim text**, so GitHub and license scanners still recognise it; the exception is its own file at the root. The `license` fields in `package.json` and `Cargo.toml` stay `AGPL-3.0-only`: SPDX has no identifier for this exception, the packages are private, and an added permission only loosens what they say.
4. **`packages/filter` stays MIT**, untouched.
5. **It covers the whole repository's history**: every commit so far is the owner's, who can grant it for all of them.

## Where this lives

- `LICENSE-APP-STORE-EXCEPTION.md` (new), `LICENSE` (unchanged).
- `docs/product.md` decision 6, `docs/open-questions.md` OQ-05, `docs/progress.md`'s standing decisions.
- No code, spec or test changes.

## Sync impact

None.

## Consequences

- The owner, contributors and forks can all ship an iOS (or Mac App Store) build without a license conflict; the network clause still covers a modified relay or hosted web app.
- A fork may drop the exception from its version (as section 7 allows); code taken from such a fork could then not go back into a store build. Accept contributions only under the exception.
- A dependency under the GPL family from someone else would bring the conflict back for store builds: check a new dependency's license (today none is GPL; Evolu is MIT).

## Revisit if

A store's terms change so that the exception no longer covers them, or the owner wants a different license for the client apps.
