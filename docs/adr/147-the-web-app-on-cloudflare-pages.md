# 147. The web app: a direct upload to Cloudflare Pages, its headers, a precaching service worker, an update banner

- Status: **accepted (by owner, 2026-10-19, in conversation)**: as written; first settled: a direct upload from the Mac, of two (Git integration); vite-plugin-pwa (Workbox), of two (a hand-written worker); updates shown in a banner across the whole window that pushes it down, of six rendered (silent at the next launch, a line in Settings → General, a line in the sidebar, a toast that stays, a banner over the list only, a tab hanging from the top); × hides it until the next launch, of two (back after a day). Then the icon (2026-10-19, in conversation): a tick in a circle, cinnabar on paper, of three rendered (a serif "c" on red; a cut cinnabar crystal); it replaces Tauri's placeholder in the Mac app too. Decision 5 amended (2026-10-19, in conversation): a window that stays visible also looks, every 15 minutes, of three (5 minutes, an hour), since one never hidden never noticed a deploy.
- Date: 2026-10-19
- Amends: ADR 016 (how the build reaches the host, the service worker's update policy); ADR 137 decision 9 (the web build's half)

## Context

ADR 136 moved the web build to Cloudflare Pages at `app.<domain>` ([SYNC-14]); ADR 016 asks for a web manifest and a service worker that caches the app shell, so the iPhone's PWA launches offline ([UI-39]). ADR 137 decision 9: the web build's Content-Security-Policy is the Mac app's (`scripts/lib/tauri-config.ts`), allowing `wss:` to any host. ADR 016's trust note: whoever controls the static host, or the service worker, controls the code that reads the keys.

This deployment: the zone `cinnabar.app` is on the owner's Cloudflare account (free plan), which also runs the relay's tunnel; the web app is to be at `app.cinnabar.app`. The owner deploys from the Mac. None of this is named in code or `infra/` (CLAUDE.md, fixed points): the project name and hostname are arguments.

## Decision

