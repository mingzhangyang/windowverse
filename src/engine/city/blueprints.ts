import { GOLD_LAYOUT, HARBOR_LAYOUT, MOON_LAYOUT, NEON_LAYOUT, NOIR_LAYOUT, WATERFRONT_LAYOUT, WINTER_LAYOUT, isBlueprintLayout } from "./city";
import type { CityBlueprint } from "./cityBlueprint";
import { HARBOR_LIGHTS_V1 } from "./harborLightsBlueprint";
import { MIDNIGHT_GOLD_V1 } from "./midnightGoldBlueprint";
import { MINIMAL_NOIR_V1 } from "./minimalNoirBlueprint";
import { MOONLIT_CITY_V1 } from "./moonlitCityBlueprint";
import { NEON_FUTURE_V1 } from "./neonFutureBlueprint";
import { WINTER_LETTER_V1 } from "./winterLetterBlueprint";

/** The authored blueprint behind each blueprint layout. */
export const BLUEPRINTS = {
  [NOIR_LAYOUT]: MINIMAL_NOIR_V1,
  [NEON_LAYOUT]: NEON_FUTURE_V1,
  [HARBOR_LAYOUT]: HARBOR_LIGHTS_V1,
  [GOLD_LAYOUT]: MIDNIGHT_GOLD_V1,
  [WATERFRONT_LAYOUT]: MIDNIGHT_GOLD_V1,
  [WINTER_LAYOUT]: WINTER_LETTER_V1,
  [MOON_LAYOUT]: MOONLIT_CITY_V1,
} as const satisfies Record<string, CityBlueprint>;

/** The blueprint a `city.layout` value names, or undefined for the legacy generator. */
export function blueprintFor(layout: string): CityBlueprint | undefined {
  return isBlueprintLayout(layout) ? BLUEPRINTS[layout] : undefined;
}
