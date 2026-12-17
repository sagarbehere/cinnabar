import { delimiter } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findCargo, pathWithCargo } from './cargo';
import { rustFormatStep } from './format-rust';

describe('the Rust’s formatting where Rust is installed (ADR 215)', () => {
  it('finds cargo on the PATH first, else in ~/.cargo/bin, else none', () => {
    const at =
      (...paths: string[]) =>
      (p: string) =>
        paths.includes(p);
    const env = { PATH: '/usr/bin:/opt/homebrew/bin', HOME: '/home/me' };
    expect(findCargo(env, at('/opt/homebrew/bin/cargo', '/home/me/.cargo/bin/cargo'))).toBe('/opt/homebrew/bin/cargo');
    expect(findCargo(env, at('/home/me/.cargo/bin/cargo'))).toBe('/home/me/.cargo/bin/cargo');
    expect(findCargo({ PATH: '/rust/bin' }, at('/rust/bin/cargo.exe'))).toBe('/rust/bin/cargo.exe');
    expect(findCargo(env, at())).toBeNull();
    expect(findCargo({}, at('/cargo'))).toBeNull(); // no PATH, no home: nothing to look in
    // the PATH Tauri is run with: cargo's folder first, wherever it was found; as it was without one
    expect(pathWithCargo(env, at('/home/me/.cargo/bin/cargo'))).toBe(
      ['/home/me/.cargo/bin', '/usr/bin', '/opt/homebrew/bin'].join(delimiter),
    );
    expect(pathWithCargo(env, at())).toBe(env.PATH);
  });

  it('runs cargo fmt over the shell’s crate, checking only with --check; with no cargo, says what it skipped', () => {
    expect(rustFormatStep({ check: true, cargo: '/c/cargo' })).toEqual({
      command: '/c/cargo',
      args: ['fmt', '--manifest-path', 'apps/app/src-tauri/Cargo.toml', '--check'],
    });
    expect(rustFormatStep({ check: false, cargo: '/c/cargo' })).toMatchObject({
      args: ['fmt', '--manifest-path', 'apps/app/src-tauri/Cargo.toml'],
    });
    expect(rustFormatStep({ check: true, cargo: null })).toEqual({
      skipped:
        "rustfmt skipped: no cargo on the PATH or in ~/.cargo/bin, so apps/app/src-tauri/Cargo.toml's Rust isn't checked",
    });
  });
});
