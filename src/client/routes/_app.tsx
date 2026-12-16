import { createFileRoute, Outlet, redirect } from "@tanstack/react-router"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { AppSidebar } from "@/components/layout/app-sidebar"
import { AppTopbar } from "@/components/layout/app-topbar"
import { MobileTabBar } from "@/components/layout/mobile-tab-bar"
import { isRestricted, sessionQuery } from "@/lib/session"

// Layout of the app pages: sidebar, top bar, content column of at most 1180 px, tab bar on phones.
// Guests may look around; an account that is not set up yet goes to /welcome first.
export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ context }) => {
    const session = await context.queryClient.ensureQueryData(sessionQuery)
    if (isRestricted(session)) throw redirect({ to: "/welcome" })
  },
  component: AppLayout,
})

function AppLayout() {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="min-w-0 bg-background">
        <AppTopbar />
        <div className="mx-auto w-full max-w-[1180px] p-[18px] pb-[110px] md:p-7">
          <Outlet />
        </div>
      </SidebarInset>
      <MobileTabBar />
    </SidebarProvider>
  )
}
