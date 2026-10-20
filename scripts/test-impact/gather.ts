// ADR 042: what the chooser needs, from git and the cache: the changes since the map's commit (the
// working tree, staged or not, new files included), the map and its age, the test sources, and what
// each spec loads in Node (ADR 058).
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { changedPaths, git, isAncestor, revExists } from '../lib/git';
import { lastPassedTree } from './analysis';
import { readRuns } from './runlog';
import { notYetPassed, type ChooseInput, type FileChange, type Hunk, type ImpactMap } from './choose';
import { nodeClosure, type PackageExports } from './imports';
import { mapFile } from './paths';

export function readMap(): ImpactMap | null {
  if (!existsSync(mapFile())) return null;
  try {
    return JSON.parse(readFileSync(mapFile(), 'utf8')) as ImpactMap;
  } catch (e) {
    // A broken map is a missing one (everything runs), but say so rather than claim there is none.
    console.warn(`test impact: ${mapFile()} doesn't parse (${(e as Error).message}); treated as no map`);
    return null;
  }
}

/** Parses `git diff -U0 -M` output into file changes. */
export function parseDiff(diff: string): FileChange[] {
  const out: FileChange[] = [];
  let cur: FileChange | null = null;
  let hunk: Hunk | null = null;
  for (const line of diff.split('\n')) {
    const head = /^diff --git a\/(.+) b\/(.+)$/.exec(line);
    if (head) {
      cur = { path: head[2] as string, status: 'modified', oldPath: head[1] !== head[2] ? head[1] : undefined, hunks: [] };
      if (cur.oldPath) cur.status = 'renamed';
      out.push(cur);
      hunk = null;
      continue;
    }
    if (!cur) continue;
    if (line.startsWith('new file mode')) cur.status = 'added';
    else if (line.startsWith('deleted file mode')) {
      cur.status = 'deleted';
      cur.oldPath = cur.path;
    } else {
      const h = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
      if (h) {
        hunk = { oldStart: Number(h[1]), oldCount: h[2] === undefined ? 1 : Number(h[2]), newStart: Number(h[3]), newCount: h[4] === undefined ? 1 : Number(h[4]), removed: [], added: [] };
        cur.hunks.push(hunk);
      } else if (hunk && line.startsWith('-') && !line.startsWith('---')) hunk.removed.push(line.slice(1));
      else if (hunk && line.startsWith('+') && !line.startsWith('+++')) hunk.added.push(line.slice(1));
    }
  }
  return out;
}

/**
 * The working tree as a git tree: what `verify:fast` tested. A commit with the same tree is the
 * same code, which is how the background run finds the fast run of its commit (escapes, ADR 042).
 */
