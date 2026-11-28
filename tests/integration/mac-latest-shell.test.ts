// [UI-81] ADR 219 amendment 2: the Mac app's update check asks the website's latest release through the shell, which
// allows one address only, as a security check written in Rust (`latest_address_allowed`). Core makes the address
// (`macLatestAddress`); were the two paths to differ, every check would be refused and logged, and no banner would show.
// This holds the shell's literal to core's path.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAC_LATEST_PATH, macLatestAddress } from '../../packages/core/src/updates';
import { REPO_ROOT } from '../../scripts/lib/paths';

const SHELL = readFileSync(join(REPO_ROOT, 'apps/app/src-tauri/src/lib.rs'), 'utf8');

/** The path `latest_address_allowed` lets through: its `ends_with("…")`. */
function allowedPath(rust: string): string | undefined {
  const body = rust.slice(rust.indexOf('fn latest_address_allowed'));
  return /\.ends_with\("([^"]+)"\)/.exec(body.slice(0, body.indexOf('\n}')))?.[1];
}

describe('the latest release’s address, as core makes it and the shell allows it', () => {
  it('reads the allowed path from the shell’s check', () => {
    expect(allowedPath('fn latest_address_allowed(a: &str) {\n    a.ends_with("/x/y.json")\n}')).toBe('/x/y.json');
  });

  it('[UI-81] the shell allows the path core asks for', () => {
    expect(allowedPath(SHELL)).toBe(MAC_LATEST_PATH);
    expect(macLatestAddress('https://example.org/').endsWith(MAC_LATEST_PATH)).toBe(true);
  });
});
