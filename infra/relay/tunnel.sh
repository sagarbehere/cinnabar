#!/usr/bin/env bash
# Puts the relay behind a Cloudflare tunnel (ADR 135, [SYNC-11]): one way to give it a public wss:// address; a TLS
# reverse proxy is the other (README). A locally managed tunnel: created with `cloudflared tunnel create`, so no Zero
# Trust account is needed. Run as root, twice:
#   sudo bash ~/cinnabar-relay/tunnel.sh                     # 1. installs cloudflared, then says how to create the tunnel
#   sudo bash ~/cinnabar-relay/tunnel.sh <hostname>          # 2. once the tunnel exists: installs and starts it
# Step 2 takes the tunnel's credentials from the invoking user's ~/.cloudflared/<id>.json, keeps them root-only in
# /etc/cinnabar-tunnel (systemd hands the service a copy, LoadCredential), removes them from ~/.cloudflared, and runs
# the tunnel as its own sandboxed user. Idempotent.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
[ "$(id -u)" = 0 ] || { echo "tunnel.sh: run as root (sudo)" >&2; exit 1; }
command -v apt-get >/dev/null || { echo "tunnel.sh: needs apt (Debian or Ubuntu); elsewhere install cloudflared by Cloudflare's instructions" >&2; exit 1; }

# The unit runs /usr/bin/cloudflared, the apt package's path; a copy elsewhere doesn't count (review F1 of aa608f6).
if [ ! -x /usr/bin/cloudflared ]; then
  install -d -m 0755 /usr/share/keyrings
  curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg -o /usr/share/keyrings/cloudflare-main.gpg
  echo 'deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main' > /etc/apt/sources.list.d/cloudflared.list
  apt-get update -qq
  apt-get install -y -qq cloudflared
fi

host="${1:-}"
user="${SUDO_USER:-root}"
home="$(getent passwd "$user" | cut -d: -f6)"
if [ -z "$host" ]; then
  cat <<EOF
tunnel.sh: cloudflared $(cloudflared --version | awk '{print $3}') is installed. Now, as $user (not root):
  cloudflared tunnel login                                   # opens a link; choose your domain
  cloudflared tunnel create cinnabar
  cloudflared tunnel route dns cinnabar <hostname>           # e.g. sync.<your domain>
  rm ~/.cloudflared/cert.pem                                 # it can manage the domain's tunnels; log in again when needed
then: sudo bash $HERE/tunnel.sh <hostname>
EOF
  exit 0
fi
label='[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?'
[[ "$host" =~ ^($label\.)+$label$ ]] || { echo "tunnel.sh: \"$host\" is not a hostname" >&2; exit 1; }
# The relay's port: its setting if set, else its default (review F2 of aa608f6).
port="$(sed -n 's/^CINNABAR_RELAY_PORT=\([0-9][0-9]*\)$/\1/p' /etc/cinnabar-relay/env 2>/dev/null | tail -1)"
port="${port:-4000}"

id cinnabar-tunnel >/dev/null 2>&1 || useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin cinnabar-tunnel
install -d -m 0700 -o root -g root /etc/cinnabar-tunnel

# The credentials: from ~/.cloudflared on the first run (exactly one tunnel's file), kept where they are after.
shopt -s nullglob
found=("$home"/.cloudflared/*-*-*-*-*.json)
if [ ${#found[@]} -gt 1 ]; then echo "tunnel.sh: several tunnels' credentials in $home/.cloudflared; leave only this one's" >&2; exit 1; fi
if [ ${#found[@]} -eq 1 ]; then
  id="$(basename "${found[0]}" .json)"
  [[ "$id" =~ ^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]] || { echo "tunnel.sh: ${found[0]} is not named for a tunnel id" >&2; exit 1; }
  [ -f "${found[0]}" ] && [ ! -L "${found[0]}" ] || { echo "tunnel.sh: ${found[0]} is not a regular file" >&2; exit 1; }
  # Both in place before the user's copy goes, so a run cut short can simply be run again (review F3 of aa608f6).
  install -m 0600 -o root -g root "${found[0]}" /etc/cinnabar-tunnel/credentials.json
  echo "$id" > /etc/cinnabar-tunnel/id
  rm -f "${found[0]}"
fi
[ -s /etc/cinnabar-tunnel/credentials.json ] && [ -s /etc/cinnabar-tunnel/id ] || { echo "tunnel.sh: no tunnel credentials; create the tunnel first (run without a hostname to see how)" >&2; exit 1; }
[ -f "$home/.cloudflared/cert.pem" ] && echo "tunnel.sh: note: $home/.cloudflared/cert.pem can still manage your domain's tunnels; remove it when you are done" >&2

# What the tunnel serves: the hostname to the relay on localhost, nothing else.
cat > /etc/cinnabar-tunnel/config.yml <<EOF
# Written by tunnel.sh (ADR 135). The credentials come from systemd (LoadCredential), not from this file.
tunnel: $(cat /etc/cinnabar-tunnel/id)
ingress:
  - hostname: $host
    service: http://127.0.0.1:$port
  - service: http_status:404
EOF
chmod 0644 /etc/cinnabar-tunnel/config.yml
chmod 0755 /etc/cinnabar-tunnel

install -m 0644 -o root -g root "$HERE/cinnabar-tunnel.service" /etc/systemd/system/cinnabar-tunnel.service
systemctl daemon-reload
systemctl enable cinnabar-tunnel.service
systemctl restart cinnabar-tunnel.service
sleep 4
systemctl --no-pager --lines=8 status cinnabar-tunnel.service
