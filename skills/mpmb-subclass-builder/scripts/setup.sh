#!/usr/bin/env bash
# Checks what the subclass builder needs and sets up its tools. Prints, per check, OK or MISSING with the fix in
# words for the builder, and ends with READY <folder> or NOT READY.
#   MPMB_BUILDER_DIR   where the repository goes (default: ~/mpmb-subclass-wizard)
#   MPMB_BUILDER_NO_UPDATE=1   use the folder as it is (for testing the skill inside a checkout)
#   --check-only       only the checks, no setup
set -u
SKILL_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_URL="https://github.com/Ripleather/mpmb-subclass-wizard"
VERSION="$(cat "$SKILL_DIR/VERSION" 2>/dev/null || echo main)"
DIR="${MPMB_BUILDER_DIR:-$HOME/mpmb-subclass-wizard}"
CHECK_ONLY=0; [ "${1:-}" = "--check-only" ] && CHECK_ONLY=1
missing=0
ok() { echo "OK       $1"; }
miss() { echo "MISSING  $1"; echo "         Fix: $2"; missing=1; }
warn() { echo "LIMITED  $1"; echo "         $2"; }

NETFIX="In Claude's settings, turn on network access for code execution ('Package managers only' is enough). On a Team or Enterprise plan, ask your admin."
# What the tools really use: git for github.com, npm for the npm registry
if timeout 30 git ls-remote -q "$REPO_URL" HEAD >/dev/null 2>&1; then ok "network: github.com"; else miss "network: github.com" "$NETFIX"; fi
if timeout 30 npm view --silent tsx version >/dev/null 2>&1; then ok "network: npm"; else miss "network: npm" "$NETFIX"; fi

if command -v git >/dev/null; then ok "git"; else miss "git" "Code execution needs git; turn on 'Code execution and file creation' in Claude's settings."; fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
if [ "$NODE_MAJOR" -ge 20 ]; then ok "Node $(node -v)"; else miss "Node 20 or newer (found: $(node -v 2>/dev/null || echo none))" "Turn on 'Code execution and file creation' in Claude's settings; the code environment brings Node."; fi
if command -v python3 >/dev/null; then ok "Python $(python3 --version 2>&1 | cut -d' ' -f2)"; else miss "Python 3" "Turn on 'Code execution and file creation' in Claude's settings."; fi

if [ "$CHECK_ONLY" = 1 ]; then
  [ "$missing" = 0 ] && echo "READY (checks only)" || echo "NOT READY"
  exit "$missing"
fi
if [ "$missing" = 1 ]; then echo "NOT READY: fix the points above, then start again."; exit 1; fi

# The repository, at the release this skill belongs to
if [ -d "$DIR/.git" ]; then
  if [ "${MPMB_BUILDER_NO_UPDATE:-0}" != 1 ]; then
    git -C "$DIR" fetch -q --depth 1 origin "$VERSION" && git -C "$DIR" checkout -q FETCH_HEAD || miss "repository update" "Try again; if it keeps failing, check the network access."
  fi
else
  git clone -q --depth 1 --branch "$VERSION" "$REPO_URL" "$DIR" 2>/dev/null || git clone -q --depth 1 "$REPO_URL" "$DIR" || miss "repository" "Try again; if it keeps failing, check the network access to github.com."
fi
[ -f "$DIR/package.json" ] || { echo "NOT READY"; exit 1; }
ok "repository $(git -C "$DIR" describe --tags --always 2>/dev/null)"

cd "$DIR" || exit 1
if npm ci --no-audit --no-fund --loglevel=error >/dev/null 2>&1; then ok "tools (npm)"; else miss "tools (npm)" "Try again; if it keeps failing, check the network access to npm."; fi
if npm run -s fetch-mpmb >/dev/null 2>&1; then ok "MPMB's sheet code and the WotC content"; else miss "MPMB's sheet code" "Try again; if it keeps failing, check the network access to github.com."; fi
python3 -c 'import weasyprint' 2>/dev/null || pip install -q weasyprint >/dev/null 2>&1 || pip install -q --break-system-packages weasyprint >/dev/null 2>&1
if python3 -c 'import weasyprint' 2>/dev/null; then ok "PDF maker (WeasyPrint)"; else warn "PDF maker (WeasyPrint)" "The sheet file works; the PDF needs network access to the Python package index (part of 'Package managers only'). Try setup again later."; fi

# The tools themselves: the test subclass must pass the full check
if [ "$missing" = 0 ] && npm run -s check-design -- examples/test-patron.json >/dev/null 2>&1; then ok "self-test in the simulated sheet"; else [ "$missing" = 0 ] && miss "self-test in the simulated sheet" "Report this at $REPO_URL/issues"; fi

mkdir -p work out
if [ "$missing" = 0 ]; then echo "READY $DIR"; else echo "NOT READY"; fi
exit "$missing"
