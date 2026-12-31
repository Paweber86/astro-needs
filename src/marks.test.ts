import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { hastToHtml, markdownToHtml, mdxToHast } from "satteri";
import { resolveMarks } from "./html.ts";
import { marks } from "./marks.ts";
import type { Resolved } from "./options.ts";
import { buildRegistry } from "./registry.ts";

const root = path.resolve("/site");
const options: Resolved = {
  types: {
    QG: { name: "goal", label: "Quality goal", refStyle: "name" },
    ADR: { name: "decision", label: "Decision" },
    R: { name: "risk", label: "Risk", rowTitle: "Risk", definedIn: { file: "risks.md", section: "What's risky" } },
  },
  docs: [{ dir: "docs", url: "/" }, { dir: "shop", url: "/shop/" }],
  project: "", root, base: "/", trailingSlash: "ignore", format: "directory", features: {}, build: false,
};
// Features as Starlight turns them on: directives make boxes (":::note") that hold tables.
const DIRECTIVES = { gfm: true, headingAttributes: true, wikilinks: true, smartPunctuation: true, directive: true };
const render = async (source: string, file = "docs/a.md", opts: Resolved = options, features: Partial<typeof DIRECTIVES> = {}) => {
  const { html } = await markdownToHtml(source, {
    features: { gfm: true, headingAttributes: true, wikilinks: true, smartPunctuation: true, ...features },
    fileURL: pathToFileURL(path.join(root, file)),
    hastPlugins: [marks(opts)],
  });
  return html.trim();
};
const renderMdx = async (source: string, file: string, opts: Resolved) =>
  hastToHtml(await mdxToHast(source, {
    features: { gfm: true, headingAttributes: true, wikilinks: true },
    fileURL: pathToFileURL(path.join(root, file)),
    hastPlugins: [marks(opts)],
  })).trim();
// The same types with the risks in an MDX file.
const mdxOptions: Resolved = { ...options, types: { ...options.types, R: { ...options.types.R, definedIn: { file: "risks.mdx", section: "What's risky" } } } };
const refs = (id: string, doc = 0) => `<needs-refs data-doc="${doc}" data-id="${id}"></needs-refs>`;

test("marks wikilinks with their documentation, also in tables, but no other links", async () => {
  assert.equal(await render("é😀 [[ADR-1]] [[ADR-1|why]] [x](https://a.b) [y](ADR-1)", "shop/a.md"),
    '<p>é😀 <a href="ADR-1" data-need-doc="1">ADR-1</a> <a href="ADR-1" data-need-doc="1">why</a> <a href="https://a.b">x</a> <a href="ADR-1">y</a></p>');
  assert.match(await render("| A |\n|---|\n| [[ADR-1]] |"), /<td><a href="ADR-1" data-need-doc="0">/);
});

test("a link with its own text in a table loses the backslash before |", async () => {
  const table = "| A |\n|---|\n| [[ADR-1\\|the *cache*]] |";
  const link = /<td><a href="ADR-1" data-need-doc="0">the <em>cache<\/em><\/a><\/td>/;
  assert.match(await render(table), link);
  assert.match(await renderMdx(table, "docs/a.mdx", options), link);
});

test("marks need headings and leaves a place for backlinks after the content", async () => {
  const html = await render("### Cache {#ADR-1}\n\ntext\n\n#### Detail\n\nmore\n\n### Fast {#QG-fast}\n\n## Next");
  assert.match(html, /<h3 id="ADR-1" class="need">Cache<\/h3>/);
  assert.match(html, /<h3 id="QG-fast" class="need is-name" title="QG-fast">Fast<\/h3>/);
  assert.match(html, new RegExp(`<p>more</p>\\s*${refs("ADR-1")}\\s*<h3 id="QG-fast"`));
  assert.match(html, new RegExp(`Fast</h3>\\s*${refs("QG-fast")}\\s*<h2`));
});

