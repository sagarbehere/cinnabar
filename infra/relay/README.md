# Running a Cinnabar sync relay

Cinnabar's devices sync through an [Evolu](https://evolu.dev) relay, which stores only encrypted data and merges nothing (ADR 135, [SYNC-10], [SYNC-20]). This folder runs one on any Linux server with systemd (x86_64 or arm64): Evolu's relay with an owner allowlist and a quota, as a sandboxed service under its own user, reachable only from the server itself. Something in front of it gives it a public `wss://` address: a Cloudflare tunnel or a TLS reverse proxy (below).

| What | Where |
|---|---|
| Node 24 and the relay (root-owned, read-only to the service) | `/opt/cinnabar-relay/node`, `/opt/cinnabar-relay/app` |
| The relay's database (0700, user `cinnabar-relay`) | `/var/lib/cinnabar-relay` |
| Settings: the admitted owners, the quota, the port | `/etc/cinnabar-relay/env` (0600, root) |
| The service | `cinnabar-relay.service`, on `127.0.0.1:4000` |

## Install or update

Needs bash 4 or later, `curl`, `xz-utils` and `rsync` on the server. Nothing is compiled: `better-sqlite3`'s native binary comes inside its package, checked by the lockfile's hash like every other file. From a checkout of this repo:
```sh
rsync -a --delete --exclude /node --exclude /app infra/relay/ <you>@<server>:cinnabar-relay/
ssh <you>@<server> 'bash ~/cinnabar-relay/stage.sh'            # as you: Node checked by its pinned hash, packages by the lockfile's
ssh -t <you>@<server> 'sudo bash ~/cinnabar-relay/install.sh'  # the one root step; idempotent
```
`install.sh` creates the user, copies what `stage.sh` staged into `/opt`, writes the settings file if there is none (admitting no owner), and starts the service. Run both again to update.

The relay must speak the same Evolu protocol as the app: `package.json` here pins the app's `@evolu/common` and the `@evolu/nodejs` whose range takes it, and a test holds the two together. An Evolu upgrade of the app changes them in the same commit (`npm install --package-lock-only` here).

## Admit an owner

Add your owner id (shown by the app when sync is turned on) to `CINNABAR_RELAY_OWNERS` in `/etc/cinnabar-relay/env`, comma-separated for several, then `sudo systemctl restart cinnabar-relay`. A client connects to `wss://<host>?ownerId=<id>`; an owner not listed gets 401. Settings that don't read stop the service with their reason (`journalctl -u cinnabar-relay`).

| Setting | Default |
|---|---|
| `CINNABAR_RELAY_OWNERS` | none: every owner refused |
| `CINNABAR_RELAY_MAX_OWNER_BYTES` | 104857600 (100 MB) |
| `CINNABAR_RELAY_PORT` | 4000 |

## A public address

The relay listens only for connections from the server itself. Every local account can reach it, so on a shared server the owner allowlist is what keeps others out. One of these sits in front of it:
- **A Cloudflare tunnel** (needs no open port, and no Zero Trust account: the domain on Cloudflare's free plan is enough). On the server, `sudo bash ~/cinnabar-relay/tunnel.sh` installs `cloudflared` from Cloudflare's signed apt repository and prints the three commands that create a locally managed tunnel as you (`cloudflared tunnel login`, `tunnel create cinnabar`, `tunnel route dns cinnabar sync.<your domain>`); then `sudo bash ~/cinnabar-relay/tunnel.sh sync.<your domain>` moves the tunnel's credentials out of your home into `/etc/cinnabar-tunnel` (0600, root; the service gets its own copy through systemd's `LoadCredential`), writes its config (the hostname to `http://127.0.0.1:4000`, nothing else) and runs it as its own sandboxed user (`cinnabar-tunnel.service`). Remove `~/.cloudflared/cert.pem` afterwards: it can manage the domain's tunnels. Not `cloudflared service install <token>`: it writes the token into a unit file every account can read, and with it anyone can run a connector of the tunnel. Add a rate-limit rule for the hostname (Security → WAF; the free plan has one). If the hostname sits behind Cloudflare Access, give it a Bypass policy: the app's WebSocket can't log in.
- **A TLS reverse proxy** on the server, e.g. Caddy (`sync.<your domain> { reverse_proxy 127.0.0.1:4000 }`, certificates automatic), with a firewall allowing only 443, 80 and SSH.

## Checks

- `systemctl status cinnabar-relay` is active; its log's first line counts the admitted owners.
- Through the public address, refusals arrive as sent: a WebSocket to `wss://sync.<your domain>?ownerId=x` gets 400 and one with an owner id not listed gets 401, every time (B-15: a 5xx means the relay answered a refusal incompletely, or is down).
- From another machine, `nc -vz -w 5 <server> 4000` gets no connection.
- On the server, `curl -s 127.0.0.1:4000/health` answers `{"status":"ok"}` while the relay's database answers (also from outside, through the public address). Any other plain HTTP request gets no answer.
- On the server, a WebSocket to `ws://127.0.0.1:4000?ownerId=x` is answered 400:
  `cd ~/cinnabar-relay/app && timeout 8 ../node/bin/node -e 'const {WebSocket}=require("ws"); new WebSocket("ws://127.0.0.1:4000?ownerId=x").on("unexpected-response",(q,r)=>{console.log(r.statusCode);process.exit(0)})'`
- `systemd-analyze security cinnabar-relay` rates the sandbox (1.1, "OK", on Ubuntu 24.04).
