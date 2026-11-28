import { describe, expect, it } from 'vitest';
import { rustTestStep } from './rust-tests';

describe('the full run’s Rust tests', () => {
  it('on a Mac with cargo: cargo test of the shell’s library with the release build’s feature, Swift’s runtime on the loader’s path; elsewhere skipped, saying why', () => {
    expect(rustTestStep({ platform: 'darwin', cargo: '/c/cargo', root: '/repo' })).toEqual({
      command: '/c/cargo',
      args: ['test', '--lib', '--locked', '--features', 'update-check'],
      cwd: '/repo/apps/app/src-tauri',
      env: { DYLD_FALLBACK_LIBRARY_PATH: '/usr/lib/swift' },
    });
    expect(rustTestStep({ platform: 'linux', cargo: '/c/cargo', root: '/repo' })).toEqual({
      skipped: 'test:rust: skipped: the shell’s tests are Apple’s, run on a Mac',
    });
    expect(rustTestStep({ platform: 'darwin', cargo: null, root: '/repo' })).toEqual({
      skipped: 'test:rust: skipped: cargo isn’t installed',
    });
  });
});
