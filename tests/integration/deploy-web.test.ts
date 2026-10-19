import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { deployProblem, projectArg, WRANGLER, wranglerArgs } from '../../scripts/lib/deploy-web';

describe('the web app’s deploy (ADR 147 decision 1)', () => {
  it('[SYNC-14] deploys only a committed, pushed HEAD', () => {
    expect(deployProblem({ branch: 'main', status: '', headPushed: true })).toBeNull();
    expect(deployProblem({ branch: 'main', status: ' M apps/app/src/main.ts\n', headPushed: true })).toMatch(/uncommitted/);
    expect(deployProblem({ branch: 'main', status: '?? notes.txt\n', headPushed: true })).toMatch(/uncommitted/); // untracked files too: the build could read them
    expect(deployProblem({ branch: 'main', status: '', headPushed: false })).toMatch(/isn’t pushed/);
    expect(deployProblem({ branch: 'main', status: '', headPushed: null })).toMatch(/no upstream/);
    expect(deployProblem({ branch: 'try-banner', status: '', headPushed: true })).toMatch(/from main only/); // pushed elsewhere is not production
  });

  it('[SYNC-14] the project is named on every deploy; Wrangler is pinned exactly and makes a production deployment of main', () => {
    expect(projectArg(['--project', 'web-app'])).toBe('web-app');
    expect([projectArg([]), projectArg(['--project']), projectArg(['--project', '--other'])]).toEqual([null, null, null]);
    expect(WRANGLER).toMatch(/^wrangler@\d+\.\d+\.\d+$/);
    const args = wranglerArgs({ project: 'web-app', dir: 'apps/app/dist', commit: 'abc123', message: 'feat: x' });
    expect(args.slice(0, 5)).toEqual(['--yes', WRANGLER, 'pages', 'deploy', 'apps/app/dist']);
    expect(args.join(' ')).toContain('--project-name web-app --branch main --commit-hash abc123');
  });

  it('[SYNC-14] every Wrangler the docs tell the owner to run is the pinned one', () => {
    for (const doc of ['infra/web/README.md', 'docs/process.md']) {
      const named = [...readFileSync(doc, 'utf8').matchAll(/wrangler@[\w.-]+/g)].map((m) => m[0]);
      expect(named.length, doc).toBeGreaterThan(0);
      expect(new Set(named), doc).toEqual(new Set([WRANGLER]));
    }
  });
});
