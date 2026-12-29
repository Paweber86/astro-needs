import assert from "node:assert/strict";
import { test } from "node:test";
import { needsFile } from "./export.ts";
import type { Registry } from "./registry.ts";

test("writes the needs.json format of Sphinx-Needs", () => {
  const goal = { id: "QG-speed", prefix: "QG", title: "Speed", slug: "goals", chapterTitle: "Goals", section: "Quality goals", anchor: "quality-goals", body: "Fast." };
  const adr = { id: "ADR-001", prefix: "ADR", title: "Use a cache", slug: "decisions", chapterTitle: "Decisions", section: "Log", anchor: "log", body: "", fields: { status: "accepted" } };
  const inAdr = { target: "QG-speed", slug: "decisions", chapterTitle: "Decisions", section: "Log", anchor: "log", from: "ADR-001" };
  const inText = { target: "QG-speed", slug: "strategy", chapterTitle: "Strategy", section: "Approach", anchor: "approach" };
  const reg: Registry = {
    types: {},
    needs: new Map([[goal.id, goal], [adr.id, adr]]),
    links: [{ ...inAdr, field: "superseded_by", row: 7 }, { ...inAdr, row: 9 }, inText, { ...inAdr, target: "ADR-001" }],
  };
  const file = needsFile(reg, { project: "Demo", docname: (slug) => `architecture/${slug}/index` });
  assert.equal(file.project, "Demo");
  const { needs, referencedBy } = file.versions[file.current_version as ""];
  assert.deepEqual(Object.keys(needs), ["QG-speed", "ADR-001"]);
  const { target, ...place } = inAdr;
  const { target: _, ...textPlace } = inText;
  assert.deepEqual(needs["QG-speed"], {
    id: "QG-speed",
    type: "qg",
    title: "Speed",
    content: "Fast.",
    docname: "architecture/goals/index",
    sections: ["Quality goals", "Goals"],
    links: [],
    links_back: ["ADR-001"], // once, although referenced twice
  });
  assert.deepEqual(referencedBy["QG-speed"], [{ ...place, field: "superseded_by" }, place, textPlace]); // no `row`
  assert.deepEqual(needs["ADR-001"].links, ["QG-speed"]); // not itself
  assert.deepEqual(needs["ADR-001"].links_back, []);
  assert.equal(needs["ADR-001"].status, "accepted");
  assert.ok(!("status" in needs["QG-speed"]));
});
