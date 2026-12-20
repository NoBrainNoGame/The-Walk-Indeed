import type { ItemName, ItemStacks } from "../data/items.ts"
import { hash2d, mulberry32 } from "../utils/random.ts"
import type { PoiKind } from "./roads.ts"

export type ContainerKind = "cabinet" | "fridge" | "crate"

export type LootEntry = {
  item: ItemName
  chance: number
  min: number
  max: number
}

export const lootTables: Record<ContainerKind, readonly LootEntry[]> = {
  fridge: [
    { item: "cannedFood", chance: 0.6, min: 1, max: 3 },
    { item: "chips", chance: 0.5, min: 1, max: 2 },
    { item: "soda", chance: 0.5, min: 1, max: 3 },
  ],
  cabinet: [
    { item: "bandage", chance: 0.5, min: 1, max: 3 },
    { item: "medkit", chance: 0.12, min: 1, max: 1 },
    { item: "cannedFood", chance: 0.3, min: 1, max: 2 },
    { item: "pistolAmmo", chance: 0.2, min: 4, max: 12 },
    { item: "knife", chance: 0.1, min: 1, max: 1 },
    { item: "pistol", chance: 0.04, min: 1, max: 1 },
    { item: "shells", chance: 0.06, min: 2, max: 5 },
    { item: "mapPiece", chance: 0.06, min: 1, max: 1 },
  ],
  crate: [
    { item: "planks", chance: 0.5, min: 1, max: 3 },
    { item: "nails", chance: 0.35, min: 3, max: 12 },
    { item: "scrap", chance: 0.4, min: 1, max: 2 },
    { item: "bat", chance: 0.1, min: 1, max: 1 },
    { item: "machete", chance: 0.07, min: 1, max: 1 },
    { item: "axe", chance: 0.05, min: 1, max: 1 },
    { item: "pistolAmmo", chance: 0.15, min: 4, max: 10 },
    { item: "fuel", chance: 0.12, min: 1, max: 1 },
    { item: "spareParts", chance: 0.15, min: 1, max: 2 },
    { item: "crowbar", chance: 0.08, min: 1, max: 1 },
    { item: "spear", chance: 0.04, min: 1, max: 1 },
    { item: "bolts", chance: 0.1, min: 2, max: 6 },
  ],
}

/**
 * Extra loot rolled in every container of a kind of place: fuel and parts
 * at gas stations, ammo and pistols at police stations, care at hospitals.
 */
export const placeLoot: Partial<Record<PoiKind, readonly LootEntry[]>> = {
  gasStation: [
    { item: "fuel", chance: 0.55, min: 1, max: 2 },
    { item: "spareParts", chance: 0.35, min: 1, max: 2 },
    { item: "chips", chance: 0.5, min: 1, max: 3 },
    { item: "soda", chance: 0.5, min: 1, max: 3 },
    { item: "mapPiece", chance: 0.4, min: 1, max: 1 },
  ],
  policeStation: [
    { item: "pistolAmmo", chance: 0.7, min: 6, max: 18 },
    { item: "pistol", chance: 0.25, min: 1, max: 1 },
    { item: "bandage", chance: 0.4, min: 1, max: 2 },
    { item: "knife", chance: 0.2, min: 1, max: 1 },
    { item: "shotgun", chance: 0.12, min: 1, max: 1 },
    { item: "shells", chance: 0.45, min: 4, max: 10 },
    { item: "mapPiece", chance: 0.25, min: 1, max: 1 },
  ],
  hospital: [
    { item: "bandage", chance: 0.8, min: 2, max: 4 },
    { item: "medkit", chance: 0.45, min: 1, max: 2 },
    { item: "mapPiece", chance: 0.12, min: 1, max: 1 },
  ],
  militaryBase: [
    { item: "pistolAmmo", chance: 0.6, min: 8, max: 20 },
    { item: "pistol", chance: 0.2, min: 1, max: 1 },
    { item: "machete", chance: 0.2, min: 1, max: 1 },
    { item: "medkit", chance: 0.25, min: 1, max: 1 },
    { item: "cannedFood", chance: 0.4, min: 1, max: 3 },
    { item: "rifle", chance: 0.2, min: 1, max: 1 },
    { item: "rifleAmmo", chance: 0.5, min: 6, max: 16 },
    { item: "shells", chance: 0.3, min: 4, max: 8 },
    { item: "crossbow", chance: 0.08, min: 1, max: 1 },
    { item: "mapPiece", chance: 0.35, min: 1, max: 1 },
  ],
  farm: [
    { item: "cannedFood", chance: 0.5, min: 1, max: 3 },
    { item: "fuel", chance: 0.3, min: 1, max: 1 },
    { item: "axe", chance: 0.15, min: 1, max: 1 },
    { item: "planks", chance: 0.4, min: 1, max: 3 },
    { item: "shotgun", chance: 0.1, min: 1, max: 1 },
    { item: "shells", chance: 0.3, min: 2, max: 6 },
    { item: "crossbow", chance: 0.06, min: 1, max: 1 },
    { item: "bolts", chance: 0.25, min: 3, max: 8 },
    { item: "rifle", chance: 0.05, min: 1, max: 1 },
    { item: "rifleAmmo", chance: 0.2, min: 3, max: 8 },
    { item: "mapPiece", chance: 0.1, min: 1, max: 1 },
  ],
  motel: [
    { item: "cannedFood", chance: 0.35, min: 1, max: 2 },
    { item: "soda", chance: 0.4, min: 1, max: 2 },
    { item: "bandage", chance: 0.3, min: 1, max: 2 },
    { item: "mapPiece", chance: 0.3, min: 1, max: 1 },
  ],
  school: [
    { item: "chips", chance: 0.5, min: 1, max: 3 },
    { item: "soda", chance: 0.5, min: 1, max: 3 },
    { item: "bandage", chance: 0.35, min: 1, max: 2 },
    { item: "mapPiece", chance: 0.25, min: 1, max: 1 },
  ],
}

const LOOT_SALT = 11

/**
 * Deterministic content of the container at tile `tx, ty` for a given seed.
 */
export function rollLoot(
  seed: number,
  tx: number,
  ty: number,
  kind: ContainerKind,
  place: PoiKind | null = null,
): ItemStacks {
  const random = mulberry32(hash2d(seed, tx, ty, LOOT_SALT) * 4294967296)
  const loot: ItemStacks = {}

  for (const entry of [
    ...lootTables[kind],
    ...((place && placeLoot[place]) || []),
  ]) {
    if (random() >= entry.chance) continue
    const count = entry.min + Math.floor(random() * (entry.max - entry.min + 1))
    loot[entry.item] = (loot[entry.item] ?? 0) + count
  }

  return loot
}
