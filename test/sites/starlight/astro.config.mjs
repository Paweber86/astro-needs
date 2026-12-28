import starlight from "@astrojs/starlight";
import needs from "astro-needs";
import { defineConfig } from "astro/config";

export default defineConfig({
  cacheDir: "./.cache",
  vite: { cacheDir: "./.vite" },
  integrations: [
    starlight({ title: "Demo" }),
    needs({
      types: {
        GOAL: { name: "goal", label: "Goal", refStyle: "name" },
        ADR: { name: "decision", label: "Decision", idStyle: "number" },
        R: { name: "risk", label: "Risk", idStyle: "number", rowTitle: "Risk", definedIn: { file: "risks.md", section: "Risks" } },
      },
    }),
  ],
});
