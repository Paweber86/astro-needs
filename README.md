# astro-needs

Give requirements, decisions, risks or anything else an ID in the Markdown of an [Astro](https://astro.build) site. Define an item once, link to it from anywhere. The build checks every ID, and the pages show where an item is referenced.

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

> [!TIP]
> Others may refer to an ID from outside the site, for example in a ticket. So keep it when the title changes, and do not use the ID of a deleted item again. When a decision no longer applies, mark it as replaced or withdrawn instead of deleting it.

The site gets plain HTML and CSS, no JavaScript.

**[See it live](https://paweber86.github.io/astro-needs/)** in a small example site, made from the folder [`example`](https://github.com/Paweber86/astro-needs/tree/main/example).

## When to use it

Use it when the pages of your site depend on each other and nobody should have to check that by hand:

- **Architecture docs:** which decision serves which requirement, and what replaced it
- **Specifications:** from the requirement to the test case, if both are Markdown files in the same [`docs` folder](#options)
- **Docs written with coding agents:** a link to an unknown ID fails the build, and the message says what is wrong

The types are yours: nothing about requirements or decisions is built in, so glossary terms or rules work just as well.

It is not a tool for managing requirements: no workflow and no import. It does not report a requirement that no decision links to, but you can list those yourself with [`getNeeds()`](#use-the-data). The other direction can be checked: a [field](#fields) can require that every decision names a requirement.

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
        REQ: { name: "requirement" },
        ADR: { name: "decision" },
      },
    }),
  ],
});
```

Needs Astro 7 (7.5.2 or later) and Node 22.18 or later. Works with plain Astro, [Starlight](https://starlight.astro.build) and other themes that use Astro's default Markdown processor, Sätteri. A theme with another one, such as `unified()`, stops the build with a message.

List `needs()` after integrations that set their own `satteri()` options. Before or after `starlight()` both work.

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
  // Without files and folders that start with "_": astro-needs does not read them.
  docs: defineCollection({ loader: glob({ pattern: ["**/*.md", "!**/_*", "!**/_*/**"], base: "src/content/docs" }) }),
};
```

```astro
---
// src/pages/[...slug].astro
import { getCollection, render } from "astro:content";

export async function getStaticPaths() {
  const pages = await getCollection("docs");
  // index.md is the page of the folder itself
  return pages.map((page) => ({ params: { slug: page.id === "index" ? undefined : page.id }, props: { page } }));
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
| `label` | Explains the prefix, for example "Architecture decision". Default: the name with a capital letter. Not shown on the page: links carry it as `data-kind`, for your own CSS or scripts. |
| `idStyle` | The ID the build suggests where one is missing: `"slug"` (default) from the title, `"number"` the highest number plus one, even if a deleted item had it. Matters only with `definedIn`, because elsewhere no ID is missing. |
| `refStyle` | How `[[ID]]` reads: `"id"` (default) as a badge with the ID, `"name"` as the title with an icon. |
| `definedIn` | `{ file, section }`: the only place that may define needs of this type. `file` is relative to `dir`, `section` is the title of a `##` heading. The build fails if none of the `docs` has this place. |
| `rowTitle` | Needs are table rows instead of headings, see below. Requires `definedIn`. |
| `fields` | Items like `- Status: accepted` that are read and checked, see below. |

A list of types can live in its own file. `defineNeeds()` gives it types and completion:

```js
// needs.config.mjs
import { defineNeeds } from "astro-needs";

export default defineNeeds({
  REQ: { name: "requirement" },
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
ADR: { name: "decision", idStyle: "number", definedIn: { file: "decisions.md", section: "Log" } },
```

### Table rows

