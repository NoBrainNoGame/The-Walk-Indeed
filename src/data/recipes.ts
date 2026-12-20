import type { ItemName, ItemStacks } from "./items.ts"

export type Recipe = {
  displayName: string
  /**
   * Taken from the crafter's bag when the work starts (given back if it
   * is interrupted).
   */
  cost: ItemStacks
  output: ItemName
  count: number
  ms: number
}

/**
 * What a workbench makes.
 */
export const recipes = {
  nails: {
    displayName: "6 nails",
    cost: { scrap: 1 },
    output: "nails",
    count: 6,
    ms: 3000,
  },
  bolts: {
    displayName: "5 crossbow bolts",
    cost: { planks: 1, nails: 2 },
    output: "bolts",
    count: 5,
    ms: 4000,
  },
  spear: {
    displayName: "Spear",
    cost: { planks: 1, scrap: 1 },
    output: "spear",
    count: 1,
    ms: 6000,
  },
} as const satisfies Record<string, Recipe>

export type RecipeName = keyof typeof recipes

export const recipeNames = Object.keys(recipes) as RecipeName[]

export const recipeCatalog: Record<RecipeName, Recipe> = recipes
