// Reads the Markdown files. Runs outside Vite's bundle (see integration.ts), so it must not import a virtual module.
import fs from "node:fs";
import path from "node:path";
import { parseFrontmatter } from "astro/markdown";
import { slug as slugify } from "github-slugger";
import type { Href } from "./html.ts";
import { readBlocks } from "./markdown.ts";
import { isDocFile, type Resolved } from "./options.ts";
import { buildRegistry, checkPlaces, naming, type Registry, type Source } from "./registry.ts";

// Same as the default of Astro's glob() loader: the slug of a file is its path, the page of an index file its folder. Only for the index
// file at the top glob() says "index"; Starlight and the route in the README show it at the address of the folder, so it is "" here.
function slugOf(file: string, frontmatter: Record<string, unknown>): string {
  if (frontmatter.slug) return String(frontmatter.slug).replace(/^\/+|\/+$/g, "");
  return file.replace(/\.mdx?$/, "").split("/").map((part) => slugify(part)).join("/").replace(/(^|\/)index$/, "");
}

// A folder named like a file is no file. A link that cannot be followed is read, and the read fails with its name.
const isFile = (file: string) => {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return true;
  }
};

function readDoc({ root, docs, features }: Resolved, doc: number): Source[] {
  const { dir } = docs[doc];
  const folder = path.resolve(root, dir);
  return (fs.readdirSync(folder, { recursive: true }) as string[])
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => isDocFile(file) && isFile(path.join(folder, file)))
    .sort((a, b) => (a < b ? -1 : 1))
    .map((file) => {
      const at = `${dir}/${file}`;
      const { frontmatter, content } = naming(at, () => parseFrontmatter(fs.readFileSync(path.join(folder, file), "utf8"), { frontmatter: "empty-with-lines" }));
      // The title lookup reports nothing: buildRegistry reads the file again and names the error.
      const heading = () => {
        try {
          return readBlocks(content, { mdx: file.endsWith(".mdx"), features }).find((b) => b.type === "heading" && b.depth === 1);
        } catch {
          return undefined;
        }
      };
      const first = frontmatter.title ? undefined : heading();
      const title = String(frontmatter.title || (first?.type === "heading" ? first.text : "") || path.basename(file).replace(/\.mdx?$/, ""));
      return { slug: slugOf(file, frontmatter), title, source: content, path: file, file: at, frontmatter };
    });
}

const cache = new Map<number, Registry>();

// The checked needs of one documentation. `keep` during a build, where files do not change; the dev server reads them again.
export function load(options: Resolved, doc: number, keep: boolean, files?: Source[]): Registry {
  const known = keep && cache.get(doc);
  if (known) return known;
  const registry = buildRegistry(files ?? readDoc(options, doc), options.types, options);
  if (keep) cache.set(doc, registry);
  return registry;
}

// Checks every documentation, so a mistake fails the build even if no page shows it.
export function loadAll(options: Resolved): void {
  cache.clear();
  const docs = options.docs.map((_, doc) => readDoc(options, doc));
  checkPlaces(docs, options);
  docs.forEach((files, doc) => load(options, doc, true, files));
}

// Where a page is on the site, or a place in it. Same rules as Astro's own addresses.
export function hrefOf({ base, docs, trailingSlash, format }: Resolved, doc: number): Href {
  const { url } = docs[doc];
  return (slug, anchor) => {
    const page = `${base.replace(/\/$/, "")}${url}${slug}`.replace(/\/$/, "");
    const home = url === "/" && !slug; // the root of the site is a folder in every format
    const end = home ? (trailingSlash === "never" && page ? "" : "/") : format === "file" ? ".html" : trailingSlash === "always" || (trailingSlash === "ignore" && format === "directory") ? "/" : "";
    return `${page}${end}${anchor === undefined ? "" : `#${anchor}`}`;
  };
}

// The page as `docname` in needs.json: the built file without `.html`.
export function docnameOf({ docs, format }: Resolved, doc: number): (slug: string) => string {
  const { url } = docs[doc];
  return (slug) => {
    if (url === "/" && !slug) return "index";
    const folder = (slug ? `${url}${slug}` : url).replace(/\/$/, ""); // "/examples/shop" for the index of that folder
    return (format === "directory" ? `${folder}/index` : folder).slice(1);
  };
}