// The README promises this HTML ("Change the HTML"): a change here is a breaking change.
test("a project can build on the HTML of a need and move the place of its backlinks", async () => {
  const source = "### Cache {#ADR-1}\n\ntext\n\n#### Size {#ADR-2}\n\nSee [[ADR-1]].\n\n## What's risky\n\n| ID | Risk |\n|---|---|\n| R-001 | Outage |";
  const html = await render(source, "docs/risks.md");
  assert.match(html, /<tr id="R-001">/);
  // The place of the inner need comes first, so only `data-id` finds the right one.
  const place = /<needs-refs [^>]*data-id="ADR-1"[^>]*><\/needs-refs>/.exec(html)![0];
  const moved = html.replace(place, "").replace(/<h3 id="ADR-1" class="need">.*?<\/h3>/, (heading) => `<header>${heading}${place}</header>`);
  const reg = buildRegistry([{ slug: "risks", title: "Risks", source, path: "risks.md", file: "docs/risks.md" }], options.types);
  const page = resolveMarks(moved, () => ({ reg, href: (slug, anchor) => `/${slug}/#${anchor}` }));
  assert.match(page, /<header><h3 id="ADR-1" class="need">Cache<\/h3><details class="need-refs">[\s\S]*?Referenced in 1 place<[\s\S]*?<\/details><\/header>/);
  assert.doesNotMatch(page, /needs-refs/); // nothing links to ADR-2, so its place is gone
});

test("the author's own attributes may stand before the ID and the class of a need", async () => {
  assert.match(await render("### Cache {.big #ADR-1}"), /<h3 class="need big" id="ADR-1">/);
  assert.match(await render("### Cache {#ADR-1 title=x}"), /<h3 id="ADR-1" title="x" class="need">/);
});

test("keeps the author's own classes on a heading", async () => {
  assert.match(await render("### Cache {#ADR-1 .big}"), /<h3 id="ADR-1" class="need big">/);
});

test("needs inside needs keep their own backlinks, the inner ones first", async () => {
  const html = await render("## Outer {#ADR-1}\n\n### Inner {#ADR-2}\n\ntext");
  assert.match(html, new RegExp(`<p>text</p>\\s*${refs("ADR-2")}\\s*${refs("ADR-1")}$`));
});

test("a table row in the right section becomes a link target with a badge", async () => {
  const table = "| ID | Risk |\n|---|---|\n| R-001 | Outage |";
  const html = await render(`## What's risky\n\n${table}\n\n## Other\n\n${table}`, "docs/risks.md");
  assert.equal(html.match(/<tr id="R-001">\s*<td><span class="need-id">R-001<\/span><\/td>/g)?.length, 1);
  assert.equal(html.match(/<td>R-001<\/td>/g)?.length, 1);
  assert.doesNotMatch(await render(`## What's risky\n\n${table}`), /need-id/); // another file
});

test("a table in a box is no need table where directives make boxes", async () => {
  const table = (id: string) => `| ID | Risk |\n|---|---|\n| ${id} | Outage |`;
  const source = `## What's risky\n\n:::note\n${table("R-002")}\n:::\n\n${table("R-001")}`;
  const html = await render(source, "docs/risks.md", { ...options, features: { directive: true } }, { directive: true });
  assert.match(html, /<tr id="R-001">/);
  assert.doesNotMatch(html, /id="R-002"/); // no plugin draws boxes here, so their content is not on the page
});

test("a level-1 heading ends the section, so its table rows are not defined", async () => {
  const table = "| ID | Risk |\n|---|---|\n| R-001 | Outage |";
  assert.doesNotMatch(await render(`## What's risky\n\n# Appendix\n\n${table}`, "docs/risks.md"), /need-id/);
});

test("a table is defined as the registry reads its section", async () => {
  const table = "| ID | Risk |\n|---|---|\n| R-001 | Outage |";
  // MDX comments are not heading text; the footnote mark is not either: both read as the registry reads them.
  assert.match(await renderMdx(`## What's risky {/* c */}\n\n${table}`, "docs/risks.mdx", mdxOptions), /<tr id="R-001">/);
  const footnote = `## What's risky[^1]\n\n${table}\n\n[^1]: n`;
  assert.match(await render(footnote, "docs/risks.md"), /<tr id="R-001">/);
  const registry = buildRegistry([{ slug: "risks", title: "Risks", source: footnote, path: "risks.md", file: "docs/risks.md" }], options.types);
  assert.ok(registry.needs.has("R-001"));
  // A question mark makes another heading: the row is defined nowhere, and the registry agrees.
  const question = `## What's risky?\n\n${table}`;
  assert.doesNotMatch(await render(question, "docs/risks.md"), /need-id/);
  const other = buildRegistry([{ slug: "risks", title: "Risks", source: question, path: "risks.md", file: "docs/risks.md" }], options.types);
  assert.ok(!other.needs.has("R-001"));
});

