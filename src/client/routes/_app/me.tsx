import { createFileRoute } from "@tanstack/react-router"
import { AccountPage } from "@/components/layout/account-menu"
import { m } from "@/paraglide/messages.js"

// The "Me" tab on phones: what the account menu of the sidebar holds on wide screens.
export const Route = createFileRoute("/_app/me")({
  staticData: { title: m.page_me_title },
  component: AccountPage,
})
