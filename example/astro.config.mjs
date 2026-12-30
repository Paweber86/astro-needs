import starlight from "@astrojs/starlight";
import needs from "astro-needs";
import { defineConfig } from "astro/config";
import types from "./needs.config.mjs";

const repo = "https://github.com/Paweber86/astro-needs";

export default defineConfig({
  site: "https://paweber86.github.io",
  base: "/astro-needs/",
  integrations: [
    starlight({
      title: "astro-needs example",
      customCss: ["./src/styles/custom.css"],
      social: [{ icon: "github", label: "GitHub", href: repo }],
      editLink: { baseUrl: `${repo}/blob/main/example/` },
      sidebar: [
        { label: "Start", link: "/" },
        { label: "Overview", link: "/overview/" },
        { label: "The tool library", items: ["lending", "requirements", "decisions", "risks", "tests", "glossary"] },
        "mistakes",
      ],
    }),
    needs({
      project: "Tool library",
      types,
    }),
  ],
});
