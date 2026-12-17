// Where Rust's cargo is, for every script that runs it (the shell's format, build and tests; the licences of its crates).
import { delimiter, dirname, join } from 'node:path';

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
