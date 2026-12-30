import starlight from "@astrojs/starlight";
import needs from "astro-needs";
import { defineConfig } from "astro/config";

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
        { label: "The tool library", items: ["lending", "requirements", "decisions", "risks", "tests", "glossary"] },
        { label: "Behind it", items: [{ label: "Overview", link: "/overview/" }, "mistakes"] },
      ],
    }),
    needs({
      project: "Tool library",
      types: {
        REQ: { name: "requirement" },
        ADR: {
          name: "decision",
          idStyle: "number",
          definedIn: { file: "decisions.md", section: "Decision log" },
          fields: {
            status: { values: ["proposed", "accepted", "superseded", "withdrawn"], required: true },
            superseded_by: { link: "ADR", when: { field: "status", value: "superseded" } },
            serves: { link: "REQ", required: true },
          },
        },
        R: { name: "risk", idStyle: "number", definedIn: { file: "risks.md", section: "Risk list" }, rowTitle: "Risk" },
        TC: { name: "test", fields: { verifies: { link: "REQ", required: true } } },
        TERM: { name: "term", refStyle: "name" },
      },
    }),
  ],
});
