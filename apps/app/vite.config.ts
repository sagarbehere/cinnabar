import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vue from '@vitejs/plugin-vue';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { APP_DISPLAY_NAME } from '../../packages/core/src/app-info';
import { fallbackProblem, headersFile, MANIFEST_PATH, SERVICE_WORKER_PATH, webHeaders } from '../../scripts/lib/csp';
import { buildFacts, projectLinks } from '../../scripts/lib/build-info';
import { openSourceList, shippedPackages } from '../../scripts/lib/licences';
import { devHosts } from '../../scripts/lib/dev-hosts';
import { evoluTrace } from '../../scripts/lib/evolu-trace';
import { redirectTemp, tempDir, type TempDir } from '../../scripts/lib/temp-dir';
import { headTags, webManifest } from '../../scripts/lib/web-manifest';

const tokens = readFileSync(new URL('../../packages/ui/tokens.css', import.meta.url), 'utf8');

/** [UI-117] ADR 235 decision 8: the module *All open-source licences* loads, made from what this build ships. */
const OPEN_SOURCE = 'virtual:open-source-licences';

/**
 * [UI-117] The list made when the module is first asked for (the build, or the development server's first opening of
 * the page): the web page's npm packages; in a native build (Tauri names its platform and target), the shell's crates too.
 */
const openSourceLicences = (): Plugin => ({
  name: 'open-source-licences',
  resolveId: (id) => (id === OPEN_SOURCE ? `\0${OPEN_SOURCE}` : undefined),
  load: (id) =>
    id === `\0${OPEN_SOURCE}`
      ? `export default ${JSON.stringify(
          openSourceList(
            shippedPackages({
              native: process.env.TAURI_ENV_PLATFORM !== undefined,
              target: process.env.TAURI_ENV_TARGET_TRIPLE,
            }),
          ),
        )};`
      : undefined,
});

/** The window title comes from the one place the display name is written. */
const appName = (): Plugin => ({
  name: 'app-display-name',
  // [UI-39] And the theme colours and the Apple touch icon, from the tokens (ADR 147 decision 7).
  transformIndexHtml: (html) =>
    html.replace('%APP_DISPLAY_NAME%', APP_DISPLAY_NAME).replace('<!-- %HEAD_TAGS% -->', headTags(tokens)),
});

/**
 * [UI-39] The manifest and a service worker that precaches every file of the build and answers every page load with
 * the cached page (ADR 147 decision 4). A new worker waits (`prompt`: no skipWaiting) until the person reloads
 * (decisions 5, 6). The app registers it itself, only in a browser (`apps/app/src/service-worker.ts`); none on the
 * development server. The relay is a WebSocket: nothing is cached at run time.
 */
const webApp = () =>
  VitePWA({
    registerType: 'prompt',
    filename: SERVICE_WORKER_PATH.slice(1), // the name `_headers` keeps from being cached
    injectRegister: false,
    manifestFilename: MANIFEST_PATH.slice(1), // the name `_headers` keeps from being cached
    manifest: webManifest(tokens),
    workbox: {
      globPatterns: ['**/*.{html,js,css,wasm,woff,woff2,png,svg,ico,webmanifest}'],
      maximumFileSizeToCacheInBytes: 8 * 1024 * 1024, // the SQLite WebAssembly is over Workbox's 2 MB default
      navigateFallback: 'index.html',
      cleanupOutdatedCaches: true,
      runtimeCaching: [],
    },
    devOptions: { enabled: false },
  });

/**
 * ADR 163 decision 3: workbox-build writes the unbundled service worker to a folder in the temporary folder and never
 * removes it. It resolves that folder once, when vite-plugin-pwa first loads it in `closeBundle`; so the build points
 * the temporary folder at one of its own from its start and removes it after every other step of the build.
 */
const workboxTemp = (): Plugin => {
  let dir: TempDir | undefined;
  let restore = () => {};
  const done = () => {
    if (!dir) return;
    restore();
    dir[Symbol.dispose]();
    dir = undefined;
  };
  return {
    name: 'workbox-temp',
    apply: 'build',
    buildStart() {
      dir = tempDir('web-build');
      restore = redirectTemp(dir.path);
    },
    buildEnd(error) {
      if (error) done(); // a failed build has no closeBundle
    },
    closeBundle: { order: 'post', sequential: true, handler: done },
  };
};

/** [SYNC-22] Cloudflare Pages reads the build's `_headers` (ADR 147 decision 3); the Mac app ignores it. */
const hostHeaders = (): Plugin => ({
  name: 'host-headers',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: '_headers', source: headersFile() });
  },
});

/** [UI-124] The build fails if what it wrote holds a `404.html`, which a host would serve for a task's address (`fallbackProblem`). */
const singlePageFallback = (): Plugin => {
  let outDir = '';
  return {
    name: 'single-page-fallback',
    apply: 'build',
    configResolved: (config) => void (outDir = resolve(config.root, config.build.outDir)),
    closeBundle() {
      const problem = fallbackProblem(readdirSync(outDir));
      if (problem) this.error(problem);
    },
  };
};

/**
 * [UI-113] ADR 224's amendment of 2026-11-23: the iOS build (Tauri names the platform it builds for) measures each
 * request of Evolu's database queue, in the page's bundle and the workers'; no other build does.
 */
const iosOnly = (): Plugin[] => (process.env.TAURI_ENV_PLATFORM === 'ios' ? [evoluTrace()] : []);

export default defineConfig(({ command }) => ({
  // [UI-82] Which build this is (ADR 150, ADR 235): its commit count and hash, read when building; none on the development server.
  // [UI-117] The project's links, from `project-links.json` (ADR 235 decision 5), on the development server too.
  define: {
    __APP_BUILD__: JSON.stringify(command === 'build' ? buildFacts() : null),
    __APP_LINKS__: JSON.stringify(projectLinks()),
  },
  plugins: [
    vue(),
    appName(),
    openSourceLicences(),
    hostHeaders(),
    singlePageFallback(),
    webApp(),
    workboxTemp(),
    ...iosOnly(),
  ],
  clearScreen: false,
  // Tauri expects a fixed port in development. allowedHosts: the host names a machine serves the dev build under
  // besides localhost (`CINNABAR_DEV_HOSTS`, R-189); Vite otherwise refuses them. Development only.
  // [SYNC-22] Both servers send the web build's policy, so the end-to-end tests run under it (the development
  // server's allows the inline styles it injects).
  server: { port: 1420, strictPort: true, allowedHosts: devHosts(process.env), headers: webHeaders('dev') },
  preview: { port: 4173, strictPort: true, headers: webHeaders() },
  // The end-to-end build (build:e2e, NODE_ENV=development) keeps source maps, so a failing test's stack and its trace
  // name source lines (the coverage map that first needed them went with ADR 205).
  // [SYNC-18] [SYNC-22] Fonts are never inlined as `data:` URLs, which the policy's `font-src 'self'` refuses (in the
  // Mac app too); other small files keep Vite's default.
  build: {
    target: 'es2023',
    sourcemap: process.env.NODE_ENV === 'development',
    assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
  },
  // Vite bug workaround from Evolu's examples: keep the SQLite WASM module out of pre-bundling.
  // and keep @evolu/web unbundled so its worker URLs resolve in dev.
  optimizeDeps: { exclude: ['@evolu/sqlite-wasm', '@evolu/web'] },
  worker: { format: 'es', plugins: iosOnly },
}));
