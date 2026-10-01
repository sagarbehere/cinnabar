// ADR 042: recording the coverage map during a full run (TEST_IMPACT_RECORD=1, set by
// `verify:commit`). Each Chromium test writes the lines it ran to raw/; each worker writes the lines
// that have code at all; the global teardown merges them into map.json with the commit.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { addRanges, linesFromCoverage, toRanges, type CoverageEntry, type LineRanges, type LineSets, type MapContext } from './coverage';
import type { ImpactMap, MapTest } from './choose';
import { mapFile, rawDir } from './paths';

export const recording = (): boolean => process.env.TEST_IMPACT_RECORD === '1';

const repoRoot = resolve(import.meta.dirname, '../..');
const appRoot = join(repoRoot, 'apps/app');

/** Where a URL of the app under test was served from: a dev-server module, or a built asset. */
function fileOfUrl(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const path = decodeURIComponent(u.pathname);
  if (path.startsWith('/@fs/')) return path.slice('/@fs'.length);
  if (path.startsWith('/@') || path.includes('/node_modules/')) return null;
  if (path.startsWith('/assets/') && existsSync(join(appRoot, 'dist-e2e'))) return join(appRoot, 'dist-e2e', path);
  return join(appRoot, path);
}

/** Coverage of one test → the lines it ran; the worker's `mappable` collects every line with code. */
export async function recordTest(entries: CoverageEntry[], test: { file: string; line: number; title: string }, mappable: LineSets): Promise<void> {
  const ctx: MapContext = {
    repoRoot,
    fileOfUrl,
    loadMap: async (url) => {
      try {
        const r = await fetch(url);
        return r.ok ? await r.text() : null;
      } catch {
        return null;
      }
    },
  };
  const { executed, mappable: here } = await linesFromCoverage(entries, ctx);
  for (const [file, lines] of here) {
    let s = mappable.get(file);
    if (!s) mappable.set(file, (s = new Set()));
    for (const l of lines) s.add(l);
  }
  const file = relative(repoRoot, test.file);
  const record: MapTest = { id: `${file}:${test.line}`, file, title: test.title, lines: toRanges(executed) };
  mkdirSync(rawDir(), { recursive: true });
  writeFileSync(join(rawDir(), `test-${createHash('sha1').update(record.id).digest('hex')}.json`), JSON.stringify(record));
}

export function recordWorker(mappable: LineSets, workerIndex: number): void {
  mkdirSync(rawDir(), { recursive: true });
  writeFileSync(join(rawDir(), `mappable-${workerIndex}-${process.pid}.json`), JSON.stringify(toRanges(mappable)));
}

export function startRecording(): void {
  if (!recording()) return;
  rmSync(rawDir(), { recursive: true, force: true });
  mkdirSync(rawDir(), { recursive: true });
}

/** Merges raw/ into map.json (written atomically), with the commit the run tested. */
export function finishRecording(): void {
  if (!recording() || !existsSync(rawDir())) return;
  const tests: MapTest[] = [];
  const mappable: LineSets = new Map();
  for (const f of readdirSync(rawDir())) {
    const data = JSON.parse(readFileSync(join(rawDir(), f), 'utf8')) as MapTest | LineRanges;
    if (f.startsWith('test-')) tests.push(data as MapTest);
    else addRanges(mappable, data as LineRanges);
  }
  if (tests.length === 0) return;
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim();
  const map: ImpactMap = { commit, recordedAt: new Date().toISOString(), machine: hostname(), tests: tests.sort((a, b) => (a.id < b.id ? -1 : 1)), mappable: toRanges(mappable) };
  const tmp = `${mapFile()}.tmp`;
  writeFileSync(tmp, JSON.stringify(map));
  renameSync(tmp, mapFile());
  rmSync(rawDir(), { recursive: true, force: true });
  console.log(`test impact: recorded ${tests.length} tests on ${commit.slice(0, 7)} → ${mapFile()}`);
}
