// What has an ID on this site, and the rules for it. Imports nothing, because src/example.test.ts reads it without a build.
// In your own site use defineNeeds() instead, see the README.
/** @type {Record<string, import("astro-needs").NeedType>} */
export default {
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
};
