import { app } from "./app"

// One Worker serves everything: the SPA and content as static assets (wrangler.jsonc → assets)
// and the API under /api/*.
export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>
