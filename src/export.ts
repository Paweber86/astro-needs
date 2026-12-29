import type { Registry } from "./registry.ts";

// The needs.json format of Sphinx-Needs, so its `needimport` and `needs_external_needs` can read our needs:
// https://github.com/useblocks/sphinx-needs/blob/master/packages/ub-needs-exchange/design/exchange-contract.md
// `docname` is the page of a need without `.html`; Sphinx-Needs links to <base_url>/<docname>.html#<ID>.
// `referencedBy` is our addition: it also holds the places in running text, which have no ID for `links_back`.
// It stands next to `needs` because Sphinx-Needs warns about unknown keys inside a need, but ignores them there.
export function needsFile({ needs, links }: Registry, { project, docname }: { project: string; docname: (slug: string) => string }) {
  const pairs = links.filter((l) => l.from && l.from !== l.target);
  const records = [...needs.values()].map((need) => ({
    id: need.id,
    type: need.prefix.toLowerCase(),
    title: need.title,
    content: need.body,
    ...(need.fields?.status && { status: need.fields.status }), // a core field of Sphinx-Needs; other fields it would warn about
    docname: docname(need.slug),
    sections: [need.section, need.chapterTitle],
    links: [...new Set(pairs.filter((l) => l.from === need.id).map((l) => l.target))],
    links_back: [...new Set(pairs.filter((l) => l.target === need.id).map((l) => l.from))],
  }));
  const referencedBy = Object.fromEntries(
    records.map(({ id }) => [id, links.filter((l) => l.target === id).map(({ target, row, ...place }) => place)]),
  );
  // The docs have no version; Sphinx-Needs names the version "" in that case.
  return { project, current_version: "", versions: { "": { needs: Object.fromEntries(records.map((r) => [r.id, r])), referencedBy } } };
}
