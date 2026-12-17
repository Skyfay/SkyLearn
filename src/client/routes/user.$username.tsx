import { createFileRoute } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { ProfilePage } from "@/components/profile/profile-view"
import { publicProfileQuery } from "@/lib/profile"

// A public profile (/user/<username>). Public, no sign-in; a private or unknown name shows the
// same "not found" (the Worker answers both with 404 and noindex).
export const Route = createFileRoute("/user/$username")({
  component: UserProfile,
})

function UserProfile() {
  const { username } = Route.useParams()
  const { data, isPending } = useQuery(publicProfileQuery(username))
  return <ProfilePage username={username} profile={data ?? null} loading={isPending} />
}
