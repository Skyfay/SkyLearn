import { createRootRouteWithContext, Link, Outlet } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"
import { m } from "@/paraglide/messages.js"
import type { RouterContext } from "../router"

export const Route = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
  notFoundComponent: NotFound,
})

function NotFound() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">{m.not_found_title()}</h1>
      <Button nativeButton={false} render={<Link to="/dashboard" />}>{m.back_to_overview()}</Button>
    </main>
  )
}
