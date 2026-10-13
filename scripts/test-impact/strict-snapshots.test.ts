import { describe, expect, it } from 'vitest';
import { changedComponents, storiesRendering, storyId, vueImports } from './strict-snapshots';

const C = 'packages/ui/src/components';
const S = 'packages/ui/src/stories';

describe('ADR 103: the stories compared strictly', () => {
  it('reads the .vue files a file imports by a relative path, from the repo root', () => {
    const text = [
      "import ViewEditor from '../components/ViewEditor.vue';", "import Combobox from './Combobox.vue';", "import { ref } from 'vue';",
      "import type { MenuItem } from '../logic/menu';", "import Icon, { type IconName } from \"./Icon.vue\";",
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
    expect(storiesRendering([`${C}/Chip.vue`, `${C}/ChipChooser.vue`], files)).toEqual([`${S}/Chip.story.vue`, `${S}/ViewEditor.story.vue`]);
    expect(storiesRendering([`${C}/Unused.vue`], files)).toEqual([]);
  });

  it('a story file’s Histoire id, and which changed paths are components', () => {
    expect(storyId(`${S}/ViewEditor.story.vue`)).toBe('src-stories-vieweditor-story-vue');
    expect(changedComponents([`${C}/TaskList.vue`, `${C}/x.ts`, `${S}/TaskList.story.vue`, 'packages/ui/src/logic/menu.ts'])).toEqual([`${C}/TaskList.vue`]);
  });
});
