# Contributing

Thanks for helping! Bug reports, ideas and pull requests are all welcome.

- **Found a bug?** [Open an issue](https://github.com/Paweber86/astro-needs/issues/new/choose) with a small example.
- **Have an idea?** Open an issue before you write code, so no work is wasted. Small fixes can go straight to a pull request.
- **Found a security problem?** See [SECURITY.md](SECURITY.md), please do not open an issue.

## Set up

You need Node 22.18 or later and [pnpm](https://pnpm.io) 12.

```sh
pnpm install
pnpm check       # types
pnpm test        # unit tests, about a second
pnpm test:sites  # builds real Astro and Starlight sites, a few minutes
```

To try a change in your own site, run `pnpm pack` here and install the `.tgz` file there.

## Find your way

| Where | What |
|---|---|
| `src/integration.ts` | Connects everything to Astro, a good place to start reading |
| `src/markdown.ts`, `src/registry.ts` | Read the Markdown and check the rules |
| `src/marks.ts`, `src/html.ts` | Mark needs in one file, then turn the marks into links |
| `test/sites/` | The two sites that `pnpm test:sites` builds |

Unit tests stand next to the code: `src/html.ts` has `src/html.test.ts`.

## Send a pull request

1. Keep it to one topic.
2. Add a test that fails without your change.
3. Update the README if users notice the change.
4. Start the title with `feat:`, `fix:`, `docs:`, `test:`, `ci:` or `chore:`, for example `fix: keep brackets in row titles`. Titles with `feat:` and `fix:` appear in the changelog, so write them for users.

CI runs the same checks on Linux and Windows. If something fails and you are stuck, just ask in the pull request.
