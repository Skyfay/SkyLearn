import { useMemo, useState } from "react"
import { Link } from "@tanstack/react-router"
import type { ProgressLevel, Scheduler } from "@shared/learning/fsrs"
import { Button } from "@/components/ui/button"
import { Flag } from "@/components/learn/flag"
import { levelTitle, relativeTime } from "@/components/learn/labels"
import { itemNumber, itemText, localized, pictureProperty, type ContentPack, type DatasetFile } from "@/lib/content"
import { PeriodicGrid, tableCells } from "@/components/learn/table-board"
import { datasetText, itemProgress, type ItemProgress, type LearnerStats, type PackSummary } from "@/lib/learning/stats"
import { useMap } from "@/lib/map/use-map"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { ProgressMap } from "./progress-map"

// "Was du schon weisst": one tab per topic the learner learns. Map packs show their map, packs
// with pictures (flags) a grid of colour cells, the rest name chips; everything is coloured by
// its progress level, and picking an entry shows its level, chance to recall, next review and
// its usual mix-up.

export const LEVELS: ProgressLevel[] = ["mastered", "consolidated", "learning", "new"]
const levelBg: Record<ProgressLevel, string> = {
  new: "bg-level-new",
  learning: "bg-level-learning",
  consolidated: "bg-level-consolidated",
  mastered: "bg-level-mastered",
}

type View = { kind: "map"; mapId: string } | { kind: "table"; number: string } | { kind: "grid"; image: string } | { kind: "chips" }

/** How a pack is shown: pictures (flags) as a grid first, then a map, else names. */
function packView(pack: ContentPack, dataset: DatasetFile | undefined): View {
  for (const exercise of pack.exercises)
    for (const property of [exercise.prompt, exercise.answer]) if (dataset?.properties[property]?.type === "image") return { kind: "grid", image: property }
  for (const exercise of pack.exercises)
    for (const module of exercise.modules) if (module.type === "map-tap" && typeof module.config?.map === "string") return { kind: "map", mapId: module.config.map }
  for (const exercise of pack.exercises) if (exercise.modules.some((module) => module.type === "table-tap")) return { kind: "table", number: exercise.answer }
  return { kind: "chips" }
}

export function Knowledge(props: {
  packs: PackSummary[]
  /** Topics the learner does not learn; shown as one link. */
  others: number
  othersLink: { collectionId: string } | null
  datasets: Map<string, DatasetFile>
  confusions: LearnerStats["confusions"]
  sched: Scheduler
  now: number
}) {
  const { packs } = props
  const [chosen, setChosen] = useState<string | null>(null)
  const current = packs.find((pack) => pack.pack.id === chosen) ?? packs[0]
  return (
    <section className="flex flex-col gap-4 rounded-2xl border bg-card p-4 shadow-card md:p-[22px]" data-testid="knowledge">
      <div className="flex flex-wrap items-baseline justify-between gap-2.5">
        <h2 className="text-base font-semibold">{m.stats_knowledge()}</h2>
        <span className="text-xs text-muted-foreground">{m.stats_knowledge_note()}</span>
      </div>
      <div role="tablist" aria-label={m.stats_topic_tabs()} className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
        {packs.map((pack) => {
          const on = pack === current
          return (
            <button
              key={pack.pack.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setChosen(pack.pack.id)}
              className={cn(
                "inline-flex h-11 items-center gap-2 rounded-full border px-3.5 text-[13px] font-medium whitespace-nowrap md:h-9",
                on ? "border-brand-line bg-brand-soft text-foreground" : "bg-card text-muted-foreground hover:text-foreground",
              )}
              data-testid={`stats-tab-${pack.pack.id}`}
            >
              {localized(pack.pack.title)}
              <span className="font-mono text-xs text-muted-foreground">{pack.percent} %</span>
            </button>
          )
        })}
        {props.others > 0 && (
          <Link
            to={props.othersLink ? "/collections/$collectionId" : "/dashboard"}
            params={props.othersLink ?? undefined}
            className="inline-flex h-11 items-center rounded-full border border-dashed border-border px-3 text-[13px] whitespace-nowrap text-muted-foreground hover:text-foreground md:h-9"
            data-testid="stats-more-topics"
          >
            {m.stats_more_topics({ count: props.others })}
          </Link>
        )}
      </div>
      {current && <TopicPanel key={current.pack.id} {...props} pack={current} />}
    </section>
  )
}

