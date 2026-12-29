import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRegistry, type NeedType, type Source } from "./registry.ts";
import { readBlocks } from "./markdown.ts";

const types: Record<string, NeedType> = {
  QG: { name: "goal", label: "Quality goal", definedIn: { file: "introduction-and-goals.md", section: "Quality goals" } },
  ADR: { name: "decision", label: "Architecture decision", definedIn: { file: "architecture-decisions.md", section: "Decision log" }, idStyle: "number" },
  QS: { name: "scenario", label: "Quality scenario", definedIn: { file: "quality-requirements.md", section: "Quality scenarios" }, idStyle: "number", rowTitle: "Scenario" },
  R: { name: "risk", label: "Risk", definedIn: { file: "technical-risks.md", section: "Risks" }, idStyle: "number", rowTitle: "Risk / debt" },
};
type Doc = Omit<Source, "file" | "path"> & { file?: string };
const ch10 = (body: string): Doc => ({
  slug: "quality-requirements",
  title: "Quality",
  source: `## Quality scenarios\n\n${body}\n`,
});
const scenarios = (...rows: string[]) => ch10(["| ID | Quality | Scenario |", "|---|---|---|", ...rows].join("\n"));
const ch1 = (goals: string): Doc => ({
  slug: "introduction-and-goals",
  title: "Introduction and Goals",
  source: `## Quality goals\n\n${goals}\n\n## Open points\n`,
});
const ch4 = (body: string): Doc => ({
  slug: "solution-strategy",
  title: "Solution Strategy",
  source: `## Approach per quality goal\n\n${body}\n`,
});
const ch9 = (body: string): Doc => ({
  slug: "architecture-decisions",
  title: "Architecture Decisions",
  source: `## Decision log\n\n${body}\n`,
});
const build = (docs: Doc[]) => buildRegistry(docs.map((d) => ({ path: `${d.slug}.md`, file: `src/content/chapters/${d.slug}.md`, ...d })), types);
const goal = "### Availability {#QG-availability}\n\nInvoices go out even if the *payment provider* is down.";

test("collects needs with title, body and location", () => {
  assert.deepEqual(build([ch1(goal)]).needs.get("QG-availability"), {
    id: "QG-availability",
    prefix: "QG",
    title: "Availability",
    slug: "introduction-and-goals",
    chapterTitle: "Introduction and Goals",
    section: "Quality goals",
    body: "Invoices go out even if the payment provider is down.",
  });
});

test("collects links with section and enclosing need", () => {
  const reg = build([
    ch1(goal),
    ch4("| Quality goal | Approach |\n| --- | --- |\n| [[QG-availability]] | Queue |"),
    ch9("### Use a queue {#ADR-001}\n\nBecause of [[QG-availability|our uptime goal]]."),
  ]);
  assert.deepEqual(reg.links, [
    { target: "QG-availability", slug: "solution-strategy", chapterTitle: "Solution Strategy", section: "Approach per quality goal", anchor: "approach-per-quality-goal", from: undefined, row: 72 },
    { target: "QG-availability", slug: "architecture-decisions", chapterTitle: "Architecture Decisions", section: "Decision log", anchor: "decision-log", from: "ADR-001" },
  ]);
});

test("links in the same table row share `row`, other rows differ, text has none", () => {
  const decision = "### Use a queue {#ADR-001}";
  const reg = build([
    ch1(`${goal}\n\n### Speed {#QG-speed}`),
    ch4("[[QG-speed]]\n\n| Goal | Details |\n| --- | --- |\n| [[QG-availability]] | [[ADR-001]] |\n| [[QG-speed]] | none |"),
    ch9(decision),
  ]);
  const [text, first, second, third] = reg.links.map((l) => l.row);
  assert.equal(text, undefined);
  assert.equal(typeof first, "number");
  assert.equal(first, second);
  assert.notEqual(second, third);
});

test("a table row defines a scenario; references in the row come from it", () => {
  const reg = build([ch1(goal), scenarios("| QS-001 | [[QG-availability]] | Server *crashes* |", "| QS-002 | Speed | Load |")]);
  assert.equal(reg.needs.get("QS-001")?.title, "Server crashes");
  assert.equal(reg.needs.get("QS-002")?.section, "Quality scenarios");
  assert.deepEqual(reg.links.map((l) => [l.from, l.target]), [["QS-001", "QG-availability"]]);
});

