import options from "virtual:astro-needs/options";
import type { MiddlewareHandler } from "astro";
import { hasMarks, resolveMarks, type Doc } from "./html.ts";

// Resolves the marks of marks.ts on the finished page, where all files of the documentation are known.
export const onRequest: MiddlewareHandler = async (ctx, next) => {
  const response = await next();
  // On-demand pages of a built server: the Markdown files are usually not there. The dev server says so below.
  if (options.build && !ctx.isPrerendered) return response;
  if (!response.headers.get("content-type")?.includes("text/html")) return response;
  if (!response.body) return response; // e.g. 204: a new Response with a text would fail
  const html = await response.text();
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  const page = (body: string) => new Response(body, { status: response.status, statusText: response.statusText, headers });
  if (!hasMarks(html)) return page(html);
  if (!ctx.isPrerendered) {
    // A server island is rendered on demand even on a prerendered page.
    const fix = ctx.url.pathname.includes("/_server-islands/") ? `remove "server:defer" from the component` : `add "export const prerender = true" to the page`;
    throw new Error(`astro-needs: ${ctx.url.pathname} is rendered on demand, but needs are resolved in the build; ${fix}`);
  }
  // Imported only here, so a built server starts without it.
  const { hrefOf, load } = await import("virtual:astro-needs/load");
  const docs = new Map<number, Doc>();
  return page(
    resolveMarks(html, (index) => {
      const doc = docs.get(index) ?? { reg: load(options, index, options.build), href: hrefOf(options, index) };
      docs.set(index, doc);
      return doc;
    }),
  );
};
