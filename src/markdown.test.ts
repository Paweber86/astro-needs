import assert from "node:assert/strict";
import { test } from "node:test";
import { satteri, type SatteriFeatures } from "@astrojs/markdown-satteri";
import { readBlocks } from "./markdown.ts";

test("reads headings with explicit IDs and anchors like Astro's", () => {
  assert.deepEqual(readBlocks("## Notes\n\n## Notes\n\n### Use *a* queue {#X-1}"), [
    { type: "heading", depth: 2, text: "Notes", id: undefined, anchor: "notes", refs: [] },
    { type: "heading", depth: 2, text: "Notes", id: undefined, anchor: "notes-1", refs: [] },
    { type: "heading", depth: 3, text: "Use a queue", id: "X-1", anchor: "X-1", refs: [] },
  ]);
});

test("reads tables cell by cell; references know their row", () => {
  const [table] = readBlocks("| ID | Text |\n|---|---|\n| A-1 | see [[B-2]] |\n| **A-2** | [x](y) |");
  assert.ok(table.type === "table");
  assert.deepEqual(table.header, ["ID", "Text"]);
  assert.deepEqual(table.rows.map((r) => r.cells), [
    [{ text: "A-1", plain: true, link: false }, { text: "see B-2", plain: false, link: true }],
    [{ text: "A-2", plain: false, link: false }, { text: "x", plain: false, link: true }],
  ]);
  assert.deepEqual(table.refs.map((r) => r.target), ["B-2"]);
  assert.equal(typeof table.refs[0].row, "number");
  assert.deepEqual(table.rows.map((r) => r.refs.length), [1, 0]);
});

test("finds references in text, but not in code or ordinary links", () => {
  assert.deepEqual(readBlocks("See [[A-1]], `[[A-2]]` and [x](A-3).\n\n- [[A-4]]"), [
    { type: "text", paragraph: "See A-1, [[A-2]] and x.", refs: [{ target: "A-1" }] },
    { type: "text", items: [{ text: "A-4", refs: [{ target: "A-4" }], nested: [] }], refs: [{ target: "A-4" }] },
  ]);
});

test("reads list items without their nested lists, with or without blank lines", () => {
  for (const gap of ["\n", "\n\n"]) {
    const [list] = readBlocks(`- Status: *old*${gap}- By: [[A-1]]\n  - nested [[A-2]]`);
    assert.ok(list.type === "text");
    assert.deepEqual(list.items, [
      { text: "Status: old", refs: [], nested: [] },
      { text: "By: A-1", refs: [{ target: "A-1" }], nested: [{ target: "A-2" }] },
    ]);
  }
});

test("names every {#ID} that stayed text, but none in code or at the end of a heading", () => {
  const literals = (source: string) => readBlocks(source).map((b) => b.literals);
  assert.deepEqual(literals("### A {#X-1}\n\n### A {#X-1} b\n\na {#X-1} *b {#X-2}*\n\n- a\n  - {#X-1}\n\n`{#X-1}`"), [undefined, ["X-1"], ["X-1", "X-2"], ["X-1"], undefined]);
});

test("reads MDX: references in components count, code in braces does not", () => {
  const source = 'import { Aside } from "x";\n\n## Use a cache {#X-1}\n\n<Aside>Serves [[X-2]].</Aside>\n\n<Aside>\n\n- [[X-3]]\n\n</Aside>\n\n{"[[X-4]] {#X-5}"}';
  const blocks = readBlocks(source, { mdx: true });
  assert.deepEqual(blocks.flatMap((b) => (b.type === "heading" ? [b.id] : [])), ["X-1"]);
  assert.deepEqual(blocks.flatMap((b) => b.refs.map((r) => r.target)), ["X-2", "X-3"]);
  assert.deepEqual(blocks.flatMap((b) => b.literals ?? []), []);
});

test("MDX expressions are not heading text", () => {
  const [heading] = readBlocks("## S {/* c */}", { mdx: true });
  assert.deepEqual(heading?.type === "heading" ? [heading.text, heading.anchor] : [], ["S", "s--c-"]); // Astro makes the anchor with the comment
});

