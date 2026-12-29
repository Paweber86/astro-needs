#!/usr/bin/env bash
# Called by .github/workflows/release.yml on `main`: computes the next version from the commits
# since the last tag, writes the changelog, commits, tags and pushes. With TRIAL=true nothing is pushed.
set -euo pipefail

if ! LAST=$(git describe --tags --abbrev=0 --match 'v[0-9]*' 2>/dev/null); then
  LAST="the start"
  if [ "${TRIAL:-}" != true ]; then
    echo "::error::No version tag yet. The first release is made by hand, see RELEASING.md."
    exit 1
  fi
fi
if [ -z "$(pnpm exec git-cliff --unreleased --tag next --strip all | grep '^- ' || true)" ]; then
  echo "::error::Nothing to release: no feat, fix or breaking change since $LAST."
  exit 1
fi

TAG=$(pnpm exec git-cliff --bumped-version)
npm pkg set "version=${TAG#v}"
pnpm exec git-cliff --unreleased --tag "$TAG" --prepend CHANGELOG.md

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git commit -m "chore: release $TAG" package.json CHANGELOG.md
git tag "$TAG"
# Rejected as a whole if `main` moved on in the meantime: start the release again.
if [ "${TRIAL:-}" = true ]; then
  git show --format=%s
  git push --dry-run --atomic origin HEAD:main "$TAG"
else
  git push --atomic origin HEAD:main "$TAG"
fi

echo "tag=$TAG" >> "$GITHUB_OUTPUT"
