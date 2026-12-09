# 254. Releases go out in order, and one mark says what every app can read

- Status: **accepted (by owner, 2026-12-09, in conversation: "I'm accepting ADR 254 as written and with your recommendations")**, its three questions answered as recommended; from the owner's direction in conversation the same day: "first send the iOS release to Apple for review, once it is approved, push to the app store, then to the Mac app, and then to the web deploy … We should also reserve the right to push the web deploy before the other apps are built/deployed, in some circumstances"; his answers to OQ-37 and OQ-38 ("(b)" each) and his question whether the app's own update check should also have a switch.
- Date: 2026-12-09
- Amends: ADR 240 (decisions 1, 2 and 4: when the web app deploys, the native apps released together, the wait for a stored form); ADR 219's release steps (*Mac releases*); ADR 253 decision 3 (which app release the agent is checked against).

## Context

0.11.0 went out on the Mac (GitHub) the day its iPhone build went to Apple's review, and the web deploy waits for the App Store by hand (`docs/progress.md`). For days the Mac had a release the iPhone didn't, and nothing but memory held the web deploy back. Two places already ask "can every app in people's hands read this?" without one answer: ADR 240 decision 4's wait (judged by the reviewer and the person) and ADR 253 decision 3's gate, which checks the agent against the Mac's GitHub release (OQ-38: the iPhone can lag it). The person who reports a fault is best served by a fix they can try at once, which the web app alone can give in minutes.

Separately, the Mac app asks the project's website once a day whether a newer release is out (ADR 219 amendment 2), with no way to turn that off; the agent's daily check gets a switch (OQ-37 (b), ADR 253 decision 4), and the same reason holds for the Mac.

## Principles

1. **Readers before writers.** Nothing reaches a device that writes a form the apps in people's hands can't read (ADR 240 decision 4). This is the rule that protects data; the order of releases serves it, and consistency besides.
2. **One recorded answer to "what can every app read?"**, set by the person when it becomes true, checked by every tool that ships, never remembered.
3. **The person decides what their machine asks for.**

## Decision

