import type { QueryClient } from "@tanstack/react-query"
import { createRouter } from "@tanstack/react-router"
import { deLocalizeUrl, localizeUrl } from "@/paraglide/runtime.js"
import { routeTree } from "./routeTree.gen"

export interface RouterContext {
  queryClient: QueryClient
}

// Routes are canonical and English (/learn). Paraglide maps the browser URL (/de/learn) to them
// on the way in and back on the way out, so links never carry the locale themselves.
export function createAppRouter(queryClient: QueryClient) {
  return createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: "intent",
    scrollRestoration: true,
    rewrite: {
      input: ({ url }) => deLocalizeUrl(url),
      output: ({ url }) => localizeUrl(url),
    },
  })
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>
  }
  interface StaticDataRouteOption {
    /** Page title for the top bar, as a message function so it follows the locale. */
    title?: () => string
    /** Full-screen page inside the app layout (learning session): no top bar, no tab bar. */
    immersive?: boolean
  }
}
