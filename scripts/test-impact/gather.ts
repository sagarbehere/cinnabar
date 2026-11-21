// What `verify:fast` plans from (ADR 205): the working tree as a git tree, and the paths still to test (`stillToTest`):
// those changed since HEAD (staged or not, new files included), or, after a pass on this HEAD, those that differ from the
// tree it passed (ADR 122).
import { hostname } from 'node:os';
import { join } from 'node:path';
import { changedPaths, git, treeExists } from '../lib/git';
import { lastPassedTree } from './analysis';
import { stillToTest } from './fast-plan';
import { readRuns } from './runlog';
import { tempDir } from '../lib/temp-dir';

/**
 * The working tree as a git tree: what `verify:fast` tested. A commit with the same tree is the same code, which is
 * how the commit gate (ADR 054) and the full run find the fast run of a commit.
 */
function workingTree(repo: string): string {
  using dir = tempDir('impact-index');
  const env = { GIT_INDEX_FILE: join(dir.path, 'index') };
  git(['read-tree', 'HEAD'], { cwd: repo, env });
  git(['add', '-A'], { cwd: repo, env });
  return git(['write-tree'], { cwd: repo, env });
}

export interface Gathered {
  head: string;
  tree: string;
  /** The paths still to test (`stillToTest`; a rename as its delete and its add). */
  paths: string[];
  /** The tree of the pass on this HEAD these paths are counted from, and how many changed paths it left out; null when none. */
  passed: { tree: string; leftOut: number } | null;
  /** A passed tree git no longer holds (pruned): the whole diff is used, and the run says so (review F4 of 448b139). */
  passedMissing: string | null;
}

export function gather(repo: string): Gathered {
  const head = git(['rev-parse', 'HEAD'], { cwd: repo });
  const tree = workingTree(repo);
  const sinceHead = changedPaths(head, tree, repo).map((c) => c.path);
  const passedTree = lastPassedTree(readRuns(), hostname(), head);
  if (passedTree === null || !treeExists(passedTree, repo))
    return { head, tree, paths: stillToTest(sinceHead, null), passed: null, passedMissing: passedTree };
  const paths = stillToTest(
    sinceHead,
    changedPaths(passedTree, tree, repo).map((c) => c.path),
  );
  return {
    head,
    tree,
    paths,
    passed: { tree: passedTree, leftOut: sinceHead.filter((p) => !paths.includes(p)).length },
    passedMissing: null,
  };
}
