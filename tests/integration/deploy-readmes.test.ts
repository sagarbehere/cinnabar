// A stranger deploys from the READMEs: every flag a deploy script reads is named in its README, so a flag added to a
// script and not to its README fails here. The flags are read from the scripts' own code, in the forms they take them.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../../scripts/lib/paths';

const read = (path: string) => readFileSync(join(REPO_ROOT, path), 'utf8');

/** The flags a script's files read: `take('--x')`, `argv.indexOf('--x')`, `argv.includes('--x')`. */
const flagsRead = (code: string): string[] => [
  ...new Set([...code.matchAll(/\b(?:take|indexOf|includes)\(\s*'(--[a-z][a-z-]*)'\s*\)/g)].map((m) => m[1]!)),
];

const DEPLOYS = [
  { readme: 'infra/relay/README.md', code: ['scripts/deploy-relay.ts', 'scripts/lib/deploy-relay.ts'] },
  { readme: 'infra/web/README.md', code: ['scripts/deploy-web.ts', 'scripts/lib/deploy-web.ts'] },
];

describe('the deploy READMEs name every flag their scripts read', () => {
  it('reads the flags in each form the scripts use, and not an argument handed on to another tool', () => {
    expect(flagsRead("take('--relay'); const i = argv.indexOf('--project'); argv.includes( '--dry' );")).toEqual([
      '--relay',
      '--project',
      '--dry',
    ]);
    expect(flagsRead("['rev-parse', '--abbrev-ref', 'HEAD']; ['--project-name', name]")).toEqual([]);
  });

  it.each(DEPLOYS)('$readme names each flag its script reads', ({ readme, code }) => {
    const flags = flagsRead(code.map(read).join('\n'));
    expect(flags.length, 'a deploy script reads flags').toBeGreaterThan(0);
    const text = read(readme);
    expect(flags.filter((flag) => !text.includes(flag))).toEqual([]);
  });
});
