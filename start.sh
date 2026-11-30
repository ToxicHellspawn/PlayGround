#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"

PORT="${PORT:-3000}"
WEB_DIR="${OPENCODE_WEB_DIR:-/home/runner/work/_temp/omgithub-web}"
DIST_DIR="$PROJECT_DIR/dist"

mkdir -p "$DIST_DIR" "$WEB_DIR"

# This project is dependency-free. Copy the static source into a build directory.
/usr/bin/time -p bash -c 'rm -rf "$1" && mkdir -p "$1" && cp -a index.html styles.css js "$1"/' _ "$DIST_DIR"

printf '{"project":"%s","directory":"%s"}\n' "$PROJECT_DIR" "$DIST_DIR" > "$WEB_DIR/deployment-output.json"

printf 'Serving %s with online relay on port %s\n' "$DIST_DIR" "$PORT"
exec /usr/bin/time -p python3 "$PROJECT_DIR/server.py" "$PORT" "$DIST_DIR"
