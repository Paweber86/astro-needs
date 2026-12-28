import { fileURLToPath } from "node:url";
import type { HastPluginDefinition } from "satteri";
import { readBlocks, wikiTarget } from "./markdown.ts";
import { locate, type Resolved } from "./options.ts";
import { definedPrefix, type NeedType } from "./registry.ts";

type Element = { type: string; tagName?: string; properties?: Record<string, unknown>; children?: Element[]; position?: { start: { offset?: number } } };

const element = (tagName: string, properties: Record<string, string | string[]>, text?: string) => ({
  type: "element" as const,
  tagName,
  properties,
  children: text === undefined ? [] : [{ type: "text" as const, value: text }],
});

// The need type whose table rows each top-level table of the file defines, by the table's source offset. The file is read as the registry
// reads it, so a section is the same text there and here. Tables are found by their place in the source, not by their count: the page
// may have more or other tables at the top level (plugins run before this one), and then a count would shift.
// Without such a type nothing is read; an unreadable file marks no rows.
function rowPrefixes(types: Record<string, NeedType>, file: string, source: string, read: { mdx: boolean; directive: boolean }): Map<number, string> {
  const prefixes = new Map<number, string>();
  if (!Object.values(types).some((t) => t.rowTitle && t.definedIn?.file === file)) return prefixes;
  try {
    let section = "";
    for (const block of readBlocks(source, read)) {
      if (block.type === "heading") {
        if (block.depth === 1) section = "";
        if (block.depth === 2) section = block.text;
      } else if (block.type === "table") {
        const prefix = Object.keys(types).find((p) => types[p].rowTitle && types[p].definedIn?.file === file && types[p].definedIn?.section === section);
        if (prefix) prefixes.set(block.start, prefix);
      }
    }
  } catch {
    prefixes.clear();
  }
  return prefixes;
}

// Marks the needs and links of one file while Sätteri renders it. Only that file is known here, and Astro caches the result,
// so everything that depends on other files is left to middleware.ts: `data-need-doc` on links, `<needs-refs>` for "Referenced in".
export function marks(options: Resolved): HastPluginDefinition {
  const { types } = options;
  return {
    name: "astro-needs",
    // Tables are matched to the source by their offset, so the tree needs its positions.
    options: { position: true },
    before(root, ctx) {
      const place = ctx.fileURL && locate(options, fileURLToPath(ctx.fileURL));
      if (!place) return;
      const doc = String(place.doc);
      const isNeed = (id: unknown): id is string => typeof id === "string" && definedPrefix(id, types) !== undefined;
      type Node = Parameters<typeof ctx.setProperty>[0];

      const markLinks = (node: Element) => {
        for (const child of node.children ?? []) {
          const href = child.properties?.href;
          if (child.tagName === "a" && isNeed(href)) {
            if (wikiTarget(href) !== href) ctx.setProperty(child as Node, "href", wikiTarget(href));
            ctx.setProperty(child as Node, "data-need-doc", doc);
          }
          markLinks(child);
        }
      };
      markLinks(root as Element);

      const open: { id: string; level: number }[] = [];
      const refs = ({ id }: { id: string }) => element("needs-refs", { "data-doc": doc, "data-id": id });

      const markRows = (table: Element, prefix: string) => {
        for (const tr of (table.children ?? []).flatMap((part) => part.children ?? [])) {
          const cell = tr.children?.find((c) => c.tagName === "td");
          const id = cell && ctx.textContent(cell as Node).trim();
          if (!id?.startsWith(`${prefix}-`)) continue;
          ctx.setProperty(tr as Node, "id", id);
          ctx.replaceNode(cell!.children![0] as Node, element("span", { className: ["need-id"] }, id));
        }
      };
      // A table is marked where the source has it, so tables that only the page has (in a directive box) shift nothing.
      // `options.directive` is set after marks() is called (see integration.ts), so it is read here.
      const rows = rowPrefixes(types, place.path, ctx.source, { mdx: ctx.sourceFormat === "mdx", directive: options.directive });
      for (const node of root.children as Element[]) {
        const prefix = node.tagName === "table" ? rows.get(node.position?.start.offset ?? -1) : undefined;
        if (prefix) markRows(node, prefix);
      }

      for (const node of root.children as Element[]) {
        const level = Number(/^h([1-6])$/.exec(node.tagName ?? "")?.[1]);
        if (!level) continue;
        // A need ends before the next heading of the same or a higher level.
        while (open.length && level <= open.at(-1)!.level) ctx.insertBefore(node as Node, refs(open.pop()!));
        const id = node.properties?.id;
        if (!isNeed(id)) continue;
        // Name-style needs read as "◎ Title" like their links; the ID moves to the tooltip.
        const named = types[definedPrefix(id, types)!].refStyle === "name";
        ctx.setProperty(node as Node, "className", ["need", ...(named ? ["is-name"] : []), ...[node.properties?.className ?? []].flat()]);
        if (named) ctx.setProperty(node as Node, "title", id);
        open.push({ id, level });
      }
      // The footnotes section comes last; the references of a need that runs to the end stand before it.
      const body = (root.children as Element[]).filter((node) => !(node.tagName === "section" && node.properties?.dataFootnotes));
      const last = body.at(-1);
      if (last && open.length) ctx.insertAfter(last as Node, open.reverse().map(refs));
    },
  };
}
