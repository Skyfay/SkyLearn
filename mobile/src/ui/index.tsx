/** The few building blocks every screen is made of. */
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect"
import * as Haptics from "expo-haptics"
import { Image } from "expo-image"
import { SymbolView } from "expo-symbols"
import type { ReactNode } from "react"
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native"
import { pictures } from "../../content"
import type { IconName } from "./icons"
import { isIOS, useColors, type Colors } from "./theme"

export { icons, type IconName } from "./icons"

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color: string }) {
  const { fontScale } = useWindowDimensions()
  return (
    // On Android a symbol is a letter of a font, which a screen reader should not spell and which
    // would outgrow its place with large letters.
    <View importantForAccessibility="no-hide-descendants">
      <SymbolView name={name} size={isIOS ? size : size / fontScale} tintColor={color} style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }} />
    </View>
  )
}

/** A light tap for a choice, the way system controls answer. */
export const tap = () => void Haptics.selectionAsync()
export const answered = (correct: boolean) => void Haptics.notificationAsync(correct ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error)

const texts = StyleSheet.create({
  large: { fontSize: 34, lineHeight: 40, fontWeight: "700", letterSpacing: isIOS ? 0.2 : -0.6 },
  question: { fontSize: 26, lineHeight: 32, fontWeight: "700", letterSpacing: isIOS ? 0.2 : -0.4 },
  section: { fontSize: 20, lineHeight: 25, fontWeight: "700" },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: "600" },
  body: { fontSize: 17, lineHeight: 22 },
  label: { fontSize: 15, lineHeight: 20 },
  small: { fontSize: 13, lineHeight: 18 },
})

export function Txt({
  kind = "body",
  color = "text",
  style,
  lines,
  fit,
  heading,
  children,
}: {
  kind?: keyof typeof texts
  color?: keyof Colors
  style?: StyleProp<TextStyle>
  lines?: number
  /** Gets smaller before it is cut off. */
  fit?: boolean
  heading?: boolean
  children: ReactNode
}) {
  const colors = useColors()
  return (
    <Text
      numberOfLines={lines}
      adjustsFontSizeToFit={fit}
      minimumFontScale={0.6}
      accessibilityRole={heading ? "header" : undefined}
      style={[texts[kind], { color: colors[color] }, style]}
    >
      {children}
    </Text>
  )
}

const glass = isLiquidGlassAvailable()

/** Floats over the content: Liquid Glass from iOS 26 on, a plain ground elsewhere. */
export function Floating({ style, interactive, children }: { style?: StyleProp<ViewStyle>; interactive?: boolean; children?: ReactNode }) {
  const colors = useColors()
  if (glass)
    return (
      <GlassView style={style} isInteractive={interactive}>
        {children}
      </GlassView>
    )
  return <View style={[{ backgroundColor: colors.floating, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line }, styles.shadow, style]}>{children}</View>
}

export function RoundButton({ icon, label, onPress, size = 44 }: { icon: IconName; label: string; onPress: () => void; size?: number }) {
  const colors = useColors()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} style={({ pressed }) => pressed && !glass && styles.pressed}>
      <Floating interactive style={[styles.center, { width: size, height: size, borderRadius: size / 2 }]}>
        <Icon name={icon} size={19} color={colors.text} />
      </Floating>
    </Pressable>
  )
}

/** The main button. Without a title it needs a label for the screen reader. */
export function Button({
  title,
  icon,
  label,
  onPress,
  disabled = false,
  plain = false,
}: {
  title?: string
  icon?: IconName
  label?: string
  onPress: () => void
  disabled?: boolean
  plain?: boolean
}) {
  const colors = useColors()
  const quiet = plain || disabled
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.button, { backgroundColor: quiet ? colors.sunken : colors.accent }, pressed && styles.pressed]}
    >
      {icon && <Icon name={icon} size={18} color={disabled ? colors.muted : plain ? colors.text : colors.onAccent} />}
      {title && (
        <Txt kind="headline" lines={1} color={disabled ? "muted" : plain ? "text" : "onAccent"}>
          {title}
        </Txt>
      )}
    </Pressable>
  )
}

export function Progress({ part, height = 6, style }: { part: number; height?: number; style?: StyleProp<ViewStyle> }) {
  const colors = useColors()
  const percent = Math.round(Math.min(1, Math.max(0, part)) * 100)
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      style={[{ height, borderRadius: height / 2, backgroundColor: colors.sunken, overflow: "hidden" }, style]}
    >
      <View style={{ width: `${percent}%`, height, borderRadius: height / 2, backgroundColor: colors.accent }} />
    </View>
  )
}

/** The choice between a few views. */
export function Segments<T extends string>({ value, options, onChange }: { value: T; options: readonly { id: T; title: string }[]; onChange: (id: T) => void }) {
  const colors = useColors()
  return (
    <View accessibilityRole="tablist" style={[styles.segments, { backgroundColor: colors.control }]}>
      {options.map(({ id, title }) => {
        const on = id === value
        return (
          <Pressable
            key={id}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (!on) tap()
              onChange(id)
            }}
            style={[styles.segment, on && { backgroundColor: colors.segment }]}
          >
            <Txt kind="label" lines={1} style={{ fontWeight: on ? "600" : "500" }}>
              {title}
            </Txt>
          </Pressable>
        )
      })}
    </View>
  )
}

/** A flag, a coat of arms or a figure of the content, by the path of its SVG. */
export function Picture({ path, label, style, fit = "contain" }: { path: string; label?: string; style?: StyleProp<ViewStyle>; fit?: "contain" | "cover" }) {
  return (
    <View style={[{ overflow: "hidden" }, style]}>
      <Image source={pictures[path]} contentFit={fit} accessibilityLabel={label} accessible={!!label} style={StyleSheet.absoluteFill} />
    </View>
  )
}

export const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.7 },
  /** Keeps lines readable on a tablet. */
  column: { width: "100%", maxWidth: 720, alignSelf: "center" },
  card: { borderRadius: 24, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center" },
  shadow: { elevation: 6, shadowColor: "#000000", shadowOpacity: 0.2, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
  button: { height: 56, borderRadius: 28, paddingHorizontal: 24, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  segments: { height: 44, borderRadius: 22, padding: 4, flexDirection: "row" },
  segment: { flex: 1, borderRadius: 18, alignItems: "center", justifyContent: "center" },
})
