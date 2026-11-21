import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changedPaths, git } from '../lib/git';
import { appendRun } from './runlog';
import {
  changedComponents,
  componentsNoStoryDraws,
  STRICT_STORIES_ENV,
  storiesRendering,
  storyId,
  strictBase,
  strictBaseIn,
  strictStories,
  strictStoriesFor,
  visualRun,
  vueImports,
} from './strict-snapshots';
import { testDir } from '../../tests/setup/test-dir';

const C = 'packages/ui/src/components';
afterEach(() => void vi.unstubAllEnvs());
const S = 'packages/ui/src/stories';

describe('ADR 116: the components no story draws ([UI-28]’s check, run on the repo in tests/integration/stories.test.ts)', () => {
  it('a component no story draws is named; one drawn only through a parent, a story’s helper or a cycle is not, nor a story kept beside the components', () => {
    const files = new Map([
      [`${S}/List.story.vue`, "import ThemePair from './ThemePair.vue';\nimport List from '../components/List.vue';"],
      [`${S}/ThemePair.vue`, "import Frame from '../components/Frame.vue';"],
      [`${C}/List.vue`, "import Row from './rows/Row.vue';"],
      [`${C}/rows/Row.vue`, "import List from '../List.vue';"],
      [`${C}/Frame.vue`, ''],
      [`${C}/Orphan.vue`, "import Hidden from './Hidden.vue';"],
      [`${C}/Hidden.vue`, ''],
      [`${C}/rows/Row.story.vue`, "import Row from './Row.vue';"], // a story beside its component draws itself, so it is never named
    ]);
    expect(componentsNoStoryDraws(files)).toEqual([`${C}/Hidden.vue`, `${C}/Orphan.vue`]);
    expect(
      componentsNoStoryDraws(
        new Map([...files, [`${S}/Orphan.story.vue`, "import Orphan from '../components/Orphan.vue';"]]),
      ),
    ).toEqual([]);
  });
});

