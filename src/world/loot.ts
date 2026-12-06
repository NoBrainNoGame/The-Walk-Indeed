import type { ItemName, ItemStacks } from "../data/items.ts"
import { hash2d, mulberry32 } from "../utils/random.ts"

export type ContainerKind = "cabinet" | "fridge" | "crate"

type LootEntry = {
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
  ],
  crate: [
    { item: "planks", chance: 0.5, min: 1, max: 3 },
    { item: "nails", chance: 0.5, min: 5, max: 25 },
    { item: "scrap", chance: 0.4, min: 1, max: 2 },
    { item: "bat", chance: 0.1, min: 1, max: 1 },
    { item: "machete", chance: 0.07, min: 1, max: 1 },
    { item: "axe", chance: 0.05, min: 1, max: 1 },
    { item: "pistolAmmo", chance: 0.15, min: 4, max: 10 },
    { item: "fuel", chance: 0.12, min: 1, max: 1 },
    { item: "spareParts", chance: 0.15, min: 1, max: 2 },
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
): ItemStacks {
  const random = mulberry32(hash2d(seed, tx, ty, LOOT_SALT) * 4294967296)
  const loot: ItemStacks = {}

  for (const entry of lootTables[kind]) {
    if (random() >= entry.chance) continue
    const count = entry.min + Math.floor(random() * (entry.max - entry.min + 1))
    loot[entry.item] = (loot[entry.item] ?? 0) + count
  }

  return loot
}
