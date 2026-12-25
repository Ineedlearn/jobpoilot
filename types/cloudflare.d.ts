// Only what this app uses. Loading all of @cloudflare/workers-types globally
// would clash with the DOM types that the React code needs.
type D1Database = import("@cloudflare/workers-types").D1Database;
type Fetcher = { fetch(request: Request): Promise<Response> };

declare module "cloudflare:workers" {
  export const env: { DB?: D1Database };
}
