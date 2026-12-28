# Changelog and releases

A change that users notice needs a changeset: run `pnpm changeset`, choose patch, minor or major, describe the change for users and commit the file with your pull request.

1. **You** merge the pull request to `main`.
2. **GitHub** collects the open changesets in a pull request "chore: release" with the new version and `CHANGELOG.md`.
3. **You** merge that pull request. Only then a version is published.
4. **GitHub** publishes it to npm and creates the release.

Until 1.0.0, minor versions may contain breaking changes.

## Switching releases on

The release workflow does nothing until these steps are done once. npm accepts a package from GitHub only if it already exists there, so the first version goes up by hand:

1. `npm login`, then `pnpm publish` on `main`.
2. On npmjs.com, in the settings of the package: trusted publisher GitHub Actions, repository `Paweber86/astro-needs`, workflow `release.yml`.
3. On GitHub, Settings → Actions → General: allow GitHub Actions to create pull requests.
4. On GitHub, Settings → Secrets and variables → Actions → Variables: `RELEASE` = `true`.
