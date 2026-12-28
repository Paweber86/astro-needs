import node from "@astrojs/node";
import needs from "astro-needs";
import { defineConfig } from "astro/config";
import types from "./needs.config.mjs";

export default defineConfig({
  base: "/sub",
  cacheDir: "./.cache", // the test runs several copies at once with the same node_modules
  vite: { cacheDir: "./.vite" },
  adapter: process.env.SERVER ? node({ mode: "standalone" }) : undefined,
  integrations: [
    needs(
      process.env.NO_TYPES
        ? undefined
        : {
            project: "Shop",
            types,
            docs: [
              { dir: "src/content/docs", url: "/" },
              { dir: "examples/shop", url: "/examples/shop/" },
            ],
          },
    ),
  ],
});
