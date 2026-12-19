import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../../scripts/lib/paths';

// R-464: a Tauri plugin is two halves, a Rust crate and a JS package, whose IPC shapes change between versions (an rc's
// did); nothing kept them in step. Each plugin crate the native apps depend on is paired here with its JS package.
const read = (path: string) => readFileSync(join(REPO_ROOT, path), 'utf8');
const CARGO = read('apps/app/src-tauri/Cargo.toml');
const JS = (JSON.parse(read('apps/app/package.json')) as { dependencies: Record<string, string> }).dependencies;

/** Each `tauri-plugin-*` crate's JS half: a new plugin joins this list, or the test below fails; null: used from the shell's Rust alone, no JS half installed ([UI-91]'s Save dialog). */
const PLUGIN_JS: Record<string, string | null> = {
  'tauri-plugin-notifications': '@choochmeque/tauri-plugin-notifications-api',
  'tauri-plugin-dialog': null,
  'tauri-plugin-deep-link': '@tauri-apps/plugin-deep-link', // [UI-124]
};

/** The app's dependencies on Tauri's crates (not its build dependencies), each with its version, any `=` pin dropped. */
function tauriCrates(cargo: string): Map<string, string> {
  const runtime = cargo.split(/^\[build-dependencies\][^[]*/m).join('');
  const found = runtime.matchAll(
    /^(tauri(?:-plugin-[\w-]+)?)\s*=\s*(?:"=?([^"]+)"|\{[^}\n]*\bversion\s*=\s*"=?([^"]+)")/gm,
  );
  return new Map([...found].map((m) => [m[1] as string, (m[2] ?? m[3]) as string]));
}

describe('the native apps’ Tauri halves in step (R-464)', () => {
  it('each plugin crate has its JS package at the same version; tauri and @tauri-apps/api share major.minor', () => {
    const crates = tauriCrates(CARGO);
    const plugins = [...crates].filter(([name]) => name.startsWith('tauri-plugin-'));
    expect(plugins.length).toBeGreaterThan(0);
    for (const [crate, version] of plugins) {
      const js = PLUGIN_JS[crate];
      expect(js, `${crate} has no JS package in PLUGIN_JS`).toBeDefined();
      if (js === null)
        expect(
          Object.keys(JS).filter((p) => p.endsWith(crate.replace('tauri-', ''))),
          `${crate} is Rust's alone`,
        ).toEqual([]);
      else expect(JS[js as string], `${js} for ${crate}`).toBe(version);
    }
    const majorMinor = (v: string | undefined) =>
      v
        ?.replace(/^[\^~=]/, '')
        .split('.')
        .slice(0, 2)
        .join('.');
    expect(majorMinor(JS['@tauri-apps/api'])).toBe(majorMinor(crates.get('tauri')));
  });

  it('reads a crate’s version in each form Cargo.toml writes it, and leaves build dependencies out', () => {
    const cargo = [
      '[build-dependencies]',
      'tauri-build = { version = "2.7.0" }',
      '',
      '[dependencies]',
      'tauri = { version = "2.12.0", features = [] }',
      'tauri-plugin-a = "1.2.3"',
      'tauri-plugin-b = { version = "=0.5.0-rc.16", default-features = false }',
    ].join('\n');
    expect([...tauriCrates(cargo)]).toEqual([
      ['tauri', '2.12.0'],
      ['tauri-plugin-a', '1.2.3'],
      ['tauri-plugin-b', '0.5.0-rc.16'],
    ]);
  });
});
