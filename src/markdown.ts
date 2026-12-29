import { satteriHeadingIdsPlugin } from "@astrojs/markdown-satteri";
import { slug } from "github-slugger";
import { defineMdastPlugin, markdownToHast, markdownToMdast, mdxToHast, mdxToMdast, type Features } from "satteri";

// Reads Markdown into the few things the registry looks at. Knows the parser, but no need types and no rules.

// A `[[target]]`. References in a table with the same `row` stand in the same table row.
export type Ref = { target: string; row?: number };
// `plain`: only unformatted text. `link`: contains a link of any kind.
export type Cell = { text: string; plain: boolean; link: boolean };
export type Row = { cells: Cell[]; refs: Ref[] };
// `items` are the items of a list: their own text and references; `nested` are the references in their nested lists.
export type Item = { text: string; refs: Ref[]; nested: Ref[] };
// `anchor` is the rendered id of a heading, as Astro gives it; `id` only an explicit {#id}.
// `refs` are all references in the block, in a table also those of its rows.
// `literals` are the X of every `{#X}` that does not define an ID because it does not stand at the end of a heading: it stayed text, or with
// directives it became the `id` of one. Code is not text. `glued` is such an X at the very end of a heading, on a directive.
// `nested` are the explicit IDs of headings below the top level (in a list, quote, box or component).
// `cut` are the X of every `[[X|text]]` in a table whose `|` ended the cell, so it is no link.
// `lost` is a "{name}" at the end of a heading: the parser took it for attributes, so it is missing on the page.
export type Block = { literals?: string[]; nested?: string[]; cut?: string[]; lost?: string } & (
  | { type: "heading"; depth: number; text: string; id?: string; glued?: string; anchor: string; refs: Ref[] }
  // `start` is the source offset of the table: the way to find its place in another tree of the same source (see marks.ts).
  | { type: "table"; start: number; header: string[]; headerRefs: Ref[]; rows: Row[]; refs: Ref[] }
  | { type: "text"; paragraph?: string; items?: Item[]; refs: Ref[] }
);

type Node = {
  type: string;
  name?: string | null;
  tagName?: string;
  properties?: { id?: unknown };
  value?: string;
  url?: string;
  depth?: number;
  position?: { start: { offset: number }; end: { offset: number } };
  children?: Node[];
  data?: { hProperties?: Record<string, unknown> };
  attributes?: { id?: unknown }; // of a directive
};

// What the integration switches on for rendering. All other features are whatever the site has, so check and page see the same tree.
const FEATURES = { headingAttributes: true, wikilinks: true };

// In a table `[[ID\|text]]` needs the backslash, but the parser leaves it at the end of the target, in a rendered link as "%5C".
export const wikiTarget = (url: string) => url.replace(/(?:\\|%5C)$/, "");

