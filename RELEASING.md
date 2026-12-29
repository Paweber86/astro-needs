# Releasing

The titles of merged pull requests decide the next version, so they start with a type:

| Title | Version below 1.0.0 | Changelog |
|---|---|---|
| `fix: …` | 0.1.0 → 0.1.1 | Fixed |
| `feat: …` | 0.1.0 → 0.2.0 | Added |
| `feat!: …` or a line `BREAKING CHANGE: …` in the message | 0.1.0 → 0.2.0 | Breaking |
| `docs: …`, `ci: …`, `test: …`, `chore: …` | none | not listed |

Write the title for users of the package and merge with "Squash and merge". Never edit the version by hand.

A check allows only these types. It relies on two settings of the repository: only squash merging is allowed, and the pull request title is the default title of the commit.

If a pull request from Dependabot changes a range in `dependencies`, change its title to `fix: …`: users get the new range only with a release.

## Make a release

1. **You** start the workflow "Release" on `main`: Actions tab > Release > Run workflow, or `gh workflow run release.yml`.
2. **GitHub** runs all checks again.
3. **GitHub** computes the version, writes `CHANGELOG.md`, commits and tags. Without a `feat`, `fix` or breaking change since the last version it stops here.
4. **GitHub** publishes to npm and creates the GitHub release.

If only the last step fails, use "Re-run failed jobs": it publishes the same version again.

Trial: tick "Trial" when you start the workflow, or `gh workflow run release.yml -f trial=true`. It runs the same steps on `main`, but writes and publishes nothing. Not tested: the sign-in to npm and creating the GitHub release.

## The first release, once, by hand

npm accepts a package from GitHub only if it already exists there. Until the tag of this release exists, the workflow stops, except for a trial.

1. Put the date into `CHANGELOG.md`.
2. On an up-to-date `main`: `npm login`, then `npm publish`.
3. `git tag v0.1.0 && git push origin v0.1.0`
4. On npmjs.com, in the settings of the package: trusted publisher GitHub Actions, repository `Paweber86/astro-needs`, workflow `release.yml`.