function TopicPanel(props: { pack: PackSummary; datasets: Map<string, DatasetFile>; confusions: LearnerStats["confusions"]; sched: Scheduler; now: number }) {
  const { pack, sched, now } = props
  const datasetId = pack.pack.dataset
  const dataset = props.datasets.get(datasetId)
  const view = packView(pack.pack, dataset)
  const picture = pictureProperty(dataset)
  const progress = useMemo(() => itemProgress(pack, sched, now), [pack, sched, now])
  const levels = useMemo(() => new Map([...progress].map(([key, item]) => [key, item.level])), [progress])
  // Start with the weakest entry already practised, else the first one.
  const initial = useMemo(() => {
    let best: string | null = null
    for (const [key, item] of progress) if (item.recall !== null && (best === null || item.recall < progress.get(best)!.recall!)) best = key
    return best ?? pack.keys[0] ?? null
  }, [progress, pack.keys])
  const [selected, setSelected] = useState<string | null>(initial)
  const nameOf = (key: string) => datasetText(props.datasets, datasetId, key)
  const started = pack.levels.new < pack.cards
  const counts = { new: 0, learning: 0, consolidated: 0, mastered: 0 }
  for (const level of levels.values()) counts[level]++
  const item = selected ? progress.get(selected) : undefined

  const detail = selected && item && (
    <ItemDetail
      name={nameOf(selected)}
      flag={picture ? datasetText(props.datasets, datasetId, selected, picture) : undefined}
      item={item}
      now={now}
      mixUp={props.confusions.find((c) => c.datasetId === datasetId && c.itemKey === selected)}
      nameOf={nameOf}
    />
  )
  const topicLink = (
    <Button nativeButton={false} variant="secondary" render={<Link to="/topics/$packId" params={{ packId: pack.pack.id }} />} className="h-10 rounded-[10px] font-semibold">
      {m.stats_open_topic()}
    </Button>
  )

  return (
    <div role="tabpanel" className="flex flex-col gap-4" data-testid={`stats-${pack.pack.id}`}>
      {view.kind === "map" ? (
        <MapView mapId={view.mapId} levels={levels} selected={selected} onSelect={setSelected} nameOf={nameOf} detail={detail} topicLink={topicLink} />
      ) : view.kind === "table" ? (
        <TableView dataset={dataset} number={view.number} levels={levels} selected={selected} onSelect={setSelected} nameOf={nameOf} detail={detail} topicLink={topicLink} />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
          <div className="flex flex-col gap-3">
            {view.kind === "grid" ? (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(22px,1fr))] gap-[3px]">
                {pack.keys.map((key) => (
                  <button
                    key={key}
                    type="button"
                    title={nameOf(key)}
                    aria-label={`${nameOf(key)}: ${levelTitle(levels.get(key)!)}`}
                    aria-pressed={key === selected}
                    onClick={() => setSelected(key)}
                    className={cn("aspect-[4/3] rounded-[3px]", levelBg[levels.get(key)!], key === selected && "outline-2 outline-offset-1 outline-foreground")}
                    data-key={key}
                    data-level={levels.get(key)}
                  />
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {pack.keys.map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={key === selected}
                    onClick={() => setSelected(key)}
                    className={cn(
                      "inline-flex h-11 items-center gap-1.5 rounded-full border px-3 text-[13px] md:h-[34px]",
                      key === selected ? "border-foreground text-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                    data-key={key}
                    data-level={levels.get(key)}
                  >
                    <span aria-hidden="true" className={cn("size-[7px] rounded-full", levelBg[levels.get(key)!])} />
                    {nameOf(key)}
                  </button>
                ))}
              </div>
            )}
            <p className="text-[13px] text-muted-foreground">{started ? m.stats_pick_hint() : m.stats_not_started()}</p>
          </div>
          <div className="flex flex-col gap-3">
            {detail}
            {topicLink}
          </div>
        </div>
      )}
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground" data-testid="level-legend">
        {LEVELS.map((level) => (
          <li key={level} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={cn("size-[9px] rounded-[3px]", levelBg[level])} />
            {levelTitle(level)} <span className="font-mono text-foreground" data-testid={`level-${level}`}>{counts[level]}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function MapView(props: {
  mapId: string
  levels: Map<string, ProgressLevel>
  selected: string | null
  onSelect: (key: string) => void
  nameOf: (key: string) => string
  detail: React.ReactNode
  topicLink: React.ReactNode
}) {
  const { map, error } = useMap(props.mapId)
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
      {map ? (
        <ProgressMap map={map} levels={props.levels} selected={props.selected} onSelect={props.onSelect} nameOf={props.nameOf} />
      ) : (
        <div className="aspect-[3/2] rounded-xl border bg-map-sea" role="status">
          <span className="sr-only">{error ? m.content_error() : m.session_loading()}</span>
        </div>
      )}
      <div className="flex flex-col gap-3">
        {props.detail}
        <p className="text-xs leading-normal text-muted-foreground-2">{m.stats_map_hint()}</p>
        {props.topicLink}
      </div>
    </div>
  )
}

/** The periodic table coloured by level; elements outside the pack stay grey. */
function TableView(props: {
  dataset: DatasetFile | undefined
  number: string
  levels: Map<string, ProgressLevel>
  selected: string | null
  onSelect: (key: string) => void
  nameOf: (key: string) => string
  detail: React.ReactNode
  topicLink: React.ReactNode
}) {
  const cells = useMemo(
    () => [...tableCells((props.dataset?.items ?? []).map((item) => ({ key: item.key, number: itemNumber(item, props.number), symbol: itemText(item, "symbol") }))).values()],
    [props.dataset, props.number],
  )
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
      <PeriodicGrid label={m.stats_table_label()} className="min-w-[460px]" compact>
        {cells.map((cell) => {
          const level = props.levels.get(cell.key)
          const position = { gridRow: cell.row, gridColumn: cell.column }
          if (!level) return <span key={cell.key} aria-hidden="true" className="aspect-square rounded-[4px] bg-secondary/60" style={position} />
          return (
            <button
              key={cell.key}
              type="button"
              style={position}
              title={props.nameOf(cell.key)}
              aria-label={`${props.nameOf(cell.key)}: ${levelTitle(level)}`}
              aria-pressed={cell.key === props.selected}
              onClick={() => props.onSelect(cell.key)}
              className={cn(
                "flex aspect-square items-center justify-center rounded-[4px] font-mono text-[10px] font-semibold text-background",
                levelBg[level],
                cell.key === props.selected && "outline-2 outline-offset-1 outline-foreground",
              )}
              data-key={cell.key}
              data-level={level}
            >
              {cell.symbol}
            </button>
          )
        })}
      </PeriodicGrid>
      <div className="flex flex-col gap-3">
        {props.detail}
        {props.topicLink}
      </div>
    </div>
  )
}

function ItemDetail(props: { name: string; flag?: string; item: ItemProgress; now: number; mixUp?: LearnerStats["confusions"][number]; nameOf: (key: string) => string }) {
  const { item, now } = props
  const percent = item.recall === null ? null : Math.round(item.recall * 100)
  const when = item.due === null ? m.stats_never() : item.due <= now ? m.stats_now() : relativeTime(item.due, now)
  return (
    <div className="flex flex-col gap-2.5 rounded-xl border bg-background px-4 py-3.5" data-testid="item-detail" data-level={item.level}>
      <div className="flex items-center justify-between gap-2.5">
        <span className="flex min-w-0 items-center gap-2">
          {props.flag && <Flag src={props.flag} label="" className="h-5 shrink-0 rounded-[4px]" />}
          <span className="truncate text-base font-semibold" data-testid="item-name">
            {props.name}
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
          <span aria-hidden="true" className={cn("size-[7px] rounded-full", levelBg[item.level])} />
          {levelTitle(item.level)}
        </span>
      </div>
      <div className="flex items-center gap-2.5" title={m.stats_recall()}>
        <span className="flex h-1.5 flex-1 rounded-full bg-secondary">
          <span className={cn("h-1.5 rounded-full", levelBg[item.level])} style={{ width: `${percent ?? 0}%` }} />
        </span>
        <span className="font-mono text-xs" data-testid="item-recall">
          {percent === null ? "–" : `${percent} %`}
        </span>
      </div>
      <p className="text-[13px] text-muted-foreground">
        {m.stats_next_review()}{" "}
        <span className="text-foreground">{when}</span> · {props.mixUp ? m.stats_mixed_up({ name: props.nameOf(props.mixUp.givenKey) }) : m.stats_no_mixups()}
      </p>
    </div>
  )
}
