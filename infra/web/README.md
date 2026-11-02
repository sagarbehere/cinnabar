# Serving Cinnabar's web app

The web app is the same build as the desktop app's, served as static files over HTTPS on a hostname of its own ([SYNC-14], ADR 136, ADR 147). Every device's data and keys live under that origin, so it must never change: pick the hostname once. Any static host works if it sends the build's headers; this is how to serve it from Cloudflare Pages, which reads them from the build's `_headers` file.

## What the build holds

`npm run build -w @cinnabar/app` writes `apps/app/dist`. Settings → General shows its version: the commit's date and hash in a git checkout, or `CINNABAR_VERSION` when set at build time (a packager's release name), else "unknown build" ([UI-82]).

| File | What it is |
|---|---|
| `index.html`, `assets/` | the app; files under `assets/` are named by their content and may be cached for good |
| `_headers` | the headers for every response ([SYNC-22]): the Content-Security-Policy (`scripts/lib/csp.ts`), `nosniff`, no referrer, the opener policy, the permissions policy (the camera for the app's own origin only: Join's scanner, ADR 171), HSTS, long caching for `assets/`, and `no-cache` for the page, the manifest and `sw.js` |
| `manifest.webmanifest`, `icons/` | what installs it as an app ([UI-39]) |
| `sw.js`, `workbox-*.js` | the service worker that keeps the app for offline launches; `sw.js` is revalidated on every load, `workbox-*.js` is named by its content |

Another host must send the headers `_headers` lists, and serve `index.html`, `manifest.webmanifest` and `sw.js` without long caching.

## Deploy to Cloudflare Pages

Once:
```sh
npx wrangler@4.147.0 login                                                      # opens a browser to sign in
npx wrangler@4.147.0 pages project create <project> --production-branch main
```
Each deploy, from `main`, with HEAD committed and pushed (the script refuses anything else; the upload becomes the production deployment):
```sh
npm run deploy:web -- --project <project> --relay wss://<your relay>
```
With `--relay`, it first asks the relay which Evolu protocol it speaks (`/version`) and warns if the build speaks another: such a web app wouldn't sync with it until both match (ADR 153, `infra/relay/README.md`).
Then, once, in Cloudflare's dashboard: *Workers & Pages* → the project → *Custom domains* → add `app.<your domain>`. On a domain in the same account, Cloudflare adds its DNS record.

Pages also serves each deployment at `<project>.pages.dev` and at an address per deployment. Each is an origin of its own, with its own empty data; nothing links to them (ADR 147 decision 8).

## Checks

```sh
curl -sI https://app.<your domain>/ | grep -iE 'content-security-policy|strict-transport|x-content-type'
curl -s https://app.<your domain>/manifest.webmanifest
```
The policy's `connect-src` allows `wss:` to any host, so the app reaches whatever relay a device is given ([SYNC-19]). In a browser, the app opens, Settings → Data shows "Keep your data in this browser", and with the network off a reload still opens it.

## Updating

Deploy again. A browser that has the app installs the new version in the background; a window that is open shows a banner until it is reloaded ([UI-81]).
