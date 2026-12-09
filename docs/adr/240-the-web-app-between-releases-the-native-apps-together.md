# 240. The web app between releases; the native apps released together

- Status: **accepted (by owner, 2026-11-30, in conversation)**: "Sounds good. Proceed", on the cadence, the version's meaning and the stored-form rule as proposed; amended by ADR 250 (the agent in the release set) Decisions 1, 2 and 4 amended by ADR 254 (proposed).
- Date: 2026-11-30
- Relates to: ADR 205 (a deploy needs a passed full run), ADR 219 amendment 2 (the Mac's direct download and its notice), ADR 207 (TestFlight), `docs/architecture.md` §4 rule 3 (tolerant readers)

## Context

The owner asked (2026-11-30) whether every app should move together, or the web app deploy between version bumps. A web deploy is one command, live in a minute and undone as fast; a native release is not: the App Store's review, and on the Mac each release asks every person to quit and replace the app (ADR 219's notice). Devices already run different versions at once, since people update when they choose: whatever the cadence, a newer client's synced writes reach an older one.

## Decision

1. **The web app deploys between releases**, at any commit with a passed full run (ADR 205; `deploy:web` refuses one without), not at every commit: a finished, tested unit. It runs what the next native release will, so it shows a fault first, where a deploy is undone in a minute.
2. **The native apps are released together, at a version bump**: the Mac's release, TestFlight's build and the App Store's submission, and the web app, all from one commit, when enough has gathered to be worth a person's update. TestFlight builds for the owner alone may go out between versions, the version unchanged.
3. **A version names a native release.** Between releases the web app keeps the last version, its build number and short hash newer (Help → About: "Version 0.9.0 · Build 2458 (5de5b32)"); the CHANGELOG's *Unreleased* section is what the web app has that no release has yet.
4. **A change that writes a stored form older apps can't read waits for them.** A new setting, a new kind of value, a new field, a value a reader refuses today: an older native app gets it through sync before it can read it (read as unset or "needs repair", §4 rule 3: no data lost, but a feature half-working on one device). Such a change reaches the web app only once a native release that reads it is out; or it is split, the reader in one release and the writer in the next. A change that writes nothing new (most: today's ADR 239) deploys to the web at once.

No new check: the commit reviewer's *Writes* item asks decision 4's question (`docs/reviews/commit-review.md`), and the runbook's web deploy says when (`docs/runbooks.md`).

## Consequences

- Fixes reach the web app's users the day they pass; native users get them in batches.
- A unit with a new stored form is marked as such in review, and its web deploy waits for the release (the runbook's step).

## As built

2026-11-30: `docs/runbooks.md`'s web app section (when to deploy, decision 4's wait), `docs/reviews/commit-review.md`'s item 4.
