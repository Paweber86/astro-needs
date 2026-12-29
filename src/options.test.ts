import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { locate, resolveOptions, type NeedsOptions } from "./options.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "astro-needs-"));
for (const dir of ["src/content/docs/sub", "examples/shop"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
after(() => fs.rmSync(root, { recursive: true }));

const REQ = { name: "requirement", label: "Requirement" };

test("fills in the defaults", () => {
  assert.deepEqual(resolveOptions({ types: { REQ } }, root), { types: { REQ }, docs: [{ dir: "src/content/docs", url: "/" }], project: "" });
});

test("tidies folders and addresses", () => {
  const { docs, types } = resolveOptions(
    { types: { REQ: { ...REQ, definedIn: { file: "./a.md", section: "S" } } }, docs: [{ dir: "./examples/shop/", url: "/shop" }] },
    root,
  );
  assert.deepEqual(docs, [{ dir: "examples/shop", url: "/shop/" }]);
  assert.equal(types.REQ.definedIn?.file, "a.md");
});

test("without types nothing is checked on disk", () => {
  assert.deepEqual(resolveOptions({}, path.join(root, "nowhere")).types, {});
  assert.deepEqual(resolveOptions({ types: {} }, path.join(root, "nowhere")).types, {});
});

test("every wrong option is named", () => {
  const fails = (options: object, message: string) => assert.throws(() => resolveOptions(options as NeedsOptions, root), { message: `astro-needs: ${message}` });
  const type = (extra: object, message: string) => fails({ types: { REQ: { ...REQ, ...extra } } }, message);
  fails({ dir: "x" }, 'options: unknown option "dir", use types, docs, project');
  fails({ types: { req: REQ } }, 'types.req: a prefix has capital letters and digits only, e.g. "REQ"');
  fails({ types: { REQ: { label: "x" } } }, 'types.REQ: "name" is missing');
  type({ label: 5 }, 'types.REQ: "label" is a text');
  type({ chapter: "x" }, 'types.REQ: unknown option "chapter", use name, label, definedIn, idStyle, refStyle, rowTitle, fields');
  type({ idStyle: "uuid" }, 'types.REQ.idStyle: use "slug" or "number"');
  type({ refStyle: "title" }, 'types.REQ.refStyle: use "id" or "name"');
  type({ rowTitle: "Title" }, 'types.REQ: "rowTitle" needs "definedIn", because a table row does not say which type it is');
  type({ definedIn: { file: "decisions", section: "Log" } }, 'types.REQ.definedIn: "file" is a Markdown file relative to "dir", e.g. "decisions.md"');
  type({ definedIn: { file: "decisions.md" } }, 'types.REQ.definedIn: "section" is missing');
  type({ definedIn: { file: "a.md", section: "S", chapter: "x" } }, 'types.REQ.definedIn: unknown option "chapter", use file, section');
  type({ fields: { Status: {} } }, 'types.REQ.fields.Status: write the name in lower case, with "_" for spaces');
  type({ fields: { status: { value: [] } } }, 'types.REQ.fields.status: unknown option "value", use values, link, required, when');
  type({ fields: { by: { link: "ADR" } } }, 'types.REQ.fields.by.link: there is no type "ADR"');
  type({ fields: { by: { when: { field: "status", value: "x" } } } }, 'types.REQ.fields.by.when: there is no field "status"');
  const docs = (list: object[], message: string) => fails({ types: { REQ }, docs: list }, message);
  docs([], '"docs" is empty, add { dir, url }');
  docs([{ url: "/" }], 'docs[0]: "dir" is missing');
  docs([{ dir: "examples/shop", url: "shop" }], 'docs[0]: "url" must start with "/", e.g. "/docs/"');
  docs([{ dir: "examples/shop", url: "/", base: "/" }], 'docs[0]: unknown option "base", use dir, url');
  docs([{ dir: "docs", url: "/" }], 'docs[0]: there is no folder "docs", set docs: [{ dir, url }]');
  docs([{ dir: "examples/shop", url: "/" }, { dir: "./examples/shop", url: "/b/" }], 'docs[1]: "examples/shop" is listed twice');
  docs(
    [{ dir: "src/content/docs", url: "/" }, { dir: "src/content/docs/sub", url: "/sub/" }],
    'docs[1]: "src/content/docs/sub" and "src/content/docs" contain each other, but each file belongs to one documentation',
  );
});

test("finds the documentation of a file", () => {
  const options = { root, docs: [{ dir: "src/content/docs", url: "/" }, { dir: "examples/shop", url: "/shop/" }] };
  const at = (file: string) => locate(options, path.join(root, file));
  assert.deepEqual(at("src/content/docs/sub/a.md"), { doc: 0, path: "sub/a.md" });
  assert.deepEqual(at("examples/shop/b.mdx"), { doc: 1, path: "b.mdx" });
  for (const file of ["examples/shop-2/b.md", "README.md", "examples/shop/_draft.md", "examples/shop/_parts/b.md", "examples/shop/b.txt", "examples/shop/.trash/b.md", "examples/shop/.#b.md"]) assert.equal(at(file), undefined, file);
  assert.deepEqual(locate({ root, docs: [{ dir: ".hidden/site", url: "/" }] }, path.join(root, ".hidden/site/c.md")), { doc: 0, path: "c.md" });
});

test("wrong shapes and value types are named", () => {
  const fails = (options: object, message: string) => assert.throws(() => resolveOptions(options as NeedsOptions, root), { message: `astro-needs: ${message}` });
  const type = (extra: object, message: string) => fails({ types: { REQ: { ...REQ, ...extra } } }, message);
  const TYPE_SHAPE = "types.REQ: use { name, label, definedIn, idStyle, refStyle, rowTitle, fields }";
  fails({ types: [] }, 'types: use { PREFIX: { name } }');
  fails({ types: "REQ" }, 'types: use { PREFIX: { name } }');
  fails({ types: { REQ: null } }, TYPE_SHAPE);
  fails({ types: { REQ: "Requirement" } }, TYPE_SHAPE);
  fails({ project: 7 }, 'options: "project" is a text');
  type({ name: 5 }, 'types.REQ: "name" is a text');
  type({ rowTitle: 5, definedIn: { file: "a.md", section: "S" } }, 'types.REQ: "rowTitle" is a text');
  type({ fields: "status" }, "types.REQ.fields: use { name: { … } }");
  type({ fields: { a: null } }, "types.REQ.fields.a: use { values, link, required, when }");
  type({ fields: { status: { values: [] } } }, 'types.REQ.fields.status.values: use a list of texts, e.g. ["open", "closed"]');
  type({ fields: { status: { values: "open" } } }, 'types.REQ.fields.status.values: use a list of texts, e.g. ["open", "closed"]');
  type({ fields: { status: { values: [1] } } }, 'types.REQ.fields.status.values: use a list of texts, e.g. ["open", "closed"]');
  type({ fields: { by: { when: "status" } } }, "types.REQ.fields.by.when: use { field, value }");
  type({ fields: { status: { values: ["open"] }, by: { when: { field: "status" } } } }, 'types.REQ.fields.by.when: "value" is missing');
  type({ fields: { status: { values: ["open"] }, by: { when: { field: "status", value: 1 } } } }, 'types.REQ.fields.by.when: "value" is a text');
  type({ fields: { by: { link: "toString" } } }, 'types.REQ.fields.by.link: there is no type "toString"');
  type({ fields: { by: { when: { field: "toString", value: "x" } } } }, 'types.REQ.fields.by.when: there is no field "toString"');
  type({ definedIn: { file: ["a.md"], section: "S" } }, 'types.REQ.definedIn: "file" is a text');
  type({ definedIn: { file: "/abs/a.md", section: "S" } }, 'types.REQ.definedIn: "file" is a Markdown file relative to "dir", e.g. "decisions.md"');
  type({ definedIn: { file: "../a.md", section: "S" } }, 'types.REQ.definedIn: "file" is a Markdown file relative to "dir", e.g. "decisions.md"');
  fails({ types: { REQ }, docs: { dir: "src/content/docs", url: "/" } }, 'docs: use a list, e.g. [{ dir: "src/content/docs", url: "/" }]');
  fails({ types: { REQ }, docs: "src" }, 'docs: use a list, e.g. [{ dir: "src/content/docs", url: "/" }]');
  fails({ types: { REQ }, docs: [null] }, "docs[0]: use { dir, url }");
  fails({ types: { REQ }, docs: ["src"] }, "docs[0]: use { dir, url }");
  fails({ types: { REQ }, docs: [{ dir: "examples/shop", url: 1 }] }, 'docs[0]: "url" is a text');
  fails({ types: { REQ }, docs: [{ dir: 3, url: "/" }] }, 'docs[0]: "dir" is a text');
});

test("values and when values are trimmed and keep their case", () => {
  const options = { types: { REQ: { ...REQ, fields: { status: { values: [" Accepted "] }, by: { when: { field: "status", value: " accepted " } } } } } };
  const { types } = resolveOptions(options, root);
  assert.deepEqual(types.REQ.fields?.status?.values, ["Accepted"]);
  assert.deepEqual(types.REQ.fields?.by?.when, { field: "status", value: "accepted" });
  assert.deepEqual(options.types.REQ.fields.status.values, [" Accepted "]);
});

test("compares folders by their resolved paths", () => {
  const docs = (list: object[]) => resolveOptions({ types: { REQ }, docs: list as NeedsOptions["docs"] }, root);
  assert.throws(() => docs([{ dir: "src", url: "/" }, { dir: ".", url: "/b/" }]), { message: 'astro-needs: docs[1]: "." and "src" contain each other, but each file belongs to one documentation' });
  assert.throws(() => docs([{ dir: ".", url: "/" }, { dir: "src", url: "/b/" }]), { message: 'astro-needs: docs[1]: "src" and "." contain each other, but each file belongs to one documentation' });
  assert.throws(() => docs([{ dir: "examples/shop", url: "/" }, { dir: path.join(root, "examples/shop"), url: "/b/" }]), /docs\[1\]: .* is listed twice$/);
});

test("folder names differ in case only on Windows", { skip: process.platform !== "win32" }, () => {
  assert.throws(() => resolveOptions({ types: { REQ }, docs: [{ dir: "src", url: "/" }, { dir: "SRC", url: "/b/" }] }, root), { message: 'astro-needs: docs[1]: "SRC" is listed twice' });
});

test("null is a wrong value like any other", () => {
  const fails = (options: object, message: RegExp) => assert.throws(() => resolveOptions(options as unknown as NeedsOptions, root), { message });
  fails({ types: null }, /^astro-needs: types: use/);
  fails({ types: { REQ }, docs: null }, /^astro-needs: docs: use a list/);
  fails({ project: null }, /"project" is a text$/);
  for (const key of ["label", "definedIn", "idStyle", "refStyle", "rowTitle", "fields"]) fails({ types: { REQ: { ...REQ, [key]: null } } }, new RegExp(key));
  for (const key of ["values", "link", "required", "when"]) fails({ types: { REQ: { ...REQ, fields: { a: { [key]: null } } } } }, new RegExp(key));
});

test("field options that contradict each other are named", () => {
  const fails = (fields: object, message: string) => assert.throws(() => resolveOptions({ types: { REQ: { ...REQ, fields } } } as NeedsOptions, root), { message: `astro-needs: types.REQ.fields.${message}` });
  const status = { values: ["Accepted", "superseded"] };
  fails({ status, by: { when: { field: "status", value: "superceded" } } }, 'by.when: "status" is never "superceded", use "Accepted" or "superseded"');
  fails({ status, by: { required: true, when: { field: "status", value: "superseded" } } }, 'by: use "required" or "when", not both');
  fails({ by: { link: "REQ", values: ["REQ-a"] } }, 'by: use "link" or "values", not both');
  resolveOptions({ types: { REQ: { ...REQ, fields: { status, by: { required: false, when: { field: "status", value: " accepted " } } } } } }, root);
});

test("link and required must be of the right type", () => {
  const fails = (options: object, message: string) => assert.throws(() => resolveOptions(options as NeedsOptions, root), { message: `astro-needs: ${message}` });
  const type = (extra: object, message: string) => fails({ types: { REQ: { ...REQ, ...extra } } }, message);
  type({ fields: { status: { link: ["REQ"] } } }, 'types.REQ.fields.status: "link" is a text');
  type({ fields: { status: { required: "false" } } }, 'types.REQ.fields.status: "required" is true or false');
  type({ fields: { status: { values: [" "] } } }, 'types.REQ.fields.status.values: use a list of texts, e.g. ["open", "closed"]');
});

test("a type needs only a name", () => {
  assert.deepEqual(resolveOptions({ types: { REQ: { name: "requirement" } } }, root).types, { REQ: { name: "requirement" } });
});
