// The Mac app's Tauri configuration, generated into apps/app/src-tauri/tauri.conf.json by `npm run gen`
// (the display name and bundle id from packages/core/src/app-info.ts, written in one place).
import { APP_DISPLAY_NAME, BUNDLE_ID } from '../../packages/core/src/app-info';
import { cspFor } from './csp';

/** ADR 093: the built app's Content-Security-Policy (`csp.ts`). Only the built app: `tauri dev` serves Vite's
 * development server (`devCsp: null`), which sends the development policy itself. */
export const APP_CSP = cspFor('mac');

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
    // [UI-108] ADR 200 decision 49: tauri-plugin-notifications' Swift half needs macOS 11.
    macOS: { minimumSystemVersion: '11.0' },
    icon: ['icons/32x32.png', 'icons/128x128.png', 'icons/128x128@2x.png', 'icons/icon.icns', 'icons/icon.ico'],
  },
});
