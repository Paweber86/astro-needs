// Builds real sites with the packed package, as a user gets it from npm. They lie outside this repository,
// so nothing is found by accident in its node_modules.
import assert from "node:assert/strict";
import { exec, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";

const repo = path.join(import.meta.dirname, "..");
const sites = path.join(import.meta.dirname, "sites");
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "astro-needs-")));
const env = { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0", ASTRO_TELEMETRY_DISABLED: "1" };
const MINUTES = 5;
// Runs a command; one that hangs fails with its name. What it started is stopped on Windows; elsewhere only the shell is, and a
// grandchild may live on with the pipes open, so the timer rejects itself and does not wait for the command to end.
const run = (command: string, cwd: string, extra = {}) =>
  new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    const child = exec(command, { cwd, env: { ...env, ...extra }, maxBuffer: 1e8 }, (error, stdout, stderr) => {
      clearTimeout(timer);
      if (error) reject(Object.assign(error, { stdout, stderr }));
      else resolve({ stdout, stderr });
    });
    let output = "";
    for (const out of [child.stdout!, child.stderr!]) out.on("data", (d) => (output += d));
    const timer = setTimeout(() => {
      reject(new Error(`${command}: not finished after ${MINUTES} minutes\n${output}`));
      if (process.platform === "win32") exec(`taskkill /pid ${child.pid} /T /F`);
      else child.kill();
      for (const out of [child.stdout!, child.stderr!]) out.destroy();
    }, MINUTES * 60_000);
  });
const astro = "node_modules/astro/bin/astro.mjs";

type Site = ReturnType<typeof site>;
// A copy of a test site, so the cases can run at the same time.
function site(kind: "plain" | "starlight", name: string) {
  const dir = path.join(tmp, name);
  fs.cpSync(path.join(sites, kind), dir, { recursive: true });
  fs.symlinkSync(path.join(tmp, "node_modules"), path.join(dir, "node_modules"), "junction");
  return {
    dir,
    edit(file: string, from: string, to: string) {
      const text = fs.readFileSync(path.join(dir, file), "utf8");
      assert.ok(text.includes(from), `${file} contains "${from}"`);
      fs.writeFileSync(path.join(dir, file), text.replace(from, to));
    },
    write: (file: string, text: string) => fs.writeFileSync(path.join(dir, file), text),
    build: (extra = {}) => run(`node ${astro} build`, dir, extra),
    failure: async (extra = {}): Promise<string> => {
      try {
        await run(`node ${astro} build`, dir, extra);
      } catch (e) {
        if (!("stdout" in (e as object))) throw e; // not finished in time
        return `${(e as { stdout: string }).stdout}${(e as { stderr: string }).stderr}`;
      }
      throw new Error("the build did not fail");
    },
    read: (file: string) => fs.readFileSync(path.join(dir, "dist", file), "utf8"),
    pages: () => (fs.readdirSync(path.join(dir, "dist"), { recursive: true }) as string[]).filter((f) => f.endsWith(".html")),
  };
}

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = net.createServer().listen(0, () => {
      const { port } = server.address() as net.AddressInfo;
      server.close(() => resolve(port));
    });
  });

