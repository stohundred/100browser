#!/bin/sh
set -eu
appdir="$(dirname -- "$(readlink -f -- "$0")")/../share/100browser"
exec electron45 --class=100browser "$appdir" "$@"
