// A stranger deploys from the READMEs: every flag a deploy script reads is named in its README. The scripts declare
// their flags in tables (`DEPLOY_FLAGS`, `RELAY_DEPLOY_FLAGS`) and read each through them, so a flag added to a table
// and not to its README fails here, and one read by hand beside the table fails too.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEPLOY_FLAGS } from '../../scripts/lib/deploy-web';
import { RELAY_DEPLOY_FLAGS } from '../../scripts/lib/deploy-relay';
import { REPO_ROOT } from '../../scripts/lib/paths';

const read = (path: string) => readFileSync(join(REPO_ROOT, path), 'utf8');

/** Flags read by their written name: `arg('--x')`, `argv.indexOf('--x')`, `argv.includes('--x')`, a hand reader's `take('--x')`. */
const readByHand = (code: string): string[] => [
  ...new Set([...code.matchAll(/\b(?:arg|take|indexOf|includes)\(\s*'(--[a-z][a-z-]*)'/g)].map((m) => m[1]!)),
];

const DEPLOYS = [
  {
    readme: 'infra/relay/README.md',
    flags: Object.values(RELAY_DEPLOY_FLAGS),
    code: ['scripts/deploy-relay.ts', 'scripts/lib/deploy-relay.ts'],
  },
  {
    readme: 'infra/web/README.md',
    flags: Object.values(DEPLOY_FLAGS),
    code: ['scripts/deploy-web.ts', 'scripts/lib/deploy-web.ts'],
  },
];

describe('the deploy READMEs name every flag their scripts read', () => {
  it('sees a flag read by its written name, and not an argument handed on to another tool', () => {
    expect(
      readByHand("take('--relay'); arg('--port', argv); argv.indexOf('--project'); argv.includes( '--dry' );"),
    ).toEqual(['--relay', '--port', '--project', '--dry']);
    expect(
      readByHand("['rev-parse', '--abbrev-ref', 'HEAD']; ['--project-name', name]; arg(DEPLOY_FLAGS.relay)"),
    ).toEqual([]);
  });

  it.each(DEPLOYS)(
    '$readme names each flag its script declares, and the script reads none beside its table',
    ({ readme, flags, code }) => {
      const text = read(readme);
      expect(flags.filter((flag) => !text.includes(flag))).toEqual([]);
      expect(readByHand(code.map(read).join('\n'))).toEqual([]);
    },
  );
});
