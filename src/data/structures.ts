import type { ItemStacks } from "./items.ts"
import type { KnowledgeName } from "./knowledges.ts"

export type Structure = {
  displayName: string
  description: string
  /**
   * Materials taken from the builder's bag when the work starts.
   */
  cost: ItemStacks
  health: number
  buildMs: number
  /**
   * Blocks characters (and paths).
   */
  solid: boolean
  /**
   * Blocks the line of sight.
   */
  opaque: boolean
  /**
   * Knowledge needed to build it (any of them), if any.
   */
  requires: KnowledgeName[]
  /**
   * Tile frame, or animation name when `animated`.
   */
  frame: string
  animated?: boolean
  /**
   * Opens for the troop (a gate), stays shut for the dead and strangers.
   */
  troopPasses?: boolean
  /**
   * Holds this many kilograms, pooled with the bags of members around.
   */
  storage?: number
  /**
   * Grows vegetables to harvest.
   */
  grows?: boolean
}

/**
 * What the troop can build in its camp (build mode, `B`).
 */
export const structures = {
  campfire: {
    displayName: "Campfire",
    description: "Marks the camp: auto mode can return to it.",
    cost: { planks: 1 },
    health: 60,
    buildMs: 4000,
    solid: false,
    opaque: false,
    requires: [],
    frame: "campfire",
    animated: true,
  },
  barricade: {
    displayName: "Barricade",
    description: "Cheap obstacle; zombies must break it to pass.",
    cost: { planks: 2, nails: 4 },
    health: 120,
    buildMs: 6000,
    solid: true,
    opaque: false,
    requires: [],
    frame: "barricade",
  },
  wall: {
    displayName: "Plank wall",
    description: "Solid wall that also blocks the view.",
    cost: { planks: 3, nails: 6, scrap: 1 },
    health: 300,
    buildMs: 10_000,
    solid: true,
    opaque: true,
    requires: ["engineering", "mechanics"],
    frame: "plank-wall",
  },
  watchtower: {
    displayName: "Watchtower",
    description: "Survivors next to it see much farther.",
    cost: { planks: 6, nails: 10, scrap: 2 },
    health: 200,
    buildMs: 16_000,
    solid: true,
    opaque: false,
    requires: ["engineering", "mechanics"],
    frame: "watchtower",
  },
  workbench: {
    displayName: "Workbench",
    description: "Turns scrap metal into nails.",
    cost: { planks: 4, nails: 6, scrap: 2 },
    health: 150,
    buildMs: 10_000,
    solid: true,
    opaque: false,
    requires: [],
    frame: "workbench",
  },
  gate: {
    displayName: "Gate",
    description: "Opens for the troop, the dead must break it.",
    cost: { planks: 3, nails: 4, scrap: 1 },
    health: 220,
    buildMs: 8000,
    solid: true,
    opaque: false,
    requires: [],
    frame: "gate",
    troopPasses: true,
  },
  stash: {
    displayName: "Stash",
    description:
      "Camp storage: its stock counts in the bags of members near it.",
    cost: { planks: 4, nails: 4 },
    health: 150,
    buildMs: 7000,
    solid: true,
    opaque: false,
    requires: [],
    frame: "stash",
    storage: 80,
  },
  garden: {
    displayName: "Garden",
    description: "Grows vegetables to harvest (faster with farming).",
    cost: { planks: 2 },
    health: 60,
    buildMs: 5000,
    solid: false,
    opaque: false,
    requires: [],
    frame: "garden-0",
    grows: true,
  },
} as const satisfies Record<string, Structure>

export type StructureName = keyof typeof structures

export const structureNames = Object.keys(structures) as StructureName[]

export const structureCatalog: Record<StructureName, Structure> = structures
