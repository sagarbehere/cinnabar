import { readFileSync } from 'node:fs';
import { VERSION_SOURCE } from '../../scripts/lib/version-bump';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  appEvoluPath,
  appProtocol,
  deployGate,
  deployProblem,
  formsCheckedArg,
  formsJudgedFrom,
  gateWords,
  overrideArg,
  projectArg,
  readEvoluVersion,
  relayAnswer,
  relayCheck,
  relayVersionUrl,
  WRANGLER,
  webFormsProblem,
  wranglerArgs,
} from '../../scripts/lib/deploy-web';
import { REPO_ROOT } from '../../scripts/lib/paths';

describe('the web app’s deploy (ADR 147 decision 1)', () => {
  it('[SYNC-14] deploys only a committed, pushed HEAD', () => {
    expect(deployProblem({ branch: 'main', status: '', headPushed: true }, 'the web app')).toBeNull();
    expect(
      deployProblem({ branch: 'main', status: ' M apps/app/src/main.ts\n', headPushed: true }, 'the web app'),
    ).toMatch(/uncommitted/);
    expect(deployProblem({ branch: 'main', status: '?? notes.txt\n', headPushed: true }, 'the web app')).toMatch(
      /uncommitted/,
    ); // untracked files too: the build could read them
    expect(deployProblem({ branch: 'main', status: '', headPushed: false }, 'the web app')).toMatch(/isn’t pushed/);
    expect(deployProblem({ branch: 'main', status: '', headPushed: null }, 'the web app')).toMatch(/no upstream/);
    expect(deployProblem({ branch: 'try-banner', status: '', headPushed: true }, 'the web app')).toMatch(
      /from main only/,
    ); // pushed elsewhere is not production
  });

  it('[SYNC-14] the project is named on every deploy; Wrangler is pinned exactly and makes a production deployment of main', () => {
    expect(projectArg(['--project', 'web-app'])).toBe('web-app');
    expect(projectArg([])).toBeNull();
    for (const argv of [['--project'], ['--project', '--other']])
      expect(() => projectArg(argv), argv.join(' ')).toThrow('Name the Pages project');
    expect(WRANGLER).toMatch(/^wrangler@\d+\.\d+\.\d+$/);
    const args = wranglerArgs({
      project: 'web-app',
      dir: 'apps/app/dist',
      commit: 'abc123',
      message: 'feat: x',
      gate: { kind: 'full-run', commit: 'abc123' },
      formsChecked: null,
    });
    expect(args.slice(0, 5)).toEqual(['--yes', WRANGLER, 'pages', 'deploy', 'apps/app/dist']);
    expect(args.join(' ')).toContain('--project-name web-app --branch main --commit-hash abc123');
    expect(args[args.indexOf('--commit-message') + 1]).toBe('feat: x');
  });

  it('[SYNC-14] ADR 205: only a commit whose full run passed, or the last before it that changed more than docs; else the owner’s override, with a reason the deployment keeps', () => {
    const run = (commit: string, failedSteps: string[] = []) => ({
      at: '2026-11-13T10:00:00Z',
      machine: 'mac',
      tier: 'full' as const,
      tree: `t-${commit}`,
      commit,
      seconds: 1,
      results: [],
      failedSteps,
    });
    const since: Record<string, string[]> = {
      code: ['packages/core/src/tasks.ts'],
      docs: ['docs/progress.md'],
      spec: ['docs/spec/ui.md', 'docs/progress.md'],
      version: [VERSION_SOURCE, 'docs/CHANGELOG.md'],
    };
    const git = (base: keyof typeof since) => ({
      isAncestor: () => true,
      pathsSince: () => since[base]!,
      fileAt: (rev: string, path: string) =>
        path === VERSION_SOURCE ? `export const APP_VERSION = '${rev === 'h' ? '0.10.0' : '0.9.0'}';\n` : null,
    });
    expect(deployGate('h', [run('h')], git('code'), null)).toEqual({ kind: 'full-run', commit: 'h' }); // a pass on it
    expect(deployGate('h', [run('p')], git('docs'), null)).toEqual({ kind: 'full-run', commit: 'p' }); // only docs since a pass
    expect(deployGate('h', [run('p')], git('spec'), null)).toEqual({ kind: 'full-run', commit: 'p' }); // the spec too: no build changes
    expect(deployGate('h', [run('p')], git('version'), null)).toEqual({ kind: 'full-run', commit: 'p' }); // a release's version bump
    expect(deployGate('h', [run('p')], git('code'), null)).toMatchObject({
      problem: expect.stringMatching(/No full run that skipped nothing passed on h.*--without-full-run/),
    }); // code since the pass
    expect(deployGate('h', [run('h', ['e2e'])], git('code'), null)).toMatchObject({ problem: expect.any(String) }); // a failed run
    expect(deployGate('h', [], git('code'), null)).toMatchObject({ problem: expect.any(String) }); // none
    // ADR 205's amendment: a run that skipped tests this machine can't run (the VPS's) doesn't count; an older whole one does
    const partial = { ...run('h'), skipped: ['visual: the snapshots, recorded on macOS'] };
    expect(deployGate('h', [partial], git('code'), null)).toMatchObject({
      problem: expect.stringMatching(/No full run that skipped nothing passed on h/),
    });
    expect(deployGate('h', [run('p'), partial], git('docs'), null)).toEqual({ kind: 'full-run', commit: 'p' });
    expect(deployGate('h', [], git('code'), 'the load held the run')).toEqual({
      kind: 'override',
      reason: 'the load held the run',
    });
    expect(overrideArg(['--project', 'web-app'])).toBeNull();
    expect(overrideArg(['--without-full-run', 'the load held the run'])).toBe('the load held the run');
    expect(() => overrideArg(['--without-full-run'])).toThrow(/Say why/);
    expect(() => overrideArg(['--without-full-run', '--project', 'x'])).toThrow(/Say why/);
    // every deploy's first line says the same of its gate (the web app, TestFlight, the Mac release)
    expect([
      gateWords({ kind: 'full-run', commit: '0123456789abcdef' }),
      gateWords({ kind: 'override', reason: 'the load held the run' }),
    ]).toEqual(['the full run of 0123456 passed', 'WITHOUT a full run (the load held the run)']);
    const args = wranglerArgs({
      project: 'web-app',
      dir: 'apps/app/dist',
      commit: 'h',
      message: 'feat: x',
      gate: { kind: 'override', reason: 'the load held the run' },
      formsChecked: null,
    });
    expect(args[args.indexOf('--commit-message') + 1]).toBe(
      'feat: x [deployed without a full run: the load held the run]',
    );
  });

  it('[SYNC-14] ADR 254 decision 3: changed owners of stored forms are counted from the mark, or from a later commit the owner checked', () => {
    // main as a line of commits: v (the mark's tag), then a, b, c, HEAD h; x is on no line through them
    const line = ['old', 'v', 'a', 'b', 'c', 'h'];
    const isAncestor = (p: string, q: string) =>
      line.includes(p) && line.includes(q) && line.indexOf(p) <= line.indexOf(q);
    const from = (checked: string[]) => formsJudgedFrom({ tag: 'v', head: 'h', checked, isAncestor });
    expect(from([])).toBe('v');
    expect(from(['a', 'c', 'b'])).toBe('c'); // the newest, whatever the records' order
    expect(from(['old'])).toBe('v'); // checked before the mark: the mark counts
    expect(from(['x'])).toBe('v'); // not on the way to HEAD
  });

  it('[SYNC-14] ADR 254 decision 3: a stored form ahead of the mark is refused, unless the owner says what was checked', () => {
    const base = { tag: 'v0.11.0', inClone: true, newColumns: [], owners: [], checked: null, marks: 'the runbook' };
    expect(webFormsProblem(base)).toBeNull();
    // no mark yet: every deploy asks
    expect(webFormsProblem({ ...base, tag: null })).toContain('No native app version is marked yet (the runbook)');
    expect(webFormsProblem({ ...base, tag: null, checked: 'nothing new is written' })).toBeNull();
    // the mark's tag must be here to diff against
    expect(webFormsProblem({ ...base, inClone: false })).toContain("v0.11.0 isn't in this clone: git fetch --tags");
    expect(webFormsProblem({ ...base, inClone: false, checked: 'x' })).toContain('git fetch --tags');
    // a changed owner asks; a new synced column is refused whatever is said
    const owners = ['packages/core/src/settings.ts'];
    expect(webFormsProblem({ ...base, owners })).toContain('--stored-forms-checked');
    expect(webFormsProblem({ ...base, owners, checked: 'the new setting is read by 0.11.0' })).toBeNull();
    expect(webFormsProblem({ ...base, newColumns: ['task.mood'], checked: 'x' })).toContain('task.mood');
  });

  it('[SYNC-14] the owner’s word is read as the full run’s override is: given empty, refused', () => {
    expect(formsCheckedArg([])).toBeNull();
    expect(formsCheckedArg(['--stored-forms-checked', ' read by 0.11.0 '])).toBe('read by 0.11.0');
    for (const argv of [
      ['--stored-forms-checked'],
      ['--stored-forms-checked', '  '],
      ['--stored-forms-checked', '--project', 'x'],
    ])
      expect(() => formsCheckedArg(argv), argv.join(' ')).toThrow('Say what you checked');
  });

  it('[SYNC-14] the owner’s word that the stored forms were checked is kept in the deployment’s message', () => {
    const args = wranglerArgs({
      project: 'web-app',
      dir: 'apps/app/dist',
      commit: 'h',
      message: 'feat: x',
      gate: { kind: 'override', reason: 'the load held the run' },
      formsChecked: 'the new setting is read by 0.11.0',
    });
    expect(args[args.indexOf('--commit-message') + 1]).toBe(
      'feat: x [deployed without a full run: the load held the run] [stored forms checked: the new setting is read by 0.11.0]',
    );
  });

  it('[SYNC-14] every Wrangler the docs tell the owner to run is the pinned one', () => {
    for (const doc of ['infra/web/README.md', 'docs/runbooks.md']) {
      const named = [...readFileSync(join(REPO_ROOT, doc), 'utf8').matchAll(/wrangler@[\w.-]+/g)].map((m) => m[0]);
      expect(named.length, doc).toBeGreaterThan(0);
      expect(new Set(named), doc).toEqual(new Set([WRANGLER]));
    }
  });

  it('[SYNC-23] the relay named by --relay is asked at /version, from its wss:// or https:// address', () => {
    expect(relayVersionUrl(['--project', 'web-app'])).toBeNull();
    expect(relayVersionUrl(['--relay', 'wss://sync.example.org'])?.href).toBe('https://sync.example.org/version');
    expect(relayVersionUrl(['--relay', 'https://sync.example.org/'])?.href).toBe('https://sync.example.org/version');
    expect(relayVersionUrl(['--relay', 'ws://localhost:4000?ownerId=x'])?.href).toBe('http://localhost:4000/version');
    expect(() => relayVersionUrl(['--relay'])).toThrow(/Name the relay/);
    expect(() => relayVersionUrl(['--relay', '--project'])).toThrow(/Name the relay/);
    expect(() => relayVersionUrl(['--relay', 'ftp://sync.example.org'])).toThrow(/not a relay/);
  });

  it('[SYNC-23] only a version is read as one', () => {
    expect(readEvoluVersion({ protocol: 1, evolu: '8.23.2' })).toEqual({ protocol: 1, evolu: '8.23.2' });
    for (const body of [
      null,
      'ok',
      { status: 'ok' },
      { protocol: '1', evolu: '8.23.2' },
      { protocol: 1.5, evolu: '8' },
      { protocol: 1 },
    ])
      expect(readEvoluVersion(body)).toBeNull();
  });

  it('[SYNC-23] a relay on another protocol is a warning; another Evolu version on the same protocol a note; no relay, not checked', () => {
    const build = { protocol: 1, evolu: '8.23.2' };
    expect(relayCheck(build, { version: build }).level).toBe('ok');
    const other = relayCheck(build, { version: { protocol: 2, evolu: '9.0.0' } });
    expect(other.level).toBe('warning');
    expect(other.text).toMatch(/protocol 2 .*the app speaks 1.*won't sync/);
    expect(relayCheck(build, { version: { protocol: 1, evolu: '8.24.0' } })).toMatchObject({
      level: 'note',
      text: expect.stringMatching(/same protocol \(1\), so they sync/),
    });
    expect(relayCheck(build, { problem: 'refused' })).toEqual({
      level: 'note',
      text: 'Not checked against the relay: refused',
    });
    expect(relayCheck(build, null).text).toMatch(/Not checked against a relay: name it with --relay/);
  });

  it('[SYNC-23] an answer that isn’t a version (another status, a login page, other JSON) is reported as not checked, never stops the deploy', () => {
    const url = new URL('https://sync.example.org/version');
    expect(relayAnswer(url, 200, '{"protocol":1,"evolu":"8.23.2"}')).toEqual({
      version: { protocol: 1, evolu: '8.23.2' },
    });
    expect(relayAnswer(url, 426, '')).toEqual({
      problem: 'https://sync.example.org/version answered 426 (a relay from before ADR 153?)',
    });
    expect(relayAnswer(url, 200, '<!doctype html><title>Sign in</title>')).toMatchObject({
      problem: expect.stringMatching(/other than JSON/),
    });
    expect(relayAnswer(url, 200, '{"status":"ok"}')).toEqual({
      problem: 'https://sync.example.org/version answered something other than a version',
    });
  });

  it('[SYNC-23] the build’s protocol is the app’s @evolu/common, never infra/relay’s own install (R-190)', async () => {
    expect(appEvoluPath()).not.toContain('infra/relay');
    expect(appEvoluPath()).toMatch(/node_modules\/@evolu\/common\//);
    const { protocolVersion } = (await import(pathToFileURL(appEvoluPath()).href)) as { protocolVersion: number };
    expect(await appProtocol()).toBe(protocolVersion);
  });
});
