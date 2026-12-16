import type { Channel } from "../types"
import { inAppChannel } from "./in-app"
import { pushChannel } from "./push"

/** Every channel the service delivers through, in this order. */
export const channels: readonly Channel[] = [inAppChannel, pushChannel]
