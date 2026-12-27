import { getLocales } from "expo-localization"
import { baseLocale, isLocale, setLocale } from "@/paraglide/runtime.js"

/** The first language of the device the app has. iOS and Android offer a setting per app. */
export function followDevice() {
  const language = getLocales().find(({ languageCode }) => isLocale(languageCode))?.languageCode
  void setLocale(isLocale(language) ? language : baseLocale, { reload: false })
}
