import assert from "node:assert/strict";
import { test } from "node:test";
import { hasMarks, resolveMarks, type Href } from "./html.ts";
import type { NeedType, Registry } from "./registry.ts";

const types: Record<string, NeedType> = {
  QG: { name: "goal", label: "Quality goal", refStyle: "name" },
  ADR: { name: "decision", label: "Architecture decision", idStyle: "number" },
};
const strategy = { slug: "solution-strategy", chapterTitle: "Solution Strategy", section: "Approach", anchor: "approach" };
const decisions = { slug: "decisions", chapterTitle: "Decisions", section: "Log", anchor: "log" };
const reg: Registry = {
  types,
  needs: new Map([
    ["QG-availability", { id: "QG-availability", prefix: "QG", title: 'Availability & "uptime"', slug: "goals", chapterTitle: "Goals", section: "Quality goals", body: "" }],
    ["ADR-007", { id: "ADR-007", prefix: "ADR", title: "Use a queue", slug: "decisions", chapterTitle: "Decisions", section: "Log", body: "" }],
  ]),
  links: [
    { target: "QG-availability", ...strategy },
    { target: "QG-availability", ...strategy },
    { target: "QG-availability", ...decisions, from: "ADR-007" },
  ],
};
const href: Href = (slug, anchor) => `/docs/${slug}/${anchor === undefined ? "" : `#${anchor}`}`;
const resolve = (html: string, registry = reg) => resolveMarks(html, () => ({ reg: registry, href }));
const link = (id: string, text = id) => `<a href="${id}" data-need-doc="0">${text}</a>`;
const refs = (id: string) => `<needs-refs data-doc="0" data-id="${id}"></needs-refs>`;

test("resolves links: badge, name or their own text", () => {
  assert.equal(resolve(link("ADR-007")), '<a class="need-ref is-id" href="/docs/decisions/#ADR-007" title="Use a queue" data-kind="Architecture decision">ADR-007</a>');
  assert.equal(resolve(link("ADR-007", "<em>see</em>")), '<a class="need-ref" href="/docs/decisions/#ADR-007" title="Use a queue" data-kind="Architecture decision"><em>see</em></a>');
  assert.equal(
    resolve(link("QG-availability")),
    '<a class="need-ref is-name" href="/docs/goals/#QG-availability" title="QG-availability" data-kind="Quality goal">Availability &#38; &#34;uptime&#34;</a>',
  );
});

test("leaves other links alone and removes the mark from one that is no need", () => {
  const other = '<a href="https://arc42.org">x</a> <a href="ADR-007">y</a>';
  assert.equal(resolve(`${other} ${link("ADR-notes.md", "z")}`), `${other} <a href="ADR-notes.md">z</a>`);
});

test("finds the attributes in any order and between others", () => {
  assert.match(resolve('<a data-need-doc="0" rel="x" href="ADR-007">ADR-007</a>'), /^<a class="need-ref is-id" href="\/docs\/decisions\/#ADR-007"/);
});

test("fills in deduplicated backlinks, collapsed", () => {
  assert.equal(
    resolve(refs("QG-availability")),
    '<details class="need-refs"><summary>Referenced in 2 places</summary><ul class="ref-tree">' +
      '<li><span>Decisions</span><ul><li><a href="/docs/decisions/#ADR-007"><span>Use a queue</span><span class="need-id">ADR-007</span></a></li></ul></li>' +
      '<li><span>Solution Strategy</span><ul><li><a href="/docs/solution-strategy/#approach">Approach</a></li></ul></li>' +
      "</ul></details>",
  );
});

test("removes the placeholder of a need without backlinks", () => {
  assert.equal(resolve(`<p>a</p>${refs("ADR-007")}<p>b</p>`), "<p>a</p><p>b</p>");
});

test("a backlink before the first section links the page", () => {
  const r: Registry = { ...reg, links: [{ target: "QG-availability", slug: "s", chapterTitle: "Strategy", section: "", anchor: "" }] };
  assert.match(resolve(refs("QG-availability"), r), /Referenced in 1 place<\/summary><ul class="ref-tree"><li><a href="\/docs\/s\/">Strategy<\/a><\/li><\/ul>/);
});

