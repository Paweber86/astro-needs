import GithubSlugger from "github-slugger";
import { markdownToMdast, mdxToMdast, type SmartPunctuationOptions } from "satteri";

// Reads Markdown into the few things the registry looks at. Knows the parser, but no need types and no rules.

// A `[[target]]`. References in a table with the same `row` stand in the same table row.
export type Ref = { target: string; row?: number };
// `plain`: only unformatted text. `link`: contains a link of any kind.
export type Cell = { text: string; plain: boolean; link: boolean };
export type Row = { cells: Cell[]; refs: Ref[] };
// `items` are the items of a list: their own text and references; `nested` are the references in their nested lists.
export type Item = { text: string; refs: Ref[]; nested: Ref[] };
// `anchor` is the rendered id of a heading (same text and slugger as Astro, so repeated titles get "-1"); `id` only an explicit {#id}.
// `refs` are all references in the block, in a table also those of its rows.
// `literals` are the X of every `{#X}` that does not define an ID because it does not stand at the end of a heading: it stayed text, or with
// directives it became the `id` of one. Code is not text. `glued` is such an X at the very end of a heading, on a directive.
// `nested` are the explicit IDs of headings below the top level (in a list, quote, box or component). Their anchors are taken too, see below.
// `cut` are the X of every `[[X|text]]` in a table whose `|` ended the cell, so it is no link.
export type Block = { literals?: string[]; nested?: string[]; cut?: string[] } & (
  | { type: "heading"; depth: number; text: string; id?: string; glued?: string; anchor: string; refs: Ref[] }
  // `start` is the source offset of the table: the way to find its place in another tree of the same source (see marks.ts).
  | { type: "table"; start: number; header: string[]; rows: Row[]; refs: Ref[] }
  | { type: "text"; paragraph?: string; items?: Item[]; refs: Ref[] }
);

type Node = {
  type: string;
  value?: string;
  url?: string;
  depth?: number;
  position?: { start: { offset: number }; end: { offset: number } };
  children?: Node[];
  data?: { hProperties?: { id?: unknown } };
  attributes?: { id?: unknown }; // of a directive
};

// Same features the integration enables for rendering, so both see the same tree. `directive` (":::" boxes) is whatever the site has.
const FEATURES = { gfm: true, headingAttributes: true, wikilinks: true };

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
const hasLink = (n: Node): boolean => n.type === "link" || (n.children ?? []).some(hasLink);

// `mdx`: read as MDX. As plain Markdown a component with text would be one block of HTML, and its references would be lost.
// `smartPunctuation` is the site's setting and changes only the anchors; every text stays as written.
type ReadOptions = { mdx?: boolean; directive?: boolean; smartPunctuation?: boolean | SmartPunctuationOptions };
export function readBlocks(source: string, { mdx = false, directive = false, smartPunctuation = false }: ReadOptions = {}): Block[] {
  const parse = (features: object) => (mdx ? mdxToMdast : markdownToMdast)(source, { features: { ...FEATURES, directive, ...features } }) as unknown as Node;
  const root = parse({});
  const slugger = new GithubSlugger();
  // MDX comments and imports are not heading text: `## Notes {/* c */}` is titled "Notes". Other expressions keep their value.
  // With directives, "key:value" is one; Starlight puts those it does not know back as written, so the source is the text.
  const textOf = (n: Node): string => {
    if (n.type === "mdxjsEsm" || isMdxComment(n)) return "";
    if (n.type === "textDirective" || n.type === "leafDirective") {
      const [from, to] = [n.position!.start.offset, n.position!.end.offset];
      const [first, last] = [n.children?.[0], n.children?.at(-1)];
      if (!first || !last) return source.slice(from, to);
      return source.slice(from, first.position!.start.offset) + n.children!.map(textOf).join("") + source.slice(last.position!.end.offset, to);
    }
    return n.value ?? (n.children ?? []).map(textOf).join("");
  };
  // Astro makes an anchor from the text after smart punctuation. Of what that changes only dashes count, the slugger drops quotes and dots
  // in either form. So the file is read a second time only if a heading has "--"; its headings are found by their place in the source.
  const shown = new Map<number, string>();
  if (smartPunctuation && headingsIn(root).some((h) => explicitId(h) === undefined && textOf(h).includes("--"))) {
    for (const h of headingsIn(parse({ smartPunctuation }))) shown.set(h.position!.start.offset, textOf(h));
  }
  const anchorOf = (h: Node) => slugger.slug((shown.get(h.position!.start.offset) ?? textOf(h)).trim());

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
    // Astro gives every heading an anchor, so a heading in a list, box or component takes its slug before the later ones.
    const nested = (node.children ?? []).flatMap(headingsIn).flatMap((h): string[] => {
      const id = explicitId(h);
      if (id !== undefined) return [id];
      anchorOf(h);
      return [];
    });
    const cut = cutIn(node);
    const extra = { ...(found.length && { literals: found }), ...(nested.length && { nested }), ...(cut.length && { cut }) };
    if (node.type === "heading") {
      const text = textOf(node).trim();
      const id = explicitId(node);
      const last = node.children?.at(-1);
      const glued = last && directiveId(last);
      return { type: "heading", depth: node.depth ?? 0, text, id, ...(glued !== undefined && { glued }), anchor: id ?? anchorOf(node), refs, ...extra };
    }
    if (node.type === "table") {
      const [head, ...rows] = node.children ?? [];
      return {
        type: "table",
        start: node.position?.start.offset ?? -1,
        header: (head?.children ?? []).map((c) => textOf(c).trim()),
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
