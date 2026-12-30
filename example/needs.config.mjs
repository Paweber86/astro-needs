import { defineNeeds } from "astro-needs";

// What has an ID on this site, and the rules for it.
export default defineNeeds({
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
});