const isMdxComment = (n: Node) => (n.type === "mdxTextExpression" || n.type === "mdxFlowExpression") && /^\s*\/\*[\s\S]*\*\/\s*$/.test(n.value ?? "");
// "{#X}" directly after a directive, e.g. "redis:cache{#X}" or ":::note{#X}", is its `id` attribute and no text anymore.
const directiveId = (n: Node): string | undefined => (n.type.endsWith("Directive") && typeof n.attributes?.id === "string" ? n.attributes.id : undefined);
const literalsIn = (n: Node): string[] => {
  if (n.type === "text") return [...(n.value ?? "").matchAll(/\{#([^\s{}]+)\}/g)].map((m) => m[1]);
  const id = directiveId(n);
  return [...(id === undefined ? [] : [id]), ...(n.children ?? []).flatMap(literalsIn)];
};
const headingsIn = (n: Node): Node[] => (n.type === "heading" ? [n] : (n.children ?? []).flatMap(headingsIn));
const explicitId = (n: Node): string | undefined => {
  const id = n.data?.hProperties?.id;
  return typeof id === "string" ? id : undefined;
};
// The "{id}" of "GET /users/{id}": attributes without "#", "." or "=" are most likely meant as text.
const lostIn = (h: Node, source: string): string | undefined => {
  const values = Object.values(h.data?.hProperties ?? {});
  if (!values.length || values.some((value) => value !== "")) return undefined;
  return /\{[^{}]*\}/.exec(source.slice(h.children?.at(-1)?.position?.end.offset ?? h.position!.start.offset, h.position!.end.offset))?.[0];
};
const hasLink = (n: Node): boolean => n.type === "link" || (n.children ?? []).some(hasLink);

// The text of a directive without its children: what stands before and after them in the source.
const around = (n: Node, source: string): [string, string] => {
  const [from, to] = [n.position!.start.offset, n.position!.end.offset];
  const [first, last] = [n.children?.[0], n.children?.at(-1)];
  return first && last ? [source.slice(from, first.position!.start.offset), source.slice(last.position!.end.offset, to)] : [source.slice(from, to), ""];
};
// Directives as they are on the page: Astro and Starlight put a text directive nobody knows, "key:value", back as written, and a box
// keeps its content.
const directives = defineMdastPlugin({
  name: "astro-needs-directives",
  textDirective(node, ctx) {
    const [before, after] = around(node as unknown as Node, ctx.source);
    ctx.replaceNode(node, [{ type: "text", value: before }, ...node.children, { type: "text", value: after }]);
  },
  containerDirective(node, ctx) {
    ctx.setProperty(node, "data", { ...node.data, hName: "div" });
  },
});

// `mdx`: read as MDX. As plain Markdown a component with text would be one block of HTML, and its references would be lost.
// `features` are the site's. `frontmatter` is for headings that show one of its values.
type ReadOptions = { mdx?: boolean; features?: Features; frontmatter?: Record<string, unknown> };
export function readBlocks(source: string, { mdx = false, features = {}, frontmatter = {} }: ReadOptions = {}): Block[] {
  // Every text stays as written, without smart punctuation. Only the anchors come from the text as the page shows it.
  const root = (mdx ? mdxToMdast : markdownToMdast)(source, { features: { ...features, ...FEATURES, smartPunctuation: false } }) as unknown as Node;
  // MDX comments and imports are not heading text: `## Notes {/* c */}` is titled "Notes". Other expressions keep their value.
  const textOf = (n: Node): string => {
    if (n.type === "mdxjsEsm" || isMdxComment(n)) return "";
    if (n.type === "break" || n.name === "br") return " ";
    if (n.type === "html") return /^<br\s*\/?>$/i.test(n.value ?? "") ? " " : "";
    if (n.type === "textDirective" || n.type === "leafDirective") {
      const [before, after] = around(n, source);
      return before + (n.children ?? []).map(textOf).join("") + after;
    }
    return n.value ?? (n.children ?? []).map(textOf).join("");
  };
  // Astro's own plugin gives the ids, so nothing about them is repeated here. The headings are found by their place in the source.
  const anchors = new Map<number, string>();
  if (headingsIn(root).some((h) => explicitId(h) === undefined)) {
    const collect = (n: Node): void => {
      const id = n.properties?.id;
      if (/^h[1-6]$/.test(n.tagName ?? "") && n.position && typeof id === "string") anchors.set(n.position.start.offset, id);
      n.children?.forEach(collect);
    };
    collect(
      (mdx ? mdxToHast : markdownToHast)(source, {
        features: { ...features, ...FEATURES },
        position: true,
        mdastPlugins: [directives],
        hastPlugins: [satteriHeadingIdsPlugin()],
        data: { astro: { frontmatter, headings: [], localImagePaths: new Set(), remoteImagePaths: new Set() } },
      }) as unknown as Node,
    );
  }
  const anchorOf = (h: Node) => explicitId(h) ?? anchors.get(h.position!.start.offset) ?? slug(textOf(h));

  // Only wikilinks (`[[ID]]`) are references; ordinary Markdown links are not.
  const refsIn = (node: Node, row?: number): Ref[] => {
    const offset = node.position?.start.offset;
    if (node.type === "tableRow") row = offset;
    const own = node.type === "link" && node.url && offset !== undefined && source.startsWith("[[", offset);
    return [
      ...(own ? [{ target: wikiTarget(node.url!), ...(row !== undefined && { row }) }] : []),
      ...(node.children ?? []).flatMap((child) => refsIn(child, row)),
    ];
  };
  // The text of a cell that ends in "[[X" while the row goes on with "]]". A "`" before it means code, a "\" plain text.
  const cutIn = (n: Node): string[] => {
    if (n.type !== "tableRow") return (n.children ?? []).flatMap(cutIn);
    return (n.children ?? []).flatMap((c) => {
      const last = c.children?.at(-1);
      if (last?.type !== "text") return [];
      const target = /^[^`]*(?<!\\)\[\[([^[\]`]+)$/.exec(source.slice(last.position!.start.offset, last.position!.end.offset))?.[1].trim();
      return target && source.slice(c.position!.end.offset, n.position!.end.offset).includes("]]") ? [target] : [];
    });
  };
  const cell = (n: Node): Cell => ({ text: textOf(n).trim(), plain: (n.children ?? []).every((c) => c.type === "text"), link: hasLink(n) });

  return (root.children ?? []).map((node): Block => {
    const refs = refsIn(node);
    const found = literalsIn(node);
    const nested = (node.children ?? []).flatMap(headingsIn).flatMap((h) => explicitId(h) ?? []);
    const lost = headingsIn(node).map((h) => lostIn(h, source)).find((text) => text !== undefined);
    const cut = cutIn(node);
    const extra = { ...(found.length && { literals: found }), ...(nested.length && { nested }), ...(cut.length && { cut }), ...(lost !== undefined && { lost }) };
    if (node.type === "heading") {
      const text = textOf(node).trim();
      const id = explicitId(node);
      const last = node.children?.at(-1);
      const glued = last && directiveId(last);
      return { type: "heading", depth: node.depth ?? 0, text, id, ...(glued !== undefined && { glued }), anchor: anchorOf(node), refs, ...extra };
    }
    if (node.type === "table") {
      const [head, ...rows] = node.children ?? [];
      return {
        type: "table",
        start: node.position?.start.offset ?? -1,
        header: (head?.children ?? []).map((c) => textOf(c).trim()),
        headerRefs: head ? refsIn(head) : [],
        rows: rows.map((r) => ({ cells: (r.children ?? []).map(cell), refs: refsIn(r) })),
        refs,
        ...extra,
      };
    }
    if (node.type === "list") {
      const item = ({ children = [] }: Node): Item => {
        const own = children.filter((c) => c.type !== "list");
        const nested = children.filter((c) => c.type === "list");
        return { text: own.map(textOf).join("\n").trim(), refs: own.flatMap((c) => refsIn(c)), nested: nested.flatMap((c) => refsIn(c)) };
      };
      return { type: "text", items: (node.children ?? []).map(item), refs, ...extra };
    }
    return { type: "text", ...(node.type === "paragraph" && { paragraph: textOf(node).trim() }), refs, ...extra };
  });
}
