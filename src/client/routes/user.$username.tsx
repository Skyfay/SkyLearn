import { createFileRoute } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { NotFoundPage } from "@/components/layout/not-found"
import { ProfilePage } from "@/components/profile/profile-view"
import { publicProfileQuery } from "@/lib/profile"

// A public profile (/user/<username>). Public, no sign-in; a private or unknown name shows the
// same 404 page as any unknown address (the Worker answers both with 404 and noindex).
export const Route = createFileRoute("/user/$username")({
  component: UserProfile,
})

function UserProfile() {
  const { username } = Route.useParams()
  const { data, isPending } = useQuery(publicProfileQuery(username))
  if (data === null) return <NotFoundPage />
  return <ProfilePage profile={data ?? null} loading={isPending} />
}
