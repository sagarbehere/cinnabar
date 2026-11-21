import { spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PORT } from '../../infra/relay/settings';
import { deployProblem } from '../../scripts/lib/deploy-web';
import {
  REMOTE_DIR,
  relayDeployArgs,
  relaySteps,
  relayVersionCheck,
  serverCheck,
  serverCommand,
} from '../../scripts/lib/deploy-relay';

// [SYNC-25] B-105: a relay's update in one command; what it runs is checked here, the server isn't touched.

describe('a relay’s deploy (B-105)', () => {
  it('[SYNC-25] takes the server as <user>@<server>, the public address and a port; names none of its own', () => {
    expect(relayDeployArgs(['me@relay.example'])).toEqual({
      target: 'me@relay.example',
      versionUrl: null,
      port: DEFAULT_PORT,
    });
    const all = relayDeployArgs(['--relay', 'wss://sync.example.org', 'me@10.0.0.2', '--port', '4100']);
    expect([all.target, all.versionUrl?.href, all.port]).toEqual([
      'me@10.0.0.2',
      'https://sync.example.org/version',
      4100,
    ]);
    for (const bad of [
      [],
      ['relay.example'],
      ['me@relay.example', 'extra'],
      ['me@relay.example', '--port', 'x'],
      ['me@relay.example', '--port', '70000'],
      ['me@relay.example', '--relay'],
      ['me@host:22'],
      ['-oProxyCommand=x@host'],
    ]) {
      expect(() => relayDeployArgs(bad), bad.join(' ')).toThrow();
    }
  });

  it('[SYNC-25] deploys only a committed, pushed main, as the web app does', () => {
    expect(deployProblem({ branch: 'main', status: '', headPushed: true }, 'the relay')).toBeNull();
    expect(deployProblem({ branch: 'try', status: '', headPushed: true }, 'the relay')).toMatch(
      /^This is try: the relay is deployed from main only/,
    );
    expect(
      deployProblem({ branch: 'main', status: ' M infra/relay/relay.ts\n', headPushed: true }, 'the relay'),
    ).toMatch(/uncommitted/);
  });

  it('[SYNC-25] runs the README’s three steps in order: copy (keeping the server’s own Node and install), stage as the user, install as root with the log after', () => {
    const steps = relaySteps('me@relay.example');
    expect(steps.map((s) => s.label)).toEqual(['copy', 'stage', 'install']);
    const [copy, stage, install] = steps;
    expect(copy?.args).toEqual([
      '-a',
      '--delete',
      '--exclude',
      '/node',
      '--exclude',
      '/app',
      '--exclude',
      '/node_modules',
      'infra/relay/',
      `me@relay.example:${REMOTE_DIR}/`,
    ]);
    expect(stage?.args).toEqual(['me@relay.example', `bash ~/${REMOTE_DIR}/stage.sh`]);
    expect(install?.args.slice(0, 2)).toEqual(['-t', 'me@relay.example']); // a terminal for sudo's one prompt
    expect(install?.args[2]).toMatch(
      /^sudo bash ~\/cinnabar-relay\/install\.sh && sudo journalctl -u cinnabar-relay -n 20 --no-pager$/,
    );
  });

  it('[SYNC-25] the server’s own check waits for /health, then reads /version, on its port', () => {
    expect(serverCheck(4100, 3)).toBe(
      'ok=; for i in $(seq 3); do curl -sf http://127.0.0.1:4100/health && ok=1 && break; sleep 1; done; [ -n "$ok" ] || { echo "no answer from http://127.0.0.1:4100/health after 3 s: see the log above" >&2; exit 1; }; echo; curl -sf http://127.0.0.1:4100/version',
    );
  });

  it('[SYNC-25] run under sh, with nothing answering /health it says so and fails (review F1 of 2a50216)', async () => {
    const port = await new Promise<number>((resolve) => {
      // a port nothing listens on: taken, then let go
      const server = createServer().listen(0, '127.0.0.1', () => {
        const { port: free } = server.address() as { port: number };
        server.close(() => resolve(free));
      });
    });
    const ran = spawnSync('bash', ['-c', serverCommand(serverCheck(port, 1))], { encoding: 'utf8' }); // as ssh hands it to a login shell
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain(`no answer from http://127.0.0.1:${port}/health after 1 s`);
    expect(() => serverCommand("echo 'x'")).toThrow(/single quote/);
  });

  it('[SYNC-25] the public /version must be what was deployed and speak the app’s protocol', () => {
    const app = { protocol: 1, evolu: '8.26.0' };
    expect(relayVersionCheck({ deployed: '8.26.0', app, answered: { protocol: 1, evolu: '8.26.0' } })).toEqual({
      ok: true,
      text: "The relay speaks the app's Evolu protocol (1, @evolu/common 8.26.0).",
    });
    expect(relayVersionCheck({ deployed: '8.26.1', app, answered: { protocol: 1, evolu: '8.26.1' } }).text).toBe(
      'The relay runs @evolu/common 8.26.1, the app 8.26.0: the same protocol (1), so they sync.',
    );
    expect(relayVersionCheck({ deployed: '8.26.0', app, answered: { protocol: 1, evolu: '8.24.1' } }).ok).toBe(false); // the old install still running
    expect(relayVersionCheck({ deployed: '9.0.0', app, answered: { protocol: 2, evolu: '9.0.0' } })).toMatchObject({
      ok: false,
      text: expect.stringMatching(/won't sync/),
    });
  });
});
