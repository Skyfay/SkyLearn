import { useEffect } from "react"
import { createFileRoute, Outlet, redirect, useMatches } from "@tanstack/react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { AppSidebar } from "@/components/layout/app-sidebar"
import { AppTopbar } from "@/components/layout/app-topbar"
import { MobileTabBar } from "@/components/layout/mobile-tab-bar"
import { GlobalSearch } from "@/components/layout/search-dialog"
import { useAccountAppearance } from "@/lib/appearance"
import { GuestAdoptDialog } from "@/components/learn/guest-adopt-dialog"
import { WhatsNewDialog } from "@/components/learn/whats-new-dialog"
import { guestOffer } from "@/lib/learning/guest-sessions"
import { adoptGuestSessions, closeLeftoverSessions, flushOutbox } from "@/lib/learning/outbox"
import { isRestricted, sessionQuery } from "@/lib/session"
import { instance } from "@/lib/instance"

// Layout of the app pages: sidebar, top bar, content column of at most 1180 px, tab bar on phones.
// Guests may look around (unless GUEST_MODE is "false", then they sign in first); an account that
// is not set up yet goes to /welcome first.
export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ context, location }) => {
    const session = await context.queryClient.ensureQueryData(sessionQuery)
    if (!session && !instance.guestMode) throw redirect({ to: "/login", search: { redirect: location.href }, replace: true })
    if (isRestricted(session)) throw redirect({ to: "/welcome" })
  },
  component: AppLayout,
})

function AppLayout() {
  const immersive = useMatches({ select: (matches) => matches.some((match) => match.staticData.immersive) })
  useOutboxSync()
  useAccountAppearance()
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="min-w-0 bg-background">
        {immersive ? (
          <Outlet />
        ) : (
          <>
            <AppTopbar />
            <div className="mx-auto w-full max-w-[1180px] p-[18px] pb-[110px] md:p-7">
              <Outlet />
            </div>
          </>
        )}
      </SidebarInset>
      {!immersive && <MobileTabBar />}
      {/* Not inside a running session, where ⌘K would leave it by accident. */}
      {!immersive && <GlobalSearch />}
      <GuestAdoptDialog />
      <WhatsNewDialog paused={immersive} />
    </SidebarProvider>
  )
}

/**
 * Sends finished sessions that wait on this device: at start (also a guest's sessions once they
 * have an account), when the device is back online and when the tab is shown again.
 */
function useOutboxSync() {
  const queryClient = useQueryClient()
  const { data: session } = useQuery(sessionQuery)
  const userId = session && !isRestricted(session) ? session.user.id : undefined
  useEffect(() => {
    if (!userId) return
    const flush = () =>
      void flushOutbox(userId).then((result) => {
        if (result === "done") void queryClient.invalidateQueries({ queryKey: ["progress"] })
      })
    closeLeftoverSessions(userId)
    // A new account takes the guest's sessions along; an older one is asked (GuestAdoptDialog).
    const offer = guestOffer(userId)
    if (offer?.claimed) adoptGuestSessions(userId, offer.sessions)
    flush()
    const onVisible = () => document.visibilityState === "visible" && flush()
    window.addEventListener("online", flush)
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      window.removeEventListener("online", flush)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [userId, queryClient])
}
