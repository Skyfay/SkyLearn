import { useState } from "react"
import { round } from "~/lib/round"
import { Round } from "~/session/round"

export default function Session() {
  const [runs] = useState(() => round.get())
  return <Round runs={runs} />
}
