import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isSatteriProcessor, satteri } from "@astrojs/markdown-satteri";
import type { AstroIntegration } from "astro";
import type { HastPluginDefinition } from "satteri";
import { loadAll } from "./load.ts";
import { marks } from "./marks.ts";
import { resolveOptions, type NeedsOptions, type Resolved } from "./options.ts";

export { defineNeeds } from "./define.ts";
export type { NeedsOptions } from "./options.ts";
export type { FieldType, IdStyle, NeedType, RefStyle } from "./registry.ts";

const OPTIONS = "virtual:astro-needs/options";
const LOAD = "virtual:astro-needs/load";

const CSS = fileURLToPath(new URL("../needs.css", import.meta.url)).replaceAll("\\", "/");

const EXAMPLE = `no need types configured, so nothing happens yet. Add one in astro.config.mjs:

  needs({
    types: {
      REQ: { name: "requirement" },
    },
  })

Then "### Export as PDF {#REQ-export}" defines a need and [[REQ-export]] links to it.`;

/** Requirements, decisions and other items with IDs in Markdown: `{#ID}` defines one, `[[ID]]` links to it. */
export default function needs(options: NeedsOptions = {}): AstroIntegration {
  let resolved: Resolved;
  let plugin: HastPluginDefinition & { cacheKey: Pick<Resolved, "types" | "docs" | "features"> & { version: string } };
  const injected = new Set<string>(); // files of the pages other integrations add, such as Starlight's
  const active = () => Object.keys(resolved.types).length > 0;
  return {
    name: "astro-needs",
    hooks: {
      "astro:config:setup": ({ config, command, updateConfig, injectScript, addMiddleware, injectRoute, logger }) => {
        const root = fileURLToPath(config.root);
        resolved = {
          ...resolveOptions(options, root),
          root,
          base: config.base,
          trailingSlash: config.trailingSlash,
          format: config.build.format,
          features: {}, // known in "astro:config:done"
          build: command === "build",
        };

        // Always there, so getNeeds() without types can say what is missing.
        updateConfig({
          vite: {
            ssr: { noExternal: ["astro-needs"] },
            plugins: [
              {
                name: "astro-needs",
                enforce: "pre",
                resolveId: (id: string) => {
                  if (id === OPTIONS) return `\0${OPTIONS}`;
                  // Sätteri has a native part that is not found from inside a bundle, so load.js stays the file in the installed package.
                  if (id === LOAD) return { id: new URL("./load.js", import.meta.url).href, external: true };
                  return undefined;
                },
                load: (id: string) => (id === `\0${OPTIONS}` ? `export default ${JSON.stringify(resolved)}` : undefined),
              },
              {
                // Since 7.5.3 Astro leaves these pages out of injectScript("page-ssr"), see below. This one can go once it no longer does;
                // a page that gets the import twice has the styles once.
                name: "astro-needs:css",
                enforce: "post",
                transform(code: string, id: string) {
                  if (this.environment.config.consumer !== "server" || !injected.has(id.split("?")[0].replaceAll("\\", "/"))) return undefined;
                  return { code: `import ${JSON.stringify(CSS)};${code}`, map: null }; // same line, so the source map keeps its line numbers
                },
              },
            ],
          },
        });
        if (!active()) {
          logger.warn(EXAMPLE);
          return;
        }

        const processor = config.markdown.processor;
        if (!isSatteriProcessor(processor)) throw new Error("astro-needs: requires Astro's default Sätteri markdown processor");
        // Astro keeps the rendered Markdown of content collections until its config changes. It compares the config as JSON,
        // where the functions of a plugin are missing, so what marks.ts depends on is written out next to them.
        const { version } = createRequire(import.meta.url)("../package.json") as { version: string };
        plugin = Object.assign(marks(resolved), { cacheKey: { version, types: resolved.types, docs: resolved.docs, features: {} } });
        updateConfig({
          markdown: {
            processor: satteri({
              ...processor.options,
              // `headingAttributes` is deprecated in favour of `attributes`, but that is no drop-in: it also reads `{…}` at the end of
              // paragraphs, list items and table cells, so "GET /users/{id}" silently becomes "GET /users/". A heading loses such an end
              // with both; in `docs` the build reports it. Also set in markdown.ts.
              features: { ...processor.options.features, headingAttributes: true, wikilinks: true },
              hastPlugins: [plugin, ...(processor.options.hastPlugins ?? [])],
            }),
          },
        });
        addMiddleware({ entrypoint: new URL("./middleware.js", import.meta.url), order: "post" });
        injectRoute({ pattern: "/needs.json", entrypoint: new URL("./route.js", import.meta.url), prerender: true });
        injectScript("page-ssr", 'import "astro-needs/needs.css";');
      },
      "astro:routes:resolved": ({ routes }) => {
        injected.clear();
        if (!active()) return;
        for (const { type, origin, entrypoint } of routes) {
          if (type === "page" && origin === "external") injected.add(path.resolve(resolved.root, entrypoint).replaceAll("\\", "/"));
        }
      },
      // Other integrations may have changed the addresses and the Markdown processor.
      "astro:config:done": ({ config }) => {
        Object.assign(resolved, { base: config.base, trailingSlash: config.trailingSlash, format: config.build.format });
        if (!active()) return;
        // Without our plugin and features the build would still pass, with "{#ADR-001}" as text on the page.
        const { processor } = config.markdown;
        if (
          !isSatteriProcessor(processor) ||
          !processor.options.hastPlugins.includes(plugin) ||
          !processor.options.features.headingAttributes ||
          !processor.options.features.wikilinks
        ) {
          throw new Error("astro-needs: another integration replaced the Markdown processor, list needs() after it");
        }
        // Put together as Astro does it; `markdown.gfm` and `markdown.smartypants` are the older way to set these two.
        const { gfm, smartypants } = config.markdown;
        resolved.features = plugin.cacheKey.features = { gfm: gfm !== false, smartPunctuation: smartypants !== false, ...processor.options.features };
      },
      "astro:build:start": () => {
        if (active()) loadAll(resolved);
      },
    },
  };
}
