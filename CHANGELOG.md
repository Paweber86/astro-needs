# Changelog

What changes for users of astro-needs. Versions follow [Semantic Versioning](https://semver.org); until 1.0.0 a minor version may contain breaking changes.

## [0.1.0] - not released yet

### Added

- `{#ID}` at the end of a heading, or a row in a configured table, defines a need. `[[ID]]` links to it.
- The build checks every ID and names the file and the fix.
- Fields such as `- Status: accepted` are read and checked.
- "Referenced in" below each need shows where it is used.
- `getNeeds()` and `/needs.json` give access to the data.
- Works with Astro 7 and Starlight, in Markdown and MDX.