test("scenario rows: missing, invalid, linked, duplicate or heading IDs and a missing ID column fail with a fix", () => {
  const at = "src/content/chapters/quality-requirements.md: ";
  const fails = (file: Doc, message: string) => assert.throws(() => build([file]), { message: at + message });
  fails(scenarios("| QS-004 | x | A |", "| | x | B |"), 'scenario "B" has no ID, add QS-005 in the ID column');
  fails(scenarios("| 1 | x | A |"), 'invalid need ID "1" in the ID column, expected QS-<number>');
  fails(scenarios("| [[QS-001]] | x | A |"), "write QS-001 in the ID column without [[ ]], the row defines it");
  fails(scenarios("| QS-001 | x | A |", "| QS-001 | x | B |"), 'duplicate need ID "QS-001", first defined in quality-requirements.md');
  fails(ch10("### Crash {#QS-001}"), 'QS-001 is a heading, but a scenario is a table row in quality-requirements.md, section "Quality scenarios"');
  fails(ch10("| ID | Szenario |\n|---|---|\n| QS-001 | A |"), 'the table in "Quality scenarios" needs a column "Scenario", found "ID", "Szenario"');
  fails(scenarios("| **QS-001** | x | A |"), "write QS-001 in the ID column as plain text, without formatting");
  fails(ch10("| Quality | Scenario |\n|---|---|\n| x | A |"), 'the table in "Quality scenarios" needs a first column "ID" with one QS-<number> per row, e.g. QS-001');
});

test("a risk's title leaves out references in brackets, but keeps them as links", () => {
  const table = "| ID | Risk / debt |\n|---|---|\n| R-001 | Outage (rare) of the platform ([[ADR-001]], [[QG-availability]]) |";
  const reg = build([ch1(goal), ch9("### Queue {#ADR-001}"), { slug: "technical-risks", title: "Risks", source: `## Risks\n\n${table}\n` }]);
  assert.equal(reg.needs.get("R-001")?.title, "Outage (rare) of the platform");
  assert.deepEqual(reg.links.map((l) => l.target), ["ADR-001", "QG-availability"]);
});

test("a row title keeps brackets that are no need references", () => {
  const reg = build([scenarios("| QS-001 | x | Old cipher (AES-128) leaks |")]);
  assert.equal(reg.needs.get("QS-001")?.title, "Old cipher (AES-128) leaks");
});

test("ignores code, ordinary links and other heading ids", () => {
  const reg = build([ch1(`${goal}\n\n\`[[QG-missing]]\`, [arc42](https://arc42.org), [x](other-page)\n\n## Notes {#notes}`)]);
  assert.equal(reg.needs.size, 1);
  assert.deepEqual(reg.links, []);
});

test("missing ID suggests a slug", () => {
  assert.throws(() => build([ch1("### High availability for invoices")]), {
    message: 'src/content/chapters/introduction-and-goals.md: goal "High availability for invoices" has no ID, add {#QG-high-availability-for-invoices}',
  });
});

test("a missing number ID suggests the highest existing number plus 1", () => {
  const suggests = (body: string, id: string) =>
    assert.throws(() => build([ch9(`${body}\n\n### New one`)]), {
      message: `src/content/chapters/architecture-decisions.md: decision "New one" has no ID, add {#${id}}`,
    });
  suggests("", "ADR-001");
  suggests("### Old {#ADR-007}", "ADR-008");
  suggests("### A {#ADR-001}\n\n### C {#ADR-003}", "ADR-004"); // a gap stays a gap
  suggests("### Old {#ADR-002}\n\n### Named {#ADR-postgres-16}", "ADR-003");
});

test("a number that a leftover link still uses is not suggested again", () => {
  const link = ch4("See [[QS-003]].");
  const rows = ["| QS-001 | x | A |", "| QS-002 | x | B |"]; // QS-003 was deleted
  assert.throws(() => build([link, scenarios(...rows, "| | x | New |")]), { message: /add QS-004 in the ID column$/ });
  assert.throws(() => build([link, scenarios(...rows, "| QS-004 | x | New |")]), { message: /solution-strategy\.md: unknown need "QS-003"$/ });
  // A typo in a link does not push the numbers up.
  assert.throws(() => build([ch4("See [[QS-0299]]."), scenarios(...rows, "| | x | New |")]), { message: /add QS-003 in the ID column$/ });
});

