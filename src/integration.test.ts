// The hooks, called with only what they use of Astro.
import assert from "node:assert/strict";
import { test } from "node:test";
import { satteri } from "@astrojs/markdown-satteri";
import needs, { defineNeeds } from "./integration.ts";

type Hooks = Record<string, (args: any) => void>;
const REPLACED = { message: "astro-needs: another integration replaced the Markdown processor, list needs() after it" };

function setup(command = "build") {
  const integration = needs({ types: { REQ: { name: "requirement", label: "Requirement" } }, docs: [{ dir: ".", url: "/" }] });
  const hooks = integration.hooks as unknown as Hooks;
  const config = { root: new URL("../", import.meta.url), base: "/", trailingSlash: "ignore", build: { format: "directory" }, markdown: { processor: satteri(), smartypants: undefined as boolean | undefined } };
  let plugins: { load: (id: string) => string }[] = [];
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
  assert.equal(s.resolved().directive, true);
  const [plugin] = s.config.markdown.processor.options.hastPlugins as unknown as { cacheKey: { directive: boolean } }[];
  assert.equal(plugin.cacheKey.directive, true);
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

test("knows how the site shows punctuation: on by default, else as the processor or markdown.smartypants says", () => {
  const seen = (change: (markdown: ReturnType<typeof setup>["config"]["markdown"]) => void) => {
    const s = setup();
    change(s.config.markdown);
    s.done();
    return s.resolved().smartPunctuation;
  };
  assert.equal(seen(() => {}), true);
  assert.equal(seen((m) => (m.smartypants = false)), false);
  assert.equal(seen((m) => (m.processor.options.features.smartPunctuation = false)), false);
  assert.deepEqual(seen((m) => (m.processor.options.features.smartPunctuation = { dashes: false })), { dashes: false });
});

test("a list from defineNeeds() can be read with any prefix", () => {
  const types = defineNeeds({ REQ: { name: "requirement", label: "Requirement" } });
  const prefix: string = "REQ";
  const label: string = types[prefix].label; // `pnpm check` fails here if the type has only the literal keys
  assert.equal(label, "Requirement");
});
