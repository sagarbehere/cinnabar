import { HstVue } from '@histoire/plugin-vue';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'histoire';
import { APP_DISPLAY_NAME } from '../core/src/app-info';
import { sentence } from '../core/src/plural';

// Every component is drawn in a story, its own or a parent's, each variant shown in light and dark ([UI-28]).
export default defineConfig({
  plugins: [HstVue()],
  setupFile: './src/stories/setup.ts',
  storyMatch: ['src/**/*.story.vue'],
  outDir: '../../.histoire/dist',
  vite: { plugins: [vue()] },
  theme: { title: `${APP_DISPLAY_NAME} components` },
  tree: {
    groups: [
      'layout',
      'navigation',
      'list',
      'rows',
      'detail',
      'editor',
      'settings',
      'pickers',
      'feedback',
      'basics',
    ].map((id) => ({
      id,
      title: sentence(id),
    })),
  },
});
