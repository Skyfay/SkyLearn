import { createFileRoute, redirect } from "@tanstack/react-router"

// Old address of one account: it opens in the side panel of the user list now.
export const Route = createFileRoute("/_app/admin/users_/$userId")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/admin/users", search: { user: params.userId } })
  },
})
