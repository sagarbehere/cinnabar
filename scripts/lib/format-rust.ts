// The Rust's formatting (rustfmt, ADR 215) where Rust is installed: `npm run format` and `format:check` need it only for
// apps/app/src-tauri, so a machine without cargo (a contributor's first run, a CI job without the toolchain) skips it
// and says so, rather than failing every check on a tool the change may not touch.

const MANIFEST = 'apps/app/src-tauri/Cargo.toml';

/** The step: cargo fmt over the shell's crate (`--check` to only check), or why it is skipped. */
export function rustFormatStep(o: {
  check: boolean;
  cargo: string | null;
}): { command: string; args: string[] } | { skipped: string } {
  if (!o.cargo)
    return {
      skipped: `rustfmt skipped: no cargo on the PATH or in ~/.cargo/bin, so ${MANIFEST}'s Rust isn't ${o.check ? 'checked' : 'formatted'}`,
    };
  return { command: o.cargo, args: ['fmt', '--manifest-path', MANIFEST, ...(o.check ? ['--check'] : [])] };
}
