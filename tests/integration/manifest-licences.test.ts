// ADR 197's amendment: the manifests' `license` fields name the app-store permission beside the AGPL; the filter
// language stays MIT; `LICENSE` stays the licence's verbatim text.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../../scripts/lib/paths';

const APP_LICENCE = 'AGPL-3.0-only AND LicenseRef-Cinnabar-App-Store-Exception';
const read = (path: string) => readFileSync(join(REPO_ROOT, path), 'utf8');
const npmLicence = (path: string) => (JSON.parse(read(path)) as { license?: string }).license;
/** The workspaces the root's `package.json` lists, each a folder holding a `package.json`. */
const workspaces = (JSON.parse(read('package.json')) as { workspaces: string[] }).workspaces;

describe('the manifests’ licence fields (ADR 197’s amendment)', () => {
  it('every npm manifest but the filter’s names the AGPL and the app-store permission; the filter’s is MIT', () => {
    expect(workspaces.length).toBeGreaterThan(0);
    const fields = Object.fromEntries(['.', ...workspaces].map((w) => [w, npmLicence(join(w, 'package.json'))]));
    for (const [w, licence] of Object.entries(fields))
      expect([w, licence]).toEqual([w, w === 'packages/filter' ? 'MIT' : APP_LICENCE]);
  });

  it('the shell’s Cargo.toml says the same; the permission’s file and the README name the reference; LICENSE is the AGPL verbatim', () => {
    expect(read('apps/app/src-tauri/Cargo.toml')).toContain(`license = "${APP_LICENCE}"`);
    expect(read('LICENSE-APP-STORE-EXCEPTION.md')).toMatch(
      /^# Additional permission under GNU AGPL version 3, section 7/,
    );
    expect(read('README.md')).toContain(
      `\`${APP_LICENCE}\`, the \`LicenseRef-\` being \`LICENSE-APP-STORE-EXCEPTION.md\``,
    );
    expect(read('LICENSE')).toMatch(/^\s*GNU AFFERO GENERAL PUBLIC LICENSE\s+Version 3, 19 November 2007/);
  });
});
