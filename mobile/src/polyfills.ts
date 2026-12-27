/** What the shared code expects from a browser and Hermes does not have. */
import { getRandomValues, randomUUID } from "expo-crypto"

const scope = globalThis as unknown as { crypto?: Partial<Crypto> }
if (!scope.crypto?.getRandomValues) scope.crypto = { ...scope.crypto, getRandomValues: getRandomValues as Crypto["getRandomValues"], randomUUID: randomUUID as Crypto["randomUUID"] }

/** Paraglide asks for the plural form. English and German both only tell one from the rest. */
class PluralRules {
  select(count: number): Intl.LDMLPluralRule {
    return count === 1 ? "one" : "other"
  }
}
const intl = Intl as unknown as { PluralRules?: unknown }
if (!intl.PluralRules) intl.PluralRules = PluralRules
