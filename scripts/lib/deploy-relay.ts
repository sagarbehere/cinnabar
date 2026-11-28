/**
 * B-105: a relay's update from a checkout, one command (`npm run deploy:relay`), the README's steps in order: copy
 * `infra/relay` to the server, stage it as you (`stage.sh`), install it as root (`install.sh`, the one sudo prompt), then
 * check what answers. No server, address or account is named here: the command is given them (the repo is for anyone).
 */
import { DEFAULT_PORT } from '../../infra/relay/settings';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pinnedEvolu, type EvoluVersion } from '../../infra/relay/version';
import { arg, positionals } from './argv';
import { DEPLOY_FLAGS, relayCheck, relayVersionUrl } from './deploy-web';
import { REPO_ROOT } from './paths';

export interface RelayDeployArgs {
  /** `<user>@<server>`, as ssh and rsync take it. */
  target: string;
  /** The relay's public `/version`, from `--relay wss://<host>`; null when not named. */
  versionUrl: URL | null;
  /** The relay's port on the server (`CINNABAR_RELAY_PORT`), for the server's own checks. */
  port: number;
}

/** The flags `npm run deploy:relay` reads, each with a value; its README names each (`deploy-readmes.test.ts`). */
export const RELAY_DEPLOY_FLAGS = { relay: DEPLOY_FLAGS.relay, port: '--port' } as const;

const USAGE = `npm run deploy:relay -- <user>@<server> [${RELAY_DEPLOY_FLAGS.relay} wss://<public address>] [${RELAY_DEPLOY_FLAGS.port} <n>]`;

/** The command's arguments, or why they don't read. */
export function relayDeployArgs(argv: readonly string[]): RelayDeployArgs {
  const versionUrl = relayVersionUrl(argv);
  const portText = arg(RELAY_DEPLOY_FLAGS.port, argv, { needs: `${RELAY_DEPLOY_FLAGS.port} needs a value: ${USAGE}` });
  const port = portText === undefined ? DEFAULT_PORT : Number(portText);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error(`${RELAY_DEPLOY_FLAGS.port}: not a port: ${portText}`);
  const [target, ...extra] = positionals(argv, Object.values(RELAY_DEPLOY_FLAGS));
  if (!target || !/^[^-@\s][^@\s]*@[^@\s:]+$/.test(target) || extra.length)
    throw new Error(`Name the server as <user>@<server>: ${USAGE}`); // never a leading -, which ssh and rsync read as an option
  return { target, versionUrl, port };
}

/** The remote folder the relay is copied to, staged from and installed from (the README's). */
export const REMOTE_DIR = 'cinnabar-relay';

/** Each step's command and arguments, in order: the README's three, as given. */
export function relaySteps(target: string): { label: string; command: string; args: string[] }[] {
  return [
    {
      label: 'copy',
      command: 'rsync',
      args: [
        '-a',
        '--delete',
        '--exclude',
        '/node',
        '--exclude',
        '/app',
        '--exclude',
        '/node_modules',
        'infra/relay/',
        `${target}:${REMOTE_DIR}/`,
      ],
    },
    { label: 'stage', command: 'ssh', args: [target, `bash ~/${REMOTE_DIR}/stage.sh`] },
    // -t: sudo asks for the password on the terminal; the log read in the same session, so sudo asks once
    {
      label: 'install',
      command: 'ssh',
      args: [
        '-t',
        target,
        `sudo bash ~/${REMOTE_DIR}/install.sh && sudo journalctl -u cinnabar-relay -n 20 --no-pager`,
      ],
    },
  ];
}

/**
 * The server's own checks, run there once the service is up: `/health` (waiting up to `tries` seconds for it), then
 * `/version`. A POSIX script, run as `sh -c` (`serverCommand`) whatever the user's login shell is (fish, csh).
 */
export function serverCheck(port: number, tries = 15): string {
  const base = `http://127.0.0.1:${port}`;
  const wait = `ok=; for i in $(seq ${tries}); do curl -sf ${base}/health && ok=1 && break; sleep 1; done`;
  return `${wait}; [ -n "$ok" ] || { echo "no answer from ${base}/health after ${tries} s: see the log above" >&2; exit 1; }; echo; curl -sf ${base}/version`;
}

/**
 * What the public `/version` says against what was deployed: the relay must run the @evolu/common `infra/relay` pins (a
 * different one means the service runs an older install); against the app, `relayCheck`'s verdict (R-363), a protocol
 * the app doesn't speak stopping this deploy (ADR 153).
 */
export function relayVersionCheck(o: { deployed: string; app: EvoluVersion; answered: EvoluVersion }): {
  ok: boolean;
  text: string;
} {
  const { deployed, app, answered } = o;
  if (answered.evolu !== deployed)
    return {
      ok: false,
      text: `The relay answers @evolu/common ${answered.evolu}, but ${deployed} was deployed: the service didn't restart on the new install (its log, above).`,
    };
  const verdict = relayCheck(app, { version: answered });
  return { ok: verdict.level !== 'warning', text: verdict.text };
}

/** The @evolu/common version `infra/relay` pins: what a relay deploy installs. */
export const relayEvoluPin = (): string =>
  pinnedEvolu(
    JSON.parse(readFileSync(join(REPO_ROOT, 'infra/relay/package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    },
  );

/** What ssh runs on the server: `script` under `sh`, single-quoted (it holds no single quote of its own). */
export function serverCommand(script: string): string {
  if (script.includes("'")) throw new Error('a server script with a single quote would end its quoting');
  return `sh -c '${script}'`;
}
