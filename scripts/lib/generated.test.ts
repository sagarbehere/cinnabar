import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { regenerate } from './generated';

describe('generated files (R-91)', () => {
  let dir = '';
  beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'generated-'))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('with check, a changed or missing file is stale and nothing is written; without, both are written', async () => {
    const same = join(dir, 'same.md'), changed = join(dir, 'changed.md'), missing = join(dir, 'missing.md');
    writeFileSync(same, 'a');
    writeFileSync(changed, 'old');
    const artifacts = [{ path: same, render: () => 'a' }, { path: changed, render: () => 'new' }, { path: missing, render: async () => 'm' }];
    expect(await regenerate(artifacts, { check: true })).toEqual({ written: [], stale: [changed, missing] });
    expect(readFileSync(changed, 'utf8')).toBe('old');
    expect(await regenerate(artifacts, { check: false })).toEqual({ written: [changed, missing], stale: [] });
    expect(readFileSync(missing, 'utf8')).toBe('m');
  });

  it('names a file in an output folder that nothing produces', async () => {
    writeFileSync(join(dir, 'kept.md'), 'k');
    writeFileSync(join(dir, 'orphan.md'), 'o');
    const r = await regenerate([{ path: join(dir, 'kept.md'), render: () => 'k' }], { check: true, folders: [dir] });
    expect(r.stale).toEqual([`${join(dir, 'orphan.md')} (not produced by any generator)`]);
  });

  it('a file it can’t read for another reason is an error, never taken for missing', async () => {
    const folder = join(dir, 'is-a-folder.md');
    mkdirSync(folder);
    await expect(regenerate([{ path: folder, render: () => 'x' }], { check: true })).rejects.toThrow(/EISDIR/);
  });
});