// Starts a server, waits until it answers and stops it after `use`. Server and fetch name 127.0.0.1: on Linux
// "localhost" may be ::1 for the one and 127.0.0.1 for the other.
async function serve({ dir }: Site, args: (port: number) => string[], extra: (port: number) => object, use: (get: (url: string) => Promise<{ status: number; html: string }>, log: () => string) => Promise<void>) {
  const port = await freePort();
  const child = spawn(process.execPath, args(port), { cwd: dir, env: { ...env, ...extra(port) }, stdio: ["ignore", "pipe", "pipe"] });
  const closed = new Promise((r) => child.once("close", r));
  let log = "";
  for (const out of [child.stdout, child.stderr]) out.on("data", (d) => (log += d));
  const get = async (url: string) => {
    for (const end = Date.now() + 120_000; ; await new Promise((r) => setTimeout(r, 200))) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/sub/${url}`);
        return { status: response.status, html: await response.text() };
      } catch (e) {
        if (Date.now() > end || child.exitCode !== null) throw new Error(`no answer: ${e}\n${log}`);
      }
    }
  };
  try {
    await use(get, () => log);
  } finally {
    child.kill();
    await closed;
  }
}

before(async () => {
  await run(`pnpm pack --out ${JSON.stringify(path.join(tmp, "astro-needs.tgz"))}`, repo);
  for (const file of ["package.json", "pnpm-workspace.yaml"]) fs.copyFileSync(path.join(sites, file), path.join(tmp, file));
  if (process.env.ASTRO) await run(`npm pkg set dependencies.astro=${process.env.ASTRO}`, tmp); // CI also tests the oldest supported version
  await run("pnpm install --no-lockfile --prefer-offline", tmp);
});
after(() => {
  // The links first, so removing a copy never follows them.
  for (const entry of fs.readdirSync(tmp, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue; // on Linux, a path below a file is an error and not just missing
    const link = path.join(tmp, entry.name, "node_modules");
    if (fs.lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) fs.unlinkSync(link);
  }
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const cleanup = (html: string) => html.replace(/ data-(?:kind|body)="[^"]*"/g, "");

// A page with a link that has its own text in a table, below a heading whose dashes and quotes the site changes.
const extra = (id: string) => `---\ntitle: Extra\n---\n\n## Cache -- why it's "good"...\n\n| A |\n|---|\n| [[${id}\\|my *own* text]] |\n`;
function checkExtra(s: Site, page: string, target: string, id: string) {
  const html = cleanup(s.read(`${page}/index.html`));
  assert.match(html, new RegExp(`<td><a class="need-ref" href="[^"]*/${target}/#${id}" title="[^"]*">my <em>own</em> text</a></td>`));
  const anchor = /<h2 id="([^"]*)">Cache/.exec(html)?.[1];
  assert.equal(anchor, "cache--why-its-good");
  assert.ok(s.read(`${target}/index.html`).includes(`/${page}/#${anchor}"`), "the backlink leads to the heading");
}

