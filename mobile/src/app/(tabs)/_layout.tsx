import { NativeTabs } from "expo-router/native-tabs"
import { View } from "react-native"
import { m } from "@/paraglide/messages.js"
import { AccessoryTile, FloatingTile } from "~/ui/learn-tile"
import { hasAccessory, useColors } from "~/ui/theme"

/** The tab bar of the system, Liquid Glass on iOS 26 and later. */
export default function Tabs() {
  const colors = useColors()
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <NativeTabs
        tintColor={colors.accentText}
        backgroundColor={colors.card}
        indicatorColor={colors.control}
        minimizeBehavior="onScrollDown"
        // Before iOS 26 the bar has no ground at the end of a page, and the text shows through.
        disableTransparentOnScrollEdge
        // Android would show only the name of the chosen one.
        labelVisibilityMode="labeled"
      >
        <NativeTabs.Trigger name="index" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon sf={{ default: "house", selected: "house.fill" }} md="home" />
          <NativeTabs.Trigger.Label>{m.nav_overview()}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="topics" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon sf={{ default: "square.grid.2x2", selected: "square.grid.2x2.fill" }} md="grid_view" />
          <NativeTabs.Trigger.Label>{m.nav_topics()}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="search" role="search" disableAutomaticContentInsets disableAutomaticSearchActivation>
          <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
          <NativeTabs.Trigger.Label>{m.nav_search()}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        {hasAccessory && (
          <NativeTabs.BottomAccessory>
            <AccessoryTile />
          </NativeTabs.BottomAccessory>
        )}
      </NativeTabs>
      {!hasAccessory && <FloatingTile />}
    </View>
  )
}
