import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { docnameOf, hrefOf, load, loadAll } from "./load.ts";
import type { Resolved } from "./options.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "astro-needs-"));
after(() => fs.rmSync(root, { recursive: true }));
const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), text);
};
const options: Resolved = {
  types: { REQ: { name: "requirement", label: "Requirement" } },
  docs: [{ dir: "docs", url: "/" }, { dir: "shop", url: "/examples/shop/" }],
  project: "", root, base: "/", trailingSlash: "ignore", format: "directory", features: {}, build: false,
};

test("reads the files of one documentation with Astro's slugs and a title", () => {
  write("docs/index.md", "---\ntitle: Home\n---\n\n## A {#REQ-a}");
  write("docs/Sub Folder/Über Uns.mdx", "# About *us*\n\n## B {#REQ-b}\n\n[[REQ-a]]");
  write("docs/guide/index.md", "## C {#REQ-c}\n\n[[REQ-a]]");
  write("docs/own.md", "---\nslug: /other/place/\n---\n## D {#REQ-d}\n\n[[REQ-a]]");
  write("docs/_draft.md", "## A {#REQ-a}");
  write("docs/notes.txt", "[[REQ-x]]");
  write("shop/index.md", "## A {#REQ-a}"); // same ID in another documentation
  const { needs, links } = load(options, 0, false);
  assert.deepEqual([...needs.values()].map((n) => [n.id, n.slug]), [["REQ-b", "sub-folder/über-uns"], ["REQ-c", "guide"], ["REQ-a", ""], ["REQ-d", "other/place"]]);
  assert.deepEqual(links.map((l) => l.chapterTitle), ["About us", "index", "own"]);
  assert.equal(load(options, 1, false).needs.size, 1);
});

test("a build reads once, the dev server again, and errors name the file", () => {
  write("shop/index.md", "## A {#REQ-a}");
  loadAll(options);
  write("shop/index.md", "[[REQ-gone]]");
  assert.equal(load(options, 1, true).needs.size, 1);
  assert.throws(() => load(options, 1, false), { message: 'shop/index.md: unknown need "REQ-gone"' });
  assert.throws(() => loadAll(options), { message: 'shop/index.md: unknown need "REQ-gone"' });
});

test("reads files with a BOM and Windows line ends", () => {
  write("shop/index.md", "\uFEFF---\r\ntitle: Shop\r\n---\r\n\r\n## A {#REQ-a}\r\n\r\nText.\r\n");
  const need = load(options, 1, false).needs.get("REQ-a");
  assert.deepEqual([need?.chapterTitle, need?.title, need?.body], ["Shop", "A", "Text."]);
});

test("a file that cannot be read is named", () => {
  write("shop/index.md", "---\ntitle: [\n---\n");
  assert.throws(() => load(options, 1, false), { message: /^shop\/index\.md: / });
  write("shop/index.md", "ok");
  write("shop/b.mdx", "---\ntitle: B\n---\n\n<Aside>\n");
  assert.throws(() => load(options, 1, false), { message: /^shop\/b\.mdx: / });
  fs.rmSync(path.join(root, "shop/b.mdx"));
});

test("addresses follow base, trailingSlash and build.format", () => {
  const urls = (extra: Partial<Resolved>) => {
    const href = hrefOf({ ...options, ...extra }, 1);
    return [href(""), href("a/b"), href("a", "REQ-a")];
  };
  const slash = ["/examples/shop/", "/examples/shop/a/b/", "/examples/shop/a/#REQ-a"];
  const none = ["/examples/shop", "/examples/shop/a/b", "/examples/shop/a#REQ-a"];
  assert.deepEqual(urls({}), slash);
  assert.deepEqual(urls({ trailingSlash: "always" }), slash);
  assert.deepEqual(urls({ trailingSlash: "never" }), none);
  assert.deepEqual(urls({ base: "/sub" }), slash.map((u) => `/sub${u}`));
  assert.deepEqual(urls({ base: "/sub/", trailingSlash: "never" }), none.map((u) => `/sub${u}`));
  assert.deepEqual(urls({ format: "file" }), ["/examples/shop.html", "/examples/shop/a/b.html", "/examples/shop/a.html#REQ-a"]);
  assert.deepEqual(urls({ format: "preserve" }), ["/examples/shop", "/examples/shop/a/b", "/examples/shop/a#REQ-a"]);
  assert.deepEqual(urls({ format: "preserve", trailingSlash: "always" }), slash);
  assert.equal(hrefOf({ ...options, trailingSlash: "never" }, 0)(""), "/");
  assert.equal(hrefOf(options, 0)("a", ""), "/a/#"); // a heading without letters: a place, not the page
});

