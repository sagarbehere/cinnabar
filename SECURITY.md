# Security

## Reporting a vulnerability

Please report security problems privately, not in a public issue:

- through GitHub's **Report a vulnerability** button on this repository's *Security* tab (a private advisory), or
- by email to [support@cinnabar.app](mailto:support@cinnabar.app), with "Security" in the subject.

Please include what you found, how to reproduce it, and what an attacker could do with it. I'll acknowledge your report as soon as I can, keep you informed while I work on a fix, and credit you when it's published, unless you'd rather not be named.

This is a personal project maintained by one person, so I can't promise a bug bounty or fixed response times, but security reports come first.

## What is in scope

- The apps: the web app, and the apps for Mac, iPhone and iPad, as built from this repository.
- The sync relay's set-up in [`infra/relay`](infra/relay).
- How data is encrypted and synced: end-to-end encryption with a key made from the recovery phrase, through [Evolu](https://github.com/evoluhq/evolu). A flaw in Evolu itself is best reported to Evolu too.

Never send a real recovery phrase, yours or anyone's, in a report.
