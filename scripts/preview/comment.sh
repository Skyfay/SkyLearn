#!/usr/bin/env bash
# Writes the preview comment of pull request $PR_NUMBER (creates it once, then edits it in place).
# Usage: comment.sh <body>; the body starts with the marker <!-- skylearn-preview -->.
set -euo pipefail
body="$1"
repo="${GITHUB_REPOSITORY:?}"
id=$(gh api "repos/$repo/issues/$PR_NUMBER/comments" --paginate \
  --jq '[.[] | select(.user.login == "github-actions[bot]" and (.body | startswith("<!-- skylearn-preview -->")))][0].id // empty')
if [ -n "$id" ]; then
  gh api -X PATCH "repos/$repo/issues/comments/$id" -f body="$body" > /dev/null
else
  gh api -X POST "repos/$repo/issues/$PR_NUMBER/comments" -f body="$body" > /dev/null
fi
