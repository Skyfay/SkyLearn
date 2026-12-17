import { useEffect, useRef } from "react"
import { createRootRouteWithContext, Link, Outlet, useMatches, useRouterState } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"
import { instance } from "@/lib/instance"
import { m } from "@/paraglide/messages.js"
import type { RouterContext } from "../router"

export const Route = createRootRouteWithContext<RouterContext>()({
  component: Root,
  notFoundComponent: NotFound,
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

function NotFound() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">{m.not_found_title()}</h1>
      <Button nativeButton={false} render={<Link to="/dashboard" />}>{m.back_to_overview()}</Button>
    </main>
  )
}
