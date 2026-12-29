import { readBlocks, type Block, type Item, type Ref, type Row } from "./markdown.ts";
import type { Resolved } from "./options.ts";

export type IdStyle = "slug" | "number";
// A field of a need: an item "Name: value" in the first list below its heading.
export type FieldType = {
  /** The allowed values. Upper and lower case count as the same; a need gets the value as written here. */
  values?: string[];
  /** The value is one [[ID]] with this prefix. */
  link?: string;
  /** Every need of the type has it. */
  required?: boolean;
  /** Belongs to needs with this value in another field: required there, an error elsewhere. */
  when?: { field: string; value: string };
};
// A type of need. The key under which a project lists it is its ID prefix.
export type NeedType = {
  /** Names the type in build messages ("goal") and, in plural, above its backlinks. */
  name: string;
  /** Explains the ID prefix; the name with a capital letter if missing. Not shown on the page: links carry it as `data-kind`, for your own CSS or scripts. */
  label?: string;
  /**
   * The only place that may define needs of this type: a `##` section of a file, relative to `dir` in `docs`.
   * There every `###` heading must have an ID, or with `rowTitle` every table row. Without it, any heading may define a need. Required with `rowTitle`.
   */
  definedIn?: { file: string; section: string };
  /** The ID the build suggests where one is missing: "slug" (default) from the title, "number" the next number. Both forms are valid. */
  idStyle?: IdStyle;
  /** How a bare [[ID]] link reads: "id" (default) keeps the ID as a short badge, "name" shows the need's title. */
  refStyle?: RefStyle;
  /** Without it a heading of any level with {#ID} defines a need. With it a table row does: the ID stands in the first column, "ID", the title in the column named here. */
  rowTitle?: string;
  /** Fields that are read and checked. Key = name in lower case, "_" for spaces. Only for needs defined by a heading. */
  fields?: Record<string, FieldType>;
};
export type RefStyle = "id" | "name";

export type Need = {
  id: string; prefix: string; title: string; slug: string; chapterTitle: string; section: string; body: string;
  row?: true; // defined by a table row instead of a heading
  fields?: Record<string, string>; // see NeedType.fields; the ID for a link field
};
// `anchor` is the rendered id of `section`.
// `row` is set for links in a table: links of one page with the same value share a table row.
// `field` names the relation if the link is the value of a field.
export type Link = { target: string; slug: string; chapterTitle: string; section: string; anchor: string; from?: string; row?: number; field?: string };
export type Registry = { types: Record<string, NeedType>; needs: Map<string, Need>; links: Link[] };
// `source` is the Markdown without frontmatter, `path` the file relative to its folder in `docs`, `file` the path shown in error messages.
export type Source = { slug: string; title: string; source: string; path: string; file: string; frontmatter?: Record<string, unknown> };

const kebab = (s: string) =>
  s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const loose = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/(^|\D)0+(?=\d)/g, "$1");
const numberOf = (prefix: string, id: string) => Number(new RegExp(`^${prefix}-0*(\\d+)$`).exec(id)?.[1] ?? Number.NaN);
const validId = (prefix: string) => new RegExp(`^${prefix}-[a-z0-9]+(?:-[a-z0-9]+)*$`);
const keyOf = (name: string) => name.trim().toLowerCase().replace(/\s+/g, "_");
const nameOf = (key: string) => key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, " ");
const same = (a: string | undefined, b: string) => a?.toLowerCase() === b.toLowerCase();
const orList = (values: string[]) => values.join(", ").replace(/, ([^,]*)$/, " or $1");

// A heading ID defines a need only if it starts with "<PREFIX>-" exactly; everything else is an ordinary anchor.
export const definedPrefix = (id: string, types: Record<string, NeedType>) => Object.keys(types).find((p) => id.startsWith(`${p}-`));

// Every block with the `##` section it stands in, a heading of level 2 in its own. A level-1 heading ends the section.
export function* inSections(blocks: Block[]): Generator<{ block: Block; section: string; anchor: string }> {
  let [section, anchor] = ["", ""];
  for (const block of blocks) {
    if (block.type === "heading" && block.depth === 1) [section, anchor] = ["", ""];
    if (block.type === "heading" && block.depth === 2) [section, anchor] = [block.text, block.anchor];
    yield { block, section, anchor };
  }
}
const isPlace = ({ definedIn }: NeedType, path: string, section: string) => definedIn?.file === path && definedIn.section === section;
// The type whose needs are the table rows of this section.
export const rowPrefix = (types: Record<string, NeedType>, path: string, section: string) =>
  Object.keys(types).find((p) => types[p].rowTitle && isPlace(types[p], path, section));

