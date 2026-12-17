import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import type { ProgressLevel } from "@shared/learning/fsrs"
import type { PublicTopic } from "@shared/profile"
import { levelTitle } from "@/components/learn/labels"
import { brandFill, ProgressMap } from "@/components/stats/progress-map"
import { contentIndexQuery, datasetFileQuery, localized, type ContentPack } from "@/lib/content"
import { useMap } from "@/lib/map/use-map"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"
import { Panel } from "./panel"

// The map of a topic on a public profile: the pack's map with each item in a tone of the accent
// by its level (no orange, yellow or green: only how far, never what went wrong). Several map
// topics get tabs. A dialog on wide screens, a sheet on phones.

const LEGEND: ProgressLevel[] = ["mastered", "consolidated", "learning", "new"]
const legendTone: Record<ProgressLevel, string> = {
  mastered: "bg-primary",
  consolidated: "bg-primary/60",
  learning: "bg-primary/30",
  new: "bg-map-land border border-border",
}

/** The map a pack's map-tap exercise uses, if it has one. */
export function packMapId(pack: ContentPack | undefined): string | undefined {
  for (const exercise of pack?.exercises ?? [])
    for (const module of exercise.modules) if (module.type === "map-tap" && typeof module.config?.map === "string") return module.config.map
  return undefined
}

export function ProfileMapPanel(props: { topics: PublicTopic[]; packs: Map<string, ContentPack>; open: string | null; onOpenChange: (packId: string | null) => void }) {
  const current = props.topics.find((topic) => topic.packId === props.open) ?? null
  const pack = current ? props.packs.get(current.packId) : undefined
  const percent = current && current.count ? Math.round((current.known / current.count) * 100) : 0
  return (
    <Panel
      open={!!current}
      onOpenChange={(open) => !open && props.onOpenChange(null)}
      title={pack ? localized(pack.title) : ""}
      description={current ? m.profile_map_known({ known: current.known, count: current.count, percent }) : undefined}
      testId="profile-map"
    >
      {props.topics.length > 1 && (
        <div role="tablist" aria-label={m.stats_topic_tabs()} className="flex flex-wrap gap-1.5">
          {props.topics.map((topic) => {
            const on = topic === current
            return (
              <button
                key={topic.packId}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => props.onOpenChange(topic.packId)}
                className={cn(
                  "inline-flex h-11 items-center rounded-full border px-3.5 text-[13px] font-medium md:h-8",
                  on ? "border-brand-line bg-brand-soft text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {localized(props.packs.get(topic.packId)?.shortTitle ?? props.packs.get(topic.packId)?.title)}
              </button>
            )
          })}
        </div>
      )}
      {current && pack && <TopicMap key={current.packId} topic={current} pack={pack} />}
    </Panel>
  )
}

function TopicMap({ topic, pack }: { topic: PublicTopic; pack: ContentPack }) {
  const { map, error } = useMap(packMapId(pack))
  const index = useQuery(contentIndexQuery)
  const files = index.data?.datasets[pack.dataset]?.files
  const dataset = useQuery({ ...datasetFileQuery(files?.[getLocale()] ?? files?.en ?? ""), enabled: !!files })
  const levels = useMemo(() => new Map(Object.entries(topic.map ?? {}) as [string, ProgressLevel][]), [topic.map])
  const [selected, setSelected] = useState<string | null>(null)
  const nameOf = (key: string) => {
    const name = dataset.data?.items.find((item) => item.key === key)?.name
    return typeof name === "string" ? name : key
  }
  const level = selected ? levels.get(selected) : undefined
  return (
    <div className="flex flex-col gap-3">
      {map ? (
        <ProgressMap map={map} levels={levels} selected={selected} onSelect={setSelected} nameOf={nameOf} fills={brandFill} label={m.profile_map_label()} />
      ) : (
        <div className="aspect-[3/2] rounded-xl border bg-map-sea" role="status">
          <span className="sr-only">{error ? m.content_error() : m.session_loading()}</span>
        </div>
      )}
      <p className="min-h-5 text-[13px]" aria-live="polite" data-testid="profile-map-selected">
        {selected && level ? (
          <>
            <span className="font-medium">{nameOf(selected)}</span> <span className="text-muted-foreground">· {levelTitle(level)}</span>
          </>
        ) : (
          <span className="text-muted-foreground">{m.profile_map_hint()}</span>
        )}
      </p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
        {LEGEND.map((tone) => (
          <li key={tone} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={cn("size-[9px] rounded-[3px]", legendTone[tone])} />
            {levelTitle(tone)}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground-2">{m.profile_map_note()}</p>
    </div>
  )
}