describe('ADR 103: the stories compared strictly', () => {
  it('reads the .vue files a file imports by a relative path, from the repo root', () => {
    const text = [
      "import ViewEditor from '../components/ViewEditor.vue';",
      "import Combobox from './Combobox.vue';",
      "import { ref } from 'vue';",
      "import type { MenuItem } from '../logic/menu';",
      'import Icon, { type IconName } from "./Icon.vue";',
    ].join('\n');
    expect(vueImports(`${S}/X.story.vue`, text)).toEqual([`${C}/ViewEditor.vue`, `${S}/Combobox.vue`, `${S}/Icon.vue`]);
  });

  it('a story renders the components it imports, through the components they import, a cycle included', () => {
    const files = new Map([
      [`${S}/ViewEditor.story.vue`, "import ViewEditor from '../components/ViewEditor.vue';"],
      [`${S}/Chip.story.vue`, "import Chip from '../components/Chip.vue';"],
      [`${C}/ViewEditor.vue`, "import ChipChooser from './ChipChooser.vue';"],
      [`${C}/ChipChooser.vue`, "import Combobox from './Combobox.vue';\nimport ViewEditor from './ViewEditor.vue';"],
      [`${C}/Combobox.vue`, ''],
      [`${C}/Chip.vue`, ''],
    ]);
    expect(storiesRendering([`${C}/Combobox.vue`], files)).toEqual([`${S}/ViewEditor.story.vue`]);
    expect(storiesRendering([`${C}/Chip.vue`, `${C}/ChipChooser.vue`], files)).toEqual([
      `${S}/Chip.story.vue`,
      `${S}/ViewEditor.story.vue`,
    ]);
    expect(storiesRendering([`${C}/Unused.vue`], files)).toEqual([]);
  });

  it('a story file’s Histoire id, and which changed paths are components', () => {
    expect(storyId(`${S}/ViewEditor.story.vue`)).toBe('src-stories-vieweditor-story-vue');
    expect(
      changedComponents([`${C}/TaskList.vue`, `${C}/x.ts`, `${S}/TaskList.story.vue`, 'packages/ui/src/logic/menu.ts']),
    ).toEqual([`${C}/TaskList.vue`]);
  });

  it('a .vue import that isn’t a relative path throws rather than be missed (review F3 of 56c7099)', () => {
    expect(() => vueImports(`${S}/X.story.vue`, "import Thing from '@cinnabar/ui/Thing.vue';")).toThrow(
      /isn't a relative path/,
    );
  });

  it('strictStories reads a repo: changed and new components since the last push, committed or not, in folders too (review F2 of 56c7099; ADR 110 amended)', () => {
    vi.stubEnv('TEST_IMPACT_DIR', testDir('strict-snapshots-runs')); // no full run on record: this machine's log stays out of it
    const repo = testDir('strict-snapshots');
    const write = (path: string, text: string) => {
      mkdirSync(join(repo, path, '..'), { recursive: true });
      writeFileSync(join(repo, path), text);
    };
    write(`${S}/List.story.vue`, "import List from '../components/List.vue';");
    write(`${S}/Row.story.vue`, "import Row from '../components/rows/Row.vue';");
    write(`${C}/List.vue`, "import Row from './rows/Row.vue';");
    write(`${C}/rows/Row.vue`, "import Cell from './Cell.vue';");
    write(`${C}/rows/Cell.vue`, '<template />');
    git(['init', '-q'], { cwd: repo });
    git(['add', '.'], { cwd: repo });
    git(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'base'], { cwd: repo });
    expect(strictStories(repo)).toEqual([]);
    write(`${C}/rows/Cell.vue`, '<template><b /></template>'); // reached only through a component in a folder
    expect(strictStories(repo)).toEqual(['src-stories-list-story-vue', 'src-stories-row-story-vue']);
    git(['checkout', '-q', '--', '.'], { cwd: repo });
    write(`${C}/New.vue`, '<template />');
    write(`${S}/New.story.vue`, "import New from '../components/New.vue';");
    expect(strictStories(repo)).toEqual(['src-stories-new-story-vue']);
    // committed and not yet pushed: still compared strictly (the owner, 2026-10-31)
    git(['branch', 'pushed'], { cwd: repo });
    git(['branch', '--set-upstream-to=pushed'], { cwd: repo });
    git(['add', '.'], { cwd: repo });
    git(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'not pushed'], { cwd: repo });
    expect(strictStories(repo)).toEqual(['src-stories-new-story-vue']);
  });

  it('D159 (review F1 of af9f390): the full run and `--update` count changes from one base: the last passing full run, else the parent, else the commit', () => {
    expect(strictBase('passed', 'parent', 'sha')).toBe('passed');
    expect(strictBase(null, 'parent', 'sha')).toBe('parent');
    expect(strictBase(null, null, 'sha')).toBe('sha'); // a first commit: nothing before it to compare with
  });

  it('D159 (review F1 of 7e069e7): with a passing full run before a pushed component change, --update compares strictly what the full run does; a first commit with none, nothing', () => {
    vi.stubEnv('TEST_IMPACT_DIR', testDir('strict-base-runs'));
    const repo = testDir('strict-base');
    const write = (path: string, text: string) => {
      mkdirSync(join(repo, path, '..'), { recursive: true });
      writeFileSync(join(repo, path), text);
    };
    const commit = (m: string) => {
      git(['add', '.'], { cwd: repo });
      git(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', m], { cwd: repo });
      return git(['rev-parse', 'HEAD'], { cwd: repo });
    };
    write(`${S}/List.story.vue`, "import List from '../components/List.vue';");
    write(`${C}/List.vue`, '<template />');
    git(['init', '-q'], { cwd: repo });
    const first = commit('base');
    expect(strictBaseIn(repo, first)).toBe(first); // no parent, no run: nothing before it
    appendRun({
      at: '2026-11-14T00:00:00Z',
      machine: 'mac',
      tier: 'full',
      tree: 't',
      commit: first,
      seconds: 1,
      results: [],
      failedSteps: [],
    });
    write(`${C}/List.vue`, '<template><b /></template>');
    commit('a component changed');
    write('docs/notes.md', 'x');
    const head = commit('docs');
    git(['branch', 'pushed'], { cwd: repo });
    git(['branch', '--set-upstream-to=pushed'], { cwd: repo }); // all of it pushed: nothing unpushed to compare
    expect(strictBaseIn(repo, head)).toBe(first); // the passing run, not the parent
    const fullRuns = strictStoriesFor(
      changedPaths(strictBaseIn(repo, head), head, repo).map((c) => c.path),
      repo,
    );
    expect(fullRuns).toEqual(['src-stories-list-story-vue']);
    expect(strictStories(repo)).toEqual(fullRuns);
  });

  it('ADR 110: `--update` compares the changed components’ stories strictly, so a change past the bound is rewritten; without it nothing is added', () => {
    const asked: string[] = [];
    const stories = () => {
      asked.push('asked');
      return ['src-stories-switch-story-vue', 'src-stories-settingsscreen-story-vue'];
    };
    expect(visualRun([], stories)).toEqual({ args: [], env: {} });
    expect(asked).toEqual([]);
    expect(visualRun(['--update'], stories)).toEqual({
      args: ['--update-snapshots'],
      env: { [STRICT_STORIES_ENV]: 'src-stories-switch-story-vue,src-stories-settingsscreen-story-vue' },
    });
    expect(visualRun(['--update'], () => [])).toEqual({
      args: ['--update-snapshots'],
      env: { [STRICT_STORIES_ENV]: '' },
    });
  });
});
