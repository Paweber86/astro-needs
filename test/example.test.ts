// The example site quotes messages of the build. Makes each mistake in a copy of its pages and compares.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { loadAll } from "../src/load.ts";
import { resolveOptions } from "../src/options.ts";

const example = path.join(import.meta.dirname, "../example");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "astro-needs-"));
after(() => fs.rmSync(root, { recursive: true }));
const page = (name: string, dir = example) => path.join(dir, "src/content/docs", name);
const config = "../example/needs.config.mjs";
const { default: types } = await import(config);
const options = { ...resolveOptions({ types }, example), root, base: "/", trailingSlash: "ignore", format: "directory", features: {}, build: true } as const;

const mistakes: [quotedIn: string, file: string, from: string, to: string][] = [
  ["mistakes.md", "decisions.md", "The database refuses a second reservation for the same days.", "A database refuses the second one, see [[REQ-resrve]]."],
  ["mistakes.md", "requirements.md", "## For volunteers", "### Reserve a workshop place {#REQ-reserve}\n\n## For volunteers"],
  ["mistakes.md", "decisions.md", "- Status: proposed", "- Status: done"],
  ["mistakes.md", "decisions.md", "- Status: withdrawn", "- Status: superseded"],
  ["mistakes.md", "tests.md", "### One after the other", "### Pay by card {#TC-card}\n\n1. Anna pays the yearly fee by card.\n\n### One after the other"],
  ["index.mdx", "tests.md", "### One after the other", "### Pay by card {#TC-card}\n\n1. Anna pays the yearly fee by card.\n\n### One after the other"],
  ["mistakes.md", "decisions.md", "### Put a QR code", "### Open on Sundays too\n\n### Put a QR code"],
];
for (const [quotedIn, file, from, to] of mistakes) {
  test(`${quotedIn} quotes the message for "${to.split("\n")[0]}"`, () => {
    fs.cpSync(path.join(example, "src/content/docs"), path.join(root, "src/content/docs"), { recursive: true });
    loadAll(options);
    const text = fs.readFileSync(page(file, root), "utf8");
    assert.ok(text.includes(from), `${file} contains "${from}"`);
    fs.writeFileSync(page(file, root), text.replace(from, to));
    const quoted = fs.readFileSync(page(quotedIn), "utf8");
    assert.throws(() => loadAll(options), ({ message }: Error) => quoted.includes(`\n${message}\n`) || assert.fail(`${quotedIn} does not quote: ${message}`));
  });
}
