# 135. The relay on the VPS: its own user, a systemd service, a tunnel, and only our owner

- Status: **accepted (by owner, 2026-10-17, in conversation)**: the tunnel, the allowlist, the quota, a locked-down service, its own user and systemd settled first; then the ADR as written. Installed on the VPS 2026-10-17; the tunnel waits for the hostname. Amended by ADR 162 (the two-replica tests run on this relay's own `createRelay`).
- Date: 2026-10-17
- Amends: ADR 014 (decision 7: the relay runs under systemd, not Docker Engine)

## Context

Phase 4 syncs through an Evolu relay on the VPS ([SYNC-10], [SYNC-11]). The relay holds only ciphertext ([SYNC-08]) and refuses a write without the owner's write key, but by default it accepts any owner, and it would be the VPS's one internet-facing service. The VPS also holds the owner's Hermes agent (user `hermes`) and a development account (`dev`) that a remote Claude session drives; Docker is used for nothing else there.

Found while planning (2026-10-17):
- Evolu's relay for our client is `@evolu/nodejs` 4.1.0: the last version whose `@evolu/common` range takes the app's 8.11.0. Relay and clients must speak the same protocol, so the two move together. It needs Node ≥ 24.20; the VPS's system Node is 22 (NodeSource).
- `createRelay` listens on every interface (`server.listen(port)`, no host), so the relay would answer on the VPS's public IP unless something stops it.
- The VPS has no system-wide `cloudflared`; the only tunnel (`hermes-webui`) runs as `hermes` from its home directory.

## Decision

1. **Its own system user, `cinnabar-relay`:** no login shell, no sudo, no home but its data directory `/var/lib/cinnabar-relay` (0700). Neither `dev` nor `hermes` nor `cinnabar-agent` can read it.
2. **A systemd service, `cinnabar-relay.service`**, running `infra/relay/` (our entry point over `@evolu/nodejs`'s `createRelay`, versions pinned with a lockfile) from `/opt/cinnabar-relay`, owned by root and read-only to the service, on a pinned Node 24 binary in `/opt/cinnabar-relay/node` (the system Node is left alone). Sandboxed: `NoNewPrivileges`, `ProtectSystem=strict`, `ProtectHome`, `PrivateTmp`, `PrivateDevices`, `ReadWritePaths=/var/lib/cinnabar-relay`, `MemoryMax`, `TasksMax`, a restricted syscall set, `Restart=on-failure`.
3. **Reachable only from the machine itself:** `IPAddressAllow=localhost` with `IPAddressDeny=any`, so although the library listens on every interface, only local connections reach it. Port 4000. Every local account can reach it, so on a shared server the allowlist (decision 4) is the gate.
4. **Only our owner:** `isOwnerAllowed` admits the owner ids listed in `/etc/cinnabar-relay/env` (`CINNABAR_RELAY_OWNERS`, comma-separated). Empty, the relay refuses every owner: it is deployed refusing all, and the owner's id is added when Phase 4's sync is first turned on. A storage quota per owner, `CINNABAR_RELAY_MAX_OWNER_BYTES` (default 100 MB).
5. **Its own tunnel, `cinnabar`**, locally managed (`cloudflared tunnel create`, so no Zero Trust account, which asks for a card), run by `cinnabar-tunnel.service` as its own sandboxed user `cinnabar-tunnel` (not by `hermes`), routing `sync.<domain>` to `http://127.0.0.1:4000` and nothing else. Its credentials stay root-only in `/etc/cinnabar-tunnel` (0600) and reach the service through systemd's `LoadCredential`: not `cloudflared service install <token>`, which leaves the token in a unit file every account can read, and with it anyone could run a connector of the tunnel. The login certificate is removed after the tunnel is made. A WAF rate-limit rule for the hostname; an Access **Bypass** policy only if Access covers it ([SYNC-11]). (Changed 2026-10-18 in conversation from a dashboard tunnel run from a token.)
6. **Upgrades move with the app:** `infra/relay/package.json` pins the `@evolu/nodejs` whose `@evolu/common` range takes the app's version; an Evolu upgrade changes both in one unit, and the two-replica tests run through a relay built from the same `@evolu/common` (`tests/sync/relay.ts`; since ADR 162, this relay's own `createRelay`, from its install).

## Where this lives

- `infra/relay/`: the entry point, its settings rule (`infra/relay/settings.ts`, tested by `tests/integration/relay-settings.test.ts`), `package.json` and lockfile, the systemd unit, and `install.sh` and `stage.sh` (`stage.sh` as an ordinary user fetches the pinned Node, checked by its hash, and builds the relay from the lockfile; `install.sh` as root, idempotent, creates the user and folders, copies them in, writes the unit, and leaves an existing settings file alone, 0600 root).
- [SYNC-10] changes from Docker Engine to this service; [SYNC-11]'s tunnel is named. A new row in `docs/architecture.md` §1 for the relay.

## For anyone running Cinnabar

Cinnabar will be open source (the owner, 2026-10-17), so nothing in `infra/relay/` depends on the owner's machines: any Linux server with systemd, x86_64 or arm64, and either a Cloudflare tunnel or a TLS reverse proxy in front (`infra/relay/README.md`). The names here (the owner's VPS, its other users) are this deployment's.

## Sync impact

None in the data: the relay stores ciphertext and merges nothing. An owner not on the list can neither read nor write.

## Consequences

- A relay bug can reach only its own data directory; the mnemonic and the agent's replica are out of its reach.
- Sync can't start until the owner's id is on the list (one line in the env file, then a restart).
- Two Node versions on the VPS (the system's 22, the relay's 24), each owned by what uses it.

## Revisit if

Evolu ships a relay with a listen host or an allowlist setting of its own, or the relay moves off the VPS (Cloudflare, ADR to come).