test("frontmatter and tables outside the top level do not shift the count", async () => {
  const table = "| ID | Risk |\n|---|---|\n| R-001 | Outage |";
  assert.match(await render(`---\ntitle: Risks\n---\n\n## What's risky\n\n${table}`, "docs/risks.md"), /<tr id="R-001">/);
  // The frontmatter is no heading: its closing "---" does not make "title: Risks" a section above the table.
  const titled = { ...options, types: { ...options.types, R: { ...options.types.R, definedIn: { file: "risks.md", section: "title: Risks" } } } };
  assert.doesNotMatch(await render(`---\ntitle: Risks\n---\n\n${table}`, "docs/risks.md", titled), /need-id/);
  const html = await render(`## What's risky\n\n<table><tr><td>x</td></tr></table>\n\n- item\n\n  | a |\n  |---|\n  | b |\n\n${table}`, "docs/risks.md");
  assert.equal(html.match(/<tr id="R-001">/g)?.length, 1);
});

test("the references of a need at the end of a file come before the footnotes", async () => {
  assert.match(await render("### A {#ADR-1}\n\ntext[^1]\n\n[^1]: note"), new RegExp(`${refs("ADR-1")}\\s*<section data-footnotes`));
});

test("links and need headings in MDX, also inside a component", async () => {
  // hastToHtml leaves out what is inside a component, so the links are read from the tree.
  const tree = await mdxToHast("### Cache {#ADR-1}\n\n<Note>\n\n[[ADR-1|why]] [no need](ADR-1)\n\n</Note>\n", {
    features: { gfm: true, headingAttributes: true, wikilinks: true },
    fileURL: pathToFileURL(path.join(root, "docs/a.mdx")),
    hastPlugins: [marks(options)],
  });
  assert.match(hastToHtml(tree), /<h3 id="ADR-1" class="need">Cache<\/h3>/);
  const linksIn = (node: { tagName?: string; properties?: Record<string, unknown>; children?: unknown[] }): unknown[] =>
    node.tagName === "a" ? [node.properties] : ((node.children ?? []) as typeof node[]).flatMap(linksIn);
  assert.deepEqual(linksIn(tree as Parameters<typeof linksIn>[0]), [{ href: "ADR-1", "data-need-doc": "0" }, { href: "ADR-1" }]);
});

test("tables in a directive box do not shift the rows of the tables after them", async () => {
  const table = "| ID | Risk |\n|---|---|\n| R-001 | Outage |";
  // (a) the box is in another section, the table after it is the one that defines R-001
  const a = `## Other\n\n:::note\n\n| ID | Risk |\n|---|---|\n| R-009 | Other |\n\n:::\n\n## What's risky\n\n${table}`;
  assert.match(await render(a, "docs/risks.md", options, DIRECTIVES), /<tr id="R-001">/);
  // (b) the box is in the risks section: the page shows R-009 in the box, which the registry defines (left as it is), but R-001 after "## Other" is not defined
  const b = `## What's risky\n\n:::note\n\n| ID | Risk |\n|---|---|\n| R-009 | Other |\n\n:::\n\n## Other\n\n${table}`;
  assert.doesNotMatch(await render(b, "docs/risks.md", options, DIRECTIVES), /<tr id="R-001">/);
});

test("MDX: a table after a component keeps its row", async () => {
  const table = "| ID | Risk |\n|---|---|\n| R-001 | Outage |";
  const mdx = `## Other\n\n<Note>\n\n| ID | Risk |\n|---|---|\n| R-009 | Other |\n\n</Note>\n\n## What's risky\n\n${table}`;
  assert.match(await renderMdx(mdx, "docs/risks.mdx", mdxOptions), /<tr id="R-001">/);
});

test("CRLF line ends and non-ASCII text above the table do not move the row", async () => {
  const source = "# Titel mit Ümlaut ß 日本\r\n\r\nText mit é und „Anführung“.\r\n\r\n## What's risky\r\n\r\n| ID | Risk |\r\n|---|---|\r\n| R-001 | Outage |\r\n";
  assert.match(await render(source, "docs/risks.md"), /<tr id="R-001">/);
});

test("files outside docs stay as they are", async () => {
  assert.doesNotMatch(await render("### Cache {#ADR-1}\n\n[[ADR-1]]", "blog/a.md"), /need/);
});