test("nested headings give their explicit IDs and take their anchors first", () => {
  const blocks = readBlocks("- ### T {#REQ-a}\n\n> ### T\n\n## T");
  assert.deepEqual(blocks.map((b) => b.nested), [["REQ-a"], undefined, undefined]);
  assert.deepEqual(blocks.flatMap((b) => (b.type === "heading" ? [b.anchor] : [])), ["t-1"]);
});

test("MDX: nested headings take their anchors first, like Astro", () => {
  const blocks = readBlocks("<Aside>\n\n## Notes\n\n</Aside>\n\n## Notes", { mdx: true });
  assert.deepEqual(blocks.flatMap((b) => (b.type === "heading" ? [b.anchor] : [])), ["notes-1"]);
});

test("MDX: only comments leave the heading text, other expressions keep their value", () => {
  const [version] = readBlocks('## Version {"2"}', { mdx: true });
  assert.deepEqual(version?.type === "heading" ? [version.anchor] : [], ["version-2"]);
});

test("with directives a box is one block: its tables are no tables, its headings are nested, its references count", () => {
  const source = "## S\n\n:::note[See [[A-1]]]\n### T {#REQ-a}\n\n| ID |\n|---|\n| [[A-2]] |\n:::\n\nafter";
  const blocks = readBlocks(source, { features: { directive: true } });
  assert.deepEqual(blocks.map((b) => b.type), ["heading", "text", "text"]);
  assert.deepEqual(blocks[1].nested, ["REQ-a"]);
  assert.deepEqual(blocks[1].refs.map((r) => r.target), ["A-1", "A-2"]);
  assert.deepEqual(readBlocks(source).map((b) => b.type), ["heading", "text", "heading", "table", "text"]);
});

test("with directives, text such as key:value stays as written, as Starlight restores it", () => {
  for (const mdx of [false, true]) {
    const [heading] = readBlocks("## ::this[x] and Über key:value", { mdx, features: { directive: true } });
    assert.ok(heading.type === "heading");
    assert.equal(heading.text, "::this[x] and Über key:value", `mdx ${mdx}`);
  }
});

test("anchors come from the text as the site shows it, titles from the text as written", () => {
  const read = (source: string, smartPunctuation: SatteriFeatures["smartPunctuation"], { mdx = false, directive = false } = {}) =>
    readBlocks(source, { mdx, features: { smartPunctuation, directive } }).flatMap((b) => (b.type === "heading" ? [[b.text, b.anchor]] : []));
  const anchors = (source: string) => read(source, true).map(([, anchor]) => anchor);
  const cache = `Cache -- why it's "good"...`;
  assert.deepEqual(read(`## ${cache}`, true), [[cache, "cache--why-its-good"]]);
  assert.deepEqual(read(`## ${cache}`, false), [[cache, "cache----why-its-good"]]);
  assert.deepEqual(read(`## ${cache}`, { dashes: false }), [[cache, "cache----why-its-good"]]);
  assert.deepEqual(read(`## ${cache}`, { quotes: false }), [[cache, "cache--why-its-good"]]);
  assert.deepEqual(anchors("## 2020--2024\n\n## a --- b\n\n## 'x' \"y\"..."), ["20202024", "a--b", "x-y"]);
  // Code keeps its dashes; a repeated anchor counts on, also after a heading in a quote.
  assert.deepEqual(anchors("## `x --y`\n\n> ## a -- b\n\n## a -- b\n\n## c -- d {#own}"), ["x---y", "a--b-1", "own"]);
  assert.deepEqual(read("## a -- b", true, { mdx: true }), [["a -- b", "a--b"]]);
  assert.deepEqual(read("## Über k:v[a -- b]", true, { directive: true }), [["Über k:v[a -- b]", "über-kva--b"]]);
});

