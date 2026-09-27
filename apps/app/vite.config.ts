import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import { defineConfig, type Plugin } from 'vite';
import { APP_DISPLAY_NAME } from '../../packages/core/src/app-info';

/** The window title comes from the one place the display name is written. */
const appName = (): Plugin => ({
  name: 'app-display-name',
  transformIndexHtml: (html) => html.replace('%APP_DISPLAY_NAME%', APP_DISPLAY_NAME),
});

export default defineConfig({
  plugins: [vue(), tailwindcss(), appName()],
  clearScreen: false,
  // Tauri expects a fixed port in development.
  server: { port: 1420, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: { target: 'es2023' },
  // Vite bug workaround from Evolu's examples: keep the SQLite WASM module out of pre-bundling.
  // and keep @evolu/web unbundled so its worker URLs resolve in dev.
  optimizeDeps: { exclude: ['@evolu/sqlite-wasm', '@evolu/web'] },
  worker: { format: 'es' },
});
