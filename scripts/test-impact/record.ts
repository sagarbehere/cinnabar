// ADR 042: recording the coverage map during a full run (TEST_IMPACT_RECORD=1, set by
// `verify:commit`). Each Chromium test writes the lines it ran to raw/; each worker writes the lines
// that have code at all; the global teardown merges them into a pending map with the commit, which
// `verify:commit` promotes to map.json only when the end-to-end step passed (ADR 048).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { git } from '../lib/git';
import { addRanges, linesFromCoverage, toRanges, type CoverageEntry, type LineRanges, type LineSets, type MapContext } from './coverage';
import type { ImpactMap, MapTest } from './choose';
import { mapFile, pendingMapFile, rawDir } from './paths';
import { testId } from './runlog';

export const recording = (): boolean => process.env.TEST_IMPACT_RECORD === '1';

const repoRoot = resolve(import.meta.dirname, '../..');
const appRoot = join(repoRoot, 'apps/app');

/** Where a URL of the app under test was served from: a dev-server module, or a built asset. */
function fileOfUrl(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null; // not a URL (a `data:` or an inline script's): no file of ours ran from it
  }
  const path = decodeURIComponent(u.pathname);
  if (path.startsWith('/@fs/')) return path.slice('/@fs'.length);
  if (path.startsWith('/@') || path.includes('/node_modules/')) return null;
  if (path.startsWith('/assets/') && existsSync(join(appRoot, 'dist-e2e'))) return join(appRoot, 'dist-e2e', path);
  return join(appRoot, path);
}

/** What one Playwright worker collects across its tests. */
export interface WorkerCoverage {
  /** Every line with generated code, per file. */
  mappable: LineSets;
  /** Repo files that ran without a usable source map (ADR 048). */
  unreadable: Set<string>;
}

export const newWorkerCoverage = (): WorkerCoverage => ({ mappable: new Map(), unreadable: new Set() });

/** Coverage of one test → the lines it ran; the worker collects every line with code. */
export async function recordTest(entries: CoverageEntry[], test: { file: string; line: number; title: string }, worker: WorkerCoverage): Promise<void> {
  const ctx: MapContext = {
    repoRoot,
    fileOfUrl,
    loadMap: async (url) => {
      try {
        const r = await fetch(url);
        return r.ok ? await r.text() : null;
      } catch {
        return null; // listed as unreadable by linesFromCoverage
      }
    },
  };
  const { executed, mappable: here, unreadable } = await linesFromCoverage(entries, ctx);
  addRanges(worker.mappable, toRanges(here));
  for (const f of unreadable) worker.unreadable.add(f);
  const record: MapTest = { id: testId(test.file, test.line), file: relative(repoRoot, test.file), title: test.title, lines: toRanges(executed) };
  mkdirSync(rawDir(), { recursive: true });
  // Named by id and title: tests made in one loop share a line (ADR 048).
  const name = createHash('sha1').update(`${record.id}\n${record.title}`).digest('hex');
  writeFileSync(join(rawDir(), `test-${name}.json`), JSON.stringify(record));
}

export function recordWorker(worker: WorkerCoverage, workerIndex: number): void {
  if (worker.mappable.size === 0 && worker.unreadable.size === 0) return;
  mkdirSync(rawDir(), { recursive: true });
  const data = { mappable: toRanges(worker.mappable), unreadable: [...worker.unreadable] };
  writeFileSync(join(rawDir(), `worker-${workerIndex}-${process.pid}.json`), JSON.stringify(data));
}

export function startRecording(): void {
  if (!recording()) return;
  rmSync(rawDir(), { recursive: true, force: true });
  rmSync(pendingMapFile(), { force: true }); // an older run's map must never be promoted by this one
  mkdirSync(rawDir(), { recursive: true });
}

/** Merges raw/ into the pending map (written atomically), with the commit the run tested. */
export function finishRecording(): void {
  if (!recording() || !existsSync(rawDir())) return;
  const tests: MapTest[] = [];
  const mappable: LineSets = new Map();
  const unreadable = new Set<string>();
  for (const f of readdirSync(rawDir())) {
    const text = readFileSync(join(rawDir(), f), 'utf8');
    if (f.startsWith('test-')) tests.push(JSON.parse(text) as MapTest);
    else {
      const worker = JSON.parse(text) as { mappable: LineRanges; unreadable: string[] };
      addRanges(mappable, worker.mappable);
      for (const u of worker.unreadable) unreadable.add(u);
    }
  }
  for (const f of mappable.keys()) unreadable.delete(f); // another test or worker mapped it
  if (tests.length === 0) {
    console.log('test impact: no test recorded any coverage, so no new map');
    return;
  }
  const commit = git(['rev-parse', 'HEAD'], { cwd: repoRoot });
  const byIdThenTitle = (a: MapTest, b: MapTest) => (a.id === b.id ? (a.title < b.title ? -1 : 1) : a.id < b.id ? -1 : 1);
  const map: ImpactMap = {
    commit, recordedAt: new Date().toISOString(), machine: hostname(), tests: tests.sort(byIdThenTitle), mappable: toRanges(mappable),
    unreadable: [...unreadable].sort(),
  };
  const tmp = `${pendingMapFile()}.tmp`;
  writeFileSync(tmp, JSON.stringify(map));
  renameSync(tmp, pendingMapFile());
  rmSync(rawDir(), { recursive: true, force: true });
  console.log(`test impact: recorded ${tests.length} tests on ${commit.slice(0, 7)} (pending until the end-to-end step passes)`);
  for (const u of map.unreadable ?? []) console.log(`test impact: no usable source map for ${u}: a change to it runs every test`);
}

/** [ADR 048] The end-to-end step passed: the pending map becomes the map. False if there was none. */
export function promoteMap(): boolean {
  if (!existsSync(pendingMapFile())) return false;
  renameSync(pendingMapFile(), mapFile());
  return true;
}

/** [ADR 048] The end-to-end step failed: its coverage stops at the failure, so the old map stays. */
export function discardMap(): void {
  rmSync(pendingMapFile(), { force: true });
}
