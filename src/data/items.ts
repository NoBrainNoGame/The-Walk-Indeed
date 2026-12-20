import type { WeaponName } from "./weapons.ts"

export type ItemName = keyof typeof itemDefinitions

export type ItemCategory = "weapon" | "ammo" | "food" | "medical" | "material"

export type Item = {
  displayName: string
  category: ItemCategory
  /**
   * Weight of one unit, in kg.
   */
  weight: number
  weapon?: WeaponName
  /**
   * Satiety restored when eaten (0-100 scale).
   */
  nutrition?: number
  /**
   * Health restored when used; halved without firstAid or medicine.
   */
  healing?: number
  /**
   * Healing at full efficiency only with this knowledge level.
   */
  needsTraining?: boolean
}

const itemDefinitions = {
  knife: {
    displayName: "Knife",
    category: "weapon",
    weight: 0.3,
    weapon: "knife",
  },
  bat: {
    displayName: "Baseball bat",
    category: "weapon",
    weight: 1,
    weapon: "bat",
  },
  machete: {
    displayName: "Machete",
    category: "weapon",
    weight: 0.8,
    weapon: "machete",
  },
  axe: { displayName: "Axe", category: "weapon", weight: 2.5, weapon: "axe" },
  pistol: {
    displayName: "Pistol",
    category: "weapon",
    weight: 1,
    weapon: "pistol",
  },
  pistolAmmo: { displayName: "Pistol ammo", category: "ammo", weight: 0.02 },
  crowbar: {
    displayName: "Crowbar",
    category: "weapon",
    weight: 1.5,
    weapon: "crowbar",
  },
  spear: {
    displayName: "Spear",
    category: "weapon",
    weight: 1.5,
    weapon: "spear",
  },
  crossbow: {
    displayName: "Crossbow",
    category: "weapon",
    weight: 2.5,
    weapon: "crossbow",
  },
  shotgun: {
    displayName: "Shotgun",
    category: "weapon",
    weight: 3.5,
    weapon: "shotgun",
  },
  rifle: {
    displayName: "Hunting rifle",
    category: "weapon",
    weight: 4,
    weapon: "rifle",
  },
  shells: { displayName: "Shotgun shells", category: "ammo", weight: 0.05 },
  rifleAmmo: { displayName: "Rifle ammo", category: "ammo", weight: 0.03 },
  bolts: { displayName: "Crossbow bolts", category: "ammo", weight: 0.08 },
  mapPiece: {
    displayName: "Map piece",
    category: "material",
    weight: 0.02,
  },
  vegetables: {
    displayName: "Vegetables",
    category: "food",
    weight: 0.4,
    nutrition: 25,
  },
  cannedFood: {
    displayName: "Canned food",
    category: "food",
    weight: 0.5,
    nutrition: 40,
  },
  chips: { displayName: "Chips", category: "food", weight: 0.2, nutrition: 15 },
  soda: { displayName: "Soda", category: "food", weight: 0.4, nutrition: 10 },
  bandage: {
    displayName: "Bandage",
    category: "medical",
    weight: 0.1,
    healing: 20,
  },
  medkit: {
    displayName: "Medkit",
    category: "medical",
    weight: 1,
    healing: 60,
    needsTraining: true,
  },
  planks: { displayName: "Planks", category: "material", weight: 2 },
  nails: { displayName: "Nails", category: "material", weight: 0.05 },
  scrap: { displayName: "Scrap metal", category: "material", weight: 1 },
  fuel: { displayName: "Jerrycan", category: "material", weight: 4 },
  spareParts: { displayName: "Spare parts", category: "material", weight: 1.5 },
} satisfies Record<string, Item>

export type ItemStacks = Partial<Record<ItemName, number>>

export const items: Record<ItemName, Item> = itemDefinitions

export const itemNames = Object.keys(items) as ItemName[]