// A wikilink target names a need type by prefix, case-insensitively, so typos can get a did-you-mean hint.
function linkPrefix(id: string, types: Record<string, NeedType>): string | undefined {
  const up = id.toUpperCase();
  return Object.keys(types)
    .sort((a, b) => b.length - a.length)
    .find((p) => up.startsWith(p) && !/[A-Z]/.test(up.charAt(p.length)));
}

// Parser messages do not say which file they are about.
export function naming<T>(file: string, read: () => T): T {
  try {
    return read();
  } catch (e) {
    throw new Error(`${file}: ${e instanceof Error ? e.message : e}`, { cause: e });
  }
}

// MDX fails on a misplaced {#ID} before the rules run. The parser names its place ("line:column: …"): the first {#<prefix>-…} on that line says what is wrong.
function misplaced(source: string, error: unknown, types: Record<string, NeedType>): string | undefined {
  const line = /^(\d+):\d+:/.exec(error instanceof Error ? error.message : "")?.[1];
  if (!line) return undefined;
  const text = source.split("\n")[Number(line) - 1] ?? "";
  const id = [...text.matchAll(/\{#([^\s{}]+)\}/g)].map((m) => m[1]).find((x) => definedPrefix(x, types));
  if (id === undefined) return undefined;
  return /^\s*#{1,6}\s/.test(text) ? `{#${id}} must stand at the end of the heading` : `{#${id}} defines nothing here, write [[${id}]] to link to it`;
}

// A renamed section or a typo in `definedIn` would silently drop all needs of the type. Each place must exist in one of the documentations.
export function checkPlaces(docs: Source[][], { types, features, docs: folders }: Pick<Resolved, "types" | "features" | "docs">): void {
  for (const [prefix, { definedIn }] of Object.entries(types)) {
    if (!definedIn) continue;
    const at = `astro-needs: types.${prefix}.definedIn`;
    const files = docs.flat().filter((f) => f.path === definedIn.file);
    if (!files.length) throw new Error(`${at}: there is no file "${definedIn.file}" in ${orList(folders.map((d) => d.dir))}`);
    const exists = files.some(({ source, path }) => {
      try {
        return [...inSections(readBlocks(source, { mdx: path.endsWith(".mdx"), features }))].some((b) => b.section === definedIn.section);
      } catch {
        return true; // buildRegistry reads the file again and names the error
      }
    });
    if (!exists) throw new Error(`${at}: there is no section "## ${definedIn.section}" in ${orList(files.map((f) => f.file))}`);
  }
}

export function buildRegistry(files: Source[], types: Record<string, NeedType>, { features }: Partial<Pick<Resolved, "features">> = {}): Registry {
  const needs = new Map<string, Need>();
  const sources = new Map<string, Source>(); // the file that defines a need
  const links: (Link & { at: string })[] = [];
  const missing: { at: string; prefix: string; title: string; id?: string; row?: boolean }[] = [];

  for (const file of files) {
    const { slug, title: chapterTitle, source, path, file: at, frontmatter } = file;
    let section = "";
    let anchor = "";
    const open: { need: Need; depth: number; listSeen: boolean }[] = []; // the need headings around the current block, innermost last
    let current: Need | undefined;
    let afterHeading = false;

    const collect = (refs: Ref[], field?: string) => {
      for (const { target, row } of refs) {
        if (!linkPrefix(target, types)) throw new Error(`${at}: [[${target}]] is not a need ID; use a normal Markdown link`);
        links.push({ at, target, slug, chapterTitle, section, anchor, from: current?.id, ...(row !== undefined && { row }), ...(field && { field }) });
      }
    };

    const define = (id: string, prefix: string, title: string, row?: true): Need => {
      const first = sources.get(id);
      if (first) throw new Error(`${at}: duplicate need ID "${id}", first defined in ${first.path}`);
      sources.set(id, file);
      const need: Need = { id, prefix, title, slug, chapterTitle, section, body: "", ...(row && { row }) };
      needs.set(id, need);
      return need;
    };

    // A need defined by a table row; every reference in the row comes from it.
    const collectRow = ({ cells, refs }: Row, prefix: string, titleColumn: number) => {
      const id = cells[0]?.text ?? "";
      // References in brackets, "Provider outage ([[ADR-003]])", are links, not part of the title. Other brackets are.
      const targets = new Set(refs.map((r) => r.target));
      const title = (cells[titleColumn]?.text ?? "")
        .replace(/\s*\(([^()]*)\)/g, (all, inner: string) => (inner.split(/,\s*/).every((id) => targets.has(id)) ? "" : all))
        .trim();
      if (cells[0]?.link) throw new Error(`${at}: write ${id} in the ID column without [[ ]], the row defines it`);
      if (cells[0] && !cells[0].plain) throw new Error(`${at}: write ${id} in the ID column as plain text, without formatting`);
      if (!id) {
        missing.push({ at, prefix, title, row: true });
        return;
      }
      if (!validId(prefix).test(id)) throw new Error(`${at}: invalid need ID "${id}" in the ID column, expected ${prefix}-<number>`);
      current = define(id, prefix, title, true);
      collect(refs);
      current = open.at(-1)?.need;
    };

    // The first list of a need: configured fields go onto the need, everything else stays text.
    const collectFields = (need: Need, items: Item[]) => {
      for (const { text, refs, nested } of items) {
        const [, name = "", value = ""] = /^([^:\n]+):\s*([\s\S]*)$/.exec(text) ?? [];
        const key = keyOf(name);
        const field = Object.entries(types[need.prefix].fields ?? {}).find(([k]) => k === key)?.[1];
        // An empty item is not given; only a field with a link says at once what is missing.
        if (field && (field.link || value.trim())) {
          if (need.fields?.[key] !== undefined) throw new Error(`${at}: ${need.id} has "${nameOf(key)}" twice, keep one`);
          if (field.link && (refs.length !== 1 || linkPrefix(refs[0].target, types) !== field.link)) {
            throw new Error(`${at}: ${need.id}: "${nameOf(key)}" needs exactly one [[${field.link}-…]]`);
          }
          need.fields = { ...need.fields, [key]: field.link ? refs[0].target : (field.values?.find((v) => same(v, value.trim())) ?? value.trim()) };
        }
        collect(refs, field?.link ? key : undefined);
        collect(nested);
      }
    };

    // An ID in the wrong place defines nothing and would stay visible as text.
    const checkLiterals = (block: Block, prefix?: string) => {
      const wrong = block.literals?.find((id) => definedPrefix(id, types));
      if (!wrong) return;
      if (block.type === "heading") {
        // At the end, but the word before it has a colon and made it part of a directive.
        throw new Error(wrong === block.glued ? `${at}: put a space before {#${wrong}}` : `${at}: {#${wrong}} must stand at the end of the heading`);
      }
      const ids = block.type === "table" && prefix ? block.rows.map((r) => r.cells[0]?.text ?? "") : [];
      const inIdColumn = ids.map((text) => new RegExp(`\\{#(${prefix}-[^\\s{}]+)\\}`).exec(text)?.[1]).find((id) => id !== undefined);
      if (inIdColumn) throw new Error(`${at}: write ${inIdColumn} in the ID column without {# }`);
      throw new Error(`${at}: {#${wrong}} defines nothing here, write [[${wrong}]] to link to it`);
    };

    const blocks = naming(at, () => {
      try {
        return readBlocks(source, { mdx: path.endsWith(".mdx"), features, frontmatter });
      } catch (e) {
        const wrong = path.endsWith(".mdx") && misplaced(source, e, types);
        if (!wrong) throw e;
        throw new Error(wrong, { cause: e });
      }
    });
    for (const place of inSections(blocks)) {
      const { block } = place;
      ({ section, anchor } = place);
      if (block.lost) {
        const text = block.lost.replace("{", "\\{").replace("}", "\\}");
        throw new Error(`${at}: ${block.lost} at the end of a heading would be missing on the page, write ${text}`);
      }
      const other = block.cut?.find((target) => !linkPrefix(target, types));
      if (other) throw new Error(`${at}: [[${other}|…]] is not a need ID; use a normal Markdown link`);
      const cut = block.cut?.[0];
      if (cut) throw new Error(`${at}: in a table write [[${cut}\\|…]] with a backslash, because | ends the cell`);
      const stray = block.nested?.find((id) => definedPrefix(id, types));
      if (stray) throw new Error(`${at}: {#${stray}} stands in a list, quote, box or component, move the heading out of it to define a need`);
      if (block.type === "heading") {
        const { depth, text: title, id } = block;
        const prefix = id === undefined ? undefined : definedPrefix(id, types);
        while (open.length && depth <= open.at(-1)!.depth) open.pop();
        current = open.at(-1)?.need;
        afterHeading = false;
        checkLiterals(block);

        if (id !== undefined && prefix) {
          const type = types[prefix];
          if (type.rowTitle) {
            throw new Error(`${at}: ${id} is a heading, but a ${type.name} is a table row in ${type.definedIn?.file}, section "${type.definedIn?.section}"`);
          }
          if (!validId(prefix).test(id)) throw new Error(`${at}: invalid need ID "${id}", expected ${prefix}-<lowercase-name>`);
          if (type.definedIn && !isPlace(type, path, section)) {
            throw new Error(`${at}: ${id} defined here, but ${prefix} belongs in ${type.definedIn.file}, section "${type.definedIn.section}" (see definedIn)`);
          }
          if (open.at(-1)) open.at(-1)!.listSeen = true; // a need inside a need ends the first list of the one around it
          current = define(id, prefix, title);
          open.push({ need: current, depth, listSeen: false });
          afterHeading = true;
        } else if (depth === 3) {
          const owner = Object.entries(types).find(([, t]) => !t.rowTitle && isPlace(t, path, section));
          if (owner) missing.push({ at, prefix: owner[0], title, id });
        }
        collect(block.refs);
        continue;
      }

      const prefix = block.type === "table" ? rowPrefix(types, path, section) : undefined;
      checkLiterals(block, prefix);
      // The first paragraph, also after a list of fields.
      if (afterHeading && current && block.type === "text" && block.paragraph) {
        current.body = block.paragraph;
        afterHeading = false;
      }
      const top = open.at(-1);
      if (top && !top.listSeen && block.type === "text" && block.items) {
        top.listSeen = true;
        collectFields(top.need, block.items);
        continue;
      }
      if (block.type === "table" && prefix) {
        const { rowTitle } = types[prefix];
        const titleColumn = block.header.indexOf(rowTitle!);
        if (block.header[0] !== "ID") {
          throw new Error(`${at}: the table in "${section}" needs a first column "ID" with one ${prefix}-<number> per row, e.g. ${prefix}-001`);
        }
        if (titleColumn < 0) {
          throw new Error(`${at}: the table in "${section}" needs a column "${rowTitle}", found ${block.header.map((h) => `"${h}"`).join(", ")}`);
        }
        collect(block.headerRefs);
        for (const row of block.rows) collectRow(row, prefix, titleColumn);
        continue;
      }
      collect(block.refs);
    }
  }

  const nextNumber = (prefix: string) => {
    const used = [...needs.values()]
      .filter((n) => n.prefix === prefix)
      .map((n) => numberOf(prefix, n.id))
      .filter(Number.isFinite);
    // Skip numbers a link still uses: a leftover [[R-003]] must fail as unknown, not point to a new R-003.
    const linked = new Set(links.map((l) => numberOf(prefix, l.target)));
    let next = Math.max(0, ...used) + 1;
    while (linked.has(next)) next++;
    return next;
  };

  const m = missing[0];
  if (m) {
    const type = types[m.prefix];
    const suggestion =
      type.idStyle === "number"
        ? `${m.prefix}-${String(nextNumber(m.prefix)).padStart(3, "0")}`
        : `${m.prefix}-${kebab(m.title) || "<short-name>"}`;
    if (m.row) throw new Error(`${m.at}: ${type.name} "${m.title}" has no ID, add ${suggestion} in the ID column`);
    throw new Error(
      m.id
        ? `${m.at}: ${type.name} "${m.title}" has no need ID, replace {#${m.id}} with {#${suggestion}}`
        : `${m.at}: ${type.name} "${m.title}" has no ID, add {#${suggestion}}`,
    );
  }

  const where = "to the first list below its heading";
  for (const need of needs.values()) {
    if (need.row) continue; // rows have columns, not fields
    const at = sources.get(need.id)!.file;
    for (const [key, { values, link, required, when }] of Object.entries(types[need.prefix].fields ?? {})) {
      const name = nameOf(key);
      const value = need.fields?.[key];
      const applies = when && same(need.fields?.[when.field], when.value);
      if (value === undefined) {
        if (applies) throw new Error(`${at}: ${need.id} is ${when.value}, add "- ${name}: ${link ? `[[${link}-…]]` : "…"}" ${where}`);
        if (required) throw new Error(`${at}: ${need.id} has no ${name}, add "- ${name}: ${values?.join(" | ") ?? "…"}" ${where}`);
      } else if (values && !values.some((v) => same(v, value))) {
        throw new Error(`${at}: ${need.id} has the unknown ${name} "${value}", use ${orList(values)}`);
      } else if (when && !applies) {
        const other = need.fields?.[when.field];
        const reason = other === undefined ? `it has no ${nameOf(when.field)}` : `its ${nameOf(when.field)} is "${other}"`;
        throw new Error(`${at}: ${need.id} has "${name}", but ${reason}; set "- ${nameOf(when.field)}: ${when.value}"`);
      }
    }
  }

  for (const link of links) {
    if (needs.has(link.target)) continue;
    const near = [...needs.keys()].find((id) => loose(id) === loose(link.target));
    throw new Error(`${link.at}: unknown need "${link.target}"${near ? `, did you mean "${near}"?` : ""}`);
  }

  return { types, needs, links: links.map(({ at: _at, ...link }) => link) };
}
