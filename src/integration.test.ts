// The hooks, called with only what they use of Astro.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { satteri } from "@astrojs/markdown-satteri";
import needs, { defineNeeds } from "./integration.ts";

type Hooks = Record<string, (args: any) => void>;
const REPLACED = { message: "astro-needs: another integration replaced the Markdown processor, list needs() after it" };

function setup(command = "build") {
  const integration = needs({ types: { REQ: { name: "requirement", label: "Requirement" } }, docs: [{ dir: ".", url: "/" }] });
  const hooks = integration.hooks as unknown as Hooks;
  const config = { root: new URL("../", import.meta.url), base: "/", trailingSlash: "ignore", build: { format: "directory" }, markdown: { processor: satteri(), smartypants: undefined as boolean | undefined, gfm: undefined as boolean | undefined } };
  let plugins: { name: string; load: (id: string) => string; transform: (this: unknown, code: string, id: string) => { code: string } | undefined }[] = [];
  hooks["astro:config:setup"]({
    config,
    command,
    updateConfig: (update: any) => {
      if (update.vite) plugins = update.vite.plugins;
      if (update.markdown) config.markdown.processor = update.markdown.processor;
    },
    addMiddleware: () => {},
    injectRoute: () => {},
    injectScript: () => {},
    logger: { warn: () => {} },
  });
  return {
    config,
    hooks,
    plugins: () => plugins,
    done: () => hooks["astro:config:done"]({ config }),
    // What data.ts, middleware.ts and route.ts get as options.
    resolved: () => JSON.parse(plugins[0].load("\0virtual:astro-needs/options").replace("export default ", "")),
  };
}

test("accepts its own processor, also after another integration added to it", () => {
  const s = setup();
  s.config.markdown.processor.options.features.directive = true;
  s.config.markdown.processor.options.hastPlugins.push({ name: "later", text: () => {} });
  s.done();
  assert.equal(s.resolved().features.directive, true);
  const [plugin] = s.config.markdown.processor.options.hastPlugins as unknown as { cacheKey: { features: { directive: boolean } } }[];
  assert.equal(plugin.cacheKey.features.directive, true);
});

test("fails when a later integration replaced the processor or dropped what it needs", () => {
  const changes: ((s: ReturnType<typeof setup>) => void)[] = [
    (s) => (s.config.markdown.processor = satteri()),
    (s) => (s.config.markdown.processor = { ...satteri(), name: "unified" }),
    (s) => (s.config.markdown.processor.options.hastPlugins = []),
    (s) => (s.config.markdown.processor.options.features.headingAttributes = false),
    (s) => (s.config.markdown.processor.options.features.wikilinks = false),
  ];
  for (const change of changes) {
    const s = setup();
    change(s);
    assert.throws(s.done, REPLACED, String(change));
  }
});

test("knows from the command whether the files stay as they are", () => {
  for (const [command, build] of [["build", true], ["dev", false]] as const) assert.equal(setup(command).resolved().build, build);
});

test("knows the features of the site: Astro's defaults, else as the processor or the older options say", () => {
  const seen = (change: (markdown: ReturnType<typeof setup>["config"]["markdown"]) => void) => {
    const s = setup();
    change(s.config.markdown);
    s.done();
    return s.resolved().features;
  };
  const defaults = { gfm: true, smartPunctuation: true, headingAttributes: true, wikilinks: true };
  assert.deepEqual(seen(() => {}), defaults);
  assert.deepEqual(seen((m) => (m.gfm = false)), { ...defaults, gfm: false });
  assert.deepEqual(seen((m) => (m.processor.options.features.math = true)), { ...defaults, math: true });
  assert.deepEqual(seen((m) => (m.smartypants = false)), { ...defaults, smartPunctuation: false });
  assert.deepEqual(seen((m) => (m.processor.options.features.smartPunctuation = false)), { ...defaults, smartPunctuation: false });
  assert.deepEqual(seen((m) => (m.processor.options.features.smartPunctuation = { dashes: false })), { ...defaults, smartPunctuation: { dashes: false } });
});

test("a list from defineNeeds() can be read with any prefix", () => {
  const types = defineNeeds({ REQ: { name: "requirement", label: "Requirement" } });
  const prefix: string = "REQ";
  const name: string = types[prefix].name; // `pnpm check` fails here if the type has only the literal keys
  assert.equal(name, "requirement");
});

test("pages of other integrations get the styles, only on the server side", () => {
  const s = setup();
  s.hooks["astro:routes:resolved"]({
    routes: [
      { type: "page", origin: "external", entrypoint: "node_modules/other/page.astro" },
      { type: "page", origin: "project", entrypoint: "src/pages/index.astro" },
      { type: "endpoint", origin: "external", entrypoint: "node_modules/other/data.js" },
    ],
  });
  const css = s.plugins().find((p) => p.name === "astro-needs:css")!;
  const code = (file: string, consumer = "server") => css.transform.call({ environment: { config: { consumer } } }, "page", fileURLToPath(new URL(`../${file}`, import.meta.url)))?.code;
  assert.match(code("node_modules/other/page.astro") ?? "", /^import "[^"\\]*\/needs\.css";\npage$/);
  for (const other of ["src/pages/index.astro", "node_modules/other/data.js", "node_modules/other/part.astro"]) assert.equal(code(other), undefined, other);
  assert.equal(code("node_modules/other/page.astro", "client"), undefined);
});
