import fs from "node:fs";
import path from "node:path";
import type { SmartPunctuationOptions } from "satteri";
import type { FieldType, NeedType } from "./registry.ts";

export type NeedsOptions = {
  /** Need types. The key is the ID prefix, e.g. `ADR` for `ADR-001`. */
  types?: Record<string, NeedType>;
  /** The documentations of the site, each with its own IDs: its folder and the address of its pages without Astro's `base`. */
  docs?: { dir: string; url: string }[];
  /** Project name in `needs.json`. */
  project?: string;
};

// The checked options plus what the package needs to know about the site.
export type Resolved = {
  types: Record<string, NeedType>;
  docs: { dir: string; url: string }[];
  project: string;
  root: string;
  base: string;
  trailingSlash: "always" | "never" | "ignore";
  format: "directory" | "file" | "preserve";
  /** Whether the site's Markdown has directives (":::" boxes). */
  directive: boolean;
  /** Whether and how the site's Markdown changes quotes, dashes and dots. Astro makes the anchors of headings from the result. */
  smartPunctuation: boolean | SmartPunctuationOptions;
  /** Set in `astro build`: the files do not change then, and on-demand pages are not resolved. */
  build: boolean;
};

const TYPE_KEYS = ["name", "label", "definedIn", "idStyle", "refStyle", "rowTitle", "fields"];
const FIELD_KEYS = ["values", "link", "required", "when"];

