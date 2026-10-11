// ADR 078: the full run records a trace of every WebKit test and keeps only those of the tests that
// came out SLOWER (ADR 045), so a slowdown that doesn't reproduce alone can still be read.
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { testId } from './runlog';

/** Set by the full run: `playwright.config.ts` then records a trace of every WebKit test. */
export const WEBKIT_TRACE_ENV = 'E2E_WEBKIT_TRACE';
/** How many commits' kept traces stay; older folders go. */
const KEPT_TRACE_RUNS = 10;

interface PwAttachment { name: string; path?: string }
interface PwSpec { file: string; line: number; tests: { projectName: string; results: { attachments?: PwAttachment[] }[] }[] }
interface PwSuite { specs?: PwSpec[]; suites?: PwSuite[] }

/** Each test's trace file in a Playwright JSON report, by `project|id`: the last attempt's. */
export function tracesFromReport(json: string, testDir = 'tests/e2e'): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (s: PwSuite) => {
    for (const spec of s.specs ?? []) {
      for (const t of spec.tests) {
        const trace = t.results.at(-1)?.attachments?.find((a) => a.name === 'trace' && a.path)?.path;
        if (trace) out.set(`${t.projectName}|${testId(spec.file, spec.line, testDir)}`, trace);
      }
    }
    for (const child of s.suites ?? []) walk(child);
  };
  for (const s of (JSON.parse(json) as { suites?: PwSuite[] }).suites ?? []) walk(s);
  return out;
}

/** Where a kept trace goes: `<dir>/<sha7>/<project>-<file>-<line>.zip`. */
export const keptTracePath = (dir: string, sha: string, project: string, id: string): string =>
  join(dir, sha.slice(0, 7), `${project}-${id.replace(/^tests\/e2e\//, '').replace(/[/:]/g, '-')}.zip`);

/**
 * Copies the traces of `tests` (the SLOWER ones) out of the run's results into `dir`, and returns
 * where each went. A test whose trace the report doesn't have (Chromium, or a run without traces) is
 * returned with no path, so the caller can say so instead of leaving it out.
 */
export function keepTraces(traces: Map<string, string>, tests: readonly { id: string; project: string }[], dir: string, sha: string): { id: string; project: string; path: string | null }[] {
  return tests.map((t) => {
    const from = traces.get(`${t.project}|${t.id}`);
    if (!from || !existsSync(from)) return { ...t, path: null };
    const to = keptTracePath(dir, sha, t.project, t.id);
    mkdirSync(join(dir, sha.slice(0, 7)), { recursive: true });
    copyFileSync(from, to);
    return { ...t, path: to };
  });
}

/** Removes all but the newest `keep` commit folders of kept traces. */
export function pruneTraces(dir: string, keep = KEPT_TRACE_RUNS): void {
  if (!existsSync(dir)) return;
  const folders = readdirSync(dir).map((name) => ({ path: join(dir, name), at: statSync(join(dir, name)).mtimeMs })).sort((a, b) => b.at - a.at);
  for (const f of folders.slice(keep)) rmSync(f.path, { recursive: true, force: true });
}

/** The cost of a run's traces, for the log: how many and how big (ADR 078 measures it on every run). */
export function traceCost(traces: Map<string, string>): { files: number; bytes: number } {
  let bytes = 0;
  let files = 0;
  for (const path of traces.values()) {
    if (!existsSync(path)) continue;
    files++;
    bytes += statSync(path).size;
  }
  return { files, bytes };
}
