// Provided by the Vite plugin in integration.ts.
declare module "virtual:astro-needs/options" {
  const options: import("./options.ts").Resolved;
  export default options;
}
declare module "virtual:astro-needs/load" {
  export const docnameOf: typeof import("./load.ts").docnameOf;
  export const hrefOf: typeof import("./load.ts").hrefOf;
  export const load: typeof import("./load.ts").load;
}
