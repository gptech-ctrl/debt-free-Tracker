#!/usr/bin/env bash
# Adds the hidden files (names starting with ".") that Finder doesn't show, from the
# debt-free-clean folder next to this script, to github.com/gptech-ctrl/debt-free-Tracker.
# Run from Terminal:   bash add-hidden-files.sh
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/gptech-ctrl/debt-free-Tracker.git}"
HERE="$(cd "$(dirname "$0")" && pwd)"
CLEAN="$HERE/debt-free-clean"
WORK="$HERE/debt-free-Tracker"
FILES=".github/workflows/pages.yml .github/workflows/ci.yml .nvmrc .gitignore .env.example .env.demo .env.e2e .prettierrc.json .prettierignore"

[ -f "$CLEAN/.nvmrc" ] || { echo "Can't find the hidden files in $CLEAN - keep this script next to the debt-free-clean folder."; exit 1; }
[ -e "$WORK" ] && { echo "$WORK already exists. Delete it (or rename it) and run again."; exit 1; }

echo "1/4 Downloading your repo..."
git clone --quiet "$REPO_URL" "$WORK"
cd "$WORK"

echo "2/4 Adding the hidden files..."
for f in $FILES; do
  mkdir -p "$(dirname "$f")"
  cp "$CLEAN/$f" "$f"
  echo "    $f"
done

echo "3/4 Saving..."
git add $FILES
if git diff --cached --quiet; then echo "Nothing to add: they are already there."; exit 0; fi
git commit --quiet -m "Add hidden config files (Pages workflow, Node version, gitignore)"

echo "4/4 Uploading to GitHub..."
git push origin HEAD

echo
echo "Done. GitHub now has $(git ls-files | wc -l | tr -d ' ') files."
echo "From now on, work in: $WORK"
