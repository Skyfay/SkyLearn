import { useEffect, useState } from "react"
import { queryOptions, useQuery } from "@tanstack/react-query"
import { affectsSchedule } from "@shared/learning/rating"
import { applyAnswer, loadScheduler, type CardState, type RatingValue, type Scheduler } from "@shared/learning/fsrs"
import type { SessionUpload } from "@shared/learning/upload"
import { apiFetch } from "@/lib/api"
import { sessionQuery } from "@/lib/session"
import { guestSessions } from "./guest-sessions"
import { outboxEntries } from "./outbox"

// The learner's card states for one dataset: what the server has, plus the answers still waiting
// in the outbox (or a guest's last session), so planning works offline and right after a session.

interface ProgressResponse {
  dataset: string
  now: number
  cards: (CardState & { itemKey: string; exerciseId: string })[]
}

export function progressQuery(datasetId: string, userId: string | undefined) {
  return queryOptions({
    queryKey: ["progress", datasetId, userId ?? "guest"],
    queryFn: async (): Promise<ProgressResponse> => {
      if (!userId) return { dataset: datasetId, now: Date.now(), cards: [] }
      const { data, error } = await apiFetch<ProgressResponse>(`/api/progress/${encodeURIComponent(datasetId)}`)
      if (error) throw error
      return data
    },
    staleTime: 30_000,
  })
}

interface AllProgressResponse {
  now: number
  datasets: Record<string, ProgressResponse["cards"]>
}

/** The card states of every dataset in one request (start page, topics, statistics). */
export function allProgressQuery(userId: string | undefined) {
  return queryOptions({
    queryKey: ["progress", "all", userId ?? "guest"],
    queryFn: async (): Promise<AllProgressResponse> => {
      if (!userId) return { now: Date.now(), datasets: {} }
      const { data, error } = await apiFetch<AllProgressResponse>("/api/progress")
      if (error) throw error
      return data
    },
    staleTime: 30_000,
  })
}

/** Card states by exercise id, then item key. */
export type CardsByExercise = Map<string, Map<string, CardState>>

const cardKey = (exerciseId: string, itemKey: string) => `${exerciseId}\u0000${itemKey}`

/** Applies sessions the server does not have yet on top of its states. */
export function withPending(sched: Scheduler, server: ProgressResponse["cards"], pending: SessionUpload[], packDataset: (packId: string) => string | undefined, datasetId: string): CardsByExercise {
  const flat = new Map<string, CardState>(server.map((card) => [cardKey(card.exerciseId, card.itemKey), card]))
  const answers = pending
    .filter((upload) => packDataset(upload.packId) === datasetId)
    .flatMap((upload) => upload.answers.map((answer) => ({ ...answer, affects: affectsSchedule(upload.mode, answer.correct) })))
    .sort((a, b) => a.answeredAt - b.answeredAt)
  for (const answer of answers) {
    const key = cardKey(answer.exerciseId, answer.itemKey)
    const before = flat.get(key)
    if (before && answer.answeredAt <= before.lastAnsweredAt) continue
    flat.set(key, applyAnswer(sched, before, { correct: answer.correct, rating: answer.rating as RatingValue, affectsSchedule: answer.affects, answeredAt: answer.answeredAt }))
  }
  const out: CardsByExercise = new Map()
  for (const [key, state] of flat) {
    const [exerciseId, itemKey] = key.split("\u0000")
    if (!out.has(exerciseId)) out.set(exerciseId, new Map())
    out.get(exerciseId)!.set(itemKey, state)
  }
  return out
}

/** The scheduler, once it is loaded. */
export function useScheduler(): Scheduler | null {
  const [sched, setSched] = useState<Scheduler | null>(null)
  useEffect(() => {
    let live = true
    void loadScheduler().then((s) => live && setSched(s))
    return () => {
      live = false
    }
  }, [])
  return sched
}

export interface CardStates {
  cards: CardsByExercise
  userId: string | undefined
  ready: boolean
  error: boolean
}

/** Card states of the signed-in user (or of the guest's sessions on this device) in one dataset. */
export function useCardStates(datasetId: string | undefined, packDataset: (packId: string) => string | undefined): CardStates {
  const { data: session, isPending: sessionPending } = useQuery(sessionQuery)
  const userId = session?.user.id
  const sched = useScheduler()
  const progress = useQuery({ ...progressQuery(datasetId ?? "", userId), enabled: !!datasetId && !sessionPending })
  // Offline the server's states are missing; planning goes on with what the device knows.
  const server = progress.data?.cards ?? (progress.isError ? [] : null)
  if (!datasetId || !sched || !server) return { cards: new Map(), userId, ready: false, error: false }
  const pending = userId ? outboxEntries(userId).map((entry) => entry.upload) : guestSessions()
  return { cards: withPending(sched, server, pending, packDataset, datasetId), userId, ready: true, error: progress.isError }
}
