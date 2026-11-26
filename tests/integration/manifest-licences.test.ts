// ADR 197's amendment: the manifests' `license` fields name the app-store permission beside the AGPL; the filter
// language stays MIT; `LICENSE` stays the licence's verbatim text.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git } from '../../scripts/lib/git';
import { REPO_ROOT } from '../../scripts/lib/paths';

const APP_LICENCE = 'AGPL-3.0-only AND LicenseRef-Cinnabar-App-Store-Exception';
const read = (path: string) => readFileSync(join(REPO_ROOT, path), 'utf8');
const npmLicence = (path: string) => (JSON.parse(read(path)) as { license?: string }).license;
/** Every npm manifest git tracks: the workspaces, the relay's and any other. */
const manifests = git(['ls-files', '*package.json'], { cwd: REPO_ROOT }).split('\n').filter(Boolean);

describe('the manifests’ licence fields (ADR 197’s amendment)', () => {
  it('every npm manifest git tracks but the filter’s names the AGPL and the app-store permission; the filter’s is MIT', () => {
    expect(manifests).toContain('infra/relay/package.json');
    for (const m of manifests)
      expect([m, npmLicence(m)]).toEqual([m, m === 'packages/filter/package.json' ? 'MIT' : APP_LICENCE]);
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
