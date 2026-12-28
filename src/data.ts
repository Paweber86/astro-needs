import options from "virtual:astro-needs/options";
import { hrefOf, load } from "virtual:astro-needs/load";
import { cleanDir } from "./options.ts";

export type Need = {
  id: string;
  /** Key of its type in the config, e.g. "ADR". */
  prefix: string;
  title: string;
  /** Text of the first paragraph below its heading; "" for a table row. */
  body: string;
  /** Page that defines it, as in Astro's content collection; "" for the index page. */
  slug: string;
  /** Title of the `##` section that defines it; "" before the first one. */
  section: string;
  /** Values of the configured `fields`; the ID for a field with `link`. */
  fields?: Record<string, string>;
  /** Address on the site, with Astro's `base`. */
  url: string;
};
export type Link = {
  /** ID of the need the link points to. */
  target: string;
  /** ID of the need that contains the link, if any. */
  from?: string;
  /** Name of the field whose value the link is, if any. */
  field?: string;
  /** Page and `##` section of the link. */
  slug: string;
  section: string;
  /** Set for links in a table: links of one page with the same number stand in the same table row. */
  row?: number;
};

/**
 * All needs and links of one documentation. `dir` is a folder from `docs` in the config; without it the first one.
 * For prerendered pages only: a built server does not have the Markdown files, and the dev server does not notice that.
 */
export function getNeeds(dir?: string): { needs: Map<string, Need>; links: Link[] } {
  if (!Object.keys(options.types).length) {
    throw new Error("astro-needs: getNeeds() found no need types, add them to needs({ types }) in astro.config.mjs");
  }
  const doc = dir === undefined ? 0 : options.docs.findIndex((d) => d.dir === cleanDir(dir));
  if (doc < 0) throw new Error(`astro-needs: getNeeds() does not know "${dir}", use ${options.docs.map((d) => `"${d.dir}"`).join(" or ")}`);
  const reg = load(options, doc, options.build);
  const href = hrefOf(options, doc);
  // Only these fields are public.
  const needs = [...reg.needs.values()].map(({ id, prefix, title, body, slug, section, fields }): [string, Need] => [
    id,
    { id, prefix, title, body, slug, section, ...(fields && { fields: { ...fields } }), url: href(slug, id) },
  ]);
  const links = reg.links.map(({ target, from, field, slug, section, row }): Link => ({
    target, slug, section, ...(from && { from }), ...(field && { field }), ...(row !== undefined && { row }),
  }));
  return { needs: new Map(needs), links };
}