1. **A direct upload.** `npm run deploy:web -- --project <name>` builds the web app and uploads `apps/app/dist` with Wrangler (pinned exactly, run by `npx`, not installed as a dependency), as a production deployment of branch `main` named by the commit. It refuses another branch than `main`, a tree with uncommitted changes, or a `HEAD` its upstream doesn't have, so what is live is always a reviewed, pushed commit of `main`. Nothing deploys unless the owner runs it; Cloudflare gets no access to the repository. The hostname is attached once in Pages' dashboard (a custom domain on a zone in the same account gets its DNS record by itself).
2. **One build for both:** the Mac app and the web app are the same `vite build`. The service worker is registered only in a browser (not in the Tauri webview, not on Vite's development server); `_headers`, the manifest and the worker are ignored by the Mac app.
3. **The headers** (`_headers` in the build, written at build time from one owner beside `APP_CSP`, so neither can drift):
   - `Content-Security-Policy`: the Mac app's directives without Tauri's `ipc:` and `http://ipc.localhost`: `connect-src 'self' wss: ws://localhost:* ws://127.0.0.1:*`. Everything else as strict as the Mac app's (`script-src 'self' 'wasm-unsafe-eval'`, `frame-ancestors 'none'`, …); the manifest and the worker are `'self'`.
   - `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`, `Permissions-Policy` turning off the camera, microphone and location (the phone's scanner in phase 5 turns the camera on for `self`), `Strict-Transport-Security: max-age=31536000` (not `includeSubDomains`, which would bind the whole zone).
   - Caching: `/assets/*` (names with a content hash) `public, max-age=31536000, immutable`; everything else Pages' default, revalidated each time (`index.html`, the manifest, the worker).
   - The end-to-end tests run under the policy: in the full run and on a slow machine against the built app on `vite preview`, with exactly the web build's headers (the full run since 2026-10-19, `docs/process.md`); in `verify:fast` on Vite's development server, whose policy also allows the inline styles it injects (and Tauri's IPC, for `tauri dev`). A refusal only the build can cause (a file the build inlines) is caught there, and by a unit test of the build's settings. (Corrected 2026-10-19, review F1 of 2f23a4f: this said every end-to-end test ran on `vite preview`.)
4. **A precaching service worker** (vite-plugin-pwa's `generateSW`, Workbox, pinned exactly): every file of the build (scripts, styles, the SQLite WebAssembly, the workers, fonts, icons, `index.html`) is cached when the worker installs, under a list with each file's hash; every navigation is answered with the cached `index.html`; nothing else is cached at run time (the relay is a WebSocket, never fetched). The app launches offline after the first visit.
5. **Updates wait for the person.** A new worker installs in the background and waits; it never takes over a running window by itself (no `skipWaiting`). The browser checks for one at each launch; the app also checks every 15 minutes while its window is visible, and when it becomes visible again if 15 minutes have passed, since a PWA on the iPhone can stay open for days and a desktop tab can stay in view all day. (Was: only when shown again, at most once an hour; amended 2026-10-19 by the owner: a window never hidden never noticed a deploy.)
6. **A banner across the whole window** shows while a new version waits ([UI-81]): it pushes everything down, covering nothing; a calm tint (`--acc-soft`); "A new version of <app name> is ready. Reload when it suits you; nothing you’ve saved is lost." with *Reload* and ×. *Reload* tells the waiting worker to take over and reloads the window when it has. × hides the banner until the app next launches, which starts the new version anyway once no window of the app is open. Both are commands, in the palette while a version waits: *Reload to update* and *Hide the update notice*. Another window of the app still on the old version reloads by itself once this one runs the new one (Evolu reloads a tab whose build differs, as [UI-73] describes for "another version").
7. **The manifest:** `name` and `short_name` from `APP_DISPLAY_NAME`; `display: standalone`, `start_url` and `scope` `/`; the background and theme colours read from `packages/ui/tokens.css` at build time (`--bg`, with a `theme-color` per colour scheme in `index.html`); icons of 192 and 512 pixels and a 180-pixel Apple touch icon, kept in `apps/app/public/icons/`. The icon is a tick in a circle, drawn in the tokens' `--red` on `--bg` (`scripts/lib/app-icon.ts`; `npm run gen` writes its SVGs, `npm run icons` makes the PNGs for the web app and the Mac app with `tauri icon`). (Corrected 2026-10-19: this said the icons were cut by `sips` from the Mac app's icon, which was Tauri's placeholder.)
8. **Other origins of the same build.** Pages also serves each deployment at `<project>.pages.dev` and a per-deployment address. Each is its own origin with its own empty data and keys; nothing links to them. They are left as they are (closing them needs a Pages Function or Access, which this doesn't need yet).

## Where this lives

- The policy and the headers: `scripts/lib/tauri-config.ts`'s owner grows into the web build's headers (`APP_CSP`, the web's policy and `_headers` from one list of directives); a Vite plugin writes `_headers` and the manifest (`apps/app/vite.config.ts`).
- The worker's registration and the update state: `apps/app/src/` (a platform module, ADR 016's "small interfaces"), the state in `apps/app/src/state/`; the words and the commands in core (`packages/core/src/commands/`); the banner a component in `packages/ui`.
- The deploy: `scripts/deploy-web.ts`, its rules (clean tree, pushed `HEAD`) in a tested module beside it; the generic how-to in `infra/web/README.md`; this deployment's steps in `docs/process.md`.
- Spec: [SYNC-14] (the deploy and the headers), [UI-39] (the manifest, the worker, offline launch), [UI-81] (the update banner).

## Sync impact

None. The worker caches only the build's own files; the data stays in Evolu's storage, which the worker never touches. Two windows on different versions are the case [UI-73] already handles.

## Consequences

- The web app works offline after the first visit, also on the iPhone.
- A deployment reaches a running window only when the person reloads, or at the next launch: a fix doesn't arrive by itself in a window that stays open.
- vite-plugin-pwa and Workbox are build-time dependencies whose output runs in the browser, in the code path that reads the keys; they are pinned exactly and upgraded like Evolu, reading their changelogs.
- Pages serves only the current deployment's files. A window on an old version finds its files in the worker's cache; only a first visit that is still loading when a new version is deployed can miss one, and a reload mends it.

## Revisit if

Deploys should happen without the owner (then Git integration, or CI with a token); the phone needs the camera (phase 5, `Permissions-Policy`); someone uses the `pages.dev` origins by mistake.
