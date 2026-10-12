// The Mac app's Tauri configuration, generated into apps/app/src-tauri/tauri.conf.json by `npm run gen`
// (the display name and bundle id from packages/core/src/app-info.ts, written in one place).
import { APP_DISPLAY_NAME, BUNDLE_ID } from '../../packages/core/src/app-info';

/**
 * ADR 093: the built app's Content-Security-Policy. The fonts are bundled, SQLite runs as WebAssembly in
 * a same-origin worker, Tauri's commands go over `ipc:`, and nothing is loaded from anywhere else. Phase 4
 * adds the relay's host to `connect-src`. Only the built app: `tauri dev` serves Vite's development
 * server (`devCsp: null`), and the end-to-end tests run in a browser.
 */
export const APP_CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data:",
  "worker-src 'self'",
  "connect-src 'self' ipc: http://ipc.localhost",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

export const tauriConfig = () => ({
  $schema: '../../../node_modules/@tauri-apps/cli/config.schema.json',
  productName: APP_DISPLAY_NAME,
  version: '0.1.0',
  identifier: BUNDLE_ID,
  build: {
    frontendDist: '../dist',
    devUrl: 'http://localhost:1420',
    beforeDevCommand: 'npm run dev',
    beforeBuildCommand: 'npm run build',
  },
  app: {
    windows: [{ title: APP_DISPLAY_NAME, width: 1280, height: 820, minWidth: 900, minHeight: 600, resizable: true }],
    security: { csp: APP_CSP, devCsp: null },
  },
  bundle: {
    active: true,
    targets: ['app', 'dmg'],
    category: 'Productivity',
    icon: ['icons/32x32.png', 'icons/128x128.png', 'icons/128x128@2x.png', 'icons/icon.icns', 'icons/icon.ico'],
  },
});
