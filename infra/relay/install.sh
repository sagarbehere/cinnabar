#!/usr/bin/env bash
# Installs or updates the Cinnabar relay from what stage.sh staged beside this script (ADR 135). Run as root:
#   sudo bash ~/cinnabar-relay/install.sh
# Creates the `cinnabar-relay` system user, copies Node and the relay to /opt/cinnabar-relay (root-owned, read-only
# to the service), writes the settings file only if there is none (no owner admitted), installs the unit and
# (re)starts it. Idempotent: run it again after each stage.sh.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
PREFIX=/opt/cinnabar-relay
[ "$(id -u)" = 0 ] || { echo "install.sh: run as root (sudo)" >&2; exit 1; }
[ -x "$HERE/node/bin/node" ] && [ -d "$HERE/app/node_modules" ] || { echo "install.sh: run stage.sh first" >&2; exit 1; }

id cinnabar-relay >/dev/null 2>&1 ||
  useradd --system --user-group --no-create-home --home-dir /var/lib/cinnabar-relay --shell /usr/sbin/nologin cinnabar-relay

install -d -m 0755 -o root -g root "$PREFIX"
rm -rf "$PREFIX/node.new" "$PREFIX/app.new"
cp -a "$HERE/node" "$PREFIX/node.new"
cp -a "$HERE/app" "$PREFIX/app.new"
chown -R root:root "$PREFIX/node.new" "$PREFIX/app.new"
chmod -R go-w "$PREFIX/node.new" "$PREFIX/app.new"
rm -rf "$PREFIX/node" "$PREFIX/app"
mv "$PREFIX/node.new" "$PREFIX/node"
mv "$PREFIX/app.new" "$PREFIX/app"

install -d -m 0750 -o root -g cinnabar-relay /etc/cinnabar-relay
if [ ! -e /etc/cinnabar-relay/env ]; then
  install -m 0640 -o root -g cinnabar-relay /dev/null /etc/cinnabar-relay/env
  cat > /etc/cinnabar-relay/env <<'EOF'
# The Cinnabar relay's settings (ADR 135). After a change: sudo systemctl restart cinnabar-relay
# The owner ids the relay admits, comma-separated. None listed: the relay refuses every owner.
CINNABAR_RELAY_OWNERS=
# The most one owner may store, in bytes (default 100 MB).
CINNABAR_RELAY_MAX_OWNER_BYTES=104857600
EOF
fi

install -m 0644 -o root -g root "$HERE/cinnabar-relay.service" /etc/systemd/system/cinnabar-relay.service
systemctl daemon-reload
systemctl enable cinnabar-relay.service
systemctl restart cinnabar-relay.service
sleep 2
systemctl --no-pager --lines=5 status cinnabar-relay.service
