# 154. A stable signature for the Mac app's debug builds

- Status: **accepted (by owner, 2026-10-19, in conversation)**: B-25; of two (the agent creates the certificate with `openssl` and `security`; the owner creates it in Keychain Access), the first; amended by ADR 219 (local signing for development builds only)
- Date: 2026-10-19

## Context

The Mac app keeps the recovery phrase in the Keychain (ADR 140). A debug build was signed ad hoc, so its identity was the hash of its code: each build was a new app to macOS, which asked for the Keychain item again ("Always Allow") and added that build to the item's access list, one entry per build opened.

A Keychain item remembers an app by its *designated requirement*. Signed with a certificate, that is "this bundle identifier, signed by this certificate", the same for every build. The certificate needn't be trusted or Apple's for this: `codesign` signs with an untrusted self-signed identity (`security find-identity` lists it as not valid, and signing works), checked on the owner's Mac, 2026-10-19, where the agent made "Cinnabar Local Signing" in the login keychain with the owner's yes.

## Decision

1. **Debug builds are signed with one local, self-signed code-signing certificate**, so every build has the same designated requirement and the Keychain's "Always Allow" lasts. It stays on the machine that builds and signs nothing for anyone else.
2. **Tauri takes it from `APPLE_SIGNING_IDENTITY`**, set when building; the generated Tauri config names none, so the repo works for anyone, signed ad hoc as before when it is unset. To make one (any name; once per machine):
   ```sh
   printf '[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=<name>\n[ext]\nbasicConstraints=critical,CA:false\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=critical,codeSigning\n' > cert.cnf
   openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 3650 -config cert.cnf
   openssl pkcs12 -export -legacy -inkey key.pem -in cert.pem -name '<name>' -out id.p12 -passout pass:<temporary>
   security import id.p12 -k ~/Library/Keychains/login.keychain-db -P <temporary> -T /usr/bin/codesign
   rm key.pem id.p12
   ```
   (`-legacy`: OpenSSL 3's default encryption is one `security import` refuses.) The first signing asks once to use the key ("Always Allow"). Then build with `APPLE_SIGNING_IDENTITY='<name>' npx tauri build --debug --bundles app`.

## Where this lives

`docs/process.md` (the build command); this ADR (making the certificate). Nothing in code.

## Sync impact

None.

## Consequences

The first signed build asks for the Keychain item once more; later builds don't. A build without the variable is signed ad hoc and asks after each build, as before.

## Revisit if

The app is distributed with a Developer ID signature.
