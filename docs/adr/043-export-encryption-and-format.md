# 043. Exports: optional encryption with age, a documented format, and a save dialog

- Status: proposed (implementation deferred by the owner, 2026-10-01)
- Date: 2026-10-01
- Amends: [EXP-01] (what an export can be), [EXP-02] and [EXP-03] (import reads an encrypted file)
- Decision 4 replaced by ADR 265 (proposed), if accepted

## Context

Settings → Data → Export writes every synced table as JSON ([EXP-01]) through the browser's download mechanism, so in the Mac app the file most likely lands in `~/Downloads` without asking (not yet checked in the built app). The owner asked on 2026-10-01 whether exports should be encrypted, weighing security against lock-in: an encrypted file nobody else can read would trap the data in Cinnabar, which the owner is against.

An export is a file put somewhere (Downloads, a cloud drive, an email), and encryption protects it there. It adds little on the Mac itself, where the app's own database isn't encrypted at rest, and the relay's copy (Phase 4) is already end-to-end encrypted. Lock-in comes from a format only Cinnabar can read, not from encryption: a standard format anyone can decrypt with the password avoids it. Today's plain export is also hard to use elsewhere: it's the app's tables, with properties and options referenced by ids.

## Decision

1. **Plain JSON stays the default.** Exporting without encryption works as today.
2. **"Encrypt with a password" is an option** when exporting. The file is encrypted with **age** (age-encryption.org/v1, passphrase recipient, scrypt), an open format with free tools on every platform, so `age -d export.json.age` with the password gives back the same JSON, without Cinnabar. The file name ends in `.json.age`. The app says, before saving, that a forgotten password means the file can't be opened by anyone.
3. **Import recognises an age file** by its header and asks for the password; a wrong one says so and imports nothing. After decrypting, import works as today ([EXP-02], [EXP-03]).
4. **The export format is documented** in `docs/export-format.md`: the top-level shape and version, each table and its columns, how tasks, tags, properties and their values, options, views and their filters, settings and the tree relate (ids, `parent_id`, `order_key`, option ids, JSON-encoded values), and which fields are timestamps or dates. The goal set by the owner: enough that someone with a good LLM can turn a file into another app's import. No human-readable export formats (CSV, Markdown) are added. A test checks that every table and column in an export is documented.
5. **Where the file goes: the user chooses, with web standards first** (the owner, 2026-10-01: it must work without Tauri, e.g. in the iPhone PWA). One code path, trying in order what the platform offers, with the suggested name (`cinnabar-export-<date>.json`, or `.json.age`):
   1. a save dialog, where the browser has one (`showSaveFilePicker`, the File System Access API: Chromium browsers);
   2. the share sheet with the file (the Web Share API with files: Safari on iOS, including a Home Screen PWA, and on macOS), which offers "Save to Files", AirDrop, Mail and so on;
   3. a download, as today.

   Only if the Mac app's webview offers neither 1 nor 2 does the Mac app get Tauri's dialog plugin, as a fill-in for that one gap. (To check when this is built.) Import already uses a file input, which works everywhere, the iPhone included.
6. **New runtime dependencies** (needing this ADR, per ADR 018): an age implementation that runs in any browser (the `age-encryption` npm package, a TypeScript port by age's author); Tauri's dialog plugin only if point 5 finds the gap.

## Open points (for the owner, before this is accepted)

- The password: entered twice? A minimum length or a strength hint?
- Should the app remember the last folder or the encryption choice between exports?
- Should Settings → Data say anything about where to keep exports?

## Consequences

- Leaving Cinnabar stays possible with or without encryption: plain JSON, age-decryptable JSON, and a documented format.
- One new runtime dependency, and maybe a second, Rust-side one (the dialog plugin, with a permission in the Tauri app), only if the Mac webview needs it.
- The documentation must follow schema changes; the test makes a missing column fail.

## Revisit if

age's tools or the npm package stop being maintained, or a platform drops the Web Share API with files.