// Every link of the package, to a need and back, leads to a page that exists and to a place on it.
function checkAddresses(s: Site, base: string) {
  let count = 0;
  for (const page of s.pages()) {
    const html = s.read(page);
    const lists = [...html.matchAll(/<details class="need-refs">[\s\S]*?<\/details>/g)].join("");
    for (const [, address] of (lists + [...html.matchAll(/<a class="need-ref[^>]*>/g)].join("")).matchAll(/ href="([^"]*)"/g)) {
      const [folder, anchor] = address.slice(base.length).split("#");
      const target = s.read(`${folder}index.html`);
      if (anchor !== undefined) assert.ok(target.includes(` id="${anchor}"`), `${page}: ${address}`);
      count++;
    }
  }
  assert.ok(count > 5);
}

// Headings whose text on the page is not the text in the file.
const odd = (id: string, more: string[]) =>
  `---\ntitle: Odd\n---\n\n${["Press <kbd>Ctrl</kbd>", "Foo[^1]", "![logo](https://a.b/c.png) Name", "Cache -- why", "Cache -- why", ...more].map((title) => `## ${title}\n\nSee [[${id}]].`).join("\n\n")}\n\n[^1]: Note\n`;

describe("sites with the packed package", { concurrency: 3 }, () => {
  test("plain Astro: links, backlinks, rows, two documentations, data", async () => {
    const s = site("plain", "plain-ok");
    s.write("src/content/docs/extra.md", extra("REQ-export"));
    s.write("src/content/docs/odd.md", odd("REQ-export", []));
    await s.build();
    checkAddresses(s, "/sub/");
    assert.match(s.read("index.html"), /<h3 id="REQ-home"/);
    assert.ok(!s.pages().some((page) => page.includes("draft")));
    checkExtra(s, "extra", "notes", "REQ-export");
    const decisions = cleanup(s.read("decisions/index.html"));
    assert.match(decisions, /<h3 id="ADR-001" class="need">Use my cache<\/h3>/);
    assert.match(decisions, /<a class="need-ref is-id" href="\/sub\/notes\/#REQ-export" title="Export as PDF">REQ-export<\/a>/);
    assert.match(decisions, /Referenced in 3 places/);
    assert.match(decisions, /<a href="\/sub\/risks\/#R-001">/);
    assert.match(decisions, /\.need-refs/); // the CSS
    assert.doesNotMatch(decisions, /<script/);
    assert.match(cleanup(s.read("risks/index.html")), /<tr id="R-001">\s*<td><span class="need-id">R-001<\/span><\/td>/);
    assert.match(cleanup(s.read("examples/shop/notes/index.html")), /href="\/sub\/examples\/shop\/decisions\/#ADR-001"/);

    const [, mine, shop] = cleanup(s.read("overview/index.html")).split("<section");
    assert.match(mine, /href="\/sub\/decisions\/#ADR-001" title="Use my cache">ADR-001<\/a>/);
    assert.match(mine, /href="\/sub\/decisions\/#ADR-001" title="Use my cache">why<\/a>/);
    assert.match(shop, /href="\/sub\/examples\/shop\/decisions\/#ADR-001" title="Use the shop&#39;s cache"/);

    // A changed copy of an entry has its backlinks in the new place, and Astro's own entry stays as it was.
    const [, changed, original] = cleanup(s.read("cards/index.html")).split("<section");
    assert.match(changed, /<article><h3 id="ADR-001" class="need">Use my cache<\/h3>\s*<details class="need-refs">[\s\S]*<\/article>/);
    assert.match(original, /<\/p>\s*<details class="need-refs">/);
    assert.doesNotMatch(original, /<article>/);

    assert.match(s.read("list/index.html"), /<a href="\/sub\/examples\/shop\/decisions\/#ADR-001">ADR-001 Use the shop[^<]*<\/a> 4 Decision</);
    const file = JSON.parse(s.read("needs.json"));
    assert.equal(file.project, "Shop");
    assert.equal(file.versions[""].needs["ADR-001"].docname, "decisions/index");
    for (const page of s.pages()) assert.doesNotMatch(s.read(page), /needs-refs|data-need-doc/, page);

    // Second build: decisions.md is unchanged and comes from Astro's cache, its backlinks do not.
    s.edit("src/content/docs/risks.md", "Outage ([[ADR-001]])", "Outage");
    await s.build();
    assert.match(s.read("decisions/index.html"), /Referenced in 2 places</);
  });

  test("a changed config counts although Astro keeps the rendered Markdown", async () => {
    const s = site("plain", "plain-cache");
    const risk = 'R: { name: "risk", label: "Risk", idStyle: "number", rowTitle: "Risk", definedIn: { file: "risks.md", section: "Risks" } },';
    s.edit("needs.config.mjs", risk, "");
    await s.build();
    assert.match(s.read("risks/index.html"), /<td>R-001<\/td>/);
    s.edit("needs.config.mjs", 'REQ: { name: "requirement", label: "Requirement" },', `REQ: { name: "requirement", label: "Requirement" },\n${risk}`);
    await s.build();
    assert.match(cleanup(s.read("risks/index.html")), /<tr id="R-001">\s*<td><span class="need-id">R-001<\/span><\/td>/);
  });

  test("Starlight with MDX and boxes, needs() after and before starlight()", async () => {
    const s = site("starlight", "starlight-ok");
    s.write("src/content/docs/guides/extra.mdx", extra("ADR-001"));
    s.write("src/content/docs/guides/odd.mdx", odd("ADR-001", ["S {/* c */}", "About {frontmatter.title}", "At 12:30 key:value"]));
    s.write("src/content/docs/boxes.md", "---\ntitle: Boxes\n---\n\n:::note[See [[ADR-001]]]\n## Foo\n\nText.\n:::\n\n## Foo\n\nSee [[ADR-001]].\n");
    await s.build();
    checkStarlight(s);
    s.edit("astro.config.mjs", 'starlight({ title: "Demo" }),', "");
    s.edit("astro.config.mjs", "    }),\n  ],", '    }),\n    starlight({ title: "Demo" }),\n  ],');
    await s.build();
    checkStarlight(s);
  });

  function checkStarlight(s: Site) {
    checkAddresses(s, "/");
    assert.match(s.read("boxes/index.html"), /<aside[^>]*>[\s\S]*?<a class="need-ref is-id" href="\/guides\/decisions\/#ADR-001"[\s\S]*?<\/aside>/);
    const home = cleanup(s.read("index.html"));
    const styles = [...home.matchAll(/<link rel="stylesheet" href="\/([^"]+)"/g)].map(([, file]) => s.read(file));
    assert.match(home + styles.join(""), /\.need-refs/);
    assert.match(home, /id="GOAL-fast" class="need is-name" title="GOAL-fast"/);
    assert.match(home, /Referenced in 3 places/); // one of them in a box
    assert.match(home, /<a href="\/guides\/decisions\/#ADR-001">/);
    const decisions = cleanup(s.read("guides/decisions/index.html"));
    assert.match(decisions, /<a class="need-ref is-name" href="\/#GOAL-fast" title="GOAL-fast">Fast answers<\/a>/);
    assert.match(decisions, /Text after the box\.<\/p>\s*<details class="need-refs">/);
    checkExtra(s, "guides/extra", "guides/decisions", "ADR-001");
    // Tables in ":::note" boxes are no need tables and shift nothing.
    const risks = s.read("risks/index.html");
    assert.match(risks, /<aside[\s\S]*<tr>\s*<td>R-002<\/td>/);
    assert.match(risks, /<aside[\s\S]*<tr>\s*<td>R-009<\/td>[\s\S]*<\/aside>/);
    assert.match(risks, /<tr id="R-001">\s*<td><span class="need-id">R-001<\/span><\/td>/);
    for (const page of s.pages()) assert.doesNotMatch(s.read(page), /needs-refs|data-need-doc/, page);
  }

  test("a mistake fails the build with the file, also in a page nobody builds", async () => {
    const s = site("plain", "plain-unknown");
    s.edit("examples/shop/notes.md", "[[ADR-001]]", "[[ADR-01]]");
    fs.rmSync(path.join(s.dir, "src/pages"), { recursive: true });
    fs.mkdirSync(path.join(s.dir, "src/pages"));
    s.write("src/pages/index.astro", "<html><body>Hi</body></html>");
    assert.match(await s.failure(), /examples\/shop\/notes\.md: unknown need "ADR-01", did you mean "ADR-001"\?/);
  });

  test("a renamed section fails the build instead of dropping its needs", async () => {
    const s = site("plain", "plain-renamed");
    s.edit("src/content/docs/risks.md", "## Risks", "## Risk list");
    s.edit("examples/shop/risks.md", "## Risks", "## Risk list");
    assert.match(await s.failure(), /types\.R\.definedIn: there is no section "## Risks" in src\/content\/docs\/risks\.md or examples\/shop\/risks\.md/);
  });

  test("without types: the site builds with a hint, getNeeds() says what is missing", async () => {
    const s = site("plain", "plain-no-types");
    assert.match(await s.failure({ NO_TYPES: "1" }), /getNeeds\(\) found no need types/);
    fs.rmSync(path.join(s.dir, "src/pages/list.astro"));
    const { stdout, stderr } = await s.build({ NO_TYPES: "1" });
    assert.match(stdout + stderr, /no need types configured/);
  });

  // One after the other: a free port may be taken twice when asked for at the same time.
  describe("with a server", { concurrency: 1 }, () => {
    test("dev server: other files show at once, a typo recovers, on-demand pages are told off", async () => {
      const s = site("plain", "plain-dev");
      s.write("src/pages/live.astro", '---\nimport { getEntry, render } from "astro:content";\nexport const prerender = false;\nconst { Content } = await render((await getEntry("docs", "notes"))!);\n---\n<html><body><Content /></body></html>\n');
      s.write("src/pages/empty.ts", 'export const prerender = false;\nexport const GET = () => new Response(null, { status: 204, headers: { "content-type": "text/html" } });\n');
      fs.mkdirSync(path.join(s.dir, "src/components"));
      s.write("src/components/Island.astro", '---\nimport { getEntry, render } from "astro:content";\nconst { Content } = await render((await getEntry("docs", "notes"))!);\n---\n<Content />\n');
      s.write("src/pages/island.astro", '---\nimport Island from "../components/Island.astro";\n---\n<html><body><Island server:defer /></body></html>\n');
      await serve(s, (port) => [astro, "dev", "--host", "127.0.0.1", "--port", String(port)], () => ({ SERVER: "1" }), async (get, log) => {
        const until = async (url: string, status: number, text: RegExp) => {
          for (const end = Date.now() + 30_000; ; await new Promise((r) => setTimeout(r, 200))) {
            const page = await get(url);
            if (page.status === status && text.test(page.html + log())) return;
            if (Date.now() > end) assert.fail(`${url}: ${page.status}, expected ${status} ${text}\n${log().slice(-2000)}`);
          }
        };
        await until("decisions/", 200, /Referenced in 3 places/);
        await until("list/", 200, /ADR-001 Use the shop[^<]*<\/a> 4 Decision</);
        s.edit("src/content/docs/risks.md", "Outage ([[ADR-001]])", "Outage");
        await until("decisions/", 200, /Referenced in 2 places</);
        s.edit("src/content/docs/risks.md", "Outage", "Outage [[ADR-1x]]");
        await until("decisions/", 500, /risks\.md: unknown need/);
        s.edit("src/content/docs/risks.md", "Outage [[ADR-1x]]", "Outage ([[ADR-001]])");
        await until("decisions/", 200, /Referenced in 3 places/);
        await until("live/", 500, /is rendered on demand[^\n]*add \\*"export const prerender = true\\*" to the page/);
        assert.equal((await get("empty")).status, 204);
        const island = /\/sub\/(_server-islands\/Island[^"']*)/.exec((await get("island/")).html);
        assert.ok(island, "the page fetches its island");
        await until(island[1].replaceAll("\\u0026", "&").replaceAll("&amp;", "&"), 500, /remove \\*"server:defer\\*" from the component/);
      });
    });

    test("a built server starts without the part that reads files", async () => {
      const s = site("plain", "plain-server");
      // Also with the list of types, which comes from the main entry point.
      s.write("src/pages/live.astro", '---\nimport types from "../../needs.config.mjs";\nexport const prerender = false;\n---\n<html><body>live {types.REQ.label}</body></html>\n');
      await s.build({ SERVER: "1" });
      const server = path.join(s.dir, "dist/server");
      let replaced = 0;
      for (const file of fs.readdirSync(server, { recursive: true }) as string[]) {
        if (!/\.m?js$/.test(file)) continue;
        const text = fs.readFileSync(path.join(server, file), "utf8");
        // The parser and our integration stay out. Other packages have a createRequire() too, ours reads "../package.json".
        assert.ok(!/satteri|\.\.\/package\.json/i.test(text), `${file} has neither Sätteri nor our createRequire()`);
        fs.writeFileSync(path.join(server, file), text.replaceAll(/file:\/\/\/[^"'`]*load\.js/g, () => (replaced++, "file:///nowhere/load.js")));
      }
      assert.ok(replaced > 0, "the server refers to load.js");
      await serve(s, () => ["dist/server/entry.mjs"], (port) => ({ PORT: String(port), HOST: "127.0.0.1" }), async (get) => {
        const { status, html } = await get("live/");
        assert.equal(status, 200);
        assert.match(html, /live Requirement/);
      });
    });
  });
});
