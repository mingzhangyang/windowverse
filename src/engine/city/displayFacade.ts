import type { Building } from "./city";

/** The only facade data text mapping needs. No roof, material, ambient
 * lights, weather, or decorative geometry crosses this boundary.
 * Grid dimensions and order must remain valid when art direction changes. */
export type DisplayFacade = Readonly<Pick<Building,
  "id" | "isDisplay" | "height" | "windowRows" | "windowCols" | "windowHeight" | "windowGapY"
>>;
export interface FacadeCity {
  readonly buildings: readonly DisplayFacade[];
}

/** Keep original skyline order and object identity; never sort or duplicate
 * cells. Generic return preserves richer caller types where useful. */
export function displayFacades<T extends DisplayFacade>(city: { readonly buildings: readonly T[] }): T[] {
  return city.buildings.filter(b => b.isDisplay);
}