export function workingTree(repo: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'impact-index-'));
  const index = join(dir, 'index');
  try {
    const env = { GIT_INDEX_FILE: index };
    git(['read-tree', 'HEAD'], { cwd: repo, env });
    git(['add', '-A'], { cwd: repo, env });
    return git(['write-tree'], { cwd: repo, env });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * [ADR 122] The changes still to choose for: files with the content an earlier pass tested (against the
 * same map) aren't chosen for again. A passed tree git no longer holds (pruned) leaves the whole diff,
 * and the run says so (review F4 of 448b139).
 */
function sinceLastPass(repo: string, from: string, tree: string, sinceMap: FileChange[]) {
  const passedTree = lastPassedTree(readRuns(), hostname(), from);
  const known = passedTree !== null && revExists(`${passedTree}^{tree}`, repo);
  if (!known) return { changes: sinceMap, passed: null, passedMissing: passedTree };
  const changes = notYetPassed(sinceMap, new Set(changedPaths(passedTree, tree, repo).map((c) => c.path)));
  return { changes, passed: { tree: passedTree, leftOut: sinceMap.length - changes.length }, passedMissing: null };
}

/**
 * How many commits the map's commit is behind `head`; null when it isn't an ancestor, or git no longer holds it (an
 * amended commit, pruned) (R-90: one answer for the chooser and the report).
 */
export function mapAge(repo: string, commit: string, head = 'HEAD'): number | null {
  if (!revExists(`${commit}^{commit}`, repo) || !isAncestor(commit, head, repo)) return null;
  return Number(git(['rev-list', '--count', `${commit}..${head}`], { cwd: repo }));
}

export function gather(repo: string): ChooseInput & { base: string; tree: string; passed: { tree: string; leftOut: number } | null; passedMissing: string | null } {
  const map = readMap();
  const head = git(['rev-parse', 'HEAD'], { cwd: repo });
  const base = map?.commit ?? head;
  const age = mapAge(repo, base, head);
  const tree = workingTree(repo);
  // The diff from the map's commit to the working tree, new files included (via the tree just written).
  // (Against HEAD when the map's commit isn't an ancestor: the chooser then runs everything, but
  // still needs the changes to tell a docs-only change.)
  const from = age === null ? head : base;
  const sinceMap = parseDiff(git(['diff', '-U0', '-M', '--no-color', from, tree], { cwd: repo, raw: true }));
  const { changes, passed, passedMissing } = sinceLastPass(repo, from, tree, sinceMap);
  // The old text of code files: a .vue file's blocks, and the syntax tree around a change (ADR 048).
  for (const c of changes) {
    const old = c.oldPath ?? c.path;
    if (c.status !== 'added' && /\.(vue|ts|js)$/.test(old)) c.oldText = git(['show', `${from}:${old}`], { cwd: repo, raw: true });
    if (c.status !== 'deleted' && /\.(ts|js)$/.test(c.path)) c.newText = readFileSync(join(repo, c.path), 'utf8');
  }
  const { testSources, nodeLoads } = testFiles(repo);
  return { map, mapAge: age, changes, testSources, nodeLoads, base: from, tree, passed, passedMissing };
}

/** `@cinnabar/<pkg>[/sub]` → its file, from each workspace package's `exports` (what Node resolves). */
export function workspaceExports(repo: string): PackageExports {
  const out: PackageExports = {};
  for (const dir of readdirSync(join(repo, 'packages'))) {
    const file = join(repo, 'packages', dir, 'package.json');
    if (!existsSync(file)) continue;
    const pkg = JSON.parse(readFileSync(file, 'utf8')) as { name: string; exports?: Record<string, string> };
    for (const [sub, target] of Object.entries(pkg.exports ?? {})) out[pkg.name + sub.slice(1)] = posix.join('packages', dir, target);
  }
  return out;
}

/** The specs' and helpers' text, and each spec's Node closure (ADR 058). */
export function testFiles(repo: string): Pick<ChooseInput, 'testSources' | 'nodeLoads'> {
  const testSources: Record<string, string> = {};
  // Every spec, in subfolders too: the chooser treats a spec missing here as deleted (review F1 of 1c15825).
  for (const f of readdirSync(join(repo, 'tests/e2e'), { recursive: true, encoding: 'utf8' })) {
    if (f.endsWith('.spec.ts')) testSources[`tests/e2e/${f.replaceAll('\\', '/')}`] = readFileSync(join(repo, 'tests/e2e', f), 'utf8');
  }
  for (const f of readdirSync(join(repo, 'tests/e2e/support'))) {
    if (f.endsWith('.ts')) testSources[`tests/e2e/support/${f}`] = readFileSync(join(repo, 'tests/e2e/support', f), 'utf8');
  }
  const io = {
    exports: workspaceExports(repo),
    exists: (path: string) => existsSync(join(repo, path)) && statSync(join(repo, path)).isFile(),
    read: (path: string) => testSources[path] ?? readFileSync(join(repo, path), 'utf8'),
  };
  const nodeLoads: Record<string, string[]> = {};
  for (const spec of Object.keys(testSources).filter((f) => f.endsWith('.spec.ts'))) nodeLoads[spec] = nodeClosure(spec, io);
  return { testSources, nodeLoads };
}
