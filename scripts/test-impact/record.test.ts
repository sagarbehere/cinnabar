import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ImpactMap } from './choose';
import { mapFile, pendingMapFile } from './paths';
import { discardMap, finishRecording, newWorkerCoverage, promoteMap, recordTest, recordWorker, startRecording } from './record';

// ADR 048, decision 6: the map is replaced only by a run whose end-to-end step passed; tests that
// share a line keep separate coverage; unreadable source maps are listed.

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'impact-'));
  process.env.TEST_IMPACT_DIR = dir;
  process.env.TEST_IMPACT_RECORD = '1';
});
afterEach(() => {
  delete process.env.TEST_IMPACT_DIR;
  delete process.env.TEST_IMPACT_RECORD;
  rmSync(dir, { recursive: true, force: true });
});

const OLD: ImpactMap = { commit: 'old', recordedAt: '2026-10-01T00:00:00Z', machine: 'mac', tests: [], mappable: {} };
const read = (f: string) => JSON.parse(readFileSync(f, 'utf8')) as ImpactMap;

async function recordRun(): Promise<void> {
  startRecording();
  const worker = newWorkerCoverage();
  worker.unreadable.add('packages/filter/src/generated/parser.js');
  // Two tests on one line (made in a loop): both keep their coverage.
  await recordTest([], { file: join(import.meta.dirname, '../../tests/e2e/a.spec.ts'), line: 5, title: 'a › one' }, worker);
  await recordTest([], { file: join(import.meta.dirname, '../../tests/e2e/a.spec.ts'), line: 5, title: 'a › two' }, worker);
  recordWorker(worker, 0);
  finishRecording();
}

describe('recording the coverage map (ADR 048)', () => {
  it('a run writes a pending map; only promoting it replaces the map', async () => {
    writeFileSync(mapFile(), JSON.stringify(OLD));
    await recordRun();
    expect(read(mapFile()).commit).toBe('old');
    const pending = read(pendingMapFile());
    expect(pending.tests.map((t) => t.title)).toEqual(['a › one', 'a › two']);
    expect(pending.unreadable).toEqual(['packages/filter/src/generated/parser.js']);
    expect(promoteMap()).toBe(true);
    expect(read(mapFile()).tests).toHaveLength(2);
    expect(existsSync(pendingMapFile())).toBe(false);
  });

  it('a failed run keeps the old map', async () => {
    writeFileSync(mapFile(), JSON.stringify(OLD));
    await recordRun();
    discardMap();
    expect(read(mapFile()).commit).toBe('old');
    expect(existsSync(pendingMapFile())).toBe(false);
    expect(promoteMap()).toBe(false);
  });

  it('a new run never promotes the pending map of an older run (review F3)', async () => {
    writeFileSync(mapFile(), JSON.stringify(OLD));
    writeFileSync(pendingMapFile(), JSON.stringify({ ...OLD, commit: 'stale' }));
    startRecording();
    finishRecording(); // recorded nothing
    expect(promoteMap()).toBe(false);
    expect(read(mapFile()).commit).toBe('old');
  });

  it('a file another test or worker did map is not unreadable in the merged map', async () => {
    startRecording();
    const a = newWorkerCoverage();
    a.unreadable.add('packages/ui/src/components/Chip.vue');
    a.unreadable.add('packages/filter/src/generated/parser.js');
    const b = newWorkerCoverage();
    b.mappable.set('packages/ui/src/components/Chip.vue', new Set([3]));
    await recordTest([], { file: join(import.meta.dirname, '../../tests/e2e/a.spec.ts'), line: 5, title: 'a' }, a);
    recordWorker(a, 0);
    recordWorker(b, 1);
    finishRecording();
    expect(read(pendingMapFile()).unreadable).toEqual(['packages/filter/src/generated/parser.js']);
  });
});