test("a link with its own text in a table: the backslash before | is not part of the target", () => {
  for (const mdx of [false, true]) {
    const [table] = readBlocks("| A | B |\n|---|---|\n| [[ADR-001\\|the cache]] | x |", { mdx });
    assert.ok(table.type === "table");
    assert.deepEqual(table.refs.map((r) => r.target), ["ADR-001"], `mdx ${mdx}`);
    assert.deepEqual(table.rows[0].cells.map((c) => c.text), ["the cache", "x"]);
  }
});

test("anchors are the ids Astro renders", async () => {
  const sources = [
    "## Press <kbd>Ctrl</kbd>\n\n## Press Ctrl",
    "## Foo[^1]\n\n## Foo\n\n[^1]: note",
    "## ![logo](a.png) Name\n\n## Line  two `a--b` -- \"c\"...",
    "- ## In a list\n\n> ## Quote\n\n## Quote\n\n## In a list",
    "## About frontmatter.title and [a link](x) or [[REQ-a|text]]",
    "Setext *title*\n===\n\n## 日本 Über & <b>x</b>\n\n## \n\n## ??",
    "## key:value[a -- b]{c=d} at 12:30\n\n## key:value",
    "## x^2^ $a--b$",
  ];
  for (const features of [{}, { directive: true }, { smartPunctuation: false }, { gfm: false }, { math: true, superscript: true }] as SatteriFeatures[]) {
    const all = { ...features, headingAttributes: true, wikilinks: true };
    const renderer = await satteri({ features: all }).createRenderer({});
    for (const source of sources) {
      const { metadata } = await renderer.render(source);
      const ours = readBlocks(source, { features: { gfm: true, smartPunctuation: true, ...features } }).flatMap((b) => (b.type === "heading" ? [b.anchor] : []));
      const slugs = metadata.headings.map((h) => h.slug).filter((slug) => slug !== "footnote-label");
      // Headings in lists and quotes are only on Astro's side.
      assert.deepEqual(ours, source.startsWith("- ") ? slugs.slice(2) : slugs, `${source} ${JSON.stringify(features)}`);
    }
  }
});

test("MDX: a heading can show a value of the frontmatter", () => {
  const [heading] = readBlocks("## About {frontmatter.title}", { mdx: true, frontmatter: { title: "My page" } });
  assert.equal(heading.type === "heading" && heading.anchor, "about-my-page");
});

test("titles and paragraphs have no HTML tags, and a line break is a space", () => {
  const [heading, text] = readBlocks("### Press <kbd>Ctrl</kbd> {#X-1}\n\nline one  \nline two<br>three<!-- c -->");
  assert.equal(heading.type === "heading" && heading.text, "Press Ctrl");
  assert.equal(text.type === "text" && text.paragraph, "line one line two three");
});

test("reads a file with the features of the site", () => {
  const table = "| A |\n|---|\n| [[X-1]] |";
  assert.deepEqual(readBlocks(table, { features: { gfm: false } }).map((b) => b.type), ["text"]);
  const formula = "$$\n[[X-1]]\n$$";
  assert.deepEqual(readBlocks(formula, { features: { math: true } }).flatMap((b) => b.refs), []);
  assert.deepEqual(readBlocks(formula).flatMap((b) => b.refs), [{ target: "X-1" }]);
});

test("names a {word} that is lost at the end of a heading", () => {
  const lost = (source: string, mdx = false) => readBlocks(source, { mdx }).map((b) => b.lost).filter((x) => x !== undefined);
  for (const [source, text] of [["## GET /users/{id}", "{id}"], ["## {name}", "{name}"], ["X {a.b}\n---", "{a.b}"], ["> ## Hi { name }", "{ name }"]]) assert.deepEqual(lost(source), [text], source);
  for (const source of ["## A {#X-1}", "## A {#X-1 hidden}", "## A {.big}", "## A {lang=de}", "## A \\{id\\}", "## `GET {id}`", "## {id} b", "Text {id}"]) assert.deepEqual(lost(source), [], source);
  assert.deepEqual(lost("## GET /users/{id}", true), []); // an expression there
});