test("docname is the built file without .html", () => {
  assert.deepEqual(["", "a/b"].map(docnameOf(options, 1)), ["examples/shop/index", "examples/shop/a/b/index"]);
  assert.deepEqual(["", "a/b"].map(docnameOf({ ...options, format: "file" }, 0)), ["index", "a/b"]);
  assert.deepEqual(["", "a/b"].map(docnameOf({ ...options, format: "preserve" }, 0)), ["index", "a/b"]);
  assert.deepEqual(["", "a/b"].map(docnameOf({ ...options, format: "file" }, 1)), ["examples/shop", "examples/shop/a/b"]);
  assert.deepEqual(["", "a/b"].map(docnameOf({ ...options, format: "preserve" }, 1)), ["examples/shop", "examples/shop/a/b"]);
});

test("an MDX error names the line as in the file, frontmatter included", () => {
  write("shop/c.mdx", "---\ntitle: C\nslug: c\n---\n\n## A {#REQ-a}\n\n<Aside>\n");
  try {
    assert.throws(() => load(options, 1, false), { message: /^shop\/c\.mdx: 8:1: / });
  } finally {
    fs.rmSync(path.join(root, "shop/c.mdx"));
  }
});

test("the title falls back to a heading, then the file name; an empty title counts as none", () => {
  const at = { ...options, docs: [{ dir: "titles", url: "/t/" }] };
  write("titles/a.md", '---\ntitle: ""\n---\n\n# Heading\n\n## A {#REQ-a}');
  write("titles/b.md", "## B {#REQ-b}");
  write("titles/x/index.md", "---\nslug: x/index\n---\n\n## C {#REQ-c}");
  const { needs, links } = load(at, 0, false);
  assert.deepEqual([...needs.values()].map((n) => [n.id, n.chapterTitle, n.slug]), [["REQ-a", "Heading", "a"], ["REQ-b", "b", "b"], ["REQ-c", "index", "x/index"]]);
  assert.equal(links.length, 0);
});

test("the title lookup leaves a misplaced ID to the build", () => {
  const at = { ...options, docs: [{ dir: "bad", url: "/bad/" }] };
  write("bad/d.mdx", "# H\n\nText {#REQ-a}");
  assert.throws(() => load(at, 0, false), { message: /^bad\/d\.mdx: .*\{#REQ-a\} defines nothing here, write \[\[REQ-a\]\] to link to it/ });
});

test("skips dot files and dot folders, also in the documentation folder, and folders named like a file", () => {
  const at = { ...options, docs: [{ dir: "hid/.site", url: "/h/" }] };
  write("hid/.site/a.md", "## A {#REQ-a}");
  write("hid/.site/.trash/b.md", "## B {#REQ-b}");
  write("hid/.site/.#c.md", "## C {#REQ-c}");
  fs.mkdirSync(path.join(root, "hid/.site/x.md"), { recursive: true });
  assert.deepEqual([...load(at, 0, false).needs.keys()], ["REQ-a"]);
});

test("the home page has no trailing slash with trailingSlash never and a base, in every format", () => {
  for (const format of ["directory", "file", "preserve"] as const) {
    for (const base of ["/sub", "/sub/"]) {
      const home = (trailingSlash: Resolved["trailingSlash"]) => hrefOf({ ...options, base, format, trailingSlash }, 0);
      assert.equal(home("never")(""), "/sub", `${format} ${base}`);
      assert.equal(home("never")("", "REQ-a"), "/sub#REQ-a", `${format} ${base}`);
      assert.equal(home("ignore")(""), "/sub/", `${format} ${base}`);
      assert.equal(home("always")(""), "/sub/", `${format} ${base}`);
    }
    for (const trailingSlash of ["never", "ignore", "always"] as const) assert.equal(hrefOf({ ...options, format, trailingSlash }, 0)(""), "/", `${format} ${trailingSlash}`);
  }
});

test("a build fails if the place of a type exists in no documentation", () => {
  const at = (file: string, section: string): Resolved => ({
    ...options,
    docs: [{ dir: "one", url: "/" }, { dir: "two", url: "/two/" }],
    types: { ...options.types, R: { name: "risk", rowTitle: "Risk", definedIn: { file, section } } },
  });
  write("one/a.md", "## A {#REQ-a}\n\n[[R-001]]"); // the unknown link is not the cause and is not named
  write("one/risks.md", "## Risk list\n\n| ID | Risk |\n|---|---|\n| R-001 | x |");
  write("two/other.md", "## Risks");
  assert.throws(() => loadAll(at("risks.md", "Risks")), { message: 'astro-needs: types.R.definedIn: there is no section "## Risks" in one/risks.md' });
  assert.throws(() => loadAll(at("risk.md", "Risks")), { message: 'astro-needs: types.R.definedIn: there is no file "risk.md" in one or two' });
  loadAll(at("risks.md", "Risk list"));
  write("one/a.md", "text");
  loadAll(at("other.md", "Risks")); // empty, and only in one of them: fine
});
