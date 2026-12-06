import type { ItemName, ItemStacks } from "../data/items.ts"
import { SALVAGE_REFUND } from "../utils/constants.ts"
import { Prop } from "./generation.ts"

export type Salvage = {
  label: string
  ms: number
  items: ItemStacks
}

export type SalvageKind =
  | "wall"
  | "window"
  | "tree"
  | "pine"
  | "cabinet"
  | "fridge"
  | "crate"

/**
 * What taking apart a piece of the world gives, and how long it takes.
 */
export const salvageTable: Record<SalvageKind, Salvage> = {
  wall: { label: "Wall", ms: 9000, items: { planks: 2, nails: 4 } },
  window: { label: "Window", ms: 6000, items: { planks: 1, scrap: 1 } },
  tree: { label: "Tree", ms: 12_000, items: { planks: 3 } },
  pine: { label: "Pine", ms: 12_000, items: { planks: 3 } },
  cabinet: { label: "Cabinet", ms: 5000, items: { planks: 2, nails: 3 } },
  fridge: { label: "Fridge", ms: 7000, items: { scrap: 3, spareParts: 1 } },
  crate: { label: "Crate", ms: 4000, items: { planks: 1, nails: 2 } },
}

/**
 * Something to take apart on a tile; `refusal` says why not yet.
 */
export type SalvageTarget = Salvage & { refusal: string | null }

/**
 * Which props can be taken apart (rocks cannot).
 */
export const salvageProps: Partial<Record<Prop, SalvageKind>> = {
  [Prop.Tree]: "tree",
  [Prop.Pine]: "pine",
  [Prop.Cabinet]: "cabinet",
  [Prop.Fridge]: "fridge",
  [Prop.Crate]: "crate",
}

/**
 * Materials back from a camp structure: everything paid for a site not yet
 * built (nothing if unpaid), `SALVAGE_REFUND` of the cost (scaled by health) for a built one.
 */
export function structureSalvage(
  cost: ItemStacks,
  built: boolean,
  paid: boolean,
  healthRatio: number,
): ItemStacks {
  const items: ItemStacks = {}
  if (!built && !paid) return items
  const share = built
    ? SALVAGE_REFUND * Math.max(0, Math.min(1, healthRatio))
    : 1
  for (const [name, count] of Object.entries(cost)) {
    const back = Math.floor((count ?? 0) * share)
    if (back > 0) items[name as ItemName] = back
  }
  return items
}

/**
 * Time to take a camp structure down: half its building time.
 */
export function structureSalvageMs(buildMs: number): number {
  return Math.max(2000, buildMs / 2)
}

export function mergeItems(into: ItemStacks, more: ItemStacks): ItemStacks {
  for (const [name, count] of Object.entries(more)) {
    const item = name as ItemName
    into[item] = (into[item] ?? 0) + (count ?? 0)
  }
  return into
}
