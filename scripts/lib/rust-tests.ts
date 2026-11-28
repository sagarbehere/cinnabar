// The full run's `test:rust` (the owner, 2026-11-26: the full run only): the shell's Rust unit tests, on a Mac,
// whose code they test is Apple's (`cfg(apple)`). Swift's runtime, which the notifications plugin links, is found by
// the system's own path, as a test binary has no app bundle around it.
import { join } from 'node:path';

/** The step on `platform` with `cargo` (or none), or why it is skipped. */
export function rustTestStep(o: {
  platform: string;
  cargo: string | null;
  root: string;
}): { command: string; args: string[]; cwd: string; env: Record<string, string> } | { skipped: string } {
  if (o.platform !== 'darwin') return { skipped: 'test:rust: skipped: the shell’s tests are Apple’s, run on a Mac' };
  if (o.cargo === null) return { skipped: 'test:rust: skipped: cargo isn’t installed' };
  return {
    command: o.cargo,
    args: ['test', '--lib', '--locked', '--features', 'update-check'], // the release build's code too (ADR 219 amendment 2)
    cwd: join(o.root, 'apps/app/src-tauri'),
    env: { DYLD_FALLBACK_LIBRARY_PATH: '/usr/lib/swift' },
  };
}