test("a heading with a non-need ID is told to replace it, not to add a second one", () => {
  assert.throws(() => build([ch9("### Old {#ADR-007}\n\n### New one {#adr-008}")]), {
    message: 'src/content/chapters/architecture-decisions.md: decision "New one" has no need ID, replace {#adr-008} with {#ADR-008}',
  });
});

test("rejects a wrong ID format", () => {
  assert.throws(() => build([ch1("### Availability {#QG-Availability}")]), {
    message: 'src/content/chapters/introduction-and-goals.md: invalid need ID "QG-Availability", expected QG-<lowercase-name>',
  });
});

test("rejects a need outside its chapter and section", () => {
  assert.throws(() => build([{ slug: "concepts", title: "Concepts", source: "## Concepts\n\n### Retry {#QG-retry}\n" }]), {
    message: 'src/content/chapters/concepts.md: QG-retry defined here, but QG belongs in introduction-and-goals.md, section "Quality goals" (see definedIn)',
  });
});

test("rejects duplicate IDs", () => {
  assert.throws(() => build([ch1(`${goal}\n\n${goal}`)]), {
    message: 'src/content/chapters/introduction-and-goals.md: duplicate need ID "QG-availability", first defined in introduction-and-goals.md',
  });
});

test("rejects unknown links and suggests a near match", () => {
  assert.throws(() => build([ch1(goal), ch4("See [[QG-speed]].")]), {
    message: 'src/content/chapters/solution-strategy.md: unknown need "QG-speed"',
  });
  assert.throws(() => build([ch9("### Queue {#ADR-007}"), ch4("See [[ADR7]].")]), {
    message: 'src/content/chapters/solution-strategy.md: unknown need "ADR7", did you mean "ADR-007"?',
  });
});

test("errors name the file the source came from", () => {
  const file = "examples/family-calendar/chapters/solution-strategy.md";
  assert.throws(() => build([ch1(goal), { ...ch4("See [[QG-speed]]."), file }]), {
    message: `${file}: unknown need "QG-speed"`,
  });
});

test("reads CRLF files", () => {
  const reg = build([{ ...ch1(goal), source: ch1(goal).source.replace(/\n/g, "\r\n") }]);
  assert.equal(reg.needs.get("QG-availability")?.chapterTitle, "Introduction and Goals");
  assert.equal(reg.needs.get("QG-availability")?.title, "Availability");
});

test("validates and backlinks wikilinks inside headings", () => {
  const reg = build([ch1(goal), ch9("### Use a queue (see [[QG-availability]]) {#ADR-001}")]);
  assert.deepEqual(reg.links.map((l) => [l.target, l.from]), [["QG-availability", "ADR-001"]]);
  assert.throws(() => build([ch1(goal), ch4("## Sub [[QG-speed]]")]), { message: /unknown need "QG-speed"/ });
  assert.throws(() => build([ch1(goal), ch9("### Queue [[QG-speed]] {#ADR-001}")]), { message: /unknown need "QG-speed"/ });
});

test("ordinary Markdown links are never need references", () => {
  const reg = build([ch1(`${goal}\n\n[x](adr-template.md), [ADRs](adr/), [notes](qg.md)`)]);
  assert.deepEqual(reg.links, []);
});

test("a wikilink that is not a need ID is rejected", () => {
  assert.throws(() => build([ch1(`${goal}\n\nSee [[Glossary]].`)]), {
    message: "src/content/chapters/introduction-and-goals.md: [[Glossary]] is not a need ID; use a normal Markdown link",
  });
});

test("lowercase heading IDs with a need prefix are ordinary anchors", () => {
  assert.equal(build([ch1(`${goal}\n\n## ADR process {#adr-process}`)]).needs.size, 1);
});

