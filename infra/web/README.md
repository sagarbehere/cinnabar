# Serving Cinnabar's web app

The web app is the same build as the native apps', served as static files over HTTPS on a hostname of its own ([SYNC-14], ADR 136, ADR 147). Every device's data and keys live under that origin, so it must never change: pick the hostname once. Any static host works if it sends the build's headers; this is how to serve it from Cloudflare Pages, which reads them from the build's `_headers` file.

## What the build holds

`npm run build -w @cinnabar/app` writes `apps/app/dist`. Settings → General shows its version: the commit's date and hash in a git checkout, or `CINNABAR_VERSION` when set at build time (a packager's release name), else "unknown build" ([UI-82]).

| File | What it is |
|---|---|
| `index.html`, `assets/` | the app; files under `assets/` are named by their content and may be cached for good |
| `_headers` | the headers for every response ([SYNC-22]): the Content-Security-Policy (`scripts/lib/csp.ts`), `nosniff`, no referrer, the opener policy, the permissions policy (the camera for the app's own origin only: Join's scanner, ADR 171), HSTS, long caching for `assets/`, and `no-cache` for the page, the manifest and `sw.js` |
| `manifest.webmanifest`, `icons/` | what installs it as an app ([UI-39]) |
| `sw.js`, `workbox-*.js` | the service worker that keeps the app for offline launches; `sw.js` is revalidated on every load, `workbox-*.js` is named by its content |

Another host must send the headers `_headers` lists, and serve `index.html`, `manifest.webmanifest` and `sw.js` without long caching.

A task's web address is `https://<your web app>/task/<id>` ([UI-124]): the host must serve `index.html` (with no long caching) for a path it has no file for, so such an address opens the app, which then opens the task. Cloudflare Pages does this by itself while the build holds no `404.html`; the build fails if one appears. Check it once deployed: `curl -sI https://app.<your domain>/task/x` answers 200 with the page, `Cache-Control: no-cache`.

## Deploy to Cloudflare Pages

Once:
```sh
npx wrangler@4.147.0 login                                                      # opens a browser to sign in
npx wrangler@4.147.0 pages project create <project> --production-branch main
```
Each deploy, from `main`, with HEAD committed and pushed, and a passing full run of that commit (or of the last commit before it that changed more than docs) in this machine's run log (`npm run verify:commit`, ADR 205); the script refuses anything else, and the upload becomes the production deployment:
```sh
npm run deploy:web -- --project <project> --relay wss://<your relay>
npm run deploy:web -- --project <project> --relay wss://<your relay> --without-full-run "<why>"   # no such run: the reason is kept in the deployment's message
npm run deploy:web -- --project <project> --relay wss://<your relay> --stored-forms-checked "<what you checked>"   # changes to stored forms since the version every native app is on
```
It also refuses a commit that adds a synced column the version every native app is on lacks, and one that changed an owner of a stored form since that version unless given `--stored-forms-checked`: the version is the newest *Every native app on* line in `docs/runbooks.md`, written when the last native app of a version is live (ADR 254); with none, every deploy asks for the flag.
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

### Times of day and recurring tasks: every device first

The build that brings times of day and recurring tasks (ADR 200) stores a task's time with its date, zone and instant. A device still on an older build changes only the date, so the time it leaves behind no longer fits and reads as no time, and it completes a recurring task as a plain one, ending the series. So set no time or repeat until every device of the account (each browser, each Mac app, each phone) runs that build: deploy it, then open the app on each device and reload when it says a new version is ready. One case the app can't detect: an older build that moves a date by one day backward at a zone offset of +12 to +14 hours, or forward at −10 to −12, leaves a time that still looks valid on the wrong day.
