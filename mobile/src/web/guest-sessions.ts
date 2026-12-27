import type { SessionUpload } from "@shared/learning/upload"
import { history } from "~/lib/history"

/** The whole history. The card states are always worked out from it, like the server does. */
export const guestSessions = (): SessionUpload[] => history.get()
