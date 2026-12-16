import { addNotice } from "../../db/notifications"
import type { Channel } from "../types"

// The inbox behind the bell in the top bar. Silent, so quiet hours do not hold it back.
export const inAppChannel: Channel = {
  id: "in_app",
  interruptive: false,
  available: () => true,
  async deliver(ctx, notification) {
    await addNotice(ctx.prisma, { ...notification, createdAt: ctx.now })
    return "sent"
  },
}
