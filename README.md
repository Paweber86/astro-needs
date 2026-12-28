# astro-needs

Requirements, decisions, risks and other items with IDs in the Markdown of an [Astro](https://astro.build) or [Starlight](https://starlight.astro.build) site. Define an item once, link to it from anywhere. The build checks every ID, and the pages show where an item is referenced.

A *need* is anything with an ID that you want to refer to: a requirement, a decision, a risk.

```md
### Export as PDF {#REQ-export}

Customers send the result to people without an account.

### Create the PDF on the server {#ADR-001}

Serves [[REQ-export]].
```

<img src="docs/example.png" width="720" alt="The rendered page: both headings with their ID as a badge, the link as a badge, and below the requirement the opened list Referenced in 1 place, which names the decision.">

- `{#REQ-export}` at the end of a heading **defines** a need, exactly once. A table row can define one too, see below.
- `[[REQ-export]]` **links** to it, any number of times. `[[REQ-export|the export]]` uses your own text; in a table write `[[REQ-export\|the export]]`, because a `|` ends the cell.
- A linked need with its own heading shows "Referenced in 1 place" or more below its text.
- An unknown, duplicate or misplaced ID fails the build and names the file and what is wrong.

The site gets plain HTML and CSS, no JavaScript.

## Setup

```sh
npx astro add astro-needs
```

Then describe your types in `astro.config.mjs`. The key is the prefix of the IDs, in capital letters and digits. After the prefix an ID has `-` and lower-case letters, digits or `-`, as in `REQ-export` or `ADR-001`.

```js
import { defineConfig } from "astro/config";
import needs from "astro-needs";

export default defineConfig({
  integrations: [
    needs({
      types: {
        REQ: { name: "requirement", label: "Requirement" },
        ADR: { name: "decision", label: "Decision" },
      },
    }),
  ],
});
```

Needs Astro 7 (7.5.2 or later) with its default Markdown processor, and Node 22.18 or later.

List `needs()` after integrations that replace the Markdown processor. Before or after `starlight()` both work.

## First need

Create `src/content/docs/decisions.md`:

```md
---
title: Decisions
---

## Requirements

### Export as PDF {#REQ-export}

Customers send the result to people without an account.

## Decisions

### Create the PDF on the server {#ADR-001}

Serves [[REQ-export]].
```

**Starlight** shows this folder already. Start the dev server with `npm run dev` and open <http://localhost:4321/decisions/>: the link is a badge, and "Referenced in 1 place" stands below the requirement.

**Plain Astro** needs two more files that turn the folder into pages. If you have a `src/content.config.ts`, add the collection there.

```ts
// src/content.config.ts
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";

export const collections = {
  docs: defineCollection({ loader: glob({ pattern: "**/*.md", base: "src/content/docs" }) }),
};
```

```astro
---
// src/pages/[...slug].astro
import { getCollection, render } from "astro:content";

export async function getStaticPaths() {
  const pages = await getCollection("docs");
  return pages.map((page) => ({ params: { slug: page.id }, props: { page } }));
}
const { Content } = await render(Astro.props.page);
---
<html lang="en">
  <head><meta charset="utf-8" /><title>Docs</title></head>
  <body><Content /></body>
</html>
```

Then start the dev server and open the same address.

To use a collection you already have, name its folder and the address of its pages instead, for example a blog in `src/content/blog` with pages at `/blog/`:

```js
needs({
  docs: [{ dir: "src/content/blog", url: "/blog/" }],
  types: { /* as above */ },
}),
```

## Options

| Option | Meaning | Default |
|---|---|---|
| `types` | Need types, see below. Without any, nothing happens and the build warns. | none |
| `docs` | List of `{ dir, url }`: a folder with Markdown files and the address of its pages without Astro's `base`. Each entry has its own IDs. | `[{ dir: "src/content/docs", url: "/" }]` |
| `project` | Project name in `needs.json`. | `""` |

A type has these fields:

| Field | Meaning |
|---|---|
| `name` | Required. Used in messages ("decision") and, with an "s" added, above the links back. |
| `label` | Required. Not shown on the page: links carry it as `data-kind`, for your own CSS or scripts. |
| `idStyle` | The ID the build suggests where one is missing: `"slug"` (default) from the title, `"number"` the next number. Matters only with `definedIn`, because elsewhere no ID is missing. |
| `refStyle` | How `[[ID]]` reads: `"id"` (default) as a badge with the ID, `"name"` as the title with an icon. |
| `definedIn` | `{ file, section }`: the only place that may define needs of this type. `file` is relative to `dir`, `section` is the title of a `##` heading. |
| `rowTitle` | Needs are table rows instead of headings, see below. Requires `definedIn`. |
| `fields` | Items like `- Status: accepted` that are read and checked, see below. |

A list of types can live in its own file. `defineNeeds()` gives it types and completion:

```js
// needs.config.mjs
import { defineNeeds } from "astro-needs";

export default defineNeeds({
  REQ: { name: "requirement", label: "Requirement" },
});
```

```js
// astro.config.mjs
import types from "./needs.config.mjs";
// …
needs({ types }),
```

After a change in that file, restart the dev server.

### One place per type

Without `definedIn` a need may stand at any heading. With it, only in that section, and every `###` heading there must have an ID (with `rowTitle` every table row instead, see below):

```js
ADR: { name: "decision", label: "Decision", idStyle: "number", definedIn: { file: "decisions.md", section: "Log" } },
```

### Table rows

```js
R: { name: "risk", label: "Risk", idStyle: "number", definedIn: { file: "risks.md", section: "Risks" }, rowTitle: "Risk" },
```

```md
## Risks

| ID | Risk |
|---|---|
| R-001 | Provider outage ([[ADR-001]]) |
```

ADR-001 must be defined somewhere, as in the first example. The plain ID in the first column, "ID", defines the need. `rowTitle` names the column with its title. Every table in that section is read this way. A row has no "Referenced in" list and no fields.

### Fields

Fields are the items of the first list below a need's heading.

```js
ADR: {
  name: "decision", label: "Decision",
  fields: {
    status: { values: ["proposed", "accepted", "superseded"], required: true },
    superseded_by: { link: "ADR", when: { field: "status", value: "superseded" } },
  },
},
```

```md
### Use a cache {#ADR-001}

- Status: superseded
- Superseded by: [[ADR-002]]

### Use a faster database {#ADR-002}

- Status: accepted
```

The name of a field is in lower case, with `_` for spaces: `superseded_by` reads `Superseded by`. Values are compared without regard to case.

| Option | Meaning |
|---|---|
| `values` | The allowed values. |
| `link` | A prefix: the value is one `[[ID]]` of that type. |
| `required` | `true`: every need of the type has the field. |
| `when` | `{ field, value }`: the field must be there when that other field has that value, and must not be there otherwise. |

## Use the data

```astro
---
import { getNeeds } from "astro-needs/data";
const { needs, links } = getNeeds(); // or getNeeds("examples/shop"), a `dir` from `docs`
---
<ul>
  {[...needs.values()].map((need) => <li><a href={need.url}>{need.title}</a></li>)}
</ul>
```

- `needs`: a `Map` from ID to `id`, `prefix`, `title`, `body` (first paragraph), `slug` (page), `section` (`##` title), `fields` and `url`.
- `links`: one entry per `[[ID]]`, with `target`, `slug` and `section`. Where it applies also `from` (the need that contains the link), `field` and `row` (table row).

`getNeeds()` works on prerendered pages only. The dev server does not warn you about this.

For tools outside the site, `/needs.json` has the needs of the first `docs` entry in the format of [Sphinx-Needs](https://sphinx-needs.readthedocs.io).

## Colours

Set these variables in your own stylesheet. In Starlight, list the file under [`customCss`](https://starlight.astro.build/guides/css-and-tailwind/#custom-css-styles): `starlight({ customCss: ["./src/styles/custom.css"] })`. In plain Astro, import it in the layout or page, e.g. `import "../styles/global.css";`.

```css
:root {
  --needs-accent: #0a7d4f;
  --needs-accent-soft: #e2f4ec;
}
```

| Variable | Used for |
|---|---|
| `--needs-accent` | Badge text, icons, hover colour |
| `--needs-accent-soft` | Badge background |
| `--needs-text` | Text of `"name"` links |
| `--needs-text-soft` | Entries in the "Referenced in" list |
| `--needs-muted` | "Referenced in" and its group titles |
| `--needs-background` | Text of a badge under the mouse |
| `--needs-icon` | Icon of types with `refStyle: "name"`, an image used as a mask |

The defaults follow the `color-scheme` of the page.

## Limits

- Pages with needs must be prerendered. On a page rendered on demand the links lead nowhere; the dev server shows an error for it.
- Addresses follow the file name or the `slug` in the frontmatter, like Astro's `glob()` loader. A project with its own `generateId`, or a route that renames pages, gets wrong links.
- With `build.format: "preserve"` the links have no `.html`; your host must serve such addresses.
- Files and folders that start with `_` or `.` are ignored.
- In the `docs` folders, `[[…]]` is only for needs: any other one fails the build.
- `[[…]]` and `{#…}` are switched on for all Markdown files of the site. Outside `docs` they are not checked, and `[[ID]]` leads nowhere.
- A heading with a need ID inside a list, quote, `:::` box or component is an error: move it out. A table inside one of these defines no needs.
- `mdx({ extendMarkdownConfig: false })` switches the syntax off in `.mdx` files: `[[ID]]` stays as text and `{#ID}` fails the build.
- A link to a page that is only left out of the build, such as a Starlight draft, is not reported.
- `{#ID}` in the wrong place is not reported inside HTML blocks.
- Links are resolved in HTML pages. Content you put elsewhere, such as an RSS feed, keeps unresolved links.
- Translated documentation is not supported yet: the same ID in two languages is a duplicate.
- Not tried with adapters that run outside Node, such as Cloudflare.

## Licence

MIT
