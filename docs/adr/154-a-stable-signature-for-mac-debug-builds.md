# 154. A stable signature for the Mac app's debug builds

- Status: **accepted (by owner, 2026-10-19, in conversation)**: B-25; of two (the agent creates the certificate with `openssl` and `security`; the owner creates it in Keychain Access), the first
- Date: 2026-10-19

## Context

The Mac app keeps the recovery phrase in the Keychain (ADR 140). A debug build is signed ad hoc, so its identity is the hash of its code: each build is a new app to macOS, which asks for the Keychain item again ("Always Allow") and adds that build to the item's access list, one entry per build opened.

## Decision

1. **Debug builds are signed with one local, self-signed code-signing certificate**, so every build has the same identity (its bundle id and the certificate) and the Keychain's "Always Allow" lasts. The certificate stays on the machine that builds; it is not Apple's, so it signs nothing for anyone else.
2. **Tauri takes it from `APPLE_SIGNING_IDENTITY`**, set when building; the generated Tauri config names no identity, so the repo works for anyone, signed ad hoc as before when it is unset. `docs/process.md` gives the build command with it and how to make such a certificate, for anyone building.
3. On the owner's Mac the agent made it ("Cinnabar Local Signing", the login keychain), with the owner's yes.

## Where this lives

`docs/process.md` (the build command and how to make the certificate); nothing in code.

## Sync impact

None.

## Consequences

The first signed build asks for the Keychain once more; later builds don't. A build on another machine without the certificate is signed ad hoc and asks after each build, as before.

## Revisit if

The app is distributed with a Developer ID signature.
