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
# What is copied in as root must be the invoking user's alone.
owner="${SUDO_USER:-root}"
bad="$(find "$HERE" \( ! -user "$owner" -o -perm /022 \) ! -type l -print -quit)"
for dir in "$(dirname "$HERE")" "$(dirname "$(dirname "$HERE")")"; do
  [ -n "$bad" ] || [ "$(stat -c %u "$dir")" = 0 ] || [ "$(stat -c %U "$dir")" = "$owner" ] || bad="$dir"
  [ -n "$bad" ] || [ $(( 0$(stat -c %a "$dir") & 022 )) = 0 ] || bad="$dir"
done
[ -z "$bad" ] || { echo "install.sh: $bad is not $owner's alone (owner, or writable by group or others); refusing" >&2; exit 1; }

id cinnabar-relay >/dev/null 2>&1 ||
  useradd --system --user-group --no-create-home --home-dir /var/lib/cinnabar-relay --shell /usr/sbin/nologin cinnabar-relay

# The new tree is complete before the old one moves aside, and the old one is removed only once the new one is in.
install -d -m 0755 -o root -g root "$PREFIX"
rm -rf "$PREFIX/node.new" "$PREFIX/app.new" "$PREFIX/node.old" "$PREFIX/app.old"
cp -a "$HERE/node" "$PREFIX/node.new"
cp -a "$HERE/app" "$PREFIX/app.new"
chown -R root:root "$PREFIX/node.new" "$PREFIX/app.new"
chmod -R go-w "$PREFIX/node.new" "$PREFIX/app.new"
for part in node app; do
  [ ! -e "$PREFIX/$part" ] || mv "$PREFIX/$part" "$PREFIX/$part.old"
  mv "$PREFIX/$part.new" "$PREFIX/$part"
done
rm -rf "$PREFIX/node.old" "$PREFIX/app.old"

# The settings: read by systemd as root, so root's alone (0600).
install -d -m 0700 -o root -g root /etc/cinnabar-relay
if [ ! -e /etc/cinnabar-relay/env ]; then
  install -m 0600 -o root -g root /dev/null /etc/cinnabar-relay/env
  cat > /etc/cinnabar-relay/env <<'EOF'
# The Cinnabar relay's settings (ADR 135). After a change: sudo systemctl restart cinnabar-relay
# The owner ids the relay admits, comma-separated. None listed: the relay refuses every owner.
CINNABAR_RELAY_OWNERS=
# The most one owner may store, in bytes (default 100 MB).
CINNABAR_RELAY_MAX_OWNER_BYTES=104857600
# The port it listens on (default 4000), on every interface, the service admitting only this machine's own
# connections; a tunnel or proxy in front of it names the same.
CINNABAR_RELAY_PORT=4000
EOF
fi
chown root:root /etc/cinnabar-relay /etc/cinnabar-relay/env
chmod 0700 /etc/cinnabar-relay
chmod 0600 /etc/cinnabar-relay/env

install -m 0644 -o root -g root "$HERE/cinnabar-relay.service" /etc/systemd/system/cinnabar-relay.service
systemctl daemon-reload
systemctl enable cinnabar-relay.service
systemctl restart cinnabar-relay.service
sleep 2
systemctl --no-pager --lines=5 status cinnabar-relay.service
