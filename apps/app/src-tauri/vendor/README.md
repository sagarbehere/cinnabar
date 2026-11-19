# Vendored crates

Copies of published crates with a fix their release lacks, used through `[patch.crates-io]` in `../Cargo.toml`. Each is
the published crate's files (its JavaScript and ignore files left out) with only the change named here; a
backlog entry removes it once a release has the fix.

- **tauri-plugin-notifications 0.5.0-rc.16** (B-159): `ios/Sources/NotificationPlugin.swift`'s `initPlugin` made
  `public`. Unexported, an optimised (release) Swift build gives `init_plugin_notification` local linkage (`nm`: `t`),
  so a release iOS build can't link (`Undefined symbols … _init_plugin_notification`); debug builds keep it global,
  which is why the Simulator and the iPad's builds linked. Reported upstream.
