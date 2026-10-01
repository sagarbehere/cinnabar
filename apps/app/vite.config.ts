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
  // Tauri expects a fixed port in development. allowedHosts: the VPS serves the dev build to the
  // owner's iPad over Tailscale (https://<machine>.<tailnet>.ts.net), and Vite otherwise refuses
  // requests for host names it doesn't know. Development only; the macOS build doesn't use a server.
  server: { port: 1420, strictPort: true, allowedHosts: ['.ts.net'] },
  preview: { port: 4173, strictPort: true },
  // The end-to-end build (build:e2e, NODE_ENV=development) keeps source maps: the coverage map maps
  // the built code back to source lines with them (ADR 042).
  build: { target: 'es2023', sourcemap: process.env.NODE_ENV === 'development' },
  // Vite bug workaround from Evolu's examples: keep the SQLite WASM module out of pre-bundling.
  // and keep @evolu/web unbundled so its worker URLs resolve in dev.
  optimizeDeps: { exclude: ['@evolu/sqlite-wasm', '@evolu/web'] },
  worker: { format: 'es' },
});
