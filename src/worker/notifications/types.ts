import type { AnyNotificationType, ChannelId } from "@shared/notifications"
import type { PrismaClient } from "../db/client"

// The shapes the notification service and its channels share.

/** Something to tell one user. Texts are made per channel from type and data. */
export interface Outgoing {
  userId: string
  type: AnyNotificationType
  /** Parameters of the text, also stored with the in-app notice. */
  data: Record<string, string | number>
  /** Path inside the app that opens on a click, for example "/learn". */
  url: string | null
}

export interface DeliveryContext {
  env: Env
  prisma: PrismaClient
  /** Locale for texts that leave the app. */
  locale: "en" | "de"
  now: Date
}

/**
 * A way to reach the user. Adding one (email, for example) means: an id in CHANNELS
 * (src/shared/notifications.ts), defaults per type, a provider here and its entry in channels/index.ts.
 */
export interface Channel {
  id: ChannelId
  /** Interrupts the user (banner, sound): held back during quiet hours. */
  interruptive: boolean
  /** Whether the instance is set up for it (keys, bindings). */
  available(env: Env): boolean
  deliver(ctx: DeliveryContext, notification: Outgoing): Promise<DeliveryResult>
}

/** "sent": reached at least one target; "skipped": nothing to reach (no subscription). */
export type DeliveryResult = "sent" | "skipped"
