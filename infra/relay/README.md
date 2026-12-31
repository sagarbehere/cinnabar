# Running a Cinnabar sync relay

Cinnabar's devices sync through an [Evolu](https://evolu.dev) relay, which stores only encrypted data and merges nothing (ADR 135, [SYNC-10], [SYNC-20]). This folder runs one on any Linux server with systemd (x86_64 or arm64): Evolu's relay with an owner allowlist and a quota, as a sandboxed service under its own user, reachable only from the server itself. Something in front of it gives it a public `wss://` address: a Cloudflare tunnel or a TLS reverse proxy (below).

| What | Where |
|---|---|
| Node 24 and the relay (root-owned, read-only to the service) | `/opt/cinnabar-relay/node`, `/opt/cinnabar-relay/app` |
| The relay's database (0700, user `cinnabar-relay`) | `/var/lib/cinnabar-relay` |
| Settings: the admitted owners, the quota, the port | `/etc/cinnabar-relay/env` (0600, root) |
| The service | `cinnabar-relay.service`, on port 4000, reached from this machine only (the service blocks every other address) |

## Install or update

Needs bash 4 or later, `curl`, `xz-utils`, `rsync` and `sudo` on the server, and on the machine you deploy from: this repo checked out with `npm ci` run, `rsync`, and `ssh` to the server. Nothing is compiled: `@evolu/nodejs` carries its SQLite addon (Evolu's SQLite core) prebuilt in its package, for Linux with glibc 2.28 or later or with musl, on x64 and arm64 (and macOS 13.5 or later), checked by the lockfile's hash like every other file. From a checkout of this repo, on `main`, committed and pushed, one command installs or updates it ([SYNC-25]):
```sh
npm run deploy:relay -- <you>@<server>                                  # the first install: no public address yet
npm run deploy:relay -- <you>@<server> --relay wss://<public address>   # once it has one (below): its /version checked too
```
`--port <n>` tells the checks on the server which port to ask, when `CINNABAR_RELAY_PORT` in the settings file isn't 4000; it doesn't change the port the relay listens on (the settings file does). It runs these three steps, which can also be run by hand, then shows the relay's last log lines, waits for the server's own `/health` and reads its `/version`, and with `--relay` checks the public `/version` runs the `@evolu/common` pinned here and speaks the app's protocol (a first install without `--relay`: until a tunnel or proxy is in front of it, the public address has no answer):
```sh
rsync -a --delete --exclude /node --exclude /app --exclude /node_modules infra/relay/ <you>@<server>:cinnabar-relay/
ssh <you>@<server> 'bash ~/cinnabar-relay/stage.sh'            # as you: Node checked by its pinned hash, packages by the lockfile's
ssh -t <you>@<server> 'sudo bash ~/cinnabar-relay/install.sh'  # the one root step (one password); idempotent
```
`install.sh` creates the user, copies what `stage.sh` staged into `/opt`, writes the settings file if there is none (admitting no owner), and starts the service. Run them again to update. (The copy leaves out this checkout's own `node_modules`: `stage.sh` installs the server's.)

The relay must speak the same Evolu protocol as the app: `package.json` here pins the app's `@evolu/common` and the `@evolu/nodejs` whose range takes it, and a test holds the two together. An Evolu upgrade of the app changes them in the same commit (`npm install --package-lock-only` here, then `npm ci` here: the sync tests run on this install, ADR 162).

## Upgrading Evolu

The relay, the web app and the native apps (the Mac's, iOS's) are deployed separately, so for a while they may run different Evolu versions (ADR 153). Each Evolu message starts with its protocol version and nothing negotiates it: a client whose protocol differs from the relay's stops syncing through it ("Update needed") and keeps its edits until both match; nothing is lost.
1. Read Evolu's changelog from the version in `package.json` here. Look for a change of the protocol (`protocolVersion`).
2. Upgrade the app's `@evolu/common` and the relay's packages in one commit (above). `overrides` there holds `ws`, the relay's WebSocket library, at a version with its security fixes, because `@evolu/nodejs` pins an older one: drop it, and the root `package.json`'s, once Evolu's own pin is as new.
3. **No protocol change:** update the relay and the apps in any order.
4. **A protocol change:** update the relay first, then the web app and every native app (the Mac's, and iOS's through its own release) at once; devices sync again as each one updates.
5. `curl -s https://sync.<your domain>/version` answers the protocol and the `@evolu/common` the relay runs (its log's first line says it too); `npm run deploy:web -- --project <name> --relay wss://sync.<your domain>` compares them with the build's before deploying and warns when the protocols differ.
6. Once every copy runs the new version: leave two devices open and idle for 10 minutes or more, then edit on each; the change appears on the other within seconds ([SYNC-12]: the connection survives the relay's tunnel dropping idle connections).

## Admit an owner

Add your owner id (shown by the app when sync is turned on) to `CINNABAR_RELAY_OWNERS` in `/etc/cinnabar-relay/env`, comma-separated for several, then `sudo systemctl restart cinnabar-relay`. A client connects to `wss://<host>?ownerId=<id>`; an owner not listed gets 401. Settings that don't read stop the service with their reason (`journalctl -u cinnabar-relay`).

| Setting | Default |
|---|---|
| `CINNABAR_RELAY_OWNERS` | none: every owner refused |
| `CINNABAR_RELAY_MAX_OWNER_BYTES` | 104857600 (100 MB) |
| `CINNABAR_RELAY_PORT` | 4000 |

## A public address

The relay listens only for connections from the server itself. Every local account can reach it, so on a shared server the owner allowlist is what keeps others out. One of these sits in front of it:
- **A Cloudflare tunnel** (needs no open port, and no Zero Trust account: the domain on Cloudflare's free plan is enough). On the server, `sudo bash ~/cinnabar-relay/tunnel.sh` installs `cloudflared` from Cloudflare's signed apt repository and prints the commands to run as you: the three that create a locally managed tunnel (`cloudflared tunnel login`, `tunnel create cinnabar`, `tunnel route dns cinnabar sync.<your domain>`) and the removal of `~/.cloudflared/cert.pem`, which can manage the domain's tunnels; then `sudo bash ~/cinnabar-relay/tunnel.sh sync.<your domain>` moves the tunnel's credentials out of your home into `/etc/cinnabar-tunnel` (0600, root; the service gets its own copy through systemd's `LoadCredential`), writes its config (the hostname to `http://127.0.0.1:4000`, nothing else) and runs it as its own sandboxed user (`cinnabar-tunnel.service`). Not `cloudflared service install <token>`: it writes the token into a unit file every account can read, and with it anyone can run a connector of the tunnel. Add a rate-limit rule for the hostname (Security → WAF; the free plan has one). If the hostname sits behind Cloudflare Access, give it a Bypass policy: the app's WebSocket can't log in.
- **A TLS reverse proxy** on the server, e.g. Caddy (`sync.<your domain> { reverse_proxy 127.0.0.1:4000 }`, certificates automatic), with a firewall allowing only 443, 80 and SSH.

## Checks

- `systemctl status cinnabar-relay` is active; its log's first line counts the admitted owners.
- Through the public address, refusals arrive as sent: a WebSocket to `wss://sync.<your domain>?ownerId=x` gets 400 and one with an owner id not listed gets 401, every time (a 5xx means the relay answered a refusal incompletely, or is down).
- From another machine, `nc -vz -w 5 <server> 4000` gets no connection.
- On the server, `curl -s 127.0.0.1:4000/health` answers `{"status":"ok"}` while the relay's database answers (also from outside, through the public address), and `curl -s 127.0.0.1:4000/version` its Evolu protocol and the `@evolu/common` it runs, the version `package.json` here pins (`{"protocol":1,"evolu":"<that version>"}`). Any other plain HTTP request gets 426.
- On the server, a WebSocket to `ws://127.0.0.1:4000?ownerId=x` is answered 400:
  `cd ~/cinnabar-relay/app && timeout 8 ../node/bin/node -e 'const {WebSocket}=require("ws"); new WebSocket("ws://127.0.0.1:4000?ownerId=x").on("unexpected-response",(q,r)=>{console.log(r.statusCode);process.exit(0)})'`
- `systemd-analyze security cinnabar-relay` rates the sandbox (1.1, "OK", on Ubuntu 24.04).
