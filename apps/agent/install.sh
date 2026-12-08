#!/bin/sh
# Installs, updates or removes the agent from this download ([AGENT-43], ADR 250 decision 20):
#   sudo sh install.sh [--dry-run]               on Linux, as root
#   sh install.sh [--dry-run]                     on macOS, as you
#   ... install.sh uninstall [--dry-run]          the same way
# Before anything in the download runs, it checks the download is for this machine and that nothing in it, or in the
# two folders above it, belongs to another user or can be written by one; then it runs the download's own Node, with
# an empty environment, on the installer (app/install.mjs).
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
want=$(cat "$HERE/target")
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) have=darwin-arm64 ;;
  Linux-x86_64) have=linux-x64 ;;
  Linux-aarch64 | Linux-arm64) have=linux-arm64 ;;
  *) have="$(uname -s)-$(uname -m)" ;;
esac
[ "$have" = "$want" ] || { echo "install.sh: this download is for $want, and this machine is $have" >&2; exit 1; }
person=$(id -u "${SUDO_USER:-$(id -un)}")
bad=$(find "$HERE" ! -type l \( \( ! -user 0 ! -user "$person" \) -o -perm -0020 -o -perm -0002 \) -print | head -n 1)
for dir in "$(dirname "$HERE")" "$(dirname "$(dirname "$HERE")")"; do
  [ -n "$bad" ] && break
  [ -z "$(find "$dir" -prune \( \( ! -user 0 ! -user "$person" \) -o -perm -0020 -o -perm -0002 \) ! -perm -1000 -print)" ] || bad=$dir
done
[ -z "$bad" ] || { echo "install.sh: $bad belongs to another user, or its group or others may write it (chmod go-w); refusing" >&2; exit 1; }
exec env -i PATH=/usr/sbin:/usr/bin:/sbin:/bin HOME="${HOME:-/}" PERSON_PATH="${PATH:-}" "$HERE/node/bin/node" "$HERE/app/install.mjs" "$@"
