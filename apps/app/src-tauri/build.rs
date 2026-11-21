// [UI-108] ADR 200 decision 49: the notifications plugin's Swift half links against the Swift runtime. Without Xcode
// (the standing decision), the linker finds it only where the Command Line Tools keep it: the toolchain's
// `lib/swift/macosx` and the SDK's `usr/lib/swift`, both asked of `xcrun`, so no machine's path is written here.
use std::{path::PathBuf, process::Command};

fn xcrun(args: &[&str]) -> PathBuf {
    let out = Command::new("xcrun")
        .args(args)
        .output()
        .expect("xcrun runs (the Command Line Tools)");
    assert!(
        out.status.success(),
        "xcrun {args:?} failed: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    PathBuf::from(String::from_utf8(out.stdout).expect("xcrun answers in UTF-8").trim())
}

fn swift_link_paths() {
    let swift = xcrun(&["--find", "swift"]); // <toolchain>/usr/bin/swift
    let toolchain = swift
        .parent()
        .and_then(|bin| bin.parent())
        .expect("swift sits in <toolchain>/usr/bin");
    let sdk = xcrun(&["--sdk", "macosx", "--show-sdk-path"]);
    for dir in [toolchain.join("lib/swift/macosx"), sdk.join("usr/lib/swift")] {
        println!("cargo:rustc-link-search=native={}", dir.display());
    }
}

fn main() {
    let os = std::env::var("CARGO_CFG_TARGET_OS");
    // ADR 207 decision 2: `cfg(apple)` is Cargo.toml's target table for the notifications plugin, said once, so lib.rs
    // compiles the commands and the plugin in exactly where their crates are (the Keychain's: keyring on macOS, the
    // Security framework's own on iOS, each OS's table).
    println!("cargo::rustc-check-cfg=cfg(apple)");
    if matches!(os.as_deref(), Ok("macos" | "ios")) {
        println!("cargo::rustc-cfg=apple");
    }
    // On iOS, Xcode links the Swift runtime itself.
    if os.as_deref() == Ok("macos") {
        swift_link_paths();
    }
    tauri_build::build()
}
