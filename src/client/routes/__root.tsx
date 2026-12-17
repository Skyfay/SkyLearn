import { useEffect, useRef } from "react"
import { createRootRouteWithContext, Outlet, useMatches, useRouterState } from "@tanstack/react-router"
import { NotFoundPage } from "@/components/layout/not-found"
import { instance } from "@/lib/instance"
import type { RouterContext } from "../router"

export const Route = createRootRouteWithContext<RouterContext>()({
  component: Root,
  notFoundComponent: NotFoundPage,
})

function Root() {
  useDocumentTitle()
  return <Outlet />
}

/**
 * Keeps the tab title in step after navigating inside the SPA. The first title comes from the
 * Worker (src/worker/seo/pages.ts), which also knows the names of topics; it is left as it is.
 */
function useDocumentTitle() {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const title = useMatches({ select: (matches) => matches.findLast((match) => match.staticData.title)?.staticData.title })
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    document.title = title ? `${title()} · ${instance.name}` : instance.name
  }, [pathname, title])
}
