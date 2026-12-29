import options from "virtual:astro-needs/options";
import { docnameOf, load } from "virtual:astro-needs/load";
import type { APIRoute } from "astro";
import { needsFile } from "./export.ts";

// /needs.json: the needs of the first documentation, for tools outside the site.
export const GET: APIRoute = () =>
  Response.json(needsFile(load(options, 0, options.build), { project: options.project, docname: docnameOf(options, 0) }));
