// The Rust's formatting (rustfmt, ADR 215) where Rust is installed: `npm run format` and `format:check` need it only for
// apps/app/src-tauri, so a machine without cargo (a contributor's first run, a CI job without the toolchain) skips it
// and says so, rather than failing every check on a tool the change may not touch.
import { delimiter, dirname, join } from 'node:path';

const MANIFEST = 'apps/app/src-tauri/Cargo.toml';

/** Where cargo is: on the PATH, else rustup's default (`~/.cargo/bin`, which a non-login shell's PATH may lack); or none. */
export function findCargo(env: NodeJS.ProcessEnv, exists: (path: string) => boolean): string | null {
  const dirs = [
    ...(env.PATH ?? '').split(delimiter).filter(Boolean),
    ...(env.HOME ? [join(env.HOME, '.cargo/bin')] : []),
  ];
  return dirs.flatMap((dir) => [join(dir, 'cargo'), join(dir, 'cargo.exe')]).find(exists) ?? null; // Windows' .exe too
}

/** The PATH with cargo's folder first, wherever `findCargo` found it (Tauri runs cargo); as it was when there is none (Tauri then says so). */
export function pathWithCargo(env: NodeJS.ProcessEnv, exists: (path: string) => boolean): string | undefined {
  const cargo = findCargo(env, exists);
  return cargo ? `${dirname(cargo)}${delimiter}${env.PATH ?? ''}` : env.PATH;
}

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
