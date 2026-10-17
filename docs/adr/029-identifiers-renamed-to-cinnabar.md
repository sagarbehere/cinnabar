# 029. The permanent identifiers are renamed to Cinnabar, once, before sync

- Status: accepted; amended by ADR 091
- Date: 2026-09-28
- Supersedes: the naming rules in `product.md` for these identifiers, and the last point of ADR 027's decision.

## Context

`product.md` declared the bundle identifier `com.codemastery.todos`, the storage name `todos` and the export format `codemastery-todos-export` permanent, and kept them free of the display name, so that renaming the app would never touch them. When the app was named Cinnabar (2026-09-28), the owner chose to rename them as well, while it's still cheap: sync (Phase 4) hasn't started, there is one device, and no other install depends on these names. The cost was that a new bundle id and storage name start an empty database, filled by export and import; ADR 028 was done first so an import keeps each task's creation time.

## Decision

- Bundle identifier: **`com.codemastery.cinnabar`**. It follows the reverse-DNS convention only; Apple never checks domain ownership, so selling codemastery.com later changes nothing (an App Store registration would tie it to the developer account instead).
- Storage (Evolu database) name: **`cinnabar`**.
- Export format: **`cinnabar-export`** ([EXP-01]). Import still accepts `codemastery-todos-export`, so every export made so far keeps working.
- The Rust crate and the app's executable: `cinnabar` (was `todos`).
- These are now permanent, like the MCP and agent names of ADR 027 once Phase 4 ships: after sync starts, renaming them would mean moving every device and the agent.

This supersedes the naming rules in `product.md` for these identifiers and the last point of ADR 027's decision.

## Consequences

- The renamed app opens an empty database. The owner moves their data once: export from the old app, import into the new one (keeping ids and creation times; "last updated" becomes the import time, and local-only state such as collapsed parents and the last view is not carried over).
- The old app's data stays on disk under `com.codemastery.todos` until deleted by hand.
- Everything user-facing and internal now carries one name.

## Revisit if

Never, once Phase 4 ships.
