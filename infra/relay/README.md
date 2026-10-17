# The relay on the VPS

The Cinnabar sync relay (ADR 135, [SYNC-10], [SYNC-20]): Evolu's relay with our owner allowlist and quota, run by systemd as the `cinnabar-relay` user, reachable only from the VPS itself.

| What | Where |
|---|---|
| Node 24 and the relay (root-owned, read-only to the service) | `/opt/cinnabar-relay/node`, `/opt/cinnabar-relay/app` |
| The relay's database (0700, `cinnabar-relay`) | `/var/lib/cinnabar-relay` |
| Settings: the admitted owner ids, the quota | `/etc/cinnabar-relay/env` (0640, `root:cinnabar-relay`) |
| The service | `/etc/systemd/system/cinnabar-relay.service`, port 4000 |

## Install or update

From the repo, on the Mac:
```sh
rsync -a --delete --exclude node --exclude app infra/relay/ sagar@100.80.38.113:cinnabar-relay/
ssh sagar@100.80.38.113 'bash ~/cinnabar-relay/stage.sh'          # as sagar: Node checked by checksum, npm ci unprivileged
ssh -t sagar@100.80.38.113 'sudo bash ~/cinnabar-relay/install.sh' # the one root step; idempotent
```
An Evolu upgrade changes `package.json` here in the same unit as the app (ADR 135 decision 6): the `@evolu/nodejs` whose `@evolu/common` range takes the app's version, then `npm install --package-lock-only` here.

## Admit an owner

Add the owner id (Phase 4's onboarding shows it) to `CINNABAR_RELAY_OWNERS` in `/etc/cinnabar-relay/env`, then `sudo systemctl restart cinnabar-relay`. A client connects to `wss://<host>?ownerId=<id>`; an owner not listed gets 401.

## Checks

- `systemctl status cinnabar-relay` is active, and its log's first line counts the admitted owners: `journalctl -u cinnabar-relay`.
- From another machine, `nc -vz -w 5 <vps ip> 4000` times out. On the VPS, a WebSocket to `ws://127.0.0.1:4000?ownerId=x` is answered 400 (a plain HTTP request gets no answer: the relay answers only upgrades), and one to the VPS's own tailnet address gets none:
  `cd ~/cinnabar-relay/app && timeout 8 ../node/bin/node -e 'const {WebSocket}=require("ws"); new WebSocket("ws://127.0.0.1:4000?ownerId=x").on("unexpected-response",(q,r)=>{console.log(r.statusCode);process.exit(0)})'`
- `systemd-analyze security cinnabar-relay` rates the sandbox (1.1, "OK", when installed on 2026-10-17).

## The tunnel (when the hostname is chosen)

In the Cloudflare dashboard (Zero Trust → Networks → Tunnels): create a tunnel named `cinnabar`; its public hostname `sync.<domain>` → `http://127.0.0.1:4000`; an Access application for that hostname with a **Bypass** policy; a WAF rate-limit rule for it ([SYNC-11]). On the VPS, install `cloudflared` from Cloudflare's apt repository and run it as a system service with the tunnel's token: `sudo cloudflared service install <token>`. It is separate from the `hermes-webui` tunnel, which `hermes` runs.
