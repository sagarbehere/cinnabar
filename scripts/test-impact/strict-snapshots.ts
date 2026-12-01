// ADR 103: the snapshots of the stories that render a changed component are compared strictly, so a
// change the default comparison lets through (pattern K: a pale tint, a small control) fails the full run's
// snapshots (ADR 205; `verify:fast` until then) and is rewritten by `npm run visual -- --update`. Which stories render a component is read from their imports; the same walk checks
// that every component is drawn by some story ([UI-28], ADR 116).
import { changedPaths, changesAgainstUpstream, commitExists, fileAt, git, isAncestor } from '../lib/git';
import { fullRunPlanFor, passedFullRuns } from './analysis';
import { readRuns } from './runlog';
import { importsOf } from '../lib/imports';
import { readSources, STORIES } from '../lib/paths';

/** The environment variable naming the strict stories (Histoire ids, comma-separated). */
export const STRICT_STORIES_ENV = 'VISUAL_STRICT_STORIES';

/**
 * The strict comparison (measured, ADR 103): a pixel counts when its colour differs by about 16 levels
 * or more (`threshold`), and more than 100 such pixels fail (Playwright applies this and the config's
 * share of the picture, `maxDiffPixelRatio`, together, so the smaller limit binds).
 */
export const STRICT_COMPARISON = { threshold: 0.06, maxDiffPixels: 100 } as const;

/**
 * The `.vue` files a file imports, as paths from the repo root. Only a relative path can be followed;
 * any other `.vue` import throws, naming it, so a story the check can't see is never missed quietly.
 */
export function vueImports(path: string, text: string): string[] {
  const dir = path.slice(0, path.lastIndexOf('/'));
  const specs = importsOf(path, text).flatMap((i) => (i.spec.endsWith('.vue') ? [i.spec] : []));
  return specs.map((spec) => {
    if (!spec.startsWith('.'))
      throw new Error(
        `strict snapshots: ${path} imports ${spec}, which isn't a relative path; follow it here (ADR 103)`,
      );
    return normalize(`${dir}/${spec}`);
  });
}

function normalize(path: string): string {
  const parts: string[] = [];
  for (const p of path.split('/')) {
    if (p === '..') parts.pop();
    else if (p !== '.') parts.push(p);
  }
  return parts.join('/');
}

/** Adds to `seen` the `.vue` files `path` draws: itself, its imports, and theirs. */
function drawnBy(path: string, files: ReadonlyMap<string, string>, seen: Set<string>): Set<string> {
  if (seen.has(path)) return seen;
  seen.add(path);
  for (const dep of vueImports(path, files.get(path) ?? '')) drawnBy(dep, files, seen);
  return seen;
}

const isStory = (path: string): boolean => path.endsWith('.story.vue');

/**
 * The stories (by file) that render any of `changed`: those that import one, directly or through the
 * components they import. `files` maps every story and component path to its text.
 */
export function storiesRendering(changed: readonly string[], files: ReadonlyMap<string, string>): string[] {
  const stories = [...files.keys()].filter(isStory);
  return stories.filter((story) => changed.some((c) => drawnBy(story, files, new Set()).has(c))).sort();
}

/** [UI-28] (ADR 116): the components no story draws, directly or through the components it draws. */
export function componentsNoStoryDraws(files: ReadonlyMap<string, string>): string[] {
  const drawn = new Set<string>();
  for (const path of files.keys()) if (isStory(path)) drawnBy(path, files, drawn);
  return [...files.keys()].filter((p) => isComponent(p) && !drawn.has(p)).sort();
}

/** A story file's Histoire id: `packages/ui/src/stories/ViewEditor.story.vue` → `src-stories-vieweditor-story-vue`. */
export function storyId(path: string): string {
  return path
    .replace(/^packages\/ui\//, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
}

const COMPONENTS = 'packages/ui/src/components';

const isComponent = (path: string): boolean => path.startsWith(`${COMPONENTS}/`) && path.endsWith('.vue');

/** The components among the paths changed against what is pushed (`changesAgainstUpstream`), new ones included. */
export const changedComponents = (paths: readonly string[]): string[] => paths.filter(isComponent);

/** Every story and component `.vue` file in `repo`, by path from the repo root, with its text. */
export function storyAndComponentFiles(repo: string): Map<string, string> {
  // The stories as paths.ts names them (STORIES), within ui: the one package with stories (R-167).
  const globs = [`${COMPONENTS}/**/*.vue`, ...STORIES.map((g) => `packages/ui/${g}`)];
  return new Map(
    readSources(repo, globs)
      .filter((f) => f.path.endsWith('.vue'))
      .map((f) => [f.path, f.content]),
  );
}

/** ADR 103: the Histoire ids of the stories in `repo` to compare strictly when `paths` changed: those rendering a changed component. */
export function strictStoriesFor(paths: readonly string[], repo: string): string[] {
  const changed = changedComponents(paths);
  if (!changed.length) return [];
  return storiesRendering(changed, storyAndComponentFiles(repo)).map(storyId);
}

/**
 * ADR 103, D159: where the strict comparison's changes are counted from for commit `sha`: the last passing full run before
 * it (`since`, as `fullRunPlanFor` finds it), else the commit's parent, else (a first commit) the commit itself. The full
 * run and `visual -- --update` both count from it, so the pictures the full run compares strictly are the ones `--update`
 * rewrites (review F1 of af9f390).
 */
export const strictBase = (since: string | null, parent: string | null, sha: string): string => since ?? parent ?? sha;

/** [D159] The base for `sha` in `repo`, from this machine's run log. */
export function strictBaseIn(repo: string, sha: string): string {
  const { since } = fullRunPlanFor(sha, passedFullRuns(readRuns()), {
    isAncestor: (a) => isAncestor(a, sha, repo),
    pathsSince: (a) => changedPaths(a, sha, repo).map((c) => c.path),
    fileAt: (rev, path) => fileAt(rev, path, repo),
  });
  return strictBase(since, commitExists(`${sha}^`, repo) ? `${sha}^` : null, sha);
}

/**
 * ADR 103, ADR 110: the stories to compare strictly for the working tree in `repo` (`visual -- --update`): those rendering a
 * component changed against what is pushed (committed or not), and since the last passing full run (`strictBaseIn`), so it
 * rewrites every picture the full run compares strictly.
 */
export function strictStories(repo: string): string[] {
  const head = git(['rev-parse', 'HEAD'], { cwd: repo });
  const paths = new Set(
    [...changesAgainstUpstream(repo), ...changedPaths(strictBaseIn(repo, head), head, repo)].map((c) => c.path),
  );
  return strictStoriesFor([...paths], repo);
}

/**
 * ADR 110: what `npm run visual` adds to Playwright's arguments and environment. With `--update`, the
 * stories that render a changed component are compared strictly too, so Playwright, which rewrites only
 * the pictures that fail, rewrites each one a change moved past the strict bound; with the default
 * comparison it kept them stale (pattern K). `--update-snapshots=all` would rewrite noise as well
 * (measured: 5 of 97 pictures on an unchanged tree). `changedStories` is asked only when updating.
 */
export function visualRun(
  argv: readonly string[],
  changedStories: () => string[],
): { args: string[]; env: Record<string, string> } {
  if (!argv.includes('--update')) return { args: [], env: {} };
  return { args: ['--update-snapshots'], env: { [STRICT_STORIES_ENV]: changedStories().join(',') } };
}
