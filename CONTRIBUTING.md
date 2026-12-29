# Contributing

Thanks for helping! Bug reports, ideas and pull requests are all welcome.

- **Found a bug?** [Open an issue](https://github.com/Paweber86/astro-needs/issues/new/choose) with a small example.
- **Have an idea?** Open an issue before you write code, so no work is wasted. Small fixes can go straight to a pull request.

## Set up

You need Node and [pnpm](https://pnpm.io).

```sh
pnpm install
pnpm check       # types
pnpm test        # unit tests
pnpm test:sites  # builds real sites with the package, takes longer
pnpm example     # starts the example site with your change; run it again after the next one
```

Start reading in `src/integration.ts`, it connects everything to Astro. Unit tests stand next to the code.

To try a change in your own site, run `pnpm pack` here and install the `.tgz` file there.

## Send a pull request

1. Keep it to one topic.
2. Add a test that fails without your change.
3. Update the README if users notice the change.
4. Start the title with `fix:` or `feat:` if users notice the change, for example `fix: keep brackets in row titles`. It becomes a line in the changelog. Otherwise use `docs:`, `test:`, `ci:` or `chore:`. A check makes sure of it.

If a check fails and you are stuck, just ask in the pull request.
