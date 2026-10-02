import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { git } from '../lib/git';

// The commit-msg hook end to end (ADR 046, Q21): `spec:check --message-file` reads the message git
// wrote and judges the staged change strictly. In a throwaway repository with one staged app file.
const repo = mkdtempSync(join(tmpdir(), 'spec-check-cli-'));
const script = join(import.meta.dirname, '../spec-check.ts');
const tsx = join(import.meta.dirname, '../../node_modules/.bin/tsx');
afterAll(() => rmSync(repo, { recursive: true, force: true }));

function hook(message: string): number | null {
  writeFileSync(join(repo, 'MSG'), message);
  return spawnSync(tsx, [script, '--message-file', join(repo, 'MSG')], { cwd: repo, encoding: 'utf8' }).status;
}

describe('spec:check --message-file (the commit-msg hook)', () => {
  it('fails code without a spec change, and passes it with a waiver in the message', () => {
    mkdirSync(join(repo, 'docs/spec'), { recursive: true });
    mkdirSync(join(repo, 'docs/reviews'), { recursive: true });
    mkdirSync(join(repo, 'apps/app/src'), { recursive: true });
    writeFileSync(join(repo, 'docs/status.json'), '{"phase": 3}');
    git(['init', '-q'], { cwd: repo });
    git(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'root'], { cwd: repo });
    writeFileSync(join(repo, 'apps/app/src/store.ts'), 'export const a = 1;\n');
    git(['add', 'apps/app/src/store.ts'], { cwd: repo });
    expect(hook('feat: x\n')).toBe(1);
    expect(hook('refactor: x\n\nno-spec-change: pure rename\n')).toBe(0);
  });
});
