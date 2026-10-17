#!/usr/bin/env bash
# Stages the Cinnabar relay in this folder (ADR 135), as an ordinary user: the pinned Node, checked against the hash
# written here, and the relay's packages from the lockfile (each checked by its integrity hash), with better-sqlite3
# compiled from its source against the pinned Node's own headers, so nothing unpinned is downloaded (review F3 of
# 62fa687). Then install.sh, as root, copies what is staged into place. Idempotent.
set -euo pipefail
# install.sh refuses anything group- or world-writable, and Ubuntu's default umask is 002 (review F1 of a727586).
umask 022
NODE_VERSION=24.21.0
# node-v24.21.0-linux-<arch>.tar.xz, from nodejs.org's SHASUMS256.txt; a Node upgrade changes the version and both hashes.
declare -A NODE_SHA256=(
  [x64]=fd8e59d5a511510f6a298afb548f18c7d2b1be404d8b4a27d94fbe49f56cb2d6
  [arm64]=6ad1325edbdb5649c379b75a237147a666c95d4f9ae8d340fef2d1575d289ad2
)
HERE="$(cd "$(dirname "$0")" && pwd)"
[ "$(id -u)" != 0 ] || { echo "stage.sh: run as an ordinary user; install.sh is the root step" >&2; exit 1; }
case "$(uname -m)" in x86_64) arch=x64 ;; aarch64 | arm64) arch=arm64 ;; *) echo "stage.sh: no pinned Node for $(uname -m)" >&2; exit 1 ;; esac

if [ "$("$HERE/node/bin/node" --version 2>/dev/null || true)" != "v$NODE_VERSION" ]; then
  tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
  tarball="node-v$NODE_VERSION-linux-$arch.tar.xz"
  curl -fsSLo "$tmp/$tarball" "https://nodejs.org/dist/v$NODE_VERSION/$tarball"
  echo "${NODE_SHA256[$arch]}  $tmp/$tarball" | sha256sum -c --quiet -
  rm -rf "$HERE/node" && mkdir "$HERE/node"
  tar -xJf "$tmp/$tarball" -C "$HERE/node" --strip-components=1
fi

rm -rf "$HERE/app" && mkdir "$HERE/app"
cp "$HERE/package.json" "$HERE/package-lock.json" "$HERE/.npmrc" "$HERE/relay.ts" "$HERE/settings.ts" "$HERE/app/"
(cd "$HERE/app" && PATH="$HERE/node/bin:$PATH" npm_config_build_from_source=true npm_config_nodedir="$HERE/node" npm ci --omit=dev --no-audit --no-fund)
# npm runs build scripts with umask 0, so the compiler leaves group-writable files; install.sh refuses those.
chmod -R go-w "$HERE/node" "$HERE/app"
echo "stage.sh: staged Node $("$HERE/node/bin/node" --version) and the relay in $HERE; next: sudo bash $HERE/install.sh"
