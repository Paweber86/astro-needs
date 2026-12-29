import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";

export const collections = {
  docs: defineCollection({ loader: glob({ pattern: ["**/*.md", "!**/_*", "!**/_*/**"], base: "src/content/docs" }) }),
  shop: defineCollection({ loader: glob({ pattern: ["**/*.md", "!**/_*", "!**/_*/**"], base: "examples/shop" }) }),
};