1. **A release goes out in order.** The version is bumped in one commit; from it the iOS build goes to Apple's review, and the Mac release is built, notarized and data-checked meanwhile (it needs no review), but **not published**. Once the App Store has the version live: the Mac release is published (`release:mac -- --publish`), then the web app deploys. Each step is a line in the deploy log.
2. **The mark: "every native app is on X".** A line in `docs/runbooks.md` (*Every app on*), which the person writes when the last native app of a version is live (in practice, the App Store's): `- Every native app on 0.11.0: 2026-12-1x, the App Store's live, by the owner`. It is a record, like the data checks; a script reads the newest one. **Its uses:** `release:mac -- --publish` refuses a version the mark doesn't name yet, unless decision 4 applies (the App Store first, as decision 1 says); `release:agent` checks the agent against the marked version, not the Mac's GitHub release (OQ-38 (b); ADR 253 decision 3 amended), and writes "Works with Cinnabar <marked> and later"; `deploy:web` uses it as decision 3 says.
3. **The web app deploys between releases, and may go ahead of the mark, guarded** (question 1 (a)): between releases it deploys at any tested commit as ADR 240 decision 1 says, so a fault shows there first; at a release it goes last, after the Mac. A web deploy ahead of the mark (a fix the reporter can try at once, then the native builds) is allowed when the commits since the marked release change no owner of a stored form: storage's schema, core's repairs, a module with a write check (`storedFormOwners`, `release:agent`'s rule, shared). When they do, `deploy:web` refuses unless the person gives `--stored-forms-checked "<what you checked>"`, kept in the deploy's message, as `release:agent` does. ADR 240 decision 4's wait is then enforced where it can be seen, and asked of the person where it can't.
4. **A Mac-only fix may go alone** (question 2 (a)). A Mac release whose commits since the marked release change only the Mac's shell (`apps/app/src-tauri/`, the Mac's release files) and no stored form's owner may be published before the App Store has its version, `release:mac -- --publish --mac-only "<why>"`: it is refused if any other path changed. The iOS app gets the version at its next release.
5. **The Mac app's update check gets a switch.** Settings → General → *Check for updates* (the Mac app only: the iPhone updates through the App Store, the web app from the site it is loaded from), on by default (question 3 (a)), this device's own (a local value, [DATA-13]); off, the app makes no daily request and shows no update banner, and Help → About still shows its version. [UI-81] says so. The agent's `cinnabar-agent updates off|on` (OQ-37 (b)) is ADR 253 decision 4's, written into [AGENT-46].

## The owner's answers (2026-12-09, as recommended)

1. **ADR 240 decision 1 (the web app deploys between releases, at any tested commit, to show a fault first) against decision 1 here (the web app last).** (a) Keep both: between releases the web app deploys as today for changes that touch no stored form (decision 3's guard decides, so most go at once), and at a release it goes last, after the Mac. **Recommended:** it keeps the web app as the place a fault shows first, which has caught faults before a native release, and gives a release its order; decision 3 makes the risky case ask. (b) The web app deploys only at a release, last, or by decision 3's exception. **Cheapest** to reason about; every web fix waits for a release or an exception. (c) As (a), and the web app, too, refuses ahead of the mark unless a reason is given, every time. **Cleanest** for "one version everywhere", at the cost of the web app's speed.
2. **Decision 4's Mac-only path:** (a) as written, refused if anything but the Mac's shell changed. **Recommended:** mechanical and narrow. (b) None: the Mac always waits for Apple. **Cheapest.**
3. **Decision 5's default:** (a) on. **Recommended:** a fix reaches people who never think to look. (b) Off.

## Consequences

- One unit for the mark and its reader (`scripts/lib/`, tested), with `release:mac`'s and `release:agent`'s use of it; one for `deploy:web`'s guard (sharing `storedFormOwners`, moved to `scripts/lib/stored-forms.ts`); one for the Mac's setting ([UI-81] first). Each before the next native release; none before ADR 253's units 3 and 4.
- The runbook's *Mac releases*, *TestFlight* and web sections change their order; `docs/progress.md`'s "waiting for the App Store" becomes the mark.
- The next native release, not 0.11.0, is the first to go out this way; 0.11.0's mark is written when its App Store version is live, and its web deploy follows from the commit after 598b92e's full run.

## Amendment (2026-12-09, by the owner's delegation, D217): the mark names the App Store's build

From the implementation plan's design review (`docs/reviews/2026-12-09-adr254-plan.md`, B1, S3). Decisions 1–3 stand; how they are checked:
1. **The mark names the App Store's build of its version:** `- Every native app on 0.11.0 (build 2758): 2026-12-1x, the App Store's live, by the owner` (decision 2's example, with the build). A line without its build is no mark.
2. **The Mac's publishing judges the files it built, not HEAD:** their commit's version, notes and build number; it is refused until the mark names that version and build, so the App Store's app, the Mac's release and the tag `v<X>` are one commit, and `main` needn't stop for the days of Apple's review. A resubmitted App Store build from a later commit means the Mac release is built again from it, and its data check, which names its build (`- Mac <version> (build <n>): data check passed …`), done again.
3. **`deploy:web` counts changed owners of stored forms from the mark, or from the newest commit the person recorded as checked after it** (`- Stored forms checked through <commit>: <what>`), so a reason given once isn't asked again for the same changes (decision 3's "most go at once").

## Not chosen

- A release tool that drives all three in sequence: the App Store's review is a person's wait of days, not a step a script can hold.
- Reading the App Store's live version through its API for the mark: a key and an outside request for what the person sees anyway, once per release.
- Holding every Mac fix for Apple's review: protects nothing a Mac-only change can harm (decision 4).