test("suggested slug IDs fold diacritics and fall back for non-Latin titles", () => {
  assert.throws(() => build([ch1("### Überwachung")]), { message: /add \{#QG-uberwachung\}$/ });
  assert.throws(() => build([ch1("### 可用性")]), { message: /add \{#QG-<short-name>\}$/ });
});

test("links carry the rendered section anchor, deduplicated like Astro", () => {
  const ch5: Doc = {
    slug: "building-block-view",
    title: "Building Block View",
    source: "## Level 1\n\n### Level 2\n\n## Level 2\n\nSee [[QG-availability]].\n\n## Notes {#level-2-notes}\n",
  };
  assert.equal(build([ch1(goal), ch5]).links[0].anchor, "level-2-1");
});

test("works with types that have nothing to do with arc42", () => {
  const reg = buildRegistry(
    [
      { slug: "requirements", title: "Requirements", path: "requirements.md", file: "docs/requirements.md", source: "## Functional\n\n### Log in {#REQ-001}\n" },
      { slug: "tests", title: "Tests", path: "tests.md", file: "docs/tests.md", source: "## Cases\n\n| ID | Case |\n|---|---|\n| TEST-001 | Wrong password ([[REQ-001]]) |\n" },
    ],
    {
      REQ: { name: "requirement", label: "Requirement", definedIn: { file: "requirements.md", section: "Functional" }, idStyle: "number" },
      TEST: { name: "test", label: "Test case", definedIn: { file: "tests.md", section: "Cases" }, idStyle: "number", rowTitle: "Case" },
    },
  );
  assert.deepEqual([...reg.needs.values()].map((n) => [n.id, n.title, n.row]), [["REQ-001", "Log in", undefined], ["TEST-001", "Wrong password", true]]);
  assert.deepEqual(reg.links.map((l) => [l.from, l.target]), [["TEST-001", "REQ-001"]]);
});

test("a row with fewer cells than the header is still a need", () => {
  assert.equal(build([scenarios("| QS-001 | x |")]).needs.get("QS-001")?.title, "");
});

const withFields: Record<string, NeedType> = {
  ...types,
  ADR: { ...types.ADR, fields: { status: { values: ["accepted", "superseded"], required: true }, superseded_by: { link: "ADR", when: { field: "status", value: "superseded" } } } },
};
const decisions = (...bodies: string[]) => {
  const d = ch9(bodies.map((b, i) => `### D${i + 1} {#ADR-00${i + 1}}\n\n${b}`).join("\n\n"));
  return buildRegistry([{ path: "introduction-and-goals.md", file: "ch9.md", ...ch1(goal) }, { path: "architecture-decisions.md", file: "ch9.md", ...d }], withFields);
};

test("reads configured fields from the first list of a need, names and values in any case", () => {
  const reg = decisions(
    "Some text.\n\n- status: Superseded\n- Superseded  By: [[ADR-002]]\n- Context: see [[QG-availability]]\n\nMore.\n\n- Status: accepted",
    "- Status: accepted\r\n\r\n- Decision: yes",
  );
  assert.deepEqual(reg.needs.get("ADR-001")?.fields, { status: "superseded", superseded_by: "ADR-002" });
  assert.deepEqual(reg.needs.get("ADR-002")?.fields, { status: "accepted" });
  assert.deepEqual(reg.links.map((l) => [l.from, l.target, l.field]), [["ADR-001", "ADR-002", "superseded_by"], ["ADR-001", "QG-availability", undefined]]);
});

test("missing, unknown, contradictory and repeated fields fail with a fix", () => {
  const fails = (message: string, ...bodies: string[]) => assert.throws(() => decisions(...bodies), { message: `ch9.md: ${message}` });
  const ok = "- Status: accepted";
  fails('ADR-001 has no Status, add "- Status: accepted | superseded" to the first list below its heading', "- Staus: accepted");
  fails('ADR-001 has no Status, add "- Status: accepted | superseded" to the first list below its heading', "Only text.");
  fails('ADR-001 has the unknown Status "supersedet", use accepted or superseded', "- Status: supersedet");
  fails('ADR-001 is superseded, add "- Superseded by: [[ADR-…]]" to the first list below its heading', "- Status: superseded", ok);
  fails('ADR-001 has "Superseded by", but its Status is "accepted"; set "- Status: superseded"', "- Status: accepted\n- Superseded by: [[ADR-002]]", ok);
  fails('ADR-001: "Superseded by" needs exactly one [[ADR-…]]', "- Status: superseded\n- Superseded by: ADR-002", ok);
  fails('ADR-001: "Superseded by" needs exactly one [[ADR-…]]', "- Status: superseded\n- Superseded by: [[QG-availability]]", ok);
  fails('ADR-001 has "Status" twice, keep one', "- Status: accepted\n- Status: superseded");
  fails('unknown need "ADR-009"', "- Status: superseded\n- Superseded by: [[ADR-009]]");
});

test("links in a sub-item are ordinary links, not the value of the field", () => {
  const reg = decisions("- Status: superseded\n- Superseded by: [[ADR-002]]\n  - Reason: see [[QG-availability]]", "- Status: accepted");
  assert.equal(reg.needs.get("ADR-001")?.fields?.superseded_by, "ADR-002");
  assert.deepEqual(reg.links.map((l) => [l.from, l.target, l.field]), [["ADR-001", "ADR-002", "superseded_by"], ["ADR-001", "QG-availability", undefined]]);
  assert.throws(() => decisions("- Status: superseded\n- Superseded by: later\n  - see [[ADR-002]]", "- Status: accepted"), {
    message: 'ch9.md: ADR-001: "Superseded by" needs exactly one [[ADR-…]]',
  });
});

test("types without fields keep lists as plain text", () => {
  const reg = build([ch1(goal), ch9("### Queue {#ADR-001}\n\n- Status: whatever")]);
  assert.equal(reg.needs.get("ADR-001")?.fields, undefined);
});

test("a row of a type with fields does not fail: rows never have fields", () => {
  const rows: Record<string, NeedType> = { ...types, QS: { ...types.QS, fields: { status: { required: true } } } };
  const reg = buildRegistry([{ path: "quality-requirements.md", file: "ch10.md", ...scenarios("| QS-001 | x |") }], rows);
  assert.equal(reg.needs.get("QS-001")?.fields, undefined);
});

test("a type without definedIn may be defined at any heading of any file, and never requires an ID", () => {
  const free = { REQ: { name: "requirement", label: "Requirement" } };
  const file = (path: string, source: string): Source => ({ slug: path.replace(".md", ""), title: path, source, path, file: `docs/${path}` });
  const reg = buildRegistry([file("a.md", "# Export {#REQ-export}\n\n### No need\n"), file("b.md", "#### Print {#REQ-print}\n\nLike [[REQ-export]].")], free);
  assert.deepEqual([...reg.needs.values()].map((n) => [n.id, n.slug, n.section]), [["REQ-export", "a", ""], ["REQ-print", "b", ""]]);
  assert.deepEqual(reg.links.map((l) => [l.from, l.target]), [["REQ-print", "REQ-export"]]);
});

test("a need inside a need: links belong to the innermost one that is still open", () => {
  const source = "## Outer {#REQ-outer}\n\n### Inner {#REQ-inner}\n\n[[REQ-a]]\n\n### Plain\n\n[[REQ-a]]\n\n## Other\n\n[[REQ-a]]\n\n## A {#REQ-a}";
  const reg = buildRegistry([{ slug: "a", title: "A", source, path: "a.md", file: "a.md" }], { REQ: { name: "requirement", label: "Requirement" } });
  assert.deepEqual(reg.links.map((l) => l.from), ["REQ-inner", "REQ-outer", undefined]);
});

test("an ID in the wrong place fails and says how to write it", () => {
  const at = (slug: string) => `src/content/chapters/${slug}.md: `;
  const link = "{#ADR-001} defines nothing here, write [[ADR-001]] to link to it";
  for (const text of ["We use {#ADR-001} here.", "**We use {#ADR-001}**", "- a\n  - b {#ADR-001}", "> a {#ADR-001}", "| A | B |\n|---|---|\n| {#ADR-001} | b |"]) {
    assert.throws(() => build([ch4(text)]), { message: at("solution-strategy") + link }, text);
  }
  assert.throws(() => build([scenarios("| QS-001 | {#ADR-001} | A |")]), { message: at("quality-requirements") + link });
  assert.throws(() => build([scenarios("| {#QS-001} | x | A |")]), { message: at("quality-requirements") + "write QS-001 in the ID column without {# }" });
  assert.throws(() => build([ch9("### Use {#ADR-001} a queue")]), { message: at("architecture-decisions") + "{#ADR-001} must stand at the end of the heading" });
});

test("code, HTML blocks and other braces may look like an ID", () => {
  const text = "`{#ADR-001}` and {#example} and {#adr-001}\n\n```md\n### X {#ADR-001}\n```\n\n<!-- {#ADR-001} -->\n\n<div>{#ADR-001}</div>";
  assert.equal(build([ch4(text)]).needs.size, 0);
});

const fields: Record<string, NeedType> = {
  ADR: { name: "decision", label: "Decision", fields: { status: { values: ["accepted", "later"], required: true } } },
  REQ: { name: "requirement", label: "Requirement" },
};
const md = (path: string, source: string): Source => ({ slug: path.replace(/\.mdx?$/, ""), title: path, source, path, file: `docs/${path}` });

test("the first list of a need is its field list, even after a nested need", () => {
  const reg = buildRegistry([md("a.md", "### A {#ADR-001}\n\n- Status: accepted\n\n#### B {#REQ-b}\n\ntext\n\n#### C\n\n- Status: later")], fields);
  assert.deepEqual(reg.needs.get("ADR-001")?.fields, { status: "accepted" });
});

test("a nested need uses up the field list of the need around it", () => {
  assert.throws(() => buildRegistry([md("a.md", "### A {#ADR-001}\n\n#### B {#REQ-b}\n\n#### C\n\n- Status: accepted")], fields), { message: /^docs\/a\.md: ADR-001 has no Status/ });
});

test("a heading with an ID inside a list or quote cannot define a need", () => {
  for (const text of ["- ### T {#REQ-a}", "> ### T {#REQ-a}"]) {
    assert.throws(() => buildRegistry([md("a.md", text)], fields), { message: "docs/a.md: {#REQ-a} stands in a list, quote, box or component, move the heading out of it to define a need" }, text);
  }
  assert.equal(buildRegistry([md("a.md", "> ### T {#other}")], fields).needs.size, 0);
});

test("MDX: a heading with an ID inside a component cannot define a need", () => {
  assert.throws(() => buildRegistry([md("a.mdx", "<Aside>\n\n### T {#REQ-a}\n\n</Aside>")], fields), { message: "docs/a.mdx: {#REQ-a} stands in a list, quote, box or component, move the heading out of it to define a need" });
});

test("MDX: a misplaced {#ID} is named as ours, the parser error stays the cause", () => {
  const at = (source: string) => buildRegistry([md("a.mdx", source)], fields);
  assert.throws(() => at("We use {#REQ-a} here."), { message: "docs/a.mdx: {#REQ-a} defines nothing here, write [[REQ-a]] to link to it" });
  assert.throws(() => at("## Use {#REQ-a} x"), { message: "docs/a.mdx: {#REQ-a} must stand at the end of the heading" });
  assert.throws(() => at("`{#REQ-a}`\n\nWe use {#REQ-b} here."), { message: "docs/a.mdx: {#REQ-b} defines nothing here, write [[REQ-b]] to link to it" });
  const source = "<Aside>\n\nno end";
  let parser = "";
  try {
    readBlocks(source, { mdx: true });
  } catch (e) {
    parser = (e as Error).message;
  }
  assert.notEqual(parser, "");
  assert.throws(() => at(source), { message: `docs/a.mdx: ${parser}` });
});

test("a level-1 heading ends the ## section", () => {
  const defined: Record<string, NeedType> = { REQ: { name: "requirement", label: "Requirement", definedIn: { file: "a.md", section: "S" } } };
  assert.throws(() => buildRegistry([md("a.md", "## S\n\n# Appendix\n\n### T {#REQ-a}")], defined), { message: /REQ-a defined here, but REQ belongs in a\.md, section "S"/ });
  const reg = buildRegistry([md("a.md", "## S\n\n# Appendix\n\n[[REQ-a]]\n\n### T {#REQ-a}")], { REQ: { name: "requirement", label: "Requirement" } });
  assert.deepEqual(reg.links.map((l) => l.section), [""]);
});

test("an ID column with text after the ID names the ID", () => {
  assert.throws(() => build([scenarios("| {#QS-001} extra | x | A |")]), { message: "src/content/chapters/quality-requirements.md: write QS-001 in the ID column without {# }" });
});

test("MDX: a misplaced {#ID} is named on the line the parser points to", () => {
  const at = (source: string) => buildRegistry([md("a.mdx", source)], fields);
  for (const source of ["<Aside>\nWe use {#REQ-a} here.\n</Aside>", "<Aside>We use {#REQ-a}.</Aside>", "<div>\n{#REQ-a}\n</div>"]) {
    assert.throws(() => at(source), { message: "docs/a.mdx: {#REQ-a} defines nothing here, write [[REQ-a]] to link to it" }, source);
  }
  const source = "{/* old {#REQ-a} */}\n\n<Aside>\n\ntext";
  let parser = "";
  try {
    readBlocks(source, { mdx: true });
  } catch (e) {
    parser = (e as Error).message;
  }
  assert.notEqual(parser, "");
  assert.throws(() => at(source), { message: `docs/a.mdx: ${parser}` });
});

test("with directives a box is read as the page shows it", () => {
  const read = (source: string, directive: boolean) =>
    buildRegistry([md("a.md", source)], { R: { name: "risk", label: "Risk", rowTitle: "Risk", definedIn: { file: "a.md", section: "Risks" } }, REQ: { name: "requirement", label: "Requirement" } }, { features: { directive } });
  assert.throws(() => read(":::note\n### T {#REQ-a}\n:::", true), { message: "docs/a.md: {#REQ-a} stands in a list, quote, box or component, move the heading out of it to define a need" });
  assert.equal(read(":::note\n### T {#REQ-a}\n:::", false).needs.size, 1); // without directives these are two lines of text
  // ":::" directly after the last row ends the box; without directives it would be read as a row.
  const boxed = "## Risks\n\n:::note\n| ID | Risk |\n|---|---|\n| R-002 | boxed |\n:::\n\n| ID | Risk |\n|---|---|\n| R-001 | Outage |";
  assert.deepEqual([...read(boxed, true).needs.keys()], ["R-001"]);
  assert.throws(() => read(boxed, false), /invalid need ID ":::"/);
});

// With directives on, "{#ID}" directly after one is its attribute, not text of the page.
const withId = (source: string, directive = true) =>
  buildRegistry([md("a.md", source)], { ADR: { name: "decision", label: "Decision" } }, { features: { directive } });
const nothing = (id: string) => ({ message: `docs/a.md: {#${id}} defines nothing here, write [[${id}]] to link to it` });

test("an ID on a box is reported", () => {
  assert.throws(() => withId(":::note[Use a cache]{#ADR-002}\ntext\n:::"), nothing("ADR-002"));
});

test("an ID glued to a word with a colon in a heading asks for a space", () => {
  assert.throws(() => withId("### Use redis:cache{#ADR-003}"), { message: "docs/a.md: put a space before {#ADR-003}" });
  assert.throws(() => withId("### Use redis:cache{#ADR-003} here"), { message: "docs/a.md: {#ADR-003} must stand at the end of the heading" });
  assert.deepEqual([...withId("### Use redis:cache{#ADR-003}", false).needs.keys()], ["ADR-003"]);
});

test("an ID on a leaf directive is reported", () => {
  assert.throws(() => withId("::leaf{#ADR-004}"), nothing("ADR-004"));
});

test("an ID on a directive in running text is reported", () => {
  assert.throws(() => withId("Text a:b{#ADR-005} end."), nothing("ADR-005"));
});

test("[[ID|text]] in a table needs a backslash before the |", () => {
  const read = (body: string, path: string) =>
    buildRegistry([{ slug: "a", title: "A", source: `## Use a cache {#REQ-a}\n\n${body}`, path, file: `docs/${path}` }], { REQ: { name: "requirement", label: "Requirement" } });
  const table = (cell: string) => `| A | B |\n|---|---|\n| ${cell} | x |`;
  const wrong = [
    table("[[REQ-a|the cache]]"),
    table("see *this* [[REQ-a|the *cache*]] now"),
    table("**[[REQ-a|the cache]]**"),
    "| A | [[REQ-a|the cache]] |\n|---|---|---|\n| x | y | z |",
    "- item\n\n  | A |\n  |---|\n  | [[REQ-a|the cache]] |",
  ];
  const fine = [
    table("`[[REQ-a\\|x]]`"),
    table("`[[REQ-a|x]]`"),
    table("\\[[REQ-a|x]]"),
    table("[[REQ-a | x"),
    "```\n| [[REQ-a|x]] |\n```",
  ];
  for (const path of ["a.md", "a.mdx"]) {
    const message = `docs/${path}: in a table write [[REQ-a\\|…]] with a backslash, because | ends the cell`;
    assert.deepEqual(read(table("[[REQ-a\\|the cache]]"), path).links.map((l) => l.target), ["REQ-a"]);
    for (const source of wrong) assert.throws(() => read(source, path), { message }, source);
    assert.throws(() => read(table("[[other|x]]"), path), { message: `docs/${path}: [[other|…]] is not a need ID; use a normal Markdown link` });
    for (const source of fine) assert.deepEqual(read(source, path).links, [], source);
  }
});

// One decision with these fields and this text below its heading.
const decision = (fields: NeedType["fields"], body: string) => buildRegistry([md("a.md", `### T {#ADR-1}\n\n${body}`)], { ADR: { name: "decision", fields } }).needs.get("ADR-1");

test("the body is the first paragraph, also after the fields", () => {
  assert.equal(decision({ status: {} }, "- Status: x\n\nText.\n\nMore.")?.body, "Text.");
  assert.equal(decision({}, "Text.\n\nMore.")?.body, "Text.");
  assert.equal(decision({}, "## Other\n\nText.")?.body, "");
});

test("a field keeps the value as written, or as spelled in `values`", () => {
  assert.deepEqual(decision({ owner: {}, status: { values: ["Accepted"] } }, "- Owner: Alice Smith\n- Status: accepted")?.fields, { owner: "Alice Smith", status: "Accepted" });
  const when = { field: "status", value: "OLD" };
  assert.deepEqual(decision({ status: {}, by: { when } }, "- Status: Old\n- By: x")?.fields, { status: "Old", by: "x" });
});

test("an empty field is missing", () => {
  const missing = { message: 'docs/a.md: ADR-1 has no Owner, add "- Owner: …" to the first list below its heading' };
  assert.throws(() => decision({ owner: { required: true } }, "- Owner:"), missing);
  assert.throws(() => decision({ owner: { required: true } }, "- Owner:  "), missing);
  assert.throws(() => decision({ status: {}, by: { when: { field: "status", value: "old" } } }, "- Status: old\n- By:"), /ADR-1 is old, add "- By: …"/);
  assert.equal(decision({ owner: {} }, "- Owner:")?.fields, undefined);
});

test("a field whose condition has no value says so", () => {
  assert.throws(() => decision({ status: {}, by: { when: { field: "status", value: "old" } } }, "- By: x"), { message: 'docs/a.md: ADR-1 has "By", but it has no Status; set "- Status: old"' });
});

const risks = (table: string) => buildRegistry([md("a.md", `## Why {#REQ-a}\n\n## Risks\n\n${table}`)], { R: { name: "risk", rowTitle: "Risk", definedIn: { file: "a.md", section: "Risks" } }, REQ: { name: "requirement" } });

test("references in the header of a need table are checked and counted", () => {
  assert.deepEqual(risks("| ID | Risk | For [[REQ-a]] |\n|---|---|---|\n| R-1 | x | y |").links.map((l) => [l.target, l.from]), [["REQ-a", undefined]]);
  assert.throws(() => risks("| ID | Risk | [[REQ-b]] |\n|---|---|---|\n| R-1 | x | y |"), /unknown need "REQ-b"/);
});

test("brackets stay in the title of a row unless they hold references of that row", () => {
  const title = (cell: string) => risks(`| ID | Risk |\n|---|---|\n| R-1 | ${cell} |\n| R-12 | x |`).needs.get("R-1")?.title;
  assert.equal(title("Resistor (R-12) burns"), "Resistor (R-12) burns");
  assert.equal(title("Outage ([[R-12]], [[REQ-a]]) (soon)"), "Outage (soon)");
});

test("a {word} lost at the end of a heading is reported", () => {
  assert.throws(() => decision({}, "#### GET /users/{id}"), { message: "docs/a.md: {id} at the end of a heading would be missing on the page, write \\{id\\}" });
});