test("escapes the label and name of a type and shortens long bodies", () => {
  const need = { ...reg.needs.get("ADR-007")!, body: "<b>".repeat(100) };
  const odd: Registry = { ...reg, needs: new Map(reg.needs).set("ADR-007", need), types: { ...types, ADR: { name: "<choice>", label: 'A "big" one' } } };
  assert.match(resolve(link("ADR-007"), odd), /data-kind="A &#34;big&#34; one" data-body="&#60;b&#62;[^"<]*…"/);
  assert.match(resolve(refs("QG-availability"), odd), /<span>&#60;choice&#62;s<\/span>/);
});

test("each mark is resolved in its own documentation", () => {
  const html = '<a href="ADR-007" data-need-doc="0">x</a><a href="ADR-007" data-need-doc="1">y</a>';
  const out = resolveMarks(html, (doc) => ({ reg, href: (slug, id) => `/${doc}/${slug}#${id}` }));
  assert.match(out, /href="\/0\/decisions#ADR-007".*href="\/1\/decisions#ADR-007"/);
});

test("sees marks in HTML, but not in shown code", () => {
  assert.equal(hasMarks(link("ADR-007")), true);
  assert.equal(hasMarks(refs("ADR-007")), true);
  assert.equal(hasMarks("<code>&lt;a data-need-doc=&quot;0&quot;&gt; &lt;needs-refs </code>"), false);
});

test("finds a mark whose attribute value contains a >, in either order", () => {
  const before = '<a href="ADR-007" title="a > b" data-need-doc="0">x</a>';
  const after = '<a title="a > b" href="ADR-007" data-need-doc="0">x</a>';
  assert.equal(hasMarks(before), true);
  assert.equal(hasMarks(after), true);
  const shown = '<a class="need-ref" href="/docs/decisions/#ADR-007" title="Use a queue" data-kind="Architecture decision">x</a>';
  assert.equal(resolve(before), shown);
  assert.equal(resolve(after), shown);
});

test("leaves unmarked links and strings that look like a link before a mark alone", () => {
  const before = '<script>const s = "<a ";</script><a href="x" title="1 > 0">y</a>';
  assert.equal(hasMarks(before), false);
  assert.equal(
    resolve(`${before}${link("ADR-007")}`),
    `${before}<a class="need-ref is-id" href="/docs/decisions/#ADR-007" title="Use a queue" data-kind="Architecture decision">ADR-007</a>`,
  );
});

test("an ordinary link that only looks like an ID keeps its other attributes", () => {
  assert.equal(
    resolve('<a href="ADR-notes.md" title="Meeting notes" data-need-doc="0">z</a>'),
    '<a href="ADR-notes.md" title="Meeting notes">z</a>',
  );
});

test("a whole-page reference makes the group label the page link, in either order", () => {
  const section = { target: "QG-availability", slug: "solution-strategy", chapterTitle: "Solution Strategy", section: "Approach", anchor: "approach" };
  const page = { target: "QG-availability", slug: "solution-strategy", chapterTitle: "Solution Strategy", section: "", anchor: "" };
  const expected =
    '<details class="need-refs"><summary>Referenced in 2 places</summary><ul class="ref-tree">' +
    '<li><a href="/docs/solution-strategy/">Solution Strategy</a><ul><li><a href="/docs/solution-strategy/#approach">Approach</a></li></ul></li>' +
    "</ul></details>";
  assert.equal(resolve(refs("QG-availability"), { ...reg, links: [section, page] }), expected);
  assert.equal(resolve(refs("QG-availability"), { ...reg, links: [page, section] }), expected);
});

test("cuts a long body by code points, not inside an emoji", () => {
  const need = { ...reg.needs.get("ADR-007")!, body: `a${"😀".repeat(240)}` };
  const odd: Registry = { ...reg, needs: new Map(reg.needs).set("ADR-007", need) };
  assert.ok(resolve(link("ADR-007"), odd).includes(`data-body="a${"😀".repeat(239)}…"`));
});

test("a link tag without a mark never hides a marked link after it", () => {
  const marked = '<a href="ADR-007" data-need-doc="0">ADR-007</a>';
  const shown = resolve(marked);
  const strays = [
    "<script>x=\"<a>\"</script>",
    "<script>s='<a href=\"'+u+'\">'+t+'<\\/a>';</script>",
    "<script>s=\"<a href='/x'>\";</script>",
    '<!-- <a href="x"> -->',
  ];
  for (const stray of strays) {
    const html = `<p>before</p>${stray}${marked}`;
    assert.equal(hasMarks(stray), false, stray);
    assert.equal(resolve(html), `<p>before</p>${stray}${shown}`, stray);
  }
});

test("many link tags in a script resolve the mark quickly", () => {
  const html = `<script>${'"<a>"'.repeat(20000)}</script>${link("ADR-007")}`;
  const started = performance.now();
  const out = resolve(html);
  assert.ok(performance.now() - started < 20_000); // milliseconds; with backtracking it takes minutes
  assert.ok(out.endsWith('<a class="need-ref is-id" href="/docs/decisions/#ADR-007" title="Use a queue" data-kind="Architecture decision">ADR-007</a>'));
});

test("a type without a label is explained by its name", () => {
  const plain: Registry = { ...reg, types: { ...types, ADR: { name: "decision" } } };
  assert.match(resolve(link("ADR-007"), plain), / data-kind="Decision"/);
});

test("a need does not count its links to itself", () => {
  const own = { target: "ADR-007", ...decisions, from: "ADR-007" };
  assert.equal(resolve(refs("ADR-007"), { ...reg, links: [own] }), "");
  assert.match(resolve(refs("ADR-007"), { ...reg, links: [own, { target: "ADR-007", ...strategy }] }), /Referenced in 1 place</);
});
