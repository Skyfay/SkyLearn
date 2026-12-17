import { createFileRoute, Outlet, redirect } from "@tanstack/react-router"
import { AdminPills } from "@/components/admin/nav"
import { overviewQuery, sessionQuery } from "@/lib/session"
import { m } from "@/paraglide/messages.js"

// Admins only. This guard only hides the pages; every admin endpoint checks the role on the
// Worker (src/worker/admin/routes.ts). On wider screens the sidebar holds the admin navigation
// (components/layout/app-sidebar.tsx); phones get it as a row of pills on top of each page.
export const Route = createFileRoute("/_app/admin")({
  staticData: { title: m.page_admin_title },
  beforeLoad: async ({ context, location }) => {
    const session = await context.queryClient.ensureQueryData(sessionQuery)
    if (!session) throw redirect({ to: "/login", search: { redirect: location.pathname } })
    const overview = await context.queryClient.ensureQueryData(overviewQuery)
    if (!overview.isAdmin) throw redirect({ to: "/dashboard" })
  },
  component: AdminLayout,
})

function AdminLayout() {
  return (
    <div className="flex flex-col gap-5">
      <AdminPills className="md:hidden" />
      <Outlet />
    </div>
  )
}
