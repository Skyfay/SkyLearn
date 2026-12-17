import { useEffect, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { clearGuestSessions, guestOffer, type GuestOffer } from "@/lib/learning/guest-sessions"
import { adoptGuestSessions, flushOutbox } from "@/lib/learning/outbox"
import { isRestricted, sessionQuery } from "@/lib/session"
import { m } from "@/paraglide/messages.js"

/**
 * Signed in to an account that existed before, with guest answers on this device: asks whether
 * they belong to this account. A new account takes them without asking (see guest-sessions.ts).
 */
export function GuestAdoptDialog() {
  const queryClient = useQueryClient()
  const { data: session } = useQuery(sessionQuery)
  const userId = session && !isRestricted(session) ? session.user.id : undefined
  const [offer, setOffer] = useState<GuestOffer | null>(null)

  useEffect(() => {
    const next = userId ? guestOffer(userId) : null
    setOffer(next && !next.claimed ? next : null)
  }, [userId])

  if (!userId || !offer) return null

  const adopt = () => {
    adoptGuestSessions(userId, offer.sessions)
    setOffer(null)
    void flushOutbox(userId).then(() => queryClient.invalidateQueries({ queryKey: ["progress"] }))
  }
  const discard = () => {
    clearGuestSessions()
    setOffer(null)
  }

  return (
    <AlertDialog open onOpenChange={(open) => !open && setOffer(null)}>
      <AlertDialogContent data-testid="guest-adopt">
        <AlertDialogHeader>
          <AlertDialogTitle>{m.guest_adopt_title()}</AlertDialogTitle>
          <AlertDialogDescription>{m.guest_adopt_text({ count: offer.answers })}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={discard}>{m.guest_adopt_discard()}</AlertDialogCancel>
          <AlertDialogAction onClick={adopt}>{m.guest_adopt_confirm()}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
