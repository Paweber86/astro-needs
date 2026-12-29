import { defineNeeds } from "astro-needs";

export default defineNeeds({
  REQ: { name: "requirement", label: "Requirement" },
  ADR: { name: "decision", label: "Decision", idStyle: "number", definedIn: { file: "decisions.md", section: "Log" } },
  R: { name: "risk", label: "Risk", idStyle: "number", rowTitle: "Risk", definedIn: { file: "risks.md", section: "Risks" } },
});
