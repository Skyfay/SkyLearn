/** The drawings on the cards: one per collection, the outline of a region, a fan of flags. */
import type { ReactNode } from "react"
import { StyleSheet, View } from "react-native"
import Svg, { Circle, Ellipse, G, Path, Rect, Text as SvgText } from "react-native-svg"
import { PERIODIC_COLUMNS, periodicCell } from "@shared/periodic-table"
import { itemText, pictureProperty, useOutlines, type DatasetFile } from "@/lib/content"
import type { PackSummary } from "@/lib/learning/stats"
import { useSummaries } from "~/lib/summaries"
import { Picture } from "./index"
import { useColors } from "./theme"

function Drawing({ box, children }: { box: string; children: ReactNode }) {
  return (
    <Svg width="100%" height="100%" viewBox={box}>
      {children}
    </Svg>
  )
}

function Outline({ id }: { id: string }) {
  const colors = useColors()
  const outline = useOutlines()?.[id]
  if (!outline) return null
  return (
    <Drawing box={`0 0 ${outline.width} ${outline.height}`}>
      <Path d={outline.d} fill={colors.accentSoft} stroke={colors.accentText} strokeOpacity={0.75} strokeWidth={2} strokeLinejoin="round" />
    </Drawing>
  )
}

/** Three pictures of a pack, one on the other. */
function Fan({ paths, large }: { paths: string[]; large: boolean }) {
  return (
    <View style={[StyleSheet.absoluteFill, large && { transform: [{ scale: 1.7 }] }]}>
      {paths.slice(0, 3).map((path, i) => (
        <View
          key={path}
          style={[
            local.fanned,
            { zIndex: i === 1 ? 1 : 0, transform: [{ translateX: (i - 1) * 34 }, { translateY: i === 1 ? -4 : 3 }, { rotate: `${(i - 1) * 9}deg` }] },
          ]}
        >
          <Picture path={path} fit="cover" style={local.flag} />
        </View>
      ))}
    </View>
  )
}

/** Drawn once, the cells do not depend on anything. */
const CELLS = Array.from({ length: 118 }, (_, i) => periodicCell(i + 1)!).map(({ row, column }) => ({ x: 8 + (column - 1) * (190 / PERIODIC_COLUMNS), y: 6 + ((row > 7 ? row - 0.5 : row) - 1) * 10.6 }))

export function CollectionMotif({ id }: { id: string }) {
  const colors = useColors()
  const line = { stroke: colors.accentText, strokeOpacity: 0.75, strokeWidth: 1.4, fill: "none", strokeLinejoin: "round" } as const
  switch (id) {
    case "geography":
      return <Outline id="europe" />
    case "regions":
      return (
        <Drawing box="0 0 200 200">
          <G {...line} strokeWidth={2}>
            <Circle cx={100} cy={100} r={90} />
            <Ellipse cx={100} cy={100} rx={30} ry={90} />
            <Ellipse cx={100} cy={100} rx={60} ry={90} />
            <Path d="M100 10V190M31 40H169M15 70H185M10 100H190M15 130H185M31 160H169" />
          </G>
        </Drawing>
      )
    case "mythology":
      return (
        <Drawing box="0 0 200 150">
          <G {...line}>
            <Path d="M20 52L100 14L180 52Z" fill={colors.accentSoft} />
            <Path d="M16 58H184M16 132H184M8 140H192" />
            {[30, 60, 90, 120, 150].map((x) => (
              <Rect key={x} x={x} y={62} width={12} height={66} rx={1} />
            ))}
            <Circle cx={100} cy={38} r={5} />
          </G>
        </Drawing>
      )
    case "chemistry":
      return (
        <Drawing box="0 0 200 120">
          {CELLS.map(({ x, y }, i) => (
            <Rect key={i} x={x} y={y} width={9} height={9} rx={2} fill={i === 13 ? colors.accent : colors.accentSoft} stroke={colors.accentText} strokeWidth={0.7} strokeOpacity={i === 13 ? 0 : 0.55} />
          ))}
        </Drawing>
      )
    case "space":
      return (
        <Drawing box="0 0 200 170">
          <G {...line} transform="rotate(-18 110 80)">
            <Ellipse cx={110} cy={80} rx={34} ry={14} />
            <Ellipse cx={110} cy={80} rx={62} ry={26} />
            <Ellipse cx={110} cy={80} rx={92} ry={40} />
          </G>
          <Circle cx={110} cy={80} r={11} fill={colors.accent} />
          <Circle cx={171} cy={61} r={5} fill={colors.accentText} />
          <Circle cx={54} cy={104} r={6} fill={colors.muted} />
        </Drawing>
      )
    case "numbers":
      return (
        <Drawing box="0 0 160 80">
          <SvgText x={80} y={60} textAnchor="middle" fontSize={62} fontWeight="700" {...line}>
            XII
          </SvgText>
        </Drawing>
      )
    default:
      return (
        <Drawing box="40 4 156 142">
          <G {...line}>
            <Path d="M60 12H176a8 8 0 0 1 8 8V50a8 8 0 0 1-8 8H96L84 70V58H60a8 8 0 0 1-8-8V20a8 8 0 0 1 8-8Z" fill={colors.accentSoft} />
            <Path d="M68 28H160M68 42H136" />
            <Rect x={52} y={82} width={62} height={24} rx={6} />
            <Rect x={122} y={82} width={62} height={24} rx={6} fill={colors.accentSoft} />
            <Rect x={52} y={114} width={62} height={24} rx={6} />
            <Rect x={122} y={114} width={62} height={24} rx={6} />
          </G>
        </Drawing>
      )
  }
}

/** Pictures spread over the pack, so the same ones are not on every card. */
function picturesOf(summary: PackSummary, dataset: DatasetFile | undefined): string[] {
  const property = pictureProperty(dataset)
  if (!dataset || !property || !summary.pack.exercises.some(({ prompt }) => prompt === property)) return []
  const { keys } = summary
  return [0.2, 0.5, 0.8].map((at) => itemText(dataset.items.find(({ key }) => key === keys[Math.floor(keys.length * at)]), property)).filter(Boolean)
}

export function PackMotif({ summary, large = false }: { summary: PackSummary; large?: boolean }) {
  const { datasets } = useSummaries()
  const outlines = useOutlines()
  const { pack } = summary
  const paths = picturesOf(summary, datasets.get(pack.dataset))
  if (paths.length) return <Fan paths={paths} large={large} />
  return outlines?.[pack.group] ? <Outline id={pack.group} /> : <CollectionMotif id={pack.collection} />
}

const local = StyleSheet.create({
  fanned: { position: "absolute", left: "50%", top: "50%", marginLeft: -33, marginTop: -25, width: 66, height: 50 },
  flag: { width: 66, height: 50, borderRadius: 7 },
})
