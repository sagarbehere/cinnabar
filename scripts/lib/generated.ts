/**
 * Committed generated files (the filter parser, the Tauri config, docs/generated/*): one loop renders
 * each, compares it with what is committed, and writes it, or with `check` reports it stale (R-91). A
 * file that is missing is stale; any other read error is thrown, never taken for missing. A file in an
 * output folder that nothing produces is reported too.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { REPO_ROOT } from './paths';

export interface Artifact {
  path: string;
  render: () => string | Promise<string>;
}

export interface Regenerated {
  written: string[];
  /** Paths that differ (with `check`), and files nothing produces, each with why. */
  stale: string[];
}

/** A path of an artifact or folder, from the repository root (R-225: whatever the working directory); an absolute one as it is. */
const inRepo = (path: string): string => resolve(REPO_ROOT, path);

function current(path: string): string | null {
  try {
    return readFileSync(inRepo(path), 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
}

/** `folders`: output folders whose every file an artifact must produce (directly in it: artifacts in subfolders aren't matched). */
export async function regenerate(
  artifacts: readonly Artifact[],
  o: { check: boolean; folders?: readonly string[] },
): Promise<Regenerated> {
  const out: Regenerated = { written: [], stale: [] };
  for (const a of artifacts) {
    const next = await a.render();
    if (current(a.path) === next) continue;
    if (o.check) out.stale.push(a.path);
    else {
      writeFileSync(inRepo(a.path), next);
      out.written.push(a.path);
    }
  }
  for (const folder of o.folders ?? []) {
    const produced = new Set(artifacts.filter((a) => dirname(a.path) === folder).map((a) => basename(a.path)));
    for (const f of readdirSync(inRepo(folder)))
      if (!produced.has(f)) out.stale.push(`${join(folder, f)} (not produced by any generator)`);
  }
  return out;
}