```js
R: { name: "risk", idStyle: "number", definedIn: { file: "risks.md", section: "Risks" }, rowTitle: "Risk" },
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
  name: "decision",
  fields: {
    status: { values: ["proposed", "accepted", "superseded", "withdrawn"], required: true },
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

The name of a field is in lower case, with `_` for spaces: `superseded_by` reads `Superseded by`. Values are compared without regard to case. `getNeeds()` gives them as written in the file, or with `values` as spelled there. An item without a value counts as missing.

| Option | Meaning |
|---|---|
| `values` | The allowed values. |
| `link` | A prefix: the value is one `[[ID]]` of that type. Not together with `values`. |
| `required` | `true`: every need of the type has the field. |
| `when` | `{ field, value }`: the field must be there when that other field has that value, and must not be there otherwise. Not together with `required`. |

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

## Change the HTML

To show needs in your own way, for example as cards, change the HTML of a `.md` entry and render a copy of the entry with it:

```astro
---
import { getEntry, render } from "astro:content";
const entry = await getEntry("docs", "decisions");
const html = toCards(entry.rendered.html); // your function
const { Content } = await render({ ...entry, rendered: { ...entry.rendered, html } });
---
<Content />
```

Do not assign to `entry.rendered.html`: Astro shares that object between pages. You can rely on these parts of the HTML:

| HTML | What it is |
|---|---|
| `<h3 id="ADR-001" class="need">` | The heading of a need, on any level. It can have more classes and attributes, in any order. |
| `<tr id="R-001">` | A table row that defines a need. |
| `<needs-refs data-id="ADR-001"></needs-refs>` | The place of "Referenced in", at the end of the need that `data-id` names. With needs inside needs several stand together, the inner one first. Move the element as it is; its other attributes are internal. |

The finished page has "Referenced in" where you put the element, or nothing if nothing links to the need. A patch release does not change these parts.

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
- Addresses follow the file name or the `slug` in the frontmatter, like Astro's `glob()` loader; `index.md` is the page of its folder, as in Starlight and in the route above. A project with its own `generateId`, or a route that names pages differently, gets wrong links.
- With `build.format: "preserve"` the links have no `.html`; your host must serve such addresses.
- Only `.md` and `.mdx` files are read, and none that starts with `_` or `.` or stands in such a folder. Leave these out of the site too, as in the `pattern` above: links to needs on such a page lead nowhere. Starlight publishes files in folders that start with `_`.
- In the `docs` folders, `[[…]]` is only for needs: any other one fails the build.
- A mistyped prefix, `{#RQE-export}` or `{#req-export}`, defines no need. The build reports it only if something links to the right ID, or in a `definedIn` section.
- An ordinary Markdown link with an ID as its address, `[why](ADR-001)`, is no link to a need: it is not checked and leads nowhere. Write `[[ADR-001|why]]`.
- A word in braces at the end of a heading, `## GET /users/{id}`, is read as an attribute and is missing on the page, in all `.md` files of the site. In the `docs` folders this fails the build. Write `\{id\}` or put it in backticks.
- `[[…]]` and `{#…}` are switched on for all Markdown files of the site. Outside `docs` they are not checked, and `[[ID]]` leads nowhere.
- A heading with a need ID inside a list, quote, `:::` box or component is an error: move it out. A table inside one of these defines no needs.
- `mdx({ extendMarkdownConfig: false })` switches the syntax off in `.mdx` files: `[[ID]]` stays as text and `{#ID}` fails the build.
- A link to a page that is only left out of the build, such as a Starlight draft, is not reported.
- `{#ID}` in the wrong place is not reported inside HTML blocks.
- Links are resolved in HTML pages. Content you put elsewhere, such as an RSS feed, keeps unresolved links.
- With Astro's `experimental.incrementalBuild`, a page whose own file did not change keeps its old "Referenced in" list and link titles. Build with `astro build --force` before you publish.
- Translated documentation is not supported yet: the same ID in two languages is a duplicate.
- Not tried with adapters that run outside Node, such as Cloudflare.

## Contributing

Bug reports, ideas and pull requests are welcome, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

MIT
