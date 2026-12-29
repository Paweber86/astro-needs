import type { Registry } from "./registry.ts";

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Where a page is on the site, or a place in it.
export type Href = (slug: string, anchor?: string) => string;
// The needs of one documentation and the addresses of its pages.
export type Doc = { reg: Registry; href: Href };

// Referencing places as a small tree: one group per need type ("Decisions") and per page,
// the places below it. A reference to a whole page makes the group's label a link to that page.
export function backlinks(reg: Registry, id: string, href: Href): string {
  const groups = new Map<string, { label: string; page?: string; items: Map<string, string> }>();
  const places = new Set<string>(); // one per distinct address
  const group = (key: string, label: string) => {
    const found = groups.get(key) ?? { label, items: new Map<string, string>() };
    groups.set(key, found);
    return found;
  };
  for (const link of reg.links) {
    if (link.target !== id || link.from === id) continue; // a need does not refer to itself
    const from = link.from ? reg.needs.get(link.from) : undefined;
    if (from) {
      const url = esc(href(from.slug, from.id));
      const name = reg.types[from.prefix].name;
      group(`type:${from.prefix}`, esc(`${capital(name)}s`)).items.set(
        url,
        `<a href="${url}"><span>${esc(from.title)}</span><span class="need-id">${from.id}</span></a>`,
      );
      places.add(url);
    } else if (link.section) {
      const url = esc(href(link.slug, link.anchor));
      group(`page:${link.slug}`, esc(link.chapterTitle)).items.set(url, `<a href="${url}">${esc(link.section)}</a>`);
      places.add(url);
    } else {
      const url = esc(href(link.slug));
      group(`page:${link.slug}`, esc(link.chapterTitle)).page = url;
      places.add(url);
    }
  }
  if (!places.size) return "";
  const count = places.size;
  // Type groups (decisions) first, then pages in the order they were found.
  const ordered = [...groups].sort(([a], [b]) => Number(b.startsWith("type:")) - Number(a.startsWith("type:")));
  const tree = ordered
    .map(([, g]) => {
      const children = [...g.items.values()];
      const label = g.page ? `<a href="${g.page}">${g.label}</a>` : `<span>${g.label}</span>`;
      return `<li>${label}${children.length ? `<ul>${children.map((c) => `<li>${c}</li>`).join("")}</ul>` : ""}</li>`;
    })
    .join("");
  return `<details class="need-refs"><summary>Referenced in ${count} ${count === 1 ? "place" : "places"}</summary><ul class="ref-tree">${tree}</ul></details>`;
}

// A bare [[ID]] (link text = ID) reads as the type's refStyle; a link with its own text keeps it.
// `attributes` are the link's own; an ordinary link keeps them without the mark.
function needLink(reg: Registry, id: string, text: string, href: Href, attributes: string): string {
  const need = reg.needs.get(id);
  if (!need) return `<a${attributes.replace(DOC, "")}>${text}</a>`; // an ordinary link that only looks like an ID
  const type = reg.types[need.prefix];
  const kind = ` data-kind="${esc(type.label || capital(type.name))}"`;
  const shortBody = [...need.body].length > 240 ? `${[...need.body].slice(0, 240).join("")}…` : need.body;
  const body = need.body ? ` data-body="${esc(shortBody)}"` : "";
  const url = esc(href(need.slug, need.id));
  if (text !== id) return `<a class="need-ref" href="${url}" title="${esc(need.title)}"${kind}${body}>${text}</a>`;
  return type.refStyle === "name"
    ? `<a class="need-ref is-name" href="${url}" title="${need.id}"${kind}${body}>${esc(need.title)}</a>`
    : `<a class="need-ref is-id" href="${url}" title="${esc(need.title)}"${kind}${body}>${need.id}</a>`;
}

const attribute = (attributes: string, name: string) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attributes)?.[1] ?? "";

// One marked link: a start tag with well-formed attributes (quoted values may contain ">") that
// carries data-need-doc, up to its </a>. Only such a tag matches, so other "<a" text, in scripts,
// comments or unmarked links, neither matches nor hides a mark after it.
const ATTRIBUTE = /(?:\s+[^\s"'<>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'<>=`]+))?)/.source;
const LINK = new RegExp(`<a(${ATTRIBUTE}*?\\s+data-need-doc="[^"]*"${ATTRIBUTE}*\\s*)>([\\s\\S]*?)<\\/a>`, "g");
const DOC = /\s+data-need-doc="[^"]*"/;

export const hasMarks = (html: string) => /<needs-refs\s/.test(html) || html.search(LINK) >= 0;

// Replaces the marks that marks.ts left in a page. `doc` gives a documentation by its place in `docs`.
export function resolveMarks(html: string, doc: (index: number) => Doc): string {
  return html
    .replace(/<needs-refs\s([^>]*)>\s*<\/needs-refs>/g, (_, attributes: string) => {
      const { reg, href } = doc(Number(attribute(attributes, "data-doc")));
      return backlinks(reg, attribute(attributes, "data-id"), href);
    })
    .replace(LINK, (_, attributes: string, text: string) => {
      const { reg, href } = doc(Number(attribute(attributes, "data-need-doc")));
      return needLink(reg, attribute(attributes, "href"), text, href, attributes);
    });
}
