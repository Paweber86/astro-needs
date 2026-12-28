import type { NeedType } from "./registry.ts";

// In its own module, so a page that imports a list of types does not pull the integration and the Markdown parser into its bundle.
/**
 * Gives types and completion for a list of need types in its own file, like Astro's defineConfig().
 * After a change in that file restart the dev server: Astro reloads only its config file.
 */
export const defineNeeds = (types: Record<string, NeedType>): Record<string, NeedType> => types;
