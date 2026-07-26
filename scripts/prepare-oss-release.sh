#!/usr/bin/env bash
#
# Prepare a clean, secret-free copy of BolchoCRM for public open-source release.
#
# It copies the current working tree into a NEW sibling directory and gives it a
# brand-new, single-commit git history. None of the original commits carry over,
# so the leaked secrets that live in the old history (the .pem/.ppk keys and the
# hardcoded MongoDB Atlas string) can never reach the public repo.
#
# Usage:
#   ./scripts/prepare-oss-release.sh [destination-dir]
#
# Then create an EMPTY GitHub repo and push the destination (instructions printed
# at the end). Nothing here touches your existing repo or its remote.

set -euo pipefail

SRC="$(cd "$(dirname "$0")/.." && pwd)"
DEST="${1:-${SRC}-oss}"

echo "Source:      $SRC"
echo "Destination: $DEST"

if [ -e "$DEST" ]; then
  echo "ERROR: $DEST already exists. Remove it or pass a different destination path."
  exit 1
fi

command -v rsync >/dev/null || { echo "ERROR: rsync is required."; exit 1; }

# Copy the working tree — excluding history, dependencies, real .env files,
# private keys, and build output. .env.example IS kept (it is the template).
mkdir -p "$DEST"
rsync -a \
  --exclude='.git' \
  --exclude='node_modules' \
  --exclude='.next' \
  --exclude='dist' \
  --exclude='build' \
  --exclude='.localdb' \
  --exclude='.env' \
  --include='.env.example' \
  --exclude='.env.*' \
  --exclude='*.pem' \
  --exclude='*.ppk' \
  --exclude='*.key' \
  "$SRC"/ "$DEST"/

# Safety net: refuse to proceed if anything secret-looking slipped through.
echo "Scanning the copy for leaked secrets..."
if grep -rInE 'sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|:[^ "'"'"'/@]+@[a-z0-9.-]+\.mongodb\.net' "$DEST" \
     --exclude-dir=node_modules 2>/dev/null \
     | grep -vE 'example|username:password|user:pass|mypassword|myuser|xxxxx|your[-_]|change[-_]?me|placeholder|<[^>]+>'; then
  echo
  echo "ERROR: a possible secret was found above. Aborting so it is not published."
  echo "Fix the file(s), delete $DEST, and re-run."
  exit 1
fi
echo "Scan clean."

# Fresh single-commit history.
cd "$DEST"
git init -q
git add -A
git commit -qm "Initial open-source release" >/dev/null

echo
echo "✅ Clean repo with fresh history created at:"
echo "   $DEST"
echo
echo "Next steps (nothing below is done automatically):"
echo "   1. Create an EMPTY repo on GitHub (no README/license — this repo has them)."
echo "   2. cd \"$DEST\""
echo "   3. git remote add origin git@github.com:<you>/<repo>.git"
echo "   4. git branch -M main"
echo "   5. git push -u origin main"
