import { createFileRoute, Outlet } from "@tanstack/react-router"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { AppSidebar } from "@/components/layout/app-sidebar"
import { AppTopbar } from "@/components/layout/app-topbar"
import { MobileTabBar } from "@/components/layout/mobile-tab-bar"

// Layout of the app pages: sidebar, top bar, content column of at most 1180 px, tab bar on phones.
export const Route = createFileRoute("/_app")({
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