const fail: (message: string) => never = (message) => {
  throw new Error(`astro-needs: ${message}`);
};
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
// A plain object with at most these keys.
const known = (at: string, value: unknown, keys: string[]): void => {
  if (!isObject(value)) fail(`${at}: use { ${keys.join(", ")} }`);
  for (const key of Object.keys(value)) if (!keys.includes(key)) fail(`${at}: unknown option "${key}", use ${keys.join(", ")}`);
};
// A plain object of any keys; `example` shows what to write instead.
const shape = (at: string, value: unknown, example: string): void => {
  if (!isObject(value)) fail(`${at}: use ${example}`);
};
// A required text. Missing, null or blank is "missing", another type is "a text".
const text = (at: string, value: unknown, key: string): string => {
  if (value === undefined || value === null || (typeof value === "string" && !value.trim())) fail(`${at}: "${key}" is missing`);
  if (typeof value !== "string") fail(`${at}: "${key}" is a text`);
  return value;
};
const optionalText = (at: string, value: unknown, key: string): void => {
  if (value != null && typeof value !== "string") fail(`${at}: "${key}" is a text`);
};
// A copy without the null and undefined entries: null counts as not given. Call it after `known`.
const dropNull = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, entry]) => entry != null)) as T;
// "./docs/" and "docs" are the same folder.
export const cleanDir = (dir: string) => path.posix.normalize(dir.replaceAll("\\", "/")).replace(/\/$/, "");
// Whether a path relative from one folder to another points into it.
const inside = (relative: string) => !path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`);

// The fields of one type. Values and "when" values are trimmed and in lower case, except a "when" that names a field with a link (an ID). New objects: the options stay as given.
function checkFields(at: string, defs: Record<string, FieldType>, types: Record<string, NeedType>): Record<string, FieldType> {
  shape(`${at}.fields`, defs, "{ name: { … } }");
  const out: Record<string, FieldType> = {};
  for (const [key, raw] of Object.entries(defs)) {
    const fat = `${at}.fields.${key}`;
    known(fat, raw, FIELD_KEYS);
    const field = dropNull(raw);
    if (!/^[a-z0-9_]+$/.test(key)) fail(`${fat}: write the name in lower case, with "_" for spaces`);
    if (field.link !== undefined && typeof field.link !== "string") fail(`${fat}: "link" is a text`);
    if (field.link !== undefined && !Object.hasOwn(types, field.link)) fail(`${fat}.link: there is no type "${field.link}"`);
    if (field.required !== undefined && typeof field.required !== "boolean") fail(`${fat}: "required" is true or false`);
    if (field.values !== undefined && (!Array.isArray(field.values) || !field.values.length || field.values.some((value) => typeof value !== "string" || !value.trim())))
      fail(`${fat}.values: use a list of texts, e.g. ["open", "closed"]`);
    if (field.when !== undefined) {
      known(`${fat}.when`, field.when, ["field", "value"]);
      text(`${fat}.when`, field.when.field, "field");
      text(`${fat}.when`, field.when.value, "value");
      if (!Object.hasOwn(defs, field.when.field)) fail(`${fat}.when: there is no field "${field.when.field}"`);
    }
    const linked = field.when !== undefined && defs[field.when.field]?.link != null;
    out[key] = {
      ...field,
      ...(field.values && { values: field.values.map((value) => value.trim().toLowerCase()) }),
      ...(field.when && { when: { field: field.when.field, value: linked ? field.when.value.trim() : field.when.value.trim().toLowerCase() } }),
    };
  }
  return out;
}

// The options with defaults, or an error that names the wrong one. Without types only the defaults: nothing is read then.
export function resolveOptions(options: NeedsOptions, root: string): Pick<Resolved, "types" | "docs" | "project"> {
  known("options", options, ["types", "docs", "project"]);
  const given = dropNull(options);
  const types: Record<string, NeedType> = given.types === undefined ? {} : given.types;
  shape("types", types, "{ PREFIX: { name } }");
  if (given.docs !== undefined && !Array.isArray(given.docs)) fail(`docs: use a list, e.g. [{ dir: "src/content/docs", url: "/" }]`);
  const docs = (given.docs ?? [{ dir: "src/content/docs", url: "/" }]).map((doc, i) => {
    const at = `docs[${i}]`;
    known(at, doc, ["dir", "url"]);
    const dir = cleanDir(text(at, doc.dir, "dir"));
    const url = text(at, doc.url, "url");
    if (!url.startsWith("/")) fail(`${at}: "url" must start with "/", e.g. "/docs/"`);
    return { dir, url: url.replace(/\/*$/, "/") };
  });
  const project = given.project ?? "";
  if (typeof project !== "string") fail(`options: "project" is a text`);
  if (!Object.keys(types).length) return { types, docs, project };

  const resolved: Record<string, NeedType> = {};
  for (const [prefix, raw] of Object.entries(types)) {
    const at = `types.${prefix}`;
    if (!/^[A-Z][A-Z0-9]*$/.test(prefix)) fail(`${at}: a prefix has capital letters and digits only, e.g. "REQ"`);
    known(at, raw, TYPE_KEYS);
    const type = dropNull(raw);
    text(at, type.name, "name");
    optionalText(at, type.label, "label");
    if (type.idStyle && !["slug", "number"].includes(type.idStyle)) fail(`${at}.idStyle: use "slug" or "number"`);
    if (type.refStyle && !["id", "name"].includes(type.refStyle)) fail(`${at}.refStyle: use "id" or "name"`);
    optionalText(at, type.rowTitle, "rowTitle");
    if (type.rowTitle && !type.definedIn) fail(`${at}: "rowTitle" needs "definedIn", because a table row does not say which type it is`);
    let definedIn: NeedType["definedIn"];
    if (type.definedIn !== undefined) {
      known(`${at}.definedIn`, type.definedIn, ["file", "section"]);
      const file = text(`${at}.definedIn`, type.definedIn.file, "file");
      text(`${at}.definedIn`, type.definedIn.section, "section");
      const relative = cleanDir(file);
      if (!/\.mdx?$/.test(file) || path.isAbsolute(relative) || relative.startsWith("../"))
        fail(`${at}.definedIn: "file" is a Markdown file relative to "dir", e.g. "decisions.md"`);
      definedIn = { ...type.definedIn, file: relative };
    }
    const fields = type.fields === undefined ? undefined : checkFields(at, type.fields, types);
    resolved[prefix] = { ...type, ...(definedIn && { definedIn }), ...(fields && { fields }) };
  }

  if (!docs.length) fail(`"docs" is empty, add { dir, url }`);
  docs.forEach(({ dir }, i) => {
    if (!fs.statSync(path.resolve(root, dir), { throwIfNoEntry: false })?.isDirectory()) fail(`docs[${i}]: there is no folder "${dir}", set docs: [{ dir, url }]`);
    for (const other of docs.slice(0, i)) {
      const forward = path.relative(path.resolve(root, other.dir), path.resolve(root, dir));
      const backward = path.relative(path.resolve(root, dir), path.resolve(root, other.dir));
      if (forward === "") fail(`docs[${i}]: "${dir}" is listed twice`);
      if (inside(forward) || inside(backward)) fail(`docs[${i}]: "${dir}" and "${other.dir}" contain each other, but each file belongs to one documentation`);
    }
  });
  return { types: resolved, docs, project };
}

// Files that belong to a documentation: Markdown, but nothing that starts with "_" or ".", also not in such a folder (as Astro's glob()).
export const isDocFile = (file: string) => /\.mdx?$/.test(file) && !file.split("/").some((part) => /^[_.]/.test(part));

// The documentation a file belongs to, and its path in there.
export function locate({ root, docs }: Pick<Resolved, "root" | "docs">, file: string): { doc: number; path: string } | undefined {
  for (const [doc, { dir }] of docs.entries()) {
    const relative = path.relative(path.resolve(root, dir), file).replaceAll("\\", "/");
    if (!relative.startsWith("../") && !path.isAbsolute(relative) && isDocFile(relative)) return { doc, path: relative };
  }
  return undefined;
}
