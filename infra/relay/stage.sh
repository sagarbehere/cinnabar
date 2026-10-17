#!/usr/bin/env bash
# Stages the Cinnabar relay in this folder (ADR 135), as an ordinary user: the pinned Node, checked against
# nodejs.org's checksums, and the relay's packages from the lockfile, their install scripts run unprivileged.
# Then install.sh, as root, copies what is staged into place. Idempotent.
set -euo pipefail
NODE_VERSION=24.21.0
HERE="$(cd "$(dirname "$0")" && pwd)"
[ "$(id -u)" != 0 ] || { echo "stage.sh: run as an ordinary user; install.sh is the root step" >&2; exit 1; }

case "$(uname -m)" in x86_64) arch=x64 ;; aarch64) arch=arm64 ;; *) echo "stage.sh: unknown machine $(uname -m)" >&2; exit 1 ;; esac
if [ "$("$HERE/node/bin/node" --version 2>/dev/null || true)" != "v$NODE_VERSION" ]; then
  tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
  tarball="node-v$NODE_VERSION-linux-$arch.tar.xz"
  curl -fsSLo "$tmp/$tarball" "https://nodejs.org/dist/v$NODE_VERSION/$tarball"
  curl -fsSLo "$tmp/SHASUMS256.txt" "https://nodejs.org/dist/v$NODE_VERSION/SHASUMS256.txt"
  (cd "$tmp" && grep " $tarball\$" SHASUMS256.txt | sha256sum -c --quiet -)
  rm -rf "$HERE/node" && mkdir "$HERE/node"
  tar -xJf "$tmp/$tarball" -C "$HERE/node" --strip-components=1
fi

mkdir -p "$HERE/app"
cp "$HERE/package.json" "$HERE/package-lock.json" "$HERE/.npmrc" "$HERE/relay.ts" "$HERE/settings.ts" "$HERE/app/"
(cd "$HERE/app" && PATH="$HERE/node/bin:$PATH" npm ci --omit=dev --no-audit --no-fund)
echo "stage.sh: staged Node $("$HERE/node/bin/node" --version) and the relay in $HERE; next: sudo bash $HERE/install.sh"
