import { createFileRoute, redirect } from "@tanstack/react-router"
import { PagePlaceholder } from "@/components/layout/page-placeholder"
import { overviewQuery, sessionQuery } from "@/lib/session"
import { m } from "@/paraglide/messages.js"

// Admins only. This guard only hides the page; every admin endpoint must check the role on the
// Worker (none is exposed yet, see policy.ts).
export const Route = createFileRoute("/_app/admin")({
  staticData: { title: m.page_admin_title },
  beforeLoad: async ({ context, location }) => {
    const session = await context.queryClient.ensureQueryData(sessionQuery)
    if (!session) throw redirect({ to: "/login", search: { redirect: location.pathname } })
    const overview = await context.queryClient.ensureQueryData(overviewQuery)
    if (!overview.isAdmin) throw redirect({ to: "/dashboard" })
  },
  component: () => <PagePlaceholder title={m.page_admin_title()} />,
})
