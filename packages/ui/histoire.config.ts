import { HstVue } from '@histoire/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'histoire';
import { APP_DISPLAY_NAME } from '../core/src/app-info';

// Stories for every component, each variant shown in light and dark ([UI-28]).
export default defineConfig({
  plugins: [HstVue()],
  setupFile: './src/stories/setup.ts',
  storyMatch: ['src/**/*.story.vue'],
  outDir: '../../.histoire/dist',
  vite: { plugins: [vue(), tailwindcss()] },
  theme: { title: `${APP_DISPLAY_NAME} components` },
  tree: {
    groups: ['layout', 'navigation', 'list', 'rows', 'detail', 'editor', 'settings', 'pickers', 'feedback', 'basics'].map((id) => ({
      id,
      title: id[0]!.toUpperCase() + id.slice(1),
    })),
  },
});
