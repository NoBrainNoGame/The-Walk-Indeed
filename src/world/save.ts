import type { CharacterPreset } from "../data/characters.ts"
import type { ItemName, ItemStacks } from "../data/items.ts"
import type { KnowledgeName } from "../data/knowledges.ts"
import type { AutoPreferences, OrderKind } from "../data/orders.ts"
import type { SiteSave } from "./Camp.ts"
import type { Infection } from "./infection.ts"
import type { Quest } from "./quests.ts"
import type {
  DeathCause,
  Hemorrhage,
  Limb,
  SurvivorCondition,
} from "./Survivor.ts"
import type { VehicleSave } from "./Vehicle.ts"

export const SAVE_VERSION = 1
export const SAVE_KEY = "the-walk-indeed:save"

export type SurvivorSave = {
  preset: string
  /**
   * Full preset of a recruited stranger (null for the starting troop).
   */
  custom?: CharacterPreset | null
  x: number
  y: number
  health: number
  satiety: number
  items: [ItemName, number][]
  weaponIndex: number
  lostLimbs: Limb[]
  headless: boolean
  condition: SurvivorCondition
  deathCause: DeathCause | null
  riseAt: number | null
  infection: Infection | null
  hemorrhage: Hemorrhage | null
  known: KnowledgeName[]
  taught: KnowledgeName[]
  preferences: AutoPreferences
  order: {
    kind: OrderKind
    anchor: { x: number; y: number }
    direction: number
  }
  selected: boolean
}

export type GameSave = {
  version: number
  seed: number
  time: number
  kills: number
  troopAuto: boolean
  opened: [string, ItemStacks][]
  camp: SiteSave[]
  survivors: SurvivorSave[]
  humanKills: number
  nextRaidAt: number
  /**
   * Strangers recruited or dead: they never show up again.
   */
  metStrangers: string[]
  /**
   * Vehicles moved, damaged, refueled or scavenged.
   */
  vehicles: VehicleSave[]
  /**
   * Tiles taken apart ("tx,ty"): walls, windows, furniture, trees.
   */
  removed: string[]
  /**
   * Windows smashed, as "tx,ty".
   */
  broken: string[]
  /**
   * Starred quests.
   */
  quests: Quest[]
  /**
   * Atlas pages revealed by map pieces ("px,py").
   */
  atlas: string[]
}

/**
 * How the next run starts: a saved game, or a new world (seed optional).
 */
export type StartOptions =
  | { kind: "continue"; save: GameSave }
  | { kind: "new"; seed: number | null }

let nextStart: StartOptions | null = null

export function setStartOptions(options: StartOptions): void {
  nextStart = options
}

/**
 * Read once by the scene being built; the run after starts fresh.
 */
export function takeStartOptions(): StartOptions | null {
  const options = nextStart
  nextStart = null
  return options
}

export function parseSave(json: string | null): GameSave | null {
  if (!json) return null
  try {
    const save = JSON.parse(json) as Partial<GameSave>
    if (
      save.version !== SAVE_VERSION ||
      typeof save.seed !== "number" ||
      !Array.isArray(save.survivors) ||
      save.survivors.length === 0
    ) {
      return null
    }
    return {
      version: save.version,
      seed: save.seed,
      time: save.time ?? 0,
      kills: save.kills ?? 0,
      troopAuto: save.troopAuto ?? false,
      opened: save.opened ?? [],
      camp: save.camp ?? [],
      survivors: save.survivors,
      humanKills: save.humanKills ?? 0,
      nextRaidAt: save.nextRaidAt ?? 0,
      metStrangers: save.metStrangers ?? [],
      vehicles: save.vehicles ?? [],
      removed: save.removed ?? [],
      broken: save.broken ?? [],
      quests: save.quests ?? [],
      atlas: save.atlas ?? [],
    }
  } catch {
    return null
  }
}

export function loadSave(): GameSave | null {
  return parseSave(storage()?.getItem(SAVE_KEY) ?? null)
}

export function writeSave(save: GameSave): void {
  try {
    storage()?.setItem(SAVE_KEY, JSON.stringify(save))
  } catch {
    // Storage full or disabled: the run goes on without a save.
  }
}

export function clearSave(): void {
  storage()?.removeItem(SAVE_KEY)
}

function storage(): Storage | null {
  return typeof localStorage === "undefined" ? null : localStorage
}
